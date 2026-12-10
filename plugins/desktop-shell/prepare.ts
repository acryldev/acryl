/**
 * Electron's first desktop launch on this computer. An app on a shared Program unpacks Electron once, into the Program, so every app cloned or linked from it
 * gets the same dist (no per-app 200 MB, no per-app unpack); the launching app's own copy is then synced by clone/link. Only an app with no Program unpacks
 * into itself. `acryl new` never does any of this: a web-only app never pays it.
 *
 * The Program's state (`program.json`: file sizes, mtimes, lockfile hash and, when present, content hashes) is the launcher's format
 * (plugins/launcher/app-install.js); this writer keeps in step with it, and the next install's check must stay `used` (tested).
 */
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { acrylRoot, personHome } from '@acryldev/instance/home'
import {
  hashFile,
  type ProgramState,
  programOf,
  programPath,
  readProgramState,
  sameStats,
  snapshotProgram,
  writeProgramState,
} from '@acryldev/instance/program-state'

/** The binary's place inside Electron's `dist`, which its own `index.js` reads from `path.txt` (its fallback is right only on Linux). */
const ELECTRON_BINARY: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'Electron.app/Contents/MacOS/Electron',
  win32: 'electron.exe',
}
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
  const key = programOf(projectRoot)
  return key === undefined
    ? undefined
    : programPath(acrylRoot(platform, env, personHome(env, platform)), key)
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
  const programElectron =
    program === undefined ? undefined : join(program, 'node_modules', 'electron')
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
  // Verify the Program against its stored state before it is touched: anything changed since the install (the case the launcher's check exists for) must not
  // be blessed by this launch; the app falls back to its own electron, and the next install rebuilds or retires the Program.
  const stored = readProgramState(program)
  const now = snapshotProgram(join(program, 'node_modules'))
  if (
    stored?.version !== 2 ||
    stored.lockfile !== now.lockfile ||
    !sameStats(stored.files, now.files)
  ) {
    console.error(
      "desktop: the shared copy this app came from changed on this computer, so this window uses the app's own copy; the next install rebuilds the shared one.",
    )
    return prepareOwn(projectRoot, options)
  }
  if (unpacked(programElectron)) {
    syncApp(programElectron, appElectron, platform)
    return false
  }
  console.log(PREPARING_DESKTOP)
  const release = acquireLock(program, options)
  if (release === undefined) {
    console.error(
      'desktop: another window on this computer is still preparing Electron; try again in a moment.',
    )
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
        else
          execFileSync(process.execPath, ['-e', "require('electron')"], {
            cwd: staging,
            stdio: 'inherit',
          })
      } catch {
        // The launch's own require reports the failure with the clear message below; nothing half-written is renamed in.
      }
      if (existsSync(join(stagedElectron, 'dist'))) {
        rmSync(join(programElectron, 'dist'), { recursive: true, force: true })
        renameSync(join(stagedElectron, 'dist'), join(programElectron, 'dist'))
        const pathTxt = join(stagedElectron, 'path.txt')
        if (existsSync(pathTxt)) renameSync(pathTxt, join(programElectron, 'path.txt'))
        else
          writeFileSync(join(programElectron, 'path.txt'), ELECTRON_BINARY[platform] ?? 'electron')
        sealNew(programElectron, platform)
        updateProgramState(program, stored)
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
    if (name.startsWith('.dist-preparing-'))
      rmSync(join(appElectron, name), { recursive: true, force: true })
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

/** Add only the new Electron files to the verified stored state; the rest of the Program was checked against it before the unpack. */
function updateProgramState(program: string, stored: ProgramState): void {
  const nodeModules = join(program, 'node_modules')
  const after = snapshotProgram(nodeModules)
  const files = { ...stored.files }
  for (const [path, stat] of Object.entries(after.files))
    if (files[path] === undefined) files[path] = stat
  let sha256 = stored.sha256
  if (sha256 !== undefined) {
    const next = { ...sha256 }
    for (const path of Object.keys(files))
      if (next[path] === undefined) next[path] = hashFile(join(nodeModules, path))
    sha256 = next
  }
  writeProgramState(program, {
    version: 2,
    lockfile: stored.lockfile ?? after.lockfile,
    files,
    ...(sha256 === undefined ? {} : { sha256 }),
  })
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
