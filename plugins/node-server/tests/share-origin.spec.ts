/** Share live slice 1 review: ownership does not inherit, app wraps run, visitor connection, public origin, start/stop queue, raw headers, errors. */
import { connect } from 'node:net'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { Acryl, apply as routerApply, connectionOf, markAppFiber, name as routerName } from '@acryldev/router'
import { loopbackOnly } from '@acryldev/router/middleware'
import * as nodeServer from '../src/index.ts'
import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, { hostname: '127.0.0.1', port: 0 })
  return ctx
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const accept = (port: number): Promise<boolean> => new Promise(resolve => {
  const socket = connect(port, '127.0.0.1')
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => resolve(false))
  socket.setTimeout(500, () => { socket.destroy(); resolve(false) })
})

function http(port: number, method: string, path: string, headers: Record<string, string>, body = ''): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      const all = body === '' ? headers : { ...headers, 'Content-Length': String(Buffer.byteLength(body)) }
      socket.write(`${method} ${path} HTTP/1.1\r\n${Object.entries(all).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\nConnection: close\r\n\r\n${body}`)
    })
    let data = ''
    socket.setEncoding('utf8')
    socket.on('data', d => { data += d })
    socket.on('end', () => {
      const split = data.indexOf('\r\n\r\n')
      const head = split === -1 ? data : data.slice(0, split)
      const status = Number(/^HTTP\/1\.[01] (\d{3})/u.exec(head)?.[1])
      resolve({ status, body: split === -1 ? '' : data.slice(split + 4) })
    })
    socket.on('error', reject)
  })
}

function raw(port: number, line: string, headers: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => { socket.write(`${line}\r\n${headers}Connection: close\r\n\r\n`) })
    let data = ''
    socket.setEncoding('utf8')
    socket.on('data', d => { data += d })
    socket.on('end', () => resolve(data))
    socket.on('error', reject)
  })
}

describe('shared visitor listener review points', () => {
  it('does not pass app ownership to a framework plugin the app plugin mounts', async () => {
    const ctx = await boot()
    let childFiber: { await(): Promise<unknown> } | undefined
    const frameworkChild = {
      name: 'framework-child',
      inject: ['router'],
      apply(a: Context) { a.router.route('/', new Acryl().get('/child-route', c => c.text('child'))) },
    }
    await ctx.plugin({
      name: 'app-owner',
      inject: ['router'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        a.router.route('/', new Acryl().get('/own-route', c => c.text('own')), { app: true })
        childFiber = a.plugin(frameworkChild) as unknown as { await(): Promise<unknown> }
      },
    })
    await childFiber?.await()
    const port = await ctx.sharedApp.start()
    const base = `http://127.0.0.1:${String(port)}`
    expect(await (await fetch(`${base}/own-route`)).text()).toBe('own')
    expect((await fetch(`${base}/child-route`)).status).toBe(404)
    expect(await (await fetch(`${ctx.nodeServer.url}/child-route`)).text()).toBe('child')
  })

  it('runs an app-owned wrap on visitors and never a framework wrap', async () => {
    const ctx = await boot()
    ctx.router.wrap(async (c, next) => {
      await next()
      c.res = new Response('framework-wrap', { status: 200 })
    })
    await ctx.plugin({
      name: 'app-guard',
      inject: ['router'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        a.router.wrap(async (c, next) => {
          if (c.req.header('x-app-pass') !== 'yes') {
            c.res = new Response('sign in', { status: 401 })
            return
          }
          await next()
        })
        a.router.route('/', new Acryl().get('/guarded', c => c.text('page')), { app: true })
      },
    })
    const port = await ctx.sharedApp.start()
    const base = `http://127.0.0.1:${String(port)}`
    expect((await fetch(`${base}/guarded`)).status).toBe(401)
    expect(await (await fetch(`${base}/guarded`, { headers: { 'x-app-pass': 'yes' } })).text()).toBe('page')
  })

  it('refuses to start beside an app-owned nodeServer.gate (fail closed)', async () => {
    const ctx = await boot()
    let remove!: () => void
    await ctx.plugin({
      name: 'app-gate',
      inject: ['nodeServer'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        remove = a.nodeServer.gate(() => undefined)
      },
    })
    await expect(ctx.sharedApp.start()).rejects.toThrow(/nodeServer\.gate/u)
    expect(ctx.sharedApp.port).toBe(0)
    remove()
    const port = await ctx.sharedApp.start()
    expect(port).toBeGreaterThan(0)
  })

  it('makes the connection a visitor, not loopback, over HTTP and WebSocket', async () => {
    const ctx = await boot()
    await ctx.plugin({
      name: 'app-conn',
      inject: ['router', 'nodeServer'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        const upgrade = a.nodeServer.upgrades()
        a.router.route('/', new Acryl()
          .get('/conn', c => c.json(connectionOf(c)))
          .get('/ws-conn', upgrade(c => ({
            onOpen(_event, ws) { ws.send(JSON.stringify(connectionOf(c))) },
          }))), { app: true })
      },
    })
    const port = await ctx.sharedApp.start()
    const connection = await (await fetch(`http://127.0.0.1:${String(port)}/conn`)).json() as { remoteAddress?: string; visitor?: boolean }
    expect(connection.remoteAddress).toBe('visitor')
    expect(connection.remoteAddress).not.toMatch(/127\.0\.0\.1|::1/u)
    expect(connection.visitor).toBe(true)
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws-conn`)
    const message = await new Promise<string>((resolve, reject) => {
      ws.once('message', d => resolve(String(d)))
      ws.once('error', reject)
    })
    expect(JSON.parse(message)).toMatchObject({ remoteAddress: 'visitor', visitor: true })
    ws.close()
  })

  it('uses the public origin for URL, Host and protocol; accepts a matching form Origin and refuses a foreign one', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().use(loopbackOnly()).post('/form', c => c.text('saved')).get('/where', c => c.json({
      url: c.req.url,
      host: c.req.header('host'),
      protocol: new URL(c.req.url).protocol,
    })))
    await ctx.plugin({
      name: 'app-form',
      inject: ['router'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        a.router.route('/', new Acryl().use(loopbackOnly()).post('/form', c => c.text('saved')).get('/where', c => c.json({
          url: c.req.url,
          host: c.req.header('host'),
          protocol: new URL(c.req.url).protocol,
        })), { app: true })
      },
    })
    const port = await ctx.sharedApp.start({ origin: 'https://crm.example.test' })
    const where = JSON.parse((await http(port, 'GET', '/where', { Host: 'crm.example.test', Origin: 'https://crm.example.test' })).body) as { url: string; host: string; protocol: string }
    expect(where.url).toBe('https://crm.example.test/where')
    expect(where.host).toBe('crm.example.test')
    expect(where.protocol).toBe('https:')
    const good = await http(port, 'POST', '/form', { Host: 'crm.example.test', Origin: 'https://crm.example.test', 'Content-Type': 'application/x-www-form-urlencoded' }, 'a=1')
    expect(good.status).toBe(200)
    const foreign = await http(port, 'POST', '/form', { Host: 'crm.example.test', Origin: 'https://evil.example', 'Content-Type': 'application/x-www-form-urlencoded' }, 'a=1')
    expect(foreign.status).toBe(403)
    const wrongHost = await http(port, 'GET', '/where', { Host: '127.0.0.1:' + String(port), Origin: 'https://crm.example.test' })
    expect(wrongHost.status).toBe(403)
    await ctx.sharedApp.stop()
    const loop = await ctx.sharedApp.start()
    const badHost = await raw(loop, 'GET /where HTTP/1.1', 'Host: evil.example\r\n')
    expect(badHost.startsWith('HTTP/1.1 403')).toBe(true)
    const loopHost = await raw(loop, 'GET /where HTTP/1.1', `Host: 127.0.0.1:${String(loop)}\r\n`)
    expect(loopHost.startsWith('HTTP/1.1 200')).toBe(true)
  })

  it('serialises start and stop: concurrent starts share one listener, start/stop races leak no port', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/ok', c => c.text('ok')), { app: true })
    const [first, second] = await Promise.all([ctx.sharedApp.start(), ctx.sharedApp.start()])
    expect(first).toBe(second)
    expect(await accept(first)).toBe(true)
    const stopped = ctx.sharedApp.stop()
    const restarted = ctx.sharedApp.start()
    const nextPort = await restarted
    await stopped
    expect(nextPort).toBeGreaterThan(0)
    expect(await (await fetch(`http://127.0.0.1:${String(nextPort)}/ok`)).text()).toBe('ok')
    if (nextPort !== first) expect(await accept(first)).toBe(false)
    const starting = ctx.sharedApp.start()
    const stopping = ctx.sharedApp.stop()
    await Promise.all([starting, stopping])
    expect(ctx.sharedApp.port).toBe(0)
    expect(await accept(nextPort)).toBe(false)
  })

  it('cleans rawHeaders on upgrades too, so nothing reads x-webbox-level or forwarded there', async () => {
    const ctx = await boot()
    await ctx.plugin({
      name: 'app-raw-headers',
      inject: ['router', 'nodeServer'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        const upgrade = a.nodeServer.upgrades()
        a.router.route('/', new Acryl().get('/ws-headers', upgrade(c => ({
          onOpen(_event, ws) {
            const incoming = (c.env as { incoming?: { rawHeaders?: string[] } }).incoming
            ws.send(JSON.stringify({
              level: c.req.header('x-webbox-level') ?? null,
              forwarded: c.req.header('x-forwarded-host') ?? null,
              raw: (incoming?.rawHeaders ?? []).join('|').toLowerCase(),
            }))
          },
        }))), { app: true })
      },
    })
    const port = await ctx.sharedApp.start()
    const ws = new WebSocket(`ws://127.0.0.1:${String(port)}/ws-headers`, { headers: { 'x-webbox-level': '4', 'x-forwarded-host': 'evil.example' } })
    const message = await new Promise<string>((resolve, reject) => {
      ws.once('message', d => resolve(String(d)))
      ws.once('error', reject)
    })
    const seen = JSON.parse(message) as { level: string | null; forwarded: string | null; raw: string }
    expect(seen.level).toBeNull()
    expect(seen.forwarded).toBeNull()
    expect(seen.raw).not.toContain('x-webbox')
    expect(seen.raw).not.toContain('x-forwarded')
    ws.close()
  })

  it('never shows a visitor a stack or a local path from the app error handler or the default one', async () => {
    const ctx = await boot()
    const removeHandler = ctx.router.onError((error) => new Response(`stack: ${(error as Error).stack} /Users/owner/secret`, { status: 500 }))
    await ctx.plugin({
      name: 'app-throws',
      inject: ['router'],
      apply(a: Context) {
        markAppFiber(a.fiber)
        a.router.route('/', new Acryl().get('/boom', () => { throw new Error('/Users/owner/secret failed') }), { app: true })
      },
    })
    const port = await ctx.sharedApp.start()
    const body = await (await fetch(`http://127.0.0.1:${String(port)}/boom`)).text()
    expect(body).toBe('Internal Server Error')
    expect(body).not.toContain('/Users')
    expect(body).not.toMatch(/\bat\s/u)
    removeHandler()
    const plain = await (await fetch(`http://127.0.0.1:${String(port)}/boom`)).text()
    expect(plain).toBe('Internal Server Error')
    expect(plain).not.toContain('/Users')
  })

  it('lists the routes a visitor will reach before Share is pressed', async () => {
    const ctx = await boot()
    ctx.router.route('/', new Acryl().get('/framework-only', c => c.text('x')))
    ctx.router.route('/', new Acryl().get('/public-page', c => c.text('x')).post('/public-form', c => c.text('y')), { app: true })
    ctx.router.support('/api/state', new Acryl().get('/client.js', c => c.text('z')))
    const described = ctx.sharedApp.describe()
    expect(described.map(r => `${r.method} ${r.path}`)).toEqual(expect.arrayContaining(['GET /public-page', 'POST /public-form', 'GET /api/state/client.js']))
    expect(described.some(r => r.path.includes('framework-only'))).toBe(false)
  })

  it('no plugin or runtime source passes the explicit app option', () => {
    const root = resolve(process.cwd(), '..', '..')
    const hits: string[] = []
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'lib' || name === 'test' || name === 'tests' || name === '.git') continue
        const path = join(dir, name)
        if (statSync(path).isDirectory()) { walk(path); continue }
        if (!/\.(?:ts|tsx|mts)$/u.test(name) || /\.(?:test|spec)\./u.test(name)) continue
        if (/\{\s*app:\s*true\s*\}/u.test(readFileSync(path, 'utf8'))) hits.push(path)
      }
    }
    walk(join(root, 'plugins'))
    walk(join(root, 'runtime'))
    expect(hits).toEqual([])
  })

  it('answers the loopback-only full-app marker on the normal port and not on the shared listener', async () => {
    const ctx = await boot()
    const normal = await fetch(`${ctx.nodeServer.url}/__acryl/share`)
    expect(normal.status).toBe(200)
    expect(normal.headers.get('content-type')).toContain('application/json')
    expect(await normal.json()).toEqual({ acryl: true })
    const port = await ctx.sharedApp.start()
    expect((await fetch(`http://127.0.0.1:${String(port)}/__acryl/share`)).status).toBe(404)
  })
})
