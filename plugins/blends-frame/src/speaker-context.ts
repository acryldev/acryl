/**
 * Who asked, delivered to the agent as a durable context message at the step that reads the person's message (WebBoxes spec 039). The composer's
 * send gesture posts the speaker note out of band (./speaker.ts); the Host pairs it with the turn and, here, appends a notice message whose source
 * is not `user`, the way ./selection-context.ts adds the picked element. The person's own message keeps their exact words, and DSH's Chat view
 * hides ordinary context rows while the Trajectory view and the model carry the speaker's name.
 */
import { isFromPerson, noticeMessage, noticeSource, type PreStepEvents } from './pre-step.ts'
import type { TurnSpeakers } from './speaker.ts'

const cleanName = (name: string): string => name.replace(/\s+/gu, ' ').trim().slice(0, 80) || 'someone'

/** What the agent reads: one line naming the person who asked this message. */
export function speakerModelText(name: string): string {
  return `This message was asked by ${cleanName(name)}.`
}

/** The durable source of the injected message: a stable producer kind and a notice summary for the collapsed chat row. */
export function speakerSource(name: string): {
  readonly kind: 'acryl-speaker'
  readonly form: 'notice'
  readonly summary: string
} {
  return noticeSource('acryl-speaker', `Asked by ${cleanName(name)}`)
}

/**
 * Queue the speaker's name as context on the step that carries the person's message.
 * @param ctx - the frame's host context, whose events are DSH's.
 * @param speakers - the turn speakers noted from the frame's send gesture.
 * @param report - where a failed context hand-off is logged.
 * @returns the disposer of the listener.
 */
export function installSpeakerContext(
  ctx: object,
  speakers: TurnSpeakers,
  report: (cause: unknown) => void,
): () => void {
  const events = ctx as PreStepEvents
  return events.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision
    try {
      if (!decision.messages.some(isFromPerson)) return decision
      const speaker = await speakers.speakerFor(payload.agent.session.id, payload.turn)
      if (speaker === undefined) return decision
      return {
        ...decision,
        messages: [
          ...decision.messages,
          noticeMessage(speakerModelText(speaker.name), speakerSource(speaker.name)),
        ],
      }
    } catch (cause) {
      report(cause)
      return decision
    }
  })
}
