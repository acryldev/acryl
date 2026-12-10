/**
 * The turns a session gained in a box, as DSH events to append to the local log. Appending only: the events that exist stay as they are. The new
 * events use the types and keys DSH writes for a turn (`turn/start`, `step/start`, `user/message`, `assistant/message`, `tool/call`, `tool/result`,
 * `step/end`, `turn/end`), numbered after the log's last event, so DSH reads the log as an ordinary one when the session is opened.
 *
 * Writing the events to the log is the persistence backend's job (it frames and checksums its rows): {@link dshEventsForTurns} returns them as
 * data, and {@link appendTurnsToDshLog} returns the text a plain log would hold, for tests and tools.
 */

import { randomUUID } from 'node:crypto'
import type { DshLog } from './dsh-log.ts'
import type { PlannedTurn } from './plan.ts'

export interface AppendOptions {
  /** The model the box ran the new turns on, as DSH names it in a model message's source. */
  readonly model: { readonly provider: string; readonly model: string }
  /** Ids for the messages. Default: random UUIDs. */
  readonly newId?: () => string
  /** The time stamped on the new events, Unix milliseconds. Default: now. */
  readonly now?: () => number
}

/** An event as DSH writes it: the sequence number and time are the log's, `data` is the event. */
export interface NewDshEvent {
  readonly type: string
  readonly seq: number
  readonly time: number
  readonly data: Record<string, unknown>
  readonly surfaceOp?: 'append'
  readonly sourceEventSeqs?: readonly number[]
}

/**
 * The events for turns a box ran, to append to `log`: turn numbers continue after the log's last turn, sequence numbers after its last event. A turn
 * that was stopped is refused: a box file does not say a turn was stopped, so claiming it would be made up.
 */
export function dshEventsForTurns(log: Pick<DshLog, 'events'>, turns: readonly PlannedTurn[], options: AppendOptions): NewDshEvent[] {
  const newId = options.newId ?? randomUUID
  const now = options.now ?? Date.now
  for (const turn of turns) if (turn.endedBy !== 'completed') throw new Error('a turn that was stopped cannot be appended: a box file does not say a turn was stopped')
  const lastTurn = log.events.reduce((max, event) => (event.type === 'turn/start' && typeof event.data.turn === 'number' ? Math.max(max, event.data.turn) : max), 0)
  let seq = log.events.reduce((max, event) => Math.max(max, event.seq), 0)
  const events: NewDshEvent[] = []
  const add = (event: Omit<NewDshEvent, 'seq' | 'time'>): number => {
    seq += 1
    events.push({ ...event, seq, time: now() })
    return seq
  }
  for (const [index, turn] of turns.entries()) {
    const number = lastTurn + 1 + index
    add({ type: 'turn/start', data: { turn: number } })
    for (const [stepIndex, step] of turn.steps.entries()) {
      const stepNumber = stepIndex + 1
      add({ type: 'step/start', data: { turn: number, step: stepNumber } })
      if (stepIndex === 0) {
        add({ type: 'user/message', data: { content: [{ type: 'text', text: turn.input }], source: { kind: 'user' }, role: 'user', id: newId() }, surfaceOp: 'append' })
      }
      const assistantSeq = add({
        type: 'assistant/message',
        data: {
          turn: number,
          step: stepNumber,
          message: {
            role: 'assistant',
            content: step.blocks.map((block) => (block.kind === 'toolCall' ? { type: 'tool-call', id: block.id, name: block.name, arguments: block.arguments } : { type: block.kind, text: block.text })),
            source: { kind: 'model', provider: options.model.provider, model: options.model.model },
            id: newId(),
          },
          stream: [],
        },
        surfaceOp: 'append',
      })
      for (const block of step.blocks) {
        if (block.kind === 'toolCall') add({ type: 'tool/call', data: { turn: number, step: stepNumber, callId: block.id, name: block.name, arguments: block.arguments } })
      }
      for (const result of step.results) {
        add({
          type: 'tool/result',
          data: {
            turn: number,
            step: stepNumber,
            message: { role: 'tool', source: { kind: 'tool', callId: result.callId }, toolCallId: result.callId, content: [{ type: 'text', text: result.text }], isError: result.isError, id: newId() },
          },
          sourceEventSeqs: [assistantSeq],
          surfaceOp: 'append',
        })
      }
      add({ type: 'step/end', data: { turn: number, step: stepNumber } })
    }
    add({ type: 'turn/end', data: { turn: number, reason: { kind: 'completed' } } })
  }
  return events
}

/** The log with the turns appended, as text: the old text first, unchanged, then one JSON line per new event. */
export function appendTurnsToDshLog(log: DshLog, turns: readonly PlannedTurn[], options: AppendOptions): string {
  const lines = dshEventsForTurns(log, turns, options).map((event) => JSON.stringify(event))
  return `${log.text.endsWith('\n') ? log.text : `${log.text}\n`}${lines.join('\n')}\n`
}
