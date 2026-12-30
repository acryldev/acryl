/** The request policy on the Web adapter: a real webServer in front of a mounted prefix. */
import { connect } from 'node:net'
import { Context } from '@deepseek-ai/cordis'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import { Acryl, apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import { apply, inject, name } from '../src/index.ts'

const contexts: Context[] = []
const settle = (ms = 0): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function until(check: () => boolean, label: string): Promise<void> {
  for (let i = 0; i < 300; i += 1) { if (check()) return; await settle(10) }
  throw new Error(`timed out waiting for: ${label}`)
}

async function stack(): Promise<{ ctx: Context, base: string }> {
  const ctx = new Context()
  contexts.push(ctx)
  ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 } as never)
  ctx.plugin({ name: routerName, apply: routerApply }, { trailingSlash: 'strict' })
  ctx.plugin({ name, inject, apply })
  await until(() => (ctx as unknown as { webServer?: { port: number } }).webServer?.port !== undefined && ctx.routerHttp !== undefined, 'the stack')
  return { ctx, base: `http://127.0.0.1:${String((ctx as unknown as { webServer: { port: number } }).webServer.port)}` }
}

function rawGet(base: string, path: string, headers: Record<string, string>): Promise<{ status: number, headers: string, body: string }> {
  const url = new URL(base)
  return new Promise((resolve, reject) => {
    const socket = connect(Number(url.port), '127.0.0.1', () => {
      socket.write(`GET ${path} HTTP/1.1\r\nHost: ${url.host}\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\nConnection: close\r\n\r\n`)
    })
    let data = ''
    socket.setEncoding('utf8')
    socket.on('data', chunk => { data += chunk })
    socket.on('end', () => {
      const split = data.indexOf('\r\n\r\n')
      const head = split === -1 ? data : data.slice(0, split)
      resolve({ status: Number(/^HTTP\/1\.[01] (\d{3})/u.exec(head)?.[1]), headers: head, body: split === -1 ? '' : data.slice(split + 4) })
    })
    socket.on('error', reject)
  })
}

describe('safe by default on @acryldev/router-http', () => {
  it('refuses a foreign origin change and Origin null, refuses a cross-site frame and image, lets a top-level GET navigation and the own page through', async () => {
    const { ctx, base } = await stack()
    ctx.plugin({
      name: 'demo-policy',
      inject: ['router', 'routerHttp'],
      apply(inner: Context) {
        inner.routerHttp.mount('/api/demo')
        inner.router.route('/api/demo', new Acryl().get('/page', c => c.text('page')).post('/change', c => c.text('changed')))
      },
    })
    await settle(30)
    expect(await (await fetch(`${base}/api/demo/page`)).text()).toBe('page')
    expect(await (await fetch(`${base}/api/demo/change`, { method: 'POST', headers: { origin: base } })).text()).toBe('changed')
    const foreign = await fetch(`${base}/api/demo/change`, { method: 'POST', headers: { origin: 'http://evil.example' } })
    expect(foreign.status).toBe(403)
    expect(await foreign.text()).toContain('another website')
    const nulled = await fetch(`${base}/api/demo/change`, { method: 'POST', headers: { origin: 'null' } })
    expect(nulled.status).toBe(403)
    expect(await nulled.text()).toContain('Origin: null')
    // A clicked link or OAuth return: top-level GET navigation from another site.
    const nav = await rawGet(base, '/api/demo/page', { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' })
    expect(nav.status).toBe(200)
    expect(nav.body).toContain('page')
    const frame = await rawGet(base, '/api/demo/page', { Accept: 'text/html', 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' })
    expect(frame.status).toBe(403)
    expect(frame.headers).toMatch(/content-type: text\/html/iu)
    expect(frame.body).toContain('Request refused')
    const image = await rawGet(base, '/api/demo/page', { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image' })
    expect(image.status).toBe(403)
  })

  it('lets a route that opted out with a reason through the adapter', async () => {
    const { ctx, base } = await stack()
    ctx.plugin({
      name: 'demo-open',
      inject: ['router', 'routerHttp'],
      apply(inner: Context) {
        inner.routerHttp.mount('/api/hook')
        inner.router.route('/api/hook', new Acryl().post('/in', c => c.text('in')), {
          open: [{ method: 'POST', path: '/in', reason: 'a partner posts here' }],
        })
      },
    })
    await settle(30)
    const answer = await fetch(`${base}/api/hook/in`, { method: 'POST', headers: { origin: 'https://partner.example', 'sec-fetch-site': 'cross-site' } })
    expect(answer.status).toBe(200)
    expect(await answer.text()).toBe('in')
  })
})
