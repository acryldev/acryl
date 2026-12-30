/**
 * The request policy: loopback, trusted front, visitor listener, ACRYL_ALLOWED_HOSTS, cross-site top-level navigation, Origin rules, opt-outs and the
 * plain-worded 403 (a readable page for a browser, JSON otherwise).
 */
import { describe, expect, it } from 'vitest'
import { Acryl, checkRequestPolicy, allowedHostsFromEnv, policyRefusalResponse, type ConnectionInfo, type PolicyRequest } from '../src/index.ts'
import { Router, apply as routerApply, name as routerName } from '../src/index.ts'

const PORT = 43_120
const LOCAL: ConnectionInfo = { remoteAddress: '127.0.0.1', localPort: PORT }
const HOST = `127.0.0.1:${String(PORT)}`

function ask(over: Partial<PolicyRequest> & { headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { host: HOST, ...over.headers }
  const clean: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) clean[key.toLowerCase()] = value
  const request: PolicyRequest = {
    method: over.method ?? 'GET',
    pathname: over.pathname ?? '/',
    header: name => clean[name.toLowerCase()],
    connection: over.connection ?? LOCAL,
    ...(over.upgrade === undefined ? {} : { upgrade: over.upgrade }),
  }
  return { request, options: over }
}

const decide = (over: Partial<PolicyRequest> & { headers?: Record<string, string>; allowedHosts?: readonly string[]; isOpen?: (method: string, path: string) => boolean } = {}) => {
  const { request } = ask(over)
  return checkRequestPolicy(request, {
    allowedHosts: over.allowedHosts ?? [],
    front: undefined,
    ...(over.isOpen === undefined ? {} : { isOpen: over.isOpen }),
  })
}

describe('safe by default: the request policy', () => {
  it('lets an in-process call (said explicitly) and the app\'s own loopback page through', () => {
    expect(checkRequestPolicy({ method: 'GET', pathname: '/', header: () => undefined, connection: { inProcess: true } }, { allowedHosts: [] })).toEqual({ ok: true })
    // Empty facts without the marker are a listener whose socket is gone: refused, even with a foreign Host and Origin.
    const lost = checkRequestPolicy(
      { method: 'POST', pathname: '/', header: name => (name === 'host' ? 'evil.example' : name === 'origin' ? 'http://evil.example' : undefined), connection: {} },
      { allowedHosts: [] },
    )
    expect(lost.ok).toBe(false)
    expect(decide().ok).toBe(true)
    expect(decide({ method: 'POST' }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { origin: `http://${HOST}` } }).ok).toBe(true)
    expect(decide({ headers: { host: `localhost:${String(PORT)}` } }).ok).toBe(true)
    expect(decide({ headers: { host: `[::1]:${String(PORT)}` } }).ok).toBe(true)
    expect(decide({ connection: { remoteAddress: '::ffff:127.0.0.1', localPort: PORT } }).ok).toBe(true)
  })

  it('refuses a foreign Host, a wrong port, a foreign peer, and names ACRYL_ALLOWED_HOSTS', () => {
    const foreign = decide({ headers: { host: 'evil.example' } })
    expect(foreign.ok).toBe(false)
    if (!foreign.ok) {
      expect(foreign.code).toBe('host')
      expect(foreign.message).toContain('evil.example')
      expect(foreign.message).toContain('ACRYL_ALLOWED_HOSTS')
    }
    expect(decide({ headers: { host: `127.0.0.1:${String(PORT + 1)}` } }).ok).toBe(false)
    const peer = decide({ connection: { remoteAddress: '192.168.1.5', localPort: PORT } })
    expect(peer.ok).toBe(false)
    if (!peer.ok) {
      expect(peer.code).toBe('peer')
      // docker run -p: peer 172.17.0.1, Host localhost:3000. The hint names the setting.
      expect(peer.message).toContain('ACRYL_ALLOWED_HOSTS')
    }
    expect(decide({ headers: { host: 'localhost:3000' }, connection: { remoteAddress: '172.17.0.1', localPort: 3000 } }).ok).toBe(false)
    expect(decide({ headers: { host: '' } }).ok).toBe(false)
  })

  it('refuses cross-site calls, frames, images and scripts, and allows a top-level GET navigation from another site', () => {
    // A clicked link or an OAuth return: GET, navigate, document, correct Host.
    expect(decide({ headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } }).ok).toBe(true)
    // A cross-site form POST stays refused.
    expect(decide({ method: 'POST', headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } }).ok).toBe(false)
    // A top-level navigation under another Host is still refused.
    expect(decide({ headers: { host: 'evil.example', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } }).ok).toBe(false)
    // An iframe, an image, a script and a fetch are not top-level navigations.
    const refused: Record<string, string>[] = [
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' },
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' },
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'script' },
      { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' },
      { 'sec-fetch-site': 'cross-site' },
    ]
    for (const headers of refused) {
      const answer = decide({ headers })
      expect(answer.ok, JSON.stringify(headers)).toBe(false)
      if (!answer.ok) expect(answer.code).toBe('site')
    }
    expect(decide({ method: 'HEAD', headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' } }).ok).toBe(false)
  })

  it('refuses a change from another origin and Origin null; a WebSocket upgrade follows the Origin rule', () => {
    const other = decide({ method: 'POST', headers: { origin: 'http://evil.test' } })
    expect(other.ok).toBe(false)
    if (!other.ok) expect(other.code).toBe('origin')
    const nulled = decide({ method: 'POST', headers: { origin: 'null' } })
    expect(nulled.ok).toBe(false)
    if (!nulled.ok) expect(nulled.message).toContain('Origin: null')
    expect(decide({ method: 'POST', headers: { origin: 'http://localhost:43120' } }).ok).toBe(false)
    expect(decide({ method: 'GET', upgrade: true, headers: { origin: 'http://evil.test' } }).ok).toBe(false)
    expect(decide({ method: 'GET', upgrade: true }).ok).toBe(true)
    expect(decide({ method: 'GET', upgrade: true, headers: { origin: `http://${HOST}` } }).ok).toBe(true)
  })

  it('accepts exact allowed hosts from ACRYL_ALLOWED_HOSTS; no wildcard, no path, no missing port', () => {
    expect(allowedHostsFromEnv({})).toEqual([])
    expect(allowedHostsFromEnv({ ACRYL_ALLOWED_HOSTS: 'MyBox.local:8080, localhost:3100' })).toEqual(['mybox.local:8080', 'localhost:3100'])
    expect(() => allowedHostsFromEnv({ ACRYL_ALLOWED_HOSTS: '*.local:8080' })).toThrow(/wildcards/u)
    expect(() => allowedHostsFromEnv({ ACRYL_ALLOWED_HOSTS: 'mybox.local' })).toThrow(/exact host name and port/u)
    expect(() => allowedHostsFromEnv({ ACRYL_ALLOWED_HOSTS: 'http://mybox.local:8080' })).toThrow(/exact host name and port/u)
    expect(() => allowedHostsFromEnv({ ACRYL_ALLOWED_HOSTS: 'mybox.local:99999' })).toThrow(/exact host name and port/u)
    // A published port or private name: exact Host, any peer, same-origin change by that host.
    const docker: ConnectionInfo = { remoteAddress: '172.17.0.1', localPort: PORT }
    expect(decide({ headers: { host: 'mybox.local:8080' }, connection: docker, allowedHosts: ['mybox.local:8080'] }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { host: 'mybox.local:8080', origin: 'http://mybox.local:8080' }, connection: docker, allowedHosts: ['mybox.local:8080'] }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { host: 'mybox.local:8080', origin: 'http://evil.test' }, connection: docker, allowedHosts: ['mybox.local:8080'] }).ok).toBe(false)
    expect(decide({ headers: { host: 'other.local:8080' }, connection: docker, allowedHosts: ['mybox.local:8080'] }).ok).toBe(false)
    expect(decide({ headers: { host: 'mybox.local:8080' }, connection: docker }).ok).toBe(false)
    // A cross-site frame from an allowed host name is still refused.
    expect(decide({ headers: { host: 'mybox.local:8080', 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }, connection: docker, allowedHosts: ['mybox.local:8080'] }).ok).toBe(false)
    // Browsers leave out 443 and 80: name:443 matches Host name (and name:443), name:80 matches Host name (and name:80).
    const web: ConnectionInfo = { remoteAddress: '192.168.1.20', localPort: PORT }
    expect(decide({ headers: { host: 'mac.tail1.ts.net' }, connection: web, allowedHosts: ['mac.tail1.ts.net:443'] }).ok).toBe(true)
    expect(decide({ headers: { host: 'mac.tail1.ts.net:443' }, connection: web, allowedHosts: ['mac.tail1.ts.net:443'] }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { host: 'mac.tail1.ts.net', origin: 'https://mac.tail1.ts.net' }, connection: web, allowedHosts: ['mac.tail1.ts.net:443'] }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { host: 'mac.tail1.ts.net', origin: 'http://mac.tail1.ts.net' }, connection: web, allowedHosts: ['mac.tail1.ts.net:443'] }).ok).toBe(false)
    expect(decide({ headers: { host: 'nas.local' }, connection: web, allowedHosts: ['nas.local:80'] }).ok).toBe(true)
    expect(decide({ method: 'POST', headers: { host: 'nas.local', origin: 'http://nas.local' }, connection: web, allowedHosts: ['nas.local:80'] }).ok).toBe(true)
    expect(decide({ headers: { host: 'mac.tail1.ts.net' }, connection: web, allowedHosts: ['mac.tail1.ts.net:80'] }).ok).toBe(true)
    expect(decide({ headers: { host: 'other.ts.net' }, connection: web, allowedHosts: ['mac.tail1.ts.net:443'] }).ok).toBe(false)
  })

  it('lets the trusted front\'s public origin through and refuses anything else', () => {
    const front = { origin: 'https://a1b2.example.test', proxies: ['10.200.0.1'] }
    const via: ConnectionInfo = { remoteAddress: '10.200.0.1', localPort: PORT }
    const options = { allowedHosts: [], front }
    const go = (headers: Record<string, string>, method = 'GET', connection: ConnectionInfo = via) =>
      checkRequestPolicy({ method, pathname: '/', header: name => ({ host: 'a1b2.example.test', ...headers })[name], connection }, options)
    expect(go({}).ok).toBe(true)
    expect(go({ origin: 'https://a1b2.example.test' }, 'POST').ok).toBe(true)
    expect(go({ origin: 'https://evil.test' }, 'POST').ok).toBe(false)
    expect(go({ origin: 'null' }, 'POST').ok).toBe(false)
    expect(go({ host: 'other.example.test' }).ok).toBe(false)
    expect(go({}, 'GET', { remoteAddress: '10.200.0.2', localPort: PORT }).ok).toBe(false)
    // A link from another site to the public origin is a top-level GET navigation: allowed.
    expect(go({ 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }).ok).toBe(true)
    expect(go({ 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }).ok).toBe(false)
  })

  it('lets the trusted front call the box directly: loopback Host or the box\'s own local address, real local port, Origin absent or the public origin', () => {
    const front = { origin: 'https://a1b2.example.test', proxies: ['10.200.0.1'] }
    const via: ConnectionInfo = { remoteAddress: '10.200.0.1', localPort: PORT, localAddress: '10.200.0.7' }
    const options = { allowedHosts: [], front }
    const go = (headers: Record<string, string>, method = 'GET', connection: ConnectionInfo = via) =>
      checkRequestPolicy({ method, pathname: '/', header: name => headers[name], connection }, options)
    // brokerProxy: Host 127.0.0.1:<app port>
    expect(go({ host: HOST }).ok).toBe(true)
    expect(go({ host: HOST, origin: 'https://a1b2.example.test' }, 'POST').ok).toBe(true)
    expect(go({ host: `localhost:${String(PORT)}` }).ok).toBe(true)
    // preview proxy and levels: Host <box ip>:<app port>
    expect(go({ host: `10.200.0.7:${String(PORT)}` }).ok).toBe(true)
    expect(go({ host: `10.200.0.7:${String(PORT)}`, origin: 'https://a1b2.example.test' }, 'POST').ok).toBe(true)
    // Origin rules as before: absent or the public origin; another origin or null refused.
    expect(go({ host: HOST, origin: 'https://evil.test' }, 'POST').ok).toBe(false)
    expect(go({ host: HOST, origin: 'null' }, 'POST').ok).toBe(false)
    expect(go({ host: `http://${HOST}`, origin: `http://${HOST}` }, 'POST').ok).toBe(false)
    // Only the real local port and only the box's own address (or loopback).
    expect(go({ host: `127.0.0.1:${String(PORT + 1)}` }).ok).toBe(false)
    expect(go({ host: `10.200.0.8:${String(PORT)}` }).ok).toBe(false)
    expect(go({ host: `10.200.0.7:${String(PORT)}` }, 'GET', { ...via, localAddress: undefined }).ok).toBe(false)
    // The peer must be exactly one of the configured proxies.
    expect(go({ host: HOST }, 'GET', { ...via, remoteAddress: '10.200.0.2' }).ok).toBe(false)
    // A cross-site frame from the proxy peer is still refused.
    expect(go({ host: HOST, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }).ok).toBe(false)
  })

  it('an OPTIONS preflight passes when the route for Access-Control-Request-Method and path opted out; otherwise refused', () => {
    const options = { allowedHosts: [], front: undefined, isOpen: (method: string, path: string) => method === 'POST' && path === '/hook' }
    const call = (headers: Record<string, string>) => checkRequestPolicy(
      { method: 'OPTIONS', pathname: '/hook', header: name => headers[name], connection: { remoteAddress: '192.168.1.9', localPort: PORT } },
      options,
    )
    const preflight = { host: 'evil.example', origin: 'https://partner.example', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors', 'access-control-request-method': 'POST' }
    expect(call(preflight).ok).toBe(true)
    expect(call({ ...preflight, 'access-control-request-method': 'get' }).ok).toBe(false)
    expect(call({ ...preflight, 'access-control-request-method': undefined as unknown as string }).ok).toBe(false)
    expect(checkRequestPolicy(
      { method: 'OPTIONS', pathname: '/closed', header: name => ({ ...preflight, host: '127.0.0.1:43120' }[name as keyof typeof preflight]), connection: LOCAL },
      options,
    ).ok).toBe(false)
  })

  it('refuses a hosted request when the public origin and trusted proxy are not set (fail closed)', () => {
    const front = undefined
    const result = checkRequestPolicy(
      { method: 'GET', pathname: '/', header: name => (name === 'host' ? 'box.example.test' : undefined), connection: { remoteAddress: '10.200.0.1', localPort: PORT } },
      { allowedHosts: [], front },
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain('ACRYL_ALLOWED_HOSTS')
  })

  it('the visitor listener accepts only its public origin (or its own loopback port) and the same navigation and Origin rules', () => {
    const visitor = (publicOrigin: string | undefined): ConnectionInfo => ({ remoteAddress: 'visitor', localPort: PORT, visitor: true, ...(publicOrigin === undefined ? {} : { publicOrigin }) })
    const askVisitor = (connection: ConnectionInfo, headers: Record<string, string>, method = 'GET') => {
      const clean: Record<string, string> = {}
      for (const [key, value] of Object.entries(headers)) clean[key.toLowerCase()] = value
      return checkRequestPolicy({ method, pathname: '/', header: name => clean[name], connection }, { allowedHosts: [], front: undefined })
    }
    const PUBLIC = 'https://crm.example.test'
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test' }).ok).toBe(true)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test' }, 'POST').ok).toBe(true)
    expect(askVisitor(visitor(PUBLIC), { host: 'evil.example' }).ok).toBe(false)
    // The local setting never opens the public listener.
    expect(checkRequestPolicy(
      { method: 'GET', pathname: '/', header: name => (name === 'host' ? 'mybox.local:8080' : undefined), connection: visitor(PUBLIC) },
      { allowedHosts: ['mybox.local:8080'], front: undefined },
    ).ok).toBe(false)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', origin: PUBLIC }, 'POST').ok).toBe(true)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', origin: 'https://evil.example' }, 'POST').ok).toBe(false)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', origin: 'null' }, 'POST').ok).toBe(false)
    // Cross-site top-level GET navigation (a clicked link) and a same-origin form work; a frame, image and fetch do not.
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }).ok).toBe(true)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' }).ok).toBe(false)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' }).ok).toBe(false)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'cors' }).ok).toBe(false)
    expect(askVisitor(visitor(PUBLIC), { host: 'crm.example.test', origin: 'https://evil.example' }, 'GET').ok).toBe(true)
    // A cross-site WebSocket handshake with a foreign Origin is refused.
    const clean = { host: 'crm.example.test', origin: 'https://evil.example' }
    expect(checkRequestPolicy({ method: 'GET', pathname: '/', header: n => clean[n as keyof typeof clean], connection: visitor(PUBLIC), upgrade: true }, { allowedHosts: [], front: undefined }).ok).toBe(false)
    // Without a public origin only the listener's own loopback port is accepted.
    expect(askVisitor(visitor(undefined), { host: `127.0.0.1:${String(PORT)}` }).ok).toBe(true)
    expect(askVisitor(visitor(undefined), { host: 'evil.example' }).ok).toBe(false)
  })

  it('a route that opted out with a reason is allowed; an empty reason is an error at registration', async () => {
    expect(decide({ headers: { host: 'evil.example' }, isOpen: () => true }).ok).toBe(true)
    const ctx = new (await import('@deepseek-ai/cordis')).Context()
    try {
      await ctx.plugin({ name: routerName, apply: routerApply })
      const router = ctx.router as Router
      const app = new Acryl().post('/webhook', c => c.text('hook'))
      expect(() => router.route('/', app, { open: [{ method: 'POST', path: '/webhook', reason: '  ' }] })).toThrow(/needs a reason/u)
      expect(() => router.route('/', app, { open: [{ method: 'POST', path: '/missing', reason: 'a partner posts here' }] })).toThrow(/does not serve/u)
      router.route('/', app, { open: [{ method: 'POST', path: '/webhook', reason: 'a partner posts here' }] })
      expect(router.isOpenRoute('POST', '/webhook')).toBe(true)
      expect(router.isOpenRoute('GET', '/webhook')).toBe(false)
      router.route('/app', new Acryl().post('/hooks/:id', c => c.text('id')), { open: [{ method: 'POST', path: '/hooks/:id', reason: 'partner' }] })
      expect(router.isOpenRoute('POST', '/app/hooks/42')).toBe(true)
      expect(router.isOpenRoute('POST', '/app/hooks')).toBe(false)
      // Open GET /:name does not open a closed GET /admin, nor an encoded or dot-segment path; HEAD follows the open GET.
      expect(router.isOpenRoute('HEAD', '/app/hooks/42')).toBe(false)
      const pages = new Acryl().get('/:name', c => c.text('param')).get('/admin', c => c.text('admin'))
      router.route('/', pages, { open: [{ method: 'GET', path: '/:name', reason: 'partner' }] })
      expect(router.isOpenRoute('GET', '/anything')).toBe(true)
      expect(router.isOpenRoute('HEAD', '/anything')).toBe(true)
      expect(router.isOpenRoute('GET', '/admin')).toBe(false)
      expect(router.isOpenRoute('GET', '/other')).toBe(true)
      expect(router.isOpenRoute('GET', '/%61dmin')).toBe(false)
      expect(router.isOpenRoute('GET', '/..%2fadmin')).toBe(false)
      expect(router.isOpenRoute('GET', '/a/../admin')).toBe(false)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('answers a browser with a readable page and an API client with JSON', () => {
    const refusal = decide({ headers: { host: 'evil.example' } })
    if (refusal.ok) throw new Error('expected a refusal')
    const page = policyRefusalResponse(refusal, name => (name === 'accept' ? 'text/html' : undefined))
    expect(page.status).toBe(403)
    expect(page.headers.get('content-type')).toContain('text/html')
    return page.text().then((html) => {
      expect(html).toContain('Request refused')
      expect(html).toContain('ACRYL_ALLOWED_HOSTS')
      const json = policyRefusalResponse(refusal, () => undefined)
      expect(json.headers.get('content-type')).toContain('application/json')
      return json.json().then((body) => {
        expect(body).toMatchObject({ code: 'host' })
        expect((body as { error: string }).error).toContain('ACRYL_ALLOWED_HOSTS')
      })
    })
  })
})
