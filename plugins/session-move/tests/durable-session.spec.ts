import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { parseDshLog } from '../src/dsh-log.ts'
import { readDurableTurns, writeDurableSession } from '../src/durable-session.ts'
import { planMove, type Block, type MovePlan } from '../src/plan.ts'

const dir = join(import.meta.dirname, 'fixtures', 'dsh-v4')
const names = readdirSync(dir).filter((name) => name.endsWith('.jsonl')).map((name) => name.slice(0, -'.jsonl'.length)).sort()
const planned = names.flatMap((name) => {
  const plan = planMove(parseDshLog(readFileSync(join(dir, `${name}.jsonl`), 'utf8')))
  return plan.ok ? [[name, plan] as const] : []
})
/** Arguments are compared as JSON: DSH keeps the model's text as it came (spacing included), durable keeps the parsed object. */
const canonical = (blocks: readonly Block[]): Block[] => blocks.map((block) => (block.kind === 'toolCall' ? { ...block, arguments: JSON.stringify(JSON.parse(block.arguments)) } : block))
const MODEL = { provider: 'deepseek', modelId: 'deepseek-flash' }

const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const scratch = (): string => {
  const folder = mkdtempSync(join(tmpdir(), 'session-move-'))
  cleanup.push(folder)
  return folder
}
const tableNames = (file: string): string[] => {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    return (db.prepare("select type || ':' || name as n from sqlite_master where name not like 'sqlite_%' order by 1").all() as Array<{ n: string }>).map((row) => row.n)
  } finally {
    db.close()
  }
}

describe('a plan written as a durable session file, and read back', () => {
  test('the written file is a sound durable session: integrity check, and exactly the schema of an empty one', async () => {
    const [[, plan]] = planned as unknown as [[string, Extract<MovePlan, { ok: true }>]]
    const folder = scratch()
    await writeDurableSession(plan, { file: join(folder, 'moved.sqlite'), model: MODEL })
    await writeDurableSession({ ...plan, turns: [{ ...plan.turns[0]!, steps: [{ blocks: [{ kind: 'text', text: 'x' }], results: [] }] }] }, { file: join(folder, 'other.sqlite'), model: MODEL })
    const db = new DatabaseSync(join(folder, 'moved.sqlite'), { readOnly: true })
    expect(db.prepare('pragma integrity_check').get()).toEqual({ integrity_check: 'ok' })
    db.close()
    expect(tableNames(join(folder, 'moved.sqlite'))).toEqual(tableNames(join(folder, 'other.sqlite')))
  })

  test('the session is written to no other file: the folder holds the session file and nothing of the replay', async () => {
    const [[, plan]] = planned as unknown as [[string, Extract<MovePlan, { ok: true }>]]
    const folder = scratch()
    await writeDurableSession(plan, { file: join(folder, 'moved.sqlite'), model: MODEL })
    expect(readdirSync(folder).filter((name) => !name.startsWith('moved.sqlite')).sort()).toEqual([])
  })

  test.each(planned.map(([name]) => name))('%s: the turns read back are the turns written (text, reasoning, tool calls and results, in order)', async (name) => {
    const plan = planned.find(([n]) => n === name)![1] as Extract<MovePlan, { ok: true }>
    const folder = scratch()
    const file = join(folder, 'moved.sqlite')
    await writeDurableSession(plan, { file, model: MODEL })
    const back = await readDurableTurns(file)
    expect(back.map((turn) => turn.input)).toEqual(plan.turns.map((turn) => turn.input))
    for (const [index, turn] of plan.turns.entries()) {
      const read = back[index]!
      expect(read.steps.map((step) => canonical(step.blocks)), `${name} turn ${index}`).toEqual(turn.steps.map((step) => canonical(step.blocks)))
      // A step's results are the same set (a step's parallel calls are answered in call order).
      expect(read.steps.map((step) => [...step.results].sort((a, b) => a.callId.localeCompare(b.callId))), `${name} turn ${index}`).toEqual(
        turn.steps.map((step) => [...step.results].sort((a, b) => a.callId.localeCompare(b.callId))),
      )
    }
  })

  test('a tool whose arguments are not JSON is refused before anything is written', async () => {
    const [[, plan]] = planned as unknown as [[string, Extract<MovePlan, { ok: true }>]]
    const bad = { ...plan, turns: [{ ...plan.turns[0]!, steps: [{ blocks: [{ kind: 'toolCall' as const, id: 'c', name: 'bash', arguments: '{not json' }], results: [{ callId: 'c', text: 'x', isError: false }] }, { blocks: [{ kind: 'text' as const, text: 'done' }], results: [] }] }] }
    const folder = scratch()
    await expect(writeDurableSession(bad, { file: join(folder, 'moved.sqlite'), model: MODEL })).rejects.toThrow(/arguments/)
    expect(readdirSync(folder)).toEqual([])
  })
})
