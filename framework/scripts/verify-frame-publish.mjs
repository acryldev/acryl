#!/usr/bin/env node
// The publish pipeline for the frame's packages (docs/plans/ide-port.md, slice 1's last item): build, the original tests, `npm pack`, a packed
// contents check, the peer rule, and a fresh app installed from those tarballs that boots the frame. Dry run only: this script never publishes and never
// logs in; publishing is the owner's step once the npm org named in frame/packages.json exists.
//
//   node --import ./scripts/workspace-source.mjs scripts/verify-frame-publish.mjs [--skip-tests] [--only <short>] [--keep] [--out <dir>]
//
// --out copies each packed tarball into <dir>: the old release workflow (framework-release.yml, replaced by npm-publish.yml) publishes exactly the tarball
// this script checked, not a second pack of the source (the published one carries rewritten names a plain `npm pack` would not).
//
// The package names come from frame/packages.json, one `scope` value plus each folder's short name, so a naming decision is a one-line change there.
import './lib/scratch-home.mjs'
import { spawn, spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'
import { FRAME_PACKAGES } from '../packages/cli/src/ide-profile.ts'
import { absoluteHomePathProblems } from './lib/absolute-home-path.mjs'
import { frameFolders } from './lib/frame-folders.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
/** Each frame package's source folder (`frame/packages.json` names it with `path`). */
const folderOf = frameFolders(root)
const config = JSON.parse(readFileSync(join(root, 'frame', 'packages.json'), 'utf8'))
const scope = config.scope
if (typeof scope !== 'string' || !scope.startsWith('@'))
  fail(
    `frame/packages.json: scope must be an npm scope like "@acryldev" (got ${JSON.stringify(scope)})`,
  )
const publishedName = (key, entry) => (key.includes('/') ? key : `${scope}/${entry.name ?? key}`)
const shortOf = Object.fromEntries(
  Object.entries(config.packages).map(([key, entry]) => [
    key,
    publishedName(key, entry).slice(scope.length + 1),
  ]),
)
const folders = Object.keys(shortOf)
const published = new Map(
  folders.map((folder) => [folder, publishedName(folder, config.packages[folder])]),
)
const byPublished = new Map([...published].map(([folder, name]) => [name, folder]))
/** Each frame package's source name (what its own package.json says) to the name it publishes under. */
const sourceToPublished = new Map(
  folders.map((folder) => {
    const manifest = JSON.parse(readFileSync(join(folderOf.get(folder), 'package.json'), 'utf8'))
    return [String(manifest.name), published.get(folder)]
  }),
)

/** Each frame package's version, so a workspace range becomes a range of the package it names, not of the one that depends on it. */
const versionOf = new Map(
  folders.map((folder) => {
    const manifest = JSON.parse(readFileSync(join(folderOf.get(folder), 'package.json'), 'utf8'))
    const version = String(manifest.version ?? '0.0.0')
    // The CLI installs the version the file names, so the file and the folder must agree on what is published.
    if (config.packages[folder].version !== version)
      fail(
        `frame/packages.json names ${folder} at ${String(config.packages[folder].version)}, its package.json is ${version}`,
      )
    return [published.get(folder), version]
  }),
)
// A frame package also depends on shared workspace packages (@acryldev/app-persistence, node-server, ...): their published ranges must name their own
// versions, not the depending package's (a workspace:^ on app-persistence 0.2.0 once became ^0.7.0 on a blends-frame 0.7.0).
const listedPackages = run('pnpm', ['-r', 'ls', '--json', '--depth', '-1'], {
  cwd: resolve(root, '..'),
})
if (listedPackages.status !== 0) fail(`pnpm ls failed:\n${listedPackages.out}`)
const workspaceVersions = new Map(
  JSON.parse(listedPackages.stdout)
    .filter((entry) => typeof entry.name === 'string' && typeof entry.version === 'string')
    .map((entry) => [String(entry.name), String(entry.version)]),
)

const argv = process.argv.slice(2)
const skipTests = argv.includes('--skip-tests')
const keep = argv.includes('--keep')
const onlyAt = argv.indexOf('--only')
const only = onlyAt === -1 ? undefined : argv[onlyAt + 1]
const outAt = argv.indexOf('--out')
const out = outAt === -1 ? undefined : argv[outAt + 1]
if (outAt !== -1 && (out === undefined || out.startsWith('--')))
  fail('--out needs a folder, e.g. --out "$RUNNER_TEMP/pack"')
const selected = folders.filter((folder) => only === undefined || shortOf[folder] === only)
if (selected.length === 0) fail(`--only ${String(only)} matches no package in frame/packages.json`)

const scratch = mkdtempSync(join(tmpdir(), 'verify-frame-publish-'))
let devProcess = null
let devStopped = false
let devPort = 0
// npm as a command and its leading arguments. On Windows npm is a .cmd, which Node (since the 2024 batch-file fix) refuses to start without a shell:
// spawnSync('npm.cmd') returned status null with EINVAL and no output, so verify:create failed on every Windows job (Framework run 44482501848).
// npm's own script under this Node, as pack-blank-mac.mjs runs it, needs no shell and no quoting.
const NPM =
  process.platform === 'win32'
    ? [
        process.execPath,
        join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
      ]
    : ['npm']
/** `[command, args]` for an npm call. */
const npm = (args) => [NPM[0], [...NPM.slice(1), ...args]]
const log = (message) => console.log(`verify-frame-publish: ${message}`)

function fail(message) {
  throw new Error(`verify-frame-publish: ${message}`)
}

/** Start a package script in its own process group, so a stop takes npm and everything npm started. */
function start(cwd, args, env) {
  const child = spawn(...npm(args), {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  child.output = ''
  child.stdout.on('data', (chunk) => (child.output += chunk))
  child.stderr.on('data', (chunk) => (child.output += chunk))
  return child
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** Stop the child's whole group and say whether its port is free after it. */
async function stop(child, port) {
  if (child === null || child === undefined) return true
  const alive = (pid) => {
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }
  const signal = (name) => {
    try {
      process.kill(-child.pid, name)
    } catch {
      try {
        child.kill(name)
      } catch {
        // Already gone.
      }
    }
  }
  if (alive(child.pid)) {
    signal('SIGTERM')
    const end = Date.now() + 15_000
    while (Date.now() < end && alive(child.pid)) await sleep(200)
  }
  if (alive(child.pid)) {
    signal('SIGKILL')
    const end = Date.now() + 10_000
    while (Date.now() < end && alive(child.pid)) await sleep(200)
  }
  if (port === undefined) return true
  for (let i = 0; i < 60; i += 1) {
    const answered = await fetch(`http://127.0.0.1:${port}/`).then(
      () => true,
      () => false,
    )
    if (!answered) return true
    await sleep(250)
  }
  return false
}

/** Any process still living in the scratch folder: none may be. */
function leftoverProcesses() {
  const result = spawnSync('ps', ['-axo', 'pid,command'], { encoding: 'utf8' })
  return (result.stdout ?? '')
    .split('\n')
    .filter((line) => line.includes(scratch) && !line.includes('ps -axo'))
    .map((line) => line.trim())
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...options,
    env: { ...process.env, npm_config_loglevel: 'error', ...options.env },
  })
  return {
    status: result.status ?? 1,
    // A process that never started (EINVAL, ENOENT) has no output; its error is the only clue.
    out: `${result.stdout ?? ''}${result.stderr ?? ''}${result.error === undefined ? '' : `\n${result.error.message}`}`,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

/** Replace every frame package's source name with its published name in a staged package's built files. */
function rewritePublishedNames(dir) {
  const text = /\.[cm]?[jt]s$|\.d\.ts$|\.ya?ml$/u
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name)
      if (entry.isDirectory()) {
        walk(path)
        continue
      }
      if (!text.test(entry.name)) continue
      let source
      try {
        source = readFileSync(path, 'utf8')
      } catch {
        continue
      }
      let next = source
      for (const [from, to] of sourceToPublished) {
        next = next.replaceAll(
          new RegExp(`(['"])${escapeRegExp(from)}(/[^'"]*)?\\1`, 'gu'),
          (_m, quote, tail) => `${quote}${to}${tail ?? ''}${quote}`,
        )
        // YAML: a scoped name starts with @, which YAML reserves, so the row's name is quoted there.
        next = next.replace(
          new RegExp(`^(\\s*name:\\s*)${escapeRegExp(from)}\\s*$`, 'gmu'),
          (_m, head) => `${head}'${to}'`,
        )
      }
      if (next !== source) writeFileSync(path, next)
    }
  }
  walk(dir)
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')

/** A `files` negation (`!lib/**\/*.map`) as a test over relative paths; `**` matches zero or more whole folders. */
const patternTest = (pattern) =>
  new RegExp(
    `^${pattern
      .split('/')
      .map((part, index, parts) => {
        if (part === '**') return index === parts.length - 1 ? '.*' : '(?:[^/]+/)*'
        return escapeRegExp(part).replaceAll('\\*', '[^/]*') + (index < parts.length - 1 ? '/' : '')
      })
      .join('')}$`,
    'u',
  )

/** The files a `files` entry names, as paths inside the package folder. */
function expand(folder, entry) {
  if (!entry.includes('*')) return [entry]
  const [head, tail] = entry.split('*')
  const base = join(folder, head.replace(/\/$/u, ''))
  if (!existsSync(base)) return []
  const found = []
  const walk = (dir, prefix) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, name.name)
      const relative = `${prefix}${name.name}`
      if (name.isDirectory()) walk(path, `${relative}/`)
      else if (tail === '' || relative.endsWith(tail.replace(/^\//u, ''))) found.push(relative)
    }
  }
  walk(base, head.endsWith('/') ? head : `${head}/`)
  return found
}

/** The package.json a published tarball carries: the published name, every workspace name mapped, no `workspace:` range left, DSH and the framework as peers only. */
function publishedManifest(folder, key) {
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const version = String(manifest.version ?? '0.0.0')
  const rename = (name) => sourceToPublished.get(name) ?? name
  const range = (name, value) => {
    if (typeof value !== 'string' || !value.startsWith('workspace:')) return value
    const target = versionOf.get(rename(name)) ?? workspaceVersions.get(rename(name)) ?? version
    if (value === 'workspace:*' || value === 'workspace:^') return `^${target}`
    if (value === 'workspace:~') return `~${target}`
    return value.slice('workspace:'.length)
  }
  const fix = (map = {}) =>
    Object.fromEntries(
      Object.entries(map).map(([name, value]) => [rename(name), range(name, value)]),
    )
  const out = { ...manifest, name: published.get(key), dependencies: fix(manifest.dependencies) }
  if (manifest.peerDependencies !== undefined) out.peerDependencies = fix(manifest.peerDependencies)
  // The frame is built against Cordis 4.0.x, and an app's plugin rows resolve a patch of it (4.0.5 on the current framework). An exact peer would refuse
  // that, so the published peer is the caret over the major line; the check's install proves one copy resolves.
  if (typeof out.peerDependencies?.['@deepseek-ai/cordis'] === 'string')
    out.peerDependencies['@deepseek-ai/cordis'] = '^4.0.4'
  if (manifest.optionalDependencies !== undefined)
    out.optionalDependencies = fix(manifest.optionalDependencies)
  if (manifest.devDependencies !== undefined) out.devDependencies = fix(manifest.devDependencies)
  const leftovers = JSON.stringify(out).match(/workspace:/gu)
  if (leftovers !== null)
    fail(`${folder}: ${String(leftovers.length)} workspace: range(s) survived the rewrite`)
  // The rule is about the services and the framework, not about libraries: @deepseek-ai/schemastery is a validation library a package may depend on,
  // while cordis, the dsh-client-/dsh-api- services and acrylblends itself must be peers so one copy is shared with the host.
  // A service is the framework, Cordis, or one of DSH's client/host/api/boot plugins: those must be one copy with the host. DSH's util libraries
  // (@deepseek-ai/dsh-home-paths and friends) are pure helpers and stay ordinary dependencies, as they are in the source plugins.
  const isService = (name) =>
    name === '@acryldev/blends' ||
    name === '@deepseek-ai/cordis' ||
    /^@deepseek-ai\/dsh-(client|host|api|boot)-/u.test(name)
  for (const name of Object.keys(out.dependencies ?? {}))
    if (isService(name))
      fail(`${key}: ${name} is a dependency; the framework and DSH services are peers`)
  for (const name of Object.keys(out.peerDependencies ?? {}))
    if (byPublished.has(name) && !out.dependencies?.[name])
      fail(`${key}: ${name} is a peer but every frame package ships together; make it a dependency`)
  for (const name of Object.keys(out.peerDependencies ?? {}))
    if (byPublished.has(name) && !out.dependencies?.[name])
      fail(`${key}: ${name} is a peer but every frame package ships together; make it a dependency`)
  return { manifest: out, version }
}

/**
 * A tarball packed from a staged copy: the published manifest, the files the package names, and nothing else. `--ignore-scripts` because a package's own
 * `prepack` (a full check) belongs to the source folder, which the pipeline already built and tested, not to the staged copy that has no dependencies.
 */
function pack(key) {
  const folder = folderOf.get(key)
  const short = shortOf[key]
  const stage = join(scratch, 'stage', short)
  mkdirSync(stage, { recursive: true })
  const { manifest, version } = publishedManifest(folder, key)
  const files = manifest.files ?? ['lib']
  const excluded = files
    .filter((entry) => entry.startsWith('!'))
    .map((entry) => patternTest(entry.slice(1)))
  const wanted = new Set(['package.json'])
  for (const entry of files) {
    if (entry.startsWith('!')) continue
    for (const file of expand(folder, entry)) {
      if (!excluded.some((test) => test.test(file))) wanted.add(file)
    }
  }
  // A package-local client chunk (`lib/client.<name>.js`) is loaded on demand: staging must carry every built chunk, not only client.js.
  for (const file of readdirSync(join(folder, 'lib')))
    if (/^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$/u.test(file) && !wanted.has(`lib/${file}`))
      fail(`${folder}: built client chunk lib/${file} is not in the tarball`)
  for (const file of wanted) {
    if (file === 'package.json') continue
    const from = join(folder, file)
    if (!existsSync(from)) continue
    const to = join(stage, file)
    mkdirSync(dirname(to), { recursive: true })
    cpSync(from, to, { recursive: true })
  }
  writeFileSync(join(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  // The source keeps ACRYL's package names (the port rule); the published artifact carries the configured ones everywhere it names a frame package: the
  // built JavaScript's import specifiers and the package's own cordis.patch.yml row names, which are what DSH imports by.
  rewritePublishedNames(stage)
  const homePaths = absoluteHomePathProblems(stage)
  if (homePaths.length > 0)
    fail(
      `${folder}: the package would ship an absolute home path: ${homePaths.slice(0, 5).join('; ')}${homePaths.length > 5 ? ` (+${homePaths.length - 5} more)` : ''}`,
    )
  const result = run(...npm(['pack', '--json', '--ignore-scripts']), { cwd: stage })
  if (result.status !== 0) fail(`${folder}: npm pack failed:\n${result.out}`)
  let packed
  try {
    packed = JSON.parse(result.stdout).at(-1)
  } catch {
    fail(`${folder}: npm pack printed no JSON:\n${result.out}`)
  }
  if (typeof packed?.filename !== 'string')
    fail(`${folder}: npm pack did not name a tarball:\n${result.out}`)
  const tarball = join(stage, packed.filename)
  // What npm packed, from its own report rather than `tar`: on Windows the tar on the PATH is Git's GNU tar, which reads C:\... as a remote host
  // ("Cannot connect to C: resolve failed", Framework run 44487118505).
  if (!Array.isArray(packed.files)) fail(`${folder}: npm pack listed no files:\n${result.out}`)
  const entries = packed.files.map((entry) => String(entry.path).replaceAll('\\', '/'))
  // A "files" entry may name a directory ("contracts") or a single file; npm packs a directory as its contents.
  const covered = (file) =>
    entries.includes(file) || entries.some((entry) => entry.startsWith(`${file}/`))
  for (const file of wanted)
    if (!covered(file))
      fail(
        `${folder}: ${file} is named by "files" but is not in the tarball (has ${entries.join(', ')})`,
      )
  if (!entries.includes('package.json')) fail(`${folder}: the tarball has no package.json`)
  const packedManifest = { name: packed.name, version: packed.version }
  if (packedManifest.name !== published.get(key))
    fail(
      `${folder}: packed name is ${String(packedManifest.name)}, expected ${String(published.get(key))}`,
    )
  if (packedManifest.version !== version)
    fail(`${folder}: packed version is ${String(packedManifest.version)}, expected ${version}`)
  return { tarball, entries, manifest: packedManifest }
}

/** The original tests the port brought, run where the package lives. */
function test(folder) {
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  const script = manifest.scripts?.test
  if (script === undefined) return 'no test script'
  const result = run(...npm(['test']), { cwd: folder })
  if (result.status !== 0) fail(`${folder}: its tests failed:\n${result.out.slice(-4000)}`)
  return 'tests pass'
}

const packed = []
try {
  log(
    `the frame's packages publish under ${scope} (frame/packages.json): ${selected.length} to pack`,
  )
  for (const folder of selected) {
    const path = folderOf.get(folder)
    if (!existsSync(join(path, 'package.json'))) fail(`${folder}: no package.json at ${path}`)
    if (!existsSync(join(path, 'lib'))) fail(`${folder}: lib/ is missing; run pnpm run build first`)
    const tested = skipTests ? 'tests skipped (--skip-tests)' : test(path)
    const result = pack(folder)
    packed.push({ folder, ...result })
    if (out !== undefined) {
      mkdirSync(out, { recursive: true })
      cpSync(result.tarball, join(resolve(out), basename(result.tarball)))
    }
    log(
      `${published.get(folder)} ${result.manifest.version}: ${tested}, packed ${String(result.entries.length)} files`,
    )
  }

  if (only !== undefined) {
    log(
      `packed only ${String(only)}; the fresh-install boot needs every frame package, so it is not run`,
    )
    log('OK (dry run: nothing was published, no npm login)')
    process.exit(0)
  }

  // A fresh app the way a person makes one: the CLI's own `init --desktop` with no ACRYLBLENDS_FRAME_PACKAGES, so it writes the frame's published names
  // and versions (frame/packages.json). Every spec it wrote is then pointed at the tarball of that name, and the framework at this checkout's packed
  // acrylblends, so the install is exactly the release: the frame packages and the framework they peer on, nothing from the checkout.
  const app = join(scratch, 'app')
  const home = join(scratch, 'home')
  mkdirSync(home, { recursive: true })
  const cli = join(root, 'packages', 'cli', 'bin', 'acrylblends.js')
  if (!existsSync(cli)) fail('packages/cli/bin/acrylblends.js is missing; run pnpm run build first')
  const frameEnv = {
    HOME: home,
    npm_config_cache: join(scratch, 'npm-cache'),
    ELECTRON_SKIP_BINARY_DOWNLOAD: '1',
  }
  const initEnv = { ...process.env, ...frameEnv }
  delete initEnv.ACRYLBLENDS_FRAME_PACKAGES
  const scaffold = run(
    process.execPath,
    [cli, 'init', app, '--name', 'publish-check', '--template', 'blank', '--desktop', '--yes'],
    { cwd: root, env: initEnv },
  )
  if (scaffold.status !== 0) fail(`the blank app did not scaffold:\n${scaffold.out.slice(-4000)}`)
  if (!existsSync(join(app, 'scripts', 'ide-host.mjs')))
    fail(`init --desktop wrote no frame host:\n${scaffold.out.slice(-2000)}`)
  const manifestFile = join(app, 'package.json')
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
  const cliVersion = JSON.parse(
    readFileSync(join(root, 'packages', 'cli', 'package.json'), 'utf8'),
  ).version
  if (manifest.dependencies?.['@acryldev/blends'] !== `^${cliVersion}`)
    fail(
      `init --desktop asks for @acryldev/blends ${String(manifest.dependencies?.['@acryldev/blends'])}, not ^${cliVersion}`,
    )
  if (manifest.dependencies?.['@deepseek-ai/dsh-base'] !== config.dshVersion)
    fail(
      `init --desktop pins DSH ${String(manifest.dependencies?.['@deepseek-ai/dsh-base'])}, not ${String(config.dshVersion)}`,
    )
  const rowNames = FRAME_PACKAGES.filter((entry) => entry.installed !== true).map(
    (entry) => entry.name,
  )
  for (const source of rowNames) {
    const folder = folders.find((candidate) => candidate === source)
    if (folder === undefined) fail(`frame/packages.json does not name the frame row ${source}`)
    const name = published.get(folder)
    if (manifest.dependencies?.[name] !== `^${versionOf.get(name)}`)
      fail(
        `init --desktop asks for ${name} ${String(manifest.dependencies?.[name])}, not ^${versionOf.get(name)}`,
      )
    if (source !== name && manifest.dependencies?.[source] !== undefined)
      fail(`init --desktop installs ${source} by its source name; a published app installs ${name}`)
  }
  log(
    `init --desktop writes the published frame: ${String(rowNames.length)} rows by their ${scope} names, acrylblends ^${cliVersion}, DSH ${String(config.dshVersion)}`,
  )
  const cliOut = join(scratch, 'cli')
  mkdirSync(cliOut, { recursive: true })
  const cliPack = run('pnpm', ['pack', '--pack-destination', cliOut], {
    cwd: join(root, 'packages', 'cli'),
  })
  if (cliPack.status !== 0) fail(`packing acrylblends failed:\n${cliPack.out.slice(-4000)}`)
  const cliTarballs = readdirSync(cliOut).filter((name) => name.endsWith('.tgz'))
  if (cliTarballs.length !== 1)
    fail(
      `pnpm pack wrote ${String(cliTarballs.length)} tarballs in ${cliOut}:\n${cliPack.out.slice(-2000)}`,
    )
  const cliTarball = join(cliOut, cliTarballs[0])
  // Every frame package as a direct tarball dependency: npm resolves a frame package's own @acryldev dependencies to these, as it will to the registry's.
  for (const entry of packed)
    manifest.dependencies[published.get(entry.folder)] = `file:${entry.tarball}`
  manifest.dependencies['@acryldev/blends'] = `file:${cliTarball}`
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`)
  const installed = run(...npm(['install', '--no-audit', '--no-fund']), {
    cwd: app,
    env: frameEnv,
  })
  if (installed.status !== 0)
    fail(`npm install from the tarballs failed:\n${installed.out.slice(-4000)}`)
  for (const entry of packed) {
    const folder = join(app, 'node_modules', ...published.get(entry.folder).split('/'))
    if (!existsSync(join(folder, 'package.json')))
      fail(`${published.get(entry.folder)} did not install into the app's node_modules`)
  }
  // One Cordis and one framework for the whole tree: two copies of either split a service registry or a router's private match result in two.
  for (const shared of ['@deepseek-ai/cordis', '@acryldev/blends']) {
    const copies = copiesOf(join(app, 'node_modules'), shared)
    if (copies.length !== 1)
      fail(`${shared} is installed ${String(copies.length)} times:\n${copies.join('\n')}`)
    log(`one ${shared} in the tree: ${copies[0]}`)
  }
  log('every tarball installs into a fresh app')
  const devScript = JSON.parse(readFileSync(manifestFile, 'utf8')).scripts?.dev
  if (!/scripts\/ide-host\.mjs/u.test(String(devScript)))
    fail(`dev does not boot the host launcher: ${String(devScript)}`)

  const port = await freePort()
  devPort = port
  const env = {
    ACRYLBLENDS_PORT: String(port),
    ACRYLBLENDS_HOME: join(app, '.acrylblends'),
    DSH_HOME: join(scratch, 'dsh'),
    HOME: home,
    npm_config_cache: join(scratch, 'npm-cache'),
  }
  const bootHost = async (label) => {
    const child = start(app, ['run', 'dev'], env)
    devProcess = child
    let booted
    const deadline = Date.now() + 240_000
    while (Date.now() < deadline) {
      booted = /(http:\/\/127\.0\.0\.1:\d+\/?\S*)/u.exec(child.output)?.[1]
      if (booted !== undefined) break
      if (/startup failed|Error:/u.test(child.output) && /failed/u.test(child.output)) break
      await sleep(500)
    }
    if (booted === undefined) {
      const output = child.output
      await stop(child, port)
      fail(`the frame did not boot ${label}:\n${output.slice(-4000)}`)
    }
    if (/did not activate|failed to import/u.test(child.output)) {
      const output = child.output
      await stop(child, port)
      fail(`a frame row did not activate ${label}:\n${output.slice(0, 4000)}`)
    }
    if (Number(new URL(booted).port) !== port)
      fail(`the host did not take ACRYLBLENDS_PORT ${String(port)}: it answered at ${booted}`)
    return { child, url: booted }
  }
  let booted = await bootHost('from the tarballs')
  let url = booted.url
  const origin = new URL(url).origin
  const jar = join(scratch, 'cookies.txt')
  const get = (path) => {
    const result = run('curl', [
      '-sL',
      '-b',
      jar,
      '-c',
      jar,
      '-o',
      '-',
      '-w',
      '\n%{http_code}',
      `${origin}${path}`,
    ])
    const at = result.out.lastIndexOf('\n')
    return { status: Number(result.out.slice(at + 1)), body: result.out.slice(0, at) }
  }
  run('curl', ['-sL', '-b', jar, '-c', jar, '-o', '/dev/null', url])
  const page = get('/')
  if (page.status !== 200) fail(`the frame page answered ${String(page.status)} at ${origin}`)
  log(
    `the frame boots from the tarballs: ${origin} answers ${String(page.status)} and renders its rows`,
  )
  const appAtPrefix = ['/app/', '/app']
    .map((path) => ({ path, ...get(path) }))
    .find((answer) => answer.status >= 200 && answer.status < 300 && answer.body.includes('"app"'))
  if (appAtPrefix === undefined)
    fail(`the app does not answer at /app inside the frame from the tarballs (${origin})`)
  log(`the app answers at ${appAtPrefix.path}: ${appAtPrefix.body.slice(0, 80).trim()}`)
  if ((await stop(booted.child, port)) !== true)
    fail(`port ${String(port)} did not free after the frame was stopped`)
  devStopped = true

  // An app's own copy of the frame (spec 052 D18): `acrylblends own blends-frame` copies the installed package with its source and build config,
  // builds it in app/plugins/blends-frame and mounts that copy. Its build must emit the graph chunk, and the host must serve the chunk from the
  // owned folder: the shared install's chunk is set aside so only the owned copy can answer the request.
  const installedCli = join(app, 'node_modules', '@acryldev', 'blends', 'bin', 'acrylblends.js')
  if (!existsSync(installedCli)) fail(`the installed CLI is missing at ${installedCli}`)
  // The owned copy installs its own build tools; npm there does not inherit the app's tarball specs, and a staged release's versions may not be on
  // the registry yet, so point the installed package's frame dependencies at the same staged tarballs before `own` copies it.
  const tarballFor = new Map(packed.map((entry) => [published.get(entry.folder), entry.tarball]))
  tarballFor.set('@acryldev/blends', cliTarball)
  const installedFrameManifestFile = join(
    app,
    'node_modules',
    '@acryldev',
    'blends-frame',
    'package.json',
  )
  const installedFrameManifest = JSON.parse(readFileSync(installedFrameManifestFile, 'utf8'))
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies'])
    for (const [name, spec] of Object.entries(installedFrameManifest[field] ?? {})) {
      const tarball = tarballFor.get(name)
      if (typeof spec === 'string' && tarball !== undefined)
        installedFrameManifest[field][name] = `file:${tarball}`
    }
  writeFileSync(installedFrameManifestFile, `${JSON.stringify(installedFrameManifest, null, 2)}\n`)
  const own = run(process.execPath, [installedCli, 'own', 'blends-frame'], {
    cwd: app,
    env: { ...process.env, ...frameEnv },
  })
  if (own.status !== 0) fail(`acrylblends own blends-frame failed:\n${own.out.slice(-4000)}`)
  const owned = join(app, 'plugins', 'blends-frame')
  const ownedEntry = join(owned, 'lib', 'client.js')
  const ownedChunks = [
    'client.GraphView.js',
    'client.TerminalRuntime.js',
    'client.AgentsSettings.js',
    'client.ToolViews.js',
  ]
  if (!existsSync(ownedEntry) || ownedChunks.some((name) => !existsSync(join(owned, 'lib', name))))
    fail(
      `the owned build did not emit client.js and its chunks: ${readdirSync(join(owned, 'lib')).join(', ')}`,
    )
  const ownedEntrySource = readFileSync(ownedEntry, 'utf8')
  for (const name of ownedChunks)
    if (
      !ownedEntrySource.includes(`require.async(\`./${name}\`)`) &&
      !ownedEntrySource.includes(`require.async("./${name}")`)
    )
      fail(`the owned build entry does not load ${name}`)
  if (ownedEntrySource.includes('cytoscape')) fail('the owned build entry still carries cytoscape')
  if (ownedEntrySource.includes('dshWorkspaceXtermScreen'))
    fail('the owned build entry still carries xterm')
  if (ownedEntrySource.includes('dshAgentsSection'))
    fail('the owned build entry still carries the Settings > Agents section')
  if (ownedEntrySource.includes('Search files'))
    fail('the owned build entry still carries the Files and Git tools')
  if (
    !readFileSync(join(app, 'cordis.patch.yml'), 'utf8').includes(
      './plugins/blends-frame/lib/index.js',
    )
  )
    fail('owning blends-frame did not point its profile row at the owned build')
  for (const name of ownedChunks) {
    const sharedChunk = join(app, 'node_modules', '@acryldev', 'blends-frame', 'lib', name)
    renameSync(sharedChunk, `${sharedChunk}.shared`)
  }
  devStopped = false
  booted = await bootHost('from the owned build')
  url = booted.url
  run('curl', ['-sL', '-b', jar, '-c', jar, '-o', '/dev/null', url])
  const ownedPage = get('/')
  if (ownedPage.status !== 200)
    fail(`the owned frame page answered ${String(ownedPage.status)} at ${origin}`)
  const bootMatch = /globalThis\["__DSH_BOOT__"\] = (\{.*?\})<\/script>/su.exec(ownedPage.body)
  if (bootMatch === null) fail('the page did not carry its boot graph')
  const bootGraph = JSON.parse(bootMatch[1])
  const frameEntry = bootGraph.entries?.find((entry) => entry.id === '@acryldev/blends-frame')
  if (typeof frameEntry?.rev !== 'string')
    fail('the boot graph has no @acryldev/blends-frame entry')
  const headersFile = join(scratch, 'chunk-headers.txt')
  const bodyFile = join(scratch, 'chunk-body.js')
  for (const name of ownedChunks) {
    const chunkUrl = `/plugins/@acryldev/blends-frame/${name}?rev=${encodeURIComponent(frameEntry.rev)}`
    const chunk = spawnSync('curl', [
      '-s',
      '-D',
      headersFile,
      '-o',
      bodyFile,
      '-H',
      'Accept-Encoding: br',
      '-b',
      jar,
      '-c',
      jar,
      `${origin}${chunkUrl}`,
    ])
    if (chunk.status !== 0) fail(`fetching the owned ${name} chunk failed: ${String(chunk.stderr)}`)
    const headers = readFileSync(headersFile, 'utf8')
    if (!/^HTTP\/\S+ 200\b/u.test(headers))
      fail(
        `the host did not serve the owned ${name} chunk: ${headers.split('\r\n')[0] ?? headers.split('\n')[0]}`,
      )
    if (!/cache-control:[^\r\n]*immutable/iu.test(headers))
      fail(`the owned ${name} chunk is not immutable: ${headers.slice(0, 600)}`)
    if (!/content-encoding:\s*br\b/iu.test(headers))
      fail(`the host did not brotli-compress the owned ${name} chunk: ${headers.slice(0, 600)}`)
    const chunkSource = brotliDecompressSync(readFileSync(bodyFile)).toString('utf8')
    const expected =
      name === 'client.GraphView.js'
        ? 'cytoscape'
        : name === 'client.TerminalRuntime.js'
          ? 'dshWorkspaceXtermScreen'
          : name === 'client.AgentsSettings.js'
            ? 'dshAgentsSection'
            : 'Search files'
    if (!chunkSource.includes(expected) || !chunkSource.includes(`chunk:\`${name}\``))
      fail(`the served owned chunk ${name} is not the expected chunk`)
  }
  if ((await stop(booted.child, port)) !== true)
    fail(`port ${String(port)} did not free after the owned frame was stopped`)
  devStopped = true
  log('own blends-frame emits its client chunks and the host serves them from the app copy')
  log(
    `all ${String(packed.length)} packages packed; the npm org ${scope.slice(1)} must exist before the owner publishes`,
  )
  log('OK (dry run: nothing was published, no npm login)')
} finally {
  if (!devStopped) await stop(devProcess, devPort > 0 ? devPort : undefined)
  const leftovers = leftoverProcesses()
  for (const line of leftovers) console.error(`verify-frame-publish: leftover process: ${line}`)
  if (leftovers.length > 0) process.exitCode = 1
  const keepIt = keep || process.env.VERIFY_KEEP === '1'
  if (keepIt) console.error(`verify-frame-publish: kept ${scratch}`)
  else rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}

/** Every installed copy of `name` under `modules` (nested node_modules included), as `<version> <path>`. */
function copiesOf(modules, name) {
  const found = []
  const walk = (dir) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === '.bin') continue
      if (entry.name.startsWith('@')) {
        for (const scoped of readdirSync(join(dir, entry.name), { withFileTypes: true }))
          if (scoped.isDirectory())
            visit(join(dir, entry.name, scoped.name), `${entry.name}/${scoped.name}`)
      } else visit(join(dir, entry.name), entry.name)
    }
  }
  const visit = (folder, packageName) => {
    if (packageName === name && existsSync(join(folder, 'package.json')))
      found.push(
        `${JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version} ${folder}`,
      )
    walk(join(folder, 'node_modules'))
  }
  walk(modules)
  return found
}

/** A free port on loopback, never 3080 (the owner's app). */
async function freePort() {
  const { createServer } = await import('node:net')
  for (;;) {
    const probe = createServer()
    const port = await new Promise((done) => {
      probe.once('error', () => done(0))
      probe.listen(0, '127.0.0.1', () => done(probe.address().port))
    })
    await new Promise((done) => probe.close(done))
    if (port > 0 && port !== 3080) return port
  }
}
