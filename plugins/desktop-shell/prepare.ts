/**
 * Electron's first desktop launch on this computer. An app on a shared Program unpacks Electron once, into the Program, so every app cloned or linked from it
 * gets the same dist (no per-app 200 MB, no per-app unpack); the launching app's own copy is then synced by clone/link. When the app has no usable Program
 * (none at all, or the Program changed), it unpacks its own electron package or installs one into the app when it names a version. `acryl new` never does any
 * of this: a web-only app never pays it.
 *
 * The Program's state (`program.json`: file sizes, mtimes, lockfile hash and, when present, content hashes) is the launcher's format
 * (plugins/launcher/app-install.js); this writer keeps in step with it, and the next install's check must stay `used` (tested). A Program from an older
 * launcher with only the `sha256.json` content baseline is verified against it once and migrated to the current state.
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
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { acrylRoot, personHome } from '@acryldev/instance/home'
import {
  changedContent,
  hashFile,
  hashTree,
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

/** What a person sees when the app names no Electron version to install. */
export const DESKTOP_NO_VERSION =
  'desktop: this app does not name the Electron it needs, so the desktop window cannot be prepared.'

/** What a person sees when another launch on this computer holds the prepare lock. */
export const DESKTOP_BUSY =
  'desktop: another window on this computer is still preparing Electron; try again in a moment.'

/** Why a desktop launch could or could not become ready; only a failed install or unpack is a download failure. */
export type PrepareResult = 'ready' | 'download_failed' | 'no_version' | 'busy'

/** Seams for the tests; the launch uses the defaults. */
export interface PrepareOptions {
  readonly env?: Record<string, string | undefined>
  readonly platform?: NodeJS.Platform
  /** The app-side unpack: require Electron from the app (the default) or a stand-in in a test. */
  readonly requireFrom?: (project: string) => unknown
  /** The Program-side unpack: run Electron in `staging` (the default) or write a stand-in dist in a test. */
  readonly unpack?: (staging: string) => void
  /** The on-demand Electron install into `staging` (the default runs npm there); a stand-in in a test. */
  readonly installElectron?: (staging: string, version: string) => void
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
 * Unpack or install Electron for the app in `projectRoot` if this is its first desktop launch: once per Program when the app came from one, into the app itself
 * when it did not (or when the Program changed). The line before the unpack tells the person why the window takes longer.
 * @returns `ready` when Electron can start; otherwise why not, so the launch prints the true message for that case.
 */
export function prepareDesktopWindow(
  projectRoot: string,
  options: PrepareOptions = {},
): PrepareResult {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const program = programOfApp(projectRoot, env, platform)
  const programElectron =
    program === undefined ? undefined : join(program, 'node_modules', 'electron')
  if (program !== undefined && programElectron !== undefined && existsSync(program)) {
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
): PrepareResult {
  const appElectron = join(projectRoot, 'node_modules', 'electron')
  // Verify the Program against its stored state before it is touched: anything changed since the install (the case the launcher's check exists for) must not
  // be blessed by this launch; the app falls back to its own electron, and the next install rebuilds or retires the Program.
  const stored = readProgramState(program)
  const now = snapshotProgram(join(program, 'node_modules'))
  let state: ProgramState | undefined
  if (
    stored?.version === 2 &&
    stored.lockfile === now.lockfile &&
    sameStats(stored.files, now.files)
  ) {
    state = stored
  } else if (stored?.version === 1) {
    // A Program from an older launcher carries only a content baseline (`sha256.json`), no file stats: verify it once, as the launcher's migration does, and
    // write the verified version 2 state so an ordinary launch is not mistaken for a changed Program.
    if (changedContent(stored.sha256, hashTree(join(program, 'node_modules'))).length === 0) {
      state = { version: 2, ...now, sha256: stored.sha256 }
      writeProgramState(program, state)
    }
  }
  if (state === undefined) {
    console.error(
      "desktop: the shared copy this app came from changed on this computer, so this window uses the app's own copy; the next install rebuilds the shared one.",
    )
    return prepareOwn(projectRoot, options)
  }
  if (unpacked(programElectron)) {
    syncApp(programElectron, appElectron, platform)
    syncMissingPackages(program, projectRoot, platform)
    return 'ready'
  }
  console.log(PREPARING_DESKTOP)
  const release = acquireLock(program, options)
  if (release === undefined) return 'busy'
  const version = electronVersion(projectRoot)
  try {
    const hasElectron = existsSync(join(programElectron, 'package.json'))
    if (!hasElectron && version === undefined) return 'no_version'
    // A staging left by an install that died is stale once we hold the lock; the finished pieces are renamed in, never left in place half-written.
    for (const name of readdirSync(program))
      if (name.startsWith('.preparing-') && name !== `.preparing-${process.pid}`)
        rmSync(join(program, name), { recursive: true, force: true })
    const staging = join(program, `.preparing-${process.pid}`)
    rmSync(staging, { recursive: true, force: true })
    mkdirSync(join(staging, 'node_modules'), { recursive: true })
    let moved: string[] = []
    if (hasElectron) {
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
      }
    } else {
      // The web-only install never brought Electron (it is an optional peer): install it into the Program now, under the lock, into the staging, and merge
      // the finished package and its dependencies in only once the whole tree, dist included, is there.
      try {
        if (options.installElectron !== undefined)
          options.installElectron(staging, version as string)
        else installElectron(staging, version as string)
      } catch {
        rmSync(staging, { recursive: true, force: true })
        return 'download_failed'
      }
      if (!existsSync(join(staging, 'node_modules', 'electron', 'dist'))) {
        rmSync(staging, { recursive: true, force: true })
        return 'download_failed'
      }
      moved = mergeStaged(staging, program)
    }
    rmSync(staging, { recursive: true, force: true })
    if (!unpacked(programElectron)) return 'download_failed'
    sealNew(
      programElectron,
      platform,
      moved
        .filter((rel) => rel !== '.package-lock.json')
        .map((rel) => join(program, 'node_modules', rel)),
    )
    updateProgramState(program, state)
    syncApp(programElectron, appElectron, platform)
    syncMissingPackages(program, projectRoot, platform)
    return 'ready'
  } finally {
    release()
  }
}

/** The Electron version the app declares: the launcher makes an old app's dev dependency an optional peer; the desktop-shell plugin names the tooling version. */
function electronVersion(projectRoot: string): string | undefined {
  const exact = (value: unknown): string | undefined =>
    typeof value === 'string' && /^\d/u.test(value) ? value : undefined
  try {
    const pkg = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
      peerDependencies?: Record<string, string>
    }
    const version =
      exact(pkg.peerDependencies?.electron) ??
      exact(pkg.devDependencies?.electron) ??
      exact(pkg.dependencies?.electron)
    if (version !== undefined) return version
  } catch {
    // An app without a readable package.json: the plugin's own declaration below.
  }
  try {
    const plugin = JSON.parse(
      readFileSync(join(projectRoot, 'plugins', 'desktop-shell', 'plugin.json'), 'utf8'),
    ) as {
      devDependencies?: Record<string, string>
      optionalPeerDependencies?: Record<string, string>
    }
    return (
      exact(plugin.optionalPeerDependencies?.electron) ?? exact(plugin.devDependencies?.electron)
    )
  } catch {
    return undefined
  }
}

/** Install Electron into a staging folder: the npm install fetches the package and its dependencies, the require unpacks the binary and names it. */
function installElectron(staging: string, version: string): void {
  writeFileSync(
    join(staging, 'package.json'),
    JSON.stringify({
      name: 'acryl-desktop-runtime',
      private: true,
      dependencies: { electron: version },
    }),
  )
  execFileSync(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['install', '--no-audit', '--no-fund'],
    {
      cwd: staging,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    },
  )
  execFileSync(process.execPath, ['-e', "require('electron')"], { cwd: staging, stdio: 'inherit' })
}

/** Move the staged packages the Program does not have yet into it, and add their entries to the Program's hidden lockfile; returns what moved. */
function mergeStaged(staging: string, program: string): string[] {
  const from = join(staging, 'node_modules')
  const to = join(program, 'node_modules')
  const moved: string[] = []
  const place = (rel: string): void => {
    if (existsSync(join(to, rel))) return
    mkdirSync(dirname(join(to, rel)), { recursive: true })
    renameSync(join(from, rel), join(to, rel))
    moved.push(rel)
  }
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.package-lock.json' || !entry.isDirectory()) continue
    if (entry.name.startsWith('@')) {
      for (const child of readdirSync(join(from, entry.name), { withFileTypes: true }))
        place(`${entry.name}/${child.name}`)
    } else place(entry.name)
  }
  const stagedLock = join(from, '.package-lock.json')
  const programLock = join(to, '.package-lock.json')
  if (existsSync(stagedLock) && existsSync(programLock)) {
    try {
      const target = JSON.parse(readFileSync(programLock, 'utf8')) as {
        packages?: Record<string, unknown>
      }
      const staged = JSON.parse(readFileSync(stagedLock, 'utf8')) as {
        packages?: Record<string, unknown>
      }
      target.packages ??= {}
      for (const [key, value] of Object.entries(staged.packages ?? {}))
        if (key !== '' && target.packages[key] === undefined) target.packages[key] = value
      chmodSync(programLock, 0o644)
      writeFileSync(programLock, JSON.stringify(target))
      moved.push('.package-lock.json')
    } catch {
      // The packages work without the hidden lockfile entry; the state update below still records the files.
    }
  }
  return moved
}

/**
 * Give the launching app every Program package it lacks (the on-demand Electron and its dependencies after a later install pruned them) by clone/link, no
 * unpack, and its own stamped copy of the Program's hidden lockfile. Idempotent: a prepared app has them and only the lockfile is refreshed.
 */
function syncMissingPackages(
  program: string,
  projectRoot: string,
  platform: NodeJS.Platform,
): void {
  const from = join(program, 'node_modules')
  const to = join(projectRoot, 'node_modules')
  const place = (rel: string): void => {
    const target = join(to, rel)
    if (existsSync(target)) return
    const temp = `${target}.preparing-${process.pid}`
    rmSync(temp, { recursive: true, force: true })
    mkdirSync(dirname(temp), { recursive: true })
    cloneTree(join(from, rel), temp, platform)
    renameSync(temp, target)
  }
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name === '.package-lock.json' || !entry.isDirectory()) continue
    if (entry.name.startsWith('@')) {
      for (const child of readdirSync(join(from, entry.name), { withFileTypes: true }))
        if (child.isDirectory()) place(`${entry.name}/${child.name}`)
    } else place(entry.name)
  }
  const programLock = join(from, '.package-lock.json')
  if (existsSync(programLock)) {
    const appLock = join(to, '.package-lock.json')
    rmSync(appLock, { force: true })
    copyFileSync(programLock, appLock)
    chmodSync(appLock, 0o644)
    const now = new Date()
    utimesSync(appLock, now, now)
  }
}

/**
 * An app with no usable Program: unpack its own electron when it has the package, or install Electron into the app itself when it does not (an app from a
 * Program has no Electron of its own; Electron is an on-demand optional peer). A named version is installed under the app's lock into staging, and its
 * finished packages are moved into the app only after the whole tree is unpacked, so a failure never leaves a half-dist.
 */
function prepareOwn(projectRoot: string, options: PrepareOptions): PrepareResult {
  const folder = join(projectRoot, 'node_modules', 'electron')
  if (!existsSync(join(folder, 'package.json'))) {
    const version = electronVersion(projectRoot)
    if (version === undefined) return 'no_version'
    return installOwnElectron(projectRoot, folder, version, options)
  }
  if (unpacked(folder)) return 'ready'
  console.log(PREPARING_DESKTOP)
  try {
    if (options.requireFrom !== undefined) options.requireFrom(projectRoot)
    else createRequire(join(projectRoot, 'package.json'))('electron')
  } catch {
    // The launch's own require reports the failure with the clear message; a failed unpack is a download failure below.
  }
  if (!existsSync(join(folder, 'dist'))) return 'download_failed'
  if (!existsSync(join(folder, 'path.txt')))
    writeFileSync(join(folder, 'path.txt'), ELECTRON_BINARY[process.platform] ?? 'electron')
  return 'ready'
}

/** Install Electron into an app that has none of its own, under the app lock, staging beside the app and moving the finished packages in. */
function installOwnElectron(
  projectRoot: string,
  folder: string,
  version: string,
  options: PrepareOptions,
): PrepareResult {
  console.log(PREPARING_DESKTOP)
  const release = acquireLock(projectRoot, options)
  if (release === undefined) return 'busy'
  try {
    for (const name of readdirSync(projectRoot))
      if (name.startsWith('.desktop-preparing-'))
        rmSync(join(projectRoot, name), { recursive: true, force: true })
    const staging = join(projectRoot, `.desktop-preparing-${process.pid}`)
    mkdirSync(join(staging, 'node_modules'), { recursive: true })
    try {
      if (options.installElectron !== undefined) options.installElectron(staging, version)
      else installElectron(staging, version)
      if (!unpacked(join(staging, 'node_modules', 'electron'))) {
        rmSync(staging, { recursive: true, force: true })
        return 'download_failed'
      }
      mergeStaged(staging, projectRoot)
    } catch {
      rmSync(staging, { recursive: true, force: true })
      return 'download_failed'
    }
    rmSync(staging, { recursive: true, force: true })
    return unpacked(folder) ? 'ready' : 'download_failed'
  } finally {
    release()
  }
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
function sealNew(electron: string, platform: NodeJS.Platform, extra: readonly string[] = []): void {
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
  for (const path of extra) if (existsSync(path)) walk(path)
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
    if (after.lockfile !== null) next['.package-lock.json'] = after.lockfile
    sha256 = next
  }
  writeProgramState(program, {
    version: 2,
    lockfile: after.lockfile,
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
