/**
 * Cordis Host plugin for "Continue in the cloud": one router prefix serving the cloud view, its live event stream, and the read-only preflight
 * of a session. The move itself lives in `@acryldev/session-move`; this plugin is the Host adapter and, in its client half, the two buttons.
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@acryldev/blends/cordis/router'
import type {} from '@acryldev/blends/cordis/router-http'
import type {} from '@acryldev/loopback-http/router'
import { CLOUD_API_PREFIX } from './shared.ts'
import { cloudRoutes } from './routes.ts'
import { CloudSessions } from './state.ts'

export const name = 'acryl-cloud-sessions'

/** The part of the runtime's `appInstance` service ACRYL plugins read, declared here so the Context augmentation agrees with the other plugins. */
interface AppInstanceService {
  readonly home: string
  readonly dshHome: string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    appInstance: AppInstanceService
  }
}

/** The router and the app instance; the DSH session services are read optionally, so the plugin also activates in a composition without a chat. */
export const inject = ['router', 'routerHttp', 'appInstance']

export function apply(ctx: Context): void {
  const state = new CloudSessions(ctx)
  ctx.effect(() => {
    state.start()
    return () => { state.dispose() }
  }, '@acryldev/cloud-sessions: session lifecycle watch')
  ctx.router.route('/', cloudRoutes(state, ctx))
  ctx.routerHttp.mount(CLOUD_API_PREFIX)
}
