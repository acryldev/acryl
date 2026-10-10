/**
 * ACRYL inside a stock DeepSeek Harness host.
 *
 * ACRYL's plugins read services that ACRYL's own engine host registers (the app instance, the web and tools ports, the session log); a stock host runs
 * none of that, so `provideHostedAcrylServices` registers them from here.
 *
 * ACRYL's extension tools (`acryl_install_plugin`, `/reload`, the Blend commands) need three services that ACRYL's own hosts provide from their
 * composition roots: `desktopProfiles` (which profile is active), `desktopPnpm` (run the package manager in it) and `livePluginActivation`
 * (mount or unmount an installed bundle in the running host). A stock DSH host already owns the facts behind them: `profileContext` (name,
 * directory, the app's package manager) and `pluginManager` (select a bundle, reload the Loader live). This plugin only adapts those to the three
 * names, so the extension tools run unchanged and no second plugin lifecycle exists.
 *
 * Requires: `profileContext`, `pluginManager`.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { provideHostedAcrylServices } from 'acryl-harness-runtime'

export const name = 'acryl-hosted-services'
export const inject = ['profileContext', 'pluginManager']

/** Run the profile's package manager in its directory; `-w` because a profile is a pnpm workspace root of one package. */
function runPnpm(profile, args, signal) {
  const manager = profile.packageManager
  const child = spawn(manager?.command ?? 'pnpm', [...(manager?.args ?? []), ...args, '-w'], {
    cwd: profile.dir,
    env: { ...process.env, ...manager?.env },
    signal,
  })
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  child.stdout?.pipe(stdout)
  child.stderr?.pipe(stderr)
  // 'close', not 'exit': 'exit' can fire before the piped output has drained.
  const done = new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (exitCode, exitSignal) => resolve({ exitCode, signal: exitSignal }))
  })
  return { stdout, stderr, done, cancel: () => { child.kill() } }
}

/** The bundles the profile selects, read from its package.json (what `pluginManager` writes when it enables or disables one). */
function selectedBundles(profile) {
  try {
    const bundles = JSON.parse(readFileSync(join(profile.dir, 'package.json'), 'utf8')).dsh?.profile?.bundles
    return Array.isArray(bundles) ? bundles : []
  } catch { return [] }
}

/** A manager answer that did not take effect is an error here; `restart-required` is a valid answer (saved, applies at the next start). */
function assertApplied(result, what) {
  if (result.application === 'failed' || result.application === 'cancelled') {
    const reason = result.error === undefined ? result.application : (result.error.message ?? JSON.stringify(result.error))
    throw new Error(`${what}: ${reason}`)
  }
}

export function apply(ctx) {
  const profile = ctx.profileContext
  provideHostedAcrylServices(ctx, { dshHome: profile.home, profileName: profile.name })
  const manager = ctx.pluginManager
  ctx.effect(() => ctx.provide('desktopProfiles', {
    get current() { return { name: profile.name, dir: profile.dir } },
  }))
  ctx.effect(() => ctx.provide('desktopPnpm', {
    /** `args` are the `dsh plugin` verbs the extension tools use (`add file:<dir>`, `remove <name>`). */
    runPlugin: (args, _invokingDir, signal) => runPnpm(profile, ['--config.minimum-release-age=0', ...args], signal),
  }))
  ctx.effect(() => ctx.provide('livePluginActivation', {
    async activate(packageName) { assertApplied(await manager.setBundleEnabled(packageName, true), `could not activate ${packageName}`) },
    async deactivate(packageName) { assertApplied(await manager.setBundleEnabled(packageName, false), `could not deactivate ${packageName}`) },
    async setEnabled(packageName, enabled) { assertApplied(await manager.setBundleEnabled(packageName, enabled), `could not ${enabled ? 'enable' : 'disable'} ${packageName}`); return true },
    statusOf: packageName => selectedBundles(profile).includes(packageName) ? 'active' : undefined,
  }))
}
