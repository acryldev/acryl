/**
 * Electron's first desktop launch on this computer. An app on a shared Program unpacks Electron once, into the Program, so every app cloned or linked from it
 * gets the same dist (no per-app 200 MB, no per-app unpack); the launching app's own copy is then synced by clone/link. Only an app with no Program unpacks
 * into itself. `acryl new` never does any of this: a web-only app never pays it.
 *
 * The Program's state (`program.json`: file sizes, mtimes, lockfile hash and, when present, content hashes) is the launcher's format
 * (plugins/launcher/app-install.js); this writer keeps in step with it, and the next install's check must stay `used` (tested).
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync, closeSync, copyFileSync, cpSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { acrylRoot, personHome } from '@acryldev/instance/home'

/** The binary's place inside Electron's `dist`, which its own `index.js` reads from `path.txt` (its fallback is right only on Linux). */
const ELECTRON_BINARY: Partial<Record<NodeJS.Platform, string>> = { darwin: 'Electron.app/Contents/MacOS/Electron', win32: 'electron.exe' }
/** The launcher's Program state, beside its node_modules (`plugins/launcher/app-install.js` MANIFEST). */
const MANIFEST = 'program.json'
/** The manifest older launchers write; read once and migrated here too. */
const LEGACY_MANIFEST = 'sha256.json'
const LOCKFILE = '.package-lock.json'
const LOCK = '.desktop-prepare'
const LOCK_STALE_MS = 10 * 60_000
const LOCK_WAIT_MS = 180_000
const LOCK_POLL_MS = 100

export const PREPARING_DESKTOP = 'Preparing the desktop window (first time)...'

/** What a person sees when the first desktop launch cannot download Electron; the launch prints it instead of the require's stack. */
export const DESKTOP_DOWNLOAD_FAILED =
  "desktop: the first desktop launch needs to download Electron, and the download failed. Check this computer's internet connection, then run npm run desktop again."

/** Seams for the tests; the launch uses the defaults. */
export interface PrepareOptions {
  readonly env?: Record<string, string | undefined>
  readonly platform?: NodeJS.Platform
  /** The app-side unpack: require Electron from the app (the default) or a stand-in in a test. */
  readonly requireFrom?: (project: string) => unknown
  /** The Program-side unpack: run Electron in `staging` (the default) or write a stand-in dist in a test. */
  readonly unpack?: (staging: string) => void
  /** How long a waiting launch waits for the lock, and when a lock left by a dead one is stale. */
  readonly lockWaitMs?: number
  readonly lockStaleMs?: number
}

/** The Program this app's package.json names under the ACRYL root, or undefined when the app is not on one. */
export function programOfApp(
  projectRoot: string,
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
    }
    const version = /^[\^~]?(\d+\.\d+\.\d+(?:-[\w.]+)?)$/u.exec(
      String(pkg.dependencies?.['@acryldev/blends'] ?? ''),
    )?.[1]
    return version === undefined
      ? undefined
      : join(acrylRoot(platform, env, personHome(env, platform)), 'program', `blends-${version}`)
  } catch {
    return undefined
  }
}

/**
 * Unpack Electron for the app in `projectRoot` if this is its first desktop launch: once per Program when the app came from one, into the app itself when it
 * did not. The line before the unpack tells the person why the window takes longer.
 * @returns whether Electron is unpacked now (false when the download failed; the launch prints the clear message, not a stack).
 */
export function prepareDesktopWindow(projectRoot: string, options: PrepareOptions = {}): boolean {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const program = programOfApp(projectRoot, env, platform)
  const programElectron = program === undefined ? undefined : join(program, 'node_modules', 'electron')
  if (
    program !== undefined &&
    programElectron !== undefined &&
    existsSync(join(programElectron, 'package.json'))
  ) {
    return prepareFromProgram(program, programElectron, projectRoot, platform, options)
  }
  return prepareOwn(projectRoot, options)
}

const unpacked = (electron: string): boolean =>
  existsSync(join(electron, 'dist')) && existsSync(join(electron, 'path.txt'))

/** Unpack into `staging`'s copy, then rename the finished dist and the binary name in: a crash leaves a stale staging, never a half-dist in the Program. */
function prepareFromProgram(
  program: string,
  programElectron: string,
  projectRoot: string,
  platform: NodeJS.Platform,
  options: PrepareOptions,
): boolean {
  const appElectron = join(projectRoot, 'node_modules', 'electron')
  if (unpacked(programElectron)) {
    syncApp(programElectron, appElectron, platform)
    return false
  }
  console.log(PREPARING_DESKTOP)
  const release = acquireLock(program, options)
  if (release === undefined) {
    console.error('desktop: another window on this computer is still preparing Electron; try again in a moment.')
    return false
  }
  try {
    if (!unpacked(programElectron)) {
      // A staging left by an unpack that died is stale once we hold the lock; the finished pieces are renamed in, never left in place half-written.
      for (const name of readdirSync(program))
        if (name.startsWith('.preparing-') && name !== `.preparing-${process.pid}`)
          rmSync(join(program, name), { recursive: true, force: true })
      const staging = join(program, `.preparing-${process.pid}`)
      rmSync(staging, { recursive: true, force: true })
      mkdirSync(join(staging, 'node_modules'), { recursive: true })
      cpSync(programElectron, join(staging, 'node_modules', 'electron'), { recursive: true })
      const stagedElectron = join(staging, 'node_modules', 'electron')
      try {
        if (options.unpack !== undefined) options.unpack(staging)
        else execFileSync(process.execPath, ['-e', "require('electron')"], { cwd: staging, stdio: 'inherit' })
      } catch {
        // The launch's own require reports the failure with the clear message below; nothing half-written is renamed in.
      }
      if (existsSync(join(stagedElectron, 'dist'))) {
        rmSync(join(programElectron, 'dist'), { recursive: true, force: true })
        renameSync(join(stagedElectron, 'dist'), join(programElectron, 'dist'))
        const pathTxt = join(stagedElectron, 'path.txt')
        if (existsSync(pathTxt)) renameSync(pathTxt, join(programElectron, 'path.txt'))
        else writeFileSync(join(programElectron, 'path.txt'), ELECTRON_BINARY[platform] ?? 'electron')
        sealNew(programElectron, platform)
        updateProgramState(program)
      }
      rmSync(staging, { recursive: true, force: true })
    }
    if (!unpacked(programElectron)) return false
    syncApp(programElectron, appElectron, platform)
    return true
  } finally {
    release()
  }
}

/** An app with no Program unpacks its own electron (the fallback; also a packed app with no electron package: nothing). */
function prepareOwn(projectRoot: string, options: PrepareOptions): boolean {
  const folder = join(projectRoot, 'node_modules', 'electron')
  if (!existsSync(join(folder, 'package.json'))) return false
  if (unpacked(folder)) return false
  console.log(PREPARING_DESKTOP)
  try {
    if (options.requireFrom !== undefined) options.requireFrom(projectRoot)
    else createRequire(join(projectRoot, 'package.json'))('electron')
  } catch {
    // The launch's own require reports the failure with the clear message.
  }
  if (!existsSync(join(folder, 'dist'))) return false
  if (!existsSync(join(folder, 'path.txt')))
    writeFileSync(join(folder, 'path.txt'), ELECTRON_BINARY[process.platform] ?? 'electron')
  return true
}

/** Give the launching app the Program's prepared electron by clone (macOS, no disk) or hard link (elsewhere, one file), never an unpack of its own. */
function syncApp(programElectron: string, appElectron: string, platform: NodeJS.Platform): void {
  if (!existsSync(join(appElectron, 'package.json'))) return
  if (unpacked(appElectron)) return
  for (const name of readdirSync(appElectron))
    if (name.startsWith('.dist-preparing-')) rmSync(join(appElectron, name), { recursive: true, force: true })
  const temp = join(appElectron, `.dist-preparing-${process.pid}`)
  cloneTree(join(programElectron, 'dist'), temp, platform)
  rmSync(join(appElectron, 'dist'), { recursive: true, force: true })
  renameSync(temp, join(appElectron, 'dist'))
  const appPath = join(appElectron, 'path.txt')
  rmSync(appPath, { force: true })
  if (platform === 'darwin') copyFileSync(join(programElectron, 'path.txt'), appPath)
  else linkSync(join(programElectron, 'path.txt'), appPath)
}

function cloneTree(from: string, to: string, platform: NodeJS.Platform): void {
  if (platform === 'darwin') {
    execFileSync('cp', ['-cRp', from, to], { stdio: 'ignore' })
    return
  }
  linkTree(from, to)
}

/** Link every file under `from` into `to` (falling back to a copy), as the launcher's programs do elsewhere. */
function linkTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (entry.isDirectory()) linkTree(source, target)
    else if (entry.isFile()) {
      try {
        linkSync(source, target)
      } catch {
        copyFileSync(source, target)
      }
    }
  }
}

/** The Program is read-only where it is shared: the new dist and binary name become read-only too (macOS programs are not sealed). */
function sealNew(electron: string, platform: NodeJS.Platform): void {
  if (platform === 'darwin') return
  const seal = (path: string): void => {
    const mode = statSync(path).mode & 0o7777
    if ((mode & 0o222) !== 0) chmodSync(path, mode & ~0o222)
  }
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) seal(path)
    }
  }
  if (existsSync(join(electron, 'dist'))) walk(join(electron, 'dist'))
  const pathTxt = join(electron, 'path.txt')
  if (existsSync(pathTxt)) seal(pathTxt)
}

/** Update program.json to what the tree is now, so the next install's stat check is a match (`used`), keeping a content baseline when one exists. */
function updateProgramState(program: string): void {
  const nodeModules = join(program, 'node_modules')
  const files = statsOf(nodeModules)
  const lockfile = hashFile(join(nodeModules, LOCKFILE))
  let previous: { version?: number; sha256?: Record<string, string> } | undefined
  try {
    const current = JSON.parse(readFileSync(join(program, MANIFEST), 'utf8')) as {
      version?: number
      sha256?: Record<string, string>
    }
    previous = current?.version === 2 ? current : undefined
  } catch {
    previous = undefined
  }
  let sha256 = previous?.sha256
  if (sha256 === undefined) {
    try {
      sha256 = JSON.parse(readFileSync(join(program, LEGACY_MANIFEST), 'utf8')) as Record<string, string>
    } catch {
      sha256 = undefined
    }
  }
  if (sha256 !== undefined) {
    const next = { ...sha256 }
    for (const path of Object.keys(files))
      if (next[path] === undefined) next[path] = hashFile(join(nodeModules, path))
    sha256 = next
  }
  writeFileSync(
    join(program, MANIFEST),
    JSON.stringify({ version: 2, lockfile, files, ...(sha256 === undefined ? {} : { sha256 }) }),
  )
}

/** The launcher's stats: every file under node_modules by size and mtime, the hidden lockfile excepted (its content hash covers it). */
function statsOf(nodeModules: string, base = '', into: Record<string, [number, number]> = {}): Record<string, [number, number]> {
  for (const entry of readdirSync(join(nodeModules, base), { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    if (entry.isDirectory()) statsOf(nodeModules, path, into)
    else if (entry.isFile()) {
      if (path === LOCKFILE) continue
      const stat = statSync(join(nodeModules, path))
      into[path] = [stat.size, stat.mtimeMs]
    }
  }
  return into
}

function hashFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

/** The lock's owner removes it; a lock left by a dead launch is stale after LOCK_STALE_MS; a waiting launch waits up to LOCK_WAIT_MS. */
function acquireLock(program: string, options: PrepareOptions): (() => void) | undefined {
  const lock = join(program, LOCK)
  const stale = options.lockStaleMs ?? LOCK_STALE_MS
  const wait = options.lockWaitMs ?? LOCK_WAIT_MS
  const start = Date.now()
  for (;;) {
    try {
      const fd = openSync(lock, 'wx')
      writeFileSync(fd, String(process.pid))
      closeSync(fd)
      return () => rmSync(lock, { force: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    let age = 0
    try {
      age = Date.now() - statSync(lock).mtimeMs
    } catch {
      continue
    }
    if (age > stale) {
      rmSync(lock, { force: true })
      continue
    }
    if (Date.now() - start > wait) return undefined
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, LOCK_POLL_MS)
  }
}
