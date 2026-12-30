/**
 * The shared visitor listener: a second loopback HTTP/WebSocket listener that exists only while the owner shares the app.
 * It serves only the app's own router mounts, app-owned wraps, and explicit app-support mounts such as the app's own state keys. Framework mounts,
 * framework wraps, raw routes and every socket they own do not exist on it: 404 by construction. Requests carry no identity: x-webbox-*, forwarded
 * and similar headers are dropped before the router or an upgrade sees them, the connection is visibly a visitor (never 127.0.0.1), and code that
 * asks for the current person sees VISITOR, never an absent person (which would mean local full rights).
 *
 * With an origin (`start({ origin: 'https://<name>.webboxes.ai' })`) the app sees that origin's URL, Host and protocol, so absolute links, form
 * Origin checks and secure cookies are right; without one only a loopback Host is accepted. The service never starts by itself: start() opens the
 * listener and registers its cleanup in one ctx.effect; stop() closes the listener and every open connection, including upgraded WebSockets.
 * One queue serialises start and stop, so concurrent calls open one listener and never leak a port.
 */
import type { IncomingHttpHeaders, IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import type { AddressInfo } from 'node:net'
import { Context, Service } from '@deepseek-ai/cordis'
import { checkRequestPolicy, policyRefusalResponse, policyRefusalWire, type ConnectionInfo, type Router, type SharedRisk } from '@acryldev/router'
import { createAdaptorServer } from './adapter/server.ts'
import { RAW_UPGRADE_HANDLED, type RawUpgradeRequest } from './adapter/raw.ts'
import { UpgradeHub } from './upgrade-hub.ts'
import { runAs, VISITOR } from './person.ts'

export interface SharedAppOptions {
  /** Port to listen on, 127.0.0.1 only; 0 lets the system choose. */
  readonly port?: number
  /** Public origin the visitor sees, for example https://small-crm.webboxes.ai; its URL, Host and protocol reach the app. */
  readonly origin?: string
  /** Largest request body accepted, in bytes. A larger one gets a plain 413. */
  readonly maxBodyBytes?: number
  /** Most simultaneous TCP connections; a further connection is closed at once. */
  readonly maxConnections?: number
  /** A connection or request with no activity for this many milliseconds is closed. */
  readonly idleTimeoutMs?: number
}

/** One route a shared visitor can reach, as {@link SharedAppServer.describe} lists them before Share is pressed. */
export interface PublicRoute {
  readonly method: string
  readonly path: string
  readonly owner: string
  readonly kind: 'app' | 'support'
  /** Declared at the route's mount: it can spend the owner's AI key or act as the owner. Absent means unknown, never safe. */
  readonly risk?: SharedRisk
}

const DEFAULT_MAX_BODY_BYTES = 1024 * 1024
const DEFAULT_MAX_CONNECTIONS = 64
const DEFAULT_IDLE_TIMEOUT_MS = 60_000
const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])
const VISITOR_REMOTE = 'visitor'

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
const badRequest = (): Response => new Response('Bad Request\n', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
const unavailable = (): Response => new Response('Service Unavailable\n', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })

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

function parseOrigin(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`sharedApp: origin "${value}" is not a URL`)
  }
  if (!/^https?:$/u.test(url.protocol) || url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error(`sharedApp: origin "${value}" must be http(s)://host[:port] with no path, query, fragment or credentials`)
  }
  return url.origin
}

function joinPath(mount: string, route: string): string {
  const base = mount === '/' ? '' : mount.replace(/\/+$/u, '')
  if (route === '/') return base === '' ? '/' : base
  return `${base}${route.startsWith('/') ? '' : '/'}${route}`
}

export class SharedAppServer extends Service {
  private server: Server | undefined
  private hub: UpgradeHub | undefined
  private bound = 0
  private origin: string | undefined
  private readonly sockets = new Set<Duplex>()
  private limits: Required<Omit<SharedAppOptions, 'origin'>> = {
    port: 0,
    maxBodyBytes: DEFAULT_MAX_BODY_BYTES,
    maxConnections: DEFAULT_MAX_CONNECTIONS,
    idleTimeoutMs: DEFAULT_IDLE_TIMEOUT_MS,
  }
  private generation = 0
  private queue: Promise<unknown> = Promise.resolve()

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

  /** Every route a visitor will reach on this app's listener: Control Center shows it before Share live starts. */
  describe(): readonly PublicRoute[] {
    const routes: PublicRoute[] = []
    const seen = new Set<string>()
    for (const mount of this.ctx.router.describe()) {
      if (!mount.appOwned && !mount.support) continue
      for (const route of mount.routes) {
        const path = joinPath(mount.path, route.path)
        const kind = mount.support ? 'support' : 'app'
        // One address once: a route with more than one handler is one route to a visitor.
        const key = `${kind} ${route.method.toUpperCase()} ${path}`
        if (seen.has(key)) continue
        seen.add(key)
        routes.push({ method: route.method, path, owner: mount.owner, kind, ...(route.risk === undefined ? {} : { risk: route.risk }) })
      }
    }
    return routes
  }

  /** The prefix the frame really gave the app (the frame's app-routes claim), not a guess from the app's mounts. */
  private framePrefix(): string | undefined {
    const node = this.ctx.get('nodeServer') as { registrations?: () => readonly { kind: string; path: string; owner: string }[] } | undefined
    const claims = node?.registrations?.().filter(entry => entry.kind === 'raw-prefix' && entry.owner === 'app-routes') ?? []
    return claims.length === 1 ? claims[0]?.path : undefined
  }

  /**
   * Map a request path to the app's own mount: a framed app's routes live under the prefix the frame gave (`/app`); its visitors open the app at
   * the root, and links the app writes already under `/app` keep working too. Explicit app support paths (`/api/state`) are left as they are.
   */
  private visitorPath(pathname: string, search: string): string {
    const mounts = this.ctx.router.describe()
    const support = mounts.filter(mount => mount.support).map(mount => mount.path)
    if (support.some(path => pathname === path || pathname.startsWith(`${path}/`))) return pathname + search
    const prefix = this.framePrefix()
    if (prefix === undefined || prefix === '' || prefix === '/') return pathname + search
    const appPaths = mounts.filter(mount => mount.appOwned && !mount.support).map(mount => mount.path)
    if (pathname !== '/' && appPaths.some(mount => mount === '/' || pathname === mount || pathname.startsWith(`${mount}/`))) return pathname + search
    const path = pathname === '/' ? prefix : pathname === prefix || pathname.startsWith(`${prefix}/`) ? pathname : `${prefix}${pathname.startsWith('/') ? '' : '/'}${pathname}`
    return path + search
  }

  /** Drop identity/forwarding headers from both views of an incoming message: headers and rawHeaders. */
  private dropIncoming(request: IncomingMessage): void {
    dropHeaders(request.headers)
    if (Array.isArray(request.rawHeaders)) {
      const kept: string[] = []
      for (let index = 0; index + 1 < request.rawHeaders.length; index += 2) {
        if (!isDroppedHeader(request.rawHeaders[index] as string)) kept.push(request.rawHeaders[index] as string, request.rawHeaders[index + 1] as string)
      }
      request.rawHeaders = kept
    }
  }

  private visitorConnection(): ConnectionInfo {
    return {
      remoteAddress: VISITOR_REMOTE,
      localPort: this.bound,
      visitor: true,
      ...(this.origin === undefined ? {} : { publicOrigin: this.origin }),
    }
  }

  private originHost(): string | undefined {
    return this.origin === undefined ? undefined : new URL(this.origin).host
  }

  private loopbackHost(value: string | undefined): string | undefined {
    if (value === undefined) return undefined
    try {
      const host = new URL(`http://${value}`)
      if (!LOOPBACK_NAMES.has(host.hostname) || host.pathname !== '/' || host.search !== '' || host.hash !== '') return undefined
      if (Number(host.port || '80') !== this.bound) return undefined
      return value
    } catch {
      return undefined
    }
  }

  private refusedByGate(): boolean {
    const node = this.ctx.get('nodeServer') as { hasAppGate?: () => boolean } | undefined
    return node?.hasAppGate?.() === true
  }

  private async handleRequest(request: Request): Promise<Response> {
    if (this.refusedByGate()) return unavailable()
    let parsed: URL
    try {
      parsed = new URL(request.url)
    } catch {
      return badRequest()
    }
    const mapped = this.visitorPath(parsed.pathname, parsed.search)
    let mappedPath = '/'
    try {
      mappedPath = new URL(mapped, 'http://127.0.0.1').pathname
    } catch {
      mappedPath = '/'
    }
    const header = (name: string): string | undefined => request.headers.get(name) ?? undefined
    // The visitor listener has its own authority: the public origin it was started with (or the loopback Host when none), never ACRYL_ALLOWED_HOSTS.
    const decision = checkRequestPolicy(
      { method: request.method.toUpperCase(), pathname: mappedPath, header, connection: this.visitorConnection() },
      { allowedHosts: [], front: undefined, isOpen: (method, path) => this.ctx.router.isOpenRoute(method, path) },
    )
    if (!decision.ok) return policyRefusalResponse(decision, header)
    const body = request.method === 'GET' || request.method === 'HEAD' ? new Uint8Array() : await limitedBody(request, this.limits.maxBodyBytes)
    if (body instanceof Response) return body
    const headers = sanitizeHeaders(request.headers)
    const originHost = this.originHost()
    let effectiveHost: string | undefined = originHost
    if (effectiveHost === undefined) {
      effectiveHost = this.loopbackHost(headers.get('host') ?? undefined)
      if (effectiveHost === undefined) return badRequest()
    }
    headers.set('host', effectiveHost)
    let url: URL
    try {
      const base = this.origin ?? `http://${effectiveHost}`
      url = new URL(mapped, base)
    } catch {
      return badRequest()
    }
    const init: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers,
      signal: request.signal,
      ...(request.method === 'GET' || request.method === 'HEAD' ? {} : { body: body.byteLength === 0 ? undefined : (body as unknown as BodyInit) }),
    }
    const clean = new Request(url, init)
    return runAs(VISITOR, () => this.ctx.router.fetchApp(clean, this.visitorConnection()))
  }

  private async open(options: SharedAppOptions): Promise<number> {
    const origin = parseOrigin(options.origin)
    const limits: Required<Omit<SharedAppOptions, 'origin'>> = {
      port: options.port ?? 0,
      maxBodyBytes: options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES,
      maxConnections: options.maxConnections ?? DEFAULT_MAX_CONNECTIONS,
      idleTimeoutMs: options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS,
    }
    if (this.refusedByGate()) throw new Error('sharedApp: an app-owned nodeServer.gate is registered; the visitor listener refuses to start beside it (fail closed)')
    const generation = ++this.generation
    const router = this.ctx.router
    const restricted: Router = {
      fetch: (request: Request, _connection?: ConnectionInfo, bindings?: object) => this.refusedByGate() ? Promise.resolve(unavailable()) : runAs(VISITOR, () => router.fetchApp(request, this.visitorConnection(), bindings)),
    } as unknown as Router
    const server = createAdaptorServer({
      fetch: (request: Request) => this.handleRequest(request),
      hostname: '127.0.0.1',
      overrideGlobalObjects: false,
    }) as Server
    const hub = new UpgradeHub({ heartbeat: Math.min(30_000, Math.max(1000, Math.floor(limits.idleTimeoutMs / 2))) })
    this.limits = limits
    this.origin = origin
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
      const upgradeHeader = (name: string): string | undefined => { const value = request.headers[name]; return Array.isArray(value) ? value[0] : value }
      let upgradePath = '/'
      try {
        const parsed = new URL(request.url ?? '/', 'http://127.0.0.1')
        upgradePath = this.visitorPath(parsed.pathname, '')
      } catch {
        upgradePath = '/'
      }
      const upgradeDecision = checkRequestPolicy(
        { method: (request.method ?? 'GET').toUpperCase(), pathname: upgradePath, header: upgradeHeader, connection: this.visitorConnection(), upgrade: true },
        { allowedHosts: [], front: undefined, isOpen: (method, path) => this.ctx.router.isOpenRoute(method, path) },
      )
      if (!upgradeDecision.ok) {
        ;(request as RawUpgradeRequest)[RAW_UPGRADE_HANDLED] = true
        request.socket.end(policyRefusalWire(upgradeDecision, upgradeHeader))
        return
      }
      this.dropIncoming(request)
      const origin = this.origin
      const originHost = this.originHost()
      if (originHost !== undefined) {
        request.headers.host = originHost
        if (origin?.startsWith('https:')) (request.socket as unknown as { encrypted?: boolean }).encrypted = true
      } else if (this.loopbackHost(request.headers.host) === undefined) {
        ;(request as RawUpgradeRequest)[RAW_UPGRADE_HANDLED] = true
        request.socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return
      }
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
    hub.attach(server, restricted, { skipWhenRawUpgrade: true })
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
    const run = this.queue.then(async () => {
      if (this.server?.listening === true) return this.bound
      return this.open(options)
    })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  /** Close the listener and every connection it accepted (upgraded WebSockets included). Idempotent. */
  stop(): Promise<void> {
    const run = this.queue.then(async () => { await this.close() })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  private async close(): Promise<void> {
    const server = this.server
    const hub = this.hub
    this.server = undefined
    this.hub = undefined
    this.bound = 0
    this.origin = undefined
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
  }
}
