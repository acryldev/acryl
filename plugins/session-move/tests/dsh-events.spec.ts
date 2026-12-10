import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { parseDshLog } from '../src/dsh-log.ts'
import { appendTurnsToDshLog } from '../src/dsh-events.ts'
import { planMove, type MovePlan, type PlannedTurn } from '../src/plan.ts'

const dir = join(import.meta.dirname, 'fixtures', 'dsh-v4')
const names = readdirSync(dir).filter((name) => name.endsWith('.jsonl')).map((name) => name.slice(0, -'.jsonl'.length)).sort()
const text = (name: string): string => readFileSync(join(dir, `${name}.jsonl`), 'utf8')
const planned = names.flatMap((name) => {
  const plan = planMove(parseDshLog(text(name)))
  return plan.ok ? [[name, plan] as const] : []
})
let counter = 0
const newId = (): string => `new-${++counter}`
const MODEL = { provider: 'deepseek-official', model: 'deepseek-v4-flash' }

describe('what the box added, appended to the DSH log', () => {
  test.each(planned.map(([name]) => name))('%s: the same turns appended to the same log are read back as the same turns, and the old lines are untouched', (name) => {
    const original = text(name)
    const plan = planned.find(([n]) => n === name)![1] as Extract<MovePlan, { ok: true }>
    // What a box adds ends completed (its file does not say a turn was stopped), so the turns appended are the plan's, completed.
    const boxTurns = plan.turns.map((turn) => ({ ...turn, endedBy: 'completed' as const }))
    const appended = appendTurnsToDshLog(parseDshLog(original), boxTurns, { newId, model: MODEL })
    // The lines that were there are byte for byte what they were: appending never rewrites.
    expect(appended.startsWith(original.endsWith('\n') ? original : `${original}\n`)).toBe(true)
    const after = planMove(parseDshLog(appended))
    expect(after.ok, name).toBe(true)
    if (!after.ok) return
    const canonical = (turns: readonly PlannedTurn[]) => turns.map((turn) => ({ ...turn, steps: turn.steps.map((step) => ({ ...step, blocks: step.blocks.map((block) => (block.kind === 'toolCall' ? { ...block, arguments: JSON.stringify(JSON.parse(block.arguments)) } : block)) })) }))
    expect(canonical(after.turns)).toEqual(canonical([...plan.turns, ...boxTurns]))
  })

  test('a turn that was stopped is not appended: a box file does not say so, so claiming it would be made up', () => {
    const plan = planned[0]![1] as Extract<MovePlan, { ok: true }>
    expect(() => appendTurnsToDshLog(parseDshLog(text(planned[0]![0])), [{ ...plan.turns[0]!, endedBy: 'aborted' }], { newId, model: MODEL })).toThrow(/stopped/)
  })

  test('a new turn is numbered after the last one of the log, and its tool results point at the model message that called them', () => {
    const plan = planned.find(([n]) => n === 'session--bash-tool-turn')![1] as Extract<MovePlan, { ok: true }>
    const log = parseDshLog(text('session--bash-tool-turn'))
    const lines = appendTurnsToDshLog(log, plan.turns, { newId, model: MODEL }).trim().split('\n').slice(log.events.length + 1).map((line) => JSON.parse(line) as { type: string; data: Record<string, unknown>; sourceEventSeqs?: number[] })
    expect(lines[0]).toMatchObject({ type: 'turn/start', data: { turn: 2 } })
    const assistant = lines.find((line) => line.type === 'assistant/message') as { seq: number } | undefined
    expect(lines.find((line) => line.type === 'tool/result')?.sourceEventSeqs).toEqual([assistant!.seq])
    expect(lines.map((line) => (line as { seq?: number }).seq)).toEqual(lines.map((_, index) => log.events.at(-1)!.seq + 1 + index))
    expect(lines.at(-1)).toMatchObject({ type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
  })

  test('each appended event has the keys DSH writes for that type', () => {
    const plan = planned.find(([n]) => n === 'session--bash-tool-turn')![1] as Extract<MovePlan, { ok: true }>
    const original = parseDshLog(text('session--bash-tool-turn'))
    const added = parseDshLog(appendTurnsToDshLog(original, plan.turns, { newId, model: MODEL })).events.slice(original.events.length)
    // `usage` is left out of an appended message: the box's token counts are not DSH's, and a made-up zero would be wrong.
    const shape = (event: { type: string; data: Record<string, unknown> }) => `${event.type} ${Object.keys(event.data).filter((key) => key !== 'usage').sort().join(',')}`
    const shapesOf = (events: readonly { type: string; data: Record<string, unknown> }[]) => new Set(events.filter((event) => ['turn/start', 'step/start', 'user/message', 'assistant/message', 'tool/call', 'tool/result', 'step/end', 'turn/end'].includes(event.type)).map(shape))
    expect(shapesOf(added)).toEqual(shapesOf(original.events))
  })
})
