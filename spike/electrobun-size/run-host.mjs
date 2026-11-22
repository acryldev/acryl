/**
 * Spike: start a packed product's frame host headless and check it the way the walk does: time to the host line, the frame page answers 200, the door
 * `.acryl/bin/acryl look` answers, then stop it and check no process of its group is left.
 *
 *   node run-host.mjs --program <payload> --runtime <node|bun path> [--vcs <bin>] [--preload-flag --preload] [--preloads a,b] [--keep]
 * HOME and ACRYL_HOME must already point at a scratch folder (the caller's job).
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { linkProgram, openProduct, startFrameHost } from './shell-core.mjs'

const args = process.argv.slice(2)
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d)
if (!process.env.ACRYL_HOME?.includes('_testfield')) throw new Error('run-host: ACRYL_HOME must be a _testfield scratch folder')
const program = opt('--program')
const runtime = opt('--runtime')
const vcsBin = opt('--vcs')
const preloads = opt('--preloads')?.split(',').filter(Boolean)
const t0 = performance.now()
const { chosen, instance, product } = await openProduct({ program, vcsBin })
// --link: the Program linked into the app's source (Bun, no bundle overlay), and the host started from the source.
const linkMode = args.includes('--link')
if (linkMode) console.log(`RESULT linked ${linkProgram(program, chosen.root, product.program).join(' ')}`)
const tOpen = performance.now()
const host = startFrameHost({
  hostScript: linkMode ? join(chosen.root, 'scripts', 'ide-host.mjs') : undefined,
  program,
  chosen,
  instance,
  runtime,
  vcsBin,
  preloadFlag: opt('--preload-flag', '--import'),
  preloads: opt('--preloads') === undefined ? undefined : preloads,
  runtimeArgs: opt('--runtime-args', '').split(',').filter(Boolean),
  write: (t) => process.stderr.write(t.replace(/token=[\w-]+/gu, 'token=<redacted>')),
})
let url
try {
  url = await host.ready
} catch (e) {
  console.log(`RESULT host-failed ${e.message.replace(/token=[\w-]+/gu, 'token=<redacted>')}`)
  // The watcher outlives a failed host (it waits for a file change): stop it, or it stays running after this script.
  await host.stop()
  process.exit(1)
}
const tReady = performance.now()
const first = await fetch(url, { redirect: 'manual' })
const cookie = (first.headers.get('set-cookie') ?? '').split(';')[0]
const page = first.status >= 300 && first.status < 400 ? await fetch(new URL(first.headers.get('location'), url), { headers: { cookie } }) : first
const html = await page.text()
console.log(`RESULT first-status ${first.status} title ${/<title>([^<]*)/u.exec(html)?.[1]}`)
const tPage = performance.now()
console.log(`RESULT open ${(tOpen - t0).toFixed(0)}ms host-line ${(tReady - tOpen).toFixed(0)}ms first-page ${(tPage - tOpen).toFixed(0)}ms status ${page.status} bytes ${html.length}`)
console.log(`RESULT app-root ${chosen.root}`)
for (const path of ['/app', '/app/about']) {
  const answer = await fetch(new URL(path, url), { headers: { cookie } })
  const body = await answer.text()
  console.log(`RESULT ${path} ${answer.status} ${/<h1>([^<]*)/u.exec(body)?.[1] ?? ''}`)
}
const door = join(chosen.root, '.acryl', 'bin', 'acryl')
if (existsSync(door)) {
  const look = spawnSync(door, [process.env.DOOR_CMD ?? 'brief'], { cwd: chosen.root, encoding: 'utf8', timeout: 60_000, env: { ...process.env, PATH: `${join(runtime, '..')}:${process.env.PATH}` } })
  console.log(`RESULT door exit ${look.status}\n${(look.stdout + look.stderr).slice(0, 1500)}`)
} else console.log(`RESULT door-missing ${door}`)
if (args.includes('--keep')) {
  console.log(`RESULT keep url ${url.replace(/token=[\w-]+/gu, 'token=<redacted>')} pid ${host.pid}`)
  await new Promise((d) => process.once('SIGINT', d))
}
await host.stop()
let left = ''
try {
  left = execFileSync('pgrep', ['-g', String(host.pid)], { encoding: 'utf8' }).trim()
} catch {}
console.log(`RESULT stopped leftover-processes ${left === '' ? 'none' : left.replace(/\n/gu, ',')}`)
