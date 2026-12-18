/**
 * A DSH session log (format version 4) as data. The file is JSON lines: a `session` header, then one event per line. An event's number
 * (`seq`) is its line, counted from the header as 0, which is what `sourceEventSeqs` and `surfaceOp` ranges in the log refer to.
 *
 * This reads the shape only; it imports nothing from DSH, so the converter does not add to the DSH import ceiling (`scripts/verify-layout.mjs`).
 */

export interface DshHeader {
  readonly type: 'session'
  /** The format version; the files write it as the number 4. */
  readonly version: number | string
  readonly id: string
  readonly [key: string]: unknown
}

export interface DshEvent {
  /** The event's own `seq` when the row carries one (a log on disk does), else its line number: the recorded snapshots strip it. */
  readonly seq: number
  /** Unix milliseconds, when the row carries it. */
  readonly time?: number
  readonly type: string
  readonly data: Readonly<Record<string, unknown>>
  /** Absent or `'append'` for an ordinary event; an object (`{ op: 'replace' | 'delete', ... }`) when the event changes earlier model-visible messages. */
  readonly surfaceOp?: unknown
}

export interface DshLog {
  readonly header: DshHeader
  readonly events: readonly DshEvent[]
  /** The text the log was read from, exactly. */
  readonly text: string
}

/** The only format version this build moves. */
export const DSH_LOG_VERSION = '4'

export class DshLogError extends Error {
  override readonly name = 'DshLogError'
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseDshLog(text: string): DshLog {
  const lines = text.split('\n').filter((line) => line.trim() !== '')
  if (lines.length === 0) throw new DshLogError('the session log is empty')
  const parsed = lines.map((line, index) => {
    try {
      return JSON.parse(line) as unknown
    } catch {
      throw new DshLogError(`line ${index} of the session log is not JSON`)
    }
  })
  const header = parsed[0]
  if (!isRecord(header) || header.type !== 'session' || typeof header.id !== 'string' || (typeof header.version !== 'string' && typeof header.version !== 'number')) {
    throw new DshLogError('the session log does not start with a session header')
  }
  if (String(header.version) !== DSH_LOG_VERSION) {
    throw new DshLogError(`the session log is format version ${header.version}; this build moves version ${DSH_LOG_VERSION}`)
  }
  const events = parsed.slice(1).map((value, index): DshEvent => {
    if (!isRecord(value) || typeof value.type !== 'string') throw new DshLogError(`line ${index + 1} of the session log is not an event`)
    return {
      seq: typeof value.seq === 'number' ? value.seq : index + 1,
      ...(typeof value.time === 'number' ? { time: value.time } : {}),
      type: value.type,
      data: isRecord(value.data) ? value.data : {},
      ...(value.surfaceOp === undefined ? {} : { surfaceOp: value.surfaceOp }),
    }
  })
  return { header: header as DshHeader, events, text }
}
