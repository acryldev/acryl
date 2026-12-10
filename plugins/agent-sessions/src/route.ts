/**
 * The durable session server behind the app's own page. Every request below the prefix goes to `ctx.durable.fetch` with the prefix removed
 * (`POST /sessions/<id>/submit`, `GET /sessions/<id>/watch`, ...): its answers, its server-sent events and its refusals are durable's own.
 */

import { Acryl } from '@acryldev/blends'
import { error } from '@acryldev/loopback-http'
import { ownPage, privateApi } from '@acryldev/loopback-http/router'
import { AGENT_SESSIONS_API_PREFIX } from './contract.ts'

/** The part of `ctx.durable` the route uses. */
export interface SessionServer {
  fetch(request: Request): Promise<Response>
}

export function agentSessionsRoutes(server: () => SessionServer | undefined): Acryl {
  const app = new Acryl()
  app.all(`${AGENT_SESSIONS_API_PREFIX}/*`, ownPage, async (c) => {
    const service = server()
    if (service === undefined) return c.json(error('durable chat is not running'), 503)
    const url = new URL(c.req.url)
    url.pathname = url.pathname.slice(AGENT_SESSIONS_API_PREFIX.length) || '/'
    // Durable's server needs no cookie and takes the person from its own `sender` field: nothing of the page's credentials goes in.
    const headers = new Headers(c.req.raw.headers)
    headers.delete('cookie')
    const init: RequestInit & { duplex?: 'half' } = { method: c.req.method, headers, signal: c.req.raw.signal }
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
      init.body = c.req.raw.body
      init.duplex = 'half'
    }
    return service.fetch(new Request(url, init))
  })
  return privateApi(AGENT_SESSIONS_API_PREFIX, app)
}
