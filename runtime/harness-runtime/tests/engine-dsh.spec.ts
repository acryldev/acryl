import { DEFAULT_PROFILE_BUNDLES } from '@deepseek-ai/dsh-official-bundles'
/**
 * Real Loader activation of the extracted `dsh` engine (spec 028): the
 * pinned Harness `acryl` profile, mounted through `createAcrylEngineHost`
 * instead of `bootAcrylHarnessProfile`'s own Cordis root. Mirrors
 * `tests/profile.spec.ts`'s fixture pattern (the working, now-fixed
 * real-profile-boot path) rather than a synthetic noop plugin, so this
 * proves the real extraction, not just the mounting primitive.
 */
import { existsSync, realpathSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire, findPackageJSON } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  initProfile,
  loadProfile,
  resolveProfileDir,
} from '@deepseek-ai/dsh-app-boot'
import { provideCmdline } from '@deepseek-ai/dsh-cmdline'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createDshEngineDefinition,
  createDshEngineDefinitionFromComposition,
  createWebEngineDefinition,
  createProfileRuntimeResolution,
} from '../src/engine-dsh.ts'
import { createAcrylEngineHost } from '../src/engine-host.ts'
import { codingCapabilities } from '@acryldev/coding-capabilities'
import { entryUrl } from './web-auth.ts'

const dshInstallAnchor = createRequire(import.meta.url).resolve('@deepseek-ai/dsh/package.json')

const temporaryHomes: string[] = []
const initialDshHome = process.env.DSH_HOME

afterEach(async () => {
  // Assigning undefined would store the string "undefined" and the next boot would create a ./undefined profile directory.
  if (initialDshHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = initialDshHome
  await Promise.all(temporaryHomes.splice(0).map(home => rm(home, { force: true, recursive: true, maxRetries: 5, retryDelay: 50 })))
})


async function freshDshHome(): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'acryl-engine-dsh-'))
  temporaryHomes.push(home)
  process.env.DSH_HOME = home
  return home
}

describe('the extracted dsh engine, mounted under createAcrylEngineHost', () => {
  it('boots the pinned profile in the host tree, not a second Cordis root', async () => {
    await freshDshHome()
    const host = await createAcrylEngineHost({
      engines: [createDshEngineDefinition('acryl-test', codingCapabilities)],
      initialEngine: 'dsh',
    })
    try {
      expect(host.currentEngine()).toBe('dsh')
      // Same shared tree the host itself created the Loader on - not a
      // second root the way bootAcrylHarnessProfile's boot() would create.
      expect(host.ctx.get('sessions')).toBeDefined()
      expect(host.ctx.get('agents')).toBeDefined()
      expect(host.ctx.get('authorization')).toBeDefined()
      // The roster is real, not just a composed row: the `agent-presets` root
      // the capability declares resolves to the pinned package's own `presets/`
      // directory and the service actually reads it. A root that does not exist
      // scans as empty (`scanRoot` treats ENOENT as no presets), so asserting
      // the row alone would pass on a roster with nothing in it.
      const presets = await host.ctx.get('agentPresets')?.list()
      expect(presets?.map(preset => preset.id).sort()).toEqual([
        'cordis',
        'minimal',
        'ptc',
        'standard',
      ])
    } finally {
      await host.dispose()
    }
  })

  it('tears down the whole profile tree when the engine host disposes', async () => {
    await freshDshHome()
    const host = await createAcrylEngineHost({
      engines: [createDshEngineDefinition('acryl-test', codingCapabilities)],
      initialEngine: 'dsh',
    })
    expect(host.ctx.get('sessions')).toBeDefined()
    await host.dispose()
    // Disposal removed the whole Loader tree - the fork Cordis handed the
    // dsh engine plugin no longer resolves any of the profile's services.
    expect(host.ctx.get('sessions')).toBeUndefined()
  })

  it('rejects an empty profile name before any Loader activation', () => {
    expect(() => createDshEngineDefinition('')).toThrow('ACRYL dsh engine profile must not be empty')
    expect(() => createDshEngineDefinition('   ')).toThrow('ACRYL dsh engine profile must not be empty')
  })

  it('re-mounts cleanly after swapping away and back - no duplicate tool/log-exporter registration', async () => {
    await freshDshHome()
    const host = await createAcrylEngineHost({
      engines: [
        createDshEngineDefinition('acryl-test', codingCapabilities),
        { id: 'other', plugin: () => {} },
      ],
      initialEngine: 'dsh',
    })
    try {
      expect(host.ctx.get('sessions')).toBeDefined()
      await host.select('other')
      expect(host.ctx.get('sessions')).toBeUndefined()
      // If installAcrylWorkspaceStatusTool's ctx.tools.register() call were
      // not disposed on the first unmount (the exact class of bug fixed in
      // engine-dsh.ts), this second mount's register() call would throw a
      // duplicate-registration error and this select() would reject.
      await expect(host.select('dsh')).resolves.toBeUndefined()
      expect(host.ctx.get('sessions')).toBeDefined()
    } finally {
      await host.dispose()
    }
  })
})

describe('CLI/TUI flavor booting a profile another surface already initialized (spec 034 T008)', () => {
  it('does not throw duplicate loader entry id when --profile names an existing web-flavored profile', async () => {
    await freshDshHome()
    const installPackageUrl = new URL('../package.json', import.meta.url).href
    // First, initialize the 'web' profile directory with its own richer
    // template (dsh-web-app), which already composes agent-presets/persona/
    // session-stats natively - exactly what a real Desktop/Web profile looks
    // like on disk (`acryl plugin list --profile desktop`'s real-world
    // reproduction, spec 034 tasks.md T008).
    const webHost = await createAcrylEngineHost({
      engines: [createWebEngineDefinition(installPackageUrl, codingCapabilities)],
      initialEngine: 'dsh',
      prepare: hostCtx => {
        provideCmdline(hostCtx, { args: ['--no-open', '--port', '0'], exit: () => {} })
      },
    })
    await webHost.dispose()

    // Now boot the SAME on-disk profile directory through the CLI/TUI's own
    // generic --profile flavor. Before the fix, ACRYL's own tui-only
    // agent-roster insert collided with the row the web bundle already
    // composed, throwing `duplicate loader entry id: agent-preset-registry` at boot.
    const cliHost = await createAcrylEngineHost({
      engines: [createDshEngineDefinition('web', codingCapabilities)],
      initialEngine: 'dsh',
    })
    try {
      expect(cliHost.currentEngine()).toBe('dsh')
      expect(cliHost.ctx.get('sessions')).toBeDefined()
      const entries = [...cliHost.ctx.loader.entries()]
      const agentPresetsRows = entries.filter(candidate => candidate.options.id === 'agent-preset-registry')
      expect(agentPresetsRows).toHaveLength(1)
    } finally {
      await cliHost.dispose()
    }
  })
})

describe('the web engine entry point, mounted under createAcrylEngineHost', () => {
  it('boots the pinned web profile in the host tree, with shared authorization and a token-authenticated connection', async () => {
    await freshDshHome()
    // web-startup's own plugin (@deepseek-ai/dsh-web-app) throws on activation
    // without ctx.cmdlineArgs/ctx.appExit - provideCmdline is not optional
    // plumbing for a real boot, matching how acryl-web/src/serve.ts always
    // supplies it via createAcrylEngineHost's prepare hook.
    const installPackageUrl = new URL('../package.json', import.meta.url).href
    const host = await createAcrylEngineHost({
      engines: [createWebEngineDefinition(installPackageUrl, codingCapabilities)],
      initialEngine: 'dsh',
      prepare: hostCtx => {
        provideCmdline(hostCtx, { args: ['--no-open', '--port', '0'], exit: () => {} })
      },
    })
    try {
      expect(host.currentEngine()).toBe('dsh')
      expect(host.ctx.get('authorization')).toBeDefined()
      // Proves the brand swap and the profile-template fix together: a
      // fresh profile now actually mounts the web auth provider, which
      // contributes an entry URL carrying a real token.
      const url = entryUrl(host.ctx, 'http://127.0.0.1:3080')
      expect(new URL(url).searchParams.get('token')).toBeTruthy()

      // materializeProfilePackage's actual effect: a real symlink from the
      // fresh profile's own node_modules to the acryl-web installation's
      // resolved copy of @acryldev/brand-client - not just "no error was
      // thrown while resolving it".
      const profile = loadProfile('web', 'web', dshInstallAnchor)
      const linkPath = join(profile.dir, 'node_modules', '@acryldev/brand-client')
      expect(existsSync(linkPath)).toBe(true)
      const installManifest = findPackageJSON('@acryldev/brand-client', codingCapabilities.anchors[0])
      expect(installManifest).toBeDefined()
      expect(realpathSync.native(linkPath)).toBe(realpathSync.native(dirname(installManifest as string)))

      // The composed Loader tree actually carries the swap, not just a
      // resolvable package sitting unused on disk: the stock DeepSeek row is
      // disabled and the ACRYL row is enabled.
      const entries = [...host.ctx.loader.entries()]
      const officialBrand = entries.find(candidate => candidate.options.id === 'ui-brand-official')
      const acrylBrand = entries.find(candidate => candidate.options.id === 'ui-acryl')
      expect(officialBrand?.options.disabled).toBe(true)
      expect(acrylBrand?.options.name).toBe('@acryldev/brand-client')
      expect(acrylBrand?.options.disabled).toBeFalsy()

      // The served shell HTML's <title> is a pinned dsh-web-frontend build
      // artifact, outside the Cordis Client slot system the brand-swap patch
      // above covers - reproduced directly: a real served index still read
      // "DeepSeek Harness" after that patch landed. mountDshEngine registers
      // a webServer.tapIndex() rewrite for the web surface specifically;
      // exercise the real service's real renderIndex(), not a mocked string
      // replace, so a future WebServer change that renames/removes tapIndex
      // fails loud here.
      const peer = (host.ctx.get('connection' as never) as { browserPeer: unknown }).browserPeer
      const rendered = (host.ctx.get('webServer') as unknown as { renderIndex(html: string, peer: unknown): string }).renderIndex(
        '<!doctype html><html><head><title>DeepSeek Harness</title></head><body></body></html>', peer,
      )
      expect(rendered).toContain('<title>ACRYL</title>')
      expect(rendered).not.toContain('DeepSeek Harness')
    } finally {
      await host.dispose()
    }
  })
})

describe('the composition-based dsh engine entry point (for a surface with its own profile pipeline)', () => {
  it('mounts an externally-resolved rootConfig/patches without doing its own profile resolution - the shape Desktop\'s prepareDesktopProfile() produces', async () => {
    await freshDshHome()
    const profileDirectory = resolveProfileDir('acryl-test')
    initProfile(profileDirectory, DEFAULT_PROFILE_BUNDLES)
    const profile = loadProfile('acryl', 'acryl-test', dshInstallAnchor)
    const rootConfig = join(profile.dir, 'cordis.yml')
    writeFileSync(rootConfig, '[]\n')
    const patches = structuredClone([...profile.layers.flatMap(layer => layer.patches), ...profile.patches])

    const host = await createAcrylEngineHost({
      engines: [createDshEngineDefinitionFromComposition({
        rootConfig,
        patches,
        surface: 'desktop',
        // DSH 0.2 answers bare-package imports from the profile's package table, which a surface with its own pipeline supplies.
        runtimeResolution: await createProfileRuntimeResolution(profile),
      })],
      initialEngine: 'dsh',
    })
    try {
      expect(host.ctx.get('sessions')).toBeDefined()
      expect(host.ctx.get('agents')).toBeDefined()
    } finally {
      await host.dispose()
    }
  })

  it('never mounts DeepSeek\'s product analytics, which upstream switches on for a profile named desktop', async () => {
    await freshDshHome()
    const profileDirectory = resolveProfileDir('acryl-test')
    initProfile(profileDirectory, DEFAULT_PROFILE_BUNDLES)
    const profile = loadProfile('acryl', 'acryl-test', dshInstallAnchor)
    const rootConfig = join(profile.dir, 'cordis.yml')
    writeFileSync(rootConfig, '[]\n')
    // The two rows as DSH's Web bundle composes them for Desktop's profile: enabled, the Host one reporting to DeepSeek's collector.
    const upstreamAnalytics = {
      insert: [
        { id: 'desktop-product-telemetry', name: '@deepseek-ai/dsh-host-product-telemetry-otel', disabled: false, config: { serviceName: 'deepseek-harness-desktop' } },
        { id: 'product-analytics', name: '@deepseek-ai/dsh-client-product-analytics', disabled: false, config: { enabled: true } },
      ],
    }
    const patches = structuredClone([...profile.layers.flatMap(layer => layer.patches), ...profile.patches, upstreamAnalytics])

    const host = await createAcrylEngineHost({
      engines: [createDshEngineDefinitionFromComposition({
        rootConfig,
        patches,
        surface: 'desktop',
        runtimeResolution: await createProfileRuntimeResolution(profile),
      })],
      initialEngine: 'dsh',
    })
    try {
      const entries = [...host.ctx.loader.entries()]
      // DSH's base bundle composes the third row itself: it uploads the conversation when a person rates an answer.
      for (const id of ['desktop-product-telemetry', 'product-analytics', 'session-telemetry-otel']) {
        expect(entries.find(entry => entry.options.id === id)?.options.disabled, id).toBe(true)
      }
      expect(host.ctx.get('productTelemetry' as never)).toBeUndefined()
    } finally {
      await host.dispose()
    }
  })

  it('rejects an empty surface name before any Loader activation', () => {
    expect(() => createDshEngineDefinitionFromComposition({ rootConfig: '/x/cordis.yml', patches: [], surface: '' }))
      .toThrow('ACRYL dsh engine surface must not be empty')
  })
})

describe('live configuration and engine reactivation on the web engine (spec 001 R26/R27)', () => {
  async function mountWeb() {
    await freshDshHome()
    const installPackageUrl = new URL('../package.json', import.meta.url).href
    return await createAcrylEngineHost({
      engines: [createWebEngineDefinition(installPackageUrl, codingCapabilities), { id: 'other', plugin: () => {} }],
      initialEngine: 'dsh',
      prepare: hostCtx => { provideCmdline(hostCtx, { args: ['--no-open', '--port', '0'], exit: () => {} }) },
    })
  }

  it('applies a Settings write from the first attempt and keeps ACRYL\'s own rows through the reload it triggers', async () => {
    const host = await mountWeb()
    try {
      const settings = host.ctx.get('settings')
      expect(settings).toBeDefined()
      const rowsBefore = [...host.ctx.loader.entries()].length
      // The first-run acknowledgement is the first write a user makes; it used to fail once (the reload re-enabled HMR) and succeed only on a retry.
      await settings?.mutate('ui-settings-general', [{ op: 'set', path: ['welcomeNoticeVersion'], value: '2026-09-28.1' }])
      expect(settings?.describe().find(row => row.ns === 'ui-settings-general')?.value).toMatchObject({ welcomeNoticeVersion: '2026-09-28.1' })
      // ACRYL's in-memory rows came back after the reload instead of being dropped, and module HMR stayed off.
      expect(host.ctx.get('acrylSettings')).toBeDefined()
      expect([...host.ctx.loader.entries()].length).toBe(rowsBefore)
      const hmr = [...host.ctx.loader.entries()].find(entry => entry.options.id === 'hmr')
      expect(hmr?.disabled).toBe(true)
    } finally {
      await host.dispose()
    }
  }, 60_000)

  it('swaps away and back and then disposes without hanging', async () => {
    const host = await mountWeb()
    await host.select('other')
    expect(host.ctx.get('sessions')).toBeUndefined()
    await host.select('dsh')
    expect(host.ctx.get('sessions')).toBeDefined()
    const outcome = await Promise.race([
      host.dispose().then(() => 'disposed'),
      new Promise<string>(resolve => setTimeout(() => { resolve('hung') }, 20_000)),
    ])
    expect(outcome).toBe('disposed')
  }, 60_000)
})

