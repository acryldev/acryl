/**
 * A gate tests the code in the commit, not what npm happens to have. A release-prep commit raises `@acryldev/*` versions before they are published, and an
 * app scaffolded from the checkout asks npm for them: `npm install` then fails with ETARGET ("No matching version found") until the release is out, on
 * every OS (the Framework workflow's frame gates, 100 failed jobs in 6 runs, 2026-12). So before a gate installs an app, every workspace package the app
 * can reach whose version is not on npm is packed from this checkout (`pnpm pack`, which writes the real versions in place of `workspace:`) and the app is
 * pointed at the tarball: its own dependency and npm `overrides`, so a package that another package depends on resolves to it too.
 *
 * A version that is on npm still comes from npm (the install keeps exercising the registry path); only the missing ones come from the checkout. The
 * same rule as `verify-create-npm.mjs`, for every workspace package instead of the frame packages alone.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'

const isWindows = process.platform === 'win32'
const SCOPE = '@acryldev/'

/** `npm` and `pnpm` are .cmd files on Windows and need the shell. */
function run(command, args, cwd) {
  return spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    shell: isWindows,
    maxBuffer: 64 * 1024 * 1024,
  })
}

/** The workspace's publishable `@acryldev/*` packages, by name: `{ version, path }`. */
function workspacePackages(repoRoot) {
  const listed = run('pnpm', ['-r', 'ls', '--json', '--depth', '-1'], repoRoot)
  if (listed.status !== 0)
    throw new Error(`pnpm ls failed in ${repoRoot}:\n${listed.stdout}${listed.stderr}`)
  return new Map(
    JSON.parse(listed.stdout)
      .filter((entry) => entry.private !== true && String(entry.name).startsWith(SCOPE))
      .map((entry) => [entry.name, { version: entry.version, path: entry.path }]),
  )
}

/** The dependency fields of a published package at `name@version`, for comparing with the checkout's manifest; undefined when npm cannot read it. */
function npmManifest(name, version) {
  const found = run('npm', [
    'view',
    `${name}@${version}`,
    'dependencies',
    'peerDependencies',
    'optionalDependencies',
    'peerDependenciesMeta',
    '--json',
  ])
  if (found.status !== 0) return undefined
  try {
    const parsed = JSON.parse(found.stdout.trim() || '{}')
    return parsed !== null && typeof parsed === 'object' ? parsed : {}
  } catch {
    return undefined
  }
}

/** The manifest fields that decide whether a published package resolves with the rest of an app; sorted for comparison. */
function manifestShape(manifest) {
  const fields = [
    'dependencies',
    'peerDependencies',
    'optionalDependencies',
    'peerDependenciesMeta',
  ]
  const shape = {}
  for (const field of fields) {
    const value = manifest?.[field] ?? {}
    shape[field] = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
  }
  return JSON.stringify(shape)
}

/** Whether npm has `name@version`. npm's 404 or an empty answer means not published; any other failure stops the gate rather than guessing. */
function onNpm(name, version) {
  const found = run('npm', ['view', `${name}@${version}`, 'version', '--json'], undefined)
  if (found.status === 0) return found.stdout.trim() !== ''
  if (/E404|404 Not Found|No match found/u.test(`${found.stdout}${found.stderr}`)) return false
  throw new Error(`npm view ${name}@${version} failed:\n${found.stdout}${found.stderr}`)
}

const workspaceByRoot = new Map()
const availability = new Map()
const publishedManifests = new Map()
const packed = new Map()

/**
 * Point `app` (a folder with a package.json, before its install) at this checkout's packed tarballs for every workspace package it reaches that npm lacks.
 * The tarballs are written into `packInto`. `except` names packages the caller installs from its own tarball. Returns the `name@version` of each package it pinned (empty when npm has everything).
 */
export function pinUnpublishedPackages(app, repoRoot, packInto, log = () => {}, except = []) {
  if (!workspaceByRoot.has(repoRoot)) workspaceByRoot.set(repoRoot, workspacePackages(repoRoot))
  const workspace = workspaceByRoot.get(repoRoot)
  const file = join(app, 'package.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const direct = { ...manifest.devDependencies, ...manifest.dependencies }

  // Everything the app reaches: its own dependencies, then each workspace package's dependencies and peers (a peer is installed by npm too).
  const reached = new Set()
  const walk = (name) => {
    const entry = workspace.get(name)
    if (reached.has(name) || entry === undefined) return
    reached.add(name)
    const own = JSON.parse(readFileSync(join(entry.path, 'package.json'), 'utf8'))
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies'])
      for (const dependency of Object.keys(own[field] ?? {})) walk(dependency)
  }
  for (const name of Object.keys(direct)) walk(name)

  const pinned = {}
  for (const name of reached) {
    const { version, path } = workspace.get(name)
    // The app already takes this one from a folder or a tarball (the frame packages' `file:` specs).
    if (except.includes(name) || /^(?:file|link):/u.test(String(direct[name] ?? ''))) continue
    const key = `${name}@${version}`
    if (!availability.has(key)) availability.set(key, onNpm(name, version))
    if (availability.get(key)) {
      // Same version, different manifest (a branch ahead of its release, e.g. a bumped peer range): the published copy cannot satisfy the
      // app's dependencies, so the checkout's copy is packed too.
      if (!publishedManifests.has(key)) publishedManifests.set(key, npmManifest(name, version))
      const published = publishedManifests.get(key)
      const local = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
      if (published === undefined || manifestShape(local) === manifestShape(published)) continue
    }
    if (!packed.has(key)) {
      const made = run('pnpm', ['pack', '--pack-destination', packInto], path)
      const tarball = join(packInto, `${name.slice(1).replace('/', '-')}-${version}.tgz`)
      if (made.status !== 0 || !existsSync(tarball))
        throw new Error(`pnpm pack of ${key} wrote no ${tarball}:\n${made.stdout}${made.stderr}`)
      // Forward slashes: a file: spec with C:\ backslashes is not one every package manager reads on Windows.
      packed.set(key, `file:${tarball.replaceAll('\\', '/')}`)
    }
    pinned[name] = packed.get(key)
  }
  if (Object.keys(pinned).length === 0) return []

  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies'])
    for (const name of Object.keys(manifest[field] ?? {}))
      if (pinned[name] !== undefined) manifest[field][name] = pinned[name]
  manifest.overrides = { ...manifest.overrides, ...pinned }
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
  // pnpm ignores package.json `overrides`; its overrides are in the app's pnpm-workspace.yaml, when the scaffold wrote one.
  const workspaceFile = join(app, 'pnpm-workspace.yaml')
  if (existsSync(workspaceFile)) {
    const workspaceConfig = parse(readFileSync(workspaceFile, 'utf8')) ?? {}
    workspaceConfig.overrides = { ...workspaceConfig.overrides, ...pinned }
    writeFileSync(workspaceFile, stringify(workspaceConfig))
  }
  const names = Object.keys(pinned).map((name) => `${name}@${workspace.get(name).version}`)
  log(`not on npm yet, so installed from this checkout's packed tarballs: ${names.join(', ')}`)
  return names
}

/**
 * Point `app` at this checkout's packed tarballs for every @acryldev workspace package it reaches, whether or not npm has that version.
 * The pre-publish npm check uses it so the app installs from the tarballs this release would publish, while external packages (DSH,
 * skill-mcp-manager) still come from npm and their peer ranges are resolved by npm. `except` names packages the caller installs another way.
 * Returns the `name@version` of each package pinned.
 */
export function pinWorkspaceTarballs(app, repoRoot, packInto, log = () => {}, except = []) {
  if (!workspaceByRoot.has(repoRoot)) workspaceByRoot.set(repoRoot, workspacePackages(repoRoot))
  const workspace = workspaceByRoot.get(repoRoot)
  const file = join(app, 'package.json')
  const manifest = JSON.parse(readFileSync(file, 'utf8'))
  const direct = {
    ...manifest.devDependencies,
    ...manifest.optionalDependencies,
    ...manifest.dependencies,
  }
  const reached = new Set()
  const walk = (name) => {
    const entry = workspace.get(name)
    if (reached.has(name) || entry === undefined) return
    reached.add(name)
    const own = JSON.parse(readFileSync(join(entry.path, 'package.json'), 'utf8'))
    for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies'])
      for (const dependency of Object.keys(own[field] ?? {})) walk(dependency)
  }
  for (const name of Object.keys(direct)) walk(name)
  const pinned = {}
  for (const name of [...reached].sort()) {
    if (except.includes(name)) continue
    const entry = workspace.get(name)
    const tarball = join(packInto, `${name.slice(1).replace('/', '-')}-${entry.version}.tgz`)
    if (!existsSync(tarball)) {
      const made = run('pnpm', ['pack', '--pack-destination', packInto], entry.path)
      if (made.status !== 0 || !existsSync(tarball))
        throw new Error(
          `pnpm pack of ${name}@${entry.version} wrote no ${tarball}:\n${made.stdout}${made.stderr}`,
        )
    }
    pinned[name] = `file:${tarball.replaceAll('\\', '/')}`
  }
  if (Object.keys(pinned).length === 0) return []
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies'])
    for (const name of Object.keys(manifest[field] ?? {}))
      if (pinned[name] !== undefined) manifest[field][name] = pinned[name]
  manifest.overrides = { ...manifest.overrides, ...pinned }
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`)
  const names = Object.keys(pinned).map((name) => `${name}@${workspace.get(name).version}`)
  log(`installed from this checkout's packed tarballs: ${names.join(', ')}`)
  return names
}
