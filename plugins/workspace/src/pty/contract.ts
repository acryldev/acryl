/** Allowlisted ACRYL Workspace PTY commands and loopback routes. */

import { KNOWN_AGENT_IDS, type KnownAgentId } from '../agents/known-agents.ts'

/** The terminal, then every agent ACRYL knows by name (`agents/known-agents.ts` owns that list). */
export const WORKSPACE_PTY_COMMAND_IDS = ['shell', ...KNOWN_AGENT_IDS] as const

export type WorkspacePtyCommandId = 'shell' | KnownAgentId

export const WORKSPACE_PTY_PATH = '/api/acryl-workspace/pty'
export const WORKSPACE_PTY_INPUT_PATH = '/api/acryl-workspace/pty/input'
export const WORKSPACE_PTY_RESIZE_PATH = '/api/acryl-workspace/pty/resize'
export const WORKSPACE_PTY_CLOSE_PATH = '/api/acryl-workspace/pty/close'
/** WebSocket: live output down, keystrokes and size up, in order. Query: `id`, `since` (cursor already shown). */
export const WORKSPACE_PTY_STREAM_PATH = '/api/acryl-workspace/pty/stream'
/** WebSocket: the same output, and nothing up (a watcher of a shared box, WebBoxes spec 039): a message from the client is ignored. */
export const WORKSPACE_PTY_WATCH_PATH = '/api/acryl-workspace/pty/watch'
/** GET: every terminal the Host runs (`WorkspacePtyListEntry[]`), so each page of a shared box can show the others' terminals. */
export const WORKSPACE_PTY_LIST_PATH = '/api/acryl-workspace/pty/list'

export interface WorkspacePtyListEntry {
  readonly id: string
  readonly commandId: string
  readonly status: WorkspacePtyStatus
  readonly startedAt: number
}

const COMMAND_IDS = new Set<string>(WORKSPACE_PTY_COMMAND_IDS)

/** @param value - unknown command id from JSON. */
export function isWorkspacePtyCommandId(value: unknown): value is WorkspacePtyCommandId {
  return typeof value === 'string' && COMMAND_IDS.has(value)
}

export type WorkspacePtyStatus = 'starting' | 'running' | 'exited' | 'error'

export interface WorkspacePtyView {
  readonly id: string
  readonly status: WorkspacePtyStatus
  readonly output: string
  readonly exitCode: number | null
  readonly error: string | null
}

/** What the Host sends over the stream. */
export type PtyServerMessage =
  /** Output. `replace` clears the client's terminal first (it missed more than the Host kept). */
  | { readonly t: 'out'; readonly data: string; readonly cursor: number; readonly replace: boolean }
  | { readonly t: 'exit'; readonly exitCode: number | null; readonly error: string | null }

/** What the client sends over the stream. */
export type PtyClientMessage =
  | { readonly t: 'in'; readonly data: string }
  | { readonly t: 'resize'; readonly cols: number; readonly rows: number }

export const MAX_PTY_INPUT_CHARS = 256 * 1024
export const MAX_PTY_COLS = 500
export const MAX_PTY_ROWS = 200

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** @param text - one text frame from the client; null when it is not a well-formed message. */
export function parsePtyClientMessage(text: string): PtyClientMessage | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(value)) return null
  if (value.t === 'in' && typeof value.data === 'string' && value.data.length <= MAX_PTY_INPUT_CHARS && Object.keys(value).length === 2) {
    return { t: 'in', data: value.data }
  }
  if (value.t === 'resize' && Object.keys(value).length === 3
    && typeof value.cols === 'number' && typeof value.rows === 'number'
    && Number.isInteger(value.cols) && Number.isInteger(value.rows)
    && value.cols >= 2 && value.cols <= MAX_PTY_COLS && value.rows >= 1 && value.rows <= MAX_PTY_ROWS) {
    return { t: 'resize', cols: value.cols, rows: value.rows }
  }
  return null
}

/** @param text - one text frame from the Host; throws on anything unexpected. */
export function parsePtyServerMessage(text: string): PtyServerMessage {
  const value: unknown = JSON.parse(text)
  if (isRecord(value)) {
    if (value.t === 'out' && typeof value.data === 'string' && typeof value.cursor === 'number' && typeof value.replace === 'boolean') {
      return { t: 'out', data: value.data, cursor: value.cursor, replace: value.replace }
    }
    if (value.t === 'exit' && (value.exitCode === null || typeof value.exitCode === 'number') && (value.error === null || typeof value.error === 'string')) {
      return { t: 'exit', exitCode: value.exitCode, error: value.error }
    }
  }
  throw new Error('@acryldev/workspace: invalid terminal stream message')
}

/** Any agent id the Host may be asked to start: a built-in one or one from the user's catalog. */
export type AgentId = string
