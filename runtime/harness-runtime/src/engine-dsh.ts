/**
 * The `dsh` engine provider (spec 028): mounts the pinned Harness profile as
 * one Loader row under `createAcrylEngineHost`'s persistent root, instead of
 * the second Cordis root `boot()`/`bootAcrylHarnessProfile` creates. Performs
 * the identical composition - the HMR guard, workspace-status/session-log-
 * exporter wiring - so selecting `dsh` behaves exactly like today's direct
 * boot (SC-004).
 *
 * Two entry points share the mounting primitive (`mountDshEngine`) but differ
 * in where the composition comes from: {@link createDshEngineDefinition} is
 * the CLI/TUI flavor, resolving a named profile through this package's own
 * profile system; {@link createDshEngineDefinitionFromComposition} takes an
 * already-resolved `{rootConfig, patches, bareModuleBaseUrl}` a surface with
 * its own profile pipeline (Desktop's `prepareDesktopProfile()`) produced
 * itself. Neither does the other's job.
 *
 * `mountRootInclude` (unlike `boot()`) composes onto an already-initialized
 * Loader rather than creating its own, but it does not scope the Include row
 * it creates to the calling plugin's own fiber - this plugin owns and
 * removes it explicitly via `ctx.effect()`. Verified with a real Loader
 * activation in `tests/engine-host-mount-root-include.spec.ts` before this
 * file trusted the pattern.
 */

import { brandWebIndex } from './web-favicon.ts'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire, findPackageJSON } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { stringifyEntryYaml, type PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import {
  composeEntries,
  createRuntimeResolution,
  initProfile,
  loadOverlayPatches,
  loadProfile,
  removeLinkProjections,
  mountRootInclude,
  resolveProfileDir,
  type Profile,
  type ProfileContext,
  type RuntimeResolution,
} from '@deepseek-ai/dsh-app-boot'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { DEFAULT_PROFILE_BUNDLES, PROFILE_TEMPLATES } from '@deepseek-ai/dsh-official-bundles'
export { DEFAULT_PROFILE_BUNDLES, PROFILE_TEMPLATES }
import { homePluginsDir } from '@acryldev/plugin-hub-core'
import { provideAcrylTools } from './engine-tools.ts'
import * as acrylWebService from '@acryldev/web'
import type {} from '@deepseek-ai/dsh-host-webserver'

import { provideCliMarketInstall } from './cli-market-install.ts'
import { provideCliMarketPlugins } from './cli-market-plugins.ts'
import type { AcrylCodingCapabilityId, AcrylShellMode, AcrylSurface } from './coding-capabilities.ts'
import type { AcrylEngineDefinition } from './engine-host.ts'
import { installAcrylWorkspaceStatusTool } from './plugin-acryl-workspace-status.ts'
import { blueprintFromEnvironment, composeBlueprintRows, currentModule, packageOfModule } from './blueprint/index.ts'
import { findFreeWebPort, loopbackPortIsFree, webPortPatch } from './web-port.ts'
import { LOOPBACK_WEB_HOST, selectInstance, type AppInstance } from './instance/index.ts'
import { claimProfile } from './profile-owner.ts'
import { pluginLifecyclePatches, readUserMutableBundleNames, resolvePluginLifecycleStatePath } from './plugin-lifecycle-state.ts'
import { ProfilePluginPackages } from './profile-resolution/service.ts'
import { installSessionLogExporter } from './session-log-exporter.ts'
import { provideWebMarketInstall } from './web-market-install.ts'
import { provideWebMarketPlugins } from './web-market-plugins.ts'

const require = createRequire(import.meta.url)
const dshInstallAnchor = require.resolve('@deepseek-ai/dsh/package.json')
const profileRoot = '[]\n'

/** The agent presets DSH 0.2 ships, in roster order. */
const SHIPPED_PRESET_NAMES: readonly string[] = ['standard', 'ptc', 'minimal', 'cordis']

/**
 * The terminal's agent presets. DSH 0.2 declares each preset as a bundle patch of `dsh-web-app` (`presets/<name>.patch.yml`
 * inserts a `preset-<name>` row) and has no terminal app bundle, so a terminal profile on `dsh-base` alone has an empty roster.
 * ACRYL layers the same four files in, skipping any preset row the profile already composes (a Web-shaped profile booted by the CLI).
 */
function terminalPresetPatches(existingRowIds: ReadonlySet<string>): PatchOptions[] {
  const presetsDir = join(dirname(require.resolve('@deepseek-ai/dsh-web-app/package.json')), 'presets')
  const presets = SHIPPED_PRESET_NAMES.flatMap(name => loadOverlayPatches('acryl', join(presetsDir, `${name}.patch.yml`)).flatMap((patch) => {
    if (!('insert' in patch) || patch.insert === undefined) return [patch]
    const insert = patch.insert.filter(row => row.id === undefined || !existingRowIds.has(row.id))
    return insert.length === 0 ? [] : [{ ...patch, insert }]
  }))
  // The presets' delegation tools run with `modelSelectionSettings: true`, which requires the settings row `dsh-web-app` itself composes
  // next to them; without it every preset's subagent tool failed to load in the terminal.
  return existingRowIds.has(SUBAGENT_MODEL_SETTINGS_ROW.id) ? presets : [{ insert: [SUBAGENT_MODEL_SETTINGS_ROW] }, ...presets]
}

/** `dsh-web-app`'s Host row that the presets' `modelSelectionSettings` delegation tools require. */
const SUBAGENT_MODEL_SETTINGS_ROW = { id: 'subagent-model-selection-settings', name: '@deepseek-ai/dsh-tool-subagent/model-selection-settings' } as const

/** An already-resolved dsh composition: what one surface's own profile pipeline produced. */
export interface DshEngineComposition {
  readonly rootConfig: string
  readonly patches: readonly PatchOptions[]
  /** Resolves worker-only bare-module URLs (e.g. `/plugins/...`); omitted when the surface serves no such URLs. */
  readonly bareModuleBaseUrl?: string
  /** Which ACRYL surface this is (`tui`, `web`, `desktop`) - becomes part of the durable session-log filename. */
  readonly surface: string
  /** The product name the page title carries (the Blueprint's brand); defaults to `ACRYL`. */
  readonly productName?: string
  /** The stock ACRYL brand (not a Blueprint's own): the served page wears the ACRYL icon. */
  readonly stockBrand?: boolean
  /** The app this composition belongs to; provided to plugins as the `appInstance` service. Chosen by the surface's composition root. */
  readonly instance?: AppInstance
  /** File URL of the surface's own `package.json` (where ACRYL-owned workspace packages resolve from); provided to plugins
   * as the `acrylFrameworkPackages` service. Omitted where materializing an ACRYL framework package into a local
   * extension's profile does not apply (for example, a composition root with its own separate profile pipeline). */
  readonly installPackageUrl?: string
  /**
   * The package table `@deepseek-ai/dsh-app-boot` computes for this profile (DSH 0.2). Since 0.2 a profile no longer carries link
   * projections of the installation's packages; the `pluginPackages` service (ACRYL's `ProfilePluginPackages`) answers every bare-package import from this table, so
   * the engine mounts it before the profile include. Compute it with {@link createProfileRuntimeResolution} after every
   * ACRYL-owned package has been materialized into the profile.
   */
  readonly runtimeResolution?: RuntimeResolution
  /**
   * The profile facts DSH 0.2 reads for live configuration. `config-editor`, `settings` (the Models page, where credentials are
   * entered) and the plugin manager are only enabled while a `profileContext` exists, exactly as stock `dsh` provides one.
   * Never named `desktop`: that name would also switch on upstream's product telemetry rows.
   */
  readonly profileContext?: ProfileContext
}
/**
 * The surface's coding-capability composition, handed to an engine definition by the app that owns it: the plugins package for the
 * rows, the package names, the anchor they resolve from, and the rows the advanced shell replaces. `@acryldev/coding-capabilities` is
 * the one implementation; the runtime never imports it (its Blueprint vocabulary lives in `coding-capabilities.ts`).
 */
export interface CodingCapabilities {
  /** Installations whose `node_modules` may hold a package the composition names, in order (the surface's, then the composition package's). */
  readonly anchors: readonly string[]
  patches(surface: ReadonlySet<AcrylSurface>, existingRowIds: ReadonlySet<string>, only: ReadonlySet<AcrylCodingCapabilityId>): readonly PatchOptions[]
  shellPatches(surface: ReadonlySet<AcrylSurface>, shellMode: AcrylShellMode, existingRowIds: ReadonlySet<string>, only: ReadonlySet<AcrylCodingCapabilityId>): readonly PatchOptions[]
  /** The ACRYL-owned packages a surface must make resolvable for the capabilities it composes. */
  packages(surface: ReadonlySet<AcrylSurface>, only: ReadonlySet<AcrylCodingCapabilityId>): readonly string[]
  /** The rows the advanced shell replaces (`ADVANCED_SHELL_PATCHES`), for a Blueprint with an `app-shell` row. */
  readonly appFramePatches: readonly PatchOptions[]
}


/**
 * ACRYL's own patches out of a composed list laid out as `[bundle layers..., ACRYL additions..., profile's own patches..., later ACRYL
 * additions...]`. DSH's live configuration (`config-editor`, `hmr`) rebuilds the Loader from stock sources (bundle layers, the
 * profile file, the home file) plus the overlay files in `ProfileContext.overlayPaths`; ACRYL's capability rows, blueprint rows, presets
 * and plugin-lifecycle toggles exist only in memory, so they are written to a generated overlay file and handed over there or the first
 * edit would reload them away and be rolled back.
 */
function acrylAdditions(
  patches: readonly PatchOptions[],
  layout: { readonly layerPatches: number, readonly userPatches: number, readonly composedBeforeLater: number },
): PatchOptions[] {
  const userStart = layout.composedBeforeLater - layout.userPatches
  return [...patches.slice(layout.layerPatches, userStart), ...patches.slice(layout.composedBeforeLater)]
}

/** Module HMR is never wanted (see `mountDshEngine`); it has to be part of every reload as well as of the first mount. */
const HMR_OFF: PatchOptions = { id: 'hmr', disabled: true }

/**
 * DeepSeek's own product analytics, which DSH's Web bundle switches on for any profile named `desktop` (Desktop's profile is) and which report
 * to DeepSeek's collector. ACRYL is not that product: they are off on every surface, at the first mount and at every reload, instead of
 * depending on a profile name. Mounted, the Host row also failed its config at every start, since only DeepSeek's shell sets its
 * `serviceVersion` (`DSH_CLIENT_VERSION`).
 *
 * The same for `session-telemetry-otel`: DSH uploads the conversation so far to DeepSeek's collector when a person rates an answer or gives
 * feedback, whatever model provider they use (owner, 2026-12-10: ACRYL sends nothing).
 */
export const UPSTREAM_PRODUCT_ANALYTICS_OFF: readonly PatchOptions[] = Object.freeze([
  { id: 'desktop-product-telemetry', disabled: true },
  { id: 'product-analytics', disabled: true },
  { id: 'session-telemetry-otel', disabled: true },
])

/**
 * The patches an app instance contributes to every composition: an instance that must not use the OS user's Documents folder points the chat's first
 * workspace at its own `documents` folder. A patch for a row the surface does not compose (the terminal has no workspace controller) is ignored.
 */
export function instancePatches(instance: AppInstance | undefined): readonly PatchOptions[] {
  return instance?.documentsDirectory === undefined ? [] : [{ id: 'workspace-controller', config: { documentsDirectory: instance.documentsDirectory } }]
}

/** The profile facts a launcher hands to DSH's live configuration (stock `dsh`: `profile-boot`, `runProfile`). */
export function createProfileContext(
  profile: Profile,
  options: {
    readonly installAnchor?: string
    readonly home: string
    readonly packageManager?: ProfileContext['packageManager']
    /** ACRYL's in-memory patches that a configuration reload must keep applying (see {@link acrylAdditions}). */
    readonly overlays?: readonly PatchOptions[]
    /** The app instance, whose own patches (see {@link instancePatches}) a reload must keep applying as well. */
    readonly instance?: AppInstance
  },
): ProfileContext {
  const overlayPath = join(profile.dir, 'acryl-overlay.yml')
  const overlays = [...(options.overlays ?? []), HMR_OFF, ...UPSTREAM_PRODUCT_ANALYTICS_OFF, ...instancePatches(options.instance)]
  writeFileSync(overlayPath, stringifyEntryYaml(overlays))
  return {
    name: profile.name,
    ...(options.packageManager === undefined ? {} : { packageManager: options.packageManager }),
    dir: profile.dir,
    patchPath: profile.patchPath,
    installAnchor: options.installAnchor ?? dshInstallAnchor,
    cwd: process.cwd(),
    home: options.home,
    startedBundles: profile.layers.map(layer => layer.packageName),
    overlayPaths: [overlayPath],
    telemetryDisabledEnv: process.env.DSH_TELEMETRY_DISABLED,
  }
}

/**
 * The runtime resolution for a loaded profile, as stock `dsh` computes it (`profile-boot`: `composeProfile`).
 * @param installAnchor - the `package.json` whose dependency closure the profile may import from. Defaults to the `dsh`
 * package; a surface that ships ACRYL-owned packages (Desktop) passes its own, so those resolve like any dependency.
 */
export function createProfileRuntimeResolution(profile: Profile, installAnchor: string = dshInstallAnchor): Promise<RuntimeResolution> {
  return createRuntimeResolution({ installAnchor, profile })
}

/**
 * Mount an already-resolved dsh composition under the given already-
 * initialized Loader `ctx`. Does no profile resolution of its own - the
 * caller (a CLI `--profile` name resolved via `resolveProfileDir`/
 * `loadProfile`, or Desktop's own `prepareDesktopProfile()`) already
 * produced `rootConfig`/`patches`/`bareModuleBaseUrl`.
 */
async function mountDshEngine(ctx: Context, composition: DshEngineComposition): Promise<void> {
  // DSH 0.2 enables the `hmr` row whenever a `profileContext` exists. It only watches the profile files for edits made outside the app
  // (and needs Loader internals plus a launcher readiness signal); in-app edits (`config-editor`, Settings, Models) reconcile the Loader
  // themselves. ACRYL activates and reloads plugins through Loader entries and `livePluginActivation`, so every composition switches it off.
  // Left on, it also stalls engine disposal after a swap (its queued reload waits on a tree that is unloading).
  const patches: PatchOptions[] = [...composition.patches, HMR_OFF, ...UPSTREAM_PRODUCT_ANALYTICS_OFF, ...instancePatches(composition.instance ?? selectInstance())]
  // This assignment feeds mountRootInclude's own nested composition tree
  // (constructed below, from this ctx) - not the host root's own top-level
  // tree, whose baseUrl is a one-time snapshot taken when `createAcrylEngineHost`
  // calls `ctx.plugin(Loader)`, long before this plugin function ever runs
  // (see engine-host.ts's `HOST_ROOT_BASE_URL`). Setting `ctx.baseUrl` here
  // reaches only entries nested inside mountRootInclude's own subtree (the
  // real DSH profile plugins) - the "acryl-engine-<id>" and sibling
  // "cordis:include" rows at the host's own top level are unaffected by
  // anything this function does.
  ctx.baseUrl = pathToFileURL(dirname(composition.rootConfig)).href + '/'
  // mountRootInclude's Include entry lands as a sibling of this plugin's own
  // entry in the shared host Loader tree, not a descendant of it (the same
  // fact behind the disposal fix above) - ctx.provide() on this plugin's own
  // forked ctx would not be an ancestor of that sibling's consumers.
  // ctx[Context.root] is the one scope every entry in the tree shares. dshHomePath is
  // a static, engine-agnostic value (home-path resolution helpers, not
  // per-engine state), so it is provided once and left on the host's root
  // rather than disposed per engine swap - re-providing it on a later
  // re-mount of `dsh` would otherwise throw "service already registered".
  if (ctx[Context.root].get('dshHomePath') === undefined) ctx[Context.root].provide('dshHomePath', dshHomePath)
  // The app's resource family (instance/): plugins read where their app keeps things from here, never from the environment or the OS home.
  const provided = ctx[Context.root].get('appInstance' as never) as AppInstance | undefined
  const instance = provided ?? composition.instance ?? selectInstance()
  if (provided === undefined) ctx[Context.root].provide('appInstance', instance)
  if (composition.installPackageUrl !== undefined && ctx[Context.root].get('acrylFrameworkPackages' as never) === undefined) {
    ctx[Context.root].provide('acrylFrameworkPackages', createAcrylFrameworkPackages(ctx, composition.installPackageUrl))
  }
  // Owned by this engine's fiber (not the root), so an engine swap releases the interception with the profile it served.
  if (composition.runtimeResolution !== undefined) await ctx.plugin(ProfilePluginPackages, { resolution: composition.runtimeResolution })
  if (composition.profileContext !== undefined && ctx[Context.root].get('profileContext' as never) === undefined) ctx[Context.root].provide('profileContext', composition.profileContext)
  // The include is recorded under the context it is mounted on, and DSH's profile reload (`config-editor`, `hmr`) looks it up on the
  // root context, so mount it there: a reload then finds "the root Include entry" and an edit can be applied and kept.
  const entry = await mountRootInclude(ctx[Context.root], composition.rootConfig, patches, composition.bareModuleBaseUrl)
  // mountRootInclude creates its Include row at the Loader's own top level -
  // it has no `parent` parameter and is not scoped to this plugin's own
  // fiber the way ctx.effect() resources are. Without this, an engine swap
  // away from `dsh` would leave the whole profile tree mounted forever.
  if (entry !== undefined) {
    // Loader 1.0.5's `remove` starts the row's disposal without waiting for it, so wait for the include's fiber here:
    // a swap away from `dsh` must not return while the profile's services are still registered.
    ctx.effect(() => async () => {
      const fiber = entry.fiber
      ctx.loader.remove(entry.options.id)
      // On a swap the root stays up and the caller must see the profile gone; when the whole root is disposing, the include goes with it
      // and waiting on it here would wait on the very disposal that is running this effect.
      if (ctx[Context.root].fiber.state === 2) await fiber?.dispose()
    })
  }
  // Do not call ctx.loader.await() here: this function is itself running as
  // part of one Loader entry's activation, and awaiting the same loader from
  // inside it deadlocks. createAcrylEngineHost's own ctx.loader.await(),
  // called from outside any entry after ctx.loader.create()/update()
  // resolves, already settles this nested tree too - proven in
  // tests/engine-host-mount-root-include.spec.ts.
  //
  // installAcrylWorkspaceStatusTool does bare ctx.tools property access,
  // which is topology-sensitive and requires a declared injection (not
  // satisfied by this plugin's own forked ctx, for the same sibling-not-
  // descendant reason as the dshHomePath fix above). ctx.inject(['tools'])
  // resolves that safely. Neither installAcrylWorkspaceStatusTool nor its
  // own `apply()` Cordis-plugin form wraps ctx.tools.register()'s returned
  // disposer in ctx.effect() (true of its other two callers too, harmless
  // there only because they own a whole process-lifetime root) - this
  // plugin must own that disposer itself, or an engine swap away from and
  // back to `dsh` would double-register the tool.
  // Guarded exactly like bootAcrylHarnessProfile's original check - some
  // profile variants legitimately have no ctx.tools at all (SC-004: this
  // extraction must not change that behavior).
  if (ctx.get('tools') !== undefined) {
    ctx.inject(['tools'], toolsCtx => {
      const disposeTool = installAcrylWorkspaceStatusTool(toolsCtx)
      ctx.effect(() => disposeTool)
    })
  }
  // ctx.logger is an ambient Cordis primitive, not a topology-sensitive
  // injected service (unlike ctx.tools), and ctx.logger.exporter() already
  // ties its own disposal to the ctx that registers it (see
  // installSessionLogExporter's own doc comment) - this plugin's own ctx is
  // correct here, unlike the two cases above.
  installSessionLogExporter(ctx, { surface: composition.surface, dshHome: instance.dshHome })
  // Web only: the shell HTML dsh-web-app serves is a pinned
  // @deepseek-ai/dsh-web-frontend build artifact with a hardcoded
  // "DeepSeek Harness" <title> - not part of the pluggable Cordis Client
  // slot system the brand-swap patch (resolveWebEngineComposition) actually
  // covers, so swapping ui-brand-official for ui-acryl alone leaves the
  // visible browser-tab title wrong. Reproduced directly: a real served
  // index still read "<title>DeepSeek Harness</title>" after the brand-swap
  // patch landed. Desktop does not have this gap - electron-shell-
  // generation.ts already suppresses page-title-updated and keeps its
  // native window title fixed at the OS level, so this vendored HTML's
  // <title> never reaches anything the user sees there; Web has no native
  // window, so this served HTML's own <title> IS the visible artifact.
  // dsh-host-webserver's WebServer service exposes tapIndex(transform) as
  // its own designed escape hatch for exactly this class of rewrite ("no
  // IndexInjection row exists for this", per its own doc comment) -
  // registering a tap here, rather than editing the vendored
  // dsh-web-frontend package, which the project's own repo rules forbid.
  // The same tap swaps the favicon for the ACRYL logo, inlined as a data URL
  // (web-favicon.ts), so no route or static asset is needed.
  // The web port ACRYL's own plugins depend on (instead of DSH's `webServer`): Web and Desktop have a page, the terminal has none.
  // The same plugin every Blends app mounts (row acryl-web); it waits for webServer by its own inject.
  if (composition.surface !== 'tui') ctx.plugin(acrylWebService)
  // The tools port every surface can offer (the terminal's chat has the same registry).
  ctx.inject(['tools'], toolsCtx => { provideAcrylTools(toolsCtx) })
  if (composition.surface === 'web') {
    ctx.inject(['webServer'], webServerCtx => {
      // A custom brand ships its own favicon (@acryldev/brand); only the stock ACRYL brand gets the ACRYL logo (`productName` is always set, so it cannot tell).
      const disposeTap = webServerCtx.webServer.tapIndex(html => brandWebIndex(html, composition))
      ctx.effect(() => disposeTap)
    })
    // Web's own desktopPlugins/livePluginActivation (spec 034 T006) - mounted
    // BEFORE desktopProfiles/desktopPnpm below on purpose. dsh-community-
    // market's own ctx.inject(['desktopProfiles', 'desktopPnpm'], ...) reads
    // ctx.get('livePluginActivation') exactly once, opportunistically, the
    // moment that inject's dependencies first resolve - not reactively, so a
    // livePluginActivation provided AFTER that moment is captured as
    // `undefined` for the fiber's whole life. Reproduced directly: with the
    // reverse order, a real install through the Market succeeded but the
    // installed plugin never became active without a full process restart -
    // no error anywhere, just a silently-missed live-activation opportunity.
    // Web has no shared plugin-lifecycle mount at all before this - CLI's and
    // Desktop's own each mount it separately, so this is the first time Web
    // gets one. Guarded like dshHomePath above: an engine swap away from and
    // back to `dsh` must not re-provide an already-registered service.
    if (ctx[Context.root].get('desktopPlugins') === undefined) {
      const profileDir = dirname(composition.rootConfig)
      provideWebMarketPlugins(ctx[Context.root], {
        profileName: 'web',
        profileDir,
        statePath: resolvePluginLifecycleStatePath(),
        binName: 'acryl-web',
        // `createDshPluginLifecycleHost`'s own internal wrapper already
        // appends "/package.json" before calling this callback - despite the
        // option's own parameter being named `packageName`, what actually
        // arrives here is the full "<packageName>/package.json" specifier
        // already. Reproduced directly: a real live-activation attempt threw
        // ERR_PACKAGE_PATH_NOT_EXPORTED on a literal "package.json/package.json"
        // subpath before this fix - the same latent bug exists in acryl-cli's
        // own plugin-command.ts, just never exercised there (the CLI has no
        // install/live-activation path yet, spec 034 T006).
        resolvePackageJson: specifier => createRequire(pathToFileURL(join(profileDir, 'package.json'))).resolve(specifier),
      })
    }
    // Web's own desktopProfiles/desktopPnpm (spec 034 T006, scoped v1) - what
    // @acryldev/cordis-plugin-market's install service needs for its Install/Uninstall
    // buttons to do a real operation instead of showing "ACRYL is required".
    // Both are stateless besides this one profile's own fixed name/directory,
    // so - also like dshHomePath - never disposed; there is nothing to
    // invalidate by leaving them registered for the process's whole life.
    if (ctx[Context.root].get('desktopProfiles') === undefined) {
      provideWebMarketInstall(ctx[Context.root], dirname(composition.rootConfig))
    }
  }
  // CLI/TUI's own desktopPlugins/livePluginActivation + desktopProfiles/
  // desktopPnpm (spec 034 T006, completing the third surface) - same
  // ordering constraint as Web above (mount desktopPlugins first, since
  // @acryldev/cordis-plugin-market's own ctx.inject(['desktopProfiles', 'desktopPnpm'])
  // reads ctx.get('livePluginActivation') exactly once, opportunistically).
  // Unlike Web, the CLI has more than one named profile, so the profile name
  // comes from this composition's own directory rather than a literal - see
  // dsh-app-boot's own `$DSH_HOME/profiles/<name>` layout contract.
  if (composition.surface === 'tui') {
    const profileDir = dirname(composition.rootConfig)
    const profileName = basename(profileDir)
    if (ctx[Context.root].get('desktopPlugins') === undefined) {
      provideCliMarketPlugins(ctx[Context.root], {
        profileName,
        profileDir,
        statePath: resolvePluginLifecycleStatePath(),
        binName: 'acryl',
        // Same double-append trap as web-market-plugins.ts's own resolvePackageJson
        // and acryl-cli's own plugin-command.ts: createDshPluginLifecycleHost's
        // internal wrapper already appends "/package.json" before calling this.
        resolvePackageJson: specifier => createRequire(pathToFileURL(join(profileDir, 'package.json'))).resolve(specifier),
      })
    }
    if (ctx[Context.root].get('desktopProfiles') === undefined) {
      provideCliMarketInstall(ctx[Context.root], { name: profileName, dir: profileDir })
    }
  }
}

/** An app folder's own definition is its Blueprint unless one was chosen explicitly. */
function instanceBlueprintEnvironment(instance: AppInstance): NodeJS.ProcessEnv {
  const explicit = process.env.ACRYL_BLUEPRINT
  return explicit === undefined || explicit.trim() === '' ? { ...process.env, ...(instance.definitionFile === undefined ? {} : { ACRYL_BLUEPRINT: instance.definitionFile }) } : process.env
}

/** Resolve the pinned Harness `acryl` profile by name into a mountable composition (the CLI/TUI flavor). */
async function resolveDshEngineComposition(profileName: string, capabilities: CodingCapabilities | undefined): Promise<DshEngineComposition> {
  // The composition root for the CLI surface: the app instance is chosen here, once. The pinned harness reads its home from DSH_HOME, so the instance is
  // handed across that boundary through the environment.
  const instance = selectInstance()
  process.env.DSH_HOME = instance.dshHome
  // Read by `acryl_workspace_status`: the agent must learn the real surface and profile, not a fallback label.
  process.env.ACRYL_SURFACE = 'tui'
  process.env.ACRYL_PROFILE = profileName
  const profileDirectory = resolveProfileDir(profileName)
  initProfile(profileDirectory, DEFAULT_PROFILE_BUNDLES)
  removeLinkProjections(profileDirectory)
  const profile = loadProfile('acryl', profileName, dshInstallAnchor)
  const rootConfig = join(profile.dir, 'cordis.yml')
  // Refuse to re-link a profile another live ACRYL installation is running from (profile-owner.ts).
  claimProfile(profile.dir, installationRoot(import.meta.url))
  writeFileSync(rootConfig, profileRoot)
  const profileLayerPatches = profile.layers.flatMap(layer => layer.patches)
  // A profile directory booted through this CLI/TUI flavor is not necessarily
  // tui-shaped: `--profile <name>` can point at one created by Desktop/Web's
  // own richer template, whose bundle already composes agent-presets/persona/
  // session-stats natively. Without this, ACRYL's own tui-only insert of the
  // same row ids collides at boot (spec 034 T008).
  const existingRowIds = new Set(composeEntries([profileLayerPatches]).map(entry => entry.id))
  const blueprint = blueprintFromEnvironment(instanceBlueprintEnvironment(instance))
  process.env.ACRYL_BLUEPRINT_ID = blueprint.id
  process.env.ACRYL_BLUEPRINT_NAME = blueprint.name
  const rowsComposition = composeBlueprintRows(blueprint, 'tui', existingRowIds, capabilities?.appFramePatches ?? [])
  const patches = structuredClone([
    ...profileLayerPatches,
    ...(capabilities?.patches(new Set(['tui']), existingRowIds, new Set(blueprint.capabilities)) ?? []),
    ...profile.patches,
  ])
  const composedBeforeLater = patches.length
  // The Blueprint's ACRYL-owned rows (extension pack, prompt shaping) and the terminal UI library (a plain library a
  // terminal plugin imports, so it is only made resolvable). Rows the profile's own bundle already composes are skipped
  // by `composeBlueprintRows` (a Desktop/Web-shaped profile booted through the CLI).
  // The ACRYL packages the terminal's coding capabilities name (`@acryldev/settings`), resolvable from this profile like the Web surface's.
  const tuiCapabilityPackages = capabilities?.packages(new Set(['tui'] as const), new Set(blueprint.capabilities)) ?? []
  for (const packageName of [...tuiCapabilityPackages, ...rowsComposition.packages]) materializeFrom(profile.dir, packageName, [...(capabilities?.anchors ?? []), import.meta.url])
  patches.push(...rowsComposition.patches)
  patches.push(...terminalPresetPatches(existingRowIds))
  // The profile's own user overrides come from the shared store, not from this
  // surface: `acryl plugin disable` on a TUI writes the same file the Desktop
  // panel and the Web surface read, so the next boot of any of them composes
  // the same plugin set.
  patches.push(...pluginLifecyclePatches({
    profileName,
    statePath: resolvePluginLifecycleStatePath(),
  }, rowIdsOf(patches)))
  return { rootConfig, patches, surface: 'tui', instance, installPackageUrl: import.meta.url, runtimeResolution: await createProfileRuntimeResolution(profile), profileContext: createProfileContext(profile, { home: instance.dshHome, instance, overlays: acrylAdditions(patches, { layerPatches: profileLayerPatches.length, userPatches: profile.patches.length, composedBeforeLater }) }) }
}

/**
 * Build the `dsh` engine definition for `createAcrylEngineHost`, bound to
 * one profile name resolved at host-creation time (a CLI `--profile`
 * argument, not something an engine swap changes later).
 */
export function createDshEngineDefinition(profileName: string, capabilities?: CodingCapabilities): AcrylEngineDefinition {
  if (profileName.trim() === '') throw new Error('ACRYL dsh engine profile must not be empty')
  return {
    id: 'dsh',
    plugin: async (ctx: Context) => mountDshEngine(ctx, await resolveDshEngineComposition(profileName, capabilities)),
  }
}

/**
 * Add one declared dependency to a Loader row's `inject` metadata. A patch
 * replaces the whole value, so the row's own declaration is preserved in either
 * the list or the map form Cordis accepts.
 */
function withDeclaredDependency(inject: unknown, name: string): string[] | Record<string, unknown> {
  if (Array.isArray(inject)) return inject.includes(name) ? [...inject] : [...inject, name]
  if (inject !== null && typeof inject === 'object') {
    const declared = inject as Record<string, unknown>
    return name in declared ? { ...declared } : { ...declared, [name]: null }
  }
  return [name]
}

/**
 * Symlink one ACRYL-owned package into a profile's own `node_modules`, so
 * Node's ordinary bare-specifier resolution - the only mechanism
 * `HostResolvedRootInclude`'s composed rows use, verified directly by
 * logging every `resolve()` call: `context.parentURL` is always the
 * profile's own `package.json`, never `@deepseek-ai/cordis-plugin-loader`'s
 * own entry - can find it. A resolution-hook overlay (matching
 * `acryl-desktop`'s `installProfilePackageResolver`) cannot help here: it
 * only intercepts imports whose parent is the Loader's own entry module,
 * which this composition style never uses. Idempotent: replaces a stale
 * symlink pointing elsewhere, leaves an already-correct one untouched.
 *
 * The "stale" case is not hypothetical - it is the actual CI failure mode.
 * `release-cli.yml`'s `web` job runs the test suite and
 * `verify-npm-web-entrypoint.mjs` *before* building and smoke-testing the
 * release archive, in the same job, against the same shared
 * `~/.acryl/.dsh` home. Both earlier steps materialize this exact symlink
 * pointing at their own temporary staging directories, then delete those
 * directories in their own cleanup - leaving a **dangling** symlink behind
 * in the shared profile, not a missing one. The later archive-smoke step's
 * own `materializeProfilePackage` call then hits `EEXIST` (something is
 * there) and, before this fix, called `realpathSync.native` on it to
 * decide whether to replace it - which throws `ENOENT` on a dangling
 * symlink instead of returning a comparable path, crashing where the
 * function should simply have replaced the stale link. (An earlier pass
 * misdiagnosed this as an N-way in-process race and added a same-process
 * memo guard; that guard was harmless but irrelevant - every reproduction
 * that actually matched CI's real symptom involved *no* concurrency at
 * all, just one process inheriting another, earlier process's leftover
 * dangling link.)
 */
/**
 * Materialize one package from the first anchor that has it: an ACRYL capability package comes from the surface's composition
 * (`@acryldev/coding-capabilities`), while the Blueprint's framework-kit packages (`acrylblends`, `@acryldev/ui`) come from the runtime's own
 * installation. Either anchor is a real installation; the first that resolves wins (spec 051 T021).
 */
function materializeFrom(profileDir: string, packageName: string, anchors: readonly (string | undefined)[]): void {
  let failure: unknown
  for (const anchor of anchors) {
    if (anchor === undefined) continue
    try {
      materializeProfilePackage(profileDir, packageName, anchor)
      return
    } catch (error) {
      failure = error
    }
  }
  throw failure
}

/** The installation a module belongs to: the directory of its nearest package.json (the runtime or surface package of that checkout or install). */
function installationRoot(moduleUrl: string): string {
  const manifest = findPackageJSON(moduleUrl)
  return manifest === undefined ? fileURLToPath(moduleUrl) : dirname(manifest)
}

export function materializeProfilePackage(profileDir: string, packageName: string, installPackageUrl: string): void {
  const manifestPath = findPackageJSON(packageName, installPackageUrl)
  if (manifestPath === undefined) {
    throw new Error(`ACRYL web profile: cannot resolve package ${JSON.stringify(packageName)} from the acryl-web installation`)
  }
  const sourceDir = dirname(manifestPath)
  const linkPath = join(profileDir, 'node_modules', packageName)
  mkdirSync(dirname(linkPath), { recursive: true })
  // `lstatSync` (not `existsSync`/`realpathSync`, both of which follow the
  // symlink and would throw or report "missing" for a dangling one) is the
  // only one of the three that answers "is there a filesystem entry at
  // this exact path at all" without caring whether it resolves.
  const hasEntry = (() => {
    try {
      lstatSync(linkPath)
      return true
    } catch {
      return false
    }
  })()
  if (hasEntry) {
    // realpathSync throws on a dangling symlink rather than returning a
    // comparable path - that case means "stale", exactly like a mismatch.
    let existingTarget: string | undefined
    try {
      existingTarget = realpathSync.native(linkPath)
    } catch {
      existingTarget = undefined
    }
    if (existingTarget === realpathSync.native(sourceDir)) return
    rmSync(linkPath, { force: true, recursive: true })
  }
  symlinkSync(sourceDir, linkPath, 'dir')
}

/**
 * Resolves an ACRYL-owned workspace package by name into its live on-disk install and symlinks it into a
 * profile, the same way the Blueprint's own fixed rows do ({@link materializeProfilePackage}) - these
 * packages are not published, so a local extension's `package.json` cannot name one as an ordinary npm
 * dependency. Consumed by `@acryldev/plugin-context`'s local-plugin install path (`dsh.requiresAcrylPackages`
 * in an extension's `package.json`), which also activates the materialized package as a live Loader entry
 * through the existing `livePluginActivation` service - this object only makes the package resolvable.
 */
export interface AcrylFrameworkPackages {
  /** Symlink the package of module `name` (read under its current name) into `profileDir`'s `node_modules`, replacing a stale link; throws if it does not resolve from this installation. */
  materialize(profileDir: string, name: string): void
  /**
   * What a required name is today: its module, the package that module lives in, and whether a Loader row of that module is mounted
   * and enabled now. A module inside a package (`acrylblends/cordis/router`) is not a DSH bundle of its own, so it can only be used
   * live when it is already mounted; a plugin in the app's `plugins/` folder that declares it gets the row at the next start.
   */
  describe(name: string): RequiredFrameworkModule
}

export interface RequiredFrameworkModule {
  readonly module: string
  readonly packageName: string
  readonly mounted: boolean
}

function createAcrylFrameworkPackages(ctx: Context, installPackageUrl: string): AcrylFrameworkPackages {
  return {
    materialize: (profileDir, name) => { materializeProfilePackage(profileDir, packageOfModule(currentModule(name)), installPackageUrl) },
    describe: (name) => {
      const module = currentModule(name)
      // Read at call time: the service outlives an engine swap, and the live tree is what a plugin will run against.
      const mounted = [...ctx[Context.root].loader.entries()].some(entry => entry.options.name === module && entry.options.disabled !== true)
      return { module, packageName: packageOfModule(module), mounted }
    },
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Resolves an ACRYL-owned workspace package by name for a local extension to depend on (see {@link AcrylFrameworkPackages}). */
    acrylFrameworkPackages: AcrylFrameworkPackages
  }
}

/**
 * ACRYL-owned framework packages the app's own committed plugins (`<app home>/plugins/*`, `homePluginsDir`) declare
 * through `dsh.requiresAcrylPackages` in their `package.json`. Read at compose time, not through
 * `@acryldev/plugin-context`'s dynamic agent-runtime install path: `livePluginActivation.activate()`'s group
 * resolution (`PluginLifecycleController`'s `bundleGroup()`, a fixed-point-free heuristic over the live Loader
 * tree) failed a real, reproduced activation of `@acryldev/app-shell` through that path ("invalid plugin... received
 * object") for reasons that trace into vendored Cordis internals this repo does not edit. A static row, inserted
 * the same way the Blueprint's own fixed rows are (`composeBlueprintRows`/`materializeProfilePackage`), sidesteps
 * dynamic activation entirely and is what every one of those fixed rows already relies on successfully.
 * Never throws: a missing or malformed `package.json` is skipped, not fatal to boot.
 */
export function pluginRequiredFrameworkPackages(appHome: string): readonly string[] {
  const pluginsDir = homePluginsDir(appHome)
  if (!existsSync(pluginsDir)) return []
  const names = new Set<string>()
  for (const entry of readdirSync(pluginsDir, { withFileTypes: true })) {
    if (entry.isDirectory()) for (const module of requiredModulesOf(join(pluginsDir, entry.name, 'package.json'))) names.add(module)
  }
  return [...names]
}

/**
 * The modules inside a package (`acrylblends/cordis/state`) that the plugins installed in a profile (its user bundles) declare through
 * `dsh.requiresAcrylPackages`. A running app mounts such a module's row when one of them is installed (spec 049 T001); composing the same
 * rows at start keeps the next start's tree what the running one had. A whole package a plugin requires is a profile bundle of its own and
 * composes as one, so it is not listed here. Never throws: an unreadable manifest is skipped.
 */
export function profileRequiredFrameworkModules(profileDir: string): readonly string[] {
  const modules = new Set<string>()
  for (const bundle of readUserMutableBundleNames(profileDir)) {
    for (const module of requiredModulesOf(join(profileDir, 'node_modules', bundle, 'package.json'))) {
      if (module !== packageOfModule(module)) modules.add(module)
    }
  }
  return [...modules]
}

/** The modules one plugin's `package.json` declares in `dsh.requiresAcrylPackages`, by today's names; none when it is missing or malformed. */
function requiredModulesOf(manifestPath: string): readonly string[] {
  if (!existsSync(manifestPath)) return []
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { dsh?: { requiresAcrylPackages?: unknown } }
    const required = manifest.dsh?.requiresAcrylPackages
    // Each entry is a module, mounted as its own row; a name from before the framework moved to acrylblends is read as today's module.
    return Array.isArray(required) ? required.filter((name): name is string => typeof name === 'string').map(currentModule) : []
  } catch { return [] /* a malformed plugin package.json is the plugin's own problem, reported when it installs, not here */ }
}

/** Resolve the pinned Harness `web` profile into a mountable composition (the Web flavor). */
async function resolveWebEngineComposition(installPackageUrl: string, capabilities: CodingCapabilities | undefined): Promise<DshEngineComposition> {
  const profileName = 'web'
  // The composition root for the Web surface: the app instance is chosen here, once (see the CLI flavor above).
  const instance = selectInstance()
  process.env.DSH_HOME = instance.dshHome
  process.env.ACRYL_SURFACE = 'web'
  process.env.ACRYL_PROFILE = profileName
  const profileDirectory = resolveProfileDir(profileName)
  // The shipped `web` template (PROFILE_TEMPLATES.web) bundles dsh-web-app
  // (dsh-client-connection, webStartup, the auth-gated index) on top of
  // dsh-base - DEFAULT_PROFILE_BUNDLES is only ['@deepseek-ai/dsh-base'], the
  // generic fallback loadProfile() uses for a *custom-named* profile with no
  // shipped template (the CLI/TUI flavor's own 'acryl'/'--profile' names).
  // initProfile() only writes package.json when one doesn't exist yet, so
  // calling it here with the wrong (too-minimal) bundle list on a profile
  // loadProfile() would otherwise auto-initialize correctly *pre-empts* that
  // correct initialization - a fresh 'web' profile then permanently has no
  // dsh-web-app bundle, so ctx.get('connection')/ctx.get('webStartup') never
  // exist and the served index falls back to its own "authentication
  // required" client-side message rather than ever serving the app.
  // Reproduced directly: a fresh profile's Loader entries contained no
  // "connection" or "web-startup" row at all (not pending, not failed -
  // absent) before this fix.
  const webTemplate = PROFILE_TEMPLATES.web
  initProfile(profileDirectory, webTemplate?.bundles ?? DEFAULT_PROFILE_BUNDLES)
  removeLinkProjections(profileDirectory)
  const profile = loadProfile('web', profileName, dshInstallAnchor)
  const rootConfig = join(profile.dir, 'cordis.yml')
  claimProfile(profile.dir, installationRoot(installPackageUrl))
  writeFileSync(rootConfig, profileRoot)
  const profileLayerPatches = profile.layers.flatMap(layer => layer.patches)
  // Same reasoning as the CLI/TUI flavor above: this profile's own bundle may
  // already compose a row ACRYL's own capability table would otherwise insert
  // a second time (spec 034 T008).
  const existingRowIds = new Set(composeEntries([profileLayerPatches]).map(entry => entry.id))
  // Web runs the same ACRYL shell and workspace Desktop does (spec 040, "Surface sharing"): both come from the
  // shared capability declarations, and the ACRYL packages they name are made resolvable from this profile.
  const blueprint = blueprintFromEnvironment(instanceBlueprintEnvironment(instance))
  process.env.ACRYL_BLUEPRINT_ID = blueprint.id
  process.env.ACRYL_BLUEPRINT_NAME = blueprint.name
  const webSurfaces = new Set(['web'] as const)
  const enabledCapabilities = new Set(blueprint.capabilities)
  const rowsComposition = composeBlueprintRows(blueprint, 'web', existingRowIds, capabilities?.appFramePatches ?? [])
  for (const packageName of [...(capabilities?.packages(webSurfaces, enabledCapabilities) ?? []), ...rowsComposition.packages]) {
    materializeFrom(profile.dir, packageName, [...(capabilities?.anchors ?? []), installPackageUrl])
  }
  // The app's own committed plugins may each need an ACRYL-owned framework package (see
  // `pluginRequiredFrameworkPackages`'s own doc comment for why this is a static row, not the dynamic
  // agent-runtime install path `@acryldev/plugin-context` otherwise uses), and a plugin installed into the
  // profile may need a module whose row the running app mounted for it (`profileRequiredFrameworkModules`).
  const composedRowIds = new Set(rowsComposition.patches.flatMap(patch => patch.insert ?? []).map(row => row.id))
  const requiredFrameworkPackages = [...new Set([...pluginRequiredFrameworkPackages(instance.home), ...profileRequiredFrameworkModules(profile.dir)])]
    .filter(module => !existingRowIds.has(module) && !composedRowIds.has(module))
  for (const module of requiredFrameworkPackages) materializeProfilePackage(profile.dir, packageOfModule(module), installPackageUrl)
  // A Blueprint that never enables the IDE's own `workspace` capability (every Blank-grown project) keeps the
  // stock `ui-layout` row active, because the advanced-shell capability's disabling patch is gated behind
  // `ACRYL_CODING_CAPABILITIES`' own capability table, which a third-party extension cannot opt into - it is
  // the IDE's, not a general extension mechanism. An extension that requires `@acryldev/app-shell` is claiming the
  // advanced shell exactly the same way that capability does, so it needs the identical row toggle (measured
  // live: without it, `@acryldev/app-shell`'s own layout service and the still-active stock one both try to
  // register the `layout` service and the Loader throws "service \"layout\" has been registered").
  const claimsAdvancedShell = requiredFrameworkPackages.includes('@acryldev/app-shell')
  const patches = structuredClone([
    ...profileLayerPatches,
    ...(capabilities?.patches(webSurfaces, existingRowIds, enabledCapabilities) ?? []),
    ...(capabilities?.shellPatches(webSurfaces, 'advanced', existingRowIds, enabledCapabilities) ?? []),
    ...requiredFrameworkPackages.map(name => ({ insert: [{ id: name, name }] })),
    ...(claimsAdvancedShell ? [{ id: 'ui-layout', disabled: true }, { id: 'ui-sidebar', disabled: false }, { id: 'ui-conversation', disabled: false }] : []),
    ...profile.patches,
  ])
  const composedBeforeLater = patches.length
  // Brand swap: same technique and same row id as acryl-desktop's own
  // (independent) brand swap in profile.ts - the stock DeepSeek Harness
  // identity (`@deepseek-ai/dsh-client-ui-brand-official`, already composed
  // by the base dsh-web-app bundle at row id `ui-brand-official`) and
  // `@acryldev/brand-client` are standalone, independently swappable
  // Cordis Client plugins carrying the same slot contract
  // (`sidebar.brand.mark`/`.name`, `conversation.hero.brand.mark`) - exactly
  // one is ever enabled. Validated against the real composed row (not
  // assumed) so a future dsh-web-app bundle change that renames or removes
  // this row fails loud here instead of silently keeping the DeepSeek brand.
  const officialBrandRow = composeEntries([patches]).find(entry => entry.id === 'ui-brand-official')
  if (officialBrandRow?.name !== '@deepseek-ai/dsh-client-ui-brand-official') {
    throw new Error('ACRYL web profile must use @deepseek-ai/dsh-client-ui-brand-official in the ui-brand-official row')
  }
  // `@deepseek-ai/dsh-client-connection` resolves `webServer` from the Context
  // its own row was built with while registering a caller's
  // `connection.rpc.handle(...)` channel. Cordis resolves an undeclared name
  // only along the provider's fiber chain, and the web server row is a sibling
  // of the connection row, so any third-party profile plugin (for example
  // acryl-dsh-editor-plugin) failed the whole tree with `cannot get property
  // "webServer" without inject`. Same declaration acryl-desktop's
  // prepareDesktopProfile makes for the same row.
  const connectionRow = composeEntries([patches]).find(entry => entry.id === 'connection')
  if (connectionRow?.name === '@deepseek-ai/dsh-client-connection') {
    patches.push({
      id: 'connection',
      name: connectionRow.name,
      inject: withDeclaredDependency(connectionRow.inject, 'webServer'),
      // A patch replaces the row's whole config, so the trusted names (a proxy's public host, from the instance's web access) merge into what the
      // profile already set rather than dropping its recovery or cookie settings.
      ...(instance.webAccess.trustedHosts.length === 0 ? {} : { config: { ...connectionConfig(connectionRow.config), trustedHosts: [...instance.webAccess.trustedHosts] } }),
    })
  }
  // Every ACRYL-owned row (brand, Market, extension pack, prompt shaping, UI library, shortcuts, mount anchors) comes from
  // the selected Blueprint (spec 036): the row table lives in `blueprint/compose.ts`, and the packages were made resolvable
  // from this profile above (they are ACRYL-owned workspace packages outside @deepseek-ai/dsh's dependency closure, so
  // `healProfilesModuleFallback` cannot find them; see `materializeProfilePackage`).
  patches.push(...rowsComposition.patches)
  // A second instance beside one on the default port (spec 036): ACRYL_WEB_PORT moves the server.
  // The port is part of the app's family: a stable start, and the next free one when it is taken (never a fight with another app).
  // The listening address is part of it too: loopback, unless a container entry point asked for every interface (ACRYL_WEB_HOST).
  const webHost = instance.webAccess.host
  if (instance.webPort.scan) {
    const webPort = await findFreeWebPort(instance.webPort.start, port => loopbackPortIsFree(port, webHost))
    if (webPort !== instance.webPort.start) process.stdout.write(`ACRYL: port ${String(instance.webPort.start)} is in use, using ${String(webPort)}\n`)
    patches.push(webPortPatch(webPort, webHost))
  } else if (webHost !== LOOPBACK_WEB_HOST) {
    patches.push(webPortPatch(instance.webPort.start, webHost))
  }
  // Last, so a user override beats every composition decision above it - the
  // same shared store the CLI and the Desktop panel write (spec 034).
  patches.push(...pluginLifecyclePatches({
    profileName,
    statePath: resolvePluginLifecycleStatePath(),
  }, rowIdsOf(patches)))
  return { rootConfig, patches, surface: 'web', instance, installPackageUrl, runtimeResolution: await createProfileRuntimeResolution(profile), profileContext: createProfileContext(profile, { home: instance.dshHome, instance, overlays: acrylAdditions(patches, { layerPatches: profileLayerPatches.length, userPatches: profile.patches.length, composedBeforeLater }) }), productName: blueprint.brand.kind === 'custom' ? blueprint.brand.identity.name : 'ACRYL', stockBrand: blueprint.brand.kind === 'acryl' }
}

/** The Loader row ids a list of patches composes, for overrides that apply only to rows that exist. */
function rowIdsOf(patches: readonly PatchOptions[]): ReadonlySet<string> {
  return new Set(composeEntries([[...patches]]).flatMap(row => (typeof row.id === 'string' ? [row.id] : [])))
}

/** A Loader row's config as a plain object to merge into, or an empty one when the profile set none. */
function connectionConfig(config: unknown): Record<string, unknown> {
  return typeof config === 'object' && config !== null && !Array.isArray(config) ? { ...(config as Record<string, unknown>) } : {}
}

/**
 * Build the `dsh` engine definition for the Web surface's `web` profile
 * (`dsh-base` + `dsh-web-app`) - the same shared `mountDshEngine` primitive
 * as {@link createDshEngineDefinition}, resolved through this package's own
 * profile system like the CLI flavor (Web has no external profile pipeline
 * of its own, unlike Desktop's `prepareDesktopProfile()`).
 * @param installPackageUrl - file URL of `acryl-web`'s own `package.json`,
 * used to materialize `@acryldev/brand-client` and `@acryldev/cordis-plugin-market`
 * into the profile (see {@link resolveWebEngineComposition}'s own comments
 * for why that is needed).
 */
export function createWebEngineDefinition(installPackageUrl: string, capabilities?: CodingCapabilities): AcrylEngineDefinition {
  return {
    id: 'dsh',
    plugin: async (ctx: Context) => mountDshEngine(ctx, await resolveWebEngineComposition(installPackageUrl, capabilities)),
  }
}

/**
 * Build the `dsh` engine definition from a composition a surface already
 * resolved itself (Desktop's `prepareDesktopProfile()`: its own profile
 * selection, market/editor/BLEND patch layering, and worker bare-module base
 * URL). Performs no profile resolution of its own - unlike
 * {@link createDshEngineDefinition}, which is the CLI/TUI flavor that
 * resolves a profile by name through `@acryldev/harness-runtime`'s own profile
 * system. Handing an already-resolved composition to that function would
 * silently discard it and resolve a different profile instead.
 */
export function createDshEngineDefinitionFromComposition(
  composition: DshEngineComposition,
): AcrylEngineDefinition {
  if (composition.surface.trim() === '') throw new Error('ACRYL dsh engine surface must not be empty')
  return {
    id: 'dsh',
    plugin: (ctx: Context) => mountDshEngine(ctx, composition),
  }
}
