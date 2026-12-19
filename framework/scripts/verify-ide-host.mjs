#!/usr/bin/env node
// The composition gate for the host inversion (docs/plans/ide-host-inversion.md): the blank template is scaffolded through the built CLI with the
// frame packages as `file:` specs, installed, and its generated launcher runs in --check mode. It must report every row active, none pending,
// no DSH web row mounted, and a provider removed/restored and two reloads clean. The browser acceptance ((a)-(h), the PTY, the chat mock, the
// door) is the template gate; this one is the composition.
//
//   node --import ./scripts/workspace-source.mjs scripts/verify-ide-host.mjs [--keep]
import './lib/scratch-home.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { devtools, startChrome, stopChrome } from './lib/door-probe.mjs'
import { frameSpecsEnv } from './lib/ide-specs.mjs'
import { pinUnpublishedPackages } from './lib/local-packages.mjs'

const root = resolve(import.meta.dirname, '..')
const scratch = mkdtempSync(join(tmpdir(), 'verify-ide-host-'))
const keep = process.argv.includes('--keep')
const log = (message) => console.log(`verify-ide-host: ${message}`)
const fail = (message) => {
  throw new Error(`verify-ide-host: ${message}`)
}
const cli = join(root, 'packages', 'cli', 'bin', 'acrylblends.js')
const app = join(scratch, 'app')
const home = join(scratch, 'home')

const run = (command, args, cwd = app, extraEnv = {}) => {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  })
  if (result.status !== 0)
    fail(
      `${command} ${args.join(' ')} failed (exit ${String(result.status)}):\n${result.stdout}${result.stderr}`,
    )
  return result.stdout
}

try {
  const env = {
    ACRYLBLENDS_FRAME_PACKAGES: frameSpecsEnv(root, {
      dshVersion: '0.3.0-rc.4',
    }),
  }
  run(
    process.execPath,
    [cli, 'init', app, '--name', 'host-app', '--template', 'blank', '--yes', '--no-next'],
    root,
    env,
  )
  // A release-prep commit raises versions npm does not have yet: those come from this checkout's packed tarballs.
  pinUnpublishedPackages(app, resolve(root, '..'), scratch, log)
  run('npm', ['install', '--no-audit', '--no-fund'])
  log('scaffolded and installed the blank app')
  const check = run(
    process.execPath,
    ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs', '--check'],
    app,
    { ACRYLBLENDS_HOME: home, ACRYLBLENDS_PORT: '0' },
  )
  for (const line of check.split('\n').filter((entry) => entry.startsWith('acrylblends host:')))
    log(line.slice('acrylblends host: '.length))
  if (!/every row active \(\d+ rows\), no DSH web row mounted/u.test(check))
    fail(`the composition did not report every row active with no DSH web row:\n${check}`)
  if (!/PENDING on provider removal, active on restore, two reloads clean/u.test(check))
    fail(`the lifecycle check did not pass:\n${check}`)
  run('npm', ['test'])
  run('npm', ['run', 'check'])
  log("the app's own tests and typecheck pass")

  // Client boot: a server row can be ACTIVE while the browser half's required client entries stay PENDING (DSH 0.3 plugin rows waiting
  // for a service no mounted row provides), which --check cannot see. Boot the same host and page in headless Chrome and fail on the
  // pending-entries banner, so a missing client provider row cannot reach a release.
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
  const hostEnv = { ...process.env, ACRYLBLENDS_HOME: home, ACRYLBLENDS_PORT: '0' }
  const host = spawn(
    process.execPath,
    ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs'],
    { cwd: app, env: hostEnv, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let hostOutput = ''
  host.stdout.on('data', (chunk) => {
    hostOutput += chunk
  })
  host.stderr.on('data', (chunk) => {
    hostOutput += chunk
  })
  const chromeProfile = mkdtempSync(join(tmpdir(), 'verify-ide-host-chrome-'))
  let chrome
  let session
  try {
    const url = await (async () => {
      const deadline = Date.now() + 60_000
      while (Date.now() < deadline) {
        const found = /acrylblends host: (http:\/\/\S+)/u.exec(hostOutput)
        if (found !== null) return found[1]
        if (host.exitCode !== null)
          fail(
            `the client boot host exited (${String(host.exitCode)}):\n${hostOutput.slice(-2500)}`,
          )
        await sleep(100)
      }
      fail(`the client boot host printed no address:\n${hostOutput.slice(-2500)}`)
    })()
    chrome = await startChrome(chromeProfile)
    session = await devtools(chrome.port)
    await session.send('Page.enable')
    await session.send('Network.enable')
    await session.send('Page.navigate', { url })
    let booted = false
    let pageText = ''
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      await sleep(250)
      const answer = await session.send('Runtime.evaluate', {
        expression: `({ text: document.body?.innerText ?? '', right: document.querySelector('.acrylBlendsRight') !== null })`,
        returnByValue: true,
      })
      pageText = answer.result?.result?.value?.text ?? ''
      const right = answer.result?.result?.value?.right === true
      if (/Failed to load plugins|web boot:|did not activate|pending \(waiting/iu.test(pageText))
        fail(`the client boot failed in the browser:\n${pageText.slice(0, 2500)}`)
      if (right && pageText.includes('DeepSeek')) {
        booted = true
        break
      }
    }
    if (!booted)
      fail(`the client page did not render the frame in 30 s:\n${pageText.slice(0, 2500)}`)
    log('the client page boots in headless Chrome with no required client entry pending')
  } finally {
    session?.close()
    if (chrome !== undefined) await stopChrome(chrome.child)
    if (host.exitCode === null) {
      host.kill('SIGTERM')
      await Promise.race([
        new Promise((done) => host.once('exit', done)),
        sleep(5_000).then(() => {
          host.kill('SIGKILL')
        }),
      ])
    }
    rmSync(chromeProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  log('OK')
} finally {
  if (keep) console.error(`verify-ide-host: kept ${scratch}`)
  else rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
