/**
 * Who asked each turn of a chat in a shared box (WebBoxes spec 039): several people talk to the same agent in the same chat, so each turn names the
 * person who started it ("Asked by Dana"), under the answer, for everyone attached, and the agent itself reads the name from the pre-step context
 * (./speaker-context.ts).
 *
 * The composer's send gesture posts the chat's id to the Host out of band (`note`), and the Host, which hears the chat's `turn/start` on
 * `session/event` (as the auto-save does), gives the newest note to that turn. The note and the prompt race to the Host from the same gesture: a
 * note up to {@link RACE_MS} before or after the turn's start belongs to it. The page arms its chat while a named person is on it, so the
 * pre-step waits briefly for a hand-off still on its way. Without a gate (a laptop: one person) nothing is noted or armed.
 */

/** The person a note names, as the gate told the Host. */
export interface Speaker {
  readonly id: string | undefined
  readonly name: string
}

/** How far apart a note and its turn's start may be. */
export const RACE_MS = 5000
/** How long a step waits for a late speaker note when the chat's page is armed. */
export const SPEAKER_WAIT_MS = 1000
const WAIT_POLL_MS = 10
/** Turns remembered per chat; older ones are forgotten (the row then says nothing). */
const KEPT_TURNS = 500

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

export class TurnSpeakers {
  private readonly notes = new Map<string, { readonly at: number; readonly speaker: Speaker }>()
  private readonly waiting = new Map<string, { readonly at: number; readonly turn: number }>()
  private readonly turns = new Map<string, Map<number, Speaker>>()
  private readonly armed = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  /** A page with a named person is here: its coming send may post a note after its turn has started. */
  arm(session: string): void {
    this.armed.set(session, (this.armed.get(session) ?? 0) + 1)
  }

  /** A page left or lost its named person: one fewer late note hand-off is expected. */
  disarm(session: string): void {
    const count = (this.armed.get(session) ?? 0) - 1
    if (count > 0) this.armed.set(session, count)
    else this.armed.delete(session)
  }

  /** The page's send gesture: the gate's person is about to start a turn in this chat. */
  note(session: string, speaker: Speaker): void {
    const at = this.now()
    const turn = this.waiting.get(session)
    if (turn !== undefined && at - turn.at <= RACE_MS) {
      this.waiting.delete(session)
      this.give(session, turn.turn, speaker)
      return
    }
    this.notes.set(session, { at, speaker })
  }

  /** The chat started a turn: the fresh note is its person's; with none yet, the turn waits for one a moment. */
  started(session: string, turn: number): void {
    const at = this.now()
    const note = this.notes.get(session)
    this.notes.delete(session)
    if (note !== undefined && at - note.at <= RACE_MS) this.give(session, turn, note.speaker)
    else this.waiting.set(session, { at, turn })
  }

  /** Who asked each turn of a chat, by turn number. */
  of(session: string): Readonly<Record<number, string>> {
    const turns = this.turns.get(session)
    return turns === undefined ? {} : Object.fromEntries([...turns].map(([turn, speaker]) => [turn, speaker.name]))
  }

  /**
   * The person who asked this turn, for its pre-step context. A note that arrived before or at `turn/start` is already paired; when the turn
   * is waiting for a note and a named page is armed, wait up to `waitMs` for the hand-off still on its way.
   * @param session - the chat's session id.
   * @param turn - the turn whose step carries the person's message.
   * @param waitMs - the longest wait for a late note.
   * @returns the speaker, or undefined for a turn nobody noted.
   */
  async speakerFor(session: string, turn: number, waitMs: number = SPEAKER_WAIT_MS): Promise<Speaker | undefined> {
    const immediate = this.turns.get(session)?.get(turn)
    if (immediate !== undefined) return immediate
    if ((this.armed.get(session) ?? 0) === 0) return undefined
    if (this.waiting.get(session)?.turn !== turn) return undefined
    const until = Date.now() + waitMs
    while (Date.now() < until) {
      await pause(WAIT_POLL_MS)
      if ((this.armed.get(session) ?? 0) === 0) return undefined
      const found = this.turns.get(session)?.get(turn)
      if (found !== undefined) return found
      if (this.waiting.get(session)?.turn !== turn) break
    }
    return this.turns.get(session)?.get(turn)
  }

  /** For tests and diagnostics: how many chats are armed by a named page. */
  get armedSize(): number {
    return this.armed.size
  }

  private give(session: string, turn: number, speaker: Speaker): void {
    let turns = this.turns.get(session)
    if (turns === undefined) this.turns.set(session, turns = new Map())
    turns.set(turn, speaker)
    if (turns.size > KEPT_TURNS) turns.delete(turns.keys().next().value as number)
  }
}

/** A `turn/start` session event's turn number, or undefined for any other event. */
export function startedTurn(event: { readonly type: string; readonly data: unknown }): number | undefined {
  if (event.type !== 'turn/start') return undefined
  const turn = event.data !== null && typeof event.data === 'object' ? (event.data as { turn?: unknown }).turn : undefined
  return typeof turn === 'number' && Number.isInteger(turn) ? turn : undefined
}
