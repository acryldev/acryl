// `acryl cloud ...` is a pass-through to the session-move CLI (@acryldev/session-move, bin acryl-session-move), run by npm like `acryl blends`.
// The selector is the real one, run by node; only the package is a stand-in (ACRYL_CLOUD, the selector's own override, as for ACRYL_CREATE): it has the
// real package's name and bin name and prints the words it was given, so the test shows that exactly the words after `cloud` reach the CLI.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { CLOUD_SPEC, fileSpecOf, forwardCommand } from '../forward.js'
import { HELP } from '../help.js'

const selectorSource = fileURLToPath(new URL('..', import.meta.url))
const timing = fileURLToPath(new URL('../../../plugins/launcher/timing.mjs', import.meta.url))

test('acryl cloud runs @acryldev/session-move@latest with the words after it, nothing added', () => {
  const base = { env: {}, platform: 'linux', cwd: '/w', execPath: '/usr/bin/node', exists: () => false, home: '/h/.acryl', terminal: false }
  assert.equal(CLOUD_SPEC, '@acryldev/session-move@latest')
  assert.deepEqual(forwardCommand(['cloud', 'send', 'abc', '--box', 'b1', '--yes-remove-keys'], base), {
    command: 'npm',
    args: ['exec', '--yes', CLOUD_SPEC, '--', 'send', 'abc', '--box', 'b1', '--yes-remove-keys'],
  })
  assert.deepEqual(forwardCommand(['cloud'], base).args, ['exec', '--yes', CLOUD_SPEC, '--'])
  assert.deepEqual(forwardCommand(['cloud', 'list'], { ...base, env: { ACRYL_CLOUD: ' file:/x/s.tgz ' } }).args, ['exec', '--yes', 'file:/x/s.tgz', '--', 'list'])
  assert.ok(HELP.includes('acryl cloud <command>'))
  // `acryl attach ...` is the same CLI's attach command.
  assert.deepEqual(forwardCommand(['attach', '--box', 'b1', '--agent', 'codex'], base).args, ['exec', '--yes', CLOUD_SPEC, '--', 'attach', '--box', 'b1', '--agent', 'codex'])
  assert.ok(HELP.includes('acryl attach'))
})

test('ACRYL_CLOUD accepts a local tarball or package path and treats it as an npm file: spec', () => {
  const cwd = tmpdir()
  const tgz = join(cwd, 'session-move-0.3.1.tgz')
  assert.equal(fileSpecOf(tgz, cwd), `file:${tgz}`)
  assert.equal(fileSpecOf('./session-move-0.3.1.tgz', cwd), `file:${tgz}`)
  assert.equal(fileSpecOf('session-move-0.3.1.tgz', cwd), `file:${tgz}`)
  assert.equal(fileSpecOf('file:/tmp/session-move-0.3.1.tgz', cwd), 'file:/tmp/session-move-0.3.1.tgz')
  assert.equal(fileSpecOf('@acryldev/session-move@0.3.1', cwd), '@acryldev/session-move@0.3.1')
  const base = { env: { ACRYL_CLOUD: tgz }, platform: 'linux', cwd, execPath: '/usr/bin/node', exists: () => false, home: '/h/.acryl', terminal: false }
  assert.deepEqual(forwardCommand(['cloud', 'list'], base).args, ['exec', '--yes', `file:${tgz}`, '--', 'list'])
  assert.deepEqual(forwardCommand(['attach', '--box', 'b1'], base).args, ['exec', '--yes', `file:${tgz}`, '--', 'attach', '--box', 'b1'])
})

test('acryl cloud --help reaches the CLI (the real selector, npm exec, a package with the real name and bin)', { timeout: 120_000 }, () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'acryl-launcher-cloud-')))
  try {
    const selector = join(root, 'acryl')
    mkdirSync(selector)
    for (const file of readdirSync(selectorSource)) if (file.endsWith('.js') || file === 'package.json') cpSync(join(selectorSource, file), join(selector, file))
    cpSync(timing, join(selector, 'timing.mjs'))
    const cloud = join(root, 'session-move')
    mkdirSync(cloud)
    writeFileSync(join(cloud, 'package.json'), JSON.stringify({ name: '@acryldev/session-move', version: '1.0.0', bin: { 'acryl-session-move': 'bin.js' } }))
    writeFileSync(join(cloud, 'bin.js'), '#!/usr/bin/env node\nconsole.log("CLOUD-CLI " + JSON.stringify(process.argv.slice(2)))\n')
    const home = join(root, 'home')
    mkdirSync(home)
    const env = { ...process.env, HOME: home, USERPROFILE: home, ACRYL_CLOUD: cloud, npm_config_cache: join(root, 'npm-cache') }
    for (const name of ['npm_execpath', 'npm_config_package']) delete env[name]
    const ran = spawnSync(process.execPath, [join(selector, 'bin.js'), 'cloud', '--help'], { env, encoding: 'utf8' })
    assert.equal(ran.status, 0, ran.stderr)
    assert.match(ran.stdout, /^CLOUD-CLI \["--help"\]$/mu)
    const sent = spawnSync(process.execPath, [join(selector, 'bin.js'), 'cloud', 'send', 's-1', '--box', 'b1'], { env, encoding: 'utf8' })
    assert.match(sent.stdout, /^CLOUD-CLI \["send","s-1","--box","b1"\]$/mu)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
