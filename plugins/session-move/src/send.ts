/**
 * Sending a prepared session to a box (webboxesai spec 030, "Moving a session between ACRYL and a box", 1). Keys are never stripped silently: when the
 * preparation found and removed any, nothing is sent until the person confirms the removal, having been shown what was found and where.
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Prepared } from './prepare.ts'
import type { KeyFinding } from './secrets.ts'

/** The box's thread name rule (spec 030: letters, digits, `-` and `_`, at most 80). */
export const THREAD = /^[A-Za-z0-9_-]{1,80}$/

/** Why a session id cannot be a box thread name, or undefined when it can. */
export function threadProblem(id: string): string | undefined {
  return THREAD.test(id) ? undefined : 'This session id cannot be a box thread name (letters, digits, - and _, at most 80), so it cannot be moved.'
}

export interface SendTarget {
  /** The platform's origin, e.g. `https://webboxes.ai`. */
  readonly base: string
  readonly boxId: string
  readonly thread: string
  /** The access header(s) for the person's WebBoxes access token; the caller reads the token from the secure store. Never logged. */
  readonly headers: Readonly<Record<string, string>>
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>
}

export interface SendOptions {
  /** The person saw the findings and agreed to send the copy without them. */
  readonly keyRemovalConfirmed?: boolean
}

export interface ImportAnswer {
  readonly imported: boolean
  readonly sha256: string
  readonly bytes: number
  readonly notRepeated: number
  readonly resumed: boolean
}

export type Sent =
  | { readonly ok: true; readonly answer: ImportAnswer }
  | { readonly ok: false; readonly reason: 'confirm-key-removal'; readonly findings: readonly KeyFinding[] }
  | { readonly ok: false; readonly reason: 'changed' | 'bad-thread'; readonly message: string }
  | { readonly ok: false; readonly reason: 'box-refused'; readonly status: number; readonly message: string; readonly code?: string }

/** The box's own words and refusal code from a JSON error answer `{ error, code?, message }`, else the status. */
export async function boxAnswer(response: Response): Promise<{ readonly message: string; readonly code?: string }> {
  try {
    const said = (await response.json()) as { message?: unknown; code?: unknown }
    if (typeof said.message === 'string') return { message: said.message, ...(typeof said.code === 'string' ? { code: said.code } : {}) }
  } catch {
    // Not JSON: the status alone says it.
  }
  return { message: `The box answered ${response.status}.` }
}

export const boxSaid = async (response: Response): Promise<string> => (await boxAnswer(response)).message

export async function sendSessionToBox(prepared: Extract<Prepared, { ok: true }>, target: SendTarget, options: SendOptions): Promise<Sent> {
  if (prepared.findings.length > 0 && options.keyRemovalConfirmed !== true) return { ok: false, reason: 'confirm-key-removal', findings: prepared.findings }
  if (!THREAD.test(target.thread)) return { ok: false, reason: 'bad-thread', message: 'A thread name is letters, digits, - and _, at most 80.' }
  const body = readFileSync(prepared.file)
  if (body.length !== prepared.bytes || createHash('sha256').update(body).digest('hex') !== prepared.sha256) {
    return { ok: false, reason: 'changed', message: 'The prepared copy changed since it was made; prepare the move again.' }
  }
  const url = `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/import?thread=${encodeURIComponent(target.thread)}`
  const response = await target.fetch(url, {
    method: 'POST',
    headers: { ...target.headers, 'content-type': 'application/octet-stream', 'x-session-sha256': prepared.sha256, 'x-session-bytes': String(prepared.bytes) },
    body,
  })
  if (!response.ok) {
    const answer = await boxAnswer(response)
    return { ok: false, reason: 'box-refused', status: response.status, message: answer.message, ...(answer.code === undefined ? {} : { code: answer.code }) }
  }
  return { ok: true, answer: (await response.json()) as ImportAnswer }
}

/** The box takes a workspace bundle of at most 200 MB. */
export const MAX_BUNDLE_BYTES = 200 * 1024 * 1024

export type WorkspaceSent =
  | { readonly ok: true; readonly branch: string; readonly commit: string }
  | { readonly ok: false; readonly reason: 'changed' | 'bad-thread' | 'too-large'; readonly message: string }
  | { readonly ok: false; readonly reason: 'box-refused'; readonly status: number; readonly message: string }

/** The workspace bundle to the box, after the session (spec 030: `POST /sessions/<thread>/workspace`, once per thread, onto `import/<thread>`). */
export async function sendWorkspaceToBox(bundle: { readonly file: string; readonly bytes: number; readonly sha256: string }, target: SendTarget): Promise<WorkspaceSent> {
  if (!THREAD.test(target.thread)) return { ok: false, reason: 'bad-thread', message: 'A thread name is letters, digits, - and _, at most 80.' }
  if (bundle.bytes > MAX_BUNDLE_BYTES) return { ok: false, reason: 'too-large', message: 'A workspace bundle is at most 200 MB.' }
  const body = readFileSync(bundle.file)
  if (body.length !== bundle.bytes || createHash('sha256').update(body).digest('hex') !== bundle.sha256) {
    return { ok: false, reason: 'changed', message: 'The bundle changed since it was made; make it again.' }
  }
  const url = `${target.base.replace(/\/+$/, '')}/api/webboxes/${encodeURIComponent(target.boxId)}/sessions/${encodeURIComponent(target.thread)}/workspace`
  const response = await target.fetch(url, { method: 'POST', headers: { ...target.headers, 'content-type': 'application/octet-stream', 'x-session-sha256': bundle.sha256 }, body })
  if (!response.ok) return { ok: false, reason: 'box-refused', status: response.status, message: await boxSaid(response) }
  const answer = (await response.json()) as { branch: string; commit: string }
  return { ok: true, branch: answer.branch, commit: answer.commit }
}
