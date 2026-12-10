/**
 * Cordis Host plugin: the app's agent sessions on `@acryldev/durable`.
 *
 * Off by default (`enabled: false`): the row costs nothing until an app turns it on. When on, it mounts durable as a child plugin (its session files
 * in `<app home>/durable`, the model provider `durableModels` with the key from the environment), offers the app's DSH tools through
 * `dshToolsPort` as the service `durableTools`, and serves durable's session server behind the app's own page. One effect owns the route, so a
 * stop unmounts it first; the child plugins close the sessions (commits, watchers, writer locks) when this plugin is disposed.
 */

import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@acryldev/blends/cordis/router'
import type {} from '@acryldev/blends/cordis/router-http'
import { durable, durableModels, type DurableService } from '@acryldev/durable/plugin'
import { AGENT_SESSIONS_API_PREFIX } from './contract.ts'
import { dshToolsPort, type DshTools } from './dsh-tools-port.ts'
import { agentSessionsRoutes } from './route.ts'

export const name = 'acryl-agent-sessions'
export const inject = ['tools', 'router', 'routerHttp', 'appInstance']

/** The part of the runtime's `appInstance` service this plugin reads. */
interface AppInstanceService {
  readonly home: string
}

export interface AgentSessionsConfig {
  /** Turn durable chats on. Default false. */
  readonly enabled?: boolean
  /** The tools a durable chat may use; default the reading tools only. */
  readonly allowTools?: readonly string[]
  /** Tools (by name) that may run again after a kill; every other tool is not run again. */
  readonly replaySafe?: readonly string[]
  /** The agent's standing instructions for a new session. */
  readonly instructions?: string
  /** The model endpoint. Absent: DeepSeek, with the key from `DEEPSEEK_API_KEY` (read when a request is made, never written to a session file). */
  readonly models?: { readonly apiKey?: string; readonly baseUrl?: string }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    appInstance: AppInstanceService
    durableTools: ReturnType<typeof dshToolsPort>
  }
}

export function apply(ctx: Context, config: AgentSessionsConfig = {}): void {
  if (config.enabled !== true) {
    ctx.logger.info('@acryldev/agent-sessions: off (set enabled: true to run chats on @acryldev/durable)')
    return
  }
  ctx.provide('durableTools', dshToolsPort(ctx.tools as unknown as DshTools, { replaySafe: config.replaySafe ?? [], ...(config.allowTools === undefined ? {} : { allow: config.allowTools }) }))
  ctx.plugin(durableModels, { ...config.models })
  ctx.plugin(durable, {
    dir: join(ctx.appInstance.home, 'durable'),
    tools: 'durableTools',
    ...(config.replaySafe === undefined ? {} : { replaySafe: [...config.replaySafe] }),
    ...(config.instructions === undefined ? {} : { instructions: config.instructions }),
  })
  ctx.effect(() => {
    ctx.router.route('/', agentSessionsRoutes(() => ctx.get('durable') as DurableService | undefined))
    ctx.routerHttp.mount(AGENT_SESSIONS_API_PREFIX)
    return () => {}
  }, '@acryldev/agent-sessions: the durable session routes')
}

export { AGENT_SESSIONS_API_PREFIX } from './contract.ts'
export { dshToolsPort, READ_ONLY_TOOLS } from './dsh-tools-port.ts'
export type { DshTools, DshToolsPortOptions, DurableToolsPort } from './dsh-tools-port.ts'
export { agentSessionsRoutes } from './route.ts'
