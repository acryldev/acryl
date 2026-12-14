/**
 * Who wrote a chat message in a shared box (WebBoxes spec 039): several people talk to the same agent in the same chat, so each message from a
 * person carries a small context row naming them ("From Alex"), which everyone attached sees and the agent reads.
 *
 * It works like the element pick (./selection-context.ts): the composer's send gesture posts the chat's id to the Host out of band, the Host notes
 * who posted it (the gate's person, `currentPerson`), and the next `agent/pre-step` of that chat takes the note once and queues a user-role message
 * whose source is not `user`. The person's message keeps exactly their words. A note posted after that message was logged, or older than
 * {@link MAX_AGE_MS}, belongs to no message and is dropped. Without a gate (a laptop: one person) nothing is noted.
 */
import { boundContextSummary, createUserMessage, type ContextFormed } from '@deepseek-ai/dsh-llm'
import { MAX_AGE_MS, type PreStepEvents } from './selection-context.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** Who in a shared box wrote the message before it; one producer, one form (see ./speaker.ts). */
    'acryl-speaker': { kind: 'acryl-speaker' } & ContextFormed
  }
}

/** The person a note names, as the gate told the Host. */
export interface Speaker {
  readonly id: string | undefined
  readonly name: string
}

interface Pending {
  readonly at: number
  readonly speaker: Speaker
}

/** The notes waiting for their step, one per chat, consumed once. */
export class SpeakerInbox {
  private readonly pending = new Map<string, Pending>()

  add(session: string, speaker: Speaker, now: number = Date.now()): void {
    this.pending.set(session, { at: now, speaker })
  }

  /**
   * The note that belongs to the message the chat logged at `messageAt`, once. The note and the message leave the page in the same gesture and race
   * to the Host, so a note up to {@link RACE_MS} after the message still belongs to it.
   */
  take(session: string, messageAt: number, now: number = Date.now()): Speaker | undefined {
    const entry = this.pending.get(session)
    if (entry === undefined) return undefined
    this.pending.delete(session)
    if (entry.at > messageAt + RACE_MS || now - entry.at > MAX_AGE_MS) return undefined
    return entry.speaker
  }

  /** {@link take}, waiting up to `ms` for a note still on its way (the first step of a turn starts as soon as the message is logged). */
  async takeSoon(session: string, messageAt: number, ms: number): Promise<Speaker | undefined> {
    const until = Date.now() + ms
    for (;;) {
      if (this.pending.has(session)) return this.take(session, messageAt)
      if (Date.now() >= until) return undefined
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }

  /** Whether anyone in this box ever posted a note: only then is a step worth waiting for one (a laptop, or a chat driven by MCP alone, never waits). */
  get used(): boolean {
    return this.everUsed
  }

  private everUsed = false

  /** Record a note (see {@link add}) and remember that this box has people who send them. */
  note(session: string, speaker: Speaker, now: number = Date.now()): void {
    this.everUsed = true
    this.add(session, speaker, now)
  }
}

const sourceKindOf = (message: unknown): string => {
  const source = message !== null && typeof message === 'object' ? (message as { source?: { kind?: unknown } }).source : undefined
  return typeof source?.kind === 'string' ? source.kind : '?'
}

/** Whether a message handed to a step is one a person wrote (its source is `user`), not context a plugin added. */
export function isFromPerson(message: unknown): boolean {
  const source = message !== null && typeof message === 'object' ? (message as { source?: unknown }).source : undefined
  return source !== null && typeof source === 'object' && (source as { kind?: unknown }).kind === 'user'
}

/** How long after its message a note may arrive and still name it. */
export const RACE_MS = 5000
/** How long the first step of a turn waits for a note still on its way. */
export const WAIT_MS = 1500

/** What the agent reads, and the row everyone sees. */
export function speakerText(speaker: Speaker): string {
  return `From ${speaker.name}: the message above was written by ${speaker.name}, one of the people working in this box together.`
}

export function speakerSource(speaker: Speaker): { readonly kind: 'acryl-speaker'; readonly form: 'notice'; readonly summary: string } {
  return { kind: 'acryl-speaker', form: 'notice', summary: boundContextSummary(`From ${speaker.name}`) }
}

/** Queue the note at the step that reads its message. @returns the listener's disposer. */
export function installSpeakerContext(ctx: object, inbox: SpeakerInbox, report: (cause: unknown) => void, trace: (line: string) => void = () => {}): () => void {
  const events = ctx as PreStepEvents
  return events.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    try {
      // A step that carries a new message from a person (the loop hands it to the step; it is logged after) is the one the note belongs to.
      const fromPerson = decision.messages.some(isFromPerson)
      if (inbox.used) trace(`pre-step turn ${String(payload.turn)} step ${String(payload.step)}: ${String(decision.messages.length)} messages, from a person: ${String(fromPerson)}, sources: ${decision.messages.map(sourceKindOf).join(',')}`)
      if (!fromPerson) return decision
      const session = payload.agent.session
      const speaker = inbox.used ? await inbox.takeSoon(session.id, Date.now(), WAIT_MS) : undefined
      trace(`pre-step ${session.id}: note ${speaker === undefined ? 'none' : 'taken'}`)
      if (speaker === undefined) return decision
      return {
        ...decision,
        messages: [...decision.messages, createUserMessage({ content: [{ type: 'text', text: speakerText(speaker) }], source: speakerSource(speaker) })],
      }
    } catch (cause) {
      report(cause)
      return decision
    }
  })
}
