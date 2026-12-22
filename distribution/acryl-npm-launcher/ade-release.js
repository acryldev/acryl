// ACRYL ADE as the prebuilt OS app from its GitHub release (spec 050 T023): one download, its SHA-256 checked against
// the digest GitHub publishes for the release asset (never against the file itself), unpacked under the ACRYL home.
// Any refusal (no asset for this OS/CPU, no digest, download or unpack failure, hash mismatch) falls back to source.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { MANAGED, managedSteps } from './managed.js'

export const ADE_RELEASE_REPO = 'acrylblends/05-acryl-ade'
export const ADE_RELEASE_API = `https://api.github.com/repos/${ADE_RELEASE_REPO}/releases/latest`

const HEADERS = { Accept: 'application/vnd.github+json', 'User-Agent': 'acryl-selector' }
const MARKER = '.prebuilt.json'

/** The release asset for this OS/CPU, with the expected SHA-256 taken from the release's own `digest` field. */
export function selectAdeAsset(release, { platform = process.platform, arch = process.arch } = {}) {
  const cpu = arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x64' : undefined
  if (cpu === undefined) return { error: `ACRYL ADE has no prebuilt app for ${platform}-${arch}` }
  const name = platform === 'darwin' ? `ACRYL-ADE-mac-${cpu}.dmg`
    : platform === 'linux' ? `ACRYL-ADE-linux-${cpu}.tar.gz`
    : platform === 'win32' ? `ACRYL-ADE-win-${cpu}.exe`
    : undefined
  if (name === undefined) return { error: `ACRYL ADE has no prebuilt app for ${platform}-${arch}` }
  if (!release || !Array.isArray(release.assets)) return { error: 'the ACRYL ADE release has no assets' }
  const asset = release.assets.find(item => item && item.name === name)
  const version = release.tag_name ?? 'unknown'
  if (asset === undefined) return { error: `the ACRYL ADE release ${version} has no ${name}` }
  const digest = typeof asset.digest === 'string' ? asset.digest.trim().toLowerCase() : ''
  if (!/^sha256:[0-9a-f]{64}$/u.test(digest)) return { error: `the ACRYL ADE release ${version} publishes no sha256 digest for ${name}` }
  if (typeof asset.browser_download_url !== 'string' || asset.browser_download_url === '') return { error: `the ACRYL ADE release ${version} has no download URL for ${name}` }
  return { name, url: asset.browser_download_url, digest: digest.slice('sha256:'.length), size: asset.size, version }
}

export function fileSha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

async function defaultFetchRelease(timeout) {
  const response = await fetch(ADE_RELEASE_API, {
    headers: HEADERS,
    ...(timeout === undefined ? {} : { signal: AbortSignal.timeout(timeout) }),
  })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for the ACRYL ADE release`)
  return response.json()
}

async function defaultDownload(url, target) {
  const response = await fetch(url, { headers: HEADERS, redirect: 'follow' })
  if (!response.ok) throw new Error(`downloading ${url} failed: ${response.status} ${response.statusText}`)
  if (response.body === null) { writeFileSync(target, Buffer.from(await response.arrayBuffer())); return }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(target))
}

const defaultRun = (command, args, options) => spawnSync(command, args, { stdio: 'ignore', ...options })

function ran(run, command, args, options) {
  const result = run(command, args, options)
  if (result.error) throw new Error(`${command} could not run: ${result.error.message}`)
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status ?? result.signal ?? 'no status'}`)
  return result
}

/** Unpack the verified asset into `<home>/ade.next`, then swap it into `<home>/ade` only after its layout checks pass. */
export function installAdeArchive({ home, platform = process.platform, archive, run = defaultRun }) {
  const folder = join(home, MANAGED.ade.folder)
  const staging = join(home, `${MANAGED.ade.folder}.next`)
  const previous = join(home, `${MANAGED.ade.folder}.prev`)
  rmSync(staging, { recursive: true, force: true })
  rmSync(previous, { recursive: true, force: true })
  mkdirSync(staging, { recursive: true })
  try {
    let root
    let gui
    if (platform === 'darwin') {
      const mount = join(home, '.ade-mount')
      rmSync(mount, { recursive: true, force: true })
      mkdirSync(mount, { recursive: true })
      ran(run, 'hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, archive])
      try {
        const app = readdirSync(mount).find(name => name.endsWith('.app'))
        if (app === undefined) throw new Error('the ACRYL ADE disk image has no .app')
        ran(run, 'ditto', [join(mount, app), join(staging, app)])
      } finally {
        run('hdiutil', ['detach', '-quiet', mount])
        rmSync(mount, { recursive: true, force: true })
      }
      const app = readdirSync(staging).find(name => name.endsWith('.app'))
      if (app === undefined) throw new Error('the ACRYL ADE app was not copied')
      const macos = join(staging, app, 'Contents', 'MacOS')
      const exe = readdirSync(macos).find(name => statSync(join(macos, name)).isFile())
      if (exe === undefined || !existsSync(join(staging, app, 'Contents', 'Resources', 'app', 'scripts', 'ide-host.mjs'))) throw new Error('the ACRYL ADE app has an unexpected layout')
      root = join(folder, app, 'Contents', 'Resources', 'app')
      gui = join(folder, app, 'Contents', 'MacOS', exe)
    } else if (platform === 'linux') {
      ran(run, 'tar', ['-xzf', archive, '-C', staging])
      if (!existsSync(join(staging, 'acryl-ade', 'lib', 'resources', 'app', 'scripts', 'ide-host.mjs')) || !existsSync(join(staging, 'acryl-ade', 'acryl-ade'))) throw new Error('the ACRYL ADE archive has an unexpected layout')
      root = join(folder, 'acryl-ade', 'lib', 'resources', 'app')
      gui = join(folder, 'acryl-ade', 'acryl-ade')
    } else if (platform === 'win32') {
      ran(run, archive, ['/S', `/D=${staging}`])
      const exe = readdirSync(staging).find(name => name.endsWith('.exe'))
      if (exe === undefined || !existsSync(join(staging, 'resources', 'app', 'scripts', 'ide-host.mjs'))) throw new Error('the ACRYL ADE installer has an unexpected layout')
      root = join(folder, 'resources', 'app')
      gui = join(folder, exe)
    } else {
      throw new Error(`ACRYL ADE has no prebuilt app for ${platform}`)
    }
    if (existsSync(folder)) renameSync(folder, previous)
    try {
      renameSync(staging, folder)
    } catch (cause) {
      if (existsSync(previous) && !existsSync(folder)) renameSync(previous, folder)
      throw cause
    }
    return { root, gui, previous }
  } catch (cause) {
    rmSync(staging, { recursive: true, force: true })
    if (existsSync(previous) && !existsSync(folder)) {
      try { renameSync(previous, folder) } catch { /* keep the root cause */ }
    }
    throw cause
  }
}

/** Download, verify against the release's published digest, unpack under `home`; never leaves a bad download installed. */
export async function ensurePrebuiltAde({
  home, platform = process.platform, arch = process.arch,
  fetchRelease = () => defaultFetchRelease(), download = defaultDownload, installArchive = installAdeArchive, run = defaultRun, say = () => {},
}) {
  const hadPrebuilt = readPrebuiltAde(home) !== undefined
  let pendingPrevious
  try {
    const release = await fetchRelease()
    const selected = selectAdeAsset(release, { platform, arch })
    if (selected.error) return { ok: false, reason: selected.error }
    const cache = join(home, 'downloads', 'ade')
    mkdirSync(cache, { recursive: true })
    const archive = join(cache, selected.name)
    if (existsSync(archive) && fileSha256(archive) !== selected.digest) rmSync(archive, { force: true })
    if (!existsSync(archive)) {
      say(`downloading ACRYL ADE ${selected.version} (${selected.name}, about ${Math.round((selected.size ?? 0) / 1000000)} MB)`)
      await download(selected.url, archive)
    }
    const actual = existsSync(archive) ? fileSha256(archive) : ''
    if (actual !== selected.digest) {
      rmSync(archive, { force: true })
      return { ok: false, reason: `the downloaded ${selected.name} did not match the release sha256 (expected ${selected.digest}, got ${actual || '(no file)'}); the download was removed` }
    }
    say(`verified ${selected.name} against the release asset digest (sha256 ${selected.digest})`)
    const { root, gui, previous } = installArchive({ home, platform, archive, run })
    pendingPrevious = typeof previous === 'string' ? previous : undefined
    rmSync(archive, { force: true })
    const marker = { version: selected.version, asset: selected.name, digest: selected.digest, root, gui }
    const folder = join(home, MANAGED.ade.folder)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, MARKER), `${JSON.stringify(marker, null, 2)}\n`)
    if (pendingPrevious !== undefined) {
      rmSync(pendingPrevious, { recursive: true, force: true })
      pendingPrevious = undefined
    }
    return { ok: true, ...marker }
  } catch (cause) {
    const folder = join(home, MANAGED.ade.folder)
    if (pendingPrevious !== undefined && existsSync(pendingPrevious)) {
      rmSync(folder, { recursive: true, force: true })
      try { renameSync(pendingPrevious, folder) } catch { /* keep the root cause */ }
    } else if (!hadPrebuilt) rmSync(folder, { recursive: true, force: true })
    return { ok: false, reason: `ACRYL ADE could not be taken from its GitHub release: ${cause instanceof Error ? cause.message : String(cause)}` }
  }
}

export function readPrebuiltAde(home) {
  try {
    const marker = JSON.parse(readFileSync(join(home, MANAGED.ade.folder, MARKER), 'utf8'))
    if (typeof marker?.root === 'string' && typeof marker?.gui === 'string' && existsSync(marker.root) && existsSync(marker.gui)) return { ok: true, ...marker }
  } catch { /* no finished prebuilt install */ }
  return undefined
}

/** The start step of an installed prebuilt ADE: its packaged window, or the frame host of its unpacked app in Node. */
export function prebuiltAdeSteps(prebuilt, surface, { context }) {
  const label = `starting ${MANAGED.ade.title}`
  if (surface === 'gui') return [{ label, command: prebuilt.gui, args: [], cwd: prebuilt.root }]
  return [{ label, command: context.execPath, args: ['--import', './plugins/node-server/src/register.ts', 'scripts/ide-host.mjs'], cwd: prebuilt.root }]
}

function versionParts(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/u.exec(version ?? '')
  return match === null ? undefined : match.slice(1).map(Number)
}

/** Whether `candidate` is a newer x.y.z release than `installed`; unknown shapes are not treated as newer. */
export function isNewerVersion(candidate, installed) {
  const next = versionParts(candidate)
  const current = versionParts(installed)
  if (next === undefined || current === undefined) return false
  for (let i = 0; i < 3; i += 1) if (next[i] !== current[i]) return next[i] > current[i]
  return false
}

/** What `acryl ade` runs: the installed prebuilt app (checking for a newer release without blocking it), a download of it, or the source Blend when it is unavailable. */
export async function adePlan({
  home, surface, context, platform = process.platform, arch = process.arch,
  fetchRelease, download, installArchive, run, exists = existsSync, say = () => {}, update = false,
}) {
  const prebuilt = readPrebuiltAde(home)
  if (prebuilt !== undefined) {
    let message
    let chosen = prebuilt
    try {
      const release = await (fetchRelease ?? (() => defaultFetchRelease(2000)))()
      const latest = typeof release?.tag_name === 'string' ? release.tag_name : undefined
      if (latest !== undefined && isNewerVersion(latest, prebuilt.version)) {
        if (update) {
          const installed = await ensurePrebuiltAde({ home, platform, arch, fetchRelease: async () => release, download, installArchive, run, say })
          if (installed.ok) chosen = installed
          else message = `${installed.reason}; keeping the installed ACRYL ADE ${prebuilt.version}`
        } else {
          message = `ACRYL ADE ${latest} is available (installed ${prebuilt.version}); run acryl ade --update to update`
        }
      }
    } catch { /* GitHub unreachable: say nothing and start the installed app */ }
    return { steps: prebuiltAdeSteps(chosen, surface, { context }), prebuilt: chosen, ...(message === undefined ? {} : { message }) }
  }
  if (exists(join(home, MANAGED.ade.folder, 'blend.yaml'))) return { steps: managedSteps(MANAGED.ade, surface, { home, context }) }
  const installed = await ensurePrebuiltAde({ home, platform, arch, fetchRelease, download, installArchive, run, say })
  if (installed.ok) return { steps: prebuiltAdeSteps(installed, surface, { context }), prebuilt: installed }
  return { steps: managedSteps(MANAGED.ade, surface, { home, context }), message: `${installed.reason}; making ACRYL ADE from source instead` }
}
