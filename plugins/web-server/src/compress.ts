/**
 * Brotli/gzip compression for the raw node handlers DSH rows register through `webServer`.
 * A handler that writes one complete body (`writeHead` + `end`, or `setHeader` + `end`) is compressed when the
 * client accepts it. A JSON response written in chunks (`write` calls before `end`, as DSH's `/api` bridge does) is
 * buffered and compressed once it is over the threshold; event streams, SSE, WebSocket upgrades, `flushHeaders`
 * streams and responses already carrying a Content-Encoding pass through untouched. Compressed immutable responses
 * are kept in a bounded in-memory cache by URL and encoding, so the 8 MB plugin bundle is compressed once per
 * process, not once per page load. Immutable `/plugins` Fetch resource responses are buffered and sent as one complete
 * body so they take this same path and cache.
 */
import type { IncomingMessage, OutgoingHttpHeaders, OutgoingHttpHeader, ServerResponse } from 'node:http'
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib'
import { currentPerson, filterWatcherPayload, SECRET_REFUSAL, WATCH_LEVEL, watcherNeedsJsonResponse } from '@acryldev/node-server/person'

export type RawHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

type HeaderValue = string | number | string[]
type Encoding = 'br' | 'gzip'

interface CapturedHead {
  statusCode: number
  statusMessage: string | undefined
  headers: OutgoingHttpHeaders | OutgoingHttpHeader[] | undefined
}

const MIN_COMPRESS_BYTES = 1024
/** Bound on a JSON body held for compression; a larger stream is sent raw once it crosses this. */
const MAX_BUFFERED_JSON_BYTES = 16 * 1024 * 1024
const DEFAULT_CACHE_BYTES = 32 * 1024 * 1024
const BROTLI_QUALITY = 4
const GZIP_LEVEL = 6

/** Bounded LRU of compressed bodies, keyed by request URL and encoding. */
export class CompressedCache {
  private readonly entries = new Map<string, Buffer>()
  private readonly limit: number
  private bytes = 0

  constructor(limit: number = DEFAULT_CACHE_BYTES) {
    this.limit = limit
  }

  get(key: string): Buffer | undefined {
    const found = this.entries.get(key)
    if (found === undefined) return undefined
    this.entries.delete(key)
    this.entries.set(key, found)
    return found
  }

  set(key: string, body: Buffer): void {
    if (body.length > this.limit) return
    const previous = this.entries.get(key)
    if (previous !== undefined) {
      this.bytes -= previous.length
      this.entries.delete(key)
    }
    this.entries.set(key, body)
    this.bytes += body.length
    for (const [oldKey, old] of this.entries) {
      if (this.bytes <= this.limit) break
      this.entries.delete(oldKey)
      this.bytes -= old.length
    }
  }
}

/** The response encoding to use for an `Accept-Encoding` request header, preferring brotli when both are equally accepted. */
export function preferredEncoding(header: string | undefined): Encoding | undefined {
  if (header === undefined || header.trim() === '') return undefined
  const qualities = new Map<string, number>()
  for (const part of header.split(',')) {
    const [rawName, ...params] = part.split(';')
    const name = rawName?.trim().toLowerCase() ?? ''
    if (name === '') continue
    let quality = 1
    for (const param of params) {
      const [rawKey, rawValue] = param.split('=')
      if (rawKey?.trim().toLowerCase() !== 'q') continue
      const parsed = Number(rawValue?.trim())
      if (!Number.isNaN(parsed)) quality = parsed
    }
    qualities.set(name, Math.min(1, Math.max(0, quality)))
  }
  const wildcard = qualities.get('*')
  const br = qualities.has('br') ? qualities.get('br') ?? 0 : wildcard ?? 0
  const gzipQuality = Math.max(
    qualities.has('gzip') ? qualities.get('gzip') ?? 0 : wildcard ?? 0,
    qualities.has('x-gzip') ? qualities.get('x-gzip') ?? 0 : wildcard ?? 0,
  )
  if (br > 0 && br >= gzipQuality) return 'br'
  if (gzipQuality > 0) return 'gzip'
  if (br > 0) return 'br'
  return undefined
}

function compressible(contentType: string | undefined): boolean {
  if (contentType === undefined) return false
  const type = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (type.startsWith('text/')) return type !== 'text/event-stream'
  return (
    type === 'application/json' ||
    type === 'application/javascript' ||
    type === 'application/manifest+json' ||
    type === 'application/xml' ||
    type === 'image/svg+xml'
  )
}

function isJsonContentType(contentType: string | undefined): boolean {
  if (contentType === undefined) return false
  const type = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  return type === 'application/json' || type.endsWith('+json')
}

function mergedHeaders(target: ServerResponse, captured: CapturedHead | undefined): Record<string, HeaderValue> {
  const merged: Record<string, HeaderValue> = {}
  for (const [name, value] of Object.entries(target.getHeaders())) {
    if (value !== undefined) merged[name.toLowerCase()] = value as HeaderValue
  }
  if (captured?.headers !== undefined && !Array.isArray(captured.headers)) {
    for (const [name, value] of Object.entries(captured.headers)) {
      if (value !== undefined) merged[name.toLowerCase()] = value as HeaderValue
    }
  }
  return merged
}

function headerText(value: HeaderValue | undefined): string | undefined {
  if (value === undefined) return undefined
  return Array.isArray(value) ? value.join(', ') : String(value)
}

function withVary(value: HeaderValue | undefined): string {
  const text = headerText(value) ?? ''
  const listed = text
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part !== '')
  if (listed.includes('accept-encoding')) return text
  return text === '' ? 'Accept-Encoding' : `${text}, Accept-Encoding`
}

function acceptsEncoding(req: IncomingMessage): string | undefined {
  const value = req.headers['accept-encoding']
  return Array.isArray(value) ? value.join(', ') : value
}

/** A compressed representation is not byte-identical to the identity one: a strong ETag becomes weak, as in the router's compress middleware. */
function weakEtag(value: string): string {
  const trimmed = value.trim()
  return trimmed.startsWith('W/') ? trimmed : `W/${trimmed}`
}

/** Weak comparison of an If-None-Match header with an ETag (W/ prefixes ignored, comma lists and * allowed). */
function etagMatches(ifNoneMatch: string | undefined, etag: string): boolean {
  if (ifNoneMatch === undefined) return false
  const opaque = (tag: string): string => tag.trim().replace(/^W\//iu, '')
  const wanted = opaque(etag)
  return ifNoneMatch.split(',').some((part) => {
    const candidate = part.trim()
    return candidate === '*' || opaque(candidate) === wanted
  })
}

function cacheDirectives(value: HeaderValue | undefined): string[] {
  return (headerText(value) ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part !== '')
}

/** Whether an immutable `/plugins` Fetch resource response should be buffered so the complete-response compressor can compress and cache it. */
export function shouldBufferResource(
  req: IncomingMessage,
  pathname: string,
  statusCode: number,
  headers: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  if ((req.method ?? 'GET').toUpperCase() !== 'GET' || statusCode !== 200) return false
  if (pathname !== '/plugins' && !pathname.startsWith('/plugins/')) return false
  const directives = cacheDirectives(headers['cache-control'])
  if (!directives.includes('immutable') || directives.includes('no-transform')) return false
  if (headers['content-encoding'] !== undefined || headers['content-range'] !== undefined) return false
  if (!compressible(headerText(headers['content-type']))) return false
  return preferredEncoding(acceptsEncoding(req)) !== undefined
}

function encode(body: Buffer, encoding: Encoding): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const done = (error: Error | null, result: Buffer): void => {
      if (error !== null) reject(error)
      else resolve(result)
    }
    if (encoding === 'br') brotliCompress(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } }, done)
    else gzip(body, { level: GZIP_LEVEL }, done)
  })
}

function toBuffer(chunk: unknown, encoding: unknown): Buffer | undefined {
  if (typeof chunk === 'string') return Buffer.from(chunk, typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
  if (Buffer.isBuffer(chunk)) return chunk
  if (chunk instanceof Uint8Array) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)
  return undefined
}

function parseEndArgs(args: unknown[]): { chunk: unknown; encoding: unknown; callback: (() => void) | undefined } {
  const first = args[0]
  if (typeof first === 'function') return { chunk: undefined, encoding: undefined, callback: first as () => void }
  if (first === undefined || first === null) return { chunk: undefined, encoding: undefined, callback: typeof args[1] === 'function' ? (args[1] as () => void) : undefined }
  if (typeof args[1] === 'string') return { chunk: first, encoding: args[1], callback: typeof args[2] === 'function' ? (args[2] as () => void) : undefined }
  return { chunk: first, encoding: undefined, callback: typeof args[1] === 'function' ? (args[1] as () => void) : undefined }
}

function readHeadArgs(args: unknown[]): CapturedHead {
  const statusCode = Number(args[0])
  const second = args[1]
  if (typeof second === 'string') {
    return { statusCode, statusMessage: second, headers: args[2] as CapturedHead['headers'] }
  }
  return { statusCode, statusMessage: undefined, headers: second as CapturedHead['headers'] }
}

interface BufferedJson {
  readonly statusCode: number
  readonly statusMessage: string | undefined
  readonly headers: Record<string, HeaderValue>
  readonly encoding: Encoding | undefined
  readonly chunks: Buffer[]
  bytes: number
}

/** Wrap a raw handler so complete compressible responses, and chunked JSON over the threshold, are sent with brotli or gzip. */
export function compressResponses(handler: RawHandler, cache: CompressedCache = new CompressedCache()): RawHandler {
  return (req: IncomingMessage, res: ServerResponse) => {
    const method = (req.method ?? 'GET').toUpperCase()
    const target = res
    const person = currentPerson()
    const watching = person !== undefined && person.level <= WATCH_LEVEL
    const requestTarget = req.url ?? '/'
    const strictWatcherJson = watching && watcherNeedsJsonResponse(requestTarget)
    let head: CapturedHead | undefined
    let streaming = false
    let refused = false
    let bufferedJson: BufferedJson | undefined
    const originalWriteHead = target.writeHead.bind(target)
    const originalWrite = target.write.bind(target)
    const originalEnd = target.end.bind(target)
    const originalFlushHeaders = target.flushHeaders.bind(target)

    const writeCapturedRaw = (): void => {
      const captured = head
      head = undefined
      if (captured === undefined) return
      const { statusCode, statusMessage, headers } = captured
      if (headers === undefined) {
        if (statusMessage !== undefined) originalWriteHead(statusCode, statusMessage)
        else originalWriteHead(statusCode)
      } else if (statusMessage !== undefined) originalWriteHead(statusCode, statusMessage, headers)
      else originalWriteHead(statusCode, headers)
    }

    const send = (statusCode: number, statusMessage: string | undefined, headers: Record<string, HeaderValue>, body: Buffer | undefined, args: unknown[]): void => {
      head = undefined
      for (const name of target.getHeaderNames()) target.removeHeader(name)
      if (statusMessage !== undefined) originalWriteHead(statusCode, statusMessage, headers as OutgoingHttpHeaders)
      else originalWriteHead(statusCode, headers as OutgoingHttpHeaders)
      if (body === undefined) {
        ;(originalEnd as (...values: unknown[]) => unknown)(...args)
        return
      }
      const { callback } = parseEndArgs(args)
      if (callback !== undefined) originalEnd(body, callback)
      else originalEnd(body)
    }

    const sendSecret = (args: unknown[]): void => {
      refused = true
      send(SECRET_REFUSAL.status, undefined, { ...SECRET_REFUSAL.headers }, Buffer.from(SECRET_REFUSAL.body), args)
    }

    const needsWatcherFilter = (merged: Record<string, HeaderValue>): boolean => {
      if (!watching) return false
      const encoding = headerText(merged['content-encoding'])
      return strictWatcherJson
        || isJsonContentType(headerText(merged['content-type']))
        || (encoding !== undefined && encoding.trim() !== '' && encoding.trim().toLowerCase() !== 'identity')
    }

    const sendCompressed = async (captured: CapturedHead | undefined, args: unknown[]): Promise<void> => {
      const parsed = parseEndArgs(args)
      let body = toBuffer(parsed.chunk, parsed.encoding)
      const statusCode = captured?.statusCode ?? target.statusCode
      const merged = mergedHeaders(target, captured)
      let changed = false
      if (body !== undefined && needsWatcherFilter(merged)) {
        const filtered = filterWatcherPayload(requestTarget, body, headerText(merged['content-type']), headerText(merged['content-encoding']))
        if (filtered.kind === 'refuse') {
          sendSecret(args)
          return
        }
        if (filtered.kind === 'replace') {
          body = filtered.body
          changed = true
          delete merged['content-length']
          delete merged['content-encoding']
          delete merged['etag']
          delete merged['content-md5']
        }
      }
      const endRaw = (): void => {
        if (changed && body !== undefined) {
          send(statusCode, captured?.statusMessage, merged, body, args)
          return
        }
        writeCapturedRaw()
        originalEnd(...(args as [Buffer]))
      }
      if (body === undefined || body.length < MIN_COMPRESS_BYTES || method === 'HEAD') {
        endRaw()
        return
      }
      if (captured !== undefined && captured.headers !== undefined && Array.isArray(captured.headers)) {
        endRaw()
        return
      }
      if (statusCode === 204 || statusCode === 304) {
        endRaw()
        return
      }
      const directives = cacheDirectives(merged['cache-control'])
      const transformable =
        merged['content-encoding'] === undefined &&
        merged['content-range'] === undefined &&
        !directives.includes('no-transform') &&
        compressible(headerText(merged['content-type']))
      if (!transformable) {
        endRaw()
        return
      }
      merged.vary = withVary(merged.vary)
      const etag = headerText(merged.etag)
      const weak = etag === undefined ? undefined : weakEtag(etag)
      if (
        weak !== undefined &&
        !directives.includes('no-store') &&
        (method === 'GET' || method === 'HEAD') &&
        etagMatches(headerText(req.headers['if-none-match']), weak)
      ) {
        merged.etag = weak
        delete merged['content-length']
        delete merged['content-encoding']
        send(304, undefined, merged, undefined, [])
        return
      }
      const encoding = preferredEncoding(acceptsEncoding(req))
      if (encoding === undefined) {
        send(statusCode, captured?.statusMessage, merged, body, args)
        return
      }
      if (weak !== undefined) merged.etag = weak
      const immutable = !watching && statusCode === 200 && directives.includes('immutable')
      const cacheKey = `${encoding}\0${req.url ?? ''}\0${String(body.length)}`
      let encoded = immutable ? cache.get(cacheKey) : undefined
      if (encoded === undefined) {
        try {
          encoded = await encode(body, encoding)
        } catch {
          endRaw()
          return
        }
        if (immutable) cache.set(cacheKey, encoded)
      }
      merged['content-encoding'] = encoding
      merged['content-length'] = String(encoded.length)
      send(statusCode, captured?.statusMessage, merged, encoded, args)
    }

    /** A chunked JSON response may be held and compressed; streams, events, upgrades, encoded bodies and flushed headers may not. */
    const bufferableJson = (): Omit<BufferedJson, 'chunks' | 'bytes'> | undefined => {
      if (head?.headers !== undefined && Array.isArray(head.headers)) return undefined
      const statusCode = head?.statusCode ?? target.statusCode
      if (statusCode === 101 || statusCode === 204 || statusCode === 205 || statusCode === 304 || method === 'HEAD') return undefined
      const headers = mergedHeaders(target, head)
      const encodingHeader = headerText(headers['content-encoding'])
      const encoded = encodingHeader !== undefined && encodingHeader.trim() !== '' && encodingHeader.trim().toLowerCase() !== 'identity'
      if ((!watching && encoded) || headers['content-range'] !== undefined || headers.upgrade !== undefined) return undefined
      if (!watching && cacheDirectives(headers['cache-control']).includes('no-transform')) return undefined
      const json = isJsonContentType(headerText(headers['content-type']))
      if (!json && !strictWatcherJson && !(watching && encoded)) return undefined
      const encoding = preferredEncoding(acceptsEncoding(req))
      if (encoding === undefined && !watching) return undefined
      return { statusCode, statusMessage: head?.statusMessage, headers, encoding }
    }

    const flushBufferedRaw = (buffer: BufferedJson): void => {
      bufferedJson = undefined
      streaming = true
      writeCapturedRaw()
      for (const chunk of buffer.chunks) originalWrite(chunk)
    }

    const finishBufferedJson = async (buffer: BufferedJson, args: unknown[]): Promise<void> => {
      const parsed = parseEndArgs(args)
      if (parsed.chunk !== undefined) {
        const last = toBuffer(parsed.chunk, parsed.encoding)
        if (last === undefined) {
          writeCapturedRaw()
          for (const chunk of buffer.chunks) originalWrite(chunk)
          originalEnd(...(args as [Buffer]))
          return
        }
        buffer.chunks.push(last)
        buffer.bytes += last.length
      }
      let body: Buffer = Buffer.concat(buffer.chunks)
      const merged = buffer.headers
      if (needsWatcherFilter(merged)) {
        const filtered = filterWatcherPayload(requestTarget, body, headerText(merged['content-type']), headerText(merged['content-encoding']))
        if (filtered.kind === 'refuse') {
          sendSecret(args)
          return
        }
        if (filtered.kind === 'replace') {
          body = filtered.body
          delete merged['content-length']
          delete merged['content-encoding']
          delete merged['etag']
          delete merged['content-md5']
        }
      }
      if (body.length < MIN_COMPRESS_BYTES || buffer.encoding === undefined) {
        send(buffer.statusCode, buffer.statusMessage, merged, body, args)
        return
      }
      merged.vary = withVary(merged.vary)
      const directives = cacheDirectives(merged['cache-control'])
      const etag = headerText(merged.etag)
      const weak = etag === undefined ? undefined : weakEtag(etag)
      if (
        weak !== undefined &&
        !directives.includes('no-store') &&
        (method === 'GET' || method === 'HEAD') &&
        etagMatches(headerText(req.headers['if-none-match']), weak)
      ) {
        merged.etag = weak
        delete merged['content-length']
        delete merged['content-encoding']
        send(304, undefined, merged, undefined, [])
        return
      }
      if (weak !== undefined) merged.etag = weak
      let encoded: Buffer
      try {
        encoded = await encode(body, buffer.encoding)
      } catch {
        send(buffer.statusCode, buffer.statusMessage, merged, body, args)
        return
      }
      merged['content-encoding'] = buffer.encoding
      merged['content-length'] = String(encoded.length)
      delete merged['transfer-encoding']
      send(buffer.statusCode, buffer.statusMessage, merged, encoded, args)
    }

    const proxy = new Proxy(target, {
      get(object, property) {
        if (property === 'writeHead') {
          return (...args: unknown[]): ServerResponse => {
            if (refused) return proxy as ServerResponse
            if (streaming || head !== undefined || bufferedJson !== undefined) {
              return (originalWriteHead as (...values: unknown[]) => ServerResponse)(...args)
            }
            const captured = readHeadArgs(args)
            head = captured
            target.statusCode = captured.statusCode
            if (captured.statusMessage !== undefined) target.statusMessage = captured.statusMessage
            return proxy as ServerResponse
          }
        }
        if (property === 'write') {
          return (...args: unknown[]): boolean => {
            if (refused) return true
            if (bufferedJson !== undefined) {
              const chunk = toBuffer(args[0], typeof args[1] === 'string' ? args[1] : undefined)
              if (chunk === undefined || bufferedJson.bytes + chunk.length > MAX_BUFFERED_JSON_BYTES) {
                if (watching && needsWatcherFilter(bufferedJson.headers)) {
                  bufferedJson = undefined
                  sendSecret([])
                  return true
                }
                const pending = bufferedJson
                flushBufferedRaw(pending)
                return (originalWrite as (...values: unknown[]) => boolean)(...args)
              }
              bufferedJson.chunks.push(chunk)
              bufferedJson.bytes += chunk.length
              return true
            }
            if (!streaming) {
              const candidate = bufferableJson()
              if (candidate !== undefined) {
                const chunk = toBuffer(args[0], typeof args[1] === 'string' ? args[1] : undefined)
                if (chunk !== undefined) {
                  bufferedJson = { ...candidate, chunks: [chunk], bytes: chunk.length }
                  return true
                }
              }
              streaming = true
              writeCapturedRaw()
            }
            return (originalWrite as (...values: unknown[]) => boolean)(...args)
          }
        }
        if (property === 'flushHeaders') {
          return (): void => {
            if (refused) return
            if (bufferedJson !== undefined) flushBufferedRaw(bufferedJson)
            else if (!streaming) {
              const candidate = watching ? bufferableJson() : undefined
              if (candidate !== undefined) {
                bufferedJson = { ...candidate, chunks: [], bytes: 0 }
                return
              }
              streaming = true
              writeCapturedRaw()
            }
            originalFlushHeaders()
          }
        }
        if (property === 'end') {
          return (...args: unknown[]): ServerResponse => {
            if (refused) return proxy as ServerResponse
            if (bufferedJson !== undefined) {
              const buffer = bufferedJson
              bufferedJson = undefined
              void finishBufferedJson(buffer, args)
              return proxy as ServerResponse
            }
            if (streaming) {
              ;(originalEnd as (...values: unknown[]) => unknown)(...args)
              return proxy as ServerResponse
            }
            const captured = head
            void sendCompressed(captured, args)
            return proxy as ServerResponse
          }
        }
        const value: unknown = Reflect.get(object, property, object)
        if (typeof value === 'function') return (value as (...args: unknown[]) => unknown).bind(object)
        return value
      },
      set(object, property, value) {
        return Reflect.set(object, property, value)
      },
    })

    return handler(req, proxy as ServerResponse)
  }
}
