/**
 * The ACRYL screen's Host plugin activated as the app activates it: real Cordis, the real `router` and `routerHttp` over a `webServer` that
 * listens on loopback, and an `acrylWeb` that records any exact route registered on it. Covers what the route tests cannot: one prefix
 * mount and no exact routes, PENDING until the router and the harness services are there, the mount leaving with the plugin, and
 * reloads without duplicates.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { Context, type FiberState } from '@deepseek-ai/cordis'
import { apply as applyRouter, name as routerName } from '@acryldev/blends/cordis/router'
import * as routerHttpPlugin from '@acryldev/blends/cordis/router-http'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import * as launcher from '../src/index.ts'
import { LAUNCHER_API_PREFIX, LAUNCHER_LINK_ACK_PATH, LAUNCHER_LINK_PATH, LAUNCHER_NEW_PATH, LAUNCHER_STATE_PATH } from '../src/contract.ts'

const PENDING = 0 as FiberState.PENDING
const ACTIVE = 2 as FiberState.ACTIVE

type Handler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

const cleanups: Array<() => Promise<void> | void> = []
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.()
})

/** A `webServer` on a real loopback socket with the Host's prefix rule, and an `acrylWeb` that records exact routes. */
async function host() {
  const prefixes = new Map<string, Handler>()
  const exact: string[] = []
  let mounts = 0
  const server: Server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname
    const match = [...prefixes.keys()].filter(prefix => path === prefix || path.startsWith(`${prefix}/`)).sort((a, b) => b.length - a.length)[0]
    if (match === undefined) { res.statusCode = 404; res.end(); return }
    void prefixes.get(match)?.(req, res)
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as { port: number }).port
  cleanups.push(() => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => { resolve() }) }))
  const webServer = {
    register: (route: { kind: 'prefix', path: string, handler: Handler }) => {
      if (prefixes.has(route.path)) throw new Error(`duplicate prefix ${route.path}`)
      prefixes.set(route.path, route.handler)
      mounts += 1
      return () => { prefixes.delete(route.path) }
    },
  }
  const acrylWeb = {
    host: '127.0.0.1',
    port,
    register: (route: { path: string }) => { exact.push(route.path); return () => { exact.splice(exact.indexOf(route.path), 1) } },
  }
  return { port, origin: `http://127.0.0.1:${String(port)}`, prefixes, exact, mounts: () => mounts, webServer, acrylWeb }
}

// The plugin fetches a missing `gh` when it starts (prepareTools). On a computer without one the tests would download it from github.com and, until it arrived,
// the launcher would refuse every route with "getting Node.js and GitHub's tool ready" (the Linux gate machine has no gh). A stand-in first on PATH keeps them offline.
const standIn = mkdtempSync(join(tmpdir(), 'acryl-launcher-desktop-gh-'))
writeFileSync(join(standIn, 'gh'), '#!/bin/sh\necho "gh version 2.0.0"\n', { mode: 0o755 })
writeFileSync(join(standIn, 'gh.cmd'), '@echo gh version 2.0.0\r\n')
const pathBefore = process.env.PATH
process.env.PATH = `${standIn}${delimiter}${pathBefore ?? ''}`
afterAll(() => {
  if (pathBefore === undefined) delete process.env.PATH
  else process.env.PATH = pathBefore
  rmSync(standIn, { recursive: true, force: true })
})

const home = mkdtempSync(join(tmpdir(), 'acryl-launcher-desktop-home-'))
cleanups.push(() => { rmSync(home, { recursive: true, force: true }) })
const appInstance = { home, dshHome: join(home, '.dsh') }

async function boot(options: { router?: boolean, routerHttp?: boolean, instance?: boolean, root?: string } = {}) {
  const served = await host()
  const ctx = new Context()
  cleanups.push(async () => { await ctx.fiber.dispose() })
  ctx.provide('webServer' as never, served.webServer as never)
  ctx.provide('acrylWeb' as never, served.acrylWeb as never)
  if (options.instance !== false) ctx.provide('appInstance' as never, appInstance as never)
  const tick = () => new Promise<void>(resolve => { setTimeout(resolve, 0) })
  let http = options.routerHttp === false ? undefined : ctx.plugin(routerHttpPlugin)
  const startRouterHttp = async (): Promise<void> => {
    http ??= ctx.plugin(routerHttpPlugin)
    await http
    await tick()
  }
  const stopRouterHttp = async (): Promise<void> => {
    await http?.dispose()
    http = undefined
    await tick()
  }
  // Each dependency's fiber, then the consumer's: a PENDING fiber's await returns at once, so a fixed wait would only race the load.
  const router = async (): Promise<void> => {
    await ctx.plugin({ name: routerName, apply: applyRouter })
    if (http !== undefined) await http
    await fiber
  }
  const fiber = ctx.plugin(launcher, options.root === undefined ? undefined : { root: options.root })
  if (options.router !== false) await router()
  const send = (method: string, path: string, headers: Record<string, string>, body?: string) =>
    new Promise<{ status: number, body: string }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: served.port, method, path, headers }, (res) => {
        let text = ''
        res.on('data', (chunk: Buffer) => { text += chunk.toString('utf8') })
        res.on('end', () => { resolve({ status: res.statusCode ?? 0, body: text }) })
      })
      req.on('error', reject)
      req.end(body)
    })
  const page = { origin: served.origin, 'sec-fetch-site': 'same-origin' }
  const get = (path: string, headers: Record<string, string> = page) => send('GET', path, headers)
  const post = (path: string, value: unknown, headers: Record<string, string> = { ...page, 'content-type': 'application/json' }) => send('POST', path, headers, JSON.stringify(value))
  /** The same request straight into the router, with no routerHttp prefix mount in front of it (the standalone node server's path). */
  const routed = (path: string, headers: Record<string, string> = { ...page, host: `127.0.0.1:${String(served.port)}` }) =>
    ctx.router.request(`${served.origin}${path}`, { headers }, { remoteAddress: '127.0.0.1', localPort: served.port })
  return { ...served, ctx, fiber, router, startRouterHttp, stopRouterHttp, get, post, routed }
}

describe('@acryldev/launcher-desktop Host plugin', () => {
  it('serves its routes through one router mount, registers no exact webServer route, and lists the apps of the home it is given', async () => {
    const app = await boot()
    expect(app.fiber.state).toBe(ACTIVE)
    expect([...app.prefixes.keys()]).toEqual([LAUNCHER_API_PREFIX])
    expect(app.exact).toEqual([])
    const state = await app.get(LAUNCHER_STATE_PATH)
    expect(state.status).toBe(200)
    expect(JSON.parse(state.body)).toMatchObject({ apps: [], appsFolder: join(dirname(home), 'ACRYL'), job: null })
    expect((await app.get(LAUNCHER_STATE_PATH, { origin: 'http://evil.test', 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await app.get(LAUNCHER_STATE_PATH, {})).status).toBe(403)
  })

  it('lists the apps of the ACRYL root it is given as an option, not of appInstance.home (a Blends frame\'s home is the app\'s own data folder)', async () => {
    const root = join(mkdtempSync(join(tmpdir(), 'acryl-launcher-desktop-root-')), '.acryl')
    cleanups.push(() => { rmSync(dirname(root), { recursive: true, force: true }) })
    const app = await boot({ root })
    expect(JSON.parse((await app.get(LAUNCHER_STATE_PATH)).body)).toMatchObject({ appsFolder: join(dirname(root), 'ACRYL') })
  })

  it('refuses a change that is not same-origin JSON, and a request body that is not what the route takes', async () => {
    const app = await boot()
    expect((await app.post(LAUNCHER_NEW_PATH, {}, { origin: 'http://evil.test', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' })).status).toBe(403)
    expect((await app.post(LAUNCHER_NEW_PATH, {}, { origin: app.origin, 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' })).status).toBe(415)
    expect((await app.post(LAUNCHER_NEW_PATH, { where: '/x', name: 'shop', starter: 'blank', surface: 'hologram' })).status).toBe(400)
    // A refusal the service explains is 409 with its reason, and nothing was started.
    const refused = await app.post(LAUNCHER_NEW_PATH, { where: '/x', name: 'My App', starter: 'blank', surface: 'web' })
    expect(refused.status).toBe(409)
    expect(JSON.parse(refused.body)).toEqual({ error: 'lower case letters, digits and dashes, starting with a letter' })
    expect((await app.post(LAUNCHER_NEW_PATH, { where: '/x', name: 'shop', starter: 'blank', surface: 'tui' })).status).toBe(409)
  })

  it('stays PENDING without a router and activates when one appears', async () => {
    const app = await boot({ router: false })
    expect(app.fiber.state).toBe(PENDING)
    expect(app.prefixes.size).toBe(0)
    await app.router()
    expect(app.fiber.state).toBe(ACTIVE)
    expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(200)
  })

  it('activates without routerHttp: its routes answer at the root through the router and no prefix is mounted', async () => {
    const app = await boot({ routerHttp: false })
    expect(app.fiber.state).toBe(ACTIVE)
    expect(app.prefixes.size).toBe(0)
    expect(app.exact).toEqual([])
    expect(app.ctx.router.size).toBe(1)
    const state = await app.routed(LAUNCHER_STATE_PATH)
    expect(state.status).toBe(200)
    expect(JSON.parse(await state.text())).toMatchObject({ apps: [] })
  })

  it('mounts its prefix once when routerHttp arrives later, without mounting its routes twice', async () => {
    const app = await boot({ routerHttp: false })
    expect(app.fiber.state).toBe(ACTIVE)
    expect(app.ctx.router.size).toBe(1)
    expect((await app.routed(LAUNCHER_STATE_PATH)).status).toBe(200)
    // routerHttp arrives after the launcher is already active: one prefix mount, and the router keeps its one launch route mount.
    await app.startRouterHttp()
    expect([...app.prefixes.keys()]).toEqual([LAUNCHER_API_PREFIX])
    expect(app.mounts()).toBe(1)
    expect(app.ctx.router.size).toBe(1)
    expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(200)
    // routerHttp goes away: only its prefix mount leaves; the routes still answer through the router. It returns: mounted once more, still one route mount.
    await app.stopRouterHttp()
    expect(app.prefixes.size).toBe(0)
    expect(app.fiber.state).toBe(ACTIVE)
    expect(app.ctx.router.size).toBe(1)
    expect((await app.routed(LAUNCHER_STATE_PATH)).status).toBe(200)
    await app.startRouterHttp()
    expect([...app.prefixes.keys()]).toEqual([LAUNCHER_API_PREFIX])
    expect(app.mounts()).toBe(2)
    expect(app.ctx.router.size).toBe(1)
    expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(200)
  })

  it('waits for the appInstance service, and takes its mount down while it is gone', async () => {
    const app = await boot({ instance: false })
    expect(app.fiber.state).toBe(PENDING)
    const withdraw = app.ctx.provide('appInstance' as never, appInstance as never) as unknown as () => void
    await app.fiber
    expect(app.fiber.state).toBe(ACTIVE)
    expect([...app.prefixes.keys()]).toEqual([LAUNCHER_API_PREFIX])
    withdraw()
    await new Promise<void>(resolve => { setTimeout(resolve, 0) })
    expect(app.fiber.state).toBe(PENDING)
    expect(app.prefixes.size).toBe(0)
    expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(404)
  })

  it('takes its mount with it when it unloads, and three reloads mount it once each', async () => {
    const app = await boot()
    await app.fiber.dispose()
    expect(app.prefixes.size).toBe(0)
    expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(404)
    for (let i = 0; i < 3; i += 1) {
      const again = app.ctx.plugin(launcher)
      await again
      expect(again.state).toBe(ACTIVE)
      expect([...app.prefixes.keys()]).toEqual([LAUNCHER_API_PREFIX])
      expect((await app.get(LAUNCHER_STATE_PATH)).status).toBe(200)
      await again.dispose()
    }
    expect(app.prefixes.size).toBe(0)
    expect(app.mounts()).toBe(4)
  })
})

describe('the link route (T111)', () => {
  it('needs the app\'s own page and a well-formed body, and stores a malformed link as a refusal the screen acknowledges', async () => {
    const app = await boot()
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 'acryl://blend/acrylblends.notes' }, { origin: 'http://evil.test', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' })).status).toBe(403)
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 'acryl://blend/acrylblends.notes' }, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 7 })).status).toBe(400)
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 'acryl://blend/acrylblends.notes', extra: 1 })).status).toBe(400)
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 'x'.repeat(2000) })).status).toBe(400)
    const refused = await app.post(LAUNCHER_LINK_PATH, { url: 'acryl://new?blend=acrylblends.notes' })
    expect(refused.status).toBe(200)
    const incoming = (JSON.parse(refused.body) as { incoming: { nonce: string; problem?: string; blend?: unknown } }).incoming
    expect(incoming.nonce).toMatch(/^[0-9a-f-]{36}$/u)
    expect(incoming.blend).toBeUndefined()
    expect(incoming.problem).toMatch(/^That link is not an acryl:\/\/blend\/<registry id> link/u)
    const state = JSON.parse((await app.get(LAUNCHER_STATE_PATH)).body) as { incoming?: { nonce: string } }
    expect(state.incoming?.nonce).toBe(incoming.nonce)
    const ack = await app.post(LAUNCHER_LINK_ACK_PATH, { nonce: incoming.nonce })
    expect(ack.status).toBe(200)
    expect(JSON.parse(ack.body)).toEqual({ ok: true })
    expect((JSON.parse((await app.get(LAUNCHER_STATE_PATH)).body) as { incoming?: unknown }).incoming).toBeUndefined()
    expect((await app.post(LAUNCHER_LINK_ACK_PATH, {})).status).toBe(400)
  })

  it('answers 429 after 5 links in 10 s', async () => {
    const app = await boot()
    for (let i = 0; i < 5; i += 1) expect((await app.post(LAUNCHER_LINK_PATH, { url: 'not a link' })).status).toBe(200)
    expect((await app.post(LAUNCHER_LINK_PATH, { url: 'not a link' })).status).toBe(429)
  })
})
