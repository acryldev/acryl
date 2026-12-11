import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { parseDshLog } from '../src/dsh-log.ts'
import { writeDurableSession } from '../src/durable-session.ts'
import { planMove, type MovePlan } from '../src/plan.ts'
// @ts-expect-error a plain .mjs copy of the box's own check, without types
import { checkSession, schemaOf, snapshot } from './box-session-move.mjs'

const dir = join(import.meta.dirname, 'fixtures', 'dsh-v4')
const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }
const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const scratch = (): string => {
  const folder = mkdtempSync(join(tmpdir(), 'session-move-box-'))
  cleanup.push(folder)
  return folder
}
const plans = readdirSync(dir).filter((name) => name.endsWith('.jsonl')).sort().flatMap((name) => {
  const plan = planMove(parseDshLog(readFileSync(join(dir, name), 'utf8')))
  return plan.ok ? [[name.slice(0, -'.jsonl'.length), plan] as const] : []
})

describe('the box accepts what is written (its own import check, copied from webboxesai)', () => {
  test.each(plans.map(([name]) => name))('%s: the snapshot passes size, hash, integrity, schema and the key scan', async (name) => {
    const plan = plans.find(([n]) => n === name)![1] as Extract<MovePlan, { ok: true }>
    const folder = scratch()
    // The box's reference: a session of this engine with nothing in it but one turn.
    await writeDurableSession({ ...plan, turns: [{ input: 'x', steps: [{ blocks: [{ kind: 'text', text: 'y' }], results: [] }], endedBy: 'completed', endsOpen: false }] }, { file: join(folder, 'reference.sqlite'), model: MODEL })
    const reference = schemaOf(join(folder, 'reference.sqlite'))
    await writeDurableSession(plan, { file: join(folder, 'moved.sqlite'), model: MODEL })
    // What is sent is the consistent snapshot of the file, as `VACUUM INTO` makes it.
    snapshot(join(folder, 'moved.sqlite'), join(folder, 'sent.sqlite'))
    const bytes = readFileSync(join(folder, 'sent.sqlite'))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    expect(() => checkSession(join(folder, 'sent.sqlite'), bytes, { bytes: bytes.length, sha256 }, reference)).not.toThrow()
  })

  test('the check does refuse a session that holds a key (so the test above is not vacuous)', async () => {
    const [[, plan]] = plans as unknown as [[string, Extract<MovePlan, { ok: true }>]]
    const folder = scratch()
    const withKey = { ...plan, turns: [{ ...plan.turns[0]!, input: `use sk-${'a'.repeat(30)}` }] }
    await writeDurableSession({ ...plan, turns: [{ input: 'x', steps: [{ blocks: [{ kind: 'text', text: 'y' }], results: [] }], endedBy: 'completed', endsOpen: false }] }, { file: join(folder, 'reference.sqlite'), model: MODEL })
    await writeDurableSession(withKey, { file: join(folder, 'moved.sqlite'), model: MODEL })
    snapshot(join(folder, 'moved.sqlite'), join(folder, 'sent.sqlite'))
    const bytes = readFileSync(join(folder, 'sent.sqlite'))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    expect(() => checkSession(join(folder, 'sent.sqlite'), bytes, { bytes: bytes.length, sha256 }, schemaOf(join(folder, 'reference.sqlite')))).toThrow(/looks like a provider API key/)
  })

  test('a session stopped mid-work (tool results last, a synthesized result) passes the same check', async () => {
    const [[, base]] = plans as unknown as [[string, Extract<MovePlan, { ok: true }>]]
    const folder = scratch()
    const midWork: Extract<MovePlan, { ok: true }> = {
      ...base,
      turns: [{ input: 'go', endedBy: 'aborted', endsOpen: true, steps: [{ blocks: [{ kind: 'toolCall', id: 'c1', name: 'bash', arguments: '{"command":"ls"}' }], results: [{ callId: 'c1', text: 'unknown', isError: true, synthetic: true }] }] }],
    }
    await writeDurableSession({ ...base, turns: [{ input: 'x', steps: [{ blocks: [{ kind: 'text', text: 'y' }], results: [] }], endedBy: 'completed', endsOpen: false }] }, { file: join(folder, 'reference.sqlite'), model: MODEL })
    await writeDurableSession(midWork, { file: join(folder, 'moved.sqlite'), model: MODEL })
    snapshot(join(folder, 'moved.sqlite'), join(folder, 'sent.sqlite'))
    const bytes = readFileSync(join(folder, 'sent.sqlite'))
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    expect(() => checkSession(join(folder, 'sent.sqlite'), bytes, { bytes: bytes.length, sha256 }, schemaOf(join(folder, 'reference.sqlite')))).not.toThrow()
  })
})
