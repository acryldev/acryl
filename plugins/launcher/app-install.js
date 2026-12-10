// Installing an app on this computer (spec 052 Step 1): every place that installs an app (`acryl --gui` and `acryl ade`, Control Center's new app and
// Start) runs this, never `npm install` itself. An app made on a Blends version this computer already has starts from that version's shared Program
// (spec 049: one framework install, read-only), so it adds only its own packages: measured 7-12 MB per extra app instead of 701-754 MB
// (specs/052-acryl-app-os/baseline.md). Everything this module knows is in that file's findings: npm rewrites its hidden lockfile in place, so each app
// gets its own copy; npm trusts that lockfile only when it is newer than every package folder, so the copy is stamped now; Electron unpacks its
// binary on first use and writes `path.txt` only when it downloads, so the Program is unpacked once and `path.txt` written when missing.
// Home is a parameter: where ACRYL's home is stays the caller's one decision (the AppInstance rule of this repo).
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, symlinkSync, utimesSync,
  writeFileSync,
} from 'node:fs'
import { basename, join, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'
import { timed } from './timing.mjs'

/**
 * The command form of installApp, for a caller that runs commands (Control Center's runner). Beside this file: in the package, and beside
 * acryl's bundled launcher.js, where distribution/acryl-npm-launcher/tui/bundle.mjs copies it.
 */
export const INSTALL_CLI = fileURLToPath(new URL('./app-install-cli.mjs', import.meta.url))

/** Where the Programs are kept in ACRYL's home: `<home>/program/blends-<version>/node_modules`, beside its `program.json`. */
export const PROGRAM_DIR = 'program'
/** The Program's state: the lockfile hash and every file's size and mtime; content hashes only when a legacy Program or an explicit verify supplied them. */
const MANIFEST = 'program.json'
/** The manifest older launchers write (path -> sha256): read once and migrated, and kept for launchers that only know it. */
const LEGACY_MANIFEST = 'sha256.json'
/** Written beside the manifest once a Program's files are read-only (spec 052 D18 step 1), so an older Program is sealed once, on its next use. */
const SEALED = 'read-only'
const LOCKFILE = '.package-lock.json'
const NPM_INSTALL = Object.freeze(['install', '--no-audit', '--no-fund'])

/** The binary's place inside Electron's `dist`, which Electron's own `index.js` reads from `path.txt` (its fallback is right on Linux only). */
const ELECTRON_BINARY = Object.freeze({ darwin: 'Electron.app/Contents/MacOS/Electron', win32: 'electron.exe' })

/** A copy is the app's own file: writable even when its source is a read-only Program file (copyFileSync keeps the mode). */
const writable = (path) => { chmodSync(path, statSync(path).mode | 0o200) }

/**
 * Link `from` into `to`, folder by folder; `skip` gets each file's path under `from`, `/`-separated. Falls back to a copy where a link cannot be made.
 * (Also used by framework/scripts/lib/blend-app.mjs for an OS app's engine folder.)
 */
export function linkTree(from, to, skip = () => false, base = '') {
  mkdirSync(to, { recursive: true })
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    const source = join(from, entry.name)
    const target = join(to, entry.name)
    if (skip(path)) continue
    if (entry.isDirectory()) linkTree(source, target, skip, path)
    else if (entry.isSymbolicLink()) symlinkSync(readlinkSync(source), target)
    else {
      try {
        linkSync(source, target)
      } catch {
        copyFileSync(source, target)
        writable(target)
      }
    }
  }
}

/**
 * Make a Program's files read-only (spec 052 D18 step 1, T066), folders left writable. On Linux and Windows an app's `node_modules` holds hard links
 * to these files, one file for every app on the Program, so an edit in place would change every app: it now fails at once, and an app that wants to
 * change a core part owns that plugin instead. npm still replaces a package in an app (it removes the link from the app's own folder and writes a new
 * file), and `acryl clean` still removes the Program. macOS is left as it was: its apps hold copy-on-write clones, where an edit stays in its app, and
 * a read-only Program would make every clone read-only too.
 * @returns how many files it changed.
 */
export function sealProgram(program, platform = process.platform) {
  if (platform === 'darwin' || existsSync(join(program, SEALED))) return 0
  let changed = 0
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile()) {
        const mode = lstatSync(path).mode & 0o7777
        if ((mode & 0o222) !== 0) {
          chmodSync(path, mode & ~0o222)
          changed += 1
        }
      }
    }
  }
  walk(join(program, 'node_modules'))
  writeFileSync(join(program, SEALED), 'The files under node_modules are read-only: an app that changes a core part owns that plugin (spec 052 D18).\n')
  return changed
}

/**
 * shortcut: the same rule as distribution/acryl-npm-launcher/forward.js npmCommand, kept twice because `acryl` ships without dependencies; one
 * definition once acryl's own files import from here (it already copies this file beside itself, tui/bundle.mjs).
 * npm with these arguments, without a shell wherever that is possible: the npm that started this process (npx sets npm_execpath), else on Windows the
 * npm CLI file that installs next to node.exe, run by node itself; only when neither exists `npm`, and `npm.cmd` through a shell on Windows.
 */
export function npmCommand({ env, platform, execPath, exists = existsSync }, args) {
  const cli = env.npm_execpath
  if (cli && /npm-cli\.c?js$/u.test(basename(cli))) return { command: execPath, args: [cli, ...args] }
  if (platform === 'win32') {
    const beside = win32.join(win32.dirname(execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
    if (exists(beside)) return { command: execPath, args: [beside, ...args] }
    return { command: 'npm.cmd', args, shell: true }
  }
  return { command: 'npm', args }
}

/** npm run in `cwd` with this process's output (the person sees npm's own lines); resolves to its exit code. */
export function runNpm(args, cwd) {
  return new Promise(done => {
    const command = npmCommand({ env: process.env, platform: process.platform, execPath: process.execPath }, args)
    const child = spawn(command.command, command.args, { cwd, stdio: 'inherit', shell: command.shell === true })
    child.once('error', cause => { console.error(`acryl: ${cause.message}`); done(1) })
    child.once('exit', code => done(code ?? 1))
  })
}

/** The Program an app's `package.json` asks for: `blends-<version>` from its `@acryldev/blends` range (`^1.7.33`, `~1.7.33`, `1.7.33`), else none. */
export function programOf(folder) {
  try {
    const range = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).dependencies?.['@acryldev/blends']
    const version = /^[\^~]?(\d+\.\d+\.\d+(?:-[\w.]+)?)$/u.exec(String(range ?? ''))?.[1]
    return version === undefined ? undefined : `blends-${version}`
  } catch { return undefined }
}

/** Every file under `root` by content, `/`-separated paths from `root`. */
function hashes(root, base = '', into = {}) {
  for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    if (entry.isDirectory()) hashes(root, path, into)
    else if (entry.isFile()) into[path] = createHash('sha256').update(readFileSync(join(root, path))).digest('hex')
  }
  return into
}

/** Every file under `root` by size and mtime (ms); symlinks and folders are not files, as in `hashes()`. */
function stats(root, base = '', into = {}) {
  for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
    const path = base === '' ? entry.name : `${base}/${entry.name}`
    if (entry.isDirectory()) stats(root, path, into)
    else if (entry.isFile()) {
      // The hidden lockfile is checked by its content hash: npm and the stamp move its mtime legitimately.
      if (path === LOCKFILE) continue
      const stat = statSync(join(root, path))
      into[path] = [stat.size, stat.mtimeMs]
    }
  }
  return into
}

/** The hidden lockfile's hash, or null when the tree has none: npm rewrites it in place, so it is part of a Program's state. */
function lockfileHash(nodeModules) {
  try { return createHash('sha256').update(readFileSync(join(nodeModules, LOCKFILE))).digest('hex') } catch { return null }
}

/** The Program's cheap state: file sizes and mtimes plus the lockfile hash. */
function snapshot(nodeModules) {
  return { lockfile: lockfileHash(nodeModules), files: stats(nodeModules) }
}

/** The stored Program state, or undefined; a `sha256.json` is a version 1 manifest (path -> content hash). */
function readManifest(program) {
  const current = join(program, MANIFEST)
  if (existsSync(current)) {
    try {
      const parsed = JSON.parse(readFileSync(current, 'utf8'))
      if (parsed?.version === 2) return { version: 2, lockfile: parsed.lockfile ?? null, files: parsed.files ?? {}, sha256: parsed.sha256 }
    } catch {}
  }
  const legacy = join(program, LEGACY_MANIFEST)
  if (existsSync(legacy)) {
    try { return { version: 1, sha256: JSON.parse(readFileSync(legacy, 'utf8')) } } catch {}
  }
  return undefined
}

/** Write the version 2 state; the manifest sits beside node_modules, so the seal leaves it writable. */
function writeManifest(program, { lockfile, files, sha256 }) {
  writeFileSync(join(program, MANIFEST), JSON.stringify({ version: 2, lockfile, files, ...(sha256 === undefined ? {} : { sha256 }) }))
}

const sameStats = (before, now) =>
  Object.keys(before).length === Object.keys(now).length &&
  Object.entries(before).every(([path, stat]) => now[path] !== undefined && now[path][0] === stat[0] && now[path][1] === stat[1])

/** Paths whose file was added, removed or changed by stat or content; what the retire line names. */
function changed(before, now) {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(path => before[path] === undefined || now[path] === undefined || before[path][0] !== now[path][0] || before[path][1] !== now[path][1])
}

function changedContent(before, now) {
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter(path => before[path] !== now[path])
}

/**
 * Put `from`'s node_modules into `to` as one shared tree: an APFS clone on macOS (a write stays in the copy that made it), hard links elsewhere (one
 * file for all). The hidden lockfile is always the app's own copy, stamped now (findings 1 and 2).
 */
function place(from, to, platform) {
  if (platform === 'darwin') execFileSync('cp', ['-cRp', from, to])
  else {
    linkTree(from, to, path => path === LOCKFILE)
    if (existsSync(join(from, LOCKFILE))) {
      copyFileSync(join(from, LOCKFILE), join(to, LOCKFILE))
      writable(join(to, LOCKFILE))
    }
  }
  const now = new Date()
  if (existsSync(join(to, LOCKFILE))) utimesSync(join(to, LOCKFILE), now, now)
}

/** Electron's binary unpacked (its first use does it) and `path.txt` naming it; nothing when the app has no Electron or the unpack fails (offline). */
function prepareElectron(folder, node, platform) {
  const electron = join(folder, 'node_modules', 'electron')
  if (!existsSync(join(electron, 'package.json'))) return
  if (!existsSync(join(electron, 'dist'))) {
    try { execFileSync(node, ['-e', "require('electron')"], { cwd: folder, stdio: 'ignore' }) } catch {}
  }
  if (existsSync(join(electron, 'dist')) && !existsSync(join(electron, 'path.txt'))) writeFileSync(join(electron, 'path.txt'), ELECTRON_BINARY[platform] ?? 'electron')
}

/**
 * Install the app in `folder`. `npm(args, cwd)` runs npm and resolves to its exit code (the caller's process, so its output reaches the person as
 * today). Returns npm's code and what happened to the Program: `used` (the app started from it), `made` (this install became it), `retired` (the
 * install changed a Program file, so it is no longer shared) or `none` (installed as today: an app that has its packages already, one that is not on
 * a Blends version, one on another disk than the home). The Program is checked by file size and mtime plus its lockfile hash; `verify` (the CLI sets it
 * from ACRYL_VERIFY_PROGRAM=1) hashes the whole tree, as an older launcher's `sha256.json` is hashed once to migrate it.
 */
export async function installApp({
  folder, home, npm, npmArgs = NPM_INSTALL, say = () => {}, platform = process.platform, node = process.execPath, device = path => statSync(path).dev,
  verify = false,
}) {
  const key = existsSync(join(folder, 'node_modules')) ? undefined : programOf(folder)
  const program = key === undefined ? undefined : join(home, PROGRAM_DIR, key)
  let shared = program !== undefined
  if (shared) {
    mkdirSync(join(home, PROGRAM_DIR), { recursive: true })
    if (device(folder) !== device(join(home, PROGRAM_DIR))) {
      say(`This app's folder is on another disk than ${home}, so it gets its own copy of the framework (about 700 MB) instead of sharing one.`)
      shared = false
    }
  }
  const existing = shared && (existsSync(join(program, MANIFEST)) || existsSync(join(program, LEGACY_MANIFEST)))
  const sharedStarted = process.hrtime.bigint()
  if (existing) {
    say(`Starting from the shared ${key} already on this computer; only this app's own packages are added.`)
    sealProgram(program, platform)
    place(join(program, 'node_modules'), join(folder, 'node_modules'), platform)
  }
  timed('shared-install', sharedStarted)
  const installStarted = process.hrtime.bigint()
  const code = await npm([...npmArgs], folder)
  timed('install', installStarted)
  if (code !== 0 || !shared) return { code, program: 'none' }

  if (existing) {
    // Hard links make one file for all apps: anything that wrote into one in place changed it for every app, so the Program stops being shared. The
    // fast check is the file sizes and mtimes plus the lockfile; the content hashes run only when those differ (a touch with the same content is not a
    // change) or when the caller asks for a verify. A version 1 `sha256.json` is verified once and migrated.
    const before = readManifest(program)
    const now = snapshot(join(program, 'node_modules'))
    const cheap = before?.version === 2 && before.lockfile === now.lockfile && sameStats(before.files, now.files)
    if (before !== undefined && cheap && !verify) return { code, program: 'used' }
    let paths = []
    if (before?.version === 2 && before.sha256 !== undefined) {
      const nowHashes = hashes(join(program, 'node_modules'))
      paths = changedContent(before.sha256, nowHashes)
      if (paths.length === 0) {
        writeManifest(program, { ...now, sha256: before.sha256 })
        return { code, program: 'used' }
      }
    } else if (before?.version === 1) {
      const nowHashes = hashes(join(program, 'node_modules'))
      paths = changedContent(before.sha256, nowHashes)
      if (paths.length === 0) {
        writeManifest(program, { ...now, sha256: before.sha256 })
        return { code, program: 'used' }
      }
    } else if (before?.version === 2 && before.sha256 === undefined) {
      if (verify && before.lockfile === now.lockfile && sameStats(before.files, now.files)) {
        // An explicit verify on a Program made by this launcher: its content becomes the baseline the next checks use.
        writeManifest(program, { ...now, sha256: hashes(join(program, 'node_modules')) })
        return { code, program: 'used' }
      }
      paths = changed(before.files, now.files)
      if (paths.length === 0 && before.lockfile !== now.lockfile) paths = [LOCKFILE]
      if (paths.length === 0) return { code, program: 'used' }
    }
    const named = paths.length === 0 ? 'the shared Program' : `${paths.length} file${paths.length === 1 ? '' : 's'} of the shared Program (${paths.slice(0, 3).map(path => `node_modules/${path}`).join(', ')})`
    say(`This install changed ${named}; it is no longer shared, the next app makes a new one.`)
    rmSync(program, { recursive: true, force: true })
    return { code, program: 'retired' }
  }

  prepareElectron(folder, node, platform)
  // Made beside its final place and renamed in, so a second install at the same time never sees half a Program.
  const making = `${program}.making-${process.pid}`
  rmSync(making, { recursive: true, force: true })
  mkdirSync(making, { recursive: true })
  place(join(folder, 'node_modules'), join(making, 'node_modules'), platform)
  writeManifest(making, snapshot(join(making, 'node_modules')))
  sealProgram(making, platform)
  try {
    renameSync(making, program)
  } catch {
    rmSync(making, { recursive: true, force: true })
    return { code, program: 'none' }
  }
  say(`Kept this app's framework as the shared ${key}: the next app on it adds only its own packages.`)
  return { code, program: 'made' }
}

