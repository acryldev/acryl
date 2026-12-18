import { createHmac, randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import { type CallEnvelope, signCall } from '../src/call-signature.ts'

export const BOX = '11111111-1111-4111-8111-111111111111'
export const OTHER = '22222222-2222-4222-8222-222222222222'
export const TOKEN = `wbx_box_${BOX}_${'A'.repeat(43)}`
export const SECRET = Buffer.from('a-test-secret-of-some-length')

export type Seen = { path: string; authorization: string | undefined; body: any }

/** A stand-in for the platform's endpoints: records every request, answers from `reply`, which a test sets per case. */
export async function fakeBroker() {
  const seen: Seen[] = []
  const state: { reply: (request: Seen) => { status?: number; body?: unknown; sse?: boolean; delayMs?: number } } = {
    reply: () => ({ status: 500, body: { error: 'no reply set' } }),
  }
  const server: Server = createServer(async (req: IncomingMessage, res) => {
    let text = ''
    for await (const chunk of req) text += chunk
    const request: Seen = { path: req.url ?? '', authorization: req.headers.authorization, body: text ? JSON.parse(text) : null }
    seen.push(request)
    const answer = state.reply(request)
    if (answer.delayMs) await new Promise((r) => setTimeout(r, answer.delayMs))
    if (res.destroyed) return
    const payload = JSON.stringify(answer.body ?? {})
    if (answer.sse) res.writeHead(answer.status ?? 200, { 'content-type': 'text/event-stream' }).end(`event: message\ndata: ${payload}\n\n`)
    else res.writeHead(answer.status ?? 200, { 'content-type': 'application/json' }).end(payload)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  return {
    url: `http://127.0.0.1:${port}/api/boxes`,
    seen,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

/** A tools/call result as the broker's MCP endpoint answers it. */
export const toolResult = (id: number, result: Record<string, unknown>) => ({ jsonrpc: '2.0', id, result })
export const said = (text: string) => ({ isError: true, content: [{ type: 'text', text }] })
export const gave = (data: Record<string, unknown>) => ({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data })

/** The headers the platform signs an event delivery with (Standard Webhooks). */
export function signed(body: string, secret = SECRET, timestamp = Math.floor(Date.now() / 1000)) {
  const id = `msg_${Math.random().toString(16).slice(2)}`
  const signature = createHmac('sha256', secret).update(`${id}.${timestamp}.${body}`).digest('base64')
  return { 'webhook-id': id, 'webhook-timestamp': String(timestamp), 'webhook-signature': `v1,${signature}` }
}

/** The headers the platform signs an operation call with (spec 001 TD-013), plus the envelope headers. */
export function signedCall(
  path: string,
  body: string,
  envelope: CallEnvelope,
  options: { secret?: Buffer; timestamp?: number; callId?: string; method?: string } = {},
) {
  const signature = signCall({
    secret: options.secret ?? SECRET,
    callId: options.callId ?? `call-${randomUUID()}`,
    timestamp: options.timestamp ?? Math.floor(Date.now() / 1000),
    method: options.method ?? 'POST',
    path,
    body,
    envelope,
  })
  return {
    'webboxes-org': envelope.org,
    ...(envelope.callerBox ? { 'webboxes-caller-box': envelope.callerBox } : {}),
    ...(envelope.person ? { 'webboxes-person': envelope.person } : {}),
    ...(envelope.rule ? { 'webboxes-rule': envelope.rule } : {}),
    ...signature,
  }
}
