import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { KitError, platformKit, type Kit } from '../src/index.ts'
import { BOX, fakeBroker, gave, OTHER, said, SECRET, signed, signedCall, TOKEN, toolResult } from './fake-broker.ts'

let broker: Awaited<ReturnType<typeof fakeBroker>>
let kit: Kit
const env = () => ({ brokerUrl: broker.url, boxToken: TOKEN, webhookSecret: SECRET.toString('base64') })

beforeEach(async () => {
  broker = await fakeBroker()
  kit = platformKit(env())
})
afterEach(async () => {
  await broker.close()
})

const rejection = async (work: Promise<unknown>) => {
  try {
    await work
  } catch (error) {
    return error as KitError
  }
  throw new Error('expected the call to fail')
}

describe('boxes.call', () => {
  it('posts a tools/call to the target box with the box credential and answers the structured result', async () => {
    broker.state.reply = (r) => ({ body: toolResult(r.body.id, gave({ id: 'e1', total: 12 })) })
    const answer = await kit.boxes.call(OTHER, 'accounting.expense.add', { amount: 12 })
    expect(answer).toEqual({ id: 'e1', total: 12 })
    expect(broker.seen).toHaveLength(1)
    expect(broker.seen[0]).toMatchObject({
      path: `/api/boxes/${OTHER}/mcp`,
      authorization: `Bearer ${TOKEN}`,
      body: { jsonrpc: '2.0', method: 'tools/call', params: { name: 'accounting.expense.add', arguments: { amount: 12 } } },
    })
  })

  it('reads an SSE answer as well as a JSON one', async () => {
    broker.state.reply = (r) => ({ sse: true, body: toolResult(r.body.id, gave({ ok: true })) })
    expect(await kit.boxes.call(OTHER, 'a.b')).toEqual({ ok: true })
  })

  it('answers plain text when the operation returns text', async () => {
    broker.state.reply = (r) => ({ body: toolResult(r.body.id, { content: [{ type: 'text', text: 'done' }] }) })
    expect(await kit.boxes.call(OTHER, 'a.b')).toBe('done')
  })

  it('says in plain words that no rule lets the box call', async () => {
    broker.state.reply = (r) => ({
      body: toolResult(r.body.id, said('No rule lets this box call accounting.expense.add of box accounting. A rule needs proposing (box_rule_propose) and a project admin\'s approval.')),
    })
    const error = await rejection(kit.boxes.call(OTHER, 'accounting.expense.add', {}))
    expect(error).toBeInstanceOf(KitError)
    expect(error.code).toBe('refused')
    expect(error.message).toBe('No rule lets this box call accounting.expense.add. Ask a project admin to approve it.')
    expect(error.detail).toContain('box_rule_propose')
  })

  it('tells an operation that is not offered, and input that does not fit, apart', async () => {
    broker.state.reply = (r) => ({ body: toolResult(r.body.id, said('Box accounting does not offer x.y.')) })
    expect((await rejection(kit.boxes.call(OTHER, 'x.y'))).code).toBe('not_found')
    broker.state.reply = (r) => ({ body: toolResult(r.body.id, said('The input does not fit what x.y declares: n is required')) })
    expect((await rejection(kit.boxes.call(OTHER, 'x.y'))).code).toBe('bad_input')
  })

  it.each([
    [401, 'unauthorized'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [503, 'unavailable'],
  ])('maps HTTP %i to %s', async (status, code) => {
    broker.state.reply = () => ({ status, body: { error: 'x' } })
    expect((await rejection(kit.boxes.call(OTHER, 'a.b'))).code).toBe(code)
  })

  it('looks a box name up among the boxes this box may reach, once', async () => {
    broker.state.reply = (r) =>
      r.path.startsWith(`/api/boxes/${BOX}/`)
        ? { body: toolResult(r.body.id, gave({ boxes: [{ box_id: OTHER, name: 'accounting', operations: [] }] })) }
        : { body: toolResult(r.body.id, gave({ ok: true })) }
    await kit.boxes.call('accounting', 'a.b')
    await kit.boxes.call('accounting', 'a.b')
    expect(broker.seen.map((s) => [s.path, s.body.params.name])).toEqual([
      [`/api/boxes/${BOX}/mcp`, 'boxes_capabilities'],
      [`/api/boxes/${OTHER}/mcp`, 'a.b'],
      [`/api/boxes/${OTHER}/mcp`, 'a.b'],
    ])
  })

  it('says so when a name is not among the reachable boxes', async () => {
    broker.state.reply = (r) => ({ body: toolResult(r.body.id, gave({ boxes: [] })) })
    const error = await rejection(kit.boxes.call('nothing', 'a.b'))
    expect(error.code).toBe('not_found')
    expect(error.message).toMatch(/No box named nothing is reachable/)
  })

  it('gives up after the timeout, and stops when the signal aborts', async () => {
    broker.state.reply = (r) => ({ delayMs: 500, body: toolResult(r.body.id, gave({})) })
    expect((await rejection(kit.boxes.call(OTHER, 'a.b', {}, { timeoutMs: 50 }))).code).toBe('timeout')
    const controller = new AbortController()
    const pending = rejection(kit.boxes.call(OTHER, 'a.b', {}, { signal: controller.signal }))
    setTimeout(() => controller.abort(), 20)
    expect((await pending).code).toBe('aborted')
  })

  it('says the platform is unreachable when nothing listens', async () => {
    await broker.close()
    expect((await rejection(kit.boxes.call(OTHER, 'a.b'))).code).toBe('unavailable')
    broker = await fakeBroker()
  })
})

describe('events.publish', () => {
  it('posts to the box\'s own events endpoint and answers how many it was tried on', async () => {
    broker.state.reply = () => ({ status: 202, body: { ok: true, attempted: 2 } })
    expect(await kit.events.publish('expense.recorded', { id: 'e1' })).toEqual({ attempted: 2 })
    expect(broker.seen[0]).toMatchObject({ path: `/api/boxes/${BOX}/events`, authorization: `Bearer ${TOKEN}`, body: { type: 'expense.recorded', data: { id: 'e1' } } })
  })

  it('refuses an event the manifest does not offer, in plain words', async () => {
    broker.state.reply = () => ({ status: 400, body: { error: 'This box does not offer the event x.y. Its manifest declares what it offers.' } })
    const error = await rejection(kit.events.publish('x.y'))
    expect(error.code).toBe('refused')
    expect(error.message).toMatch(/does not offer the event x\.y/)
  })
})

describe('events.on', () => {
  const delivery = (type: string, data: unknown = { n: 1 }) => {
    const body = JSON.stringify({ specversion: '1.0', id: 'evt_1', type, source: OTHER, time: '2026-12-04T10:00:00Z', data })
    return { body, headers: { 'content-type': 'application/json', ...signed(body) } }
  }
  const deliver = (body: string, headers: Record<string, string>) => kit.handle(new Request('http://box/webboxes/events', { method: 'POST', body, headers }))

  it('gives a signed delivery to the handler registered for its type', async () => {
    const got: unknown[] = []
    kit.events.on('bill.arrived', (event) => void got.push(event))
    const { body, headers } = delivery('bill.arrived')
    expect((await deliver(body, headers))?.status).toBe(200)
    expect(got).toMatchObject([{ id: 'evt_1', type: 'bill.arrived', source: OTHER, data: { n: 1 } }])
  })

  it('refuses an unsigned or wrongly signed delivery, and never runs the handler', async () => {
    let ran = false
    kit.events.on('bill.arrived', () => void (ran = true))
    const { body } = delivery('bill.arrived')
    expect((await deliver(body, { 'content-type': 'application/json' }))?.status).toBe(401)
    expect((await deliver(body, { ...signed(body, Buffer.from('another-secret-entirely')) }))?.status).toBe(401)
    expect((await deliver(body, { ...signed(body, SECRET, Math.floor(Date.now() / 1000) - 3600) }))?.status).toBe(401)
    expect(ran).toBe(false)
  })

  it('answers 404 for a type nobody listens for, 500 when the handler throws (the platform retries), and stops after off()', async () => {
    const off = kit.events.on('bill.arrived', () => {
      throw new Error('disk full')
    })
    const { body, headers } = delivery('bill.arrived')
    const failed = await deliver(body, headers)
    expect(failed?.status).toBe(500)
    expect(await failed?.json()).toEqual({ error: 'disk full' })
    const other = delivery('nothing.here')
    expect((await deliver(other.body, other.headers))?.status).toBe(404)
    off()
    expect((await deliver(body, headers))?.status).toBe(404)
  })
})

describe('boxes.offer', () => {
  const callIn = (name: string, headers: Record<string, string>, body: string | unknown = { a: 1 }) => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    return kit.handle(new Request(`http://box/operations/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: text }))
  }
  const PATH_ = '/operations/crm.deals.list'
  const TEXT = JSON.stringify({ a: 1 })
  const ENVELOPE = { org: 'org1', callerBox: OTHER, person: 'u1', rule: 'r1' }

  it('accepts a signed call and hands the handler the envelope the verifier returned', async () => {
    kit.boxes.offer('crm.deals.list', (input, caller) => ({ input, caller }))
    const headers = { ...signedCall(PATH_, TEXT, ENVELOPE), traceparent: '00-a-b-01' }
    const answer = await callIn('crm.deals.list', headers, TEXT)
    expect(answer?.status).toBe(200)
    expect(await answer?.json()).toEqual({
      input: { a: 1 },
      caller: { org: 'org1', box: OTHER, person: 'u1', rule: 'r1', traceparent: '00-a-b-01' },
    })
  })

  it('refuses a forged envelope, an old timestamp, a changed body, an unsigned call and a replay with one generic 401, never running the handler', async () => {
    let calls = 0
    kit.boxes.offer('crm.deals.list', () => {
      calls += 1
      return {}
    })
    const good = signedCall(PATH_, TEXT, ENVELOPE)
    const old = signedCall(PATH_, TEXT, ENVELOPE, { timestamp: Math.floor(Date.now() / 1000) - 301 })
    const changedBody = callIn('crm.deals.list', signedCall(PATH_, TEXT, ENVELOPE), JSON.stringify({ a: 2 }))
    const refused = [
      await callIn('crm.deals.list', { ...good, 'webboxes-org': 'org2' }, TEXT),
      await callIn('crm.deals.list', old, TEXT),
      await changedBody,
      await callIn('crm.deals.list', { 'webboxes-org': 'org1', 'webboxes-person': 'u1' }, TEXT),
      await callIn('crm.deals.list', {}, TEXT),
    ]
    expect(refused.map((answer) => answer?.status)).toEqual([401, 401, 401, 401, 401])
    const bodies = await Promise.all(refused.map((answer) => answer?.text()))
    expect(new Set(bodies).size).toBe(1)
    expect(bodies[0]).toBe('{"error":"The call is not signed by the platform."}')
    expect(calls).toBe(0)

    expect((await callIn('crm.deals.list', good, TEXT))?.status).toBe(200)
    expect(calls).toBe(1)
    expect((await callIn('crm.deals.list', good, TEXT))?.status).toBe(401)
    expect(calls).toBe(1)
  })

  it('reads WEBBOXES_ALLOW_UNSIGNED_CALLS at each call: unsigned is accepted only with the flag and all three headers absent', async () => {
    kit.boxes.offer('crm.deals.list', (input, caller) => ({ input, caller }))
    const envelopeOnly = { 'webboxes-org': 'org1', 'webboxes-caller-box': OTHER }
    const previous = process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS
    try {
      delete process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS
      expect((await callIn('crm.deals.list', envelopeOnly, TEXT))?.status).toBe(401)

      process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS = '1'
      const unsigned = await callIn('crm.deals.list', envelopeOnly, TEXT)
      expect(unsigned?.status).toBe(200)
      expect(await unsigned?.json()).toEqual({ input: { a: 1 }, caller: { org: 'org1', box: OTHER } })
      expect((await callIn('crm.deals.list', { ...envelopeOnly, 'webboxes-signature': 'v1,xxx' }, TEXT))?.status).toBe(401)
      expect((await callIn('crm.deals.list', { ...envelopeOnly, 'webboxes-call-id': 'call-1' }, TEXT))?.status).toBe(401)
      expect((await callIn('crm.deals.list', signedCall(PATH_, TEXT, { org: 'org1' }), TEXT))?.status).toBe(200)

      delete process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS
      expect((await callIn('crm.deals.list', envelopeOnly, TEXT))?.status).toBe(401)
    } finally {
      if (previous === undefined) delete process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS
      else process.env.WEBBOXES_ALLOW_UNSIGNED_CALLS = previous
    }
  })

  it('accepts a signed call under the mount prefix the app runs under, and one whose signature names the unprefixed path', async () => {
    kit.boxes.offer('crm.deals.list', (input, caller) => ({ input, caller }))
    for (const mount of ['/app', '/some/nested/mount']) {
      const path = `${mount}${PATH_}`
      const answer = await kit.handle(new Request(`http://box${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...signedCall(path, TEXT, ENVELOPE) },
        body: TEXT,
      }))
      expect(answer?.status, path).toBe(200)
      expect(await answer?.json()).toEqual({ input: { a: 1 }, caller: { org: 'org1', box: OTHER, person: 'u1', rule: 'r1' } })
    }
    const mounted = await kit.handle(new Request(`http://box/app${PATH_}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...signedCall(PATH_, TEXT, ENVELOPE) },
      body: TEXT,
    }))
    expect(mounted?.status).toBe(200)
    const wrong = await kit.handle(new Request(`http://box/app${PATH_}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...signedCall('/app/operations/crm.deals.other', TEXT, ENVELOPE) },
      body: TEXT,
    }))
    expect(wrong?.status).toBe(401)
  })

  it('accepts signed event deliveries under a mount prefix too', async () => {
    const got: unknown[] = []
    kit.events.on('bill.arrived', (event) => void got.push(event))
    const body = JSON.stringify({ specversion: '1.0', id: 'evt_m', type: 'bill.arrived', source: OTHER, time: 'now', data: { n: 2 } })
    const answer = await kit.handle(new Request('http://box/app/webboxes/events', { method: 'POST', body, headers: { 'content-type': 'application/json', ...signed(body) } }))
    expect(answer?.status).toBe(200)
    expect(got).toHaveLength(1)
  })

  it('leaves every other path to the Blend, including non-kit paths under a mount prefix', async () => {
    expect(await kit.handle(new Request('http://box/api/notes'))).toBeNull()
    expect(await kit.handle(new Request('http://box/app/api/notes'))).toBeNull()
    expect(await kit.handle(new Request('http://box/app/notkit'))).toBeNull()
  })
})

describe('/webboxes/agent on the platform provider', () => {
  it('is refused with 404 with a bare envelope header or even valid signed call headers: the platform reaches agents over A2A', async () => {
    const body = JSON.stringify({ message: 'hi', from: 'box-1' })
    const bare = await kit.handle(new Request('http://box/webboxes/agent', { method: 'POST', headers: { 'webboxes-org': 'org1' }, body }))
    expect(bare?.status).toBe(404)
    expect(await bare?.json()).toEqual({ error: 'This box has no agent here.' })
    const signed = await kit.handle(
      new Request('http://box/webboxes/agent', { method: 'POST', headers: signedCall('/webboxes/agent', body, { org: 'org1' }), body }),
    )
    expect(signed?.status).toBe(404)
    expect(await signed?.json()).toEqual({ error: 'This box has no agent here.' })
  })
})

describe('agents.ask', () => {
  const task = (state: string, text = '', id = 'task1') => ({
    jsonrpc: '2.0',
    id: 1,
    result: { kind: 'task', id, contextId: 'ctx1', status: { state, timestamp: 'now' }, ...(text ? { artifacts: [{ artifactId: 'a', name: 'result', parts: [{ kind: 'text', text }] }] } : {}) },
  })

  it('sends a blocking message/send to the other box and answers its result', async () => {
    broker.state.reply = () => ({ body: task('completed', 'Added the field.') })
    const reply = await kit.agents.ask(OTHER, 'add a deal number field')
    expect(reply).toEqual({ taskId: 'task1', state: 'completed', text: 'Added the field.', contextId: 'ctx1' })
    expect(broker.seen[0]).toMatchObject({
      path: `/api/boxes/${OTHER}/a2a`,
      authorization: `Bearer ${TOKEN}`,
      body: { method: 'message/send', params: { message: { role: 'user', parts: [{ kind: 'text', text: 'add a deal number field' }] }, configuration: { blocking: true } } },
    })
  })

  it('looks at a task that is still working until it ends', async () => {
    let looks = 0
    broker.state.reply = (r) => ({ body: r.body.method === 'message/send' ? task('working') : task(++looks < 2 ? 'working' : 'completed', 'Done.') })
    const reply = await kit.agents.ask(OTHER, 'hello', { pollMs: 5 })
    expect(reply.text).toBe('Done.')
    expect(broker.seen.map((s) => s.body.method)).toEqual(['message/send', 'tasks/get', 'tasks/get'])
    expect(broker.seen[1]?.body.params).toEqual({ id: 'task1' })
  })

  it('stops waiting at the timeout and names the task', async () => {
    broker.state.reply = () => ({ body: task('working') })
    const error = await rejection(kit.agents.ask(OTHER, 'hello', { pollMs: 5, timeoutMs: 60 }))
    expect(error.code).toBe('timeout')
    expect(error.message).toContain('task1')
  })

  it('returns the agent\'s question as input-required, and throws when the task failed', async () => {
    broker.state.reply = () => ({ body: task('input-required', 'Which currency?') })
    expect(await kit.agents.ask(OTHER, 'x')).toMatchObject({ state: 'input-required', text: 'Which currency?' })
    broker.state.reply = () => ({ body: task('failed') })
    expect((await rejection(kit.agents.ask(OTHER, 'x'))).code).toBe('failed')
  })

  it('says so when a rule does not allow asking', async () => {
    broker.state.reply = () => ({ body: { jsonrpc: '2.0', id: 1, error: { code: -32000, message: 'No rule lets this box ask the agent of box accounting.' } } })
    const error = await rejection(kit.agents.ask(OTHER, 'x'))
    expect(error.code).toBe('refused')
    expect(error.message).toMatch(/No rule lets this box ask/)
  })
})

describe('the platform provider', () => {
  it('refuses a token that is not a box credential', () => {
    expect(() => platformKit({ brokerUrl: broker.url, boxToken: 'wbx_pat_something' })).toThrow(/not a box credential/)
  })
})
