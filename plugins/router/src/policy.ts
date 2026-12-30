/**
 * Safe by default: every request on an app's HTTP listeners is checked here before gates, raw routes or the router see it.
 *
 * Allowed: an in-process call (no socket facts); a request to the app's own loopback address (loopback peer, loopback `Host` with the real local port);
 * a request through the hosted app's trusted front (exact proxy peer, exact public `Host`); a visitor request on the shared listener (exact public
 * `Host`); a request whose exact `Host` name and port the owner listed in `ACRYL_ALLOWED_HOSTS`; or a route that declared an opt-out with a reason.
 * A cross-site request stays refused unless it is a top-level GET navigation (`Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`): a clicked link
 * or an OAuth return. A change (anything but GET, HEAD, OPTIONS) needs no `Origin` or the authority's own `Origin`; `Origin: null` is refused. A
 * WebSocket upgrade follows the change rule for its `Origin`. Refusals are a 403 in plain words (a readable page for a browser).
 */
import { isIP } from 'node:net'
import type { ConnectionInfo } from './connection.ts'
import { trustedFront, type TrustedFront } from './middleware/loopback-only.ts'

/** The one app setting: comma separated exact `host:port` entries; empty by default; no wildcards. */
export const ALLOWED_HOSTS_SETTING = 'ACRYL_ALLOWED_HOSTS'

/** A route that opts out of the policy, with the reason a person can read. Declared where the route is registered. */
export interface OpenRoute {
  readonly method: string
  readonly path: string
  readonly reason: string
}

export interface PolicyRequest {
  readonly method: string
  readonly pathname: string
  /** Header lookup by lowercase name. */
  readonly header: (name: string) => string | undefined
  readonly connection: ConnectionInfo
  /** True for a WebSocket upgrade: its `Origin`, when present, must be the authority's own. */
  readonly upgrade?: boolean
}

export interface RequestPolicyOptions {
  /** Exact allowed `host:port` entries (default: from `ACRYL_ALLOWED_HOSTS`). */
  readonly allowedHosts?: readonly string[]
  readonly front?: TrustedFront | undefined
  /** Whether the route at method and pathname declared an opt-out with a reason. */
  readonly isOpen?: ((method: string, pathname: string) => boolean) | undefined
}

export type PolicyRefusalCode = 'host' | 'peer' | 'site' | 'origin'

export interface PolicyRefusal {
  readonly ok: false
  readonly status: 403
  readonly code: PolicyRefusalCode
  readonly message: string
}

export type PolicyDecision = { readonly ok: true } | PolicyRefusal

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const LOOPBACK_NAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])
const HOST_PORT = /^(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?):([0-9]{1,5})$/u

function peerAddress(address: string): string {
  return (address.replace(/^\[|\]$/gu, '').split('%', 1)[0] ?? '').replace(/^::ffff:/iu, '')
}

function loopbackPeer(address: string | undefined): boolean {
  if (address === undefined) return false
  const clean = peerAddress(address)
  const family = isIP(clean)
  if (family === 4) return clean.startsWith('127.')
  return family === 6 && clean === '::1'
}

/**
 * Read `ACRYL_ALLOWED_HOSTS`: exact `name:port` entries, comma separated. Empty by default. A wildcard, a path, a missing port or anything else
 * throws (fail closed: a typo never silently opens or silently closes the app).
 */
export function allowedHostsFromEnv(env: NodeJS.ProcessEnv = process.env): readonly string[] {
  const raw = env[ALLOWED_HOSTS_SETTING] ?? ''
  const entries = raw.split(',').map(entry => entry.trim()).filter(entry => entry !== '')
  const out: string[] = []
  for (const entry of entries) {
    if (entry.includes('*')) throw new Error(`${ALLOWED_HOSTS_SETTING}: "${entry}" must be one exact host name and port; wildcards are not allowed`)
    const match = HOST_PORT.exec(entry)
    const port = match === null ? 0 : Number(match[2])
    if (match === null || port < 1 || port > 65_535 || !/^[A-Za-z0-9.:\[\]-]+$/u.test(entry)) {
      throw new Error(`${ALLOWED_HOSTS_SETTING}: "${entry}" must be one exact host name and port, such as mybox.local:3100`)
    }
    out.push(entry.toLowerCase())
  }
  return Object.freeze(out)
}

function refusal(code: PolicyRefusalCode, message: string): PolicyRefusal {
  return { ok: false, status: 403, code, message }
}

function parseHost(value: string): URL | undefined {
  try {
    const url = new URL(`http://${value}`)
    if (url.username !== '' || url.password !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '') return undefined
    return url
  } catch {
    return undefined
  }
}

function hostLine(host: string | undefined): string {
  return host === undefined || host === '' ? '(no Host header)' : `"${host}"`
}

function settingHint(): string {
  return `To reach the app through another host name or port (a published Docker port, an SSH tunnel, a private network name), add that exact name and port to ${ALLOWED_HOSTS_SETTING}.`
}

function originMatches(origin: string, kind: 'loopback' | 'front' | 'proxy' | 'visitor' | 'host', expectedOrigin: string, host: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (origin !== parsed.origin) return false
  if (kind === 'host') {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
    const got = parsed.host.toLowerCase()
    if (got === host) return true
    // A browser leaves the default port out of the Origin and the Host alike: name:443 is https://name, name:80 is http://name.
    if (host.endsWith(':443') && parsed.protocol === 'https:' && got === host.slice(0, -4)) return true
    return host.endsWith(':80') && parsed.protocol === 'http:' && got === host.slice(0, -3)
  }
  return parsed.origin === expectedOrigin
}

/** Whether an ACRYL_ALLOWED_HOSTS entry names this Host: exact, or its default port (443 with https, 80 with http) left out by the browser. */
function allowedHostMatches(host: string, entry: string): boolean {
  if (host === entry) return true
  if (entry.endsWith(':443') && host === entry.slice(0, -4)) return true
  return entry.endsWith(':80') && host === entry.slice(0, -3)
}

function normalAddress(address: string): string {
  return (address.replace(/^\[|\]$/gu, '').split('%', 1)[0] ?? '').replace(/^::ffff:/iu, '').toLowerCase()
}

function isOwnLocalAddress(hostname: string, connection: ConnectionInfo): boolean {
  if (connection.localAddress === undefined || connection.localAddress === '') return false
  return normalAddress(hostname) === normalAddress(connection.localAddress)
}

/**
 * Decide one request. `options.allowedHosts` defaults to `ACRYL_ALLOWED_HOSTS`; pass `[]` for a listener that must ignore it (the visitor listener).
 */
export function checkRequestPolicy(request: PolicyRequest, options: RequestPolicyOptions = {}): PolicyDecision {
  const method = request.method.toUpperCase()
  const connection = request.connection
  // In process must be said by the caller that really is (the terminal UI, a test); a listener whose socket facts went missing is refused below.
  if (connection.inProcess === true) return { ok: true }
  const get = (name: string): string | undefined => request.header(name)
  if (options.isOpen?.(method, request.pathname) === true) return { ok: true }
  // A CORS preflight (OPTIONS with Access-Control-Request-Method) for a route that opted out passes, so an open POST can be called from another site.
  if (method === 'OPTIONS') {
    const asked = get('access-control-request-method')?.trim().toUpperCase()
    if (asked !== undefined && /^[A-Z][A-Z0-9_-]{0,23}$/u.test(asked) && options.isOpen?.(asked, request.pathname) === true) return { ok: true }
  }

  const rawHost = get('host')?.trim()
  const host = rawHost?.toLowerCase()
  let kind: 'loopback' | 'front' | 'proxy' | 'visitor' | 'host'
  let expectedOrigin: string
  let acceptedHost: string

  if (connection.visitor === true) {
    if (connection.publicOrigin !== undefined) {
      let publicOrigin: URL
      try {
        publicOrigin = new URL(connection.publicOrigin)
      } catch {
        return refusal('host', `This app is shared only at ${connection.publicOrigin}, which is not a valid address.`)
      }
      if (host !== publicOrigin.host.toLowerCase()) {
        return refusal('host', `This app is shared only at ${publicOrigin.origin}. It refused a request addressed to ${hostLine(rawHost)}.`)
      }
      kind = 'visitor'
      expectedOrigin = publicOrigin.origin
      acceptedHost = publicOrigin.host.toLowerCase()
    } else {
      const url = host === undefined ? undefined : parseHost(rawHost ?? '')
      if (url === undefined || !LOOPBACK_NAMES.has(url.hostname) || connection.localPort === undefined || Number(url.port || '80') !== connection.localPort) {
        return refusal('host', `This app only answers its own address (127.0.0.1:${String(connection.localPort ?? '')}). It refused a request addressed to ${hostLine(rawHost)}.`)
      }
      kind = 'visitor'
      expectedOrigin = url.origin
      acceptedHost = host ?? ''
    }
  } else {
    const allowedHosts = options.allowedHosts ?? allowedHostsFromEnv()
    const matchedHost = host === undefined ? undefined : allowedHosts.find(entry => allowedHostMatches(host, entry))
    if (host !== undefined && matchedHost !== undefined) {
      const url = parseHost(rawHost ?? '')
      if (url === undefined) return refusal('host', `This app refused a request addressed to ${hostLine(rawHost)}. ${settingHint()}`)
      kind = 'host'
      expectedOrigin = ''
      // When the browser left the default port out of Host, the entry supplies it (so :443 requires https and :80 requires http).
      acceptedHost = host === matchedHost ? host : matchedHost
    } else {
      const front = 'front' in options ? options.front : trustedFront()
      const url = host === undefined ? undefined : parseHost(rawHost ?? '')
      const localPort = connection.localPort
      const loopbackName = url !== undefined && LOOPBACK_NAMES.has(url.hostname)
      const portMatches = url !== undefined && localPort !== undefined && Number(url.port || '80') === localPort
      const peerIsLoopback = loopbackPeer(connection.remoteAddress)
      if (url !== undefined && loopbackName && portMatches && peerIsLoopback) {
        kind = 'loopback'
        expectedOrigin = url.origin
        acceptedHost = url.host.toLowerCase()
      } else if (
        front !== undefined &&
        connection.remoteAddress !== undefined &&
        front.proxies.includes(peerAddress(connection.remoteAddress)) &&
        host === new URL(front.origin).host.toLowerCase()
      ) {
        const publicOrigin = new URL(front.origin)
        kind = 'front'
        expectedOrigin = publicOrigin.origin
        acceptedHost = publicOrigin.host.toLowerCase()
      } else if (
        front !== undefined &&
        connection.remoteAddress !== undefined &&
        front.proxies.includes(peerAddress(connection.remoteAddress)) &&
        url !== undefined &&
        portMatches &&
        (loopbackName || isOwnLocalAddress(url.hostname, connection))
      ) {
        // The front's own process calling the box directly (its broker, preview, readiness and levels calls): loopback Host or the box's own
        // local address with the real local port. Origin stays the public origin's; page-only routes keep their own guard and refuse it.
        kind = 'proxy'
        expectedOrigin = new URL(front.origin).origin
        acceptedHost = url.host.toLowerCase()
      } else if (url !== undefined && loopbackName && portMatches) {
        return refusal('peer', `This app only answers this computer. It refused a request from another machine (${connection.remoteAddress ?? 'unknown address'}) that named ${hostLine(rawHost)}. ${settingHint()}`)
      } else {
        const own = localPort === undefined ? 'its own address' : `its own address (127.0.0.1:${String(localPort)})`
        return refusal('host', `This app only answers ${own}. It refused a request addressed to ${hostLine(rawHost)}. ${settingHint()}`)
      }
    }
  }

  const site = get('sec-fetch-site')?.trim().toLowerCase()
  if (site === 'cross-site') {
    const mode = get('sec-fetch-mode')?.trim().toLowerCase()
    const dest = get('sec-fetch-dest')?.trim().toLowerCase()
    // A clicked link or an OAuth return is a top-level GET navigation from another site; nothing else cross-site is allowed.
    const navigation = method === 'GET' && mode === 'navigate' && dest === 'document'
    if (!navigation) {
      const from = get('origin') ?? get('referer') ?? 'another site'
      return refusal('site', `This app refused a request from another website (${from}). Another website may open a link to this app in a tab; it may not call it, put it in a frame, or load its images and files.`)
    }
  }

  if (!SAFE_METHODS.has(method) || request.upgrade === true) {
    const origin = get('origin')
    if (origin !== undefined) {
      const trimmed = origin.trim()
      if (trimmed === 'null') {
        return refusal('origin', 'This app refused a change from a sandboxed frame or a data page (Origin: null). A page of this app itself must make the change.')
      }
      if (!originMatches(trimmed, kind, expectedOrigin, acceptedHost)) {
        return refusal('origin', `This app refused a change from another website (Origin: ${trimmed}). A page of this app itself must make the change.`)
      }
    }
  }
  return { ok: true }
}

function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

/** Whether the request comes from a browser page: an answer a person can read beats bare JSON. */
export function browserRequest(header: (name: string) => string | undefined): boolean {
  if ((header('sec-fetch-mode') ?? '').toLowerCase() === 'navigate') return true
  if ((header('sec-fetch-dest') ?? '').toLowerCase() === 'document') return true
  return (header('accept') ?? '').toLowerCase().includes('text/html')
}

function refusalPayload(decision: PolicyRefusal, header: (name: string) => string | undefined): { readonly text: string, readonly type: string } {
  if (browserRequest(header)) {
    return {
      type: 'text/html; charset=utf-8',
      text: `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Request refused</title>`
        + `<style>body{margin:2rem auto;max-width:42rem;padding:0 1rem;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:CanvasText;background:Canvas}h1{font-size:1.4rem}</style></head>`
        + `<body><h1>Request refused</h1><p>${escapeHtml(decision.message)}</p></body></html>\n`,
    }
  }
  return { type: 'application/json; charset=utf-8', text: JSON.stringify({ error: decision.message, code: decision.code }) }
}

/** The 403 as a Response: a small readable page for a browser, JSON for an API client. */
export function policyRefusalResponse(decision: PolicyRefusal, header: (name: string) => string | undefined): Response {
  const { text, type } = refusalPayload(decision, header)
  return new Response(text, { status: decision.status, headers: { 'content-type': type, 'cache-control': 'no-store' } })
}

/** The same 403 as raw HTTP/1.1 bytes, for a refused WebSocket upgrade. */
export function policyRefusalWire(decision: PolicyRefusal, header: (name: string) => string | undefined): string {
  const { text, type } = refusalPayload(decision, header)
  return `HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Type: ${type}\r\nContent-Length: ${String(Buffer.byteLength(text))}\r\nCache-Control: no-store\r\n\r\n${text}`
}
