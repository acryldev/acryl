/**
 * Who has this app's frame open right now (WebBoxes spec 039: a box is a session people attach to). Each open frame page asks the Host, in a long poll
 * like the app's reload (`./app-reload.ts`), for the people here; asking is being here. A page that stops asking (closed, offline, detached) is gone
 * after `AWAY_MS`. The person comes from the gate in front of a hosted box (`@acryldev/node-server`'s `currentPerson`); without a gate everyone is the
 * one local person, and the list holds one entry per open page with no name.
 */

import type { AgentPresenceStatus, PresenceView, PresentPerson, SessionEvent } from './contract.ts'
import { SessionShare } from './session-share.ts'

/** How long a page that stopped asking still counts as here: longer than one long poll plus a retry. */
export const AWAY_MS = 40_000

/** Who asks: the gate's person (or nothing, for the local person) and the page's own id. */
export interface Asker {
  readonly tab: string
  readonly id: string | undefined
  readonly name: string | undefined
  readonly level: number | undefined
  /** An attached coding agent's name (`acryl attach`), with what it is doing; absent for a page. */
  readonly agent?: string
  readonly status?: AgentPresenceStatus
}

interface Entry extends Asker {
  readonly since: number
  seen: number
}

const TAB = /^[A-Za-z0-9_-]{8,64}$/u
const AGENT = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u

/** An agent's name as `acryl attach` sends it: letters, digits, spaces, dots, dashes, at most 40. */
export const validAgent = (agent: string | undefined): agent is string => agent !== undefined && AGENT.test(agent)

/** A page id is the page's own random string; anything else is not counted. */
export const validTab = (tab: string | undefined): tab is string => tab !== undefined && TAB.test(tab)

export class Presence {
  private seq = 0
  private readonly entries = new Map<string, Entry>()
  private readonly waiters = new Set<() => void>()
  /** Attached agents' shared sessions (level 2), which go with their presence row. */
  readonly sessions = new SessionShare()

  constructor(private readonly now: () => number = Date.now) {}

  /** The people here, one row per person (a person with two pages open is here once, since their first page). */
  view(): PresenceView {
    const people = new Map<string, PresentPerson>()
    for (const entry of this.entries.values()) {
      const person = entry.id ?? `tab:${entry.tab}`
      const key = entry.agent === undefined ? person : `${person}\u0000${entry.agent}`
      const known = people.get(key)
      if (known !== undefined && known.since <= entry.since) continue
      const agentRow = entry.agent !== undefined
      people.set(key, { id: entry.id ?? null, name: entry.name ?? null, level: entry.level ?? null, since: entry.since, agent: entry.agent ?? null, status: entry.status ?? null, tab: agentRow ? entry.tab : null, shared: agentRow && this.sessions.has(entry.tab) })
    }
    return { seq: this.seq, people: [...people.values()].sort((a, b) => a.since - b.since) }
  }

  /** A page asked: it is here. A page new here, or back after being away, changes the list. */
  seen(asker: Asker): void {
    this.sweep()
    const at = this.now()
    const known = this.entries.get(asker.tab)
    if (known !== undefined && known.id === asker.id && known.level === asker.level && known.name === asker.name && known.agent === asker.agent && known.status === asker.status) {
      known.seen = at
      return
    }
    this.entries.set(asker.tab, { ...asker, since: known?.since ?? at, seen: at })
    this.changed()
  }

  /** An attached agent's session beat: its new events at visibility 2, or none at 1. Starting or stopping to share changes the list, so viewers see the View button come and go. */
  share(input: { tab: string; owner: string | null; name: string | null; agent: string; status: string; visibility: 1 | 2; events: readonly SessionEvent[] }): number {
    const before = this.sessions.has(input.tab)
    const last = this.sessions.beat(input)
    if (this.sessions.has(input.tab) !== before) this.changed()
    return last
  }

  /** A page said it is leaving (closed, detached). */
  left(tab: string): void {
    this.sessions.left(tab)
    if (this.entries.delete(tab)) this.changed()
  }

  /** Drop pages that stopped asking. Called on every ask and by the Host's timer. */
  sweep(): void {
    const cutoff = this.now() - AWAY_MS
    let dropped = false
    for (const [tab, entry] of this.entries) {
      if (entry.seen < cutoff) {
        this.entries.delete(tab)
        this.sessions.left(tab)
        dropped = true
      }
    }
    if (dropped) this.changed()
  }

  /** The list once it differs from `after`, or as it is after `ms`. */
  async wait(after: number, ms: number): Promise<PresenceView> {
    if (after !== this.seq) return this.view()
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, ms)
      function done(): void {
        clearTimeout(timer)
        waiters.delete(done)
        resolve()
      }
      const waiters = this.waiters
      waiters.add(done)
    })
    return this.view()
  }

  private changed(): void {
    this.seq += 1
    for (const wake of [...this.waiters]) wake()
  }
}
