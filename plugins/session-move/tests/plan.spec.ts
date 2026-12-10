import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { DshLogError, parseDshLog } from '../src/dsh-log.ts'
import { planMove } from '../src/plan.ts'

const dir = join(import.meta.dirname, 'fixtures', 'dsh-v4')
const fixture = (name: string): string => readFileSync(join(dir, `${name}.jsonl`), 'utf8')
const names = readdirSync(dir).filter((name) => name.endsWith('.jsonl')).map((name) => name.slice(0, -'.jsonl'.length)).sort()

/** A small log written by hand: header, then the events as `[type, data, surfaceOp?]`. */
function log(events: Array<[string, Record<string, unknown>] | [string, Record<string, unknown>, unknown]>, version = '4'): string {
  const lines = [{ type: 'session', version: Number(version), id: 's1', createdAt: 1, cwd: '/w', isSeeded: false, delegationDepth: 0 }]
  for (const [type, data, surfaceOp] of events) lines.push({ type, data, ...(surfaceOp === undefined ? {} : { surfaceOp }) } as never)
  return lines.map((line) => JSON.stringify(line)).join('\n')
}
const user = (text: string, source: Record<string, unknown> = { kind: 'user' }): [string, Record<string, unknown>] => ['user/message', { content: [{ type: 'text', text }], source, role: 'user', id: 'm' }]
const assistant = (turn: number, step: number, content: unknown[]): [string, Record<string, unknown>] => ['assistant/message', { turn, step, message: { role: 'assistant', content, id: 'a' } }]
const result = (turn: number, step: number, callId: string, text: string, isError = false): [string, Record<string, unknown>] =>
  ['tool/result', { turn, step, message: { role: 'tool', toolCallId: callId, content: [{ type: 'text', text }], isError, source: { kind: 'tool', callId }, id: 'r' } }]
const simple = (): Array<[string, Record<string, unknown>]> => [
  ['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('hi'), assistant(1, 1, [{ type: 'text', text: 'hello' }]), ['step/end', { turn: 1, step: 1 }],
  ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
]

describe('reading a DSH log', () => {
  test('a log of another format version is refused by name', () => {
    expect(() => parseDshLog(log(simple(), '3'))).toThrow(DshLogError)
    expect(() => parseDshLog(log(simple(), '3'))).toThrow(/version 3/)
  })
  test('an empty file, text that is not JSON and a file with no header are refused', () => {
    expect(() => parseDshLog('')).toThrow(/empty/)
    expect(() => parseDshLog('{"type":"session","version":"4","id":"x"}\nnot json')).toThrow(/line 1/)
    expect(() => parseDshLog('{"type":"turn/start","data":{}}')).toThrow(/header/)
  })
})

describe('the plan of a move', () => {
  test('a plain chat: the input, each step with its blocks in order, the tool result, and what stays here', () => {
    const plan = planMove(parseDshLog(fixture('session--bash-tool-turn')))
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.turns).toHaveLength(1)
    const [turn] = plan.turns
    expect(turn!.input).toMatch(/^Use the bash tool to run exactly: echo TERMINAL_OK/)
    expect(turn!.steps.map((step) => step.blocks.map((block) => block.kind))).toEqual([['reasoning', 'toolCall'], ['reasoning', 'text']])
    const call = turn!.steps[0]!.blocks[1]!
    expect(call).toMatchObject({ kind: 'toolCall', name: 'bash' })
    expect(turn!.steps[0]!.results).toEqual([{ callId: (call as { id: string }).id, text: 'TERMINAL_OK\n', isError: false }])
    expect(plan.leftHere['system/message']).toBe(1)
    expect(plan.leftHere['permission/preset']).toBe(1)
  })

  test('two turns keep their order', () => {
    const plan = planMove(parseDshLog(log([
      ...simple(),
      ['turn/start', { turn: 2 }], ['step/start', { turn: 2, step: 1 }], user('again'), assistant(2, 1, [{ type: 'text', text: 'ok' }]), ['step/end', { turn: 2, step: 1 }],
      ['turn/end', { turn: 2, reason: { kind: 'completed' } }],
    ])))
    expect(plan.ok && plan.turns.map((turn) => turn.input)).toEqual(['hi', 'again'])
  })

  test('a turn the person stopped is carried as what was said and done, and named', () => {
    const plan = planMove(parseDshLog(log([
      ['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('go'), assistant(1, 1, [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' }]),
      ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' }], result(1, 1, 'c1', 'aborted', true), ['step/end', { turn: 1, step: 1 }],
      ['step/start', { turn: 1, step: 2 }], assistant(1, 2, [{ type: 'text', text: 'stopped' }]), ['step/end', { turn: 1, step: 2 }],
      ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }],
    ])))
    expect(plan.ok && plan.turns[0]!.endedBy).toBe('aborted')
    expect(plan.ok && plan.turns[0]!.steps[0]!.results[0]).toMatchObject({ isError: true })
  })

  describe('refusals: what the converter cannot carry is named, never dropped', () => {
    const refusedWith = (events: Parameters<typeof log>[0], pattern: RegExp): void => {
      const plan = planMove(parseDshLog(log(events)))
      expect(plan.ok).toBe(false)
      if (!plan.ok) expect(plan.refusals.map((refusal) => refusal.reason).join('\n')).toMatch(pattern)
    }
    test('an image or file in a message', () => {
      refusedWith([['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], ['user/message', { content: [{ type: 'text', text: 'see' }, { type: 'image', url: 'x' }], source: { kind: 'user' }, role: 'user', id: 'm' }],
        ['turn/end', { turn: 1, reason: { kind: 'completed' } }]], /image/)
    })
    test('compaction', () => {
      refusedWith([...simple().slice(0, 5), ['compaction/start', { turn: 1 }], simple()[5]!], /compaction/)
    })
    test('a subagent', () => {
      refusedWith([...simple().slice(0, 5), ['subagent/catalog', {}], simple()[5]!], /subagent/)
    })
    test('a message sent while the agent was working', () => {
      refusedWith([['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('one'), assistant(1, 1, [{ type: 'text', text: 'a' }]), ['step/end', { turn: 1, step: 1 }],
        ['step/start', { turn: 1, step: 2 }], user('interject'), assistant(1, 2, [{ type: 'text', text: 'b' }]), ['step/end', { turn: 1, step: 2 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }]], /while the agent was working/)
    })
    test('a turn that is still open', () => {
      refusedWith(simple().slice(0, 5), /unfinished turn/)
    })
    test('a tool call with no result', () => {
      refusedWith([['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('go'), assistant(1, 1, [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' }]),
        ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' }], ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }]], /no result/)
    })
    test('an event that changes earlier messages', () => {
      refusedWith([...simple().slice(0, 4), ['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'x', content: [] } }, { op: 'replace', startSeq: 3, endSeq: 3 }], ...simple().slice(4)], /changes earlier messages/)
    })
    test('a turn that stops right after tool results, with no final model message', () => {
      refusedWith([['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('go'), assistant(1, 1, [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' }]),
        ['tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' }], result(1, 1, 'c1', 'ok'), ['step/end', { turn: 1, step: 1 }],
        ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }]], /no final model message/)
    })
    test('a turn that ended in an error', () => {
      refusedWith([...simple().slice(0, 5), ['turn/end', { turn: 1, reason: { kind: 'error', error: { message: 'x', code: 'UNKNOWN' } } }]], /ended in error/)
    })
    test('an event type nobody has decided about', () => {
      refusedWith([...simple().slice(0, 5), ['something/new', {}], simple()[5]!], /something\/new/)
    })
    test('every refusal is listed, not only the first', () => {
      const plan = planMove(parseDshLog(log([...simple().slice(0, 5), ['compaction/start', { turn: 1 }], ['subagent/catalog', {}], simple()[5]!])))
      expect(!plan.ok && plan.refusals.length).toBe(2)
    })
  })

  describe('the recorded DSH logs (51 of them, copied from the pinned harness)', () => {
    const plain = names.filter((name) => planMove(parseDshLog(fixture(name))).ok)
    test('half of them are plain chats and are planned; the rest are refused with a reason each', () => {
      expect(plain.length).toBeGreaterThanOrEqual(20)
      for (const name of names.filter((name) => !plain.includes(name))) {
        const plan = planMove(parseDshLog(fixture(name)))
        expect(plan.ok, name).toBe(false)
        if (!plan.ok) {
          expect(plan.refusals.length, name).toBeGreaterThan(0)
          for (const refusal of plan.refusals) expect(refusal.reason, name).not.toBe('')
        }
      }
    })
    test.each(names)('%s: planned or refused, and a plan accounts for every event', (name) => {
      const log = parseDshLog(fixture(name))
      const plan = planMove(log)
      if (!plan.ok) return
      const carried = plan.turns.length
      const left = Object.values(plan.leftHere).reduce((a, b) => a + b, 0)
      expect(carried).toBeGreaterThan(0)
      // Every event is either part of a carried turn, left here (counted by type) or a turn/step boundary.
      expect(plan.eventsSeen).toBe(log.events.length)
      expect(plan.eventsCarried + left + plan.eventsBoundary).toBe(log.events.length)
    })
  })
})
