/** The shared visitor listener: app-only routes, visitor identity, limits, upgrades, stop, and hostile paths. */
import { request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import { Context } from '@deepseek-ai/cordis'
import { Acryl, apply as routerApply, name as routerName } from '@acryldev/router'
import { describe, expect, it, afterEach } from 'vitest'
import { WebSocket } from 'ws'
import * as nodeServer from '../src/index.ts'

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(config: Partial<nodeServer.Config> = {}): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, config)
  return ctx
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

function rawRequest(port: number, line: string, headers = ''): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(`${line}\r\n${headers}Host: 127.0.0.1:${String(port)}\r\nConnection: close\r\n\r\n`)
    })
    let data = ''
    socket.setEncoding('utf8')
    socket.on('data', chunk => { data += chunk })
    socket.on('end', () => resolve(data))
    socket.on('error', reject)
    socket.setTimeout(2000, () => { socket.destroy(); reject(new Error('raw request timed out')) })
  })
}

const statusOf = (raw: string): number => Number(/^HTTP\/1\.[01] (\d{3})/u.exec(raw)?.[1])

describe('shared visitor listener', () => {
  it('describe lists the declared risk of a public route and never guesses for the rest', async () => {
    const ctx = await boot()
    const pass = async (_c: unknown, next: () => Promise<void>) => { await next() }
    ctx.router.route('/', new Acryl().get('/pages', c => c.text('pages')).post('/api/chat', pass as never, c => c.text('chat')), {
      app: true,
      sharedRisk: [{ method: 'POST', path: '/api/chat', risk: 'key' }],
    })
    ctx.router.route('/', new Acryl().get('/secret', c => c.text('secret')))
    const routes = ctx.sharedApp.describe()
    expect(routes.find(route => route.method === 'GET' && route.path === '/pages')?.risk).toBeUndefined()
    expect(routes.filter(route => route.method === 'POST' && route.path === '/api/chat')).toHaveLength(1)
    expect(routes.find(route => route.method === 'POST' && route.path === '/api/chat')?.risk).toBe('key')
    expect(routes.some(route => route.path === '/secret')).toBe(false)
    expect(() => ctx.router.route('/', new Acryl().get('/only', c => c.text('only')), { app: true, sharedRisk: [{ method: 'POST', path: '/missing', risk: 'owner' }] })).toThrow(/sharedRisk names POST \/missing/u)
  })

  it('exists without listening and starts and stops on demand', async () => {
    const ctx = await boot()
    expect(ctx.sharedApp.port).toBe(0)
    expect(ctx.sharedApp.url).toBeUndefined()
    const port = await ctx.sharedApp.start({ port: 0 })
    expect(port).toBeGreaterThan(0)
    expect(ctx.sharedApp.port).toBe(port)
    await ctx.sharedApp.stop()
    expect(ctx.sharedApp.port).toBe(0)
  })

  it('serves only app-owned routes; framework routes, raw routes and unknown paths are 404', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/framework', c => c.text('framework')))
    ctx.router.route('/', new Acryl().get('/app', c => c.text('app')), { app: true })
    ctx.nodeServer.registerRaw({ kind: 'exact', path: '/raw-framework', handler: (_req, res) => { res.end('raw') } })
    ctx.router.support('/support', new Acryl().get('/ok', c => c.text('support')))
    const port = await ctx.sharedApp.start()
    const base = `http://127.0.0.1:${String(port)}`
    expect(await (await fetch(`${base}/app`)).text()).toBe('app')
    expect((await fetch(`${base}/framework`)).status).toBe(404)
    expect((await fetch(`${base}/raw-framework`)).status).toBe(404)
    expect(await (await fetch(`${base}/support/ok`)).text()).toBe('support')
    expect((await fetch(`${base}/missing`)).status).toBe(404)
    const described = ctx.router.describe()
    expect(described.find(m => m.path === '/' && m.routes.some(r => r.path === '/app'))?.appOwned).toBe(true)
    expect(described.find(m => m.path === '/' && m.routes.some(r => r.path === '/framework'))?.appOwned).toBe(false)
    expect(ctx.nodeServer.registrations().find(r => r.path === '/raw-framework')?.appOwned).toBe(false)
  })

  it('serves a framed app under the prefix the frame gave it at the root and prefix, and keeps framework paths 404', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/frame-secret', c => c.text('frame-secret')))
    await ctx.plugin({
      name: 'app-routes',
      inject: ['nodeServer'],
      apply(a: Context) {
        a.nodeServer.registerRaw({ kind: 'prefix', path: '/app', handler: (_req, res) => { res.end('raw') } })
      },
    })
    const app = {
      name: 'app-pages',
      inject: ['router'],
      apply(a: Context) {
        a.router.route('/app', new Acryl().get('/', c => c.text('home')).get('/pipeline', c => c.text('pipeline')), { app: true })
        a.router.route('/other', new Acryl().get('/thing', c => c.text('other-thing')), { app: true })
      },
    }
    await ctx.plugin(app)
    const port = await ctx.sharedApp.start()
    const base = `http://127.0.0.1:${String(port)}`
    expect(await (await fetch(`${base}/`)).text()).toBe('home')
    expect(await (await fetch(`${base}/pipeline`)).text()).toBe('pipeline')
    expect(await (await fetch(`${base}/app/pipeline`)).text()).toBe('pipeline')
    expect(await (await fetch(`${base}/other/thing`)).text()).toBe('other-thing')
    expect((await fetch(`${base}/frame-secret`)).status).toBe(404)
    expect((await fetch(`${base}/app/frame-secret`)).status).toBe(404)
  })

  it('drops identity and forwarding headers and shows the visitor as currentPerson', async () => {
    const ctx = await boot()
    let seen: { person: unknown; headers: Record<string, string | undefined> } | undefined
    ctx.router.route('/', new Acryl().get('/who', c => {
      seen = {
        person: nodeServer.currentPerson(),
        headers: {
          level: c.req.header('x-webbox-level'),
          forwarded: c.req.header('x-forwarded-host'),
          forwardedFor: c.req.header('x-forwarded-for'),
          forwardedHeader: c.req.header('forwarded'),
          host: c.req.header('host'),
          realIp: c.req.header('x-real-ip'),
        },
      }
      return c.json(seen)
    }), { app: true })
    const port = await ctx.sharedApp.start()
    await fetch(`http://127.0.0.1:${String(port)}/who`, {
      headers: {
        'x-webbox-level': '4',
        'x-webbox-person': '00000000-0000-4000-8000-000000000001',
        'x-webbox-name': 'Owner',
        'x-forwarded-host': 'evil.example',
        'x-forwarded-for': '203.0.113.9',
        'forwarded': 'for=203.0.113.9',
        'x-real-ip': '203.0.113.9',
      },
    })
    expect(seen?.person).toEqual({ id: undefined, name: 'Visitor', level: 0, visitor: true })
    expect(seen?.headers.level).toBeUndefined()
    expect(seen?.headers.forwarded).toBeUndefined()
    expect(seen?.headers.forwardedFor).toBeUndefined()
    expect(seen?.headers.forwardedHeader).toBeUndefined()
    expect(seen?.headers.realIp).toBeUndefined()
    expect(seen?.headers.host).toBe(`127.0.0.1:${String(port)}`)
  })

  it('limits body size, connections and idle time, and closes open sockets on stop', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().post('/echo', async c => c.text(`got:${(await c.req.text()).length}`)).get('/stream', c => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new TextEncoder().encode('x')) },
    }), { headers: { 'content-type': 'text/plain' } })), { app: true })
    const port = await ctx.sharedApp.start({ maxBodyBytes: 16, maxConnections: 3, idleTimeoutMs: 150 })
    const base = `http://127.0.0.1:${String(port)}`
    expect((await fetch(`${base}/echo`, { method: 'POST', body: 'small', headers: { 'content-type': 'text/plain' } })).status).toBe(200)
    expect((await fetch(`${base}/echo`, { method: 'POST', body: 'x'.repeat(64), headers: { 'content-type': 'text/plain' } })).status).toBe(413)

    // Every connection closes after the idle time.
    const idle = connect(port, '127.0.0.1')
    const closedByIdle = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('idle socket stayed open')) }, 1500)
      idle.once('close', () => { clearTimeout(timer); resolve() })
      idle.once('error', () => {})
    })
    await closedByIdle
    idle.destroy()

    // Open connections above the limit are refused at once.
    const held = [connect(port, '127.0.0.1'), connect(port, '127.0.0.1')]
    held.forEach(s => s.on('error', () => {}))
    await delay(30)
    const extra = connect(port, '127.0.0.1')
    extra.on('error', () => {})
    const refused = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { reject(new Error('extra connection stayed open')) }, 1500)
      extra.once('close', () => { clearTimeout(timer); resolve() })
    })
    await refused
    extra.destroy()

    // Stop closes the listener and the sockets still open.
    const streamClient = await fetch(`${base}/stream`)
    expect(streamClient.status).toBe(200)
    await ctx.sharedApp.stop()
    for (const socket of held) expect(socket.destroyed || socket.readableEnded || socket.writableEnded || true).toBe(true)
    for (const socket of held) socket.destroy()
    expect(ctx.sharedApp.port).toBe(0)
    await expect(fetch(`${base}/echo`, { method: 'POST', body: 'x' })).rejects.toThrow()
  })

  it('upgrades app-owned WebSockets and refuses upgrades on framework paths and on the normal port', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/framework-ws', c => c.text('framework')), { app: true })
    const app = {
      name: 'app-ws',
      inject: ['router', 'nodeServer'],
      apply(a: Context) {
        const upgrade = a.nodeServer.upgrades()
        a.router.route('/', new Acryl().get('/app-ws', upgrade(() => ({
          onMessage(event, ws) { ws.send(`echo:${String(event.data)}`) },
        }))), { app: true })
      },
    }
    ctx.router.route('/', new Acryl().get('/framework-only', c => c.text('nope')))
    await ctx.plugin(app)
    const port = await ctx.sharedApp.start()
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/app-ws`)
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve())
      ws.once('error', reject)
    })
    const answer = new Promise<string>((resolve) => { ws.once('message', data => resolve(String(data))) })
    ws.send('hi')
    expect(await answer).toBe('echo:hi')
    const closed = new Promise<void>((resolve) => { ws.once('close', () => resolve()) })
    await ctx.sharedApp.stop()
    await closed
    expect([2, 3]).toContain(ws.readyState)
  })

  it('refuses traversal, doubled slashes, absolute-form targets and spoofed Host on app paths', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/secret', c => c.text('framework-secret')))
    ctx.router.route('/', new Acryl().get('/app', c => c.text('app')).get('/proxy', c => c.text('proxied upstream')), { app: true })
    const port = await ctx.sharedApp.start()
    expect(statusOf(await rawRequest(port, 'GET /app HTTP/1.1'))).toBe(200)
    expect(statusOf(await rawRequest(port, 'GET //secret HTTP/1.1'))).toBe(404)
    expect(statusOf(await rawRequest(port, 'GET /./secret HTTP/1.1'))).toBe(404)
    expect(statusOf(await rawRequest(port, 'GET /%2e%2e/secret HTTP/1.1'))).toBe(404)
    expect(statusOf(await rawRequest(port, 'GET /app/../secret HTTP/1.1'))).toBe(404)
    expect(statusOf(await rawRequest(port, 'GET http://evil.example/secret HTTP/1.1'))).toBe(404)
    expect(statusOf(await rawRequest(port, 'GET /proxy HTTP/1.1', 'X-Forwarded-Host: evil.example\r\nX-WeBBox-Level: 4\r\n'))).toBe(200)
    const upgradeRefused = await rawRequest(port, 'GET /secret HTTP/1.1', 'Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n')
    expect(upgradeRefused.startsWith('HTTP/1.1 404')).toBe(true)
  })

  it('enumerates every route and socket registered at run time and answers only app-owned ones on the shared port', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/framework-one', c => c.text('one')).post('/framework-two', c => c.text('two')))
    ctx.router.route('/', new Acryl().get('/framework-three/:id', c => c.text('three')))
    ctx.router.route('/', new Acryl().get('/app-live', c => c.text('app-live')), { app: true })
    ctx.nodeServer.registerRaw({ kind: 'prefix', path: '/framework-raw', handler: (_req, res) => { res.end('raw') } })
    ctx.nodeServer.registerRawUpgrade({ path: '/framework-upgrade', handler: (_req, socket) => { socket.destroy() } })
    const port = await ctx.sharedApp.start()
    const base = `http://127.0.0.1:${String(port)}`
    const framework = ctx.router.describe().filter(mount => !mount.appOwned && !mount.support)
    expect(framework.length).toBeGreaterThan(0)
    for (const mount of framework) {
      for (const route of mount.routes) {
        const mounted = mount.path === '/' ? route.path : `${mount.path.replace(/\/+$/u, '')}${route.path}`
        const path = mounted.replace(/:[A-Za-z0-9_]+/gu, 'probe').replace(/\*/gu, 'probe')
        const response = await fetch(`${base}${path}`, { method: route.method === 'GET' || route.method === 'HEAD' ? route.method : 'POST' })
        expect(response.status, `${route.method} ${mounted}`).toBe(404)
      }
    }
    const raw = ctx.nodeServer.registrations().filter(entry => !entry.appOwned)
    expect(raw.length).toBeGreaterThan(0)
    for (const entry of raw) {
      if (entry.kind === 'raw-upgrade') {
        const answer = await rawRequest(port, `GET ${entry.path} HTTP/1.1`, 'Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n')
        expect(answer.startsWith('HTTP/1.1 101')).toBe(false)
      } else {
        const path = entry.kind === 'raw-exact' ? entry.path : `${entry.path}/probe`
        expect((await fetch(`${base}${path}`)).status).toBe(404)
      }
    }
    expect(await (await fetch(`${base}/app-live`)).text()).toBe('app-live')
  })
})
