/** Safe by default end to end: the request policy in the standalone server, its 403 answers, ACRYL_ALLOWED_HOSTS and route opt-outs. */
import { connect } from 'node:net'
import { Context } from '@deepseek-ai/cordis'
import { Acryl, apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import * as nodeServer from '../src/index.ts'

const contexts: Context[] = []
const saved = process.env.ACRYL_ALLOWED_HOSTS
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
  if (saved === undefined) delete process.env.ACRYL_ALLOWED_HOSTS
  else process.env.ACRYL_ALLOWED_HOSTS = saved
})

async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, { hostname: '127.0.0.1', port: 0, scan: 0 })
  return ctx
}

/** One raw HTTP/1.1 exchange, so tests can send any Host, Origin and Sec-Fetch-* headers a browser sends. */
function raw(port: number, method: string, path: string, headers: Record<string, string>, body = ''): Promise<{ status: number; headers: string; body: string }> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      const all: Record<string, string> = { ...headers }
      if (body !== '') all['Content-Length'] = String(Buffer.byteLength(body))
      socket.write(`${method} ${path} HTTP/1.1\r\n${Object.entries(all).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\nConnection: close\r\n\r\n${body}`)
    })
    let data = ''
    socket.setEncoding('utf8')
    socket.on('data', chunk => { data += chunk })
    socket.on('end', () => {
      const split = data.indexOf('\r\n\r\n')
      const head = split === -1 ? data : data.slice(0, split)
      resolve({
        status: Number(/^HTTP\/1\.[01] (\d{3})/u.exec(head)?.[1]),
        headers: head,
        body: split === -1 ? '' : data.slice(split + 4),
      })
    })
    socket.on('error', reject)
  })
}

const portOf = (ctx: Context): number => Number(new URL(ctx.nodeServer.url).port)
const hostOf = (port: number): string => `127.0.0.1:${String(port)}`

describe('safe by default in the standalone server', () => {
  it('lets the app\'s own loopback page through and refuses a foreign Host in plain words, with a readable page for a browser', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/', c => c.text('home')).post('/save', c => c.text('saved')), { app: true })
    const port = portOf(ctx)
    expect(await (await fetch(`${ctx.nodeServer.url}/`)).text()).toBe('home')
    expect((await fetch(`${ctx.nodeServer.url}/save`, { method: 'POST' })).status).toBe(200)

    const page = await raw(port, 'GET', '/', { Host: 'evil.example', Accept: 'text/html' })
    expect(page.status).toBe(403)
    expect(page.headers).toMatch(/content-type: text\/html/iu)
    expect(page.body).toContain('Request refused')
    expect(page.body).toContain('evil.example')
    expect(page.body).toContain('ACRYL_ALLOWED_HOSTS')

    const api = await raw(port, 'GET', '/', { Host: 'evil.example' })
    expect(api.status).toBe(403)
    expect(api.headers).toMatch(/content-type: application\/json/iu)
    expect(JSON.parse(api.body)).toMatchObject({ code: 'host' })
    expect((JSON.parse(api.body) as { error: string }).error).toContain('ACRYL_ALLOWED_HOSTS')

    expect((await raw(port, 'GET', '/', { Host: `127.0.0.1:${String(port + 1)}` })).status).toBe(403)
    expect((await raw(port, 'GET', '/', { Host: `localhost:${String(port)}` })).status).toBe(200)
  })

  it('allows an OAuth return and a clicked link (top-level GET navigation) and refuses an iframe, an image, a script and a fetch from another site', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/callback', c => c.text('signed in')).post('/change', c => c.text('changed')))
    const port = portOf(ctx)
    const cross: Record<string, string> = { Host: hostOf(port), 'Sec-Fetch-Site': 'cross-site' }
    const nav = { ...cross, 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }
    expect((await raw(port, 'GET', '/callback', nav)).status).toBe(200)
    expect((await raw(port, 'GET', '/callback', nav)).body).toBe('signed in')
    expect((await raw(port, 'POST', '/change', nav)).status).toBe(403)
    for (const extra of [
      { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' },
      { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image' },
      { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script' },
      { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' },
    ]) {
      const answer = await raw(port, 'GET', '/callback', { ...cross, ...extra })
      expect(answer.status, JSON.stringify(extra)).toBe(403)
      expect(answer.body, JSON.stringify(extra)).toMatch(/Request refused|"code":"site"/u)
    }
    // A cross-site navigation under a foreign Host is still refused.
    expect((await raw(port, 'GET', '/callback', { ...nav, Host: 'evil.example' })).status).toBe(403)
  })

  it('refuses a change from another origin and Origin null; a change with its own Origin or none (curl, a script) passes', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().post('/change', c => c.text('changed')))
    const port = portOf(ctx)
    const own = `http://${hostOf(port)}`
    expect((await raw(port, 'POST', '/change', { Host: hostOf(port), Origin: own })).status).toBe(200)
    expect((await raw(port, 'POST', '/change', { Host: hostOf(port) })).status).toBe(200)
    const foreign = await raw(port, 'POST', '/change', { Host: hostOf(port), Origin: 'http://evil.example' })
    expect(foreign.status).toBe(403)
    expect(JSON.parse(foreign.body)).toMatchObject({ code: 'origin' })
    const nulled = await raw(port, 'POST', '/change', { Host: hostOf(port), Origin: 'null' })
    expect(nulled.status).toBe(403)
    expect(JSON.parse(nulled.body).error).toContain('Origin: null')
    expect((await raw(port, 'POST', '/change', { Host: hostOf(port), Origin: `http://localhost:${String(port)}` })).status).toBe(403)
  })

  it('opens exactly the host names and ports in ACRYL_ALLOWED_HOSTS, for a published port or a private name', async () => {
    process.env.ACRYL_ALLOWED_HOSTS = 'mybox.local:8080'
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/', c => c.text('home')).post('/change', c => c.text('changed')))
    const port = portOf(ctx)
    expect((await raw(port, 'GET', '/', { Host: 'mybox.local:8080' })).status).toBe(200)
    expect((await raw(port, 'POST', '/change', { Host: 'mybox.local:8080', Origin: 'http://mybox.local:8080' })).status).toBe(200)
    expect((await raw(port, 'POST', '/change', { Host: 'mybox.local:8080', Origin: 'http://evil.example' })).status).toBe(403)
    expect((await raw(port, 'GET', '/', { Host: 'other.local:8080' })).status).toBe(403)
    // The loopback address still works, and a cross-site frame from the allowed host name is still refused.
    expect((await raw(port, 'GET', '/', { Host: hostOf(port) })).status).toBe(200)
    expect((await raw(port, 'GET', '/', { Host: 'mybox.local:8080', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'iframe' })).status).toBe(403)
  })

  it('lets a route that opted out with a reason through, and a raw registration with a reason; an open route without a reason throws', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().post('/hook', c => c.text('hook')).post('/closed', c => c.text('closed')), {
      open: [{ method: 'POST', path: '/hook', reason: 'a partner posts here' }],
    })
    const port = portOf(ctx)
    const post = { Host: 'evil.example', Origin: 'https://partner.example', 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'text/plain' }
    expect((await raw(port, 'POST', '/hook', post, 'hi')).body).toBe('hook')
    expect((await raw(port, 'POST', '/closed', post, 'hi')).status).toBe(403)
    expect(() => ctx.nodeServer.registerRaw({ kind: 'exact', path: '/raw-open', handler: (_req, res) => { res.end('raw open') }, open: true })).toThrow(/needs a reason/u)
    ctx.nodeServer.registerRaw({ kind: 'exact', path: '/raw-open', handler: (_req, res) => { res.end('raw open') }, open: true, reason: 'a partner posts here' })
    expect((await raw(port, 'GET', '/raw-open', { Host: 'evil.example' })).body).toBe('raw open')
    expect(ctx.nodeServer.registrations().find(entry => entry.path === '/raw-open')?.open).toBe(true)
  })

  it('refuses a WebSocket upgrade from a foreign Origin or Host and lets the app\'s own page upgrade', async () => {
    const ctx = await boot()
    let upgraded = ''
    ctx.nodeServer.registerRawUpgrade({ path: '/socket', handler: (req, socket) => { upgraded = req.headers.host ?? ''; socket.destroy() } })
    const port = portOf(ctx)
    const upgrade = (host: string, origin?: string) => new Promise<string>((resolve, reject) => {
      const client = connect(port, '127.0.0.1', () => {
        const extra = origin === undefined ? '' : `Origin: ${origin}\r\n`
        client.write(`GET /socket HTTP/1.1\r\nHost: ${host}\r\n${extra}Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`)
      })
      let data = ''
      client.setEncoding('utf8')
      client.on('data', chunk => { data += chunk })
      client.on('error', reject)
      client.on('close', () => { resolve(data) })
      setTimeout(() => { client.destroy(); resolve(data) }, 2000)
    })
    const foreignOrigin = await upgrade(hostOf(port), 'http://evil.example')
    expect(foreignOrigin.startsWith('HTTP/1.1 403')).toBe(true)
    const foreignHost = await upgrade('evil.example')
    expect(foreignHost.startsWith('HTTP/1.1 403')).toBe(true)
    upgraded = ''
    await upgrade(hostOf(port), `http://${hostOf(port)}`)
    expect(upgraded).toBe(hostOf(port))
    upgraded = ''
    await upgrade(hostOf(port))
    expect(upgraded).toBe(hostOf(port))
  })

  it('applies the same navigation, frame and Origin rules on the visitor listener', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/callback', c => c.text('signed in')).post('/change', c => c.text('changed')), { app: true })
    const port = await ctx.sharedApp.start({ origin: 'https://crm.example.test' })
    const base = { Host: 'crm.example.test' }
    const nav = { ...base, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' }
    expect((await raw(port, 'GET', '/callback', nav)).body).toBe('signed in')
    expect((await raw(port, 'GET', '/callback', { ...base, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'iframe' })).status).toBe(403)
    expect((await raw(port, 'GET', '/callback', { ...base, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Dest': 'image' })).status).toBe(403)
    expect((await raw(port, 'GET', '/callback', { ...base, 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors' })).status).toBe(403)
    expect((await raw(port, 'POST', '/change', { ...base, Origin: 'https://crm.example.test' })).status).toBe(200)
    expect((await raw(port, 'POST', '/change', { ...base, Origin: 'null' })).status).toBe(403)
    // The local setting never opens the visitor listener.
    process.env.ACRYL_ALLOWED_HOSTS = '127.0.0.1:1'
    expect((await raw(port, 'GET', '/callback', { Host: hostOf(port) })).status).toBe(403)
  })
})
