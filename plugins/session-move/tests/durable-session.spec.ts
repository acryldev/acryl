import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRegistry, Harness } from '@acryldev/durable'
import { BACKGROUND_CONTEXT } from '@acryldev/durable/context'
import { createModels, fauxAssistantMessage, fauxProvider, fauxText } from '@acryldev/durable/models'
import { openNodeSqliteStorage } from '@acryldev/durable/storage/sqlite/node'
import { afterEach, describe, expect, test } from 'vitest'
import { parseDshLog } from '../src/dsh-log.ts'
import { readDurableTurns, writeDurableSession } from '../src/durable-session.ts'
import { OUTCOME_UNKNOWN_TEXT, planMove, type Block, type MovePlan } from '../src/plan.ts'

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

  describe('a session stopped mid-work', () => {
    const midWork = (extra: Array<[string, Record<string, unknown>]>): Extract<MovePlan, { ok: true }> => {
      const lines: unknown[] = [{ type: 'session', version: 4, id: 's', createdAt: 1, cwd: '/w', isSeeded: false, delegationDepth: 0 }]
      const events: Array<[string, Record<string, unknown>]> = [
        ['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }],
        ['user/message', { content: [{ type: 'text', text: 'go' }], source: { kind: 'user' }, role: 'user', id: 'm' }],
        ['assistant/message', { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'reasoning', text: 'think' }, { type: 'tool-call', id: 'c1', name: 'bash', arguments: '{"command":"echo hi"}' }], id: 'a' } }],
        ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{"command":"echo hi"}' }],
        ...extra,
      ]
      for (const [type, data] of events) lines.push({ type, data })
      const plan = planMove(parseDshLog(lines.map((line) => JSON.stringify(line)).join('\n')))
      if (!plan.ok) throw new Error(JSON.stringify(plan.refusals))
      return plan
    }

    test('after tool results with nothing more: the file ends there, with no entry of the abort, and the box accepts it', async () => {
      const plan = midWork([['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'hi\n' }], isError: false, source: { kind: 'tool', callId: 'c1' }, id: 'r' } }]])
      const folder = scratch()
      const file = join(folder, 'moved.sqlite')
      await writeDurableSession(plan, { file, model: MODEL })
      const back = await readDurableTurns(file)
      expect(back).toHaveLength(1)
      expect(back[0]!.steps).toHaveLength(1)
      expect(back[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: 'hi\n', isError: false }])
      expect(back[0]!.endsOpen).toBe(true)
    })

    test('opening the file where it lands does not run the model by itself: the stopped run stays stopped until a message arrives', async () => {
      const plan = midWork([['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'hi\n' }], isError: false, source: { kind: 'tool', callId: 'c1' }, id: 'r' } }]])
      const folder = scratch()
      const file = join(folder, 'moved.sqlite')
      await writeDurableSession(plan, { file, model: { provider: 'faux', modelId: 'faux-1' } })
      const faux = fauxProvider()
      let asked = 0
      faux.setResponses([() => { asked += 1; return fauxAssistantMessage([fauxText('SPONTANEOUS')]) }])
      const models = createModels()
      models.setProvider(faux.provider)
      const harness = await Harness.open(await openNodeSqliteStorage(file), { models, registry: createRegistry() }, BACKGROUND_CONTEXT)
      harness.resume()
      await new Promise((resolve) => setTimeout(resolve, 400))
      await harness.close(BACKGROUND_CONTEXT)
      expect(asked).toBe(0)
    })

    test('a call that had no result moves with the outcome-unknown result, which the model will read', async () => {
      const plan = midWork([])
      const folder = scratch()
      const file = join(folder, 'moved.sqlite')
      await writeDurableSession(plan, { file, model: MODEL })
      const back = await readDurableTurns(file)
      expect(back[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: OUTCOME_UNKNOWN_TEXT, isError: true }])
    })

    test('a turn cut off before the model answered moves the person\'s message alone', async () => {
      const lines = [{ type: 'session', version: 4, id: 's', createdAt: 1, cwd: '/w', isSeeded: false, delegationDepth: 0 },
        { type: 'turn/start', data: { turn: 1 } }, { type: 'step/start', data: { turn: 1, step: 1 } },
        { type: 'user/message', data: { content: [{ type: 'text', text: 'go' }], source: { kind: 'user' }, role: 'user', id: 'm' } }]
      const plan = planMove(parseDshLog(lines.map((line) => JSON.stringify(line)).join('\n')))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      const folder = scratch()
      const file = join(folder, 'moved.sqlite')
      await writeDurableSession(plan, { file, model: MODEL })
      const back = await readDurableTurns(file)
      expect(back).toEqual([{ input: 'go', steps: [], endedBy: 'completed', endsOpen: true }])
    })

    test('a stopped turn followed by another turn: both are in the file, in order', async () => {
      const plan = midWork([['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'hi\n' }], isError: false, source: { kind: 'tool', callId: 'c1' }, id: 'r' } }]])
      const second: Extract<MovePlan, { ok: true }> = { ...plan, turns: [...plan.turns, { input: 'next', steps: [{ blocks: [{ kind: 'text', text: 'done' }], results: [] }], endedBy: 'completed', endsOpen: false }] }
      const folder = scratch()
      const file = join(folder, 'moved.sqlite')
      await writeDurableSession(second, { file, model: MODEL })
      const back = await readDurableTurns(file)
      expect(back.map((turn) => [turn.input, turn.endsOpen])).toEqual([['go', true], ['next', false]])
    })
  })
})
