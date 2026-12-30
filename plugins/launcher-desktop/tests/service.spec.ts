/** The ACRYL screen's rules, against a fake process runner and a scratch home: nothing starts, nothing touches the real home. */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addApp, saveGithub, saveModelKey, TEAM_RELEASE_CLI, toolDirs } from '@acryldev/launcher'
import { LauncherRefusal, LauncherService, type LauncherPorts } from '../src/service.ts'
import { appEnvironment, type Command, type Run } from '../src/runner.ts'
import { DoorUnavailable, type Door, type DoorAnswer } from '../src/door.ts'

interface FakeRun extends Run {
  readonly command: Command
  say(text: string): void
  end(code: number | null, notFound?: boolean): void
  stopped: boolean
}

const roots: string[] = []
afterEach(() => { while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true }) })

function setup(extra: Partial<LauncherPorts> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'acryl-launcher-desktop-'))
  roots.push(root)
  const home = join(root, '.acryl')
  const appsFolder = join(root, 'ACRYL')
  const runs: FakeRun[] = []
  const registry = { calls: 0 }
  const doorCalls: Array<{ folder: string, verb: string, args: unknown }> = []
  const doorAnswers = new Map<string, DoorAnswer | Error>()
  const door: Door = {
    call: async (folder, verb, args) => { doorCalls.push({ folder, verb, args }); const answer = doorAnswers.get(verb) ?? { ok: true }; if (answer instanceof Error) throw answer; return answer },
    confirmPublish: async (folder, body) => { doorCalls.push({ folder, verb: 'publish-confirmed', args: body }); const answer = doorAnswers.get('publish-confirmed') ?? { ok: true }; if (answer instanceof Error) throw answer; return answer },
    shareLive: async (folder, call) => {
      doorCalls.push({ folder, verb: `share-live:${call.op}`, args: call })
      const answer = doorAnswers.get(`share-live:${call.op}`) ?? doorAnswers.get('share-live') ?? { ok: true, value: { available: true, phase: 'off', gate: false, web: 'https://webboxes.ai', routes: [] } }
      if (answer instanceof Error) throw answer
      return answer
    },
  }
  const ports: LauncherPorts = {
    home, appsFolder,
    runner: (command) => {
      const outputs: Array<(text: string) => void> = []
      const ends: Array<(end: { code: number | null, notFound: boolean }) => void> = []
      const run: FakeRun = {
        command, stopped: false,
        onOutput: (listener) => { outputs.push(listener) },
        onEnd: (listener) => { ends.push(listener) },
        stop: () => { run.stopped = true; run.end(null) },
        say: (text) => { for (const listener of outputs) listener(text) },
        end: (code, notFound = false) => { for (const listener of ends) listener({ code, notFound }) },
      }
      runs.push(run)
      return run
    },
    environment: () => ({ PATH: '/usr/bin', ACRYL_HOME: '/the/desktop/home', DSH_HOME: '/x', ELECTRON_RUN_AS_NODE: '1', HOME: '/h' }),
    exists: path => existsSync(path),
    makeFolder: (path) => { mkdirSync(path, { recursive: true }) },
    door,
    blends: async () => { registry.calls += 1; return [{ id: 'acrylblends.notes', name: 'Notes', version: '0.1.0', category: 'productivity', description: 'a notes app', origin: 'official' as const }] },
    ...extra
  }
  const service = new LauncherService(ports)
  const makeApp = (name: string, surface: 'web' | 'desktop' | 'tui' = 'web', installed = true): string => {
    const folder = join(root, 'ACRYL', name)
    mkdirSync(installed ? join(folder, 'node_modules') : folder, { recursive: true })
    writeFileSync(join(folder, 'blend.yaml'), 'id: acrylblends.notes\n')
    addApp(home, { path: folder, surface })
    return folder
  }
  return { root, home, appsFolder, runs, service, ports, makeApp, registry, doorCalls, doorAnswers }
}

describe('the plugin catalog', () => {
  const view = { kinds: [], domains: [], plugins: [] }
  it('is read at most once a minute, and refused in words when this face does not offer it', async () => {
    let reads = 0
    const { service } = setup({ pluginCatalog: async () => { reads += 1; return view } })
    expect(await service.pluginCatalog()).toBe(view)
    expect(await service.pluginCatalog()).toBe(view)
    expect(reads).toBe(1)
    await expect(setup().service.pluginCatalog()).rejects.toThrow('The plugin catalog is not offered here.')
  })
})

describe('the list', () => {
  it('shows the registry with state, surface and the folder name, and a folder that is gone as missing', () => {
    const { service, makeApp, root } = setup()
    const shop = makeApp('shop')
    makeApp('crm', 'desktop')
    rmSync(join(root, 'ACRYL', 'crm'), { recursive: true })
    const { apps, appsFolder, starters, job } = service.state()
    expect(appsFolder).toBe(join(root, 'ACRYL'))
    expect(starters.map(starter => starter.value)).toContain('blank')
    expect(job).toBeNull()
    expect(apps.map(app => ({ id: app.id, name: app.name, state: app.state, surface: app.surface, blend: app.blend }))).toEqual([
      { id: 'shop', name: 'shop', state: 'stopped', surface: 'web', blend: 'acrylblends.notes' },
      { id: 'crm', name: 'crm', state: 'missing', surface: 'desktop', blend: 'acrylblends.notes' },
    ])
    expect(apps[0]?.path).toBe(shop)
  })

  it('adds a folder with a blend.yaml, refuses one without in a sentence, and removes without touching the folder', () => {
    const { service, makeApp, root } = setup()
    const shop = makeApp('shop')
    expect(() => service.add(join(root, 'nowhere'))).toThrow(LauncherRefusal)
    expect(() => service.add(join(root, 'nowhere'))).toThrow(/is not an ACRYL app: it has no blend.yaml/u)
    service.remove('shop')
    expect(service.state().apps).toEqual([])
    expect(() => service.remove('shop')).toThrow(/no app "shop"/u)
    expect(service.add(shop).id).toBe('shop')
  })
})

describe('Add to Applications', () => {
  it('makes the launcher of a listed app on request, shows it in the list, and deletes it with the app', () => {
    const { service, makeApp, root, home } = setup({ environment: () => ({ PATH: join(root0(), 'node-bin') }) })
    function root0() { return join(home, '..') }
    makeApp('shop')
    mkdirSync(join(root0(), 'node-bin'), { recursive: true })
    writeFileSync(join(root0(), 'node-bin', process.platform === 'win32' ? 'node.exe' : 'node'), '')
    if (process.platform === 'win32') return   // PowerShell makes the shortcut there: walked on a real Windows machine
    const launcher = process.platform === 'darwin' ? join(root, 'Applications', 'shop.app') : join(root, '.local', 'share', 'applications', 'acryl-shop.desktop')
    expect(service.state().apps[0]?.inApplications).toBeUndefined()
    service.appShortcut('shop', true)
    expect(existsSync(launcher)).toBe(true)
    expect(service.state().apps[0]?.inApplications).toBe(true)
    service.appShortcut('shop', false)
    expect(existsSync(launcher)).toBe(false)
    expect(service.state().apps[0]?.inApplications).toBeUndefined()
    service.appShortcut('shop', true)
    service.remove('shop')
    expect(existsSync(launcher)).toBe(false)
  })

  it('says in words when Node.js cannot be found or the app is not listed', () => {
    const { service, makeApp } = setup({ exists: path => !/node(\.exe)?$/u.test(path) && existsSync(path) })
    makeApp('shop')
    expect(() => service.appShortcut('shop', true)).toThrow(/Node.js was not found/u)
    expect(() => service.appShortcut('nope', false)).not.toThrow()
  })
})

describe('the plugins of an app from an older Blueprint', () => {
  it('says where its plugins are in words for a person, not the door\'s words for an agent', async () => {
    const { service, makeApp, doorAnswers } = setup()
    makeApp('shop')
    doorAnswers.set('plugin-list', { ok: false, message: 'this door has no extensions plugin to drive. In ACRYL\'s frame none is needed' })
    await expect(service.plugins('shop')).rejects.toThrow(/open it, then Settings > Plugins/u)
  })
})

describe('the tools apps need', () => {
  it('refuses to start or make an app in words while Node.js and gh are being fetched, then starts it on the fetched tools', async () => {
    let finish: () => void = () => {}
    const { service, makeApp, runs, home } = setup({ prepareTools: () => new Promise((resolve) => { finish = () => { resolve(['node']) } }) })
    makeApp('shop')
    const preparing = service.prepareTools()
    expect(() => { service.start('shop') }).toThrow(/Getting Node.js and GitHub's tool ready/u)
    expect(runs).toHaveLength(0)
    const fetched = toolDirs(home).node
    mkdirSync(fetched, { recursive: true })
    finish()
    await preparing
    service.start('shop')
    expect(runs[0]?.command.env.PATH?.split(delimiter)[0]).toBe(fetched)
  })

  it('lets apps try the computer\'s own tools when fetching failed', async () => {
    const { service, makeApp, runs } = setup({ prepareTools: () => Promise.reject(new Error('offline')) })
    makeApp('shop')
    await service.prepareTools()
    service.start('shop')
    expect(runs).toHaveLength(1)
  })
})

describe('start and stop', () => {
  it('starts npm run dev in the app folder, with the saved model key and without the desktop app\'s own keys', () => {
    const { service, makeApp, runs, home } = setup()
    const shop = makeApp('shop')
    saveModelKey(home, 'sk-abcdefghijklmnopqrstuvwxyz0123456789')
    service.start('shop')
    expect(runs).toHaveLength(1)
    expect(runs[0]?.command.program).toBe('npm')
    expect(runs[0]?.command.args).toEqual(['run', 'dev'])
    expect(runs[0]?.command.cwd).toBe(shop)
    const env = runs[0]!.command.env
    expect(env.DEEPSEEK_API_KEY).toBe('sk-abcdefghijklmnopqrstuvwxyz0123456789')
    expect(Object.keys(env).filter(key => /^(ACRYL_|DSH_|ELECTRON_)/u.test(key))).toEqual([])
    expect(env.HOME).toBe('/h')
    expect(service.state().apps[0]?.state).toBe('starting')
  })

  it('shows the address once the app prints it, and stopping ends it without calling it a failure', () => {
    const { service, makeApp, runs } = setup()
    makeApp('shop')
    service.start('shop')
    runs[0]!.say('> shop@0.1.0 dev\nlistening on http://127.0.0.1:3999/?token=abc\n')
    const running = service.state().apps[0]
    expect(running?.state).toBe('running')
    expect(running?.address).toBe('http://127.0.0.1:3999/?token=abc')
    service.start('shop')
    expect(runs).toHaveLength(1)
    service.stop('shop')
    expect(runs[0]?.stopped).toBe(true)
    const stopped = service.state().apps[0]
    expect(stopped?.state).toBe('stopped')
    expect(stopped?.failure).toBeUndefined()
  })

  it('reports why an app ended on its own with a non-zero code, until it is started again', () => {
    const { service, makeApp, runs } = setup()
    makeApp('shop')
    service.start('shop')
    runs[0]!.say('\u001b[31mError: port 3999 is taken\u001b[0m\n')
    runs[0]!.end(1)
    expect(service.state().apps[0]).toMatchObject({ state: 'stopped', failure: 'Error: port 3999 is taken' })
    service.start('shop')
    expect(service.state().apps[0]?.failure).toBeUndefined()
  })

  it('a Desktop app that was up and ends (its window closed) is stopped, not failed; one that ends before it is up has failed', () => {
    const { service, makeApp, runs } = setup()
    makeApp('csv', 'desktop')
    service.start('csv')
    runs[0]!.say('acrylblends host: http://127.0.0.1:3192/?token=t\n')
    runs[0]!.end(1)
    expect(service.state().apps[0]).toMatchObject({ state: 'stopped' })
    expect(service.state().apps[0]?.failure).toBeUndefined()
    service.start('csv')
    runs[1]!.say('Error: Cannot find module x\n')
    runs[1]!.end(1)
    expect(service.state().apps[0]?.failure).toBe('Error: Cannot find module x')
  })

  it('offers the newer registry release of an app\'s Blend and updates it with acrylblends update, starting a running app again', async () => {
    const { service, makeApp, runs } = setup()
    const folder = makeApp('notes')
    writeFileSync(join(folder, 'blend.yaml'), 'kind: Blueprint\nmetadata:\n  id: acrylblends.notes\n  version: 0.0.9\n')
    service.state()
    await service.blends()
    expect(service.state().apps[0]).toMatchObject({ version: '0.0.9', update: '0.1.0' })
    service.start('notes')
    runs[0]!.say('http://127.0.0.1:3999/?token=t\n')
    service.update('notes')
    expect(runs[0]!.stopped).toBe(true)
    expect(runs[1]!.command).toMatchObject({ program: 'npm', args: ['exec', '--yes', '@acryldev/blends@latest', '--', 'update'], cwd: folder })
    expect(service.state().job).toMatchObject({ status: 'running', step: expect.stringContaining('to 0.1.0') })
    writeFileSync(join(folder, 'blend.yaml'), 'kind: Blueprint\nmetadata:\n  id: acrylblends.notes\n  version: 0.1.0\n')
    runs[1]!.end(0)
    expect(service.state().job).toMatchObject({ status: 'done', step: expect.stringContaining('Starting it again') })
    expect(runs[2]!.command).toMatchObject({ program: 'npm', args: ['run', 'dev'] })
    expect(service.state().apps[0]?.update).toBeUndefined()
    expect(() => { service.update('notes') }).toThrow(/latest release/u)
  })

  it('builds an installer of an app with its own acrylblends pack, into the home\'s installers folder, and names the file it made (spec 052 T021)', () => {
    const { service, makeApp, runs, home } = setup()
    const folder = makeApp('notes')
    expect(() => { service.buildInstaller('notes') }).toThrow(/no ACRYL packages installed yet: start it once/u)
    mkdirSync(join(folder, 'node_modules', '@acryldev', 'blends'), { recursive: true })
    service.buildInstaller('notes')
    const out = join(home, 'installers', 'notes')
    expect(existsSync(out)).toBe(true)
    expect(runs[0]!.command).toMatchObject({ program: 'npm', args: ['exec', '--no', '--', 'acrylblends', 'pack', '--from', '.', '--product', 'notes', '--out', out], cwd: folder })
    expect(service.state().job).toMatchObject({ kind: 'build', status: 'running' })
    expect(() => { service.update('notes') }).toThrow(/still being worked on/u)
    runs[0]!.say('pack-blank-mac: packaging with npx electron-builder@26.15.7\n')
    runs[0]!.say(`pack-blank-mac: done: ${join(out, 'notes-1.0.0-arm64.dmg')} (212 MB)\n`)
    runs[0]!.end(0)
    expect(service.state().job).toMatchObject({ kind: 'build', status: 'done', installer: { file: join(out, 'notes-1.0.0-arm64.dmg'), folder: out, megabytes: 212 }, step: expect.stringContaining('notes-1.0.0-arm64.dmg (212 MB)') })
  })

  it('reports a build that ends without an installer as failed, with what the packer printed', () => {
    const { service, makeApp, runs } = setup()
    const folder = makeApp('notes')
    mkdirSync(join(folder, 'node_modules', '@acryldev', 'blends'), { recursive: true })
    service.buildInstaller('notes')
    runs[0]!.say('pack-blank-mac: npm install failed\n')
    runs[0]!.end(0)
    expect(service.state().job).toMatchObject({ kind: 'build', status: 'failed', message: expect.stringContaining('npm install failed') })
  })

  it('shares an app with the team: refused off GitHub or on a sign-in without workflow, then follows the release command to its link (spec 052 T061)', () => {
    const { service, makeApp, runs, home } = setup()
    const folder = makeApp('notes')
    expect(() => { service.teamRelease('notes') }).toThrow(/not on GitHub yet: save it to GitHub first/u)
    mkdirSync(join(folder, '.git'), { recursive: true })
    writeFileSync(join(folder, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/ana/notes.git\n')
    saveGithub(home, 'gho_abcdefghijklmnopqrstuvwxyz0123456789', 'ana', ['repo'])
    expect(service.github()).toMatchObject({ login: 'ana', workflow: false })
    expect(() => { service.teamRelease('notes') }).toThrow(/one more permission to build the installers \(workflow\): sign out of GitHub and sign in again/u)
    saveGithub(home, 'gho_abcdefghijklmnopqrstuvwxyz0123456789', 'ana', ['repo', 'workflow'])
    service.teamRelease('notes')
    expect(runs[0]!.command).toMatchObject({ program: 'node', args: [TEAM_RELEASE_CLI], cwd: folder })
    expect(runs[0]!.command.env?.['GH_TOKEN']).toBe('gho_abcdefghijklmnopqrstuvwxyz0123456789')
    runs[0]!.say('acryl-team: step: GitHub is building the installers: 2 of 5 steps done\n')
    expect(service.state().job).toMatchObject({ kind: 'release', status: 'running', step: 'GitHub is building the installers: 2 of 5 steps done.' })
    runs[0]!.say('acryl-team: release: https://github.com/ana/notes/releases/tag/v1.0.1\n')
    runs[0]!.end(0)
    expect(service.state().job).toMatchObject({ kind: 'release', status: 'done', link: 'https://github.com/ana/notes/releases/tag/v1.0.1' })
  })

  it('reports a team release that stopped with the command\'s own reason', () => {
    const { service, makeApp, runs, home } = setup()
    const folder = makeApp('notes')
    mkdirSync(join(folder, '.git'), { recursive: true })
    writeFileSync(join(folder, '.git', 'config'), '[remote "origin"]\n\turl = https://github.com/ana/notes.git\n')
    saveGithub(home, 'gho_abcdefghijklmnopqrstuvwxyz0123456789', 'ana', ['repo', 'workflow'])
    service.teamRelease('notes')
    runs[0]!.say('acryl-team: failed: the Release run ended failure: its log says why (https://github.com/ana/notes/actions/runs/7)\n')
    runs[0]!.end(1)
    expect(service.state().job).toMatchObject({ kind: 'release', status: 'failed', message: 'the Release run ended failure: its log says why (https://github.com/ana/notes/actions/runs/7)' })
  })

  it('says so when Node and npm are not on the machine', () => {
    const { service, makeApp, runs } = setup()
    makeApp('shop')
    service.start('shop')
    runs[0]!.end(127, true)
    expect(service.state().apps[0]?.failure).toMatch(/Node.js and npm were not found/u)
  })

  it('refuses an unknown app and a missing folder, and stops everything it started', () => {
    const { service, makeApp, runs, root } = setup()
    expect(() => service.start('nope')).toThrow(/no app "nope"/u)
    makeApp('gone')
    rmSync(join(root, 'ACRYL', 'gone'), { recursive: true })
    expect(() => service.start('gone')).toThrow(/is gone/u)
    makeApp('a'); makeApp('b')
    service.start('a'); service.start('b')
    expect(service.stopAll()).toEqual([])
    expect(runs.map(run => run.stopped)).toEqual([true, true])
  })

  it('on quit leaves a Desktop app whose window is up, with its output in a file, and stops a Web app and a Desktop app still starting', () => {
    const { service, makeApp, runs, home } = setup()
    makeApp('site'); makeApp('notes', 'desktop'); makeApp('draw', 'desktop')
    service.start('site'); service.start('notes'); service.start('draw')
    expect(runs[0]?.command.log).toBeUndefined()
    expect(runs[1]?.command).toMatchObject({ args: ['run', 'desktop'], log: join(home, 'logs', 'apps', 'notes.log') })
    expect(existsSync(join(home, 'logs', 'apps'))).toBe(true)
    runs[0]!.say('listening on http://127.0.0.1:4001/?token=a\n')
    runs[1]!.say('acrylblends host: http://127.0.0.1:4002/?token=b\n')
    expect(service.stopAll()).toEqual(['notes'])
    expect(runs.map(run => run.stopped)).toEqual([true, false, true])
  })
})

describe('+ New app', () => {
  it('runs acryl new in the chosen folder, lists the app with its surface when its blend.yaml appears, and adopts the process as the app\'s', () => {
    const { service, runs, root } = setup()
    const where = join(root, 'ACRYL')
    service.create({ where, name: 'shop', starter: 'notes', surface: 'desktop' })
    expect(runs[0]?.command).toMatchObject({ program: 'npm', args: ['exec', '--yes', '@acryldev/create-blends@latest', '--', 'shop', 'notes', '--no-install'], cwd: where })
    expect(service.state().job).toMatchObject({ name: 'shop', status: 'running', line: `cd ${where} && acryl new shop notes` })
    expect(service.state().apps).toEqual([])
    mkdirSync(join(where, 'shop'), { recursive: true })
    writeFileSync(join(where, 'shop', 'blend.yaml'), 'id: acrylblends.notes\n')
    runs[0]!.say('installing...\n')
    expect(service.state().apps[0]).toMatchObject({ id: 'shop', surface: 'desktop', state: 'starting', madeBy: 'person' })
    runs[0]!.say('http://127.0.0.1:3101/?token=t\n')
    expect(service.state().apps[0]).toMatchObject({ state: 'running', address: 'http://127.0.0.1:3101/?token=t' })
    expect(service.state().job?.status).toBe('done')
    service.stop('shop')
    expect(runs[0]?.stopped).toBe(true)
  })

  it('installs the dependencies of an app that has none before starting it, shows it as starting, and keeps npm\'s words when that fails', () => {
    const { service, makeApp, runs, home } = setup()
    const folder = makeApp('crm', 'desktop', false)
    service.start('crm')
    // The one install (@acryldev/launcher app-install-cli.mjs): the shared Program when one fits, then npm install, by the machine's Node.
    expect(runs[0]?.command).toMatchObject({ program: 'node', args: [expect.stringMatching(/app-install-cli\.mjs$/u), '--home', home, '--', 'install', '--loglevel', 'http'], cwd: folder })
    expect(service.state().apps[0]).toMatchObject({ state: 'starting' })
    mkdirSync(join(folder, 'node_modules'))
    runs[0]!.end(0)
    expect(runs[1]?.command).toMatchObject({ program: 'npm', args: ['run', 'desktop'], cwd: folder })
    const { service: other, makeApp: another, runs: otherRuns } = setup()
    another('shop', 'web', false)
    other.start('shop')
    otherRuns[0]!.say('npm error code ENOTFOUND\n')
    otherRuns[0]!.end(1)
    expect(other.state().apps[0]).toMatchObject({ state: 'stopped', failure: 'npm error code ENOTFOUND' })
    expect(otherRuns).toHaveLength(1)
  })

  it('starts a Desktop app with npm run desktop, so it opens in its own window', () => {
    const { service, makeApp, runs } = setup()
    const crm = makeApp('crm', 'desktop')
    service.start('crm')
    expect(runs[0]?.command).toMatchObject({ program: 'npm', args: ['run', 'desktop'], cwd: crm })
  })
  it('makes an app from a registry Blend with acryl new --from, and refuses both a starter and a Blend, or an id that could read as an option', () => {
    const { service, runs, root } = setup()
    const where = join(root, 'ACRYL')
    expect(() => { service.create({ where, name: 'notes', starter: 'blank', blend: 'acrylblends.notes', surface: 'web' }) }).toThrow(/starter or a Blend, not both/u)
    expect(() => { service.create({ where, name: 'notes', surface: 'web' }) }).toThrow(/starter or a Blend, not both/u)
    expect(() => { service.create({ where, name: 'notes', blend: '--yes', surface: 'web' }) }).toThrow(/not a Blend id/u)
    expect(runs).toHaveLength(0)
    service.create({ where, name: 'notes', blend: 'acrylblends.notes', surface: 'desktop' })
    expect(runs[0]?.command).toMatchObject({ program: 'npm', args: ['exec', '--yes', '@acryldev/create-blends@latest', '--', 'notes', '--from', 'acrylblends.notes', '--no-install'], cwd: where })
    expect(service.state().job?.line).toBe(`cd ${where} && acryl new notes --from acrylblends.notes`)
  })

  it('opens ACRYL ADE from <home>/ade: made from the registry the first time, then started on the surface asked for', () => {
    const { service, runs, home } = setup()
    service.openAde('web')
    expect(runs[0]?.command).toMatchObject({ args: ['exec', '--yes', '@acryldev/create-blends@latest', '--', 'ade', '--from', 'acryl.ade', '--no-install'], cwd: home })
    const ade = join(home, 'ade')
    mkdirSync(join(ade, 'node_modules'), { recursive: true })
    writeFileSync(join(ade, 'blend.yaml'), 'metadata:\n  id: acryl.ade\n')
    runs[0]!.say('made\n')
    runs[0]!.end(0)
    expect(runs[1]?.command).toMatchObject({ args: ['run', 'dev'], cwd: ade })
    runs[1]!.stop()
    service.openAde('desktop')
    expect(runs[2]?.command).toMatchObject({ args: ['run', 'desktop'], cwd: ade })
    expect(service.state().apps.map(app => app.blend)).toEqual(['acryl.ade'])
  })

  it('reads the registry once a minute, not on every look at the store', async () => {
    const { service, registry } = setup()
    expect((await service.blends()).map(blend => blend.id)).toEqual(['acrylblends.notes'])
    await service.blends()
    expect(registry.calls).toBe(1)
  })

  it('installs the dependencies of an app that arrives without them (a Blend from the registry), then starts it', () => {
    const { service, runs, root, home } = setup()
    const where = join(root, 'ACRYL')
    service.create({ where, name: 'notes', blend: 'acrylblends.notes', surface: 'desktop' })
    mkdirSync(join(where, 'notes'), { recursive: true })
    writeFileSync(join(where, 'notes', 'blend.yaml'), 'id: acrylblends.notes\n')
    runs[0]!.say('Next:\n  npm install\n')
    runs[0]!.end(0)
    expect(runs[1]?.command).toMatchObject({ program: 'node', args: [expect.stringMatching(/app-install-cli\.mjs$/u), '--home', home, '--', 'install', '--loglevel', 'http'], cwd: join(where, 'notes') })
    expect(service.state().job).toMatchObject({ status: 'running', step: expect.stringContaining('installing its dependencies') })
    // Output arrives in chunks: a line that ended stays its own line when the next chunk comes, and a half line is finished by the next chunk.
    runs[1]!.say('npm http fetch GET 200 a\n')
    runs[1]!.say('npm http fetch GET 200 b\nnpm http fe')
    runs[1]!.say('tch GET 200 c\n')
    expect(service.state().job?.output).toBe('npm http fetch GET 200 a\nnpm http fetch GET 200 b\nnpm http fetch GET 200 c')
    // Its card says it is starting, with the install's lines, not that it is stopped.
    expect(service.state().apps[0]).toMatchObject({ state: 'starting', output: expect.stringContaining('npm http fetch GET 200 c') })
    mkdirSync(join(where, 'notes', 'node_modules'))
    runs[1]!.end(0)
    expect(service.state().job?.status).toBe('done')
    expect(service.state().job?.message).toBeUndefined()
    expect(runs[2]?.command).toMatchObject({ program: 'npm', args: ['run', 'desktop'], cwd: join(where, 'notes') })
  })

  it('says why an install failed, in the words npm printed, and does not start the app', () => {
    const { service, runs, root } = setup()
    const where = join(root, 'ACRYL')
    service.create({ where, name: 'notes', blend: 'acrylblends.notes', surface: 'web' })
    mkdirSync(join(where, 'notes'), { recursive: true })
    writeFileSync(join(where, 'notes', 'blend.yaml'), 'id: acrylblends.notes\n')
    runs[0]!.say('created notes\n')
    runs[0]!.end(0)
    runs[1]!.say('npm error code ENOTFOUND\n')
    runs[1]!.end(1)
    expect(service.state().job).toMatchObject({ status: 'failed', message: 'npm error code ENOTFOUND' })
    expect(runs).toHaveLength(2)
  })

  it('counts a clean end with the app listed as made, and starts the app', () => {
    const { service, runs, root } = setup()
    const where = join(root, 'ACRYL')
    service.create({ where, name: 'shop', starter: 'blank', surface: 'web' })
    mkdirSync(join(where, 'shop', 'node_modules'), { recursive: true })
    writeFileSync(join(where, 'shop', 'blend.yaml'), 'metadata:\n  id: acrylblends.shop\n')
    runs[0]!.say('Next:\ncd shop\nnpm run dev\n')
    runs[0]!.end(0)
    expect(service.state().job?.status).toBe('done')
    expect(runs).toHaveLength(2)
    expect(runs[1]?.command).toMatchObject({ program: 'npm', args: ['run', 'dev'], cwd: join(where, 'shop') })
    expect(service.state().apps[0]).toMatchObject({ id: 'shop', blend: 'acrylblends.shop', state: 'starting' })
  })

  it('refuses a bad name, an existing folder, a second job, an unknown starter and the surface that is coming', () => {
    const { service, runs, root, makeApp } = setup()
    const where = join(root, 'ACRYL')
    const ask = (over: Partial<{ where: string, name: string, starter: string, blend: string, surface: 'web' | 'desktop' | 'tui' }>) => () => { service.create({ where, name: 'shop', starter: 'blank', surface: 'web', ...over }) }
    expect(ask({ name: 'My App' })).toThrow(/lower case letters, digits and dashes/u)
    expect(ask({ where: '~/ACRYL' })).toThrow(/whole folder path/u)
    expect(ask({ starter: 'nope' })).toThrow(/no starter/u)
    expect(ask({ surface: 'tui' })).toThrow(/CLI \(TUI\) apps are coming/u)
    makeApp('taken')
    expect(ask({ name: 'taken' })).toThrow(/already a folder named taken/u)
    expect(runs).toHaveLength(0)
    ask({})()
    expect(ask({ name: 'other' })).toThrow(/still being made/u)
  })

  it('says why an app could not be made, in the words the command printed', () => {
    const { service, runs, root } = setup()
    service.create({ where: join(root, 'ACRYL'), name: 'shop', starter: 'blank', surface: 'web' })
    runs[0]!.say('npm error code ENOTFOUND\n')
    runs[0]!.end(1)
    expect(service.state().job).toMatchObject({ status: 'failed', message: 'npm error code ENOTFOUND' })
    service.create({ where: join(root, 'ACRYL'), name: 'second', starter: 'blank', surface: 'web' })
    expect(runs).toHaveLength(2)
  })
})

describe('what a started app inherits', () => {
  it('drops the desktop app\'s own keys, and adds where Node usually lives to a short PATH on Unix', () => {
    const env = appEnvironment({ PATH: '/usr/bin:/bin', ACRYL_HOME: 'x', ACRYLBLENDS_HOME: 'h', ACRYLBLENDS_ROOT: 'r', ACRYLBLENDS_PORT: '3430', DSH_HOME: 'y', ELECTRON_RUN_AS_NODE: '1', npm_config_x: 'z', PORT: '1', KEEP: 'me' }, 'darwin')
    expect(env).toEqual({ PATH: '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin', KEEP: 'me' })
    expect(appEnvironment({ PATH: 'C:\\x' }, 'win32')).toEqual({ PATH: 'C:\\x' })
  })
})

describe('plugins of a running app', () => {
  const plan = { owner: 'inboxxobni', repo: 'demo', version: '0.1.0', visibility: 'public', license: 'MIT', createsRepository: true, files: ['index.ts'], integrity: 'sha512-x', digest: 'abc', pullLine: 'npm run acryl -- plugin pull github:inboxxobni/demo@0.1.0@sha256:abc' }

  it('lists what the app\'s door lists, naming the pulled ones, and says so when the app is not running', async () => {
    const { service, makeApp, doorCalls, doorAnswers } = setup()
    const folder = makeApp('shop')
    doorAnswers.set('plugin-list', { ok: true, value: [{ name: 'hello', version: 'e4bc', state: 'active' }, { name: 'pomodoro', version: '6388', state: 'active', pulledFrom: 'github:a/b@0.1.0', author: 'a' }, { nope: 1 }] })
    expect(await service.plugins('shop')).toEqual([
      { name: 'hello', version: 'e4bc', state: 'active' },
      { name: 'pomodoro', version: '6388', state: 'active', pulledFrom: 'github:a/b@0.1.0', author: 'a' },
    ])
    expect(doorCalls[0]).toEqual({ folder, verb: 'plugin-list', args: {} })
    doorAnswers.set('plugin-list', new DoorUnavailable('the app is not running: start it from this screen, then try again'))
    await expect(service.plugins('shop')).rejects.toThrow(LauncherRefusal)
    await expect(service.plugins('nope')).rejects.toThrow(/no app "nope"/u)
  })

  it('pulls from a source through the door, refuses a source that could read as an option, and relays the door\'s refusal', async () => {
    const { service, makeApp, doorCalls, doorAnswers } = setup()
    makeApp('shop')
    doorAnswers.set('plugin-pull', { ok: true, text: 'installed pomodoro' })
    doorAnswers.set('plugin-list', { ok: true, value: [{ name: 'pomodoro', version: '1', state: 'active', pulledFrom: 'github:a/b@0.1.0' }] })
    const result = await service.pullPlugin('shop', ' github:a/b@0.1.0 ')
    expect(result.text).toBe('installed pomodoro')
    expect(result.plugins).toHaveLength(1)
    expect(doorCalls.find(call => call.verb === 'plugin-pull')?.args).toEqual({ source: 'github:a/b@0.1.0' })
    await expect(service.pullPlugin('shop', '--force')).rejects.toThrow(/say where the plugin is/u)
    doorAnswers.set('plugin-pull', { ok: false, code: 'refused', message: 'a/b has no release v9. nothing was installed.' })
    await expect(service.pullPlugin('shop', 'github:a/b@9')).rejects.toThrow('has no release v9')
  })

  it('reads the publish plan without sending anything, then sends only the plan the person confirmed', async () => {
    const { service, makeApp, doorCalls, doorAnswers } = setup()
    makeApp('shop')
    doorAnswers.set('plugin-publish', { ok: true, value: plan })
    expect(await service.publishPlan({ id: 'shop', plugin: 'demo', owner: 'inboxxobni' })).toEqual(plan)
    expect(doorCalls.at(-1)).toMatchObject({ verb: 'plugin-publish', args: { name: 'demo', owner: 'inboxxobni' } })
    expect(doorCalls.some(call => call.verb === 'publish-confirmed')).toBe(false)

    doorAnswers.set('publish-confirmed', { ok: true, value: { ok: true, releaseUrl: 'https://github.com/inboxxobni/demo/releases/tag/v0.1.0', pullLine: plan.pullLine } })
    expect(await service.publish({ id: 'shop', plugin: 'demo', owner: 'inboxxobni', plan })).toEqual({ releaseUrl: 'https://github.com/inboxxobni/demo/releases/tag/v0.1.0', pullLine: plan.pullLine })
    expect(doorCalls.at(-1)).toMatchObject({ verb: 'publish-confirmed', args: { name: 'demo', owner: 'inboxxobni', confirm: plan } })

    doorAnswers.set('publish-confirmed', { ok: true, value: { ok: false, reason: 'this plugin\'s publish changed since you confirmed it', next: 'review it again' } })
    await expect(service.publish({ id: 'shop', plugin: 'demo', plan })).rejects.toThrow('Not published: this plugin\'s publish changed since you confirmed it. review it again')
  })

  it('shares a whole app through the app\'s own command: the plan sends nothing, the yes hands that plan back, a refusal is said in words', async () => {
    const { service, makeApp, runs } = setup()
    const folder = makeApp('shop')
    await expect(service.sharePlan({ id: 'shop' })).rejects.toThrow(/made before apps could share themselves.*npx @acryldev\/blends@latest upgrade/u)
    expect(runs).toHaveLength(0)
    mkdirSync(join(folder, 'plugins', 'save'), { recursive: true })
    writeFileSync(join(folder, 'plugins', 'save', 'share-cli.ts'), '')
    await expect(service.sharePlan({ id: 'shop', owner: '--force' })).rejects.toThrow('is not a GitHub account name')

    const sharePlan = { repository: 'inboxxobni/shop', create: true, visibility: 'private' as const, changes: 2 }
    const asked = service.sharePlan({ id: 'shop', owner: 'inboxxobni' })
    await Promise.resolve()
    expect(runs.at(-1)?.command).toMatchObject({ program: 'node', args: [join('plugins', 'save', 'share-cli.ts'), '--json', '--owner', 'inboxxobni'], cwd: folder })
    runs.at(-1)?.say(`${JSON.stringify(sharePlan)}\n`)
    runs.at(-1)?.end(0)
    expect(await asked).toEqual(sharePlan)

    const sent = service.share({ id: 'shop', owner: 'inboxxobni', plan: sharePlan })
    await Promise.resolve()
    const confirm = runs.at(-1)?.command.args.at(-1) ?? ''
    expect(runs.at(-1)?.command.args.slice(0, -1)).toEqual([join('plugins', 'save', 'share-cli.ts'), '--json', '--owner', 'inboxxobni', '--confirm'])
    expect(JSON.parse(Buffer.from(confirm, 'base64url').toString('utf8'))).toEqual(sharePlan)
    runs.at(-1)?.say('{"ok":true,"remote":"https://github.com/inboxxobni/shop.git","created":true,"commit":"abc"}\n')
    runs.at(-1)?.end(0)
    expect(await sent).toEqual({ remote: 'https://github.com/inboxxobni/shop.git', created: true })

    const refused = service.share({ id: 'shop', plan: sharePlan })
    await Promise.resolve()
    runs.at(-1)?.say('{"ok":false,"reason":"the app changed since this plan was shown, so nothing was sent. Read the new plan and confirm it"}\n')
    runs.at(-1)?.end(1)
    await expect(refused).rejects.toThrow('Not shared: the app changed since this plan was shown')
  })

  it('refuses a plugin name, account or license that is not one, before the door is asked', async () => {
    const { service, makeApp, doorCalls } = setup()
    makeApp('shop')
    await expect(service.publishPlan({ id: 'shop', plugin: '../x' })).rejects.toThrow(/not a plugin name/u)
    await expect(service.publishPlan({ id: 'shop', plugin: 'demo', owner: '-rf' })).rejects.toThrow(/not a GitHub account/u)
    await expect(service.publishPlan({ id: 'shop', plugin: 'demo', license: 'x y' })).rejects.toThrow(/not a license/u)
    expect(doorCalls).toHaveLength(0)
  })
})

describe('the assistant\'s folder', () => {
  it('is the apps folder, made when it was not there', () => {
    const { service, appsFolder } = setup()
    expect(existsSync(appsFolder)).toBe(false)
    expect(service.assistantFolder()).toBe(appsFolder)
    expect(existsSync(appsFolder)).toBe(true)
    expect(service.assistantFolder()).toBe(appsFolder)
  })
})

describe('links from the OS (T111)', () => {
  it('accepts a Blend in the catalog as the one pending request, without making an app or running anything', async () => {
    const { service, runs, registry } = setup()
    const incoming = await service.openLink('acryl://blend/acrylblends.notes')
    expect(incoming?.blend?.id).toBe('acrylblends.notes')
    expect(incoming?.problem).toBeUndefined()
    expect(incoming?.nonce).toMatch(/^[0-9a-f-]{36}$/u)
    expect(service.state().incoming).toEqual(incoming)
    expect(runs).toHaveLength(0)
    expect(registry.calls).toBeGreaterThan(0)
  })

  it('refuses an unknown id, a malformed link and an unreadable registry as values, installing nothing', async () => {
    const { service, runs } = setup()
    const unknown = await service.openLink('acryl://blend/acrylblends.unknown')
    expect(unknown?.blend).toBeUndefined()
    expect(unknown?.problem).toBe('That link names a Blend that is not in the registry: acrylblends.unknown. Nothing was installed.')
    expect(service.state().incoming).toEqual(unknown)
    const malformed = await service.openLink('acryl://new?blend=acrylblends.notes')
    expect(malformed?.problem).toMatch(/^That link is not an acryl:\/\/blend\/<registry id> link/u)
    expect(malformed?.nonce).not.toBe(unknown?.nonce)
    const down = setup({ blends: async () => { throw new Error('offline') } })
    const unreadable = await down.service.openLink('acryl://blend/acrylblends.notes')
    expect(unreadable?.problem).toBe('The Blend registry could not be read, so the link could not be checked. Nothing was installed.')
    expect(runs).toHaveLength(0)
    expect(down.runs).toHaveLength(0)
  })

  it('acknowledges the pending request only by its nonce, and a newer link replaces an older one', async () => {
    const { service } = setup()
    const first = await service.openLink('acryl://blend/acrylblends.notes')
    const second = await service.openLink('acryl://blend/acrylblends.unknown')
    expect(service.state().incoming?.nonce).toBe(second?.nonce)
    service.ackIncoming('stale-nonce')
    expect(service.state().incoming?.nonce).toBe(second?.nonce)
    service.ackIncoming(first?.nonce ?? '')
    expect(service.state().incoming?.nonce).toBe(second?.nonce)
    service.ackIncoming(second?.nonce ?? '')
    expect(service.state().incoming).toBeUndefined()
  })

  it('ignores more than 5 links in 10 s, leaving the pending request as it was', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
      const { service } = setup()
      const accepted = []
      for (let i = 0; i < 5; i += 1) accepted.push(await service.openLink('acryl://blend/acrylblends.notes'))
      const pending = service.state().incoming?.nonce
      expect(pending).toBe(accepted.at(-1)?.nonce)
      expect(await service.openLink('acryl://blend/acrylblends.notes')).toBeUndefined()
      expect(service.state().incoming?.nonce).toBe(pending)
      vi.setSystemTime(new Date('2026-12-18T12:00:09.999Z'))
      expect(await service.openLink('acryl://blend/acrylblends.notes')).toBeUndefined()
      vi.setSystemTime(new Date('2026-12-18T12:00:10.001Z'))
      const after = await service.openLink('acryl://blend/acrylblends.notes')
      expect(after?.blend?.id).toBe('acrylblends.notes')
      expect(after?.nonce).not.toBe(pending)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Share live through the app door', () => {
  const statusOf = (over: Record<string, unknown> = {}) => ({ ok: true, value: { available: true, phase: 'live', url: 'https://shop.webboxes.ai', gate: false, web: 'https://webboxes.ai', ...over } })

  it('lists each app whose door answers, marks an old app as needing the update, and never passes a key through', async () => {
    const a = setup({ shareLiveAvailable: async () => true })
    a.makeApp('shop')
    a.doorAnswers.set('share-live:status', { ok: true, value: { ...statusOf().value, key: 'k'.repeat(43) } })
    const views = await a.service.shareStatuses()
    expect(views.shop).toEqual({ available: true, phase: 'live', present: true, url: 'https://shop.webboxes.ai', gate: false, web: 'https://webboxes.ai' })
    expect(JSON.stringify(views)).not.toContain('k'.repeat(43))
    expect(a.doorCalls.at(-1)).toMatchObject({ verb: 'share-live:status', args: { op: 'status' } })

    const b = setup({ shareLiveAvailable: async () => true })
    b.makeApp('old')
    b.doorAnswers.set('share-live:status', { ok: false, code: 'unavailable' })
    expect(await b.service.shareStatuses()).toEqual({ old: { available: true, phase: 'off', present: false } })

    const c = setup({ shareLiveAvailable: async () => true })
    c.makeApp('away')
    c.doorAnswers.set('share-live:status', new DoorUnavailable('the app is not running: start it from this screen, then try again'))
    expect(await c.service.shareStatuses()).toEqual({})
  })

  it('describe lists the routes with their declared risk, and start, stop and cancel forward the op', async () => {
    const { service, makeApp, doorAnswers, doorCalls } = setup({ shareLiveAvailable: async () => true })
    makeApp('shop')
    doorAnswers.set('share-live:describe', { ok: true, value: { available: true, gate: false, web: 'https://webboxes.ai', routes: [{ method: 'GET', path: '/', kind: 'app' }, { method: 'POST', path: '/api/chat', kind: 'app', risk: 'key' }, { method: 'GET', path: '/api/state', kind: 'support', risk: 'nonsense' }] } })
    expect(await service.shareDescribe('shop')).toEqual({
      available: true, gate: false, web: 'https://webboxes.ai',
      routes: [{ method: 'GET', path: '/', kind: 'app' }, { method: 'POST', path: '/api/chat', kind: 'app', risk: 'key' }, { method: 'GET', path: '/api/state', kind: 'support' }],
    })
    doorAnswers.set('share-live:start', { ok: true, value: { available: true, phase: 'approving', code: 'ABCD-EFGH', approveUrl: 'https://webboxes.ai/share/allow?code=ABCD-EFGH', gate: false, web: 'https://webboxes.ai' } })
    expect(await service.shareStart('shop')).toMatchObject({ phase: 'approving', code: 'ABCD-EFGH', present: true })
    doorAnswers.set('share-live:stop', statusOf({ phase: 'stopped' }))
    expect(await service.shareStop('shop')).toMatchObject({ phase: 'stopped', url: 'https://shop.webboxes.ai' })
    doorAnswers.set('share-live:cancel', statusOf({ phase: 'off' }))
    expect(await service.shareCancel('shop')).toMatchObject({ phase: 'off' })
    expect(doorCalls.map(call => call.verb).filter(verb => verb.startsWith('share-live:'))).toEqual(['share-live:describe', 'share-live:start', 'share-live:stop', 'share-live:cancel'])
    doorAnswers.set('share-live:stop', statusOf({ phase: 'stopped', stopUnconfirmed: true }))
    expect(await service.shareStop('shop')).toMatchObject({ phase: 'stopped', stopUnconfirmed: true })
    doorAnswers.set('share-live:start', { ok: false, code: 'failed', message: 'Could not reach https://webboxes.ai. Try again in a minute.' })
    await expect(service.shareStart('shop')).rejects.toThrow('Could not reach https://webboxes.ai')
  })

  it('a Desktop app that keeps running after Control Center quits still reports its live share when Control Center opens again', async () => {
    const { service, ports, makeApp, runs, doorAnswers } = setup({ shareLiveAvailable: async () => true })
    makeApp('crm', 'desktop')
    service.start('crm')
    runs[0]!.say('listening on http://127.0.0.1:3111/?token=t')
    expect(service.state().apps[0]?.state).toBe('running')
    doorAnswers.set('share-live:status', statusOf({ url: 'https://crm.webboxes.ai' }))
    expect(service.stopAll()).toEqual(['crm'])
    expect(runs[0]!.stopped).toBe(false)
    // The app's own plugin keeps the tunnel; a new Control Center reads the state from its door.
    const reopened = new LauncherService(ports)
    const shares = await reopened.shareStatuses()
    expect(shares.crm).toMatchObject({ available: true, phase: 'live', present: true, url: 'https://crm.webboxes.ai' })
  })
})
