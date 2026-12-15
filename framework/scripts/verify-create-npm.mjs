#!/usr/bin/env node
// `npm create @acryldev/blends@latest my-app agent`, end to end from the packed tarballs, on whatever OS this runs on. 1.0.4 and 1.0.5 failed on every Windows machine
// (`node.exe.cmd is not recognized`: create started Node through the package-manager path) and no gate ran the command there; this one does.
//   node scripts/verify-create-npm.mjs
// The two packed tarballs are installed into a scratch folder, the `create-acrylblends` command they provide is run the way npm runs it, and the app it makes must
// exist with its manifest, the agent template's files and a package.json that names the framework. Nothing is fetched from the registry for acrylblends or create.
// A workspace package whose version is not on npm yet (raised in the source, not published) comes from this checkout's packed tarball, through the package
// manager's own overrides, and the run says which ones did: the gate tests the source and never depends on publish order (spec 051, web 0.2.0).
import './lib/scratch-home.mjs'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinUnpublishedPackages } from './lib/local-packages.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const log = (message) => console.log(`verify-create-npm: ${message}`)
const fail = (message) => {
  throw new Error(`verify-create-npm: ${message}`)
}
const isWindows = process.platform === 'win32'
const scratch = mkdtempSync(join(tmpdir(), 'create-npm-'))
const env = {
  ...process.env,
  npm_config_loglevel: 'error',
  npm_config_cache: join(scratch, 'cache'),
}

/** Run a command; `npm` and `pnpm` are .cmd files on Windows and need the shell. */
function run(command, args, cwd) {
  const r = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    shell: isWindows && /^(npm|pnpm|npx)$/u.test(command),
  })
  if (r.status !== 0) fail(`${command} ${args.join(' ')} failed in ${cwd}:\n${r.stdout}${r.stderr}`)
  return r.stdout
}

try {
  // create's own rule: the package manager that ran this command, else npm.
  const pm =
    ['npm', 'pnpm', 'yarn', 'bun'].find((m) =>
      (env.npm_config_user_agent ?? '').startsWith(`${m}/`),
    ) ?? 'npm'
  const packed = join(scratch, 'packed')
  mkdirSync(packed)
  for (const dir of ['cli', 'create'])
    run('pnpm', ['pack', '--pack-destination', packed], join(root, 'packages', dir))
  const tarballs = readdirSync(packed)
    .filter((name) => name.endsWith('.tgz'))
    .map((name) => join(packed, name))
  if (tarballs.length !== 2) fail(`expected two tarballs, found ${tarballs.join(', ')}`)

  // The user's folder: both packages installed, so ``create-blends` resolves @acryldev/blends from the tarball and not from the registry.
  const user = join(scratch, 'user')
  mkdirSync(user)
  writeFileSync(join(user, 'package.json'), '{"name":"user","private":true,"version":"0.0.0"}\n')
  run('npm', ['install', '--no-audit', '--no-fund', ...tarballs], user)

  // `npm create @acryldev/blends@latest my-app agent` is `npm exec create-blends my-app agent`: run it that way, from the folder the app goes in.
  // The install is held back so every workspace package the app reaches whose version npm lacks can come from this checkout first; then the install runs
  // as create would have run it, with the package manager that ran this command.
  const app = join(user, 'my-app')
  run(
    'npm',
    ['exec', '--no', '--', 'create-blends', 'my-app', 'agent', '--yes', '--no-install', '--pm', pm],
    user,
  )
  const pinned = pinUnpublishedPackages(app, resolve(root, '..'), scratch, log)
  if (pinned.length > 0 && pm !== 'npm' && pm !== 'pnpm')
    fail(
      `unpublished @acryldev packages need npm or pnpm overrides; this run's package manager is ${pm}`,
    )
  run(pm, ['install'], app)
  for (const nameAtVersion of pinned) {
    const at = nameAtVersion.lastIndexOf('@')
    const name = nameAtVersion.slice(0, at)
    const version = nameAtVersion.slice(at + 1)
    const installed = join(app, 'node_modules', ...name.split('/'), 'package.json')
    const held = existsSync(installed)
      ? JSON.parse(readFileSync(installed, 'utf8')).version
      : undefined
    if (held !== version)
      fail(`${name} installed as ${String(held)}, not this checkout's ${version}`)
  }
  for (const file of [
    'package.json',
    'blend.yaml',
    'AGENTS.md',
    join('src', 'app.ts'),
    join('plugins', 'door', 'src', 'index.ts'),
  ]) {
    if (!existsSync(join(app, file)))
      fail(`the app has no ${file}; it has ${readdirSync(app).join(', ')}`)
  }
  const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
  if (manifest.name !== 'my-app') fail(`the app is named ${manifest.name}, not my-app`)
  log('npm exec create-acrylblends my-app agent made the agent app from the packed tarballs')
  log('OK')
} finally {
  try {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  } catch (cause) {
    log(`could not remove ${scratch}: ${cause.message}`)
  }
}
