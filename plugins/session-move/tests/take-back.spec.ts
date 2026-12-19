import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId, SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { afterEach, describe, expect, test } from 'vitest'
import { writeDurableSession } from '../src/durable-session.ts'
import { planMove, type PlannedTurn } from '../src/plan.ts'
import type { SendTarget } from '../src/send.ts'
import { takeBackFromBox } from '../src/take-back.ts'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})
const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }
const BACK = { model: { provider: 'deepseek-official', model: 'deepseek-v4-flash' } }

interface Handle { read(): Promise<{ events: readonly SessionEvent[] }>; append(events: readonly SessionEvent[]): Promise<void>; flush(): Promise<void>; close(): Promise<void> }
interface Persistence { create(header: never): Promise<Handle>; open(id: SessionId, access: 'read' | 'write'): Promise<Handle> }

async function local() {
  const root = mkdtempSync(join(tmpdir(), 'session-move-back-'))
  const work = mkdtempSync(join(tmpdir(), 'session-move-back-work-'))
  const ctx = new Context()
  await ctx.plugin(JsonlSessionPersistence, { root, compression: 'zstd' })
  cleanup.push(async () => {
    await ctx.fiber.dispose()
    rmSync(root, { recursive: true, force: true })
    rmSync(work, { recursive: true, force: true })
  })
  const persistence = (ctx as unknown as { sessionPersistence: Persistence }).sessionPersistence
  const id = SessionId('local-1')
  const handle = await persistence.create({ version: 4, id, createdAt: 1000, isSeeded: false, cwd: '/work' } as never)
  const say = (role: string, text: string, ident: string, source: object) => ({ id: ident, role, content: [{ type: 'text', text }], source })
  await handle.append([
    { type: 'turn/start', seq: SessionSeq(0), time: 1, data: { turn: 1 } },
    { type: 'user/message', seq: SessionSeq(1), time: 2, data: say('user', 'hi', 'u1', { kind: 'user' }), surfaceOp: 'append' },
    { type: 'step/start', seq: SessionSeq(2), time: 3, data: { turn: 1, step: 1 } },
    { type: 'assistant/message', seq: SessionSeq(3), time: 4, data: { turn: 1, step: 1, message: say('assistant', 'hello', 'a1', { kind: 'model', provider: 'p', model: 'm' }), stream: [] }, surfaceOp: 'append' },
    { type: 'step/end', seq: SessionSeq(4), time: 5, data: { turn: 1, step: 1 } },
    { type: 'turn/end', seq: SessionSeq(5), time: 6, data: { turn: 1, reason: { kind: 'completed' } } },
  ] as unknown as SessionEvent[])
  await handle.flush()
  await handle.close()
  return { persistence, id, work }
}

const turn = (input: string, answer: string, endsOpen = false): PlannedTurn => ({
  input, endedBy: 'completed', endsOpen,
  steps: endsOpen
    ? [{ blocks: [{ kind: 'toolCall', id: 'bc', name: 'read', arguments: '{}' }], results: [{ callId: 'bc', text: 'x', isError: false }] }]
    : [{ blocks: [{ kind: 'text', text: answer }], results: [] }],
})

/** A box holding `turns` and releasing them as spec 030 says: the file as the body, its size and hash in headers. Counts each release. */
async function fakeBox(turns: PlannedTurn[], tamper?: (bytes: Buffer) => Buffer) {
  const folder = mkdtempSync(join(tmpdir(), 'session-move-box-'))
  cleanup.push(() => rmSync(folder, { recursive: true, force: true }))
  await writeDurableSession({ ok: true, turns, leftHere: {}, synthesizedResults: 0, continueSuggested: false, eventsSeen: 0, eventsCarried: 0, eventsBoundary: 0 }, { file: join(folder, 'thread.sqlite'), model: MODEL })
  const bytes = readFileSync(join(folder, 'thread.sqlite'))
  const calls: Array<{ url: string; method: string; authorization: string | null }> = []
  const fetch: SendTarget['fetch'] = async (url, init) => {
    calls.push({ url, method: init?.method ?? 'GET', authorization: new Headers(init?.headers).get('authorization') })
    const body = tamper ? tamper(bytes) : bytes
    return new Response(body, { headers: { 'x-session-sha256': createHash('sha256').update(bytes).digest('hex'), 'x-session-bytes': String(bytes.length) } })
  }
  const target: SendTarget = { base: 'https://webboxes.test/', boxId: 'b0000000-0000-4000-8000-000000000001', thread: 'moved-1', headers: { authorization: 'Bearer wbx_pat_test' }, fetch }
  return { target, calls }
}

async function localInputs(persistence: Persistence, id: SessionId): Promise<string[]> {
  const reader = await persistence.open(id, 'read')
  const { events } = await reader.read()
  await reader.close()
  const plan = planMove({ events: events.map((event) => ({ seq: Number(event.seq), type: event.type, data: event.data as Record<string, unknown> })) })
  return plan.ok ? plan.turns.map((t) => t.input) : ['REFUSED']
}

describe('continue here: taking a session back from a box', () => {
  test('the box\'s new turns are appended after the local ones, through DSH; the call is the release, with the access header', async () => {
    const { persistence, id, work } = await local()
    const { target, calls } = await fakeBox([turn('hi', 'hello'), turn('Continue where you left off.', 'done in the box'), turn('one more', 'ok')])
    const back = await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })
    expect(back).toMatchObject({ ok: true, newTurns: 2 })
    expect(calls).toEqual([{ url: 'https://webboxes.test/api/webboxes/b0000000-0000-4000-8000-000000000001/sessions/moved-1/release', method: 'POST', authorization: 'Bearer wbx_pat_test' }])
    expect(await localInputs(persistence, id)).toEqual(['hi', 'Continue where you left off.', 'one more'])
  })

  test('a copy that is not what the box declared is kept on disk, named, and not appended', async () => {
    const { persistence, id, work } = await local()
    const { target } = await fakeBox([turn('hi', 'hello'), turn('x', 'y')], (bytes) => Buffer.concat([bytes, Buffer.from('!')]))
    const back = await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })
    expect(back).toMatchObject({ ok: false, reason: 'damaged' })
    expect(existsSync(join(work, 'moved-1.released.sqlite'))).toBe(true)
    expect(await localInputs(persistence, id)).toEqual(['hi'])
  })

  test('a released session that does not continue this one is kept and not appended', async () => {
    const { persistence, id, work } = await local()
    const { target } = await fakeBox([turn('something else', 'x'), turn('more', 'y')])
    const back = await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })
    expect(back).toMatchObject({ ok: false, reason: 'not-merged', file: join(work, 'moved-1.released.sqlite') })
    expect(back.ok === false && 'message' in back && back.message).toMatch(/does not continue this one/)
    expect(await localInputs(persistence, id)).toEqual(['hi'])
  })

  test('a turn the box left open is not appended as if finished', async () => {
    const { persistence, id, work } = await local()
    const { target } = await fakeBox([turn('hi', 'hello'), turn('go on', '', true)])
    const back = await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })
    expect(back).toMatchObject({ ok: false, reason: 'not-merged' })
    expect(await localInputs(persistence, id)).toEqual(['hi'])
  })

  test('with the local session open in a window, the copy is kept and nothing is appended', async () => {
    const { persistence, id, work } = await local()
    const window = await persistence.open(id, 'write')
    const { target } = await fakeBox([turn('hi', 'hello'), turn('x', 'y')])
    const back = await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })
    await window.close()
    expect(back).toMatchObject({ ok: false, reason: 'not-merged' })
    expect(existsSync(join(work, 'moved-1.released.sqlite'))).toBe(true)
    expect(await localInputs(persistence, id)).toEqual(['hi'])
  })

  test('a box that refuses the release: its words, nothing written', async () => {
    const { persistence, id, work } = await local()
    const target: SendTarget = { base: 'https://webboxes.test', boxId: 'b', thread: 'moved-1', headers: {}, fetch: async () => Response.json({ error: 409, message: 'The box does not hold that thread.' }, { status: 409 }) }
    expect(await takeBackFromBox(target, persistence as never, id, { ...BACK, workDir: work })).toEqual({ ok: false, reason: 'box-refused', status: 409, message: 'The box does not hold that thread.' })
    expect(existsSync(join(work, 'moved-1.released.sqlite'))).toBe(false)
  })
})
