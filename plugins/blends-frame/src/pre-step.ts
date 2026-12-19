/**
 * The DSH `agent/pre-step` hook, as the frame's context producers read it: which messages enter a step, which of them came from the person, and
 * when that message entered the agent's inbox. Selection context (./selection-context.ts) and speaker context (./speaker-context.ts) both match
 * their out-of-band hand-off to the person's message in `decision.messages`, because DSH logs the step's `user/message` only after the pre-step
 * decision. The shared notice-message helpers keep the frame's one DSH LLM import here.
 */
import { boundContextSummary, createUserMessage, type ContextFormed } from '@deepseek-ai/dsh-llm'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** The element a message from the person is about; one producer, one form (see ./selection-context.ts). */
    'acryl-selection': { kind: 'acryl-selection' } & ContextFormed
    /** The person who asked a message in a shared box; one producer, one form (see ./speaker-context.ts). */
    'acryl-speaker': { kind: 'acryl-speaker' } & ContextFormed
  }
}

/** The source kinds the frame adds as one-line notice context messages. */
export type FrameNoticeKind = 'acryl-selection' | 'acryl-speaker'

/** A durable context message source with the frame's stable producer kind and collapsed-row summary. */
export interface FrameNoticeSource<K extends FrameNoticeKind = FrameNoticeKind> {
  readonly kind: K
  readonly form: 'notice'
  readonly summary: string
}

/**
 * A notice source with its summary bounded for the chat's collapsed row.
 * @param kind - the frame's stable producer kind.
 * @param summary - the one-line summary.
 * @returns the source object the model and chat row carry.
 */
export function noticeSource<K extends FrameNoticeKind>(kind: K, summary: string): FrameNoticeSource<K> {
  return { kind, form: 'notice', summary: boundContextSummary(summary) }
}

/**
 * Build one user-role notice context message for a step.
 * @param text - what the model reads.
 * @param source - the notice source naming the row.
 * @returns the message DSH appends after the person's message.
 */
export function noticeMessage(text: string, source: FrameNoticeSource): ReturnType<typeof createUserMessage> {
  return createUserMessage({ content: [{ type: 'text', text }], source })
}

/** The part of one logged session event the frame reads: its type, when it happened, and its data. */
export interface SessionEventLike {
  readonly type: string
  readonly time: number
  readonly data: unknown
}

/** The part of a DSH session the frame reads: how far it has logged, and one event by its position. */
export interface SessionLike {
  readonly id: string
  readonly seq: number
  eventAt(seq: number): SessionEventLike | undefined
}

/**
 * Whether a message handed to a step is one a person wrote (its source is `user`), not context a plugin added.
 * @param message - one claimed message from a step's decision.
 * @returns true for a message from the person.
 */
export function isFromPerson(message: unknown): boolean {
  const source = message !== null && typeof message === 'object' ? (message as { source?: unknown }).source : undefined
  return source !== null && typeof source === 'object' && (source as { kind?: unknown }).kind === 'user'
}

/**
 * When a message carried by this step entered the agent's inbox, read from the session's durable inbox events.
 * @param session - the chat's session.
 * @param messages - the messages entering the step.
 * @param scan - how many of the newest events to read; a turn of tool calls can be long.
 * @returns the insertion time, or undefined when the session recorded no matching insertion.
 */
export function messagesArrivedAt(session: SessionLike, messages: readonly unknown[], scan = 400): number | undefined {
  const ids = new Set<string>()
  for (const message of messages) {
    if (!isFromPerson(message)) continue
    const id = message !== null && typeof message === 'object' ? (message as { id?: unknown }).id : undefined
    if (typeof id === 'string' && id !== '') ids.add(id)
  }
  if (ids.size === 0) return undefined
  for (let seq = session.seq - 1; seq >= 0 && session.seq - 1 - seq < scan; seq -= 1) {
    const event = session.eventAt(seq)
    if (event?.type !== 'agent/inbox/spliced') continue
    const data = event.data !== null && typeof event.data === 'object' ? event.data as { inserted?: unknown } : undefined
    const inserted = Array.isArray(data?.inserted) ? data.inserted : []
    for (const item of inserted) {
      const id = item !== null && typeof item === 'object' ? (item as { id?: unknown }).id : undefined
      if (typeof id === 'string' && ids.has(id)) return event.time
    }
  }
  return undefined
}

/** Whether and with which messages the loop enters a step. */
export type PreStepDecision =
  | { readonly kind: 'reject' }
  | { readonly kind: 'enter'; readonly messages: readonly unknown[] }

/** The pre-step payload the frame reads: the agent (and so its session), the turn and the step. */
export interface PreStepPayload {
  readonly agent: { readonly session: SessionLike }
  readonly turn: number
  readonly step: number
}

/** `ctx.on('agent/pre-step', ...)`: DSH's agent-scoped waterfall before each model step. */
export interface PreStepEvents {
  on(
    name: 'agent/pre-step',
    listener: (payload: PreStepPayload, next: () => Promise<PreStepDecision>) => Promise<PreStepDecision>,
  ): () => void
}
