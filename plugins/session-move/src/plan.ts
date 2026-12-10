/**
 * What a DSH session moves, decided before anything is written. `planMove` reads the events once and either returns the conversation as turns
 * (what the person said, what the model said and called, what each tool returned, in order) with a count of what stays here, or lists every
 * reason it cannot. Nothing is dropped silently: an event is carried, counted as left here, or a reason to refuse.
 */

import type { DshEvent, DshLog } from './dsh-log.ts'

export type Block =
  | { readonly kind: 'reasoning'; readonly text: string }
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'toolCall'; readonly id: string; readonly name: string; readonly arguments: string }

export interface PlannedResult {
  readonly callId: string
  readonly text: string
  readonly isError: boolean
}

export interface PlannedStep {
  readonly blocks: readonly Block[]
  readonly results: readonly PlannedResult[]
}

export interface PlannedTurn {
  /** What the person asked: the one `user` message that opened the turn. */
  readonly input: string
  readonly steps: readonly PlannedStep[]
  /** `aborted`: the person stopped the turn. What was said and done before is carried as it is. */
  readonly endedBy: 'completed' | 'aborted'
}

export interface Refusal {
  /** The event's number in the log (its line, the header being 0); absent for a fact about the whole log. */
  readonly seq?: number
  readonly type: string
  readonly reason: string
}

export type MovePlan =
  | {
      readonly ok: true
      readonly turns: readonly PlannedTurn[]
      /** Events that stay in the local log, by type: the session's settings, titles, request headers, approvals. They are not model input in a box. */
      readonly leftHere: Readonly<Record<string, number>>
      readonly eventsSeen: number
      readonly eventsCarried: number
      readonly eventsBoundary: number
    }
  | { readonly ok: false; readonly refusals: readonly Refusal[] }

/** Event types that stay here: settings and bookkeeping of the local session, and what DSH regenerates for every request. */
const LEFT_HERE = new Set([
  'permission/preset', 'sandbox/mode', 'approval/policy', 'agent/inbox/spliced', 'system/message', 'request/header', 'request/context', 'session/title',
  'developer/message', 'approval/asked', 'approval/decided', 'workspace/changes', 'deliverables/presented', 'feedback/record', 'model/selection',
])

/** `user/message` sources that DSH writes itself for every request; the box makes its own. */
const LEFT_HERE_SOURCES = new Set(['runtime-context', 'skill-catalog'])

const BOUNDARY = new Set(['turn/start', 'turn/end', 'step/start', 'step/end'])

/** Why a type of event cannot be carried, by prefix. Anything else not listed above is refused as undecided. */
const REFUSED_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ['compaction/', 'compaction: the summary replaces earlier messages, and a box would not know what was folded'],
  ['subagent/', 'subagent: delegated agents have their own sessions that are not carried'],
  ['tool-workflow/', 'subagent workflow: delegated agents have their own sessions that are not carried'],
  ['tool/ptc', 'programmatic tool calls (code that calls tools) are not carried'],
  ['command/', 'a command the person ran in the chat: its output is model-visible and is not carried'],
  ['goal/', 'a session goal is not carried'],
  ['plan/', 'plan mode is not carried'],
  ['image/', 'image handling: attachments are not carried'],
  ['web/', 'a web search request log is not carried'],
]

const REFUSED_SOURCES: Readonly<Record<string, string>> = {
  'compact-checkpoint': 'compaction: a checkpoint message stands in for earlier messages',
  goal: 'a session goal message is not carried',
  'tool-goal': 'a session goal message is not carried',
  'subagent-settled': 'subagent: a delegated agent finished here and its session is not carried',
  'user-approval': 'an approval answer is not carried',
  'repeat-tool-reminder': 'a reminder DSH added is not carried',
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const blocksOf = (value: unknown): Array<Record<string, unknown>> => (Array.isArray(value) ? value.filter(isRecord) : [])

interface OpenTurn {
  input: string | undefined
  steps: Array<{ blocks: Block[]; results: PlannedResult[] }>
  calls: Set<string>
  answered: Set<string>
}

export function planMove(log: DshLog): MovePlan {
  const refusals: Refusal[] = []
  const refuse = (event: DshEvent | undefined, type: string, reason: string): void => {
    refusals.push({ ...(event === undefined ? {} : { seq: event.seq }), type, reason })
  }
  const turns: PlannedTurn[] = []
  const leftHere: Record<string, number> = {}
  const left = (key: string): void => void (leftHere[key] = (leftHere[key] ?? 0) + 1)
  let carried = 0
  let boundary = 0
  let turn: OpenTurn | undefined
  const step = () => turn?.steps.at(-1)

  for (const event of log.events) {
    const op = event.surfaceOp
    if (isRecord(op) && op.op !== 'append') {
      refuse(event, event.type, `the event changes earlier messages (${String(op.op)}), so the conversation is not a plain list`)
      continue
    }
    if (BOUNDARY.has(event.type)) {
      boundary += 1
      if (event.type === 'turn/start') {
        if (turn !== undefined) refuse(event, event.type, 'a turn starts inside a turn')
        turn = { input: undefined, steps: [], calls: new Set(), answered: new Set() }
      } else if (event.type === 'step/start') {
        if (turn === undefined) refuse(event, event.type, 'a step starts outside a turn')
        else turn.steps.push({ blocks: [], results: [] })
      } else if (event.type === 'turn/end') {
        if (turn === undefined) {
          refuse(event, event.type, 'a turn ends that never started')
          continue
        }
        const reason = event.data.reason
        const kind = isRecord(reason) && typeof reason.kind === 'string' ? reason.kind : 'unknown'
        if (kind !== 'completed' && kind !== 'aborted') refuse(event, event.type, `the turn ended in ${kind}; only completed and stopped turns are carried`)
        for (const id of turn.calls) if (!turn.answered.has(id)) refuse(event, 'tool/call', `the tool call ${id} has no result`)
        const last = turn.steps.at(-1)
        if (last !== undefined && last.blocks.some((block) => block.kind === 'toolCall')) {
          refuse(event, event.type, 'the turn stops after tool calls with no final model message; a box would have to ask the model for the next step, which is not carried yet')
        }
        if (turn.input === undefined) refuse(event, event.type, 'the turn has no message from the person')
        else if (kind === 'completed' || kind === 'aborted') turns.push({ input: turn.input, steps: turn.steps, endedBy: kind })
        turn = undefined
      }
      continue
    }
    if (event.type === 'user/message') {
      const source = isRecord(event.data.source) && typeof event.data.source.kind === 'string' ? event.data.source.kind : 'unknown'
      if (LEFT_HERE_SOURCES.has(source)) {
        left(`user/message:${source}`)
        continue
      }
      if (source !== 'user') {
        refuse(event, event.type, REFUSED_SOURCES[source] ?? `a message from "${source}" has not been decided`)
        continue
      }
      const content = blocksOf(event.data.content)
      const odd = content.filter((block) => block.type !== 'text')
      for (const block of odd) refuse(event, event.type, `the message holds ${String(block.type)} (an attachment), which is not carried`)
      if (odd.length > 0) continue
      if (turn === undefined) refuse(event, event.type, 'a message from the person outside a turn')
      else if (turn.input !== undefined) refuse(event, event.type, 'a message sent while the agent was working (steering) is not carried')
      else turn.input = content.map((block) => String(block.text ?? '')).join('')
      carried += 1
      continue
    }
    if (event.type === 'assistant/message') {
      const message = isRecord(event.data.message) ? event.data.message : {}
      const current = step()
      const blocks: Block[] = []
      for (const block of blocksOf(message.content)) {
        if (block.type === 'text') blocks.push({ kind: 'text', text: String(block.text ?? '') })
        else if (block.type === 'reasoning') blocks.push({ kind: 'reasoning', text: String(block.text ?? '') })
        else if (block.type === 'tool-call') blocks.push({ kind: 'toolCall', id: String(block.id), name: String(block.name), arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments ?? {}) })
        else refuse(event, event.type, `the model message holds ${String(block.type)}, which is not carried`)
      }
      if (current === undefined) refuse(event, event.type, 'a model message outside a step')
      else current.blocks.push(...blocks)
      carried += 1
      continue
    }
    if (event.type === 'tool/call') {
      if (turn === undefined) refuse(event, event.type, 'a tool call outside a turn')
      else turn.calls.add(String(event.data.callId))
      carried += 1
      continue
    }
    if (event.type === 'tool/result') {
      const message = isRecord(event.data.message) ? event.data.message : {}
      const content = blocksOf(message.content)
      const odd = content.filter((block) => block.type !== 'text')
      for (const block of odd) refuse(event, event.type, `a tool result holds ${String(block.type)}, which is not carried`)
      const current = step()
      if (odd.length === 0) {
        if (turn === undefined || current === undefined) refuse(event, event.type, 'a tool result outside a step')
        else {
          const callId = String(message.toolCallId)
          current.results.push({ callId, text: content.map((block) => String(block.text ?? '')).join(''), isError: message.isError === true })
          turn.answered.add(callId)
        }
      }
      carried += 1
      continue
    }
    if (event.type === 'session') continue
    if (LEFT_HERE.has(event.type)) {
      left(event.type)
      continue
    }
    const prefix = REFUSED_PREFIXES.find(([start]) => event.type.startsWith(start))
    refuse(event, event.type, prefix?.[1] ?? `the event type "${event.type}" has not been decided`)
  }
  if (turn !== undefined) refuse(undefined, 'turn/start', 'the log ends in an unfinished turn: open the session once here so DSH closes it, then move it')
  if (refusals.length === 0 && turns.length === 0) refuse(undefined, 'session', 'the session has no turn to move')
  if (refusals.length > 0) return { ok: false, refusals }
  return { ok: true, turns, leftHere, eventsSeen: log.events.length, eventsCarried: carried, eventsBoundary: boundary }
}
