/**
 * An attached agent's session, shared read-only (WebBoxes spec 039 step 6, attach level 2). The person's `acryl attach` sends its turns through
 * webboxes.ai and the runner; this keeps them in memory per tab (never on disk) for the people allowed to see them: the person and box level 2
 * (Prompt) or more. A tab's events go when its agent leaves or drops to visibility 1, and with its presence row (`Presence` drops both when the
 * agent stops beating for `AWAY_MS`).
 */

import { SESSION_EVENT_TEXT_MAX, type SessionEvent, type SessionView } from './contract.ts'

/** The lowest box level that may read someone else's shared session (Prompt); Watch may not, as a session can quote what watching hides. */
export const SESSION_MIN_LEVEL = 2
/** What the frame holds per tab: the newest events, at most this many and this much text. */
export const SESSION_HOLD_EVENTS = 200
export const SESSION_HOLD_BYTES = 512 * 1024
/** What one read gives at most; the reader asks again with `after=last`. */
export const SESSION_READ_EVENTS = 100
export const SESSION_READ_BYTES = 256 * 1024

interface Shared {
  readonly owner: string | null
  name: string | null
  agent: string
  status: string
  events: SessionEvent[]
  bytes: number
}

const sizeOf = (event: SessionEvent): number => event.text.length + (event.tool?.length ?? 0) + 64

export class SessionShare {
  private readonly tabs = new Map<string, Shared>()

  /** A beat from the person's agent: at visibility 2 append the new events (n above what is held), at 1 drop the tab. Answers the highest n held. */
  beat(input: { tab: string; owner: string | null; name: string | null; agent: string; status: string; visibility: 1 | 2; events: readonly SessionEvent[] }): number {
    const known = this.tabs.get(input.tab)
    if (input.visibility === 1 || (known !== undefined && known.owner !== input.owner)) {
      this.tabs.delete(input.tab)
      if (input.visibility === 1) return 0
    }
    const tab = this.tabs.get(input.tab) ?? { owner: input.owner, name: input.name, agent: input.agent, status: input.status, events: [], bytes: 0 }
    Object.assign(tab, { name: input.name, agent: input.agent, status: input.status })
    let last = tab.events.at(-1)?.n ?? 0
    for (const event of input.events) {
      if (event.n <= last) continue
      tab.events.push(event)
      tab.bytes += sizeOf(event)
      last = event.n
    }
    while (tab.events.length > SESSION_HOLD_EVENTS || tab.bytes > SESSION_HOLD_BYTES) tab.bytes -= sizeOf(tab.events.shift()!)
    this.tabs.set(input.tab, tab)
    return last
  }

  /** Whether a tab's session is shared now (its presence row says so). */
  has(tab: string): boolean {
    return this.tabs.has(tab)
  }

  /** The agent left, or its presence row went: its session goes with it. */
  left(tab: string): void {
    this.tabs.delete(tab)
  }

  /** What a viewer may read: undefined when there is no such shared tab (the same for "not shared"), 'refused' when the viewer may not see it. */
  read(input: { tab: string; owner: string; after: number; viewer: string | null; level: number | null }): SessionView | 'refused' | undefined {
    const tab = this.tabs.get(input.tab)
    if (input.viewer !== input.owner && (input.level ?? 0) < SESSION_MIN_LEVEL) return 'refused'
    if (tab === undefined || tab.owner !== input.owner) return undefined
    const events: SessionEvent[] = []
    let bytes = 0
    for (const event of tab.events) {
      if (event.n <= input.after) continue
      if (events.length === SESSION_READ_EVENTS || bytes + sizeOf(event) > SESSION_READ_BYTES) break
      events.push(event)
      bytes += sizeOf(event)
    }
    return { agent: tab.agent, status: tab.status, owner: input.owner, name: tab.name, visibility: 2, last: tab.events.at(-1)?.n ?? 0, events }
  }
}

/** Events as the runner passes them on, or a reason to refuse the whole call (400): at most `max`, each well formed, text at most 4000 characters. */
export function parseSessionEvents(body: unknown, max: number): SessionEvent[] | string {
  const list = (body as { events?: unknown } | null)?.events
  if (list === undefined) return []
  if (!Array.isArray(list)) return 'events must be a list'
  if (list.length > max) return `at most ${max} events in one call`
  const events: SessionEvent[] = []
  for (const raw of list as unknown[]) {
    const e = raw as Record<string, unknown> | null
    if (e === null || typeof e !== 'object') return 'an event must be an object'
    const { n, at, kind, text, tool, ok } = e
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) return 'an event needs n, an integer from 1'
    if (typeof at !== 'number' || !Number.isFinite(at)) return 'an event needs at, a time in ms'
    if (kind !== 'user' && kind !== 'assistant' && kind !== 'tool' && kind !== 'result' && kind !== 'note') return 'an event kind is user, assistant, tool, result or note'
    if (typeof text !== 'string' || text.length > SESSION_EVENT_TEXT_MAX) return `an event text is a string of at most ${SESSION_EVENT_TEXT_MAX} characters`
    if (tool !== undefined && (typeof tool !== 'string' || tool.length > 60)) return 'a tool name is at most 60 characters'
    if (ok !== undefined && typeof ok !== 'boolean') return 'ok is true or false'
    events.push({ n, at, kind, text, ...(typeof tool === 'string' ? { tool } : {}), ...(typeof ok === 'boolean' ? { ok } : {}) })
  }
  return events
}
