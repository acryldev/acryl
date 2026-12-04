import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Caller, CloudEvent, EventHandler, OperationHandler } from './types.ts'

/** Where the platform (and the local provider) reach a box. Operations default to `/operations/<name>` in the manifest; the event path is declared once, as this. */
export const OPERATIONS_PREFIX = '/operations/'
export const EVENTS_PATH = '/webboxes/events'
export const AGENT_PATH = '/webboxes/agent'

export const isKitPath = (pathname: string) =>
  pathname.startsWith(OPERATIONS_PREFIX) || pathname === EVENTS_PATH || pathname === AGENT_PATH

const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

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
 * signature; the local one has nothing to check on a loopback). `agent` answers a message locally, standing in for the box's own agent.
 */
export function createReceiver(options: {
  verify: ((headers: Headers, body: string) => boolean) | null
  agent?: ((message: string, from: string | undefined) => string | Promise<string>) | undefined
}): Receiver {
  const operations = new Map<string, OperationHandler>()
  const events = new Map<string, Set<EventHandler>>()

  async function handle(request: Request): Promise<Response | null> {
    const { pathname } = new URL(request.url)
    if (!isKitPath(pathname)) return null
    if (request.method !== 'POST') return json(405, { error: 'POST only' })

    // only the platform's broker (and the local provider) set this header; a request without it did not come through them
    if (pathname !== EVENTS_PATH && !request.headers.get('webboxes-org')) return json(404, { error: 'no such operation' })

    const body = await request.text()

    if (pathname === EVENTS_PATH) {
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

    if (pathname === AGENT_PATH) {
      if (!options.agent) return json(404, { error: 'This box has no agent here.' })
      const { message, from } = JSON.parse(body || '{}') as { message?: string; from?: string }
      return json(200, { text: await options.agent(String(message ?? ''), from) })
    }

    const handler = operations.get(decodeURIComponent(pathname.slice(OPERATIONS_PREFIX.length)))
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
