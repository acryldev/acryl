/**
 * Who asked each turn of a chat in a shared box (WebBoxes spec 039): several people talk to the same agent in the same chat, so each turn names the
 * person who started it ("Asked by Dana"), under the answer, for everyone attached.
 *
 * The composer's send gesture posts the chat's id to the Host out of band (`note`), and the Host, which hears the chat's `turn/start` on
 * `session/event` (as the auto-save does), gives the newest note to that turn. The note and the prompt race to the Host from the same gesture: a
 * note up to {@link RACE_MS} before or after the turn's start belongs to it. Without a gate (a laptop: one person) nothing is noted.
 *
 * (T109 measured that the frame's `agent/pre-step` hook is reached for a box's chat; this row still reads `turn/start`, so it labels the turn
 * under the answer. Feeding the name to the agent as pre-step context is not done here.)
 */

/** The person a note names, as the gate told the Host. */
export interface Speaker {
  readonly id: string | undefined
  readonly name: string
}

/** How far apart a note and its turn's start may be. */
export const RACE_MS = 5000
/** Turns remembered per chat; older ones are forgotten (the row then says nothing). */
const KEPT_TURNS = 500

export class TurnSpeakers {
  private readonly notes = new Map<string, { readonly at: number; readonly speaker: Speaker }>()
  private readonly waiting = new Map<string, { readonly at: number; readonly turn: number }>()
  private readonly turns = new Map<string, Map<number, Speaker>>()

  constructor(private readonly now: () => number = Date.now) {}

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
