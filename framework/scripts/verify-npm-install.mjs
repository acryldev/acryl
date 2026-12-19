#!/usr/bin/env node
// Pre-publish check: a fresh app scaffolded by the packed create-blends command, with the default blank template in the frame
// (`npm create @acryldev/blends my-app -- --template blank`), must install with npm in a scratch HOME while every @acryldev
// dependency (direct and transitive) comes from this checkout's packed tarballs. External packages (DSH, skill-mcp-manager)
// come from npm, so npm resolves their peer ranges: a peer range that only pnpm accepted stops the release before publishing.
//
//   node scripts/verify-npm-install.mjs [--keep]
import './lib/scratch-home.mjs'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pinWorkspaceTarballs } from './lib/local-packages.mjs'

const root = resolve(import.meta.dirname, '..')
const repo = resolve(root, '..')
const keep = process.argv.includes('--keep')
const scratch = mkdtempSync(join(tmpdir(), 'verify-npm-install-'))
const log = (message) => console.log(`verify-npm-install: ${message}`)
const fail = (message) => {
  throw new Error(`verify-npm-install: ${message}`)
}
const isWindows = process.platform === 'win32'
const home = join(scratch, 'home')
const cache = join(scratch, 'cache')
const packed = join(scratch, 'packed')
const env = {
  ...process.env,
  HOME: home,
  ACRYL_HOME: join(home, '.acryl'),
  DSH_HOME: join(home, '.dsh'),
  npm_config_cache: cache,
  npm_config_loglevel: 'error',
}
delete env.npm_config_legacy_peer_deps
delete env.NPM_CONFIG_LEGACY_PEER_DEPS

/** Whether a dotted version is at least a dotted minimum, ignoring prerelease suffixes. */
function atLeast(version, minimum) {
  const held = String(version).split(/[.+-]/u).map(Number)
  const floor = minimum.split('.').map(Number)
  for (let index = 0; index < 3; index += 1) {
    const left = held[index] ?? 0
    const right = floor[index] ?? 0
    if (left !== right) return left > right
  }
  return true
}

/** Run npm/pnpm; npm and pnpm are .cmd files on Windows and need the shell. */
function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    shell: isWindows && /^(npm|npx|pnpm)$/u.test(command),
  })
  if (result.status !== 0)
    fail(
      `${command} ${args.join(' ')} failed in ${cwd}:\n${result.stdout ?? ''}${result.stderr ?? ''}`,
    )
  return result.stdout ?? ''
}

try {
  mkdirSync(home, { recursive: true })
  mkdirSync(cache, { recursive: true })
  mkdirSync(packed, { recursive: true })

  const cli = JSON.parse(readFileSync(join(root, 'packages', 'cli', 'package.json'), 'utf8'))
  const create = JSON.parse(readFileSync(join(root, 'packages', 'create', 'package.json'), 'utf8'))
  const user = join(scratch, 'user')
  mkdirSync(user)
  writeFileSync(
    join(user, 'package.json'),
    `${JSON.stringify(
      {
        name: 'verify-npm-install-user',
        private: true,
        version: '0.0.0',
        dependencies: { [cli.name]: `^${cli.version}`, [create.name]: `^${create.version}` },
      },
      null,
      2,
    )}\n`,
  )
  pinWorkspaceTarballs(user, repo, packed, log)
  run('npm', ['install', '--no-audit', '--no-fund'], user)

  run(
    'npm',
    [
      'exec',
      '--no',
      '--',
      'create-blends',
      'my-app',
      '--template',
      'blank',
      '--yes',
      '--no-install',
      '--pm',
      'npm',
    ],
    user,
  )
  const app = join(user, 'my-app')
  const pinned = pinWorkspaceTarballs(app, repo, packed, log)
  const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'))
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies'])
    for (const [name, spec] of Object.entries(manifest[field] ?? {}))
      if (name.startsWith('@acryldev/') && !String(spec).startsWith('file:'))
        fail(`${name} is ${String(spec)}, not a packed tarball`)
  run('npm', ['install', '--no-audit', '--no-fund'], app)

  for (const nameAtVersion of pinned) {
    const at = nameAtVersion.lastIndexOf('@')
    const name = nameAtVersion.slice(0, at)
    const version = nameAtVersion.slice(at + 1)
    const installed = join(app, 'node_modules', ...name.split('/'), 'package.json')
    if (!existsSync(installed)) fail(`${name} was not installed`)
    const held = JSON.parse(readFileSync(installed, 'utf8')).version
    if (held !== version) fail(`${name} installed as ${String(held)}, not ${version}`)
  }
  const skill = JSON.parse(
    readFileSync(join(app, 'node_modules', 'skill-mcp-manager', 'package.json'), 'utf8'),
  )
  const mcpServerManifest = join(
    app,
    'node_modules',
    '@modelcontextprotocol',
    'server',
    'package.json',
  )
  if (!existsSync(mcpServerManifest))
    fail('@modelcontextprotocol/server was not installed in the app')
  const mcpServer = JSON.parse(readFileSync(mcpServerManifest, 'utf8')).version
  if (!atLeast(mcpServer, '2.3.0'))
    fail(`@modelcontextprotocol/server installed as ${String(mcpServer)}, below 2.3.0`)
  log(`@modelcontextprotocol/server ${mcpServer} >= 2.3.0`)
  log(
    `my-app installed with npm: ${pinned.length} @acryldev packages from packed tarballs, skill-mcp-manager ${skill.version}`,
  )
  log('OK')
} catch (error) {
  console.error(
    `verify-npm-install: FAILED: ${error.stdout ?? ''}${error.stderr ?? ''}${error.message}`.slice(
      0,
      4000,
    ),
  )
  process.exitCode = 1
} finally {
  if (keep) log(`kept ${scratch}`)
  else {
    try {
      rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
    } catch (cause) {
      log(`could not remove ${scratch}: ${cause.message}`)
    }
  }
}
