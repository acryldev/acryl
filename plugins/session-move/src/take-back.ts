/**
 * Continue here (webboxesai spec 030 FR-022): the box releases the session (it closes its writer, snapshots, keeps that copy and stops running the
 * thread; the platform turns the lease to `local`) and hands the copy over. The copy is checked against its declared size and hash, kept on disk
 * before anything else happens, read through durable's API, and the turns the box ran are appended to the local DSH session through DSH's own
 * persistence. If appending is refused, the released copy stays where it was written and its path is returned: the session is never lost.
 */

import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppendOptions } from './dsh-events.ts'
import { DshSessionError, mergeBoxTurns, type PersistenceLike } from './dsh-session.ts'
import { readDurableTurns } from './durable-session.ts'
import { THREAD, type SendTarget } from './send.ts'

export interface TakeBackOptions extends AppendOptions {
  /** Where the released copy is kept. */
  readonly workDir: string
}

export type TakenBack =
  | { readonly ok: true; readonly file: string; readonly newTurns: number; readonly appended: number }
  | { readonly ok: false; readonly reason: 'bad-thread'; readonly message: string }
  | { readonly ok: false; readonly reason: 'box-refused'; readonly status: number; readonly message: string }
  | { readonly ok: false; readonly reason: 'damaged'; readonly message: string }
  /** The box let the session go and the copy is safe on disk, but it was not appended here; `file` is the copy. */
  | { readonly ok: false; readonly reason: 'not-merged'; readonly file: string; readonly message: string }

const said = async (response: Response): Promise<string> => {
  try {
    const body = (await response.json()) as { message?: unknown }
    if (typeof body.message === 'string') return body.message
  } catch {
    // Not JSON: the status alone says it.
  }
  return `The box answered ${response.status}.`
}

export async function takeBackFromBox(target: SendTarget, persistence: PersistenceLike, id: unknown, options: TakeBackOptions): Promise<TakenBack> {
  if (!THREAD.test(target.thread)) return { ok: false, reason: 'bad-thread', message: 'A thread name is letters, digits, - and _, at most 80.' }
  const url = `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/${encodeURIComponent(target.thread)}/release`
  const response = await target.fetch(url, { method: 'POST', headers: { ...target.headers } })
  if (!response.ok) return { ok: false, reason: 'box-refused', status: response.status, message: await said(response) }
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
  try {
    const merged = await mergeBoxTurns(persistence, id, await readDurableTurns(file), options)
    return { ok: true, file, ...merged }
  } catch (error) {
    // Whatever stopped the merge (a refusal here, the session open in a window, a damaged copy), the copy is on disk and is the session now.
    const message = error instanceof DshSessionError ? error.message : `the turns could not be added here: ${error instanceof Error ? error.message : String(error)}`
    return { ok: false, reason: 'not-merged', file, message }
  }
}
