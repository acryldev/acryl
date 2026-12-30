/** The launcher's tools for agents: the same service as the screen, with nothing outward and no launch token in what an agent reads. */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { addApp } from '@acryldev/launcher'
import { afterEach, describe, expect, it } from 'vitest'
import type { Door } from '../src/door.ts'
import type { Command, Run } from '../src/runner.ts'
import { LauncherService } from '../src/service.ts'
import { LAUNCHER_HELP, LAUNCHER_TOOLS, launcherTools, registerLauncherTools } from '../src/tools.ts'

const roots: string[] = []
afterEach(() => { while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true }) })

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'acryl-launcher-tools-'))
  roots.push(root)
  const home = join(root, '.acryl')
  const commands: Command[] = []
  const calls: Array<{ verb: string, args: unknown }> = []
  const door: Door = {
    call: async (_folder, verb, args) => { calls.push({ verb, args }); return verb === 'plugin-publish' ? { ok: true, value: PLAN } : { ok: true, value: [{ name: 'hello', version: '1', state: 'active' }] } },
    confirmPublish: async () => ({ ok: true }),
    shareLive: async () => ({ ok: true }),
  }
  const service = new LauncherService({
    home, appsFolder: join(root, 'ACRYL'),
    runner: (command): Run => { commands.push(command); return { onOutput: () => {}, onEnd: () => {}, stop: () => {} } },
    environment: () => ({}), exists: path => existsSync(path), makeFolder: path => { mkdirSync(path, { recursive: true }) },
    blends: async () => [{ id: 'acrylblends.notes', name: 'Notes', version: '0.1.0', category: 'productivity', description: 'a notes app', origin: 'official' as const }, { id: 'acrylblends.accounting', name: 'Accounting', version: '0.1.0', category: 'finance', description: 'invoices', origin: 'official' as const }],
    pluginCatalog: async () => ({ domains: [], kinds: [{ slug: 'ui', name: 'UI Panels & Views', description: '' }, { slug: 'fun', name: 'Fun', description: '' }], plugins: [{ id: 'acryl-quick-notes', name: 'acryl-quick-notes', description: 'Quick notes', kind: 'ui', domain: { id: '02-02', category: 'Application', sub: 'Personal information tools' }, compatibility: 'Both', origin: 'community' as const, publisher: 'inboxxobni', version: '0.3.0', repo: 'https://github.com/inboxxobni/acryl-quick-notes', source: 'github:inboxxobni/acryl-quick-notes@0.3.0' }, { id: 'cards', name: 'cards', description: 'A card game', kind: 'fun', compatibility: 'DSH stock', origin: 'community' as const, publisher: 'ana', version: '1.0.0', repo: '' }, { id: 'loose', name: 'loose', description: 'Unsorted', compatibility: 'Both', origin: 'official' as const, publisher: 'acryldev', version: '', repo: '' }] }),
    door,
  })
  const app = (name: string): string => {
    const folder = join(root, 'ACRYL', name)
    mkdirSync(join(folder, 'node_modules'), { recursive: true })
    writeFileSync(join(folder, 'blend.yaml'), 'id: acrylblends.notes\n')
    addApp(home, { path: folder })
    return folder
  }
  const tool = (name: string) => {
    const found = launcherTools(service).find(definition => definition.name === name)
    if (found === undefined) throw new Error(`no tool ${name}`)
    return (args: Record<string, unknown> = {}) => Promise.resolve().then(() => (found.execute as (args: unknown, exec: { signal: AbortSignal }) => unknown)(args, { signal: new AbortController().signal }))
  }
  return { service, commands, calls, app, tool }
}

const PLAN = { owner: 'o', repo: 'demo', version: '0.1.0', visibility: 'public', license: 'MIT', createsRepository: true, files: ['index.ts'], integrity: 'x', digest: 'd', pullLine: 'npm run acryl -- plugin pull github:o/demo@0.1.0@sha256:d' }

describe('the launcher tools', () => {
  it('are the ten named ones, each with a name the gateway accepts, and the help names every other tool', () => {
    const { service } = setup()
    const names = launcherTools(service).map(definition => definition.name)
    expect(names).toEqual([...LAUNCHER_TOOLS])
    for (const name of names) expect(name).toMatch(/^[a-z][a-z0-9_]{0,63}$/u)
    for (const name of names.filter(name => name !== 'acryl_launcher_help')) expect(LAUNCHER_HELP).toContain(name.replace('acryl_launcher_', '_').replace(/^_(apps|blends|plugins)$/u, name))
  })

  it('answer how to use the launcher, and list apps without the launch token', async () => {
    const { tool, app } = setup()
    const help = await tool('acryl_launcher_help')() as string
    expect(help).toContain('+ New app')
    expect(help).toContain('Deploy to WebBoxes.ai')
    expect(help).not.toContain('deploy is coming')
    expect(help).not.toContain('not built yet')
    app('shop')
    const listed = JSON.parse(await tool('acryl_launcher_apps')() as string) as { apps: Array<Record<string, unknown>>, newAppsGoIn: string }
    expect(listed.apps[0]).toMatchObject({ id: 'shop', state: 'stopped', surface: 'web' })
    expect(JSON.stringify(listed)).not.toContain('token')
  })

  it('search the registry, make an app from a starter or a Blend, and start and stop one', async () => {
    const { tool, commands, app } = setup()
    expect((JSON.parse(await tool('acryl_launcher_blends')({ query: 'invoice' }) as string) as { blends: Array<{ id: string }> }).blends.map(blend => blend.id)).toEqual(['acrylblends.accounting'])
    await tool('acryl_launcher_new_app')({ name: 'demo' })
    expect(commands[0]?.args).toEqual(['exec', '--yes', '@acryldev/create-blends@latest', '--', 'demo', 'blank', '--no-install'])
    await expect(tool('acryl_launcher_new_app')({ name: 'second', blend: 'acrylblends.notes', surface: 'desktop' })).rejects.toThrow(/still being made/u)
    await expect(tool('acryl_launcher_new_app')({ name: 'x', surface: 'tui' })).rejects.toThrow(/web or desktop/u)
    app('shop')
    await tool('acryl_launcher_start_app')({ app: 'shop' })
    expect(commands.at(-1)).toMatchObject({ args: ['run', 'dev'] })
    await expect(tool('acryl_launcher_start_app')({ app: 'nope' })).rejects.toThrow(/no app "nope"/u)
  })

  it('search the plugin catalog by words and kind, giving the source to pull, and say what kinds there are', async () => {
    const { tool } = setup()
    const found = async (args: Record<string, unknown>) => JSON.parse(await tool('acryl_launcher_plugin_catalog')(args) as string) as { total: number, kinds: Array<{ slug: string }>, plugins: Array<{ id: string, source?: string, kind: string }> }
    const notes = await found({ query: 'notes' })
    expect(notes.plugins.map(plugin => [plugin.id, plugin.source])).toEqual([['acryl-quick-notes', 'github:inboxxobni/acryl-quick-notes@0.3.0']])
    expect(notes.kinds.map(kind => kind.slug)).toEqual(['ui', 'fun'])
    expect((await found({ kind: 'fun' })).plugins.map(plugin => plugin.id)).toEqual(['cards'])
    expect((await found({ kind: 'Unclassified' })).plugins.map(plugin => [plugin.id, plugin.kind])).toEqual([['loose', 'unclassified']])
    expect((await found({ query: 'zzz' })).total).toBe(0)
  })

  it('list and pull plugins of a running app, and only prepare a publish: nothing is confirmed', async () => {
    const { tool, app, calls } = setup()
    app('shop')
    expect(JSON.parse(await tool('acryl_launcher_plugins')({ app: 'shop' }) as string)).toEqual({ plugins: [{ name: 'hello', version: '1', state: 'active' }] })
    await tool('acryl_launcher_pull_plugin')({ app: 'shop', source: 'github:a/b@0.1.0' })
    const result = JSON.parse(await tool('acryl_launcher_publish_plan')({ app: 'shop', plugin: 'hello', owner: 'o' }) as string) as { plan: unknown, nextStep: string }
    expect(result.plan).toEqual(PLAN)
    expect(result.nextStep).toContain('press Share plugin')
    expect(calls.map(call => call.verb)).toEqual(['plugin-list', 'plugin-pull', 'plugin-list', 'plugin-publish'])
  })
})

describe('registerLauncherTools', () => {
  it('puts each tool in the registry and takes them all out again', () => {
    const { service } = setup()
    const live = new Set<string>()
    const ctx = { acrylTools: { register: (definition: { name: string }) => { live.add(definition.name); return () => { live.delete(definition.name) } } } } as unknown as Context
    const dispose = registerLauncherTools(ctx, service)
    expect([...live]).toEqual([...LAUNCHER_TOOLS])
    dispose()
    expect(live.size).toBe(0)
  })
})
