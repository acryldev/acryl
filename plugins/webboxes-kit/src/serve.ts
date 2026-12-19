import { createHmac, timingSafeEqual } from 'node:crypto'
import { CALL_WINDOW_SECONDS, type CallEnvelope, verifyCall } from './call-signature.ts'
import type { Caller, CloudEvent, EventHandler, OperationHandler } from './types.ts'

/** Where the platform (and the local provider) reach a box. Operations default to `/operations/<name>` in the manifest; the event path is declared once, as this. */
export const OPERATIONS_PREFIX = '/operations/'
export const EVENTS_PATH = '/webboxes/events'
export const AGENT_PATH = '/webboxes/agent'

/** The kit routes under a mount prefix (ACRYL's frame serves an app at `/app`, another host may mount it elsewhere) and at the root. */
export type KitRoute =
  | { readonly kind: 'operations'; readonly name: string; readonly mount: string }
  | { readonly kind: 'events'; readonly mount: string }
  | { readonly kind: 'agent'; readonly mount: string }

function validMount(prefix: string): boolean {
  if (prefix === '') return true
  if (!prefix.startsWith('/')) return false
  return prefix.slice(1).split('/').every(part => part !== '' && part !== '.' && part !== '..')
}

/** The kit route a request path belongs to, with the mount prefix the app really runs under (empty at the root). */
export function kitRoute(pathname: string): KitRoute | undefined {
  const at = pathname.indexOf(OPERATIONS_PREFIX)
  if (at !== -1) {
    const mount = pathname.slice(0, at)
    if (validMount(mount)) {
      const name = pathname.slice(at + OPERATIONS_PREFIX.length)
      try {
        return { kind: 'operations', name: decodeURIComponent(name), mount }
      } catch {
        return { kind: 'operations', name, mount }
      }
    }
  }
  for (const [tail, kind] of [[EVENTS_PATH, 'events'], [AGENT_PATH, 'agent']] as const) {
    if (!pathname.endsWith(tail)) continue
    const mount = pathname.slice(0, -tail.length)
    if (validMount(mount)) return { kind, mount }
  }
  return undefined
}

export const isKitPath = (pathname: string) => kitRoute(pathname) !== undefined

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

/** The one answer to a refused operation call: no reason, no echo of the headers, whatever verifyCall found. */
const CALL_REFUSED = { error: 'The call is not signed by the platform.' }

/** The caller a verified call is handed to: the envelope verifyCall returned, plus the trace id the broker passed. */
function callerOf(envelope: CallEnvelope, traceparent: string | null): Caller {
  return {
    org: envelope.org,
    ...(envelope.callerBox ? { box: envelope.callerBox } : {}),
    ...(envelope.person ? { person: envelope.person } : {}),
    ...(envelope.rule ? { rule: envelope.rule } : {}),
    ...(traceparent ? { traceparent } : {}),
  }
}

const TOLERANCE_SECONDS = 300

/** Standard Webhooks: `v1,<base64 HMAC-SHA256 of "id.timestamp.body">`, one or more space-separated, a timestamp within five minutes. */
export function verifiesDelivery(secret: Buffer, headers: Headers, body: string, nowMs = Date.now()): boolean {
  const id = headers.get('webhook-id')
  const timestamp = headers.get('webhook-timestamp')
  const presented = headers.get('webhook-signature')
  if (!id || !timestamp || !presented || secret.length === 0) return false
  if (!/^\d+$/.test(timestamp) || Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false

  const expected = createHmac('sha256', secret).update(`${id}.${timestamp}.${body}`).digest()
  return presented.split(' ').some((candidate) => {
    const [version, signature] = candidate.split(',')
    if (version !== 'v1' || !signature) return false
    const given = Buffer.from(signature, 'base64')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

export type Receiver = {
  operations: Map<string, OperationHandler>
  events: Map<string, Set<EventHandler>>
  handle(request: Request): Promise<Response | null>
}

/**
 * What a box serves, the same for both providers. `verify` decides whether an event delivery is genuine (the platform provider checks the
 * signature; the local one has nothing to check on a loopback). `verifyCalls` is the platform provider's base64 `WEBBOXES_WEBHOOK_SECRET` for
 * signed broker calls; the local provider has no signatures and leaves it unset. `agent` answers a message locally, standing in for the box's own agent.
 */
export function createReceiver(options: {
  verify: ((headers: Headers, body: string) => boolean) | null
  verifyCalls?: { secret: string } | null
  agent?: ((message: string, from: string | undefined) => string | Promise<string>) | undefined
}): Receiver {
  const operations = new Map<string, OperationHandler>()
  const events = new Map<string, Set<EventHandler>>()
  const verifyCalls = options.verifyCalls ?? null
  // call ids accepted inside the replay window, remembered only after a call verified
  const acceptedCalls = new Map<string, number>()
  const seenAt = (now: number) => {
    const prune = () => {
      for (const [id, at] of acceptedCalls) if (now - at > CALL_WINDOW_SECONDS) acceptedCalls.delete(id)
    }
    return {
      has: (id: string) => {
        prune()
        return acceptedCalls.has(id)
      },
      add: (id: string) => {
        prune()
        acceptedCalls.set(id, now)
      },
    }
  }

  async function handle(request: Request): Promise<Response | null> {
    const { pathname } = new URL(request.url)
    const route = kitRoute(pathname)
    if (route === undefined) return null
    if (request.method !== 'POST') return json(405, { error: 'POST only' })
    const body = await request.text()

    if (route.kind === 'events') {
      if (options.verify && !options.verify(request.headers, body)) return json(401, { error: 'The delivery is not signed by the platform.' })
      let event: CloudEvent
      try {
        event = JSON.parse(body) as CloudEvent
      } catch {
        return json(400, { error: 'The delivery is not JSON.' })
      }
      const handlers = events.get(event?.type)
      if (!handlers?.size) return json(404, { error: `This box does not listen for ${String(event?.type)}.` })
      for (const handler of handlers) await handler(event)
      return json(200, { ok: true })
    }

    if (route.kind === 'agent') {
      // the local provider only: the platform's broker reaches a box's agent over A2A, never this route
      if (verifyCalls !== null) return json(404, { error: 'This box has no agent here.' })
      // only the platform's broker (and the local provider) set this header; a request without it did not come through them
      if (!request.headers.get('webboxes-org')) return json(404, { error: 'no such operation' })
      if (!options.agent) return json(404, { error: 'This box has no agent here.' })
      const { message, from } = JSON.parse(body || '{}') as { message?: string; from?: string }
      return json(200, { text: await options.agent(String(message ?? ''), from) })
    }

    if (verifyCalls !== null) {
      // platform provider: verify the broker's signature before an operation handler runs; the flag is read per request for this release only
      const now = Math.floor(Date.now() / 1000)
      const headers: Record<string, string> = {}
      request.headers.forEach((value, key) => {
        headers[key] = value
      })
      const seen = seenAt(now)
      const verifyAt = (path: string) => verifyCall({
        secret: verifyCalls.secret,
        headers,
        method: request.method,
        path,
        body,
        now,
        seen,
        allowUnsigned: process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS === '1',
      })
      let verified = verifyAt(pathname)
      // A signed call may name the mount-prefixed path or the operation path without the mount; either way it is the same route.
      if (!verified.ok && verified.reason === 'bad_signature' && route.mount !== '') verified = verifyAt(pathname.slice(route.mount.length))
      if (!verified.ok) {
        console.warn(`webboxes-kit: an operation call was refused (${verified.reason})`)
        return json(401, CALL_REFUSED)
      }
      const handler = operations.get(route.name)
      if (!handler) return json(404, { error: 'no such operation' })
      const output = await handler(body ? JSON.parse(body) : {}, callerOf(verified.envelope, request.headers.get('traceparent')))
      return json(200, output === undefined ? {} : output)
    }

    // the local provider has no signatures: only the platform's broker (and the local provider) set this header, so a request without it did not come through them
    if (!request.headers.get('webboxes-org')) return json(404, { error: 'no such operation' })
    const handler = operations.get(route.name)
    if (!handler) return json(404, { error: 'no such operation' })
    const { headers } = request
    const caller: Caller = {
      org: headers.get('webboxes-org') ?? '',
      ...(headers.get('webboxes-caller-box') ? { box: headers.get('webboxes-caller-box') as string } : {}),
      ...(headers.get('webboxes-person') ? { person: headers.get('webboxes-person') as string } : {}),
      ...(headers.get('webboxes-rule') ? { rule: headers.get('webboxes-rule') as string } : {}),
      ...(headers.get('traceparent') ? { traceparent: headers.get('traceparent') as string } : {}),
    }
    const output = await handler(body ? JSON.parse(body) : {}, caller)
    return json(200, output === undefined ? {} : output)
  }

  return {
    operations,
    events,
    handle: async (request) => {
      try {
        return await handle(request)
      } catch (error) {
        // a handler that throws is a failed delivery or call: the platform retries events, and tells the caller of an operation
        return json(500, { error: error instanceof Error ? error.message : 'The handler failed.' })
      }
    },
  }
}

/** Adds `handler` under `key` and returns the function that removes it. */
export function addHandler<H>(map: Map<string, Set<H>>, key: string, handler: H): () => void {
  const set = map.get(key) ?? new Set<H>()
  map.set(key, set.add(handler))
  return () => {
    set.delete(handler)
    if (!set.size) map.delete(key)
  }
}
