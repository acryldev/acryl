/**
 * Install, update and remove the catalog's agents as the current user, from the recipe the catalog holds (see `install-recipe.ts`).
 *
 * Nothing here takes a command from a caller: a request names an agent id, and every program and argument is built from that agent's
 * recipe. One operation runs at a time. The host's global npm prefix is the agents folder; this host can install only when that folder is
 * writable without administrator rights. Every process and download is cancelled through one signal when the Host disposes the service.
 */

import { createHash, type Hash } from 'node:crypto'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { constants, createWriteStream } from 'node:fs'
import { access, chmod, lstat, mkdir, mkdtemp, readlink, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { finished } from 'node:stream/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import type { AgentInstallStatus, AgentInstallView, InstallErrorCode, InstallHost } from './install-contract.ts'
import { unpackTarGz, unpackTarGzMembers } from './install-archive.ts'
import { isArchiveSet, type InstallRecipe } from './install-recipe.ts'
import { KNOWN_AGENTS, type KnownAgent } from './known-agents.ts'

export interface RunResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/** What the service needs from the machine: processes, the network, the platform. A test hands in fakes. */
export interface InstallPorts {
  readonly platform: NodeJS.Platform
  readonly arch: string
  /** The npm registry base URL, without a trailing slash. */
  readonly npmRegistry: string
  /** Run a program with no shell semantics for the arguments. Resolves with the exit code; rejects when it cannot start or is aborted. */
  run(file: string, args: readonly string[], signal: AbortSignal, env?: Readonly<Record<string, string>>): Promise<RunResult>
  getJson(url: string, signal: AbortSignal): Promise<unknown>
  /** Stream a download's body chunks in order; rejects for a failed HTTP response. */
  openDownload(url: string, signal: AbortSignal): Promise<AsyncIterable<Uint8Array>>
}

/** A refusal with a stable `code` (the route's error answer) and a sentence for the person. */
export class AgentInstallError extends Error {
  constructor(readonly code: InstallErrorCode, message: string) {
    super(message)
    this.name = 'AgentInstallError'
  }
}

const VERSION_TIMEOUT_MS = 10_000
const VERSION = /\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]*)?/
const isMissing = (cause: unknown): boolean => typeof cause === 'object' && cause !== null && 'code' in cause && cause.code === 'ENOENT'

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path)
    return true
  } catch {
    return false
  }
}

/** True when this user can create files in `dir`, or in the nearest folder above it that exists. */
async function writable(dir: string): Promise<boolean> {
  for (let current = dir; ; current = dirname(current)) {
    try {
      await access(current, constants.W_OK)
      return true
    } catch (cause) {
      if (!isMissing(cause) || dirname(current) === current) return false
    }
  }
}

const tail = (text: string): string => text.trim().split('\n').slice(-4).join(' ').slice(0, 400)

export class AgentInstaller {
  private readonly stop = new AbortController()
  private current: Promise<unknown> | undefined
  private busy: string | undefined

  constructor(private readonly ports: InstallPorts, private readonly agents: readonly KnownAgent[] = KNOWN_AGENTS) {}

  /** What this host can do, and for every agent with a recipe its installed and newest versions. */
  async view(): Promise<AgentInstallView> {
    const { host, prefix } = await this.host()
    const agents = await Promise.all(this.agents.flatMap(agent => agent.install === undefined ? [] : [this.status(agent, agent.install, prefix)]))
    return { host, agents }
  }

  /** Install the agent, or update it to the newest release. @throws AgentInstallError */
  install(id: string): Promise<AgentInstallView> {
    return this.exclusive(id, async (agent, recipe, prefix) => {
      if (recipe.kind === 'npm') await this.installNpm([recipe.name, ...(recipe.runtimes ?? []).map(runtime => runtime.name)].map((name, index) => { const version = index === 0 ? recipe.version : (recipe.runtimes ?? [])[index - 1]?.version; return version === undefined ? name : `${name}@${version}` }))
      else if (this.ports.platform === 'win32') throw new AgentInstallError('install_not_possible', 'This agent installs with pip or a download, which is not supported on Windows yet.')
      else if (recipe.kind === 'pip') await this.installPip(agent, recipe.name, recipe.entry, prefix)
      else await this.installBinary(agent, recipe, prefix)
    })
  }

  /** Remove what an install put in the agents folder. @throws AgentInstallError */
  remove(id: string): Promise<AgentInstallView> {
    return this.exclusive(id, async (agent, recipe, prefix) => {
      if (recipe.kind === 'npm') {
        await this.must(await this.ports.run('npm', ['uninstall', '-g', recipe.name, ...(recipe.runtimes ?? []).map(runtime => runtime.name)], this.stop.signal), `npm could not remove ${recipe.name}`)
        await this.emptyCache()
      } else if (recipe.kind === 'pip') {
        const link = join(prefix, 'bin', agent.command)
        // Only the link this service made (into its own venv) goes; a program someone put there by hand stays.
        if (await readlink(link).then(target => target.startsWith(join(prefix, 'venvs')), () => false)) await rm(link, { force: true })
        await rm(join(prefix, 'venvs', recipe.name), { recursive: true, force: true })
      } else {
        await rm(join(prefix, 'bin', agent.command), { force: true })
        if (Object.values(recipe.files).some(file => file.archive !== undefined && isArchiveSet(file.archive))) {
          await rm(join(prefix, 'lib', agent.command), { recursive: true, force: true })
        }
      }
    })
  }

  /** Cancel the running operation and wait for it to end. */
  async dispose(): Promise<void> {
    this.stop.abort()
    await this.current?.catch(() => {})
  }

  private exclusive(id: string, work: (agent: KnownAgent, recipe: InstallRecipe, prefix: string) => Promise<void>): Promise<AgentInstallView> {
    const agent = this.agents.find(candidate => candidate.id === id)
    if (agent?.install === undefined) return Promise.reject(new AgentInstallError('unknown_agent', `No installable agent has the id "${id}".`))
    if (this.stop.signal.aborted) return Promise.reject(new AgentInstallError('install_failed', 'The Host is shutting down.'))
    if (this.busy !== undefined) return Promise.reject(new AgentInstallError('install_busy', `Another install is running (${this.busy}); wait for it to finish.`))
    const recipe = agent.install
    this.busy = agent.label
    const run = (async () => {
      const { host, prefix } = await this.host()
      if (prefix === undefined) throw new AgentInstallError('install_not_possible', host.canInstall ? 'This host cannot install agents.' : host.reason)
      await work(agent, recipe, prefix)
      return await this.view()
    })()
    this.current = run
    return run.finally(() => { this.busy = undefined })
  }

  /** The agents folder is npm's global prefix; it must be writable without root. */
  private async host(): Promise<{ readonly host: InstallHost; readonly prefix?: string }> {
    let prefix: string
    try {
      const result = await this.ports.run('npm', ['prefix', '-g'], this.stop.signal)
      prefix = result.stdout.trim()
      if (result.code !== 0 || prefix === '') return { host: { canInstall: false, reason: 'npm could not say where it installs programs.' } }
    } catch (cause) {
      if (this.stop.signal.aborted) throw cause
      return { host: { canInstall: false, reason: 'npm was not found on this machine, so agents cannot be installed from here.' } }
    }
    for (const dir of [prefix, join(prefix, 'bin'), join(prefix, 'lib', 'node_modules')]) {
      if (!await writable(dir)) return { host: { canInstall: false, reason: `Installing here needs administrator rights (${dir} is not writable by this user).` } }
    }
    return { host: { canInstall: true }, prefix }
  }

  private async status(agent: KnownAgent, recipe: InstallRecipe, prefix: string | undefined): Promise<AgentInstallStatus> {
    const [version, latest, managed] = await Promise.all([
      this.installedVersion(agent),
      this.latest(recipe).catch(() => undefined),
      prefix === undefined ? false : exists(join(prefix, this.ports.platform === 'win32' ? '' : 'bin', this.ports.platform === 'win32' ? `${agent.command}.cmd` : agent.command)),
    ])
    return { id: agent.id, recipe: recipe.kind, version, latest: latest?.version ?? null, sizeBytes: latest?.sizeBytes ?? null, managed }
  }

  private async installedVersion(agent: KnownAgent): Promise<string | null> {
    let temp: string | undefined
    try {
      let env: Record<string, string> | undefined
      if (agent.versionEnv !== undefined) {
        temp = await mkdtemp(join(tmpdir(), 'acryl-version-'))
        await chmod(temp, 0o700)
        env = { [agent.versionEnv]: temp }
      }
      const result = await this.ports.run(agent.command, ['--version'], AbortSignal.any([this.stop.signal, AbortSignal.timeout(VERSION_TIMEOUT_MS)]), env)
      return result.code === 0 ? VERSION.exec(`${result.stdout}\n${result.stderr}`)?.[0] ?? null : null
    } catch {
      return null
    } finally {
      if (temp !== undefined) await rm(temp, { recursive: true, force: true }).catch(() => {})
    }
  }

  private async latest(recipe: InstallRecipe): Promise<{ readonly version: string; readonly sizeBytes: number | null }> {
    if (recipe.kind === 'binary') return { version: recipe.version, sizeBytes: null }
    const signal = AbortSignal.any([this.stop.signal, AbortSignal.timeout(15_000)])
    if (recipe.kind === 'pip') {
      const body = await this.ports.getJson(`https://pypi.org/pypi/${encodeURIComponent(recipe.name)}/json`, signal) as { info?: { version?: unknown } }
      if (typeof body.info?.version !== 'string') throw new Error('PyPI sent no version')
      return { version: body.info.version, sizeBytes: null }
    }
    if (recipe.version !== undefined) return { version: recipe.version, sizeBytes: null }
    const body = await this.ports.getJson(`${this.ports.npmRegistry}/${encodeURIComponent(recipe.name)}/latest`, signal) as { version?: unknown; dist?: { unpackedSize?: unknown } }
    if (typeof body.version !== 'string') throw new Error('the registry sent no version')
    return { version: body.version, sizeBytes: typeof body.dist?.unpackedSize === 'number' ? body.dist.unpackedSize : null }
  }

  private async must(result: RunResult, what: string): Promise<void> {
    if (result.code !== 0) throw new AgentInstallError('install_failed', `${what}: ${tail(result.stderr || result.stdout)}`)
  }

  /** npm keeps every download in its cache; an agent is hundreds of megabytes, so the cache is emptied after each change. */
  private async emptyCache(): Promise<void> {
    await this.ports.run('npm', ['cache', 'clean', '--force'], this.stop.signal).catch((cause: unknown) => { if (this.stop.signal.aborted) throw cause })
  }

  private async installNpm(specs: readonly string[]): Promise<void> {
    const args = specs.map((spec, index) => index === 0 && !spec.includes('@', 1) ? `${spec}@latest` : spec)
    try {
      await this.must(await this.ports.run('npm', ['install', '-g', ...args], this.stop.signal), `npm could not install ${args.join(' ')}`)
    } finally {
      await this.emptyCache()
    }
  }

  private async installPip(agent: KnownAgent, name: string, entry: string, prefix: string): Promise<void> {
    const venv = join(prefix, 'venvs', name)
    const python = join(venv, 'bin', 'python')
    const fresh = !await exists(python)
    try {
      if (fresh) {
        await mkdir(join(prefix, 'venvs'), { recursive: true })
        const made = await this.ports.run('python3', ['-m', 'venv', venv], this.stop.signal).catch((cause: unknown) => {
          throw isMissing(cause) ? new AgentInstallError('install_failed', 'python3 was not found on this machine, so this agent cannot be installed.') : cause
        })
        await this.must(made, 'python3 could not create the environment')
      }
      await this.must(await this.ports.run(python, ['-m', 'pip', 'install', '--upgrade', '--no-cache-dir', name], this.stop.signal), `pip could not install ${name}`)
      if (!await exists(join(venv, 'bin', entry))) throw new AgentInstallError('install_failed', `${name} installed but has no "${entry}" program.`)
      await mkdir(join(prefix, 'bin'), { recursive: true })
      const link = join(prefix, 'bin', agent.command)
      await rm(link, { force: true })
      await symlink(join(venv, 'bin', entry), link)
    } catch (cause) {
      if (fresh) await rm(venv, { recursive: true, force: true })
      throw cause
    }
  }

  private async installBinary(agent: KnownAgent, recipe: Extract<InstallRecipe, { kind: 'binary' }>, prefix: string): Promise<void> {
    const file = recipe.files[`${this.ports.platform}-${this.ports.arch}`]
    if (file === undefined) throw new AgentInstallError('install_not_possible', `${agent.label} has no download for ${this.ports.platform} ${this.ports.arch}.`)
    await mkdir(prefix, { recursive: true })
    const tempDir = await mkdtemp(join(prefix, '.install-'))
    try {
      await chmod(tempDir, 0o700)
      const downloadPath = join(tempDir, 'download')
      const chunks = await this.ports.openDownload(file.url, this.stop.signal)
      const algorithm = file.sha512 !== undefined ? 'sha512' : 'sha256'
      const expected = file.sha512 ?? file.sha256 ?? ''
      const hash = createHash(algorithm)
      await this.writeDownload(chunks, downloadPath, hash)
      if (hash.digest('hex') !== expected) throw new AgentInstallError('install_failed', `The ${agent.label} download does not match its published checksum, so it was not installed.`)
      if (file.archive !== undefined && isArchiveSet(file.archive)) {
        const archive = file.archive
        const releaseDir = join(tempDir, 'release')
        try {
          await unpackTarGzMembers(downloadPath, archive.members.map(path => ({ path, executable: archive.executables.includes(path) })), releaseDir)
        } catch (cause) {
          throw new AgentInstallError('install_failed', `The ${agent.label} download could not be unpacked: ${cause instanceof Error ? cause.message : String(cause)}`)
        }
        for (const [name, text] of Object.entries(archive.files ?? {})) await writeArchiveFile(releaseDir, name, text)
        await this.installReleaseDir(agent, prefix, tempDir, releaseDir, archive.entry)
        return
      }
      let sourcePath = downloadPath
      if (file.archive !== undefined) {
        const unpacked = join(tempDir, 'executable')
        try {
          await unpackTarGz(downloadPath, file.archive.member, unpacked)
        } catch (cause) {
          throw new AgentInstallError('install_failed', `The ${agent.label} download could not be unpacked (${file.archive.member}): ${cause instanceof Error ? cause.message : String(cause)}`)
        }
        sourcePath = unpacked
      }
      const target = join(prefix, 'bin', agent.command)
      const part = `${target}.part`
      await mkdir(dirname(target), { recursive: true })
      await rm(part, { force: true })
      try {
        await rename(sourcePath, part)
        await chmod(part, 0o755)
        await rename(part, target)
      } catch (cause) {
        await rm(part, { force: true }).catch(() => {})
        throw cause
      }
    } finally {
      await rm(tempDir, { recursive: true, force: true })
    }
  }

  /** Replace the command's own folder under `<prefix>/lib` and point `<prefix>/bin/<command>` at one of its executables. */
  private async installReleaseDir(agent: KnownAgent, prefix: string, tempDir: string, releaseDir: string, entry: string): Promise<void> {
    const targetDir = join(prefix, 'lib', agent.command)
    await mkdir(dirname(targetDir), { recursive: true })
    const previous = join(tempDir, 'previous')
    const hadPrevious = await exists(targetDir)
    if (hadPrevious) await rename(targetDir, previous)
    try {
      await chmod(releaseDir, 0o755)
      await rename(releaseDir, targetDir)
    } catch (cause) {
      if (hadPrevious) await rename(previous, targetDir).catch(() => {})
      throw cause
    }
    const link = join(prefix, 'bin', agent.command)
    await mkdir(dirname(link), { recursive: true })
    const part = `${link}.part`
    await rm(part, { force: true })
    try {
      await symlink(relative(dirname(link), join(targetDir, entry)), part)
      await rename(part, link)
    } catch (cause) {
      await rm(part, { force: true }).catch(() => {})
      throw cause
    }
  }

  /** Stream a download into a 0600 file while hashing it; neither the body nor the archive is held in memory. */
  private async writeDownload(chunks: AsyncIterable<Uint8Array>, destination: string, hash: Hash): Promise<void> {
    const output = createWriteStream(destination, { flags: 'wx', mode: 0o600 })
    const completion = finished(output)
    completion.catch(() => {})
    try {
      await once(output, 'open')
      for await (const chunk of chunks) {
        hash.update(chunk)
        if (!output.write(chunk)) await once(output, 'drain')
      }
      output.end()
      await completion
      await chmod(destination, 0o600)
    } catch (cause) {
      output.destroy()
      await completion.catch(() => {})
      throw cause
    }
  }
}

/** Write a recipe-supplied text file into the unpacked release folder, refusing any path that leaves it. */
async function writeArchiveFile(root: string, name: string, text: string): Promise<void> {
  const base = resolve(root)
  const destination = resolve(base, name)
  const offset = relative(base, destination)
  if (offset === '' || offset.startsWith('..') || isAbsolute(offset)) throw new AgentInstallError('install_failed', `The ${name} file leaves the release folder.`)
  await mkdir(dirname(destination), { recursive: true, mode: 0o755 })
  await writeFile(destination, text, { flag: 'wx', mode: 0o644 })
  await chmod(destination, 0o644)
}
