/**
 * In a shared box (WebBoxes spec 039) every message names who wrote it: at the composer's send gesture this page tells the frame's Host which chat a
 * message from its person is about to reach (../speaker.ts); the Host pairs the note with the turn so "Asked by <name>" shows under the answer and
 * the agent reads the name from its pre-step context (../speaker-context.ts). While a named person's page is here it arms the chat so a late note
 * hand-off is waited for briefly. Renders nothing; a note the Host never gets costs the name, never the message. Off on a laptop (no person from
 * a gate) and for a slash command.
 */

import { useEffect, useSyncExternalStore } from 'react'
import { SPEAKER_ARM_REARM_MS } from '../contract.ts'
import { carriesSelection } from './selection.ts'
import { isSendGesture } from './SelectionChip.tsx'
import { armSpeaker, disarmSpeaker, noteSpeaker } from './speaker.ts'

export interface SpeakerNoteProps {
  readonly sessionId: string
  /** Whether this page's person came through a gate with a name. */
  readonly named: () => boolean
  /** Subscribe to the page's presence, so `named` updates when the gate's person is known. */
  readonly subscribe: (listener: () => void) => () => void
  /** The page's presence tab id, which keeps this page's arm apart from another's. */
  readonly tab?: string
  /** The composer's draft as it is now. */
  readonly draft: () => string | undefined
}

const fetcher = (request: string, init?: RequestInit): Promise<Response> => fetch(request, init)

export function SpeakerNote({ sessionId, named, subscribe, tab, draft }: SpeakerNoteProps) {
  const namedNow = useSyncExternalStore(subscribe, named, named)
  useEffect(() => {
    if (!namedNow) return undefined
    const beat = (): void => { void armSpeaker(fetcher, sessionId, tab) }
    beat()
    const timer = setInterval(beat, SPEAKER_ARM_REARM_MS)
    return () => {
      clearInterval(timer)
      void disarmSpeaker(fetcher, sessionId, tab)
    }
  }, [sessionId, namedNow, tab])
  useEffect(() => {
    const onGesture = (event: Event): void => {
      if (!isSendGesture(event) || !named() || !carriesSelection(draft() ?? '')) return
      void noteSpeaker(fetcher, sessionId)
    }
    window.addEventListener('keydown', onGesture, true)
    window.addEventListener('click', onGesture, true)
    return () => {
      window.removeEventListener('keydown', onGesture, true)
      window.removeEventListener('click', onGesture, true)
    }
  }, [sessionId, named, draft])
  return null
}
