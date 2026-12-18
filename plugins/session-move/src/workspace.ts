/**
 * The workspace for a move: a git bundle of the project with its uncommitted changes (changed, staged and new files; ignored files stay out), made
 * without touching the person's checkout. The commit is built in a temporary index (`GIT_INDEX_FILE`) on top of HEAD, a temporary ref
 * `refs/acryl/move/<thread>` names it while the bundle is written, and the ref is removed after. The branch, HEAD, index and working tree are never changed.
 * The box fetches it onto `import/<thread>` (webboxesai spec 030), never onto the branch it runs.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { THREAD } from './send.ts'

export class WorkspaceError extends Error {
  override readonly name = 'WorkspaceError'
}

interface Ran {
  readonly code: number
  readonly out: string
  readonly err: string
}

function git(cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn('git', ['-c', 'commit.gpgsign=false', ...args], { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('close', (code) => resolve({ code: code ?? 1, out: out.trim(), err: err.trim() }))
    child.on('error', (error) => resolve({ code: 127, out, err: error.message }))
  })
}

async function must(cwd: string, args: readonly string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const ran = await git(cwd, args, env)
  if (ran.code !== 0) throw new WorkspaceError(`git ${args[0]} failed: ${ran.err.slice(0, 300)}`)
  return ran.out
}

export interface WorkspaceBundle {
  readonly file: string
  readonly bytes: number
  readonly sha256: string
  /** The commit the bundle carries: HEAD when nothing was uncommitted, else a commit of the changes on top of it. */
  readonly commit: string
}

export async function bundleWorkspace(project: string, options: { readonly thread: string; readonly file: string }): Promise<WorkspaceBundle> {
  if (!THREAD.test(options.thread)) throw new WorkspaceError('a thread name is letters, digits, - and _, at most 80')
  if ((await git(project, ['rev-parse', '--is-inside-work-tree'])).code !== 0) throw new WorkspaceError('the project folder is not a git repository')
  const head = await git(project, ['rev-parse', '--verify', '--quiet', 'HEAD'])
  if (head.code !== 0) throw new WorkspaceError('the project has no commit yet; commit once, then move the session')
  const scratch = mkdtempSync(join(tmpdir(), 'acryl-move-index-'))
  const ref = `refs/acryl/move/${options.thread}`
  try {
    const index = { GIT_INDEX_FILE: join(scratch, 'index') }
    await must(project, ['read-tree', 'HEAD'], index)
    await must(project, ['add', '-A', '.'], index)
    const tree = await must(project, ['write-tree'], index)
    const headTree = await must(project, ['rev-parse', 'HEAD^{tree}'])
    const commit = tree === headTree
      ? head.out
      : await must(project, ['-c', 'user.name=ACRYL', '-c', 'user.email=acryl@localhost', 'commit-tree', tree, '-p', head.out, '-m', `ACRYL: the uncommitted changes, moved with the session ${options.thread}`])
    await must(project, ['update-ref', ref, commit])
    await must(project, ['bundle', 'create', options.file, ref])
    const bytes = readFileSync(options.file)
    return { file: options.file, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), commit }
  } finally {
    await git(project, ['update-ref', '-d', ref])
    rmSync(scratch, { recursive: true, force: true })
  }
}
