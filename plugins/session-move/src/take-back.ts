/**
 * Continue here (webboxesai spec 030 FR-022): the box releases the session (it closes its writer, snapshots, keeps that copy and stops running the
 * thread; the platform turns the lease to `local`) and hands the copy over. The copy is checked against its declared size and hash, kept on disk
 * before anything else happens, read through durable's API, and the turns the box ran are appended to the local DSH session through DSH's own
 * persistence. If appending is refused, the released copy stays where it was written and its path is returned: the session is never lost.
 *
 * The same path takes a copy the person downloaded from the box page (`takeBackFromFile`): its size and hash are checked against what the
 * platform recorded when it released the session, it is kept under the same folder, and its turns are merged the same way.
 */

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppendOptions } from './dsh-events.ts'
import { DshSessionError, mergeBoxTurns, type PersistenceLike } from './dsh-session.ts'
import { readDurableTurns } from './durable-session.ts'
import { boxAnswer, THREAD, type SendTarget } from './send.ts'

export interface TakeBackOptions extends AppendOptions {
  /** Where the released copy is kept. */
  readonly workDir: string
}

/** A released copy found on this computer (a download from the box page): its hash and, when known, its size. */
export interface TakeBackFileOptions extends TakeBackOptions {
  /** The session name the saved copy is filed under. */
  readonly thread: string
  /** What the platform says the box released: the hash (and size, when it reports it) the file must match. */
  readonly declared: { readonly sha256: string; readonly bytes?: number | null }
}

export type TakenBack =
  | { readonly ok: true; readonly file: string; readonly sha256: string; readonly newTurns: number; readonly appended: number }
  | { readonly ok: false; readonly reason: 'bad-thread'; readonly message: string }
  | { readonly ok: false; readonly reason: 'box-refused'; readonly status: number; readonly message: string; readonly code?: string }
  | { readonly ok: false; readonly reason: 'damaged'; readonly message: string }
  /** The box let the session go (or the file was taken in) and the copy is safe on disk, but it was not appended here; `file` is the copy. */
  | { readonly ok: false; readonly reason: 'not-merged'; readonly file: string; readonly message: string }

/** Which side runs a thread, and the copies the platform recorded for it (GET /api/webboxes/<id>/sessions/<thread>). */
export interface SessionLease {
  readonly owner: 'box' | 'local' | null
  readonly since: string | null
  /** sha256 of the copy sent to the box (at import). */
  readonly sentSha256: string | null
  /** sha256 of the copy the box released back; the file the page downloaded or `back` saved has exactly this hash. */
  readonly releasedSha256: string | null
  /** Size of the released copy, when the platform reports it. */
  readonly releasedBytes: number | null
}

export type LeaseRead =
  | { readonly ok: true; readonly lease: SessionLease }
  | { readonly ok: false; readonly status?: number; readonly message: string }

/** Read the thread's lease and the released copy's hash from the platform. */
export async function readSessionLease(target: SendTarget): Promise<LeaseRead> {
  if (!THREAD.test(target.thread)) return { ok: false, message: 'A thread name is letters, digits, - and _, at most 80.' }
  const url = `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/${encodeURIComponent(target.thread)}`
  let response: Response
  try {
    response = await target.fetch(url, { method: 'GET', headers: { ...target.headers } })
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
  if (!response.ok) return { ok: false, status: response.status, ...(await boxAnswer(response)) }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { ok: false, message: 'The server answered with something that is not JSON.' }
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, message: 'The server answered an invalid lease.' }
  const record = body as Record<string, unknown>
  const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
  return {
    ok: true,
    lease: {
      owner: record.owner === 'box' || record.owner === 'local' ? record.owner : null,
      since: text(record.since),
      sentSha256: text(record.sentSha256),
      releasedSha256: text(record.releasedSha256),
      releasedBytes: typeof record.releasedBytes === 'number' ? record.releasedBytes : null,
    },
  }
}

async function mergeSaved(
  file: string,
  sha256: string,
  persistence: PersistenceLike,
  id: unknown,
  options: TakeBackOptions,
): Promise<TakenBack> {
  try {
    const merged = await mergeBoxTurns(persistence, id, await readDurableTurns(file), options)
    return { ok: true, file, sha256, ...merged }
  } catch (error) {
    // Whatever stopped the merge (a refusal here, the session open in a window, a damaged copy), the copy is on disk and is the session now.
    const message = error instanceof DshSessionError ? error.message : `the turns could not be added here: ${error instanceof Error ? error.message : String(error)}`
    return { ok: false, reason: 'not-merged', file, message }
  }
}

export async function takeBackFromBox(target: SendTarget, persistence: PersistenceLike, id: unknown, options: TakeBackOptions): Promise<TakenBack> {
  if (!THREAD.test(target.thread)) return { ok: false, reason: 'bad-thread', message: 'A thread name is letters, digits, - and _, at most 80.' }
  const url = `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/${encodeURIComponent(target.thread)}/release`
  const response = await target.fetch(url, { method: 'POST', headers: { ...target.headers } })
  if (!response.ok) return { ok: false, reason: 'box-refused', status: response.status, ...(await boxAnswer(response)) }
  const bytes = Buffer.from(await response.arrayBuffer())
  const declaredBytes = Number(response.headers.get('x-session-bytes'))
  const declaredHash = response.headers.get('x-session-sha256') ?? ''
  const hash = createHash('sha256').update(bytes).digest('hex')
  mkdirSync(options.workDir, { recursive: true })
  const file = join(options.workDir, `${target.thread}.released.sqlite`)
  // Kept first, whatever the checks say: the box no longer runs the thread, so this copy is the session.
  writeFileSync(file, bytes, { flag: 'wx' })
  if (declaredBytes !== bytes.length || declaredHash !== hash) {
    return { ok: false, reason: 'damaged', message: `The released copy is not what the box declared (size or sha256); it is kept at ${file}.` }
  }
  return mergeSaved(file, hash, persistence, id, options)
}

/** Take in a released copy from this computer (the file the box page downloaded), check it against what the platform says the box released, keep it, and merge its turns. */
export async function takeBackFromFile(source: string, persistence: PersistenceLike, id: unknown, options: TakeBackFileOptions): Promise<TakenBack> {
  if (!THREAD.test(options.thread)) return { ok: false, reason: 'bad-thread', message: 'A thread name is letters, digits, - and _, at most 80.' }
  let bytes: Buffer
  try {
    bytes = readFileSync(source)
  } catch (error) {
    return { ok: false, reason: 'damaged', message: `The file ${source} cannot be read: ${error instanceof Error ? error.message : String(error)}.` }
  }
  const hash = createHash('sha256').update(bytes).digest('hex')
  const sized = options.declared.bytes === undefined || options.declared.bytes === null || bytes.length === options.declared.bytes
  if (hash !== options.declared.sha256 || !sized) {
    return { ok: false, reason: 'damaged', message: `The file ${source} is not the copy the box released (size or sha256); nothing was added.` }
  }
  mkdirSync(options.workDir, { recursive: true })
  const file = join(options.workDir, `${options.thread}.released.sqlite`)
  writeFileSync(file, bytes, { flag: 'wx' })
  return mergeSaved(file, hash, persistence, id, options)
}
