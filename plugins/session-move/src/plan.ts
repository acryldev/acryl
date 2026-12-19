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
  /** True for a result DSH never recorded: the one it writes when it reopens a session whose tool call has no result (see {@link OUTCOME_UNKNOWN_TEXT}). */
  readonly synthetic?: true
}

/** The model-visible text DSH writes for a tool call that was recorded as started but has no result (`core/session/src/repair.ts`, cause `interrupted`), or whose result records its abort. */
export const OUTCOME_UNKNOWN_TEXT = 'The tool call was interrupted after it was recorded, but no result was durably recorded. Its outcome is unknown. Decide whether to retry from the tool semantics: retry only if the operation is read-only or idempotent; if it may have side effects, first verify external state or ask the user. Do not retry blindly.'

/** The same for a call the harness had not yet recorded as started. */
export const NOT_STARTED_TEXT = 'The tool call was interrupted before the Harness recorded it as started. Retry it if it is still needed.'

/** The message offered to the person, to edit before it is sent to the box, when a session moved while it was working. */
export const CONTINUE_TEXT = 'This session was moved to a box while you were working. Continue where you left off.'

export interface PlannedStep {
  readonly blocks: readonly Block[]
  readonly results: readonly PlannedResult[]
}

export interface PlannedTurn {
  /** What the person asked: the one `user` message that opened the turn. */
  readonly input: string
  readonly steps: readonly PlannedStep[]
  /**
   * `aborted`: the person stopped the turn. `interrupted`: the log ends inside the turn (the process was killed). What was said and done before is
   * carried as it is.
   */
  readonly endedBy: 'completed' | 'aborted' | 'interrupted'
  /** The turn stops with the model still to answer: no steps yet, or the last step is tool calls and their results. A box is asked to continue it. */
  readonly endsOpen: boolean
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
      /** Results written or replaced for calls that had none or were aborted (counted, never hidden). */
      readonly synthesizedResults: number
      /** The last turn stopped mid-work: the box is to get one message asking it to continue ({@link CONTINUE_TEXT}). */
      readonly continueSuggested: boolean
      readonly eventsSeen: number
      readonly eventsCarried: number
      readonly eventsBoundary: number
    }
  | { readonly ok: false; readonly refusals: readonly Refusal[] }

/** Event types that stay here: settings and bookkeeping of the local session, and what DSH regenerates for every request. */
const LEFT_HERE = new Set([
  'permission/preset', 'sandbox/mode', 'approval/policy', 'agent/inbox/spliced', 'system/message', 'request/header', 'request/context', 'session/title',
  'session/title-llm-request', 'session-log-deepseek/delivery-accepted', 'assistant/attempt', 'session/end-seed',
  'developer/message', 'approval/asked', 'approval/decided', 'workspace/changes', 'deliverables/presented', 'feedback/record', 'model/selection',
  // DSH 0.3 bookkeeping: log-only job records, action-card decisions, team mode, and the working-directory/root events.
  'action-cards/decision', 'job/registered', 'job/settled', 'team/mode', 'working-directory/change', 'workspace-root/change',
])

/** `user/message` sources that DSH writes itself for every request (workspace instructions, runtime, skills, clock, terminal); the box makes its own. */
const LEFT_HERE_SOURCES = new Set(['agent-instructions', 'runtime-context', 'skill-catalog', 'time-context', 'tmux-context'])

const BOUNDARY = new Set(['turn/start', 'turn/end', 'step/start', 'step/end'])

/** Why a type of event cannot be carried, by prefix. Anything else not listed above is refused as undecided. */
const REFUSED_PREFIXES: ReadonlyArray<readonly [string, string]> = [
  ['compaction/', 'compaction: the summary replaces earlier messages, and a box would not know what was folded'],
  ['subagent/', 'subagent: delegated agents have their own sessions that are not carried'],
  ['tool-workflow/', 'subagent workflow: delegated agents have their own sessions that are not carried'],
  ['tool/ptc', 'programmatic tool calls (code that calls tools) are not carried'],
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

interface OpenStep {
  blocks: Block[]
  results: PlannedResult[]
}

interface OpenTurn {
  input: string | undefined
  steps: OpenStep[]
  /** Every tool call the model made in this turn, with the step it is in and whether DSH recorded it as started (a `tool/call` event). */
  offered: Map<string, { step: OpenStep; started: boolean }>
  answered: Set<string>
}

export function planMove(log: Pick<DshLog, 'events'>): MovePlan {
  const refusals: Refusal[] = []
  const refuse = (event: DshEvent | undefined, type: string, reason: string): void => {
    refusals.push({ ...(event === undefined ? {} : { seq: event.seq }), type, reason })
  }
  const turns: PlannedTurn[] = []
  const leftHere: Record<string, number> = {}
  const left = (key: string): void => void (leftHere[key] = (leftHere[key] ?? 0) + 1)
  let carried = 0
  let synthesized = 0
  let boundary = 0
  let turn: OpenTurn | undefined
  const step = () => turn?.steps.at(-1)
  /**
   * Finish a turn. A call with no result gets the result DSH itself writes when it reopens the session (the plan counts them). A turn that
   * claims to have completed with a call unanswered is a contradiction and is refused.
   */
  const close = (finished: OpenTurn, kind: 'completed' | 'aborted' | 'interrupted', event: DshEvent | undefined): void => {
    for (const [callId, call] of finished.offered) {
      if (finished.answered.has(callId)) continue
      if (kind === 'completed') {
        refuse(event, 'tool/call', `the tool call ${callId} has no result in a turn that completed`)
        continue
      }
      call.step.results.push({ callId, text: call.started ? OUTCOME_UNKNOWN_TEXT : NOT_STARTED_TEXT, isError: true, synthetic: true })
      synthesized += 1
    }
    if (finished.input === undefined) {
      refuse(event, 'turn/start', 'the turn has no message from the person')
      return
    }
    // A step the log opened but the model never answered is not a step.
    while (finished.steps.length > 0 && finished.steps.at(-1)!.blocks.length === 0) finished.steps.pop()
    const last = finished.steps.at(-1)
    const endsOpen = last === undefined || last.blocks.some((block) => block.kind === 'toolCall')
    if (endsOpen && kind === 'completed') {
      refuse(event, 'turn/end', 'the turn completed without a final model message')
      return
    }
    turns.push({ input: finished.input, steps: finished.steps, endedBy: kind, endsOpen })
  }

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
        turn = { input: undefined, steps: [], offered: new Map(), answered: new Set() }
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
        else close(turn, kind, event)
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
      if (current === undefined || turn === undefined) refuse(event, event.type, 'a model message outside a step')
      else {
        current.blocks.push(...blocks)
        for (const block of blocks) if (block.kind === 'toolCall') turn.offered.set(block.id, { step: current, started: false })
      }
      carried += 1
      continue
    }
    if (event.type === 'tool/call') {
      if (turn === undefined) refuse(event, event.type, 'a tool call outside a turn')
      else {
        const offered = turn.offered.get(String(event.data.callId))
        if (offered === undefined) refuse(event, event.type, `the tool call ${String(event.data.callId)} was never made by the model`)
        else offered.started = true
      }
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
          const text = content.map((block) => String(block.text ?? '')).join('')
          const error = isRecord(event.data.error) ? event.data.error : undefined
          const code = typeof error?.code === 'string' ? error.code : undefined
          // Disposal while a tool runs drains DSH's abort result for the call; the box must not read it as a finished attempt it may freely retry.
          const aborted =
            code === 'ABORTED' || text === 'Error: tool call aborted'
              ? 'after-start'
              : code === 'ABORTED_BEFORE_DISPATCH' || text === 'Error: tool call aborted before dispatch'
                ? 'before-start'
                : undefined
          if (aborted !== undefined) {
            current.results.push({
              callId,
              text: aborted === 'before-start' ? NOT_STARTED_TEXT : OUTCOME_UNKNOWN_TEXT,
              isError: true,
              synthetic: true,
            })
            synthesized += 1
          } else {
            current.results.push({ callId, text, isError: message.isError === true })
          }
          turn.answered.add(callId)
        }
      }
      carried += 1
      continue
    }
    if (event.type === 'session') continue
    if (event.type === 'command/run') {
      // A slash command of the local chat (/permission, /model, ...): it changes this session's settings, and anything it adds to the conversation arrives as
      // its own events, which are carried or refused on their own. Counted by name, so the person can be told what stayed.
      left(`command/run:${typeof event.data.name === 'string' ? event.data.name : 'unknown'}`)
      continue
    }
    if (event.type === 'command/done') {
      left('command/done')
      continue
    }
    if (LEFT_HERE.has(event.type)) {
      left(event.type)
      continue
    }
    const prefix = REFUSED_PREFIXES.find(([start]) => event.type.startsWith(start))
    refuse(event, event.type, prefix?.[1] ?? `the event type "${event.type}" has not been decided`)
  }
  if (turn !== undefined) close(turn, 'interrupted', undefined)
  if (refusals.length === 0 && turns.length === 0) refuse(undefined, 'session', 'the session has no turn to move')
  if (refusals.length > 0) return { ok: false, refusals }
  const lastTurn = turns.at(-1)
  return { ok: true, turns, leftHere, synthesizedResults: synthesized, continueSuggested: lastTurn !== undefined && (lastTurn.endsOpen || lastTurn.endedBy === 'interrupted'), eventsSeen: log.events.length, eventsCarried: carried, eventsBoundary: boundary }
}
