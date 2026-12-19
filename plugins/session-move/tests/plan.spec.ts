import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { DshLogError, parseDshLog } from '../src/dsh-log.ts'
import { NOT_STARTED_TEXT, OUTCOME_UNKNOWN_TEXT, planMove } from '../src/plan.ts'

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

  test('DSH context injections in a real turn stay here and are counted by source', () => {
    const plan = planMove(parseDshLog(log([
      ['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }],
      user('see AGENTS.md', { kind: 'agent-instructions' }),
      user('current runtime', { kind: 'runtime-context' }),
      user('available skills', { kind: 'skill-catalog' }),
      user('current time', { kind: 'time-context' }),
      user('terminal', { kind: 'tmux-context' }),
      user('hi'), assistant(1, 1, [{ type: 'text', text: 'hello' }]),
      ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ])))
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.turns.map((turn) => turn.input)).toEqual(['hi'])
    expect(plan.leftHere).toMatchObject({
      'user/message:agent-instructions': 1,
      'user/message:runtime-context': 1,
      'user/message:skill-catalog': 1,
      'user/message:time-context': 1,
      'user/message:tmux-context': 1,
    })
  })

  test('a real terminal session\'s bookkeeping events stay here: title request, log delivery, a model attempt and the end-seed marker', () => {
    const plan = planMove(parseDshLog(log([
      ['session/title-llm-request', { titleProvider: 'session-title-first-prompt-llm', messageSeqs: [2], route: { provider: 'deepseek-official', model: 'deepseek-flash' } }],
      ...simple().slice(0, 4),
      ['assistant/attempt', { turn: 1, step: 1, stream: [] }],
      ...simple().slice(4),
      ['session-log-deepseek/delivery-accepted', { sessionId: 's1', sessionFormatVersion: 4, throughSeq: 9 }],
      ['session/end-seed', { inheritedEventCount: 0 }],
    ])))
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.turns.map((turn) => turn.input)).toEqual(['hi'])
    expect(plan.leftHere).toMatchObject({ 'session/title-llm-request': 1, 'assistant/attempt': 1, 'session-log-deepseek/delivery-accepted': 1, 'session/end-seed': 1 })
  })

  test('DSH 0.3 bookkeeping events stay here: jobs, action card decisions, team mode and working directory changes', () => {
    const plan = planMove(parseDshLog(log([
      ['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('hi'),
      ['job/registered', { jobId: 'job-1', owner: 's1', kind: 'bash', label: 'sleep', startedAt: 1 }],
      assistant(1, 1, [{ type: 'text', text: 'hello' }]),
      ['job/settled', { jobId: 'job-1', owner: 's1', kind: 'bash', label: 'sleep', startedAt: 1, finishedAt: 2, status: 'completed', cause: 'producer', producerReported: true }],
      ['action-cards/decision', { cardId: 'c1', choice: 'yes' }],
      ['team/mode', { enabled: true }],
      ['working-directory/change', { cwd: '/w2' }],
      ['workspace-root/change', { cwd: '/w2' }],
      ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }],
    ])))
    expect(plan.ok).toBe(true)
    if (!plan.ok) return
    expect(plan.turns.map((turn) => turn.input)).toEqual(['hi'])
    expect(plan.leftHere).toMatchObject({
      'job/registered': 1,
      'job/settled': 1,
      'action-cards/decision': 1,
      'team/mode': 1,
      'working-directory/change': 1,
      'workspace-root/change': 1,
    })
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

  describe('stopped mid-work is movable, and says so', () => {
    const call = (id: string): [string, Record<string, unknown>] => ['tool/call', { turn: 1, step: 1, callId: id, name: 'bash', arguments: '{}' }]
    const calling = (id: string): Array<[string, Record<string, unknown>]> => [['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('go'), assistant(1, 1, [{ type: 'tool-call', id, name: 'bash', arguments: '{}' }])]

    test('a log that ends right after tool results moves as it is, and the box is to be asked to continue', () => {
      const plan = planMove(parseDshLog(log([...calling('c1'), call('c1'), result(1, 1, 'c1', 'ok'), ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }]])))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.turns[0]).toMatchObject({ endedBy: 'aborted', endsOpen: true })
      expect(plan.turns[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: 'ok', isError: false }])
      expect(plan.continueSuggested).toBe(true)
      expect(plan.synthesizedResults).toBe(0)
    })

    test('a tool call with no result gets the outcome-unknown result DSH writes when it reopens the session, and the plan counts it', () => {
      const plan = planMove(parseDshLog(log([...calling('c1'), call('c1'), ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }]])))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.turns[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: OUTCOME_UNKNOWN_TEXT, isError: true, synthetic: true }])
      expect(plan.synthesizedResults).toBe(1)
    })

    test('a tool call aborted by stopping or closing the chat gets the outcome-unknown result, not the bare abort error', () => {
      const plan = planMove(parseDshLog(log([
        ...calling('c1'),
        call('c1'),
        ['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'Error: tool call aborted' }], isError: true, source: { kind: 'tool', callId: 'c1' } }, error: { name: 'AbortError', code: 'ABORTED' } }],
        ['step/end', { turn: 1, step: 1 }],
        ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'disposed' } } }],
      ])))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.turns[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: OUTCOME_UNKNOWN_TEXT, isError: true, synthetic: true }])
      expect(plan.synthesizedResults).toBe(1)
      expect(plan.continueSuggested).toBe(true)
    })

    test('a tool call aborted before dispatch gets the not-started wording and is counted', () => {
      const plan = planMove(parseDshLog(log([
        ...calling('c1'),
        call('c1'),
        ['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: 'Error: tool call aborted before dispatch' }], isError: true, source: { kind: 'tool', callId: 'c1' } }, error: { name: 'AbortError', code: 'ABORTED_BEFORE_DISPATCH' } }],
        ['step/end', { turn: 1, step: 1 }],
        ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'disposed' } } }],
      ])))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.turns[0]!.steps[0]!.results).toEqual([{ callId: 'c1', text: NOT_STARTED_TEXT, isError: true, synthetic: true }])
      expect(plan.synthesizedResults).toBe(1)
    })

    test('a call the harness never recorded as started gets the not-started wording', () => {
      const plan = planMove(parseDshLog(log([...calling('c1'), ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }]])))
      expect(plan.ok && plan.turns[0]!.steps[0]!.results[0]).toEqual({ callId: 'c1', text: NOT_STARTED_TEXT, isError: true, synthetic: true })
    })

    test('a log cut off inside a turn (the process was killed) is an interrupted turn that moves', () => {
      const plan = planMove(parseDshLog(log([...calling('c1'), call('c1')])))
      expect(plan.ok).toBe(true)
      if (!plan.ok) return
      expect(plan.turns[0]).toMatchObject({ endedBy: 'interrupted', endsOpen: true })
      expect(plan.turns[0]!.steps[0]!.results[0]).toMatchObject({ synthetic: true, isError: true })
      expect(plan.continueSuggested).toBe(true)
    })

    test('a log cut off before the model answered moves the person\'s message alone', () => {
      const plan = planMove(parseDshLog(log([['turn/start', { turn: 1 }], ['step/start', { turn: 1, step: 1 }], user('go')])))
      expect(plan.ok && plan.turns[0]).toMatchObject({ input: 'go', steps: [], endedBy: 'interrupted', endsOpen: true })
    })

    test('a finished turn that left a call without a result is still a contradiction and is refused', () => {
      const plan = planMove(parseDshLog(log([...calling('c1'), call('c1'), ['step/end', { turn: 1, step: 1 }], ['turn/end', { turn: 1, reason: { kind: 'completed' } }]])))
      expect(plan.ok).toBe(false)
    })

    test('a finished chat does not ask the box to continue', () => {
      const plan = planMove(parseDshLog(log(simple())))
      expect(plan.ok && plan.continueSuggested).toBe(false)
    })

    test('the closer wording is the wording DSH itself writes (pinned against its source when the harness is checked out)', () => {
      const repair = join(import.meta.dirname, '..', '..', '..', 'deepseek-harness', 'packages', 'core', 'session', 'src', 'repair.ts')
      if (!existsSync(repair)) return
      const source = readFileSync(repair, 'utf8')
      expect(source).toContain(OUTCOME_UNKNOWN_TEXT)
      expect(source).toContain(NOT_STARTED_TEXT)
    })
  })

  test('a command the person ran in the chat (/permission) stays here and is counted by name', () => {
    const plan = planMove(parseDshLog(log([['command/run', { commandId: 'c', name: 'permission', args: ' read-only', source: { kind: 'user' } }], ['command/done', { commandId: 'c', kind: 'success', text: 'preset read-only' }], ...simple()])))
    expect(plan.ok && plan.leftHere).toMatchObject({ 'command/run:permission': 1, 'command/done': 1 })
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
    test('an event that changes earlier messages', () => {
      refusedWith([...simple().slice(0, 4), ['tool/result', { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'x', content: [] } }, { op: 'replace', startSeq: 3, endSeq: 3 }], ...simple().slice(4)], /changes earlier messages/)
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
