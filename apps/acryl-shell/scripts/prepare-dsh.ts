/**
 * ACRYL's runtime preparation: upstream's `prepare:dsh` (the production `dsh` tree of one Desktop release, sealed by an integrity descriptor) without the
 * Developer ID signing step, which needs a certificate ACRYL does not use for its own builds (the app is sealed ad hoc afterwards). Adapted from
 * `deepseek-harness/apps/desktop/scripts/prepare-dsh.ts` (MIT); keep it in step when the submodule pin moves.
 */
/** Materialize the complete production runtime before publishing Desktop resources. */

import { packagingStep } from '../../../deepseek-harness/apps/desktop/scripts/packaging-step.mjs'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, relative, resolve } from 'node:path'
import { desktopNodeEnvironment } from '../../../deepseek-harness/apps/desktop/src/node-environment.ts'
import { createRuntimeProjectMetadata } from '../../../deepseek-harness/apps/desktop/src/project-manager.ts'
import { DESKTOP_HOST_PROTOCOL_VERSION } from '../../../deepseek-harness/apps/desktop/src/host-protocol.ts'
import { parseDesktopRelease, type DesktopRelease } from '../../../deepseek-harness/apps/desktop/src/release.ts'
import {
  DESKTOP_HOST_PACKAGE,
  DESKTOP_HOST_RUNTIME_FILES,
  DESKTOP_PACKAGES_DIR,
  DESKTOP_PACKAGE_SET_FILE,
  readDesktopCorePackageSet,
  verifyDesktopCoreLockfile,
} from '../../../deepseek-harness/apps/desktop/src/core-package-set.ts'
import { smokePrimaryRuntime } from '../../../deepseek-harness/apps/desktop/scripts/prepare-primary-runtime.ts'
import { smokePreparedRuntime } from '../../../deepseek-harness/apps/desktop/scripts/smoke-prepared-runtime.ts'
import { prepareRuntimeManifests } from '../../../deepseek-harness/apps/desktop/scripts/prepare-runtime-manifests.ts'
import { writeDesktopRuntime, verifyDesktopRuntime } from '../../../deepseek-harness/apps/desktop/src/runtime-tree.ts'
import { resolveNpmRegistry } from '../../../deepseek-harness/apps/desktop/scripts/desktop-release-environment.mjs'
import { desktopTargetPlatform, resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from '../../../deepseek-harness/apps/desktop/scripts/desktop-build-paths.mjs'
import { desktopRuntimeFileExclusion } from '../../../deepseek-harness/apps/desktop/scripts/runtime-file-policy.ts'
import { brandRuntimeTree } from './branding.mjs'
import { selectOfficeEngine } from '../../../deepseek-harness/scripts/libreoffice-packages.mjs'

const APP_ROOT = resolve(import.meta.dirname, '../../../deepseek-harness/apps/desktop')
const BUILD_PATHS = resolveDesktopTargetBuildPaths()
const DSH_OUTPUT_ROOT = BUILD_PATHS.dsh
const BUILD_ROOT = mkdtempSync(join(tmpdir(), 'dsh-desktop-runtime-'))
const STORE_ROOT = join(BUILD_ROOT, 'store')
const RUNTIME_ROOT = BUILD_PATHS.runtime
const PNPM_BUILD_STATE = BUILD_PATHS.dshPnpm
const PACKAGE_SET_ROOT = BUILD_PATHS.packageSet
const NODE = join(BUILD_PATHS.electron, process.platform === 'win32' ? 'electron.exe' : 'Electron.app/Contents/MacOS/Electron')
const PNPM = join(RUNTIME_ROOT, 'pnpm', 'bin', 'pnpm.mjs')

const ACRYL_ROOT = resolve(import.meta.dirname, '../../..')
/** The pnpm that can `pack` the ACRYL workspace (the repo pin, 11.11.0, cannot `deploy`; `pack` works on either). */
const ACRYL_PNPM = 'pnpm@11.8.0'
/** The ACRYL bundle that carries ACRYL's composition; its workspace dependency closure joins the release tree. */
const ACRYL_BUNDLE = 'acryl-shell-bundle'

interface WorkspacePackage { readonly name: string; readonly version: string; readonly dir: string; readonly dependencies: readonly string[] }

function acrylWorkspacePackages(): Map<string, WorkspacePackage> {
  const packages = new Map<string, WorkspacePackage>()
  for (const group of ['plugins', 'runtime', 'apps']) {
    for (const entry of readdirSync(join(ACRYL_ROOT, group), { withFileTypes: true })) {
      const file = join(ACRYL_ROOT, group, entry.name, 'package.json')
      if (!entry.isDirectory() || !existsSync(file)) continue
      const manifest = JSON.parse(readFileSync(file, 'utf8')) as { name: string; version: string; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }
      const dependencies = Object.entries({ ...manifest.dependencies, ...manifest.optionalDependencies }).filter(([, range]) => range.startsWith('workspace:')).map(([name]) => name)
      packages.set(manifest.name, { name: manifest.name, version: manifest.version, dir: join(ACRYL_ROOT, group, entry.name), dependencies })
    }
  }
  return packages
}

/** The workspace packages the ACRYL bundle needs, the bundle included, in discovery order. */
function acrylClosure(): WorkspacePackage[] {
  const all = acrylWorkspacePackages()
  const selected = new Map<string, WorkspacePackage>()
  const visit = (name: string): void => {
    if (selected.has(name)) return
    const found = all.get(name)
    if (found === undefined) throw new Error(`acryl runtime: workspace package ${name} is not in the ACRYL workspace`)
    selected.set(name, found)
    for (const dependency of found.dependencies) visit(dependency)
  }
  visit(ACRYL_BUNDLE)
  return [...selected.values()]
}

/**
 * Add ACRYL's packages to the release's local package set, so the same `pnpm install` that materializes DeepSeek's tree materializes them beside it:
 * one copy of every `@deepseek-ai` package (the set's overrides send every such dependency of an ACRYL package to the shared tarball) and one hoisted
 * `node_modules`. The two release packages keep the DeepSeek version the shell is bound to; ACRYL's entries carry their own.
 */
function stageAcrylPackages(buildRoot: string): void {
  const packageDir = join(buildRoot, DESKTOP_PACKAGES_DIR)
  const work = mkdtempSync(join(tmpdir(), 'acryl-pack-'))
  const added: { name: string; version: string; file: string; bytes: number; integrity: string }[] = []
  try {
    for (const entry of acrylClosure()) {
      const result = spawnSync('corepack', [ACRYL_PNPM, '--dir', entry.dir, 'pack', '--pack-destination', work], { encoding: 'utf8' })
      if (result.status !== 0) throw new Error(`acryl runtime: packing ${entry.name} failed: ${result.stderr}${result.stdout}`)
      const packed = result.stdout.trim().split('\n').filter(line => line.endsWith('.tgz')).at(-1)
      if (packed === undefined) throw new Error(`acryl runtime: packing ${entry.name} printed no tarball`)
      const file = packed.slice(packed.lastIndexOf('/') + 1)
      renameSync(join(work, file), join(packageDir, file))
      const body = readFileSync(join(packageDir, file))
      added.push({ name: entry.name, version: entry.version, file, bytes: statSync(join(packageDir, file)).size, integrity: `sha512-${createHash('sha512').update(body).digest('base64')}` })
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  const descriptorPath = join(buildRoot, DESKTOP_PACKAGE_SET_FILE)
  const set = JSON.parse(readFileSync(descriptorPath, 'utf8')) as { schemaVersion: 1; packages: { name: string }[] }
  const known = new Set(set.packages.map(record => record.name))
  const clash = added.filter(record => known.has(record.name))
  if (clash.length > 0) throw new Error(`acryl runtime: ${clash.map(record => record.name).join(', ')} already in DeepSeek's package set`)
  const packages = [...set.packages, ...added].sort((left, right) => left.name.localeCompare(right.name))
  writeFileSync(descriptorPath, `${JSON.stringify({ ...set, packages }, undefined, 2)}\n`)
}

function manifestVersion(path: string, subject: string): string {
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown }
  if (typeof manifest.version !== 'string') throw new Error(`desktop runtime: ${subject} has no version`)
  return manifest.version
}

function desktopRelease(): DesktopRelease {
  const version = manifestVersion(join(APP_ROOT, 'package.json'), 'desktop package')
  const dshVersion = manifestVersion(resolve(APP_ROOT, '..', '..', 'package.json'), 'root dsh package')
  if (version !== dshVersion) {
    throw new Error(`desktop runtime: Electron ${version} must bind the same version of @deepseek-ai/dsh, found ${dshVersion}`)
  }
  const runtime = JSON.parse(readFileSync(join(RUNTIME_ROOT, 'versions.json'), 'utf8')) as Record<string, unknown>
  return parseDesktopRelease({
    schemaVersion: 1,
    version,
    hostProtocolVersion: DESKTOP_HOST_PROTOCOL_VERSION,
    nodeVersion: runtime.node,
    pnpmVersion: runtime.pnpm,
  })
}

function runPnpm(args: readonly string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const [command, ...commandArgs] = args
    if (command === undefined) throw new Error('desktop runtime: pnpm command is required')
    const registry = resolveNpmRegistry(process.env)
    const config = join(PNPM_BUILD_STATE, 'config')
    const userConfig = join(config, 'npmrc')
    mkdirSync(config, { recursive: true })
    writeFileSync(userConfig, '')
    const child = spawn(NODE, [
      '--expose-internals',
      PNPM,
      `--config.registry=${registry}`,
      `--config.store-dir=${STORE_ROOT}`,
      '--config.enable-global-virtual-store=false',
      `--config.userconfig=${userConfig}`,
      command,
      ...commandArgs,
    ], {
      cwd: BUILD_ROOT,
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([name]) => (
          name !== 'NODE_OPTIONS' && name !== 'NODE_PATH' && !/^DSH_DESKTOP_/u.test(name) && !/^(?:npm|pnpm|corepack)_/iu.test(name)
        ))),
        NPM_CONFIG_REGISTRY: registry,
        NPM_CONFIG_STORE_DIR: STORE_ROOT,
        NPM_CONFIG_USERCONFIG: userConfig,
        ...desktopNodeEnvironment(NODE, join(RUNTIME_ROOT, 'bin'), {}),
        PATH: `${join(RUNTIME_ROOT, 'bin')}${delimiter}${process.env.PATH ?? ''}`,
        XDG_CACHE_HOME: join(PNPM_BUILD_STATE, 'cache'),
        XDG_CONFIG_HOME: config,
        XDG_STATE_HOME: join(PNPM_BUILD_STATE, 'state'),
      },
      stdio: 'inherit',
    })
    child.once('error', reject)
    child.once('close', (code, signal) => {
      if (code === 0) resolvePromise()
      else reject(new Error(`desktop runtime: pnpm exited with ${String(code ?? signal)}`))
    })
  })
}

async function main(): Promise<void> {
  try {
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:reset', async () => {
      rmSync(DSH_OUTPUT_ROOT, { recursive: true, force: true })
      rmSync(PNPM_BUILD_STATE, { recursive: true, force: true })
      mkdirSync(STORE_ROOT, { recursive: true })
    })
    const release = desktopRelease()
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:stage-packages', async () => {
      copyFileSync(join(PACKAGE_SET_ROOT, DESKTOP_PACKAGE_SET_FILE), join(BUILD_ROOT, DESKTOP_PACKAGE_SET_FILE))
      cpSync(join(PACKAGE_SET_ROOT, DESKTOP_PACKAGES_DIR), join(BUILD_ROOT, DESKTOP_PACKAGES_DIR), { recursive: true })
      stageAcrylPackages(BUILD_ROOT)
      createRuntimeProjectMetadata(BUILD_ROOT, release)
    })
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:lockfile', () => runPnpm(['install', '--lockfile-only']))
    verifyDesktopCoreLockfile(
      readFileSync(join(BUILD_ROOT, 'pnpm-lock.yaml'), 'utf8'),
      readDesktopCorePackageSet(BUILD_ROOT, release.version),
    )
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:install', () => runPnpm(['install', '--prod', '--frozen-lockfile', '--trust-lockfile']))
    const packageSet = readDesktopCorePackageSet(BUILD_ROOT, release.version)
    const targetName = resolveDesktopBuildTarget()
    const target = { platform: process.platform, arch: desktopTargetPlatform(targetName).arch }
    const modules = join(BUILD_ROOT, 'node_modules')
    const officeManifest = JSON.parse(readFileSync(join(modules, '@deepseek-ai/libreoffice-kit/package.json'), 'utf8'))
    const officeEngine = selectOfficeEngine(officeManifest, target)
    mkdirSync(DSH_OUTPUT_ROOT, { recursive: true })
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:materialize-modules', async () => {
      cpSync(modules, join(DSH_OUTPUT_ROOT, 'node_modules'), {
        recursive: true, dereference: true,
        filter: source => desktopRuntimeFileExclusion(relative(modules, source), target, officeEngine) === undefined,
      })
    })
    // DeepSeek's name, slogan and preview notice out of the tree, the repo's patches in; before the tree is sealed by its descriptor.
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:acryl-branding', async () => { brandRuntimeTree(DSH_OUTPUT_ROOT, join(ACRYL_ROOT, 'patches')) })
    writeFileSync(join(DSH_OUTPUT_ROOT, 'package.json'), `${JSON.stringify({
      name: '@deepseek-ai/dsh-desktop-runtime', private: true, version: release.version, type: 'module',
      dependencies: Object.fromEntries(packageSet.packages.map(entry => [entry.name, entry.version])),
    }, undefined, 2)}\n`)
    for (const file of DESKTOP_HOST_RUNTIME_FILES) {
      if (!existsSync(join(DSH_OUTPUT_ROOT, 'node_modules', DESKTOP_HOST_PACKAGE, file))) {
        throw new Error(`desktop runtime: missing private Host file ${file}`)
      }
    }
    if (!existsSync(join(DSH_OUTPUT_ROOT, 'node_modules', '@deepseek-ai', `libreoffice-kit-${officeEngine}`, 'prebuilds.json'))) {
      throw new Error(`desktop runtime: missing required LibreOffice engine ${officeEngine}`)
    }
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:manifests', () => prepareRuntimeManifests(DSH_OUTPUT_ROOT))
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:primary-smoke', async () => smokePrimaryRuntime(join(RUNTIME_ROOT, 'primary-runtime')))
    await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:write-descriptor', async () => writeDesktopRuntime(DSH_OUTPUT_ROOT, release, packageSet.packages.map(entry => entry.name), target))
    const descriptor = await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:verify-before-smoke', () => verifyDesktopRuntime(DSH_OUTPUT_ROOT, release.version, target))
    if (!process.argv.includes('--defer-runtime-smoke')) {
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:smoke', () => smokePreparedRuntime(DSH_OUTPUT_ROOT, NODE, RUNTIME_ROOT, descriptor))
      await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:verify-after-smoke', () => verifyDesktopRuntime(DSH_OUTPUT_ROOT, release.version, target))
    }
  } catch (error) {
    rmSync(DSH_OUTPUT_ROOT, { recursive: true, force: true })
    throw error
  } finally {
    let cleaned = false
    const cleanup = (): void => {
      try { rmSync(BUILD_ROOT, { recursive: true, force: true }) }
      finally { rmSync(PNPM_BUILD_STATE, { recursive: true, force: true }) }
      cleaned = true
    }
    try { await packagingStep(process.env.DSH_DESKTOP_PACKAGING_RUN_DIR, 'runtime:cleanup', async () => cleanup()) }
    finally { if (!cleaned) cleanup() }
  }
}

await main()
