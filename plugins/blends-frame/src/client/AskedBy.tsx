/**
 * "Asked by Dana" under a chat answer in a shared box (WebBoxes spec 039, the Host's ../speaker.ts): DSH draws the `conversation.chat.turnTail` slot once
 * per completed turn; this reads who started each turn of the chat from the Host (one read per chat, shared by its turns, read again when a turn is
 * not named yet). Renders nothing on a laptop or for a turn nobody in a shared box started (a task, a timer, MCP).
 */

import { useEffect, useState } from 'react'
import { FRAME_SPEAKER_PATH } from '../contract.ts'

export interface AskedByProps {
  readonly sessionId: string
  readonly turn: { readonly turn: number; readonly status: 'open' | 'closed' | 'unknown' }
}

type Turns = Readonly<Record<string, string>>

/** The newest answer per chat, and the read in flight. */
const cache = new Map<string, { readonly at: number; readonly turns: Promise<Turns> }>()
/** A chat's names are read again after this, when a turn asks for one it does not have. */
const STALE_MS = 2000

async function read(sessionId: string): Promise<Turns> {
  const response = await fetch(`${FRAME_SPEAKER_PATH}?session=${encodeURIComponent(sessionId)}`, { credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) return {}
  const body = await response.json() as { turns?: unknown }
  if (body.turns === null || typeof body.turns !== 'object') return {}
  return Object.fromEntries(Object.entries(body.turns as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

function turnsOf(sessionId: string, fresh: boolean): Promise<Turns> {
  const known = cache.get(sessionId)
  if (known !== undefined && (!fresh || Date.now() - known.at < STALE_MS)) return known.turns
  const turns = read(sessionId).catch(() => ({}))
  cache.set(sessionId, { at: Date.now(), turns })
  return turns
}

export function AskedBy({ sessionId, turn }: AskedByProps) {
  const [name, setName] = useState<string | undefined>(undefined)
  useEffect(() => {
    let live = true
    const look = async (fresh: boolean): Promise<boolean> => {
      const found = (await turnsOf(sessionId, fresh))[String(turn.turn)]
      if (live && found !== undefined) setName(found)
      return found !== undefined
    }
    // A turn that just ended may have been named a moment ago: look again once, then leave it.
    void look(false).then((found) => { if (!found && live) window.setTimeout(() => { void look(true) }, STALE_MS) })
    return () => { live = false }
  }, [sessionId, turn.turn])
  if (name === undefined) return null
  return <div className="acrylBlendsAskedBy">Asked by {name}</div>
}
