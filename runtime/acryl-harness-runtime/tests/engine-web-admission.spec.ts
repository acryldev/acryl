// The acrylWeb provider applies the carrier's own trust and authentication policy (DSH's connection) before ACRYL's private routes see a request.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isSameOriginLoopbackRequest } from 'acryl-loopback-http'
import { describe, expect, it, vi } from 'vitest'
import { provideAcrylWeb } from '../src/engine-web.ts'

const ORIGIN = 'http://127.0.0.1:43120'

function incoming(headers: Record<string, string> = {}): IncomingMessage {
  return { headers: { host: '127.0.0.1:43120', ...headers }, socket: { remoteAddress: '127.0.0.1' } } as unknown as IncomingMessage
}

/** A context with just what `provideAcrylWeb` touches; `connection` undefined models a host without the connection service. */
function setup(connection: { requestRejection: (req: IncomingMessage) => 401 | 403 | undefined } | undefined) {
  const routes: Array<{ handler: (req: IncomingMessage, res: ServerResponse) => unknown }> = []
  const upgrades: Array<{ handler: (req: IncomingMessage, socket: unknown, head: Buffer) => unknown }> = []
  const provided: Record<string, { register: (route: unknown) => unknown, registerUpgrade: (route: unknown) => unknown }> = {}
  const ctx = {
    webServer: {
      host: '127.0.0.1',
      port: 43120,
      register: (route: (typeof routes)[number]) => { routes.push(route); return () => {} },
      registerUpgrade: (route: (typeof upgrades)[number]) => { upgrades.push(route); return () => {} },
    },
    get: (name: string) => name === 'connection' ? connection : undefined,
    effect: (fn: () => unknown) => fn(),
    reflect: { provide: (name: string, value: never) => { provided[name] = value; return () => {} } },
  }
  provideAcrylWeb(ctx as never)
  return { port: provided.acrylWeb!, routes, upgrades }
}

describe('provideAcrylWeb admission', () => {
  it('marks a request the connection admits, so a private route accepts a shell-forwarded request with no browser markers', async () => {
    const { port, routes } = setup({ requestRejection: () => undefined })
    const seen = vi.fn()
    port.register({ kind: 'exact', path: '/api/x', handler: (req: IncomingMessage) => { seen(isSameOriginLoopbackRequest(req, ORIGIN, true)) } })
    await routes[0]!.handler(incoming(), {} as ServerResponse)
    expect(seen).toHaveBeenCalledWith(true)
  })

  it('leaves a request the connection rejects to the route own strict check', async () => {
    const { port, routes } = setup({ requestRejection: () => 401 })
    const seen = vi.fn()
    port.register({ kind: 'exact', path: '/api/x', handler: (req: IncomingMessage) => { seen(isSameOriginLoopbackRequest(req, ORIGIN, true)) } })
    await routes[0]!.handler(incoming(), {} as ServerResponse)
    expect(seen).toHaveBeenCalledWith(false)
  })

  it('applies the same admission to an upgrade', async () => {
    const { port, upgrades } = setup({ requestRejection: () => undefined })
    const seen = vi.fn()
    port.registerUpgrade({ path: '/api/ws', handler: (req: IncomingMessage) => { seen(isSameOriginLoopbackRequest(req, ORIGIN, true)) } })
    await upgrades[0]!.handler(incoming(), {}, Buffer.alloc(0))
    expect(seen).toHaveBeenCalledWith(true)
  })

  it('keeps the strict check when the host has no connection service', async () => {
    const { port, routes } = setup(undefined)
    const seen = vi.fn()
    port.register({ kind: 'exact', path: '/api/x', handler: (req: IncomingMessage) => { seen(isSameOriginLoopbackRequest(req, ORIGIN, true)) } })
    await routes[0]!.handler(incoming({ origin: ORIGIN }), {} as ServerResponse)
    await routes[0]!.handler(incoming(), {} as ServerResponse)
    expect(seen.mock.calls).toEqual([[true], [false]])
  })
})
