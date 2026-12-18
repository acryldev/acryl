import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { sendWorkspaceForMove } from '../src/project.ts'
import type { SendTarget } from '../src/send.ts'

const cleanup: string[] = []
afterEach(() => {
  for (const folder of cleanup.splice(0)) rmSync(folder, { recursive: true, force: true })
})
const temp = (prefix: string): string => {
  const folder = mkdtempSync(join(tmpdir(), prefix))
  cleanup.push(folder)
  return folder
}
const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim()

function project(): string {
  const dir = temp('session-move-project-')
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'a.txt'), 'one\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'first')
  return dir
}

function recorder(answer: () => Response = () => Response.json({ branch: 'import/s-1', commit: '1234567890abcdef' })) {
  const calls: Array<{ url: string; method: string; headers: Headers; body: Buffer }> = []
  const fetch: SendTarget['fetch'] = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: Buffer.from(init?.body as Uint8Array) })
    return answer()
  }
  const target: SendTarget = { base: 'https://webboxes.test', boxId: '00000000-0000-4000-8000-000000000001', thread: 's-1', headers: { authorization: 'Bearer t' }, fetch }
  return { calls, target }
}

describe('the project folder sent with a moved session', () => {
  test('sends the given project folder as a git bundle and reports the branch and commit', async () => {
    const dir = project()
    const out = temp('session-move-out-')
    const { calls, target } = recorder()
    const result = await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'workspace.bundle'), project: dir })
    expect(result).toEqual({ kind: 'sent', project: dir, branch: 'import/s-1', commit: '1234567890abcdef' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://webboxes.test/api/webboxes/00000000-0000-4000-8000-000000000001/sessions/s-1/workspace')
    expect(calls[0]!.headers.get('authorization')).toBe('Bearer t')
    expect(existsSync(join(out, 'workspace.bundle'))).toBe(true)
  })

  test('uses the session folder when no project is given and it exists; otherwise nothing is sent', async () => {
    const dir = project()
    const out = temp('session-move-out-')
    const { calls, target } = recorder()
    expect(await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'bundle'), cwd: dir })).toMatchObject({ kind: 'sent', project: dir })
    expect(calls).toHaveLength(1)
    const gone = join(temp('session-move-gone-'), 'missing')
    expect(await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'bundle-2'), cwd: gone })).toEqual({ kind: 'none' })
    expect(calls).toHaveLength(1)
  })

  test('a folder that is not a git repository or has no commit is skipped with the exact wording', async () => {
    const notGit = temp('session-move-notgit-')
    const out = temp('session-move-out-')
    const { calls, target } = recorder()
    expect(await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'bundle'), cwd: notGit })).toEqual({
      kind: 'skipped',
      project: notGit,
      message: `The session moved, but the project folder ${notGit} was not sent: the project folder is not a git repository.`,
    })
    const empty = temp('session-move-empty-')
    git(empty, 'init', '-q')
    expect(await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'bundle-2'), project: empty })).toMatchObject({
      kind: 'skipped',
      project: empty,
      message: `The session moved, but the project folder ${empty} was not sent: the project has no commit yet; commit once, then move the session.`,
    })
    expect(calls).toEqual([])
  })

  test('a box refusal is a workspace failure in the exact wording, after the session moved', async () => {
    const dir = project()
    const out = temp('session-move-out-')
    const { target } = recorder(() => Response.json({ error: 422, message: 'The branch import/s-1 exists already.' }, { status: 422 }))
    expect(await sendWorkspaceForMove(target, { thread: 's-1', file: join(out, 'bundle'), project: dir })).toEqual({
      kind: 'failed',
      project: dir,
      message: 'The session moved, but the project folder did not: The branch import/s-1 exists already.',
    })
  })
})
