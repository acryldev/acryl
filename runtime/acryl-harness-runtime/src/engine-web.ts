/**
 * The `acrylWeb` provider: ACRYL's web port (`acryl-control`) answered by DeepSeek Harness's `webServer` today. A thin delegate, no logic: every call
 * goes to the live `webServer`, so a consumer's registrations land on the carrier that is serving the page, and when that carrier is replaced the
 * adapter and its consumers unload together (Cordis rebinding) and register again on the new one.
 *
 * @module acryl-harness-runtime/engine-web
 */

import type { Context } from '@deepseek-ai/cordis'
import type { AcrylWeb } from 'acryl-control'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { markHostAdmitted } from 'acryl-loopback-http'
import type { IncomingMessage } from 'node:http'

/**
 * Provide `acrylWeb` on `ctx`, which must be able to see `webServer` (call it inside `ctx.inject(['webServer'], ...)`). The registration is owned by `ctx`'s
 * Fiber: it ends with it.
 */
export function provideAcrylWeb(ctx: Context): void {
  // The carrier's own trust and authentication policy (DSH's connection: Host fence, cross-site and Origin fences, browser session cookie) decides
  // first; a request it admits is marked so ACRYL's private routes accept it. Without a connection service the routes keep their own strict check.
  const admit = (req: IncomingMessage): void => {
    const connection = ctx.get('connection')
    if (connection !== undefined && connection.requestRejection(req) === undefined) markHostAdmitted(req)
  }
  const port: AcrylWeb = {
    get host() { return ctx.webServer.host },
    get port() { return ctx.webServer.port },
    register: route => ctx.webServer.register({ ...route, handler: (req, res) => { admit(req); return route.handler(req, res) } }),
    registerUpgrade: route => ctx.webServer.registerUpgrade({ ...route, handler: (req, socket, head) => { admit(req); return route.handler(req, socket, head) } }),
  }
  ctx.effect(() => {
    const dispose = ctx.reflect.provide('acrylWeb', port)
    return () => { void dispose() }
  }, 'acryl-harness-runtime: acrylWeb')
}
