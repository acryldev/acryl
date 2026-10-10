/**
 * ACRYL running inside a stock DeepSeek Harness host (the shell DeepSeek ships), rather than inside ACRYL's own engine host.
 *
 * ACRYL's engine host (`engine-dsh.ts`) mounts a profile and, from its own composition root, registers the services ACRYL's plugins read: the app instance,
 * the web and tools ports, the session log. A stock host mounts the profile itself and runs none of that, so a profile that composes ACRYL's plugins must
 * bring those services with it. This is that set, as one function an ordinary profile plugin calls: it only registers what a stock host does not have, and
 * everything it registers ends with the calling plugin's Fiber.
 *
 * @module acryl-harness-runtime/engine-hosted
 */

import type { Context } from '@deepseek-ai/cordis'
import { hostedInstance } from './instance/index.ts'
import { installSessionLogExporter } from './session-log-exporter.ts'
import { provideAcrylTools } from './engine-tools.ts'
import { provideAcrylWeb } from './engine-web.ts'

export interface HostedAcrylOptions {
  /** The engine home the host runs on (`ProfileContext.home`). */
  readonly dshHome: string
  /** The profile the host mounted (`ProfileContext.name`). */
  readonly profileName: string
}

/** Register the services ACRYL's plugins need on a stock DSH host. Call from a plugin that injects `profileContext`. */
export function provideHostedAcrylServices(ctx: Context, options: HostedAcrylOptions): void {
  ctx.effect(() => ctx.provide('appInstance', hostedInstance(options.dshHome)), 'acryl-harness-runtime: appInstance')
  // Read by the tools that describe where the agent runs (acryl_workspace_status): the hosted shell is the Desktop surface.
  process.env.ACRYL_SURFACE = 'desktop'
  process.env.ACRYL_PROFILE = options.profileName
  ctx.inject(['webServer'], webCtx => { provideAcrylWeb(webCtx) })
  ctx.inject(['tools'], toolsCtx => { provideAcrylTools(toolsCtx) })
  installSessionLogExporter(ctx, { surface: 'desktop', dshHome: options.dshHome })
}
