import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { absoluteHomePathProblems, findAbsoluteHomePaths } from './absolute-home-path.mjs'

test('finds absolute home paths on macOS, Linux and Windows', () => {
  assert.deepEqual(
    findAbsoluteHomePaths('sourceMappingURL=file:///Users/x/project/lib/client.js'),
    ['/Users/x/project/lib/client.js'],
  )
  assert.deepEqual(findAbsoluteHomePaths('const root = "/home/ana/app/lib/client.js";'), [
    '/home/ana/app/lib/client.js',
  ])
  assert.deepEqual(
    findAbsoluteHomePaths('const root = "C:\\\\Users\\\\x\\\\app\\\\lib\\\\client.js";'),
    ['C:\\\\Users\\\\x\\\\app\\\\lib\\\\client.js'],
  )
  assert.deepEqual(findAbsoluteHomePaths('path: C:/Users/x/app/lib/client.js'), [
    'C:/Users/x/app/lib/client.js',
  ])
})

test('allows only placeholder home names in examples', () => {
  for (const path of [
    '/home/app/.acryl/apps/app-3f9c/data',
    '/Users/user/project/lib.js',
    '/Users/you/project/lib.js',
    '/Users/me/project/lib.js',
    '/Users/name/project/lib.js',
    '/Users/<name>/project/lib.js',
    '/Users/<user>/project/lib.js',
    '/home/$USER/.acryl/apps/app/data',
    'C:\\Users\\user\\app\\lib.js',
    'C:\\Users\\<name>\\app\\lib.js',
    'C:/Users/you/app/lib.js',
  ])
    assert.deepEqual(findAbsoluteHomePaths(path), [], path)
})

test('flags a real builder name in Markdown and code', () => {
  assert.deepEqual(findAbsoluteHomePaths('built at /Users/musichen/project/lib/client.js'), [
    '/Users/musichen/project/lib/client.js',
  ])
  assert.deepEqual(findAbsoluteHomePaths('home: /home/ana/project'), ['/home/ana/project'])
})

test('leaves relative paths and ordinary prose alone', () => {
  assert.deepEqual(
    findAbsoluteHomePaths('import x from "../Users/shared/x.js"\nsee /docs/home/page'),
    [],
  )
  assert.deepEqual(findAbsoluteHomePaths('const home = "Users/x/app"'), [])
})

test('the folder check scans Markdown too and allows only placeholder home names', () => {
  const root = mkdtempSync(join(tmpdir(), 'home-path-check-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'lib'), { recursive: true })
    writeFileSync(
      join(root, 'docs', 'production.md'),
      'data in /home/app/.acryl/apps/app-3f9c/data\n',
    )
    writeFileSync(join(root, 'docs', 'README.md'), 'built in /Users/musichen/project\n')
    writeFileSync(join(root, 'lib', 'client.js'), '// built at /Users/x/project/lib/client.js\n')
    assert.deepEqual(absoluteHomePathProblems(root), [
      'docs/README.md:1: /Users/musichen/project',
      'lib/client.js:1: /Users/x/project/lib/client.js',
    ])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
