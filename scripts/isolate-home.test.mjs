import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const setup = fileURLToPath(new URL('./testing/isolate-home.ts', import.meta.url))

const scratch = () => mkdtempSync(join(tmpdir(), 'acryl-isolate-home-test-'))

const childEnv = root => {
  const env = { ...process.env, TMPDIR: root, TEMP: root, TMP: root }
  delete env.VITEST
  delete env.ACRYL_TESTS_KEEP_REAL_HOME
  return env
}

const run = (root, source) => new Promise(resolve => {
  const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', source], { env: childEnv(root), stdio: ['ignore', 'pipe', 'inherit'] })
  let out = ''
  child.stdout.on('data', chunk => { out += chunk })
  child.on('exit', code => resolve({ code, out }))
})

test('removes its home when the process exits normally', async () => {
  const root = scratch()
  try {
    const decoy = join(root, 'acryl-test-home-decoy')
    const real = join(root, 'real-home', '.acryl')
    mkdirSync(decoy)
    mkdirSync(real, { recursive: true })
    const source = `await import(${JSON.stringify(pathToFileURL(setup).href)}); console.log(process.env.HOME)`
    const { code, out } = await run(root, source)
    assert.equal(code, 0)
    const home = out.trim()
    assert.equal(join(home, '..'), root, 'the home is made inside the temp dir handed to the process')
    assert.equal(existsSync(home), false, 'the folder is gone after the process exits')
    assert.equal(existsSync(decoy), true, 'a sibling with the same prefix is left alone')
    assert.equal(existsSync(real), true, 'another folder is left alone')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('removes every home it made when the worker is ended with SIGTERM, as Vitest does', { skip: process.platform === 'win32' }, async () => {
  const root = scratch()
  try {
    const decoy = join(root, 'acryl-test-home-decoy')
    mkdirSync(decoy)
    writeFileSync(join(decoy, 'keep'), 'x')
    // Two query strings evaluate the setup twice in one process, as Vitest does for two test files in one worker.
    const source = `
      await import(${JSON.stringify(`${pathToFileURL(setup).href}?first`)})
      const first = process.env.HOME
      await import(${JSON.stringify(`${pathToFileURL(setup).href}?second`)})
      console.log(first)
      console.log(process.env.HOME)
      process.env.HOME = ${JSON.stringify(decoy)}
      process.env.USERPROFILE = ${JSON.stringify(decoy)}
      setInterval(() => {}, 1000)
    `
    const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', source], { env: childEnv(root), stdio: ['ignore', 'pipe', 'inherit'] })
    const homes = await new Promise((resolve, reject) => {
      let out = ''
      child.stdout.on('data', chunk => {
        out += chunk
        const lines = out.split('\n').filter(value => value.trim()).map(value => value.trim())
        if (lines.length === 2) resolve(lines)
      })
      child.on('error', reject)
      child.on('exit', code => reject(new Error(`child exited with ${code} before printing its homes: ${out}`)))
    })
    const exited = new Promise(resolve => child.on('exit', resolve))
    child.kill('SIGTERM')
    await exited
    assert.equal(homes.length, 2)
    for (const home of homes) assert.equal(existsSync(home), false, `${home} is gone after the worker is terminated`)
    assert.equal(existsSync(join(decoy, 'keep')), true, 'the folder assigned to HOME later is left alone')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
