/**
 * In a shared box (WebBoxes spec 039) every message names who wrote it: at the composer's send gesture this page tells the frame's Host which chat a
 * message from its person is about to reach (../speaker.ts), and the Host adds a small "From <name>" row the agent and everyone else read. Renders
 * nothing; a note the Host never gets costs the name, never the message. Off on a laptop (no person from a gate) and for a slash command.
 */

import { useEffect } from 'react'
import { FRAME_SPEAKER_PATH } from '../contract.ts'
import { carriesSelection } from './selection.ts'
import { isSendGesture } from './SelectionChip.tsx'

export interface SpeakerNoteProps {
  readonly sessionId: string
  /** Whether this page's person came through a gate with a name. */
  readonly named: () => boolean
  /** The composer's draft as it is now. */
  readonly draft: () => string | undefined
}

export function SpeakerNote({ sessionId, named, draft }: SpeakerNoteProps) {
  useEffect(() => {
    const onGesture = (event: Event): void => {
      if (!isSendGesture(event) || !named() || !carriesSelection(draft() ?? '')) return
      void fetch(FRAME_SPEAKER_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ session: sessionId }),
      }).catch(() => {})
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
