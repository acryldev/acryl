/**
 * The turns a session gained in a box, as DSH log lines to append to the local log. Appending only: the lines that exist stay byte for byte
 * what they are. The lines use the same event types and keys DSH writes for a turn (`turn/start`, `step/start`, `user/message`,
 * `assistant/message`, `tool/call`, `tool/result`, `step/end`, `turn/end`), so DSH reads the log as an ordinary one when the session is opened.
 *
 * Writing the lines to the file is the persistence backend's job (it frames and checksums its lines); this returns the text a log would hold.
 */

import { randomUUID } from 'node:crypto'
import type { DshLog } from './dsh-log.ts'
import type { PlannedTurn } from './plan.ts'

export interface AppendOptions {
  /** The model the box ran the new turns on, as DSH names it in a model message's source. */
  readonly model: { readonly provider: string; readonly model: string }
  /** Ids for the messages. Default: random UUIDs. */
  readonly newId?: () => string
}

interface Line {
  readonly type: string
  readonly data: Record<string, unknown>
  readonly surfaceOp?: 'append'
  readonly sourceEventSeqs?: readonly number[]
}

/** The log with the turns appended, as text: the old lines first, unchanged, then one JSON line per new event. */
export function appendTurnsToDshLog(log: DshLog, turns: readonly PlannedTurn[], options: AppendOptions): string {
  const newId = options.newId ?? randomUUID
  const lastTurn = log.events.reduce((max, event) => (event.type === 'turn/start' && typeof event.data.turn === 'number' ? Math.max(max, event.data.turn) : max), 0)
  // The log's text is rebuilt only to find its end; the caller appends the returned lines to the file it read, so the old bytes are never rewritten.
  const lines: Line[] = []
  const seqOf = (): number => log.events.length + 1 + lines.length
  for (const turn of turns) if (turn.endedBy !== 'completed') throw new Error('a turn that was stopped cannot be appended: a box file does not say a turn was stopped')
  for (const [index, turn] of turns.entries()) {
    const number = lastTurn + 1 + index
    lines.push({ type: 'turn/start', data: { turn: number } })
    for (const [stepIndex, step] of turn.steps.entries()) {
      const stepNumber = stepIndex + 1
      lines.push({ type: 'step/start', data: { turn: number, step: stepNumber } })
      if (stepIndex === 0) {
        lines.push({ type: 'user/message', data: { content: [{ type: 'text', text: turn.input }], source: { kind: 'user' }, role: 'user', id: newId() }, surfaceOp: 'append' })
      }
      const assistantSeq = seqOf()
      lines.push({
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
        if (block.kind === 'toolCall') lines.push({ type: 'tool/call', data: { turn: number, step: stepNumber, callId: block.id, name: block.name, arguments: block.arguments } })
      }
      for (const result of step.results) {
        lines.push({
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
      lines.push({ type: 'step/end', data: { turn: number, step: stepNumber } })
    }
    lines.push({ type: 'turn/end', data: { turn: number, reason: { kind: 'completed' } } })
  }
  return `${log.text.endsWith('\n') ? log.text : `${log.text}\n`}${lines.map((line) => JSON.stringify(line)).join('\n')}\n`
}
