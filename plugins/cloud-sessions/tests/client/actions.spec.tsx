// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIVE_CHAT_MESSAGE, type CloudView, type InspectResponse } from '../../src/shared.ts'
import { CloudApi, CloudState, type CloudActions, type CloudStore } from '../../src/client/api.ts'
import { CloudHeaderAction } from '../../src/client/CloudHeaderAction.tsx'
import { CloudRowAction, type UseSessionsLike } from '../../src/client/CloudRowAction.tsx'
import { en } from '../../src/client/locales.ts'
import { apply } from '../../src/client/index.ts'

afterEach(cleanup)
const t = (key: keyof typeof en): string => en[key]

const VIEW: CloudView = { base: 'https://webboxes.ai', token: { configured: false, source: null }, live: [], records: {} }

class Store implements CloudStore {
  private readonly listeners = new Set<() => void>()
  constructor(public view: CloudView | undefined) {}
  getSnapshot = (): CloudView | undefined => this.view
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  set(next: CloudView | undefined): void {
    this.view = next
    for (const listener of [...this.listeners]) listener()
  }
}

function fakeApi(answer: InspectResponse | Error = { live: false, inspection: { ok: true, findings: [] } }): CloudActions & { inspected: string[] } {
  const inspected: string[] = []
  return {
    inspected,
    async state() { return VIEW },
    async inspect(sessionId) {
      inspected.push(sessionId)
      if (answer instanceof Error) throw answer
      return answer
    },
  }
}

const sessionsHook = (openIds: readonly string[]): UseSessionsLike => <T,>(selector: (state: { byId: Record<string, { retainedBy?: { mainView?: number } }> }) => T): T =>
  selector({ byId: Object.fromEntries(['s1', 's2'].map(id => [id, { retainedBy: openIds.includes(id) ? { mainView: 1 } : {} }])) })

describe('the cloud API and state', () => {
  it('asks the Host on same-origin fetch and throws a sentence on a failed response', async () => {
    const fetchImpl = vi.fn(async (input: string) => input.includes('/inspect')
      ? new Response(JSON.stringify({ live: true } satisfies InspectResponse), { status: 200 })
      : new Response(JSON.stringify(VIEW), { status: 200 }))
    const api = new CloudApi(fetchImpl)
    expect(await api.state()).toEqual(VIEW)
    expect(await api.inspect('a/b')).toEqual({ live: true })
    const calls = fetchImpl.mock.calls as unknown as Array<[string, RequestInit]>
    expect(calls[0]![0]).toBe('/api/acryl-cloud-sessions/state')
    expect(calls[0]![1]).toMatchObject({ method: 'GET', credentials: 'same-origin' })
    expect(calls[1]![0]).toBe('/api/acryl-cloud-sessions/inspect?sessionId=a%2Fb')
    expect(calls[1]![1]).toMatchObject({ method: 'POST', credentials: 'same-origin' })
    const failing = new CloudApi(async () => new Response('no', { status: 500 }))
    await expect(failing.state()).rejects.toThrow('HTTP 500')
    await expect(failing.inspect('s')).rejects.toThrow('HTTP 500')
  })

  it('publishes the state view to subscribers when refreshed and compares unchanged views', async () => {
    const api = fakeApi()
    const state = new CloudState(api)
    const seen = vi.fn()
    const stop = state.subscribe(seen)
    await state.refresh()
    expect(state.getSnapshot()).toEqual(VIEW)
    expect(seen).toHaveBeenCalledTimes(1)
    await state.refresh()
    expect(seen).toHaveBeenCalledTimes(1)
    stop()
    state.dispose()
  })
})

describe('the Continue in the cloud header button', () => {
  it('renders, opens the dialog, shows the exact live sentence, and closes', async () => {
    const api = fakeApi({ live: true })
    render(<CloudHeaderAction sessionId="s1" t={t} api={api} store={new Store(VIEW)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', LIVE_CHAT_MESSAGE)
    expect(api.inspected).toEqual(['s1'])
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the in-cloud pill instead of the button once a cloud record exists', () => {
    const store = new Store({ ...VIEW, records: { s1: { boxId: 'b' } } })
    render(<CloudHeaderAction sessionId="s1" t={t} api={fakeApi()} store={store} />)
    expect(screen.getByText('In the cloud')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
  })
})

describe('the chat-row Continue in the cloud action', () => {
  it('is offered only for a cold, not-open chat row', () => {
    const openStore = new Store(VIEW)
    render(<CloudRowAction sessionId="s1" t={t} api={fakeApi()} store={openStore} useSessions={sessionsHook(['s1'])} />)
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    cleanup()
    const coldStore = new Store(VIEW)
    render(<CloudRowAction sessionId="s2" t={t} api={fakeApi()} store={coldStore} useSessions={sessionsHook(['s1'])} />)
    const button = screen.getByRole('button', { name: 'Continue in the cloud' })
    expect(button.getAttribute('title')).toBe('Continue in the cloud')
    expect(button.textContent).toBe('')
    expect(button.querySelector('svg')).not.toBeNull()
    expect((button as HTMLButtonElement).tabIndex).toBe(0)
    expect((button as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    const liveStore = new Store({ ...VIEW, live: ['s2'] })
    render(<CloudRowAction sessionId="s2" t={t} api={fakeApi()} store={liveStore} useSessions={sessionsHook(['s1'])} />)
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
    cleanup()
    render(<CloudRowAction sessionId="s2" t={t} api={fakeApi()} store={new Store(undefined)} useSessions={sessionsHook([])} />)
    expect(screen.queryByRole('button', { name: 'Continue in the cloud' })).toBeNull()
  })

  it('opens the preflight dialog for a cold row: ready text, refused reasons, and a failed check', async () => {
    const ready = fakeApi({ live: false, inspection: { ok: true, findings: [], continueText: 'continue' } })
    const first = render(<CloudRowAction sessionId="s2" t={t} api={ready} store={new Store(VIEW)} useSessions={sessionsHook(['s1'])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText('This session can move to a WebBoxes box.')).toBeTruthy()
    first.unmount()

    const refused = fakeApi({ live: false, inspection: { ok: false, refusals: [{ type: 'turn/end', reason: 'the turn ended in error; only completed and stopped turns are carried' }] } })
    render(<CloudRowAction sessionId="s2" t={t} api={refused} store={new Store(VIEW)} useSessions={sessionsHook(['s1'])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    expect(await screen.findByText('This session cannot move yet:')).toBeTruthy()
    expect(screen.getByText('the turn ended in error; only completed and stopped turns are carried')).toBeTruthy()
    cleanup()

    const failed = fakeApi(new Error('The session check failed (HTTP 500).'))
    render(<CloudRowAction sessionId="s2" t={t} api={failed} store={new Store(VIEW)} useSessions={sessionsHook(['s1'])} />)
    fireEvent.click(screen.getByRole('button', { name: 'Continue in the cloud' }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('The session check failed (HTTP 500).') })
  })
})

describe('the client plugin', () => {
  it('registers the header action and the workspace row action with the locale and injected face, and cleans up', async () => {
    const registered: Array<{ options: { name: string; id: string; order?: number; locale?: string; inject?: () => Record<string, unknown> }; component: unknown }> = []
    const effects: Array<() => void> = []
    const ctx = {
      effect(fn: () => (() => void) | void) { const dispose = fn(); if (typeof dispose === 'function') effects.push(dispose) },
      locale: {
        register: vi.fn(() => () => {}),
        bind: () => t,
      },
      slots: {
        inject: (_slot: string, cb: () => unknown) => { cb(); return () => {} },
        register: (options: { name: string; id: string; order?: number; locale?: string; inject?: () => Record<string, unknown> }, component: unknown) => {
          registered.push({ options, component })
          return () => {}
        },
      },
    } as never
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => VIEW }) as Response))
    try {
      apply(ctx as never)
      expect(registered.map(entry => [entry.options.name, entry.options.id])).toEqual([
        ['conversation.session.header.actions', 'cloud-sessions'],
        ['workspace.session.action', 'cloud-sessions'],
      ])
      for (const entry of registered) {
        expect(entry.options.locale).toBe('acryl.cloudSessions')
        expect(entry.options.inject?.()).toMatchObject({ api: expect.any(Object), store: expect.any(Object) })
      }
      expect(document.getElementById('acryl-cloud-sessions-styles')).not.toBeNull()
      for (const dispose of effects) dispose()
      expect(document.getElementById('acryl-cloud-sessions-styles')).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
