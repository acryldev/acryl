/**
 * The `webServer` port for a framework-hosted app. DSH's driver rows (the chat's connection and its remote gateway) register node handlers with
 * `webServer.register` and `webServer.registerUpgrade`; this plugin serves them on the framework's own node server, so those rows run unchanged
 * while the HTTP host, the page and the client-module serving stay ours.
 *
 * It is the inverse of `@acryldev/router-http`: there the Host's web server serves a router prefix; here our node server presents the web-server
 * interface a DSH row expects. The surface is deliberately small: `host` and `port` (what `acryl-web` reads), `register` (exact or prefix),
 * `registerUpgrade` (one exact path), and the index taps the page serving applies. A row that needs more of DSH's interface gets the extra
 * method here, named with the row that needs it - so this seam can shrink when a row goes away.
 */
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Context, Service } from '@deepseek-ai/cordis'
import type { NodeServer, RawRoute, RawUpgradeRoute } from '@acryldev/node-server'
import { CompressedCache, compressResponses, shouldBufferResource } from './compress.ts'

/** Stable Cordis plugin name, equal to the package name and the Loader row id. */
export const name = 'acryl-web-server'

/** Hard requirement: the node server whose raw routes carry these handlers. */
export const inject = ['nodeServer']

/** The identity a page or API route speaks for; DSH's Connection creates it (the frame's token auth uses one owner Peer). */
export interface WebPeer {
  readonly principal: { readonly kind: 'owner' | 'guest'; readonly [key: string]: unknown }
  readonly signal: AbortSignal
}

/** A route permits anonymous access, requires a live Peer, or refuses all access (DSH 0.3's policy vocabulary). */
export type WebAuthPolicy = 'anonymous' | 'required' | 'deny'

/** Authentication inputs shared by socket-backed and synthetic requests. */
export interface WebAuthRequest {
  readonly headers: IncomingHttpHeaders
  readonly method: string
  readonly url: URL
  readonly transport: 'http' | 'upgrade'
  readonly signal?: AbortSignal
  readonly socket?: { readonly destroyed: boolean }
}

/** Fixed route policy, or a synchronous policy selector over the request. */
export type WebAuthenticationRule = WebAuthPolicy | ((request: WebAuthRequest) => WebAuthPolicy)

/** First authorization decision; authenticated access requires a live Peer. */
export type WebAdmission = { kind: 'allow'; peer?: WebPeer } | { kind: 'deny'; status: 401 | 403 | 503 }

/** A Fetch-shaped route resource (DSH 0.3's `WebResource` contract: `GET`/`HEAD` answered by a Response). */
export type WebResource = (request: Request, peer?: WebPeer) => Response | Promise<Response>

/** A node handler at a path `exact` (the pathname itself) or a `prefix` (the path and everything below it). */
export interface WebServerRoute {
  readonly kind: 'prefix' | 'exact'
  readonly path: string
  readonly handler?: (req: IncomingMessage, res: ServerResponse, peer?: WebPeer) => void | Promise<void>
  /** A Fetch resource route (e.g. DSH client-modules' `/plugins` bundle route); mutually exclusive with `handler`. */
  readonly resource?: WebResource
  /** Defaults to `required` (DSH's rule); anonymous routes may receive no Peer. A host without a connection allows them for plain framework apps. */
  readonly auth?: WebAuthenticationRule
}

/** One exact-path upgrade handler; the socket belongs to the handler once its path matches. */
export interface WebServerUpgradeRoute {
  readonly path: string
  readonly handler: (req: IncomingMessage, socket: Duplex, head: Buffer, peer?: WebPeer) => void | Promise<void>
  /** Defaults to `required` (DSH's rule). */
  readonly auth?: WebAuthenticationRule
}

/** Transforms the served index document, in registration order. */
export type IndexTap = (html: string) => string

/** What a driver row (or `acryl-web`) reads from `webServer`. */
export interface WebServerService {
  /** The address the node server bound. */
  readonly host: string
  readonly port: number
  /** The listener's scheme (the framework node server is HTTP); DSH's trust fence reads it beside the Host header. */
  readonly protocol: 'http:' | 'https:'
  /** Serve `route` until the returned remover runs or the calling plugin unloads. A path already served throws. */
  register(route: WebServerRoute): () => void
  /** Claim `route.path` for an upgrade until the returned remover runs or the calling plugin unloads. */
  registerUpgrade(route: WebServerUpgradeRoute): () => void
  /** How many admitted upgraded sockets a claimed path currently holds (live page connections on DSH's gateway stream mux). */
  liveUpgrades(path: string): number
  /** Call `listener` when the last upgraded socket on `path` closes; returns its remover. */
  onUpgradesEmpty(path: string, listener: () => void): () => void
  /** Transform the served index document while the caller lives; returns its remover. */
  tapIndex(transform: IndexTap): () => void
  /** The document with the structured injection rows (the client modules' boot wire) for `peer`, then every live tap applied. */
  index(html: string, peer?: WebPeer): string
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    webServer: WebServerService
  }
}

/** One structured index-injection row (DSH's contract): the kinds the client modules and a door script use. */
interface IndexRow {
  readonly kind?: string
  readonly placement?: 'head' | 'body'
  readonly text?: string
  readonly src?: string
  readonly name?: string
  readonly value?: unknown
  readonly html?: string
}

/** The boot-readiness tail the client shell waits for, as DSH renders it. */
const READY_MARKUP = '<script>(globalThis.__DSH_BOOT_READY__ ??= Promise.withResolvers()).resolve()</script>'

/** Escape a row value before placing it in a quoted HTML attribute, as DSH's renderer does. */
const escapeHtmlAttribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/** A JSON literal safe inside a `<script>`: a `<` must not end the script element. */
const scriptJson = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c')

/** Render one row with DSH 0.3's placement rules; an unknown kind is skipped rather than emitted as broken markup. */
function renderRow(row: IndexRow): { placement: 'head' | 'body'; markup: string } {
  if (row.kind === 'script') return { placement: row.placement ?? 'head', markup: `<script>${row.text ?? ''}</script>` }
  if (row.kind === 'script-src') return { placement: row.placement ?? 'head', markup: `<script src="${escapeHtmlAttribute(row.src ?? '')}"></script>` }
  if (row.kind === 'script-preload') return { placement: 'head', markup: `<link rel="preload" as="script" href="${escapeHtmlAttribute(row.src ?? '')}">` }
  if (row.kind === 'global') return { placement: 'head', markup: `<script>globalThis[${scriptJson(row.name ?? '')}] = ${row.value === undefined ? 'undefined' : scriptJson(row.value)}</script>` }
  if (row.kind === 'style') return { placement: 'head', markup: `<style>${row.text ?? ''}</style>` }
  if (row.kind === 'html') return { placement: row.placement ?? 'head', markup: row.html ?? '' }
  return { placement: 'head', markup: '' }
}

/** Insert each group after its opening tag, as DSH's served index does; a document without the tag gets the group first. */
export function renderIndexRows(html: string, rows: readonly IndexRow[]): string {
  let head = ''
  let body = ''
  for (const row of rows) {
    const rendered = renderRow(row)
    if (rendered.markup === '') continue
    if (rendered.placement === 'body') body += rendered.markup
    else head += rendered.markup
  }
  body += READY_MARKUP
  let document = html
  const headOpen = /<head(?:\s[^>]*)?>/iu.exec(document)
  if (head !== '') {
    const at = headOpen === null ? 0 : headOpen.index + headOpen[0].length
    document = `${document.slice(0, at)}${head}${document.slice(at)}`
  }
  const bodyOpen = /<body(?:\s[^>]*)?>/iu.exec(document)
  if (body !== '') {
    const at = bodyOpen === null ? document.length : bodyOpen.index + bodyOpen[0].length
    document = `${document.slice(0, at)}${body}${document.slice(at)}`
  }
  return document
}

/** Bound on a resource body held for compression; a larger immutable stream continues raw after this many bytes. */
const MAX_BUFFERED_RESOURCE_BYTES = 16 * 1024 * 1024

type BufferedResource = { readonly body: Buffer } | { readonly stream: Readable }

/** Hold a resource body up to the limit; past it, replay what was read and stream the rest without losing bytes. */
async function bufferResourceBody(stream: Readable): Promise<BufferedResource> {
  const iterator = stream[Symbol.asyncIterator]() as AsyncIterator<Buffer | Uint8Array | string>
  const chunks: Buffer[] = []
  let bytes = 0
  const toChunk = (value: Buffer | Uint8Array | string): Buffer => Buffer.isBuffer(value) ? value : Buffer.from(value)
  try {
    for (;;) {
      const next = await iterator.next()
      if (next.done === true) return { body: Buffer.concat(chunks, bytes) }
      const chunk = toChunk(next.value)
      if (bytes + chunk.length > MAX_BUFFERED_RESOURCE_BYTES) {
        const pending = [...chunks, chunk]
        const rest = (async function* () {
          try {
            for (const buffered of pending) yield buffered
            for (;;) {
              const more = await iterator.next()
              if (more.done === true) return
              yield toChunk(more.value)
            }
          } finally {
            try {
              await iterator.return?.()
            } catch {}
          }
        })()
        return { stream: Readable.from(rest) }
      }
      chunks.push(chunk)
      bytes += chunk.length
    }
  } catch (error) {
    try {
      await iterator.return?.()
    } catch {}
    throw error
  }
}

/** The port, backed by `nodeServer`'s raw routes; every registration belongs to the plugin that made it. */
export class WebServer extends Service implements WebServerService {
  private readonly taps: IndexTap[] = []
  /** Compressed immutable responses (built assets and plugin bundles) shared by all routes of this host. */
  private readonly compressed = new CompressedCache()
  /** Open upgraded sockets by claimed path, counted for live-connection checks such as lazy client rows. */
  private readonly upgrades = new Map<string, Set<Duplex>>()
  /** Listeners notified when a path's last live upgraded socket closes. */
  private readonly upgradeEmptyListeners = new Map<string, Set<() => void>>()

  constructor(ctx: Context) {
    super(ctx, 'webServer')
  }

  get host(): string {
    return this.ctx.nodeServer.hostname
  }

  get port(): number {
    return this.ctx.nodeServer.port
  }

  get protocol(): 'http:' | 'https:' {
    return 'http:'
  }

  register(route: WebServerRoute): () => void {
    const remove = this.ctx.nodeServer.registerRaw({
      kind: route.kind,
      path: route.path,
      handler: compressResponses((req, res) => this.handleRequest(route, req, res), this.compressed),
    } satisfies RawRoute)
    this.ctx.effect(() => () => { remove() }, `@acryldev/web-server: ${route.kind} ${route.path}`)
    return remove
  }

  registerUpgrade(route: WebServerUpgradeRoute): () => void {
    const remove = this.ctx.nodeServer.registerRawUpgrade({
      path: route.path,
      handler: (req, socket, head) => { void this.handleUpgrade(route, req, socket, head) },
    } satisfies RawUpgradeRoute)
    this.ctx.effect(() => () => { remove() }, `@acryldev/web-server: upgrade ${route.path}`)
    return remove
  }

  liveUpgrades(path: string): number {
    return this.upgrades.get(path)?.size ?? 0
  }

  onUpgradesEmpty(path: string, listener: () => void): () => void {
    const listeners = this.upgradeEmptyListeners.get(path) ?? new Set<() => void>()
    this.upgradeEmptyListeners.set(path, listeners)
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) this.upgradeEmptyListeners.delete(path)
    }
  }

  tapIndex(transform: IndexTap): () => void {
    this.taps.push(transform)
    const remove = (): void => {
      const at = this.taps.indexOf(transform)
      if (at >= 0) this.taps.splice(at, 1)
    }
    this.ctx.effect(() => () => { remove() }, '@acryldev/web-server: index tap')
    return remove
  }

  index(html: string, peer?: WebPeer): string {
    // The rows are DSH's index-injection contract (`webserver/index-inject`): the client-module row pushes its boot wire there. The rows render
    // first, the string taps after, the same order DSH's own web server uses.
    const rows: IndexRow[] = []
    ;(this.ctx as unknown as { emit(...args: unknown[]): void }).emit(this, 'webserver/index-inject', rows, peer)
    let document = renderIndexRows(html, rows)
    for (const tap of [...this.taps]) document = tap(document)
    return document
  }

  /** Evaluate one route's authentication rule through DSH's `webserver/authorize` bail event, as DSH's own WebServer does. */
  private authorize(request: WebAuthRequest, rule: WebAuthenticationRule | undefined): WebAdmission {
    const policy = typeof rule === 'function' ? rule(request) : rule ?? 'required'
    if (policy === 'deny') return { kind: 'deny', status: 403 }
    const decided = (this.ctx as unknown as {
      bail(...args: unknown[]): WebAdmission | undefined
    }).bail(this, 'webserver/authorize', request, policy)
    // Plain framework apps have no connection row: their routes stay as they were before DSH auth existed.
    const admission = decided ?? (policy === 'anonymous' || this.ctx.get('connection') === undefined ? { kind: 'allow' } : { kind: 'deny', status: 503 })
    if (admission.kind === 'allow') {
      // A plain framework app has no connection to admit a Peer; its routes keep working without one.
      if (policy === 'required' && admission.peer === undefined && this.ctx.get('connection') !== undefined) return { kind: 'deny', status: 503 }
      if (admission.peer?.signal.aborted === true) return { kind: 'deny', status: 401 }
    }
    return admission
  }

  private authRequest(req: IncomingMessage, transport: 'http' | 'upgrade', signal?: AbortSignal): WebAuthRequest {
    let url: URL
    try {
      url = new URL(req.url ?? '/', `${this.protocol}//${req.headers.host ?? 'localhost'}`)
    } catch {
      url = new URL(req.url ?? '/', `${this.protocol}//localhost`)
    }
    return {
      headers: req.headers,
      method: req.method ?? 'GET',
      url,
      transport,
      ...signal === undefined ? {} : { signal },
      socket: req.socket,
    }
  }

  private denyResponse(res: ServerResponse, status: 401 | 403 | 503): void {
    const text = status === 401 ? 'authentication required' : status === 403 ? 'forbidden' : 'authentication unavailable'
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    res.end(`${text}\n`)
  }

  /** Answer a Fetch resource route as DSH 0.3's WebServer does: GET/HEAD only, the node socket's facts passed in, the Response streamed back. */
  private async serveResource(req: IncomingMessage, res: ServerResponse, url: URL, resource: WebResource, signal: AbortSignal, peer?: WebPeer): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' })
      res.end()
      return
    }
    const headers = new Headers()
    for (const [name, value] of Object.entries(req.headers)) {
      for (const item of typeof value === 'string' ? [value] : value ?? []) headers.append(name, item)
    }
    const response = await resource(new Request(url, { method, headers, signal }), peer)
    const out: Record<string, string | string[]> = {}
    response.headers.forEach((value, key) => { if (key !== 'set-cookie') out[key] = value })
    const cookies = response.headers.getSetCookie()
    if (cookies.length > 0) out['set-cookie'] = cookies
    if (response.body === null || method === 'HEAD') {
      res.writeHead(response.status, out)
      await response.body?.cancel()
      res.end()
      return
    }
    let readable = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream)
    if (shouldBufferResource(req, url.pathname, response.status, out)) {
      // DSH 0.3's client-modules `/plugins` route returns a Fetch Response stream. Buffer its immutable bodies so they are sent as one complete
      // body through compressResponses' existing complete-response path and compressed cache; streams that are not immutable, already encoded,
      // SSE, `no-transform` or too large keep the streaming path.
      let buffered: BufferedResource
      try {
        buffered = await bufferResourceBody(readable)
      } catch (error) {
        this.ctx.logger.error(`@acryldev/web-server: resource body failed: ${error instanceof Error ? error.message : String(error)}`)
        if (!res.headersSent) {
          res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
          res.end('Internal Server Error')
        } else if (!res.writableEnded) res.destroy()
        return
      }
      if ('body' in buffered) {
        res.writeHead(response.status, out)
        res.end(buffered.body)
        return
      }
      readable = buffered.stream
    }
    res.writeHead(response.status, out)
    try {
      await pipeline(readable, res)
    } catch {
      if (!res.writableEnded) res.destroy()
    }
  }

  private async handleRequest(route: WebServerRoute, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const controller = new AbortController()
    const onClose = (): void => { if (!res.writableFinished) controller.abort() }
    res.once('close', onClose)
    try {
      const target = this.authRequest(req, 'http', controller.signal).url
      // DSH's `webserver/request` waterfall runs before authentication: a token exchange or other request listener answers first.
      await (this.ctx as unknown as {
        waterfall(...args: unknown[]): Promise<void>
      }).waterfall(this, 'webserver/request', req, res, async () => {
        const admission = this.authorize(this.authRequest(req, 'http', controller.signal), route.auth)
        if (admission.kind === 'deny') {
          this.denyResponse(res, admission.status)
          return
        }
        if (route.resource !== undefined) await this.serveResource(req, res, target, route.resource, controller.signal, admission.peer)
        else if (route.handler !== undefined) await route.handler(req, res, admission.peer)
        else { res.writeHead(404); res.end() }
      })
    } catch (error) {
      this.ctx.logger.error(`@acryldev/web-server: request failed: ${error instanceof Error ? error.message : String(error)}`)
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      if (!res.writableEnded) res.end('Internal Server Error')
    } finally {
      res.off('close', onClose)
    }
  }

  private async handleUpgrade(route: WebServerUpgradeRoute, req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    try {
      const admission = this.authorize(this.authRequest(req, 'upgrade'), route.auth)
      if (admission.kind === 'deny') {
        const status = admission.status === 403 ? '403 Forbidden' : admission.status === 401 ? '401 Unauthorized' : '503 Service Unavailable'
        socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
        return
      }
      const live = this.upgrades.get(route.path) ?? new Set<Duplex>()
      this.upgrades.set(route.path, live)
      live.add(socket)
      const release = (): void => {
        if (!live.delete(socket)) return
        if (live.size !== 0) return
        this.upgrades.delete(route.path)
        for (const listener of this.upgradeEmptyListeners.get(route.path) ?? []) {
          try { listener() } catch {}
        }
      }
      socket.once('close', release)
      socket.once('error', release)
      await (this.ctx as unknown as {
        waterfall(...args: unknown[]): Promise<void>
      }).waterfall(this, 'webserver/upgrade', req, socket, head, admission.peer, async () => {
        await route.handler(req, socket, head, admission.peer)
      })
    } catch (error) {
      this.ctx.logger.error(`@acryldev/web-server: upgrade failed: ${error instanceof Error ? error.message : String(error)}`)
      socket.destroy()
    }
  }
}

/** Provide `webServer` on this context; the node server must already be up (the plugin injects it). */
export function apply(ctx: Context): void {
  new WebServer(ctx)
}

/** Re-exported for callers that shape their own routes: the raw types the port is built on. */
export type { NodeServer, RawRoute, RawUpgradeRoute }
