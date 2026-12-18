/**
 * Cordis Host plugin: the routes behind the ACRYL screen, the first screen of the desktop app (spec 050 T012). It lists the apps in the ACRYL home's
 * `apps.json`, adds, removes, makes, starts and stops them, and stops everything it started when it unloads.
 * Capability boundary: the list and what runs on this machine (one service, `LauncherService`); the drawing is the Client half.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@acryldev/blends/cordis/router'
import type {} from '@acryldev/blends/cordis/router-http'
import { LAUNCHER_API_PREFIX } from './contract.ts'
import { createNodeLauncher } from './node.ts'
import { registerLauncherTools } from './tools.ts'
import { launcherRoutes } from './route.ts'

export const name = 'acryl-launcher-desktop'

/** The part of the runtime's `appInstance` service ACRYL plugins read (every plugin declares exactly this shape, so the augmentations agree). */
interface AppInstanceService {
  readonly home: string
  readonly dshHome: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    appInstance: AppInstanceService
  }
}

export const inject = ['router', 'appInstance']

/**
 * `root` is ACRYL's root (`~/.acryl`), where the apps are listed and made. Absent, it is `appInstance.home`, which is the root in the ACRYL runtime; a
 * Blends frame's `appInstance.home` is the app's own data folder, so its Blend passes the root the AppInstance family names (`acrylRoot` of
 * `@acryldev/instance/storage`) instead of this plugin reading the environment.
 */
export interface Config {
  readonly root?: string
  /**
   * The Blend copy this app runs from and its name (ACRYL Control Center passes its own folder): the screen then says when that Blend has a newer release
   * and updates the copy. Absent (the ACRYL runtime, a terminal), there is no copy to update.
   */
  readonly self?: { readonly folder: string, readonly name: string }
}

export function apply(ctx: Context, config: Config = {}): void {
  const service = createNodeLauncher(config.root ?? ctx.appInstance.home, undefined, config.self)
  void service.prepareTools()
  const report = (operation: string, cause: unknown): void => {
    ctx.logger.error(`@acryldev/launcher-desktop: failed to ${operation}: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
  // Every process this plugin started goes with it, whether it unloads or the app quits.
  ctx.effect(() => () => {
    const kept = service.stopAll()
    if (kept.length > 0) ctx.logger.info(`left open (a Desktop app with its window up; closing the window stops it): ${kept.join(', ')}`)
  }, '@acryldev/launcher-desktop: apps it started')
  // The launcher as tools, for the DSH chat and, through @acryldev/agent-control's gateway, for Claude Code and Codex. Optional: with no tool registry nothing is lost.
  ctx.inject(['acrylTools'], (child) => {
    child.effect(() => registerLauncherTools(child, service), '@acryldev/launcher-desktop: launcher tools')
  })
  ctx.router.route('/', launcherRoutes(service, report))
  // The ACRYL frame host provides routerHttp, which mounts these routes on its web server; the standalone node server serves the whole router itself and
  // has none, so the routes answer at the root there. Optional: routerHttp may arrive after this plugin, and its mount leaves when it goes.
  ctx.inject(['routerHttp'], (inner) => {
    const routerHttp = inner.get('routerHttp')
    if (routerHttp === undefined) return
    const remove = routerHttp.mount(LAUNCHER_API_PREFIX)
    inner.effect(() => () => { remove() }, `@acryldev/launcher-desktop: mount ${LAUNCHER_API_PREFIX}`)
  })
}

export { LauncherRefusal, LauncherService } from './service.ts'
export * from './contract.ts'
