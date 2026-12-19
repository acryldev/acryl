import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findSecrets, type GitPort, type HostingPort, saveApp, saveFolder } from '../index.ts'

const PRIVATE =
  'apiVersion: blends.acryl.dev/v1alpha1\nkind: Blueprint\nmetadata: { id: acrylblends.shop, name: shop, version: 1.0.0 }\nspec: { runtime: cordis }\n'
const PUBLIC = PRIVATE.replace('version: 1.0.0', 'version: 1.0.0, visibility: public')

test('finds keys, secret files and assigned secrets, and leaves ordinary text alone', () => {
  const findings = findSecrets([
    { path: 'src/config.ts', text: "const key = 'sk-ant-abcdefghijklmnopqrstuvwxyz'\nconst x = 1" },
    { path: '.env', text: 'A=1' },
    { path: '.env.example', text: 'A=' },
    { path: 'src/db.ts', text: 'password: "correct-horse-battery-staple"' },
    { path: 'README.md', text: 'set your token in settings' },
  ])
  assert.deepEqual(
    findings.map((finding) => `${finding.path}:${finding.line} ${finding.kind}`),
    ['src/config.ts:1 Anthropic API key', '.env:0 a secrets file', 'src/db.ts:1 assigned secret'],
  )
})

const hosting = (visibility: 'public' | 'private' | 'unknown'): HostingPort => ({
  visibilityOf: () => visibility,
  create: () => 'git@github.com:me/created.git',
})

function fakeGit(files: Record<string, string>, remote?: string): GitPort & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    isRepository: () => true,
    init: () => void calls.push('init'),
    stageAll: () => void calls.push('stage'),
    stagedFiles: () => Object.keys(files),
    stagedText: (path) => files[path],
    unstageAll: () => void calls.push('unstage'),
    hasStagedChanges: () => Object.keys(files).length > 0,
    commit: () => {
      calls.push('commit')
      return 'abc123'
    },
    remoteUrl: () => remote,
    addRemote: () => void calls.push('addRemote'),
    push: () => void calls.push('push'),
  }
}

test('a private app never goes to a public remote; a public one does', () => {
  const remote = 'git@github.com:me/shop.git'
  const refused = saveApp(
    { manifestText: PRIVATE, message: 'm' },
    fakeGit({ 'a.ts': 'x' }, remote),
    hosting('public'),
  )
  assert.equal(refused.status, 'refused')
  const git = fakeGit({ 'a.ts': 'x' }, remote)
  assert.deepEqual(saveApp({ manifestText: PUBLIC, message: 'm' }, git, hosting('public')), {
    status: 'saved',
    commit: 'abc123',
    pushed: true,
    remote,
  })
  assert.deepEqual(git.calls, ['stage', 'commit', 'push'])
})

test('a secret stops the save and everything is unstaged; nothing staged means nothing to save', () => {
  const git = fakeGit({ 'key.ts': 'export const k = "ghp_abcdefghijklmnopqrstuvwxyz0123456789"' })
  const result = saveApp({ manifestText: PRIVATE, message: 'm' }, git, hosting('unknown'))
  assert.equal(result.status === 'refused' && result.secrets?.[0]?.kind, 'GitHub token')
  assert.deepEqual(git.calls, ['stage', 'unstage'])
  assert.equal(
    saveApp({ manifestText: PRIVATE, message: 'm' }, fakeGit({}), hosting('unknown')).status,
    'nothing-to-save',
  )
})

test('saves a real app folder with git, and refuses it once a secret appears', () => {
  const dir = mkdtempSync(join(tmpdir(), 'save-test-'))
  try {
    writeFileSync(join(dir, 'blend.yaml'), PRIVATE)
    writeFileSync(join(dir, 'index.ts'), 'export const x = 1\n')
    execFileSync('git', ['init', '--quiet'], { cwd: dir })
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
    const saved = saveFolder(dir, 'first save')
    assert.equal(saved.status, 'saved')
    assert.equal(saveFolder(dir, 'again').status, 'nothing-to-save')
    writeFileSync(join(dir, 'leak.ts'), 'export const key = "AKIAABCDEFGHIJKLMNOP"\n')
    const refused = saveFolder(dir, 'leak')
    assert.equal(refused.status === 'refused' && refused.secrets?.[0]?.kind, 'AWS access key')
    assert.equal(
      execFileSync('git', ['diff', '--cached', '--name-only'], {
        cwd: dir,
        encoding: 'utf8',
      }).trim(),
      '',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

function gitApp(manifestText: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'save-manifest-test-'))
  writeFileSync(join(dir, 'blend.yaml'), manifestText)
  writeFileSync(join(dir, 'index.ts'), 'export const x = 1\n')
  execFileSync('git', ['init', '--quiet'], { cwd: dir })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir })
  return dir
}

function assertNothingCommitted(dir: string): void {
  assert.throws(() =>
    execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  )
  assert.equal(
    execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: dir, encoding: 'utf8' }).trim(),
    '',
  )
}

test('refuses an unquoted colon in blend.yaml with its line, before staging, and commits nothing', () => {
  const dir = gitApp(
    'apiVersion: blends.acryl.dev/v1alpha1\nkind: Blueprint\nmetadata:\n  id: acrylblends.shop\n  name: shop: broken\n  version: 1.0.0\nspec: { runtime: cordis }\n',
  )
  try {
    const refused = saveFolder(dir, 'bad manifest')
    assert.equal(refused.status, 'refused')
    if (refused.status === 'refused') {
      assert.match(refused.reason, /is not a valid app manifest/u)
      assert.match(refused.reason, /at line 5/u)
      assert.equal(refused.secrets, undefined)
    }
    assertNothingCommitted(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('refuses an unknown field in blend.yaml before staging, and commits nothing', () => {
  const dir = gitApp(PRIVATE.replace('kind: Blueprint\n', 'kind: Blueprint\nbogus: true\n'))
  try {
    const refused = saveFolder(dir, 'bad manifest')
    assert.equal(refused.status, 'refused')
    if (refused.status === 'refused') {
      assert.match(refused.reason, /is not a valid app manifest/u)
      assert.match(refused.reason, /unknown field 'bogus'/u)
    }
    assertNothingCommitted(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a valid blend.yaml still saves and commits the app', () => {
  const dir = gitApp(PRIVATE)
  try {
    const saved = saveFolder(dir, 'valid manifest')
    assert.equal(saved.status, 'saved')
    if (saved.status === 'saved') {
      assert.match(
        execFileSync('git', ['log', '-1', '--pretty=%s'], { cwd: dir, encoding: 'utf8' }),
        /^valid manifest\s*$/u,
      )
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
