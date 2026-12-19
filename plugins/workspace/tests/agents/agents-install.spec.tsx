// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSettingsView } from '../../src/agents/contract.ts'
import type { AgentInstallStatus, AgentInstallView, InstallHost } from '../../src/agents/install-contract.ts'
import { AgentsPanel } from '../../src/client/agents/AgentsSection.tsx'
import { AgentsState } from '../../src/client/agents/agents-state.ts'
import type { WorkspaceAgentsApi } from '../../src/client/agents/agents-api.ts'
import { formatSize, installState, isNewerVersion, versionRowText } from '../../src/client/agents/agents-section-model.ts'
import { entry, view } from './fixtures.ts'

afterEach(cleanup)

const status = (id: string, over: Partial<AgentInstallStatus> = {}): AgentInstallStatus =>
  ({ id, recipe: 'npm', version: null, latest: '2.0.0', sizeBytes: null, managed: false, ...over })
const installs = (agents: readonly AgentInstallStatus[], host: InstallHost = { canInstall: true }): AgentInstallView => ({ host, agents })

describe('installState: the three row states', () => {
  const claudeOut = installs([status('claude', { version: '1.0.0', latest: '1.1.0', managed: true })])

  it('an installed agent shows its version, whether a newer one is out, and Update and Remove', () => {
    expect(installState(entry('claude'), claudeOut)).toEqual({ kind: 'installed', version: '1.0.0', latest: '1.1.0', outdated: true, canUpdate: true, canRemove: true })
    expect(installState(entry('claude'), installs([status('claude', { version: '1.1.0', latest: '1.1.0' })]))).toMatchObject({ outdated: false })
    // The registry could not be reached: nothing is claimed.
    expect(installState(entry('claude'), installs([status('claude', { version: '1.0.0', latest: null })]))).toMatchObject({ outdated: false })
  })

  it('an installed agent outside the agents folder can be updated but not removed; on a host without rights neither', () => {
    expect(installState(entry('claude'), installs([status('claude', { version: '1.0.0' })]))).toMatchObject({ canUpdate: true, canRemove: false })
    const locked = installs([status('claude', { version: '1.0.0', managed: true })], { canInstall: false, reason: 'needs admin' })
    expect(installState(entry('claude'), locked)).toMatchObject({ canUpdate: false, canRemove: false })
  })

  it('a not-installed agent with a recipe on an installable host offers Install, with its size', () => {
    expect(installState(entry('aider', { installed: false }), installs([status('aider', { sizeBytes: 172_000_000 })]))).toEqual({ kind: 'install', sizeBytes: 172_000_000 })
  })

  it('anything else keeps the outside link, with the reason when there is one', () => {
    const aider = entry('aider', { installed: false })
    expect(installState(aider, installs([status('aider')], { canInstall: false, reason: 'needs admin' }))).toEqual({ kind: 'link', reason: 'needs admin' })
    expect(installState(entry('goose', { installed: false }), installs([status('aider')]))).toEqual({ kind: 'link', reason: 'Needs a system install.' })
    expect(installState(aider, null)).toEqual({ kind: 'link', reason: null })
    expect(installState(entry('goose'), installs([status('aider')]))).toEqual({ kind: 'none' })
    expect(installState(entry('mine', { kind: 'custom', installed: false }), installs([status('mine')]))).toEqual({ kind: 'none' })
  })

  it('compares versions by their numbers, not as text', () => {
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(true)
    expect(isNewerVersion('1.9.0', '1.10.0')).toBe(false)
    expect(isNewerVersion('2.0.0-beta', '2.0.0')).toBe(false)
    expect(formatSize(292_000_000)).toBe('292 MB')
    expect(formatSize(1_500_000_000)).toBe('1.5 GB')
  })

  it('describes versions that differ from the checked one in either direction, never as up to date', () => {
    expect(versionRowText('1.1.0', '1.1.0')).toBe('1.1.0 · up to date')
    expect(versionRowText('1.7.0', '1.6.1')).toBe("1.7.0, newer than ACRYL's checked 1.6.1")
    expect(versionRowText('1.0.0', '1.1.0')).toBe("1.0.0, older than ACRYL's checked 1.1.0")
    expect(versionRowText('2.0.0-beta', '2.0.0')).toBe("2.0.0-beta, differs from ACRYL's checked 2.0.0")
    expect(versionRowText('1.0.0', null)).toBe('1.0.0')
    expect(installState(entry('claude'), installs([status('claude', { version: '1.7.0', latest: '1.6.1' })]))).toMatchObject({ outdated: false })
  })
})

function fakeApi(settings: AgentSettingsView, first: AgentInstallView | Error) {
  let current = first
  const api: WorkspaceAgentsApi = {
    list: async () => [],
    add: async () => [],
    remove: async () => [],
    settings: async () => settings,
    change: async () => settings,
    installView: async () => { if (current instanceof Error) throw current; return current },
    install: vi.fn(async (id: string) => {
      if (current instanceof Error) throw current
      current = installs(current.agents.map(a => a.id === id ? { ...a, version: a.latest, managed: true } : a), current.host)
      return current
    }),
    uninstall: vi.fn(async () => { throw new Error('the Host said no') }),
  }
  return api
}

async function renderPanel(settings: AgentSettingsView, first: AgentInstallView | Error) {
  const api = fakeApi(settings, first)
  const agents = new AgentsState(api)
  await agents.refresh()
  await agents.refreshInstalls()
  render(<AgentsPanel agents={agents} />)
  return api
}

const settings = view([entry('claude'), entry('aider', { installed: false }), entry('goose', { installed: false })])
const row = (id: string): HTMLElement => document.querySelector(`[data-agent-row="${id}"]`) as HTMLElement

describe('Settings > Agents install controls', () => {
  const host = installs([status('claude', { version: '1.0.0', latest: '1.1.0', managed: true }), status('aider', { recipe: 'pip', sizeBytes: 172_000_000 })])

  it('shows the three states: version with Update and Remove, Install, and the outside link with its reason', async () => {
    await renderPanel(settings, host)
    const claude = row('claude')
    expect(within(claude).getByText("1.0.0, older than ACRYL's checked 1.1.0")).toBeTruthy()
    expect(within(claude).getByRole('button', { name: 'Update Claude' })).toBeTruthy()
    expect(within(claude).getByRole('button', { name: 'Remove Claude' })).toBeTruthy()
    const aider = row('aider')
    expect(within(aider).getByText('172 MB')).toBeTruthy()
    expect(within(aider).getByRole('button', { name: 'Install Aider' })).toBeTruthy()
    expect(within(aider).queryByRole('link')).toBeNull()
    const goose = row('goose')
    expect(within(goose).getByText('Needs a system install.')).toBeTruthy()
    expect(within(goose).getByRole('link', { name: 'Install Goose' }).getAttribute('href')).toBe('https://example.test/goose')
    expect(within(goose).queryByRole('button')).toBeNull()
  })

  it('shows a catalog note under the label without marking the agent deprecated', async () => {
    await renderPanel(view([entry('rovo', { note: 'needs an Atlassian account; ACRYL does not set it up' })]), installs([]))
    const rovo = row('rovo')
    expect(within(rovo).getByText('needs an Atlassian account; ACRYL does not set it up')).toBeTruthy()
    expect(rovo.querySelector('[data-agent-deprecated]')).toBeNull()
  })

  it('shows a catalog note on an available agent row too', async () => {
    await renderPanel(view([entry('rovo', { installed: false, note: 'needs an Atlassian account; ACRYL does not set it up' })]), installs([]))
    const rovo = row('rovo')
    expect(within(rovo).getByText('needs an Atlassian account; ACRYL does not set it up')).toBeTruthy()
    expect(rovo.closest('[data-available]')).not.toBeNull()
  })

  it('says "up to date" when the installed version matches the checked one', async () => {
    await renderPanel(settings, installs([status('claude', { version: '1.1.0', latest: '1.1.0' })]))
    expect(within(row('claude')).getByText(/1\.1\.0 · up to date/)).toBeTruthy()
  })

  it('says in plain words when the installed version is newer than the checked one', async () => {
    await renderPanel(settings, installs([status('claude', { version: '1.7.0', latest: '1.6.1' })]))
    const claude = row('claude')
    expect(within(claude).getByText("1.7.0, newer than ACRYL's checked 1.6.1")).toBeTruthy()
    expect(within(claude).queryByText(/up to date/)).toBeNull()
  })

  it('on a host without rights offers no Install, only the link with the host\'s reason', async () => {
    await renderPanel(settings, installs([status('aider')], { canInstall: false, reason: 'Installing here needs administrator rights.' }))
    const aider = row('aider')
    expect(within(aider).getByText('Installing here needs administrator rights.')).toBeTruthy()
    expect(within(aider).getByRole('link', { name: 'Install Aider' })).toBeTruthy()
    expect(within(aider).queryByRole('button')).toBeNull()
  })

  it('keeps the plain outside links when the Host has no install routes', async () => {
    await renderPanel(settings, new Error('HTTP 404'))
    expect(within(row('aider')).getByRole('link', { name: 'Install Aider' })).toBeTruthy()
    expect(within(row('claude')).queryByRole('button', { name: /Update/ })).toBeNull()
  })

  it('installs through the Host by id and shows the Host\'s own refusal when a change fails', async () => {
    const api = await renderPanel(settings, host)
    fireEvent.click(within(row('aider')).getByRole('button', { name: 'Install Aider' }))
    await waitFor(() => { expect(api.install).toHaveBeenCalledWith('aider') })
    fireEvent.click(within(row('claude')).getByRole('button', { name: 'Remove Claude' }))
    expect((await screen.findByRole('alert')).textContent).toContain('the Host said no')
  })
})
