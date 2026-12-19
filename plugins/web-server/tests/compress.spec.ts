/** Compression of raw webServer responses: complete bodies (brotli/gzip), streaming untouched, cache and negotiation units. */
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import { brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib'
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

  it('compresses a chunked JSON response over the threshold, and leaves small JSON and non-JSON streams untouched', async () => {
    const json = JSON.stringify({ rows: Array.from({ length: 4000 }, (_, index) => `row-${String(index)}-abcdefghij`) })
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'exact',
        path: '/json',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          res.write(json.slice(0, 1000))
          res.write(json.slice(1000, 5000))
          res.end(json.slice(5000))
        },
      })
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
      inner.webServer.register({ kind: 'exact', path: '/ndjson', handler: (_req, res) => { res.writeHead(200, { 'content-type': 'application/x-ndjson' }); res.write(BIG); res.end() } })
    })
    const base = ctx.nodeServer.url
    const compressed = await get(`${base}/json`, { 'accept-encoding': 'gzip, deflate, br' })
    expect(compressed.status).toBe(200)
    expect(compressed.headers['content-encoding']).toBe('br')
    expect(compressed.headers.vary).toBe('Accept-Encoding')
    expect(compressed.headers['cache-control']).toBe('no-store')
    expect(Number(compressed.headers['content-length'])).toBe(compressed.body.length)
    expect(compressed.body.length).toBeLessThan(Buffer.byteLength(json))
    expect(decoded(compressed).toString('utf8')).toBe(json)
    const gz = await get(`${base}/json`, { 'accept-encoding': 'gzip' })
    expect(gz.headers['content-encoding']).toBe('gzip')
    expect(decoded(gz).toString('utf8')).toBe(json)
    const identity = await get(`${base}/json`, { 'accept-encoding': 'identity' })
    expect(identity.headers['content-encoding']).toBeUndefined()
    expect(identity.body.toString('utf8')).toBe(json)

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
    const ndjson = await get(`${base}/ndjson`, { 'accept-encoding': 'br, gzip' })
    expect(ndjson.headers['content-encoding']).toBeUndefined()
    expect(ndjson.body.toString('utf8')).toBe(BIG)
  })

  it('never compresses SSE, already encoded JSON, flushed streams or no-transform JSON', async () => {
    const json = JSON.stringify({ rows: Array.from({ length: 4000 }, (_, index) => `row-${String(index)}-abcdefghij`) })
    const preencoded = gzipSync(Buffer.from(json))
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'exact',
        path: '/sse',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          res.write(`data: ${'x'.repeat(2000)}\n\n`)
          res.end(`data: ${'y'.repeat(2000)}\n\n`)
        },
      })
      inner.webServer.register({
        kind: 'exact',
        path: '/encoded',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' })
          res.write(preencoded.subarray(0, 100))
          res.end(preencoded.subarray(100))
        },
      })
      inner.webServer.register({
        kind: 'exact',
        path: '/flushed',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json' })
          res.flushHeaders()
          res.write(json)
          res.end()
        },
      })
      inner.webServer.register({
        kind: 'exact',
        path: '/frozen',
        handler: (_req, res) => {
          res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-transform' })
          res.write(json.slice(0, 2000))
          res.end(json.slice(2000))
        },
      })
    })
    const base = ctx.nodeServer.url
    const sse = await get(`${base}/sse`, { 'accept-encoding': 'br, gzip' })
    expect(sse.headers['content-encoding']).toBeUndefined()
    expect(sse.body.toString('utf8')).toBe(`data: ${'x'.repeat(2000)}\n\ndata: ${'y'.repeat(2000)}\n\n`)
    const encoded = await get(`${base}/encoded`, { 'accept-encoding': 'br, gzip' })
    expect(encoded.headers['content-encoding']).toBe('gzip')
    expect(encoded.body.equals(preencoded)).toBe(true)
    expect(decoded(encoded).toString('utf8')).toBe(json)
    const flushed = await get(`${base}/flushed`, { 'accept-encoding': 'br, gzip' })
    expect(flushed.headers['content-encoding']).toBeUndefined()
    expect(flushed.body.toString('utf8')).toBe(json)
    const frozen = await get(`${base}/frozen`, { 'accept-encoding': 'br, gzip' })
    expect(frozen.headers['content-encoding']).toBeUndefined()
    expect(frozen.body.toString('utf8')).toBe(json)
  })

  it('compresses immutable /plugins resource combos and chunks, and leaves already encoded or SSE resources untouched', async () => {
    const combo = `/* combo */\nexport const combo = ${JSON.stringify(Array.from({ length: 4000 }, (_, index) => `module-${String(index)}-abcdefghij`))}\n`
    const chunk = `/* chunk */\nexport const chunk = ${JSON.stringify(Array.from({ length: 2000 }, (_, index) => `chunk-${String(index)}-abcdefghij`))}\n`
    const preencoded = gzipSync(Buffer.from(chunk))
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'prefix',
        path: '/plugins',
        auth: 'anonymous',
        resource: (request) => {
          const pathname = new URL(request.url).pathname
          const headers = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' }
          if (pathname === '/plugins/') return new Response(combo, { status: 200, headers })
          if (pathname === '/plugins/@scope/pkg/client.Encoded.js') return new Response(preencoded, { status: 200, headers: { ...headers, 'content-encoding': 'gzip' } })
          if (pathname === '/plugins/@scope/pkg/client.Events.js') return new Response(new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('data: one\n\n'))
              controller.close()
            },
          }), { status: 200, headers: { ...headers, 'content-type': 'text/event-stream' } })
          return new Response(chunk, { status: 200, headers })
        },
      })
    })
    const base = ctx.nodeServer.url
    const comboAnswer = await get(`${base}/plugins/??@scope/pkg/client.js&rev=x`, { 'accept-encoding': 'br, gzip' })
    expect(comboAnswer.headers['content-encoding']).toBe('br')
    expect(comboAnswer.headers.vary).toBe('Accept-Encoding')
    expect(comboAnswer.headers['cache-control']).toContain('immutable')
    expect(Number(comboAnswer.headers['content-length'])).toBe(comboAnswer.body.length)
    expect(comboAnswer.body.length).toBeLessThan(Buffer.byteLength(combo))
    expect(decoded(comboAnswer).toString('utf8')).toBe(combo)
    const again = await get(`${base}/plugins/??@scope/pkg/client.js&rev=x`, { 'accept-encoding': 'br' })
    expect(again.body.equals(comboAnswer.body)).toBe(true)

    const chunkAnswer = await get(`${base}/plugins/@scope/pkg/client.Editor.js?rev=y`, { 'accept-encoding': 'gzip' })
    expect(chunkAnswer.headers['content-encoding']).toBe('gzip')
    expect(decoded(chunkAnswer).toString('utf8')).toBe(chunk)

    const encoded = await get(`${base}/plugins/@scope/pkg/client.Encoded.js?rev=y`, { 'accept-encoding': 'br, gzip' })
    expect(encoded.headers['content-encoding']).toBe('gzip')
    expect(encoded.body.equals(preencoded)).toBe(true)

    const events = await get(`${base}/plugins/@scope/pkg/client.Events.js?rev=y`, { 'accept-encoding': 'br, gzip' })
    expect(events.headers['content-encoding']).toBeUndefined()
    expect(events.body.toString('utf8')).toBe('data: one\n\n')
  })

  it('answers 500 when an immutable /plugins resource body errors while buffering', async () => {
    const ctx = await boot()
    await owner(ctx, (inner) => {
      inner.webServer.register({
        kind: 'prefix',
        path: '/plugins',
        auth: 'anonymous',
        resource: () => new Response(new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('/* partial */'))
            setTimeout(() => { controller.error(new Error('resource body failed')) }, 10)
          },
        }), {
          status: 200,
          headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' },
        }),
      })
    })
    const answer = await get(`${ctx.nodeServer.url}/plugins/??@scope/pkg/client.js&rev=x`, { 'accept-encoding': 'br, gzip' })
    expect(answer.status).toBe(500)
    expect(answer.body.toString('utf8')).toBe('Internal Server Error')
  }, 10_000)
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
