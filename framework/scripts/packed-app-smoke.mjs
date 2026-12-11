#!/usr/bin/env node
/**
 * The packed-app smoke (spec 049's product split): pack an installed app as a product, mount the DMG, and launch the product twice — once with a throwaway
 * HOME under `/tmp` (a symlinked path, as a moved home or a test's home is) and once under a real, non-symlinked throwaway folder (`~/_testfield`, deleted
 * after) — waiting each time for the host to serve a 200 for its page. The release runs this before publishing a product: a packed app that serves no page
 * in either home must never ship.
 *
 * Usage: node framework/scripts/packed-app-smoke.mjs <app-folder> [--out <dir>] [--keep]
 * The app folder must be installed (`node_modules`): `acryl new` leaves it so. The packer keeps its `file:`/`link:` dependency specs, so a branch's or a
 * team's local packages are the ones packed. macOS only (the DMG and `hdiutil`).
 */
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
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
// The two homes: the symlinked /tmp (macOS /tmp -> /private/tmp) and a real folder under ~/_testfield. Never ~/.acryl.
const realBase = join(homedir(), '_testfield')
mkdirSync(realBase, { recursive: true })
const homes = [
  mkdtempSync(join('/tmp', 'packed-smoke-home-')),
  mkdtempSync(join(realBase, 'packed-app-smoke-home-')),
]
let child
let attached = false
const clean = () => {
  try {
    child?.kill('SIGTERM')
  } catch {}
  if (attached) spawnSync('hdiutil', ['detach', mount, '-force'], { stdio: 'ignore' })
  if (!keep) {
    rmSync(mount, { recursive: true, force: true })
    for (const home of homes) rmSync(home, { recursive: true, force: true })
    try {
      rmSync(realBase, { recursive: false })
    } catch {
      // The folder has other test material in it; it is not this smoke's to remove.
    }
    if (outArgument === undefined) rmSync(outDir, { recursive: true, force: true })
  }
}
const fail = (why, output = '') => {
  if (output !== '') console.error(output)
  console.error(`packed-app-smoke: FAILED: ${why}`)
  clean()
  process.exit(1)
}

/** Launch the product with `home`, wait for its page address, and answer its HTTP status (0 when it never served one). */
async function launch(binary, product, home) {
  console.log(`packed-app-smoke: launching ${product} with HOME=${home}`)
  const started = spawn(binary, [], {
    env: { ...process.env, HOME: home },
    stdio: ['ignore', 'pipe', 'pipe'],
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
    await new Promise((done) => setTimeout(done, 100))
  }
  if (address === undefined) return { status: 0, output, address }
  const status = await fetch(address).then(
    (response) => response.status,
    () => 0,
  )
  return { status, output, address }
}

try {
  console.log(`packed-app-smoke: packing ${appDir}`)
  const pack = spawnSync(packer, ['pack', '--from', appDir, '--out', outDir], {
    cwd: appDir,
    stdio: 'inherit',
  })
  if (pack.status !== 0) fail(`pack exited ${String(pack.status)}`)
  const dmg = readdirSync(outDir).find((name) => name.endsWith('.dmg'))
  if (dmg === undefined) fail(`no .dmg in ${outDir}`)
  const attach = spawnSync(
    'hdiutil',
    ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, join(outDir, dmg)],
    { stdio: 'inherit' },
  )
  if (attach.status !== 0) fail(`mounting ${dmg} exited ${String(attach.status)}`)
  attached = true
  const product = readdirSync(mount).find((name) => name.endsWith('.app'))
  if (product === undefined) fail(`no .app in the mounted ${dmg}`)
  const binary = join(mount, product, 'Contents', 'MacOS', product.replace(/\.app$/u, ''))
  for (const home of homes) {
    const { status, output, address } = await launch(binary, product, home)
    try {
      child?.kill('SIGTERM')
    } catch {}
    child = undefined
    if (address === undefined)
      fail(`no page address with HOME=${home} (see its output above)`, output)
    if (status !== 200)
      fail(`the page answered ${String(status)}, not 200, with HOME=${home}`, output)
    console.log(
      `packed-app-smoke: served 200 with HOME=${home} (${address.replace(/token=.*/u, 'token=…')})`,
    )
    await new Promise((done) => setTimeout(done, 500))
  }
  console.log(`packed-app-smoke: PASS: ${product} served its page in ${String(homes.length)} homes`)
  clean()
} catch (cause) {
  fail(cause instanceof Error ? cause.message : String(cause))
}
