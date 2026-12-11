// Spec 001 T101: ACRYL_TIMING=1 prints one line per phase, "acryl timing: <phase> <ms>"; nothing prints without it.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const run = env => spawnSync(process.execPath, ['--input-type=module', '-e', "import { timed } from './timing.mjs'; timed('probe', process.hrtime.bigint())"], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', env: { ...process.env, ...env } })

test('prints one phase line only when ACRYL_TIMING=1', () => {
  const off = run({ ACRYL_TIMING: '' })
  assert.equal(off.stdout, '')
  const on = run({ ACRYL_TIMING: '1' })
  assert.match(on.stdout, /^acryl timing: probe \d+\n$/)
})
