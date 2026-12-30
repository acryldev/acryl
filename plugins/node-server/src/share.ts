/**
 * The shared visitor listener (WebBoxes spec 042, slice 1): a second 127.0.0.1 HTTP/WebSocket listener that exists only while the owner shares the app.
 * It serves only the app's own router mounts (and explicit app support mounts such as the app's own state keys); framework mounts, raw routes, wrappers
 * and every socket they own do not exist on it: 404 by construction. Requests carry no identity: x-webbox-*, forwarded and similar headers are dropped
 * before the router sees them, and code that asks for the current person sees VISITOR, never an absent person (which would mean local full rights).
 *
 * The service never starts by itself. start() opens the listener and registers its cleanup in one ctx.effect; stop() closes the listener and every
 * open connection, including upgraded WebSockets.
 */
import type { IncomingHttpHeaders, IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import type { AddressInfo } from 'node:net'
import { Context, Service } from '@deepseek-ai/cordis'
import type { ConnectionInfo, Router } from '@acryldev/router'
import { createAdaptorServer } from './adapter/server.ts'
import { UpgradeHub } from './upgrade-hub.ts'
import { runAs, VISITOR } from './person.ts'

export interface SharedAppOptions {
  /** Port to listen on, 127.0.0.1 only; 0 lets the system choose. */
  readonly port?: number
  /** Largest request body accepted, in bytes. A larger one gets a plain 413. */
  readonly maxBodyBytes?: number
  /** Most simultaneous TCP connections; a further connection is closed at once. */
  readonly maxConnections?: number
  /** A connection or request with no activity for this many milliseconds is closed. */
  readonly idleTimeoutMs?: number
}

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024
const DEFAULT_MAX_CONNECTIONS = 64
const DEFAULT_IDLE_TIMEOUT_MS = 60_000

/** Headers from outside that could pretend to be the gate, a proxy or an app identity: never passed on. */
export function isDroppedHeader(name: string): boolean {
  const key = name.toLowerCase()
  return key.startsWith('x-webbox-') || key.startsWith('x-forwarded-') || key.startsWith('x-acryl-') || key.startsWith('x-real-')
    || key === 'forwarded' || key === 'via' || key === 'x-client-ip' || key === 'true-client-ip' || key === 'cf-connecting-ip'
    || key === 'proxy-authorization' || key === 'proxy-connection'
}

function dropHeaders(headers: IncomingHttpHeaders): void {
  for (const key of Object.keys(headers)) if (isDroppedHeader(key)) delete headers[key]
}

function sanitizeHeaders(source: Headers): Headers {
  const headers = new Headers()
  source.forEach((value, key) => { if (!isDroppedHeader(key)) headers.append(key, value) })
  return headers
}

const tooLarge = (): Response => new Response('Request body too large\n', { status: 413, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })

async function limitedBody(request: Request, maxBytes: number): Promise<Uint8Array | Response> {
  const length = request.headers.get('content-length')
  if (length !== null && Number(length) > maxBytes) return tooLarge()
  if (request.body === null) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        return tooLarge()
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const body = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    body.set(chunk, at)
    at += chunk.byteLength
  }
  return body
}

export class SharedAppServer extends Service {
  private server: Server | undefined
  private hub: UpgradeHub | undefined
  private bound = 0
  private readonly sockets = new Set<Duplex>()
  private limits: Required<SharedAppOptions> = {
    port: 0,
    maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
    maxConnections: DEFAULT_MAX_CONNECTIONS,
    idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  }
  private generation = 0
  private stopping: Promise<void> | undefined

  constructor(ctx: Context) {
    super(ctx, 'sharedApp')
  }

  /** The port in use, 0 while stopped. */
  get port(): number {
    return this.bound
  }

  get url(): string | undefined {
    return this.bound === 0 ? undefined : `http://127.0.0.1:${String(this.bound)}`
  }

  /**
   * Map a request path to the app's own mount: a framed app's plugins all register under one prefix (`/app`); its visitors open the app at the
   * root, and links the app writes already under `/app` keep working too. Explicit app support paths (`/api/state`) are left as they are.
   */
  private visitorPath(pathname: string, search: string): string {
    const mounts = this.ctx.router.describe()
    const support = mounts.filter(mount => mount.support).map(mount => mount.path)
    if (support.some(path => pathname === path || pathname.startsWith(`${path}/`))) return pathname + search
    const apps = [...new Set(mounts.filter(mount => mount.appOwned && !mount.support).map(mount => mount.path))]
    if (apps.length === 1) {
      const prefix = apps[0] as string
      if (prefix !== '' && prefix !== '/') {
        const path = pathname === '/' ? prefix : pathname === prefix || pathname.startsWith(`${prefix}/`) ? pathname : `${prefix}${pathname.startsWith('/') ? '' : '/'}${pathname}`
        return path + search
      }
    }
    return pathname + search
  }

  private dropIncoming(headers: IncomingHttpHeaders): void {
    dropHeaders(headers)
  }

  private async handleRequest(request: Request): Promise<Response> {
    const body = request.method === 'GET' || request.method === 'HEAD' ? new Uint8Array() : await limitedBody(request, this.limits.maxBodyBytes)
    if (body instanceof Response) return body
    const headers = sanitizeHeaders(request.headers)
    let url: URL
    try {
      const parsed = new URL(request.url)
      const host = headers.get('host') ?? `127.0.0.1:${String(this.bound)}`
      url = new URL(this.visitorPath(parsed.pathname, parsed.search), `http://${host}`)
    } catch {
      return new Response('Bad Request\n', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } })
    }
    const init: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers,
      signal: request.signal,
      ...(request.method === 'GET' || request.method === 'HEAD' ? {} : { body: body.byteLength === 0 ? undefined : (body as unknown as BodyInit) }),
    }
    const clean = new Request(url, init)
    const connection: ConnectionInfo = { remoteAddress: '127.0.0.1', localPort: this.bound }
    return runAs(VISITOR, () => this.ctx.router.fetchApp(clean, connection))
  }

  private async open(options: SharedAppOptions): Promise<number> {
    const limits: Required<SharedAppOptions> = {
      port: options.port ?? 0,
      maxBodyBytes: options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
      maxConnections: options.maxConnections ?? DEFAULT_MAX_CONNECTIONS,
      idleTimeoutMs: options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
    }
    const generation = ++this.generation
    const router = this.ctx.router
    const restricted: Router = {
      fetch: (request: Request, connection?: ConnectionInfo, bindings?: object) => runAs(VISITOR, () => router.fetchApp(request, connection, bindings)),
    } as unknown as Router
    const server = createAdaptorServer({
      fetch: (request: Request) => this.handleRequest(request),
      hostname: '127.0.0.1',
      overrideGlobalObjects: false,
    }) as Server
    const hub = new UpgradeHub({ heartbeat: Math.min(30_000, Math.max(1000, Math.floor(limits.idleTimeoutMs / 2))) })
    this.limits = limits
    this.server = server
    this.hub = hub
    server.on('connection', (socket) => {
      if (this.sockets.size >= limits.maxConnections) {
        socket.destroy()
        return
      }
      this.sockets.add(socket)
      socket.once('close', () => { this.sockets.delete(socket) })
      socket.setTimeout(limits.idleTimeoutMs, () => { socket.destroy() })
    })
    server.on('clientError', (_error, socket) => { socket.destroy() })
    server.requestTimeout = limits.idleTimeoutMs
    server.headersTimeout = limits.idleTimeoutMs
    server.keepAliveTimeout = Math.min(limits.idleTimeoutMs, 5000)
    server.on('timeout', (socket) => { socket.destroy() })
    server.prependListener('upgrade', (request: IncomingMessage) => {
      this.dropIncoming(request.headers)
      if (typeof request.url === 'string') {
        try {
          const parsed = new URL(request.url, 'http://127.0.0.1')
          request.url = this.visitorPath(parsed.pathname, parsed.search)
        } catch {
          request.url = '/'
        }
      }
      request.socket.setTimeout(limits.idleTimeoutMs, () => { request.socket.destroy() })
    })
    hub.attach(server, restricted, { skipWhenRawUpgrade: false })
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error): void => { reject(error) }
        server.once('error', onError)
        server.listen(limits.port, '127.0.0.1', () => { server.off('error', onError); resolve() })
      })
    } catch (error) {
      this.server = undefined
      this.hub = undefined
      await hub.close().catch(() => {})
      throw error
    }
    this.bound = (server.address() as AddressInfo).port
    this.ctx.effect(() => () => {
      if (this.generation === generation) return this.stop()
    }, '@acryldev/node-server: shared visitor listener')
    return this.bound
  }

  /** Open the listener; a second call while running returns the same port. Never called by the plugin itself. */
  start(options: SharedAppOptions = {}): Promise<number> {
    if (this.server?.listening === true) return Promise.resolve(this.bound)
    return this.open(options)
  }

  /** Close the listener and every connection it accepted (upgraded WebSockets included). Idempotent. */
  stop(): Promise<void> {
    this.stopping ??= this.close()
    return this.stopping
  }

  private async close(): Promise<void> {
    const server = this.server
    const hub = this.hub
    this.server = undefined
    this.hub = undefined
    this.bound = 0
    if (hub !== undefined) await hub.close().catch(() => {})
    const sockets = [...this.sockets]
    this.sockets.clear()
    if (server !== undefined) {
      await new Promise<void>((resolve) => {
        if (!server.listening) { resolve(); return }
        const timer = setTimeout(() => { resolve() }, 1000)
        timer.unref?.()
        server.close(() => { clearTimeout(timer); resolve() })
        server.closeIdleConnections()
        server.closeAllConnections()
        for (const socket of sockets) socket.destroy()
      })
    } else {
      for (const socket of sockets) socket.destroy()
    }
    this.stopping = undefined
  }
}
