import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId, SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'
import { JsonlSessionPersistence } from '@deepseek-ai/dsh-session-persistence-jsonl'
import { afterEach, describe, expect, test } from 'vitest'
import { inspectMoveToBox, prepareMoveToBox, sessionWithinLimit } from '../src/prepare.ts'
import { MAX_SESSION_BYTES } from '../src/config.ts'
// @ts-expect-error a plain .mjs copy of the box's own check, without types
import { checkSession, schemaOf } from './box-session-move.mjs'
import { writeDurableSession } from '../src/durable-session.ts'

const cleanup: Array<() => Promise<void> | void> = []
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step()
})
const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }

interface Persistence {
  create(header: never): Promise<{ append(events: readonly SessionEvent[]): Promise<void>; flush(): Promise<void>; close(): Promise<void> }>
}

type Row = [string, Record<string, unknown>, unknown?, unknown?]

async function localSession(rows: Row[]) {
  const root = mkdtempSync(join(tmpdir(), 'session-move-prep-'))
  const work = mkdtempSync(join(tmpdir(), 'session-move-work-'))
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
  await handle.append(rows.map(([type, data, op, sources], index) => ({ type, seq: SessionSeq(index), time: index + 1, data, ...(op === undefined ? {} : { surfaceOp: op }), ...(sources === undefined ? {} : { sourceEventSeqs: sources }) })) as unknown as SessionEvent[])
  await handle.flush()
  return { persistence, id, handle, work }
}
const say = (text: string, role: 'user' | 'assistant', source: object): Record<string, unknown> => ({ id: `${role}-${text.length}`, role, content: [{ type: 'text', text }], source })
const finished = (secret?: string): Row[] => [
  ['turn/start', { turn: 1 }], ['user/message', say(secret ? `use ${secret}` : 'hi', 'user', { kind: 'user' }), 'append'],
  ['step/start', { turn: 1, step: 1 }], ['assistant/message', { turn: 1, step: 1, message: say('hello', 'assistant', { kind: 'model', provider: 'p', model: 'm' }), stream: [] }, 'append'],
  ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
]

describe('preparing a session to move: own it, plan it, strip it, snapshot it', () => {
  test('a finished session becomes a snapshot the box accepts, with its size and hash, and the plan and findings alongside', async () => {
    const { persistence, id, handle, work } = await localSession(finished(`sk-${'a1B2c3D4e5'.repeat(3)}`))
    await handle.close()
    const prepared = await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })
    expect(prepared.ok).toBe(true)
    if (!prepared.ok) return
    expect(prepared.findings.map((finding) => finding.what)).toEqual(['a provider API key'])
    const bytes = readFileSync(prepared.file)
    expect(prepared.bytes).toBe(bytes.length)
    expect(prepared.sha256).toBe(createHash('sha256').update(bytes).digest('hex'))
    await writeDurableSession(prepared.plan, { file: join(work, 'reference.sqlite'), model: MODEL })
    expect(() => checkSession(prepared.file, bytes, { bytes: bytes.length, sha256: prepared.sha256 }, schemaOf(join(work, 'reference.sqlite')))).not.toThrow()
    // The working copy is gone: only the snapshot is left of what the preparation wrote.
    expect(readdirSync(work).filter((name) => !name.startsWith('reference.')).sort()).toEqual([prepared.file.split('/').pop()])
  })

  test('a session another window has open is refused, and nothing is written to the work folder', async () => {
    const { persistence, id, handle, work } = await localSession(finished())
    const prepared = await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })
    expect(prepared).toMatchObject({ ok: false, reason: 'in-use' })
    expect(readdirSync(work)).toEqual([])
    await handle.close()
  })

  test('what cannot be carried comes back as the refusal list, with nothing written', async () => {
    // A recorded DSH session that compacted, stored as DSH stores it (its own admission checks every row).
    const recorded = readFileSync(join(import.meta.dirname, 'fixtures', 'dsh-v4', 'session--compaction-output-reserve.jsonl'), 'utf8').trim().split('\n').slice(1)
      .map((line) => JSON.parse(line) as { type: string; data: Record<string, unknown>; surfaceOp?: unknown; sourceEventSeqs?: unknown })
    const { persistence, id, handle, work } = await localSession(recorded.map((row): Row => [row.type, row.data, row.surfaceOp, row.sourceEventSeqs]))
    await handle.close()
    const prepared = await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })
    expect(prepared.ok).toBe(false)
    if (prepared.ok || prepared.reason !== 'refused') throw new Error(`expected a refusal, got ${JSON.stringify(prepared)}`)
    expect(prepared.refusals.map((refusal) => refusal.reason).join('\n')).toMatch(/compaction/)
    expect(existsSync(work) && readdirSync(work)).toEqual([])
  })

  test('inspectMoveToBox reads while another handle owns the write side, reports findings, and writes nothing', async () => {
    const { persistence, id, handle, work } = await localSession(finished(`sk-${'a1B2c3D4e5'.repeat(3)}`))
    const inspection = await inspectMoveToBox(persistence as never, id)
    expect(inspection.ok).toBe(true)
    if (!inspection.ok) return
    expect(inspection.findings.map((finding) => finding.what)).toEqual(['a provider API key'])
    expect(readdirSync(work)).toEqual([])
    // The writer still belongs to the open handle: preparing is refused while inspection was allowed.
    expect(await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })).toMatchObject({ ok: false, reason: 'in-use' })
    await handle.close()
    // After the writer closes, inspecting still does not take the writer lock.
    expect((await inspectMoveToBox(persistence as never, id)).ok).toBe(true)
    const prepared = await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })
    expect(prepared.ok).toBe(true)
  })

  test('inspectMoveToBox returns the refusal list of a session that cannot move, with nothing written', async () => {
    const recorded = readFileSync(join(import.meta.dirname, 'fixtures', 'dsh-v4', 'session--compaction-output-reserve.jsonl'), 'utf8').trim().split('\n').slice(1)
      .map((line) => JSON.parse(line) as { type: string; data: Record<string, unknown>; surfaceOp?: unknown; sourceEventSeqs?: unknown })
    const { persistence, id, handle, work } = await localSession(recorded.map((row): Row => [row.type, row.data, row.surfaceOp, row.sourceEventSeqs]))
    const inspection = await inspectMoveToBox(persistence as never, id)
    expect(inspection.ok).toBe(false)
    if (inspection.ok || inspection.reason !== 'refused') throw new Error(`expected a refusal, got ${JSON.stringify(inspection)}`)
    expect(inspection.refusals.map((refusal) => refusal.reason).join('\n')).toMatch(/compaction/)
    expect(readdirSync(work)).toEqual([])
    await handle.close()
  })

  test('inspectMoveToBox reports the continue text for a session cut off mid-work without writing', async () => {
    const { persistence, id, handle, work } = await localSession([
      ...finished().slice(0, 3),
      ['assistant/message', { turn: 1, step: 1, message: { id: 'a', role: 'assistant', content: [{ type: 'tool-call', id: 'c', name: 'bash', arguments: '{}' }], source: { kind: 'model', provider: 'p', model: 'm' } }, stream: [] }, 'append'],
      ['tool/call', { turn: 1, step: 1, callId: 'c', name: 'bash', arguments: '{}' }],
    ])
    const inspection = await inspectMoveToBox(persistence as never, id)
    expect(inspection.ok && inspection.continueText).toMatch(/Continue where you left off/)
    expect(readdirSync(work)).toEqual([])
    await handle.close()
  })

  test('the snapshot size limit is 50 MB at both edges', () => {
    expect(MAX_SESSION_BYTES).toBe(50 * 1024 * 1024)
    expect(sessionWithinLimit(MAX_SESSION_BYTES - 1)).toBe(true)
    expect(sessionWithinLimit(MAX_SESSION_BYTES)).toBe(true)
    expect(sessionWithinLimit(MAX_SESSION_BYTES + 1)).toBe(false)
  })

  test('a session cut off mid-work (the process was killed during a tool call) carries its continue message for the person to edit', async () => {
    // DSH refuses to store a step that ends with a call unanswered, so a log with an unanswered call is one that was cut off: no step/end, no turn/end.
    const { persistence, id, handle, work } = await localSession([
      ...finished().slice(0, 3),
      ['assistant/message', { turn: 1, step: 1, message: { id: 'a', role: 'assistant', content: [{ type: 'tool-call', id: 'c', name: 'bash', arguments: '{}' }], source: { kind: 'model', provider: 'p', model: 'm' } }, stream: [] }, 'append'],
      ['tool/call', { turn: 1, step: 1, callId: 'c', name: 'bash', arguments: '{}' }],
    ])
    await handle.close()
    const prepared = await prepareMoveToBox(persistence as never, id, { workDir: work, model: MODEL })
    expect(prepared.ok && prepared.continueText).toMatch(/Continue where you left off/)
    expect(prepared.ok && prepared.plan.synthesizedResults).toBe(1)
    expect(prepared.ok && prepared.plan.turns[0]!.endedBy).toBe('interrupted')
  })
})
