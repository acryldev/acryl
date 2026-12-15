/**
 * The project folder that goes with a moved session: the folder given, else the session's working folder when it still exists. It is a git bundle
 * of HEAD plus uncommitted changes (through {@link bundleWorkspace}), sent to the box's `import/<thread>` branch; a folder that cannot be bundled is
 * reported in the same words to the CLI and the app.
 */

import { statSync } from 'node:fs'
import { sendWorkspaceToBox, type SendTarget } from './send.ts'
import { bundleWorkspace, WorkspaceError } from './workspace.ts'

export interface WorkspaceMoveOptions {
  /** The thread name (the session id). */
  readonly thread: string
  /** Where the bundle is written. */
  readonly file: string
  /** The project folder the person chose; takes precedence over `cwd`. */
  readonly project?: string | undefined
  /** The session's working folder when no project was given; used only when it is a directory. */
  readonly cwd?: string | undefined
}

export type WorkspaceMoveResult =
  | { readonly kind: 'none' }
  /** The folder exists but could not be bundled (not a git repository, no commit, or a git failure); the session still moved. */
  | { readonly kind: 'skipped'; readonly project: string; readonly message: string }
  /** The folder was bundled but the box refused it; the session still moved. */
  | { readonly kind: 'failed'; readonly project: string; readonly message: string }
  | { readonly kind: 'sent'; readonly project: string; readonly branch: string; readonly commit: string }

function directoryOf(path: string | undefined): string | undefined {
  if (path === undefined) return undefined
  try {
    if (statSync(path).isDirectory()) return path
  } catch {
    // The folder is gone: only the session moves.
  }
  return undefined
}

/** Bundle and send the project folder that goes with a session. Non-workspace failures propagate. */
export async function sendWorkspaceForMove(target: SendTarget, options: WorkspaceMoveOptions): Promise<WorkspaceMoveResult> {
  const project = options.project ?? directoryOf(options.cwd)
  if (project === undefined) return { kind: 'none' }
  try {
    const bundle = await bundleWorkspace(project, { thread: options.thread, file: options.file })
    const result = await sendWorkspaceToBox(bundle, target)
    if (!result.ok) {
      return { kind: 'failed', project, message: `The session moved, but the project folder did not: ${result.message}` }
    }
    return { kind: 'sent', project, branch: result.branch, commit: result.commit }
  } catch (error) {
    if (!(error instanceof WorkspaceError)) throw error
    return { kind: 'skipped', project, message: `The session moved, but the project folder ${project} was not sent: ${error.message}.` }
  }
}
