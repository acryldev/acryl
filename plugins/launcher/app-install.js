// Installing an app on this computer (spec 052 Step 1): every place that installs an app (`acryl --gui` and `acryl ade`, Control Center's new app and
// Start) runs this, never `npm install` itself. An app made on a Blends version this computer already has starts from that version's shared Program
// (spec 049: one framework install, read-only), so it adds only its own packages: measured 7-12 MB per extra app instead of 701-754 MB
// (specs/052-acryl-app-os/baseline.md). Everything this module knows is in that file's findings: npm rewrites its hidden lockfile in place, so each app
// gets its own copy; npm trusts that lockfile only when it is newer than every package folder, so the copy is stamped now; Electron unpacks its
// binary on first use and writes `path.txt` only when it downloads, so the Program is unpacked once and `path.txt` written when missing.
// Home is a parameter: where ACRYL's home is stays the caller's one decision (the AppInstance rule of this repo).
import { execFileSync, spawn } from 'node:child_process'
import {
  PROGRAM_DIR, PROGRAM_LEGACY_MANIFEST, PROGRAM_LOCKFILE, PROGRAM_MANIFEST,
  changedContent, changedStats, hashTree, programOf, readProgramState, sameStats, snapshotProgram, writeProgramState,
} from '@acryldev/instance/program-state'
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

/** The Program state's single owner is @acryldev/instance/program-state; this module and an app's desktop launch both import it. */
export { PROGRAM_DIR, programOf }
/** Written beside the manifest once a Program's files are read-only (spec 052 D18 step 1), so an older Program is sealed once, on its next use. */
const SEALED = 'read-only'
// `--omit=peer`: an app's peer dependencies are the desktop's Electron and the host's Cordis; the app's own deps provide what it runs, and Electron is
// installed into the Program on the first desktop launch. (The framework's next release also marks it optional in the desktop shell, so a plain npm install
// in the folder agrees.)
const NPM_INSTALL = Object.freeze(['install', '--no-audit', '--no-fund', '--omit=peer'])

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

/**
 * Put `from`'s node_modules into `to` as one shared tree: an APFS clone on macOS (a write stays in the copy that made it), hard links elsewhere (one
 * file for all). The hidden lockfile is always the app's own copy, stamped now (findings 1 and 2).
 */
function place(from, to, platform) {
  if (platform === 'darwin') execFileSync('cp', ['-cRp', from, to])
  else {
    linkTree(from, to, path => path === PROGRAM_LOCKFILE)
    if (existsSync(join(from, PROGRAM_LOCKFILE))) {
      copyFileSync(join(from, PROGRAM_LOCKFILE), join(to, PROGRAM_LOCKFILE))
      writable(join(to, PROGRAM_LOCKFILE))
    }
  }
  const now = new Date()
  if (existsSync(join(to, PROGRAM_LOCKFILE))) utimesSync(join(to, PROGRAM_LOCKFILE), now, now)
}

/**
 * Old apps declare the desktop's Electron as a dev dependency (the desktop-shell plugin's tooling); it is an optional peer now, installed into the Program by
 * the first desktop launch, so a web-only app's install never pulls its 14 packages or the 323 MB binary. The app's package.json stays honest: npm install in
 * the folder keeps skipping it, and a present Electron satisfies the optional peer.
 */
function honestElectron(folder) {
  const file = join(folder, 'package.json')
  let pkg
  try { pkg = JSON.parse(readFileSync(file, 'utf8')) } catch { return }
  // The desktop shell is the app's package dependency (the ACRYL frame) or a copied plugin (a plain Cordis app's add desktop).
  if (pkg.dependencies?.['@acryldev/desktop-shell'] === undefined && !existsSync(join(folder, 'plugins', 'desktop-shell'))) return
  const version = pkg.devDependencies?.electron ?? pkg.dependencies?.electron
  if (version === undefined) return
  delete pkg.devDependencies.electron
  if (pkg.dependencies !== undefined) delete pkg.dependencies.electron
  pkg.peerDependencies = { ...(pkg.peerDependencies ?? {}), electron: version }
  pkg.peerDependenciesMeta = { ...(pkg.peerDependenciesMeta ?? {}), electron: { optional: true } }
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`)
}

/**
 * Install the app in `folder`. `npm(args, cwd)` runs npm and resolves to its exit code (the caller's process, so its output reaches the person as
 * today). Returns npm's code and what happened to the Program: `used` (the app started from it), `made` (this install became it), `retired` (the
 * install changed a Program file, so it is no longer shared) or `none` (installed as today: an app that has its packages already, one that is not on
 * a Blends version, one on another disk than the home). The Program is checked by file size and mtime plus its lockfile hash; `verify` (the CLI sets it
 * from ACRYL_VERIFY_PROGRAM=1) hashes the whole tree, as an older launcher's `sha256.json` is hashed once to migrate it. A Program this launcher made has
 * no content baseline until an explicit verify, so a stat change retires it: conservative, because a plain touch costs one re-made Program and a changed
 * file must never be shared.
 */
export async function installApp({
  folder, home, npm, npmArgs = NPM_INSTALL, say = () => {}, platform = process.platform, device = path => statSync(path).dev,
  verify = false,
}) {
  honestElectron(folder)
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
  const existing = shared && (existsSync(join(program, PROGRAM_MANIFEST)) || existsSync(join(program, PROGRAM_LEGACY_MANIFEST)))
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
    const before = readProgramState(program)
    const now = snapshotProgram(join(program, 'node_modules'))
    const cheap = before?.version === 2 && before.lockfile === now.lockfile && sameStats(before.files, now.files)
    if (before !== undefined && cheap && !verify) return { code, program: 'used' }
    let paths = []
    if (before?.sha256 !== undefined) {
      // A version 1 manifest or a verified version 2 one: both carry the content baseline for the slow comparison.
      const nowHashes = hashTree(join(program, 'node_modules'))
      paths = changedContent(before.sha256, nowHashes)
      if (paths.length === 0) {
        writeProgramState(program, { version: 2, ...now, sha256: before.sha256 })
        return { code, program: 'used' }
      }
    } else if (before?.version === 2) {
      if (verify && before.lockfile === now.lockfile && sameStats(before.files, now.files)) {
        // An explicit verify on a Program made by this launcher: its content becomes the baseline the next checks use.
        writeProgramState(program, { version: 2, ...now, sha256: hashTree(join(program, 'node_modules')) })
        return { code, program: 'used' }
      }
      paths = changedStats(before.files, now.files)
      if (paths.length === 0 && before.lockfile !== now.lockfile) paths = [PROGRAM_LOCKFILE]
      if (paths.length === 0) return { code, program: 'used' }
    }
    const named = paths.length === 0 ? 'the shared Program' : `${paths.length} file${paths.length === 1 ? '' : 's'} of the shared Program (${paths.slice(0, 3).map(path => `node_modules/${path}`).join(', ')})`
    say(`This install changed ${named}; it is no longer shared, the next app makes a new one.`)
    rmSync(program, { recursive: true, force: true })
    return { code, program: 'retired' }
  }

  // Made beside its final place and renamed in, so a second install at the same time never sees half a Program.
  const making = `${program}.making-${process.pid}`
  rmSync(making, { recursive: true, force: true })
  mkdirSync(making, { recursive: true })
  place(join(folder, 'node_modules'), join(making, 'node_modules'), platform)
  writeProgramState(making, { version: 2, ...snapshotProgram(join(making, 'node_modules')) })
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

