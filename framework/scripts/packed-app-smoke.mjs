#!/usr/bin/env node
/**
 * The packed-app smoke (spec 049's product split): pack an installed app as a product, mount the DMG, and launch the product twice — once with a throwaway
 * HOME under `/tmp` (a symlinked path, as a moved home or a test's home is) and once under a real, non-symlinked throwaway folder (`~/_testfield`, deleted
 * after) — waiting each time for the host to serve a 200 for its page. The release runs this before publishing a product: a packed app that serves no page
 * in either home must never ship.
 *
 * The app always stops and the image always detaches — on success, a failure, the launch timeout, SIGINT or SIGTERM — and the script checks nothing is
 * left running from the image afterwards. The app runs in its own process group and its host and renderers are killed by the image's path, so a window
 * that ignores SIGTERM cannot outlive the smoke.
 *
 * Usage: node framework/scripts/packed-app-smoke.mjs <app-folder> [--out <dir>] [--keep]
 * The app folder must be installed (`node_modules`): `acryl new` leaves it so. macOS only (the DMG and `hdiutil`).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir, userInfo } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const app = args.find((argument) => !argument.startsWith('-'))
const keep = args.includes('--keep')
const outAt = args.indexOf('--out')
const outArgument = outAt === -1 ? undefined : args[outAt + 1]
if (app === undefined) {
  console.error(
    'usage: node framework/scripts/packed-app-smoke.mjs <app-folder> [--out <dir>] [--keep]',
  )
  process.exit(2)
}
if (process.platform !== 'darwin') {
  console.error(
    'packed-app-smoke: this smoke mounts a macOS DMG; run it on macOS (the release runner)',
  )
  process.exit(2)
}

const appDir = resolve(app)
const packer = join(appDir, 'node_modules', '.bin', 'acrylblends')
const outDir =
  outArgument === undefined
    ? mkdtempSync(join(tmpdir(), 'packed-smoke-out-'))
    : resolve(outArgument)
const mount = mkdtempSync(join(tmpdir(), 'packed-smoke-mount-'))
// The two homes: the symlinked /tmp (macOS /tmp -> /private/tmp) and a real folder under the user's ~/_testfield. The real one comes from the OS user
// record, not the process HOME: a run's HOME can itself be the symlinked throwaway (this smoke's run does), and the point is a non-symlinked path. Never ~/.acryl;
// ~/_testfield/.metadata_never_index is left in place.
const realBase = join(userInfo().homedir, '_testfield')
mkdirSync(realBase, { recursive: true })
const homes = [
  mkdtempSync(join('/tmp', 'packed-smoke-home-')),
  mkdtempSync(join(realBase, 'packed-app-smoke-home-')),
]
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
let child
let attached = false
let stopping

/** Stop everything started from the image: the app's process group, and by the image's path the host and renderers its main started. */
async function stopApp() {
  spawnSync('pkill', ['-TERM', '-f', mount], { stdio: 'ignore' })
  await sleep(3_000)
  spawnSync('pkill', ['-KILL', '-f', mount], { stdio: 'ignore' })
  try {
    if (child !== undefined) process.kill(-child.pid, 'SIGKILL')
  } catch {}
  try {
    child?.kill('SIGKILL')
  } catch {}
  child = undefined
  await sleep(500)
}

/** The one stop: the app, the image (also when Ctrl+C or a timeout ends the smoke), and unless --keep the temporary folders; then check the image is unused. */
function stop() {
  stopping ??= (async () => {
    await stopApp()
    if (attached) {
      spawnSync('hdiutil', ['detach', mount, '-force'], { stdio: 'ignore' })
      attached = false
    }
    const left = spawnSync('pgrep', ['-f', mount], { encoding: 'utf8' }).stdout?.trim() ?? ''
    if (left !== '')
      console.error(`packed-app-smoke: WARNING: processes still use ${mount}: ${left}`)
    if (!keep) {
      rmSync(mount, { recursive: true, force: true })
      for (const home of homes) rmSync(home, { recursive: true, force: true })
      try {
        rmSync(realBase, { recursive: false })
      } catch {
        // The folder holds other test material; it is not this smoke's to remove.
      }
      if (outArgument === undefined) rmSync(outDir, { recursive: true, force: true })
    }
  })()
  return stopping
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    console.error(`packed-app-smoke: ${signal}; stopping the app and detaching ${mount}`)
    void stop().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143))
  })
}

/** Launch the product with `home`, wait for its page address, and answer the page's HTTP status through the door's one-time token (0 when it never served). */
async function launch(binary, product, home) {
  console.log(`packed-app-smoke: launching ${product} with HOME=${home}`)
  const started = spawn(binary, [], {
    env: { ...process.env, HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  child = started
  let output = ''
  started.stdout.on('data', (chunk) => {
    output += String(chunk)
    process.stdout.write(chunk)
  })
  started.stderr.on('data', (chunk) => {
    output += String(chunk)
    process.stderr.write(chunk)
  })
  const deadline = Date.now() + 120_000
  let address
  while (Date.now() < deadline) {
    const found = /https?:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/u.exec(output)
    if (found !== null) {
      address = found[0]
      break
    }
    if (started.exitCode !== null) break
    await sleep(100)
  }
  if (address === undefined) return { status: 0, output, address }
  // The address's token is the door's one-time sign-in: it answers with a cookie and the page's location; the request after it is the page (a plain fetch
  // without the cookie answers 401). The smoke follows that like a browser.
  const first = await fetch(address, { redirect: 'manual' }).catch(() => undefined)
  if (first === undefined) return { status: 0, output, address }
  if (first.status < 300 || first.status >= 400) return { status: first.status, output, address }
  const location = first.headers.get('location')
  const cookie = first.headers.getSetCookie?.()[0]?.split(';')[0] ?? ''
  if (location === null || cookie === '') return { status: first.status, output, address }
  const page = await fetch(new URL(location, address), { headers: { cookie } }).catch(
    () => undefined,
  )
  return { status: page?.status ?? 0, output, address }
}

try {
  console.log(`packed-app-smoke: packing ${appDir}`)
  const pack = spawnSync(packer, ['pack', '--from', appDir, '--out', outDir], {
    cwd: appDir,
    stdio: 'inherit',
  })
  if (pack.status !== 0) throw new Error(`pack exited ${String(pack.status)}`)
  const dmg = readdirSync(outDir).find((name) => name.endsWith('.dmg'))
  if (dmg === undefined) throw new Error(`no .dmg in ${outDir}`)
  const attach = spawnSync(
    'hdiutil',
    ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, join(outDir, dmg)],
    { stdio: 'inherit' },
  )
  if (attach.status !== 0) throw new Error(`mounting ${dmg} exited ${String(attach.status)}`)
  attached = true
  const product = readdirSync(mount).find((name) => name.endsWith('.app'))
  if (product === undefined) throw new Error(`no .app in the mounted ${dmg}`)
  const binary = join(mount, product, 'Contents', 'MacOS', product.replace(/\.app$/u, ''))
  for (const home of homes) {
    const { status, output, address } = await launch(binary, product, home)
    await stopApp()
    if (address === undefined)
      throw new Error(`no page address with HOME=${home} (see its output above)\n${output}`)
    if (status !== 200)
      throw new Error(`the page answered ${String(status)}, not 200, with HOME=${home}\n${output}`)
    console.log(
      `packed-app-smoke: served 200 with HOME=${home} (${address.replace(/token=.*/u, 'token=…')})`,
    )
  }
  console.log(`packed-app-smoke: PASS: ${product} served its page in ${String(homes.length)} homes`)
} catch (cause) {
  console.error(
    `packed-app-smoke: FAILED: ${cause instanceof Error ? cause.message : String(cause)}`,
  )
  process.exitCode = 1
} finally {
  await stop()
}
