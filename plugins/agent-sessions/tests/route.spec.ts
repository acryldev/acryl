import { describe, expect, test } from 'vitest'
import { AGENT_SESSIONS_API_PREFIX } from '../src/contract.ts'
import { agentSessionsRoutes } from '../src/route.ts'
import { call, post } from './call.ts'

function recorder() {
  const seen: Array<{ method: string; url: string; cookie: string | null; body: string }> = []
  return {
    seen,
    server: {
      async fetch(request: Request) {
        seen.push({ method: request.method, url: request.url, cookie: request.headers.get('cookie'), body: request.method === 'GET' ? '' : await request.text() })
        return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } })
      },
    },
  }
}

describe('the durable session routes', () => {
  test('a request from the app page reaches the session server with the prefix removed, a body kept and no cookie', async () => {
    const { seen, server } = recorder()
    const app = agentSessionsRoutes(() => server)
    expect((await call(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/entries?after=3`, { headers: { cookie: 'session=secret' } })).status).toBe(200)
    expect((await post(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/submit`, { content: 'hi', requestId: 'r1' })).status).toBe(200)
    expect(seen.map((r) => [r.method, new URL(r.url).pathname + new URL(r.url).search, r.cookie])).toEqual([
      ['GET', '/sessions/s1/entries?after=3', null],
      ['POST', '/sessions/s1/submit', null],
    ])
    expect(JSON.parse(seen[1]!.body)).toEqual({ content: 'hi', requestId: 'r1' })
  })

  test('another page is refused and never reaches the session server', async () => {
    const { seen, server } = recorder()
    const app = agentSessionsRoutes(() => server)
    const res = await call(app, `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/entries`, { headers: { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' } })
    expect(res.status).toBe(403)
    expect(seen).toEqual([])
  })

  test('without a running session server it answers 503', async () => {
    const res = await call(agentSessionsRoutes(() => undefined), `${AGENT_SESSIONS_API_PREFIX}/sessions/s1/entries`)
    expect(res.status).toBe(503)
  })
})
