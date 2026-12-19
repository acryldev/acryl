import { exchange, jsonOf, sleep } from './http.ts'
import { platformMay } from './permissions.ts'
import { addHandler, createReceiver, verifiesDelivery } from './serve.ts'
import { type AgentReply, type AskOptions, type CallOptions, type Kit, KitError } from './types.ts'

/** What a box on webboxes.ai is given: the broker's address, its own credential, and the secret the platform signs event deliveries to it with. */
export type PlatformEnv = {
  brokerUrl: string
  boxToken: string
  /** WEBBOX_ID: the box's id; when absent, the id carried by its box credential is used. */
  boxId?: string | undefined
  webhookSecret?: string | undefined
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const NAMES_TTL_MS = 60_000
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The platform's refusal to a call, turned into plain words. The platform's own sentence stays in `detail`. */
function refusal(text: string, operation: string): KitError {
  if (/^No rule lets this box call /.test(text))
    return new KitError('refused', `No rule lets this box call ${operation}. Ask a project admin to approve it.`, text)
  if (/does not offer/.test(text)) return new KitError('not_found', text)
  if (/does not fit/.test(text)) return new KitError('bad_input', text)
  if (/does not allow|not within this token/.test(text)) return new KitError('refused', text)
  return new KitError('failed', text)
}

/** A non-2xx answer of the platform, turned into a KitError. */
function failure(status: number, text: string, what: string): KitError {
  let said = ''
  try {
    const body: unknown = JSON.parse(text)
    said = isRecord(body) && typeof body.error === 'string' ? body.error : ''
  } catch {
    said = ''
  }
  if (status === 401) return new KitError('unauthorized', `The platform did not accept this box's credential for ${what}. Is WEBBOXES_BOX_TOKEN this box's own?`, said)
  if (status === 404) return new KitError('not_found', `${what} was not found from this box. It may be missing, or in another organization.`, said)
  if (status === 429) return new KitError('rate_limited', `This box is calling the platform too often. ${said}`.trim(), said)
  if (status === 503) return new KitError('unavailable', 'The platform cannot take this now.', said)
  if (status === 400 && /does not offer/.test(said)) return new KitError('refused', said)
  if (status === 400 || status === 413) return new KitError('bad_input', said || `The platform did not accept the request for ${what}.`)
  return new KitError('failed', said || `The platform answered ${status} for ${what}.`)
}

export function platformKit(env: PlatformEnv, fetchImpl: typeof fetch = fetch): Kit {
  const broker = env.brokerUrl.replace(/\/+$/, '')
  const tokenId = /^wbx_box_([0-9a-f-]{36})_/.exec(env.boxToken)?.[1]
  if (!tokenId) throw new KitError('unauthorized', 'WEBBOXES_BOX_TOKEN is not a box credential. A box is given one when it is made.')
  const ownId = env.boxId ?? tokenId

  const secret = Buffer.from(env.webhookSecret ?? '', 'base64')
  const receiver = createReceiver({
    verify: (headers, body) => verifiesDelivery(secret, headers, body),
    verifyCalls: { secret: env.webhookSecret ?? '' },
  })
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${env.boxToken}` }
  let rpcId = 0
  let names: { at: number; byName: Map<string, string> } | undefined

  async function post(path: string, body: unknown, options: CallOptions | undefined, what: string) {
    const answer = await exchange(fetchImpl, `${broker}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) }, options, what)
    if (answer.status < 200 || answer.status >= 300) throw failure(answer.status, answer.text, what)
    return jsonOf(answer.type, answer.text)
  }

  /** One MCP `tools/call` at a box's broker endpoint; resolves the tool's result. */
  async function tool(boxId: string, name: string, args: unknown, options: CallOptions | undefined, what: string) {
    const message = await post(`${boxId}/mcp`, { jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }, options, what)
    if (!isRecord(message)) throw new KitError('failed', `The platform's answer for ${what} could not be read.`)
    if (isRecord(message.error)) throw new KitError('failed', String(message.error.message ?? `The platform could not run ${what}.`))
    const result = message.result
    if (!isRecord(result)) throw new KitError('failed', `The platform's answer for ${what} could not be read.`)
    const content = Array.isArray(result.content) ? result.content : []
    const text = content.map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : '')).join('')
    if (result.isError === true) throw refusal(text, name)
    if (result.structuredContent !== undefined) return result.structuredContent
    try {
      return JSON.parse(text) as unknown
    } catch {
      return text
    }
  }

  /** A box id as it is, or a name looked up among the boxes this box may reach. */
  async function resolve(box: string, options: CallOptions | undefined): Promise<string> {
    if (UUID.test(box)) return box
    const find = () => names?.byName.get(box)
    if (!names || Date.now() - names.at > NAMES_TTL_MS || !find()) {
      const answer = await tool(ownId as string, 'boxes_capabilities', {}, options, 'the list of boxes')
      const boxes = isRecord(answer) && Array.isArray(answer.boxes) ? answer.boxes : []
      names = {
        at: Date.now(),
        byName: new Map(boxes.flatMap((b) => (isRecord(b) && typeof b.name === 'string' && typeof b.box_id === 'string' ? [[b.name, b.box_id] as const] : []))),
      }
    }
    const id = find()
    if (!id) throw new KitError('not_found', `No box named ${box} is reachable from this box. Check the name, or ask a project admin to approve a rule that reaches it.`)
    return id
  }

  const textOf = (parts: unknown) =>
    Array.isArray(parts) ? parts.map((p) => (isRecord(p) && typeof p.text === 'string' ? p.text : '')).join('\n').trim() : ''

  /** The A2A task of a JSON-RPC answer: its state, its result text (or its last status message), its ids. */
  function taskOf(message: unknown, what: string) {
    if (!isRecord(message)) throw new KitError('failed', `The answer of ${what} could not be read.`)
    if (isRecord(message.error)) throw new KitError('refused', String(message.error.message ?? `${what} was refused.`))
    const task = message.result
    if (!isRecord(task) || !isRecord(task.status) || typeof task.id !== 'string') throw new KitError('failed', `The answer of ${what} could not be read.`)
    const artifacts = Array.isArray(task.artifacts) ? task.artifacts : []
    const status = task.status
    return {
      id: task.id,
      state: String(status.state),
      text: textOf(isRecord(artifacts[0]) ? artifacts[0].parts : undefined) || textOf(isRecord(status.message) ? status.message.parts : undefined),
      contextId: typeof task.contextId === 'string' ? task.contextId : undefined,
    }
  }

  async function ask(box: string, message: string, options: AskOptions = {}): Promise<AgentReply> {
    const what = `the agent of ${box}`
    const id = await resolve(box, options)
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 120_000)
    const limits: CallOptions = { signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout, timeoutMs: 60_000 }
    let currentTaskId: string | undefined
    const rpc = async (method: string, params: unknown) => {
      try {
        return await post(`${id}/a2a`, { jsonrpc: '2.0', id: ++rpcId, method, params }, limits, what)
      } catch (error) {
        // the overall timeout fired during this request: exchange saw its signal aborted, but the caller asked for a timeout, not a cancellation
        if (timeout.aborted && options.signal?.aborted !== true)
          throw new KitError('timeout', `${what} did not finish in time.${currentTaskId ? ` Its task ${currentTaskId} may still be running.` : ''}`)
        throw error
      }
    }
    let task = taskOf(
      await rpc('message/send', {
        message: { kind: 'message', role: 'user', messageId: crypto.randomUUID(), parts: [{ kind: 'text', text: message }], ...(options.contextId ? { contextId: options.contextId } : {}) },
        configuration: { blocking: true },
      }),
      what,
    )
    currentTaskId = task.id
    // a blocking send waits a while on the platform; a longer task is looked at again until it ends or the time is up
    while (task.state === 'submitted' || task.state === 'working') {
      await sleep(options.pollMs ?? 1000, limits.signal).catch(() => {
        throw options.signal?.aborted
          ? new KitError('aborted', `The call to ${what} was cancelled.`)
          : new KitError('timeout', `${what} did not finish in time. Its task ${task.id} may still be running.`)
      })
      task = taskOf(await rpc('tasks/get', { id: task.id }), what)
    }
    if (task.state === 'failed' || task.state === 'canceled') throw new KitError('failed', task.text || `${what} ${task.state === 'failed' ? 'could not do this' : 'was cancelled'}.`)
    return { taskId: task.id, state: task.state === 'input-required' ? 'input-required' : 'completed', text: task.text, contextId: task.contextId }
  }

  return {
    provider: 'platform',
    boxes: {
      call: async <Output = unknown>(box: string, operation: string, input: unknown = {}, options?: CallOptions) =>
        (await tool(await resolve(box, options), operation, input, options, `${operation} of ${box}`)) as Output,
      offer: (operation, handler) => {
        receiver.operations.set(operation, handler)
        return () => void (receiver.operations.get(operation) === handler && receiver.operations.delete(operation))
      },
    },
    events: {
      publish: async (type, data = {}, options) => {
        const answer = await post(`${ownId}/events`, { type, data }, options, `publishing ${type}`)
        return { attempted: isRecord(answer) && typeof answer.attempted === 'number' ? answer.attempted : 0 }
      },
      on: (type, handler) => addHandler(receiver.events, type, handler),
    },
    agents: { ask },
    permissions: {
      may: (source, permission) => platformMay(fetchImpl, broker, ownId, env.boxToken, source, permission),
    },
    handle: receiver.handle,
    close: async () => {},
  }
}
