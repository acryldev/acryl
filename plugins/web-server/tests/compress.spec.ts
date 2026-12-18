/** Compression of raw webServer responses: complete bodies (brotli/gzip), streaming untouched, cache and negotiation units. */
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { Context } from '@deepseek-ai/cordis'
import { apply as routerApply, name as routerName } from '@acryldev/router'
import { afterEach, describe, expect, it } from 'vitest'
import * as nodeServer from '@acryldev/node-server'
import * as webServer from '../src/index.ts'
import { CompressedCache, preferredEncoding } from '../src/compress.ts'

const contexts: Context[] = []
afterEach(async () => {
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
})

async function boot(): Promise<Context> {
  const ctx = new Context()
  contexts.push(ctx)
  await ctx.plugin({ name: routerName, apply: routerApply })
  await ctx.plugin(nodeServer, { port: 0, scan: 0 })
  await ctx.plugin(webServer)
  return ctx
}

async function owner(ctx: Context, apply: (ctx: Context) => void): Promise<void> {
  await ctx.plugin({ name: 'owner', inject: ['webServer'], apply })
}

interface RawAnswer {
  status: number | undefined
  headers: IncomingHttpHeaders
  body: Buffer
}

function get(url: string, headers: Record<string, string> = {}, method = 'GET'): Promise<RawAnswer> {
  return new Promise((resolve, reject) => {
    const socket = new URL(url)
    const req = httpRequest({ hostname: socket.hostname, port: socket.port, path: socket.pathname + socket.search, method, headers }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => { chunks.push(chunk) })
      res.on('end', () => { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }) })
    })
    req.on('error', reject)
    req.end()
  })
}

function decoded(answer: RawAnswer): Buffer {
  if (answer.headers['content-encoding'] === 'br') return brotliDecompressSync(answer.body)
  if (answer.headers['content-encoding'] === 'gzip') return gunzipSync(answer.body)
  return answer.body
}

const BIG = `export const rows = ${JSON.stringify(Array.from({ length: 4000 }, (_, index) => `row-${String(index)}-abcdefghij`))}\n`

describe('webServer compression', () => {
  it('compresses a complete response with brotli or gzip, and keeps identity when none is accepted', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'exact',
        path: '/big',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable', 'content-length': String(Buffer.byteLength(BIG)) })
          res.end(BIG)
        },
      })
    })
    const url = `${ctx.nodeServer.url}/big`
    const br = await get(url, { 'accept-encoding': 'gzip, deflate, br' })
    expect(br.status).toBe(200)
    expect(br.headers['content-encoding']).toBe('br')
    expect(br.headers.vary).toBe('Accept-Encoding')
    expect(br.headers['cache-control']).toContain('immutable')
    expect(Number(br.headers['content-length'])).toBe(br.body.length)
    expect(br.body.length).toBeLessThan(Buffer.byteLength(BIG))
    expect(decoded(br).toString('utf8')).toBe(BIG)
    // Same URL, same encoding: served from the bounded compressed cache with the same bytes.
    const again = await get(url, { 'accept-encoding': 'br' })
    expect(again.body.equals(br.body)).toBe(true)

    const gz = await get(url, { 'accept-encoding': 'gzip' })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(decoded(gz).toString('utf8')).toBe(BIG)

    const identity = await get(url, { 'accept-encoding': 'identity' })
    expect(identity.headers['content-encoding']).toBeUndefined()
    expect(identity.headers.vary).toBe('Accept-Encoding')
    expect(identity.body.toString('utf8')).toBe(BIG)

    const zero = await get(url, { 'accept-encoding': 'br;q=0' })
    expect(zero.headers['content-encoding']).toBeUndefined()
    expect(zero.body.toString('utf8')).toBe(BIG)
  })

  it('honours quality weights and accepts * as either encoding', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({ kind: 'exact', path: '/big', handler: (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(BIG) } })
    })
    const url = `${ctx.nodeServer.url}/big`
    expect((await get(url, { 'accept-encoding': 'br;q=0, gzip' })).headers['content-encoding']).toBe('gzip')
    expect((await get(url, { 'accept-encoding': 'gzip;q=0.5, br;q=0.9' })).headers['content-encoding']).toBe('br')
    expect((await get(url, { 'accept-encoding': '*' })).headers['content-encoding']).toBe('br')
  })

  it('keeps a weak ETag when compressing and answers If-None-Match with 304', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'exact',
        path: '/cached',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache', etag: '"abc"' })
          res.end(BIG)
        },
      })
      inner.webServer.register({
        kind: 'exact',
        path: '/weak',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache', etag: 'W/"xyz"' })
          res.end(BIG)
        },
      })
      inner.webServer.register({
        kind: 'exact',
        path: '/frozen',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-transform', etag: '"stay"' })
          res.end(BIG)
        },
      })
    })
    const base = ctx.nodeServer.url
    const compressed = await get(`${base}/cached`, { 'accept-encoding': 'br' })
    expect(compressed.status).toBe(200)
    expect(compressed.headers['content-encoding']).toBe('br')
    expect(compressed.headers.etag).toBe('W/"abc"')
    expect(decoded(compressed).toString('utf8')).toBe(BIG)

    const revalidated = await get(`${base}/cached`, { 'accept-encoding': 'br', 'if-none-match': 'W/"abc"' })
    expect(revalidated.status).toBe(304)
    expect(revalidated.body.length).toBe(0)
    expect(revalidated.headers.etag).toBe('W/"abc"')
    expect(revalidated.headers['cache-control']).toBe('no-cache')
    expect(revalidated.headers.vary).toBe('Accept-Encoding')
    expect(revalidated.headers['content-length']).toBeUndefined()

    const strongMatch = await get(`${base}/cached`, { 'accept-encoding': 'identity', 'if-none-match': '"abc"' })
    expect(strongMatch.status).toBe(304)
    expect(strongMatch.body.length).toBe(0)
    const listMatch = await get(`${base}/cached`, { 'accept-encoding': 'gzip', 'if-none-match': '"other", W/"abc"' })
    expect(listMatch.status).toBe(304)
    const miss = await get(`${base}/cached`, { 'accept-encoding': 'br', 'if-none-match': 'W/"other"' })
    expect(miss.status).toBe(200)
    expect(miss.headers['content-encoding']).toBe('br')

    const weak = await get(`${base}/weak`, { 'accept-encoding': 'br' })
    expect(weak.headers.etag).toBe('W/"xyz"')
    expect(weak.headers['content-encoding']).toBe('br')

    const frozen = await get(`${base}/frozen`, { 'accept-encoding': 'br' })
    expect(frozen.headers['content-encoding']).toBeUndefined()
    expect(frozen.headers.etag).toBe('"stay"')
    expect(frozen.body.toString('utf8')).toBe(BIG)
  })

  it('compresses headers set before end without writeHead', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({ kind: 'exact', path: '/headers', handler: (_req, res) => { res.setHeader('content-type', 'text/plain; charset=utf-8'); res.end(BIG) } })
    })
    const answer = await get(`${ctx.nodeServer.url}/headers`, { 'accept-encoding': 'br' })
    expect(answer.headers['content-encoding']).toBe('br')
    expect(decoded(answer).toString('utf8')).toBe(BIG)
  })

  it('passes streaming responses, small bodies and non-text types through untouched', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'exact',
        path: '/stream',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.write('{"a":')
          res.end('1}')
        },
      })
      inner.webServer.register({ kind: 'exact', path: '/events', handler: (_req, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: one\n\n'); res.end() } })
      inner.webServer.register({ kind: 'exact', path: '/small', handler: (_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('small') } })
      inner.webServer.register({ kind: 'exact', path: '/octet', handler: (_req, res) => { res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(BIG) } })
    })
    const base = ctx.nodeServer.url
    const stream = await get(`${base}/stream`, { 'accept-encoding': 'br, gzip' })
    expect(stream.headers['content-encoding']).toBeUndefined()
    expect(stream.body.toString('utf8')).toBe('{"a":1}')
    const events = await get(`${base}/events`, { 'accept-encoding': 'br, gzip' })
    expect(events.headers['content-encoding']).toBeUndefined()
    expect(events.body.toString('utf8')).toBe('data: one\n\n')
    const small = await get(`${base}/small`, { 'accept-encoding': 'br, gzip' })
    expect(small.headers['content-encoding']).toBeUndefined()
    expect(small.body.toString('utf8')).toBe('small')
    const octet = await get(`${base}/octet`, { 'accept-encoding': 'br, gzip' })
    expect(octet.headers['content-encoding']).toBeUndefined()
    expect(octet.body.toString('utf8')).toBe(BIG)
  })
})

describe('compression helpers', () => {
  it('negotiates brotli, gzip and identity from Accept-Encoding', () => {
    expect(preferredEncoding(undefined)).toBeUndefined()
    expect(preferredEncoding('')).toBeUndefined()
    expect(preferredEncoding('identity')).toBeUndefined()
    expect(preferredEncoding('gzip, deflate, br')).toBe('br')
    expect(preferredEncoding('gzip')).toBe('gzip')
    expect(preferredEncoding('br;q=0, gzip')).toBe('gzip')
    expect(preferredEncoding('gzip;q=0.5, br;q=0.9')).toBe('br')
    expect(preferredEncoding('*')).toBe('br')
    expect(preferredEncoding('*;q=0')).toBeUndefined()
  })

  it('evicts the least recently used entry when the cache is over its byte limit', () => {
    const cache = new CompressedCache(10)
    cache.set('a', Buffer.alloc(4))
    cache.set('b', Buffer.alloc(4))
    expect(cache.get('a')?.length).toBe(4)
    cache.set('c', Buffer.alloc(4))
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')?.length).toBe(4)
    expect(cache.get('c')?.length).toBe(4)
    cache.set('big', Buffer.alloc(11))
    expect(cache.get('big')).toBeUndefined()
  })
})
