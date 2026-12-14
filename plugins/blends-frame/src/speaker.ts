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
import { lastHumanMessageAt, MAX_AGE_MS, type PreStepEvents } from './selection-context.ts'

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

  /** The note that belongs to the message the chat logged at `messageAt`, once. */
  take(session: string, messageAt: number, now: number = Date.now()): Speaker | undefined {
    const entry = this.pending.get(session)
    if (entry === undefined) return undefined
    this.pending.delete(session)
    if (entry.at > messageAt || now - entry.at > MAX_AGE_MS) return undefined
    return entry.speaker
  }
}

/** What the agent reads, and the row everyone sees. */
export function speakerText(speaker: Speaker): string {
  return `From ${speaker.name}: the message above was written by ${speaker.name}, one of the people working in this box together.`
}

export function speakerSource(speaker: Speaker): { readonly kind: 'acryl-speaker'; readonly form: 'notice'; readonly summary: string } {
  return { kind: 'acryl-speaker', form: 'notice', summary: boundContextSummary(`From ${speaker.name}`) }
}

/** Queue the note at the step that reads its message. @returns the listener's disposer. */
export function installSpeakerContext(ctx: object, inbox: SpeakerInbox, report: (cause: unknown) => void): () => void {
  const events = ctx as PreStepEvents
  return events.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    try {
      const session = payload.agent.session
      const messageAt = lastHumanMessageAt(session)
      if (messageAt === undefined) return decision
      const speaker = inbox.take(session.id, messageAt)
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
