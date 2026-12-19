/**
 * The browser's side of the shared-box speaker note (../speaker.ts, ../speaker-context.ts): a named person's page arms its chat while it is here,
 * and a send gesture posts the chat id so the Host can pair the note with the turn and queue the speaker as agent context.
 */

import { FRAME_SPEAKER_ARM_PATH, FRAME_SPEAKER_PATH } from '../contract.ts'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/**
 * Tell the Host a named person's page is here: its coming send may post a speaker note after the turn has started, and the pre-step waits
 * briefly for it only while the chat is armed.
 * @param fetcher - the page's fetch.
 * @param session - the chat the composer belongs to.
 * @returns whether the Host took the note.
 */
export async function armSpeaker(fetcher: FetchLike, session: string): Promise<boolean> {
  try {
    const response = await fetcher(FRAME_SPEAKER_ARM_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ session }),
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Tell the Host a named person's page left: no late speaker note is expected for this chat.
 * @param fetcher - the page's fetch.
 * @param session - the chat the composer belonged to.
 * @returns whether the Host took the note.
 */
export async function disarmSpeaker(fetcher: FetchLike, session: string): Promise<boolean> {
  try {
    const response = await fetcher(`${FRAME_SPEAKER_ARM_PATH}?session=${encodeURIComponent(session)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive: true,
      headers: { Accept: 'application/json' },
    })
    return response.ok
  } catch {
    return false
  }
}

/**
 * Hand the sender's chat id to the Host at the send gesture, before the composer sends: the Host pairs it with the turn that reads this message.
 * Nothing awaits the answer, so a hand-off that fails costs only the name, never the person's message.
 * @param fetcher - the page's fetch.
 * @param session - the chat being sent to.
 * @returns whether the Host took the note.
 */
export async function noteSpeaker(fetcher: FetchLike, session: string): Promise<boolean> {
  try {
    const response = await fetcher(FRAME_SPEAKER_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ session }),
    })
    return response.ok
  } catch {
    return false
  }
}
