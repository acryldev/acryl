/** Same-origin client for Host workspace PTY sessions. */

import {
  WORKSPACE_PTY_CLOSE_PATH,
  WORKSPACE_PTY_INPUT_PATH,
  WORKSPACE_PTY_LIST_PATH,
  WORKSPACE_PTY_PATH,
  WORKSPACE_PTY_RESIZE_PATH,
  type AgentId,
  type WorkspacePtyListEntry,
  type WorkspacePtyView,
} from '../../pty/contract.ts'

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseView(value: unknown): WorkspacePtyView {
  if (!isObject(value)
    || typeof value.id !== 'string'
    || (value.status !== 'starting' && value.status !== 'running'
      && value.status !== 'exited' && value.status !== 'error')
    || typeof value.output !== 'string'
    || (value.exitCode !== null && typeof value.exitCode !== 'number')
    || (value.error !== null && typeof value.error !== 'string')) {
    throw new Error('@acryldev/workspace: invalid workspace PTY response')
  }
  return {
    id: value.id,
    status: value.status,
    output: value.output,
    exitCode: value.exitCode,
    error: value.error,
  }
}

/** The Host's JSON answer. Anything else (a proxy's web page while the app's server is asleep or restarting) becomes a plain error, never a JSON parse error. */
async function readJson(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text.length === 0) return {}
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error(`the app's server did not answer (HTTP ${response.status}); it may be asleep or restarting, so try again in a moment`)
  }
}

export interface TerminalSize {
  readonly cols: number
  readonly rows: number
}

export interface WorkspacePtyApi {
  /**
   * @param cwd - optional worktree directory to start in.
   * @param size - the size the terminal will be shown at, so the first frame already fits.
   */
  start(commandId: AgentId, cwd?: string, size?: TerminalSize): Promise<WorkspacePtyView>
  read(id: string): Promise<WorkspacePtyView>
  write(id: string, data: string): Promise<void>
  resize(id: string, cols: number, rows: number): Promise<void>
  close(id: string): Promise<void>
  /** Every terminal the Host runs (a shared box shows each person's terminals to everyone, WebBoxes spec 039). */
  list(): Promise<readonly WorkspacePtyListEntry[]>
}

function parseList(value: unknown): readonly WorkspacePtyListEntry[] {
  const terminals = isObject(value) ? value.terminals : undefined
  if (!Array.isArray(terminals)) throw new Error('@acryldev/workspace: invalid workspace PTY list')
  return terminals.flatMap((entry: unknown) => isObject(entry) && typeof entry.id === 'string' && typeof entry.commandId === 'string'
    && (entry.status === 'starting' || entry.status === 'running' || entry.status === 'exited' || entry.status === 'error') && typeof entry.startedAt === 'number'
    ? [{ id: entry.id, commandId: entry.commandId, status: entry.status, startedAt: entry.startedAt }]
    : [])
}

/** @param fetcher - injected for tests; defaults to window.fetch. */
export function createWorkspacePtyApi(fetcher: FetchLike = fetch): WorkspacePtyApi {
  return {
    async start(commandId, cwd, size) {
      const response = await fetcher(WORKSPACE_PTY_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ commandId, ...(cwd === undefined ? {} : { cwd }), ...(size === undefined ? {} : size) }),
      })
      const body = await readJson(response)
      if (!response.ok) {
        const message = isObject(body) && typeof body.error === 'string' ? body.error
          : isObject(body) && typeof body.message === 'string' ? body.message : 'workspace PTY spawn failed'
        throw new Error(message)
      }
      return parseView(body)
    },
    async read(id) {
      const url = `${WORKSPACE_PTY_PATH}?id=${encodeURIComponent(id)}`
      const response = await fetcher(url, { method: 'GET', credentials: 'same-origin' })
      const body = await readJson(response)
      if (!response.ok) throw new Error('@acryldev/workspace: workspace PTY read failed')
      return parseView(body)
    },
    async write(id, data) {
      const response = await fetcher(WORKSPACE_PTY_INPUT_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, data }),
      })
      if (!response.ok) throw new Error('@acryldev/workspace: workspace PTY write failed')
    },
    async resize(id, cols, rows) {
      const response = await fetcher(WORKSPACE_PTY_RESIZE_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id, cols, rows }),
      })
      if (!response.ok) throw new Error('@acryldev/workspace: workspace PTY resize failed')
    },
    async list() {
      const response = await fetcher(WORKSPACE_PTY_LIST_PATH, { method: 'GET', credentials: 'same-origin', cache: 'no-store' })
      const body = await readJson(response)
      if (!response.ok) throw new Error('@acryldev/workspace: workspace PTY list failed')
      return parseList(body)
    },
    async close(id) {
      const response = await fetcher(WORKSPACE_PTY_CLOSE_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      if (!response.ok) throw new Error('@acryldev/workspace: workspace PTY close failed')
    },
  }
}
