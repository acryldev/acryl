/** The page over a real socket: our document with the taps, the built assets, and no way out of the asset folder. */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { Context } from '@deepseek-ai/cordis'
import { apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import * as nodeServer from '@acryldev/node-server'
import * as webServer from '@acryldev/web-server'
import * as page from '../src/index.ts'

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(config: Partial<page.Config> = {}): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, { port: 0, scan: 0 })
  await ctx.plugin(webServer)
  await ctx.plugin(page, { title: 'Test App', icon: join(tmpdir(), 'no-such-app', 'assets', 'icon.png'), ...config })
  return ctx
}

function rawGet(url: string, headers: Record<string, string> = {}): Promise<{ status: number | undefined; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const socket = new URL(url)
    const req = httpRequest({ hostname: socket.hostname, port: socket.port, path: socket.pathname + socket.search, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => { chunks.push(chunk) })
      res.on('end', () => { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }) })
    })
    req.on('error', reject)
    req.end()
  })
}

describe('@acryldev/page', () => {
  it('serves our own document, not the frontend package index, with the taps applied', async () => {
    const ctx = await boot()
    ctx.webServer.tapIndex(html => html.replace('</head>', '<script>window.__TEST_BOOT__ = 1</script></head>'))
    const response = await fetch(ctx.nodeServer.url)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    const html = await response.text()
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('<title>Test App</title>')
    expect(html).toContain('<meta name="application-name" content="Test App" />')
    expect(html).toContain('<div id="root"></div>')
    expect(html).toContain('window.__TEST_BOOT__ = 1')
    expect(html).toContain('/assets/')
    expect(html).toContain('<link rel="stylesheet"')
    // The entry script is closed: an unclosed copy turns the stylesheet links after it into script text, and the frame falls back to browser defaults
    // for every DSH component (dialogs without a surface or backdrop, flat buttons).
    expect(html).toMatch(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/u)
    expect(html).not.toMatch(/<script\b[^>]*\bsrc="[^"]*"[^>]*>\s*<link/u)
    // The frontend package's own title is not what the page says.
    expect(html).not.toContain('<title>DeepSeek Harness</title>')
  })

  it('answers every icon request with the ACRYL Blends logo, never the frontend package\'s DeepSeek whale', async () => {
    const ctx = await boot()
    const html = await (await fetch(ctx.nodeServer.url)).text()
    expect(html).toContain('<link rel="icon" href="/favicon.svg" />')
    const icons = await Promise.all(['/favicon.ico', '/favicon.svg', '/favicon-dark.svg'].map(async path => fetch(ctx.nodeServer.url + path)))
    for (const icon of icons) {
      expect(icon.status).toBe(200)
      expect(icon.headers.get('content-type')).toBe('image/svg+xml')
      const svg = await icon.text()
      // The ACRYL Blends logo as a PNG inside the SVG, not the DeepSeek whale and not the wordmark.
      expect(svg).toContain('aria-label="ACRYL Blends"')
      expect(svg).toMatch(/xlink:href="data:image\/png;base64,iVBORw0KGgo/u)
    }
    const manifest = await (await fetch(ctx.nodeServer.url + '/manifest.webmanifest')).json() as { name: string }
    expect(manifest.name).toBe('Test App')
  })

  it('answers with the app\'s own icon when it has one, read per request so a new one shows at once', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'page-icon-'))
    try {
      const icon = join(dir, 'icon.png')
      const ctx = await boot({ icon })
      expect((await fetch(ctx.nodeServer.url + '/favicon.ico')).headers.get('content-type')).toBe('image/svg+xml')
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
      writeFileSync(icon, png)
      for (const path of ['/favicon.ico', '/favicon.svg']) {
        const answer = await fetch(ctx.nodeServer.url + path)
        expect(answer.headers.get('content-type')).toBe('image/png')
        expect(Buffer.from(await answer.arrayBuffer())).toEqual(png)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('writes an app name as text, never as markup', () => {
    const html = page.pageDocument('', '<b onload="x">shop</b>', (document) => document)
    expect(html).not.toContain('<b onload')
    expect(html).toContain('<title>&#60;b onload=&#34;x&#34;&#62;shop&#60;/b&#62;</title>')
  })

  it('closes the entry script it copies, so the tags after it parse', () => {
    const tags = page.clientAssetTags(
      '<title>x</title><script type="module" crossorigin src="./assets/index-abc.js"></script>' +
        '<link rel="modulepreload" crossorigin href="./assets/vendor.js">' +
        '<link rel="stylesheet" crossorigin href="./assets/index.css">',
    )
    expect(tags).toBe(
      '<script type="module" crossorigin src="./assets/index-abc.js"></script>\n' +
        '    <link rel="modulepreload" crossorigin href="./assets/vendor.js">\n' +
        '    <link rel="stylesheet" crossorigin href="./assets/index.css">',
    )
  })

  it('serves the built assets the entry imports', async () => {
    const ctx = await boot()
    const dir = join(page.frontendDist(), 'assets')
    const asset = readdirSync(dir).find((name) => name.endsWith('.js'))
    expect(asset).toBeDefined()
    const response = await fetch(`${ctx.nodeServer.url}/assets/${asset ?? ''}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('javascript')
    expect((await response.text()).length).toBeGreaterThan(0)
  })

  it('caches hashed built assets for good, keeps the document no-store, and serves both compressed', async () => {
    const ctx = await boot()
    const dir = join(page.frontendDist(), 'assets')
    const asset = readdirSync(dir).find((name) => /-[A-Za-z0-9_-]{8,}\.js$/u.test(name))
    expect(asset).toBeDefined()
    const bytes = readFileSync(join(dir, asset ?? ''))
    const url = `${ctx.nodeServer.url}/assets/${asset ?? ''}`

    const br = await rawGet(url, { 'accept-encoding': 'gzip, br' })
    expect(br.status).toBe(200)
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(br.headers.vary).toBe('Accept-Encoding')
    expect(br.body.length).toBeLessThan(bytes.length)
    expect(brotliDecompressSync(br.body).equals(bytes)).toBe(true)

    const gz = await rawGet(url, { 'accept-encoding': 'gzip' })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(gz.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(gunzipSync(gz.body).equals(bytes)).toBe(true)

    const identity = await rawGet(url, { 'accept-encoding': 'identity' })
    expect(identity.headers['content-encoding']).toBeUndefined()
    expect(identity.headers['cache-control']).toBe('public, max-age=31536000, immutable')
    expect(identity.body.equals(bytes)).toBe(true)

    const fonts = join(dir, 'fonts')
    const plain = readdirSync(fonts).find((name) => !/-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/u.test(name))
    expect(plain).toBeDefined()
    const plainAsset = await rawGet(`${ctx.nodeServer.url}/assets/fonts/${plain ?? ''}`)
    expect(plainAsset.status).toBe(200)
    expect(plainAsset.headers['cache-control']).toBe('no-cache')

    ctx.webServer.tapIndex(document => `${document}<!-- ${'the document stays dynamic '.repeat(80)} -->`)
    const html = await rawGet(ctx.nodeServer.url, { 'accept-encoding': 'br' })
    expect(html.status).toBe(200)
    expect(html.headers['cache-control']).toBe('no-store')
    expect(html.headers['content-encoding']).toBe('br')
    expect(brotliDecompressSync(html.body).toString('utf8')).toContain('<div id="root"></div>')
  })

  it('answers 404 for a missing asset and for a path outside the asset folder', async () => {
    const ctx = await boot()
    expect((await fetch(`${ctx.nodeServer.url}/assets/missing.js`)).status).toBe(404)
    expect((await fetch(`${ctx.nodeServer.url}/assets/..%2F..%2Fpackage.json`)).status).toBe(404)
    expect((await fetch(`${ctx.nodeServer.url}/nope`)).status).toBe(404)
  })

  it('does not reflect the request path or query into the document', async () => {
    const ctx = await boot()
    const html = await (await fetch(`${ctx.nodeServer.url}/?probe=REFLECT_MARKER_123`)).text()
    expect(html).not.toContain('REFLECT_MARKER_123')
    expect(html).not.toContain('probe=')
  })

  it('answers HEAD without a body', async () => {
    const ctx = await boot()
    const response = await fetch(ctx.nodeServer.url, { method: 'HEAD' })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('')
  })
})
