import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { bundleWorkspace } from '../src/workspace.ts'
// @ts-expect-error a plain .mjs copy of the box's own check, without types
import { importBundle } from './box-session-move.mjs'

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
  const dir = temp('session-move-ws-')
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'a.txt'), 'one\n')
  writeFileSync(join(dir, '.gitignore'), 'secret.env\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'first')
  return dir
}
/** What the person's checkout looks like: branch, HEAD, index and working tree, to prove the bundle changes none of it. */
const stateOf = (dir: string) => ({ branch: git(dir, 'branch', '--show-current'), head: git(dir, 'rev-parse', 'HEAD'), status: git(dir, 'status', '--porcelain'), staged: git(dir, 'diff', '--cached', '--name-status'), refs: git(dir, 'for-each-ref', '--format=%(refname)') })

describe('the workspace as a git bundle, with its uncommitted changes, without touching the checkout', () => {
  test('changed, staged and new files are in the bundle; ignored files are not; the checkout is exactly as it was', async () => {
    const dir = project()
    writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n')
    writeFileSync(join(dir, 'staged.txt'), 'staged\n')
    git(dir, 'add', 'staged.txt')
    mkdirSync(join(dir, 'new'))
    writeFileSync(join(dir, 'new', 'b.txt'), 'new file\n')
    writeFileSync(join(dir, 'secret.env'), 'TOKEN=x\n')
    const before = stateOf(dir)
    const out = join(temp('session-move-out-'), 'workspace.bundle')
    const bundle = await bundleWorkspace(dir, { thread: 'moved-1', file: out })
    expect(stateOf(dir)).toEqual(before)
    expect(bundle.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(bundle.bytes).toBe(readFileSync(out).length)
    // The box's own import takes it, on a branch of its own.
    const box = temp('session-move-boxws-')
    git(box, 'init', '-q', '-b', 'main')
    const taken = await importBundle(box, out, 'moved-1')
    expect(taken.branch).toBe('import/moved-1')
    expect(git(box, 'show', `${taken.commit}:a.txt`)).toBe('one\ntwo')
    expect(git(box, 'show', `${taken.commit}:staged.txt`)).toBe('staged')
    expect(git(box, 'show', `${taken.commit}:new/b.txt`)).toBe('new file')
    expect(() => git(box, 'show', `${taken.commit}:secret.env`)).toThrow()
    // On top of the person's last commit.
    expect(git(box, 'rev-parse', `${taken.commit}^`)).toBe(before.head)
  })

  test('a clean checkout bundles its last commit as it is', async () => {
    const dir = project()
    const out = join(temp('session-move-out-'), 'workspace.bundle')
    const bundle = await bundleWorkspace(dir, { thread: 'moved-1', file: out })
    expect(bundle.commit).toBe(git(dir, 'rev-parse', 'HEAD'))
  })

  test('a folder that is not a git repository, or one with no commit, is refused by name', async () => {
    await expect(bundleWorkspace(temp('session-move-nogit-'), { thread: 'm', file: join(temp('o-'), 'b') })).rejects.toThrow(/not a git repository/)
    const empty = temp('session-move-empty-')
    git(empty, 'init', '-q')
    await expect(bundleWorkspace(empty, { thread: 'm', file: join(temp('o-'), 'b') })).rejects.toThrow(/no commit/)
  })
})
