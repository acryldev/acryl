/**
 * The right panel's tools, from the workspace's reusable client layers (`@acryldev/workspace/ui`): the live terminal sessions and the PTY, files and
 * git routes its Host half serves (run by this frame's Host, see `../index.ts`). Built once per client activation; the effect that builds it
 * releases the sessions. The terminal runtime (xterm) is its own lazy chunk, loaded when a terminal or PTY tab first needs a session.
 */

import {
  createWorkspaceFilesApi,
  createWorkspaceGitApi,
  createWorkspacePtyApi,
  type WorkspaceFilesApi,
  type WorkspaceGitApi,
  type WorkspacePtyApi,
} from '@acryldev/workspace/ui/core'
import type { TerminalSession } from '@acryldev/workspace/ui/terminal'

export interface FrameTerminals {
  /** Load the terminal chunk (once) and return the live session for a terminal tab. */
  ensure(terminalId: string): Promise<TerminalSession>
  /** End a tab's session; nothing to release until the terminal chunk has loaded. */
  release(terminalId: string): void
  onLost(listener: (terminalId: string) => void): () => void
  onExit(listener: (terminalId: string, exitCode: number | null) => void): () => void
  onTitle(listener: (terminalId: string, title: string) => void): () => void
  disposeAll(): void
}

export interface FrameTools {
  readonly terminals: FrameTerminals
  readonly pty: WorkspacePtyApi
  readonly files: WorkspaceFilesApi
  readonly git: WorkspaceGitApi
}

/** @param watching - whether this page's person only watches the box: their terminals follow the read-only stream. */
export function createFrameTools(watching: () => boolean = () => false): FrameTools {
  const lost = new Set<(terminalId: string) => void>()
  const exits = new Set<(terminalId: string, exitCode: number | null) => void>()
  const titles = new Set<(terminalId: string, title: string) => void>()
  let runtime: import('./TerminalRuntime.ts').TerminalRuntime | undefined
  let loading: Promise<TerminalRuntimeValue> | undefined
  const load = (): Promise<TerminalRuntimeValue> => {
    if (runtime !== undefined) return Promise.resolve(runtime)
    loading ??= import('./TerminalRuntime.ts').then(({ createTerminalRuntime }) => {
      const created = createTerminalRuntime(watching)
      created.terminals.onLost((terminalId) => { for (const listener of [...lost]) listener(terminalId) })
      created.terminals.onExit((terminalId, exitCode) => { for (const listener of [...exits]) listener(terminalId, exitCode) })
      created.terminals.onTitle((terminalId, title) => { for (const listener of [...titles]) listener(terminalId, title) })
      runtime = created
      return created
    })
    return loading
  }
  return {
    terminals: {
      async ensure(terminalId) {
        const loaded = await load()
        return loaded.terminals.ensure(terminalId)
      },
      release(terminalId) {
        runtime?.terminals.release(terminalId)
      },
      onLost(listener) {
        lost.add(listener)
        return () => { lost.delete(listener) }
      },
      onExit(listener) {
        exits.add(listener)
        return () => { exits.delete(listener) }
      },
      onTitle(listener) {
        titles.add(listener)
        return () => { titles.delete(listener) }
      },
      disposeAll() {
        runtime?.dispose()
        runtime = undefined
        loading = undefined
      },
    },
    pty: createWorkspacePtyApi(),
    files: createWorkspaceFilesApi(),
    git: createWorkspaceGitApi(),
  }
}

type TerminalRuntimeValue = import('./TerminalRuntime.ts').TerminalRuntime
