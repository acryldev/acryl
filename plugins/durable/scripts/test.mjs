#!/usr/bin/env node
// The package's tests: the suites twice (the second with document retention off, as upstream runs them), then the kill-resume proof.
// A script rather than `A=0 vitest` in package.json, because Windows' shell does not take a variable before a command.
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const vitestPackage = createRequire(join(root, 'package.json')).resolve('vitest/package.json')
const vitest = join(dirname(vitestPackage), 'vitest.mjs')
const steps = [
  [[vitest, '--run'], {}],
  [[vitest, '--run'], { PI_DURABLE_DOCUMENT_RETENTION_MS: '0' }],
  [[join(root, 'scripts', 'kill-resume-proof.mjs')], {}],
]
for (const [args, env] of steps) {
  const { status } = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  if (status !== 0) process.exit(status ?? 1)
}
