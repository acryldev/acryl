// The terminal agent, like every app `acryl` starts, gets the key stored by `acryl model set deepseek` as DEEPSEEK_API_KEY.
// The selector is the real one, run by node; its runtime launcher is a stand-in (the real runtime is a 450 MB download) that records the
// environment the selector hands it.
import assert from 'node:assert/strict'
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const selectorSource = fileURLToPath(new URL('..', import.meta.url))
const launcherSource = fileURLToPath(new URL('../../../plugins/launcher', import.meta.url))

test('acryl ade --tui and a bare prompt start the terminal agent with the stored model key as DEEPSEEK_API_KEY', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'acryl-launcher-terminal-')))
  try {
    const selector = join(root, 'acryl')
    mkdirSync(selector)
    for (const file of readdirSync(selectorSource)) if (/\.m?js$/u.test(file) || file === 'package.json') cpSync(join(selectorSource, file), join(selector, file))
    // The real model-key.js beside a minimal launcher.js: appEnvironment() loads launcher.js for modelEnv only, and packing the whole bundle
    // needs workspace packages built first (CI runs the script tests before that build, as cloud.test.mjs notes for timing.mjs).
    copyFileSync(join(launcherSource, 'timing.mjs'), join(selector, 'timing.mjs'))
    copyFileSync(join(launcherSource, 'model-key.js'), join(selector, 'model-key.js'))
    writeFileSync(join(selector, 'launcher.js'), "export { modelEnv } from './model-key.js'\n")
    const runtime = join(selector, 'fake-runtime.js')
    writeFileSync(runtime, 'import { writeFileSync } from "node:fs"\nwriteFileSync(process.env.ACRYL_TEST_SEEN, JSON.stringify({ key: process.env.DEEPSEEK_API_KEY ?? null, args: process.argv.slice(2) }))\n')
    writeFileSync(join(selector, 'runtime.js'), [
      "export const targetFor = () => 'linux-x64'",
      "export const targetPackageName = () => 'fake-runtime'",
      `export function runtimeLauncher() { return ${JSON.stringify(runtime)} }`,
      'export function runtimeCommand(launcher, args) { return { command: process.execPath, args: [launcher, ...args] } }',
      'export function forwardStopSignals() { return () => {} }',
      '',
    ].join('\n'))
    const home = join(root, 'home')
    mkdirSync(join(home, '.acryl'), { recursive: true })
    const KEY = 'sk-0123456789abcdef0123456789abcdef'
    writeFileSync(join(home, '.acryl', 'model.json'), JSON.stringify({ deepseek: KEY }))
    const seen = join(root, 'seen.json')
    const env = { ...process.env, HOME: home, USERPROFILE: home, ACRYL_TEST_SEEN: seen }
    delete env.DEEPSEEK_API_KEY
    for (const words of [['ade', '--tui', '-p', 'hi'], ['-p', 'hi']]) {
      const ran = spawnSync(process.execPath, [join(selector, 'bin.js'), ...words], { env, encoding: 'utf8' })
      assert.equal(ran.status, 0, ran.stderr)
      assert.deepEqual(JSON.parse(readFileSync(seen, 'utf8')), { key: KEY, args: ['-p', 'hi'] })
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
