import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId, SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { afterEach, describe, expect, test } from 'vitest'
import { appendTurnsToDshSession, DshSessionError } from '../src/dsh-session.ts'
import { parseDshLog } from '../src/dsh-log.ts'
import { planMove, type PlannedTurn } from '../src/plan.ts'
import { readDshSessionText } from '../src/dsh-files.ts'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})

const box = (input: string, answer: string, withTool = false): PlannedTurn => ({
  input,
  endedBy: 'completed',
  endsOpen: false,
  steps: withTool
    ? [
        { blocks: [{ kind: 'reasoning', text: 'look' }, { kind: 'toolCall', id: 'box-call-1', name: 'read', arguments: '{"file_path":"a.txt"}' }], results: [{ callId: 'box-call-1', text: 'contents', isError: false }] },
        { blocks: [{ kind: 'text', text: answer }], results: [] },
      ]
    : [{ blocks: [{ kind: 'text', text: answer }], results: [] }],
})

/** A real DSH persistence on disk (compressed frames, as ACRYL runs it) holding one finished turn written the way DSH's own tests write one. */
async function localSession(options: { open?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'session-move-dsh-'))
  const ctx = new Context()
  await ctx.plugin(JsonlSessionPersistence, { root, compression: 'zstd' })
  cleanup.push(async () => {
    await ctx.fiber.dispose()
    rmSync(root, { recursive: true, force: true })
  })
  const persistence = (ctx as unknown as { sessionPersistence: SessionPersistenceLike }).sessionPersistence
  const id = SessionId('local-1')
  const handle = await persistence.create({ version: 4, id, createdAt: 1000, isSeeded: false, cwd: '/work' } as never)
  const message = (role: 'user' | 'assistant', text: string, ident: string, source: object) => ({ id: ident, role, content: [{ type: 'text', text }], source })
  const events = [
    { type: 'turn/start', seq: SessionSeq(0), time: 1, data: { turn: 1 } },
    { type: 'user/message', seq: SessionSeq(1), time: 2, data: message('user', 'hi', 'u1', { kind: 'user' }), surfaceOp: 'append' },
    { type: 'step/start', seq: SessionSeq(2), time: 3, data: { turn: 1, step: 1 } },
    { type: 'assistant/message', seq: SessionSeq(3), time: 4, data: { turn: 1, step: 1, message: message('assistant', 'hello', 'a1', { kind: 'model', provider: 'mock', model: 'mock' }), stream: [] }, surfaceOp: 'append' },
    { type: 'step/end', seq: SessionSeq(4), time: 5, data: { turn: 1, step: 1 } },
    { type: 'turn/end', seq: SessionSeq(5), time: 6, data: { turn: 1, reason: { kind: 'completed' } } },
  ] as unknown as SessionEvent[]
  await handle.append(events)
  await handle.flush()
  if (options.open !== true) await handle.close()
  return { root, persistence, id, handle }
}

interface SessionPersistenceLike {
  create(header: never): Promise<{ append(events: readonly SessionEvent[]): Promise<void>; flush(): Promise<void>; close(): Promise<void> }>
  open(id: SessionId, access: 'read' | 'write'): Promise<{ read(): Promise<{ events: readonly SessionEvent[] }>; append(events: readonly SessionEvent[]): Promise<void>; flush(): Promise<void>; close(): Promise<void> }>
  list(): Promise<ReadonlyArray<{ id: SessionId }>>
}

describe('the turns a box added, appended to a session DSH itself keeps', () => {
  test('DSH reads the session back with the new turns after the old ones: its own validation accepts every appended event', async () => {
    const { persistence, id } = await localSession()
    const result = await appendTurnsToDshSession(persistence as never, id, [box('next question', 'the answer', true)], { model: { provider: 'deepseek-official', model: 'deepseek-v4-flash' } })
    expect(result.appended).toBeGreaterThan(0)
    const reader = await persistence.open(id, 'read')
    const { events } = await reader.read()
    await reader.close()
    expect(events.map((event) => event.type)).toEqual([
      'turn/start', 'user/message', 'step/start', 'assistant/message', 'step/end', 'turn/end',
      'turn/start', 'step/start', 'user/message', 'assistant/message', 'tool/call', 'tool/result', 'step/end', 'step/start', 'assistant/message', 'step/end', 'turn/end',
    ])
    expect(events.map((event) => Number(event.seq))).toEqual(events.map((_, index) => index))
    expect(events[6]!.data).toEqual({ turn: 2 })
  })

  test('the files on disk then plan as a session with both turns (the reader reads what DSH wrote)', async () => {
    const { persistence, id, root } = await localSession()
    await appendTurnsToDshSession(persistence as never, id, [box('next question', 'the answer')], { model: { provider: 'deepseek-official', model: 'deepseek-v4-flash' } })
    const folders = await findSessionFolders(root)
    expect(folders).toHaveLength(1)
    const plan = planMove(parseDshLog(readDshSessionText(folders[0]!)))
    expect(plan.ok && plan.turns.map((turn) => turn.input)).toEqual(['hi', 'next question'])
  })

  test('a session another process or window has open is not written: DSH refuses the second writer and nothing is appended', async () => {
    const { persistence, id, handle } = await localSession({ open: true })
    const writer = await persistence.open(id, 'write').catch(() => undefined)
    // The create handle is still the owner (it was not closed), so a second write open is refused by DSH.
    await expect(appendTurnsToDshSession(persistence as never, id, [box('x', 'y')], { model: { provider: 'p', model: 'm' } })).rejects.toThrow()
    await writer?.close()
    await handle.close()
    const reader = await persistence.open(id, 'read')
    expect((await reader.read()).events).toHaveLength(6)
    await reader.close()
  })

  test('a log that ends inside a turn is refused: DSH closes it when the session is opened in ACRYL, and only then can turns follow', async () => {
    const { persistence, id } = await localSession()
    const handle = await persistence.open(id, 'write')
    await handle.append([{ type: 'turn/start', seq: SessionSeq(6), time: 7, data: { turn: 2 } }] as unknown as SessionEvent[])
    await handle.flush()
    await handle.close()
    await expect(appendTurnsToDshSession(persistence as never, id, [box('x', 'y')], { model: { provider: 'p', model: 'm' } })).rejects.toThrow(DshSessionError)
    await expect(appendTurnsToDshSession(persistence as never, id, [box('x', 'y')], { model: { provider: 'p', model: 'm' } })).rejects.toThrow(/open the session in ACRYL/)
  })
})

async function findSessionFolders(root: string): Promise<string[]> {
  const { readdirSync } = await import('node:fs')
  const found: string[] = []
  const walk = (folder: string): void => {
    const names = readdirSync(folder, { withFileTypes: true })
    if (names.some((entry) => entry.isFile() && /^session(\.v\d+)?\.jsonl(\.zstd)?$/.test(entry.name))) found.push(folder)
    for (const entry of names) if (entry.isDirectory()) walk(join(folder, entry.name))
  }
  walk(root)
  return found
}
