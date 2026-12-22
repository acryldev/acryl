// The short commands of `acryl`: each runs a part that already exists, with the same flags, and no `--` in front of them.
//
//   acryl new <name> [starter]    makes an app: create-acrylblends makes it (in the frame), the one install installs it, then it starts; `make` means the same
//   acryl plugin <verb> ...       inside an app: the app's own door (publish, pull, ...); `plugins` means the same
//   acryl blends <command> ...    the acrylblends command (add, upgrade, open, preflight, ...)
//   acryl update                  acrylblends upgrade, in the app
//   acryl cloud <command> ...     move an agent session to a WebBoxes box and back (@acryldev/session-move: list, send, message, watch, resume, back)
//   acryl attach --box <id> ...   run your own coding agent and show a box's team it is attached (the same package's attach)
//
// The functions here only decide what to run; bin.js runs it. Nothing here touches the network or the disk except `existsSync` of the door file.
import { existsSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve, win32 } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The commands this module answers. `acryl` with anything else keeps its old meaning. */
export const FORWARDED = ['new', 'make', 'create', 'plugin', 'plugins', 'blends', 'update', 'cloud', 'attach']

/** The package `acryl new` runs. `ACRYL_CREATE` pins another (a version, a tarball) without a new flag. */
export const CREATE_SPEC = '@acryldev/create-blends@latest'
export const BLENDS_SPEC = '@acryldev/blends'
/**
 * The package `acryl cloud` runs. It is not bundled into acryl: DSH's session persistence is a native addon and a worker file that a single bundle cannot carry,
 * and acryl ships without dependencies. `ACRYL_CLOUD` pins another (a version, a tarball path or a file: spec) without a new flag.
 */
export const CLOUD_SPEC = '@acryldev/session-move@latest'

/** A local path given as a package override is an npm `file:` spec; a package version or tag is left as given. */
export function fileSpecOf(spec, cwd) {
  if (spec.startsWith('file:')) return spec
  if (!/^(?:\/|\.{1,2}[\\/]|[A-Za-z]:[\\/]|\\\\)/u.test(spec) && !/\.(?:tgz|tar\.gz)$/iu.test(spec)) return spec
  return `file:${isAbsolute(spec) ? spec : resolve(cwd, spec)}`
}

/**
 * The one install every place that installs an app runs (@acryldev/launcher app-install.js: it starts from the shared Program when one fits).
 * acryl ships without dependencies, so tui/bundle.mjs copies the file beside this one, as it does model-key.js.
 */
export const INSTALL_CLI = fileURLToPath(new URL('./app-install-cli.mjs', import.meta.url))

/** The words that make an app, and the create-acrylblends flags that take a value (`--from x` or `--from=x`). */
const CREATE_WORDS = ['new', 'make', 'create']
const VALUED = new Set(['--from', '--template', '--pm', '--registry'])
/** The registry id shape create-acrylblends takes in `--from`; any other value is a source it handles on its own terms. */
const REGISTRY_ID = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/u
/** The flags with which create-acrylblends installs on its own terms (a source, another package manager), or installs nothing: acryl forwards them unchanged. */
const OWN_TERMS = ['--from', '--install', '--no-install', '--pm', '--registry', '-h', '--help', '-v', '--version']

/** The value given to `--from` (`--from x` or `--from=x`), or undefined when it is absent or has no value. */
function fromValue(rest) {
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--from') return rest[i + 1]
    if (rest[i].startsWith('--from=')) return rest[i].slice('--from='.length)
  }
  return undefined
}

/** The words after `acryl new`: its positionals (folder, starter) and the flags given. */
function createParts(rest) {
  const positionals = []
  const flags = new Set()
  for (let i = 0; i < rest.length; i += 1) {
    if (!rest[i].startsWith('-')) { positionals.push(rest[i]); continue }
    const [flag, inline] = rest[i].split('=', 2)
    flags.add(flag)
    if (VALUED.has(flag) && inline === undefined) i += 1
  }
  return { positionals, flags }
}

/** A starter word that is a source (github:, an npm package, a .tgz, a folder), not a built-in template: create-acrylblends then installs nothing unless asked. */
const isSource = word => /^(?:[a-z]+:|@|\.|\/)/u.test(word) || word.endsWith('.tgz') || word.includes('\\')

/**
 * The steps of `acryl new <name> [template]` (spec 052): create-acrylblends makes the app with --no-install, the one install installs it (from the shared
 * Program when one fits), and in a terminal it starts as create-acrylblends would have started it. A registry id given with `--from` takes this same path
 * (spec 050 T026); Undefined when create-acrylblends decides the install itself (no name, a source, --from with a source, --install, --no-install, --pm,
 * help): those go to it unchanged.
 */
function newAppSteps(spec, rest, context) {
  const { cwd, home, execPath, terminal } = context
  const { positionals: [name, starter], flags } = createParts(rest)
  const registryFrom = REGISTRY_ID.test(fromValue(rest) ?? '')
  const own = OWN_TERMS.some(flag => flags.has(flag) && !(flag === '--from' && registryFrom))
  if (name === undefined || own || (starter !== undefined && isSource(starter))) return undefined
  const folder = resolve(cwd, name)
  const steps = [
    { label: `making ${name}`, ...npmExec(context, spec, [...rest, '--no-install']), cwd },
    { label: `installing ${name} (from the shared install when one fits)`, command: execPath, args: [INSTALL_CLI, '--home', home], cwd: folder },
  ]
  if (terminal && !flags.has('--no-start') && !flags.has('--bare'))
    steps.push({ label: `starting ${name} (Ctrl+C stops it). Next time: cd ${name} && npm run dev`, ...npmCommand(context, ['run', 'dev']), cwd: folder })
  return steps
}

/** The steps before the app is ready (make and install) and, when the run ends by starting it, the starting step. */
export function readySteps(steps) {
  const last = steps.at(-1)
  return last !== undefined && last.label.startsWith('starting ')
    ? { ready: steps.slice(0, -1), after: [last] }
    : { ready: steps, after: [] }
}

/** The door of an app: the same file the app's `npm run acryl` runs. */
export const DOOR = join('plugins', 'door', 'src', 'cli', 'acryl.ts')

/**
 * The npm that runs a package from the registry (or a local one), without a shell wherever that is possible: the npm that started this process (npx sets
 * npm_execpath), else on Windows the npm CLI file that installs next to node.exe, run by node itself; only when neither exists `npm`, and `npm.cmd`
 * through a shell on Windows, as a .cmd file must be.
 */
export function npmExec(context, spec, rest) {
  return npmCommand(context, ['exec', '--yes', spec, '--', ...rest])
}

/** npm with these arguments, found as `npmExec` describes. */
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

/**
 * What the launcher's chosen command runs (spec 050). `acryl ...` runs this same `acryl` again (`bin`, with the Node running it), so the launcher
 * and the typed command take one path; `npm ...` (an app's own scripts) runs npm. `cwd` is the command's folder, relative to where acryl started.
 */
export function launcherCommand({ program, args, cwd: folder }, context) {
  const cwd = resolve(context.cwd, folder)
  if (program === 'acryl') return { command: context.execPath, args: [context.bin, ...args], cwd }
  if (program === 'npm') return { ...npmCommand(context, args), cwd }
  return { error: `the launcher asked to run ${program}, which acryl does not run` }
}

/** The app folder that holds this directory: the nearest parent with the door file. */
export function appRoot(from, exists = existsSync) {
  let dir = resolve(from)
  for (;;) {
    if (exists(join(dir, DOOR))) return dir
    const parent = dirname(dir)
    if (parent === dir) return undefined
    dir = parent
  }
}

/**
 * What a forwarded command runs: `{ command, args, cwd?, shell? }`, `{ steps }` (each one such command with a label, run in turn), or `{ error }` with a line a person can act on. Returns undefined for a command this
 * module does not forward.
 */
export function forwardCommand(argv, context) {
  const [command, ...rest] = argv
  if (!FORWARDED.includes(command)) return undefined
  const { env, cwd } = context
  if (CREATE_WORDS.includes(command)) {
    const spec = env.ACRYL_CREATE?.trim() || CREATE_SPEC
    const steps = newAppSteps(spec, rest, context)
    return steps === undefined ? npmExec(context, spec, rest) : { steps }
  }
  if (command === 'blends') return npmExec(context, BLENDS_SPEC, rest)
  if (command === 'cloud' || command === 'attach') {
    const cloud = fileSpecOf(env.ACRYL_CLOUD?.trim() || CLOUD_SPEC, cwd)
    return npmExec(context, cloud, command === 'attach' ? ['attach', ...rest] : rest)
  }
  if (command === 'update') return npmExec(context, BLENDS_SPEC, ['upgrade', ...rest])
  // plugin | plugins: the door of the app this directory is in.
  const root = appRoot(cwd, context.exists)
  if (root === undefined)
    return {
      error: `acryl ${command} works inside an app folder (the one acryl new made): cd into it first`,
    }
  if (rest.length === 0)
    return { error: `acryl ${command} needs what to do, for example: acryl plugin publish my-plugin` }
  return { command: context.execPath, args: [join(root, DOOR), 'plugin', ...rest], cwd: root }
}

/**
 * The folder name `acryl new <name> [starter] [--from <blend>]` makes, or undefined when there is none. The selector lists the app after the
 * command succeeds (acryl apps), so it must name the same folder the create command does: the first argument that is not a flag or a flag's value.
 */
export function createdAppName(argv) {
  const [command, ...rest] = argv
  if (!CREATE_WORDS.includes(command)) return undefined
  return createParts(rest).positionals[0]
}
