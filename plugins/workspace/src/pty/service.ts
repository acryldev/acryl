/** Host-owned ACRYL Workspace PTY sessions. UI observes; this module owns lifetime. */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { statSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, isAbsolute, join } from 'node:path'
import type { AgentId, WorkspacePtyCommandId, WorkspacePtyListEntry, WorkspacePtyStatus, WorkspacePtyView } from './contract.ts'
import type { AgentActivationPort } from '../agents/activation.ts'
import { describeInstall } from '../agents/install-recipe.ts'
import { knownAgent } from '../agents/known-agents.ts'
import { STATUS_ENV, statusHookArgs } from '../agents/status/claude-hooks.ts'
import { MAX_PTY_COLS, MAX_PTY_ROWS, isWorkspacePtyCommandId } from './contract.ts'
import { Scrollback, type Replay } from './scrollback.ts'
import { ScreenModel } from './screen-model.ts'

const KILL_GRACE_MS = 1_000
const DEFAULT_COLS = 120
const DEFAULT_ROWS = 40

const PROBE_TIMEOUT_MS = 3_000

/** What `shell args` printed on stdout, or `undefined` when it failed, timed out or could not start. Never blocks the event loop. */
function probe(shell: string, args: readonly string[], env: NodeJS.ProcessEnv): Promise<string | undefined> {
  return new Promise((resolve) => {
    let out = ''
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(shell, args, { env, stdio: ['ignore', 'pipe', 'ignore'], timeout: PROBE_TIMEOUT_MS, windowsHide: true })
    } catch {
      resolve(undefined)
      return
    }
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => { out += chunk })
    child.on('error', () => { resolve(undefined) })
    child.on('close', (code) => { resolve(code === 0 ? out : undefined) })
  })
}

async function lookUpSpawnDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Promise<readonly string[]> {
  const dirs: string[] = []
  const add = (raw: string | undefined): void => {
    if (raw === undefined) return
    for (const dir of raw.split(platform === 'win32' ? ';' : ':')) {
      if (dir.length > 0 && !dirs.includes(dir)) dirs.push(dir)
    }
  }
  add(env.PATH)
  const shell = env.SHELL ?? (platform === 'win32' ? env.ComSpec ?? 'cmd.exe' : '/bin/sh')
  const probes = platform === 'win32'
    ? [['/d', '/s', '/c', 'echo %PATH%']]
    : [['-lic', 'echo $PATH'], ['-lc', 'echo $PATH']]
  for (const args of probes) {
    const out = await probe(shell, args, env)
    // Log-in shell not available: keep the env PATH we already have.
    if (out === undefined) continue
    add(out.trimEnd())
    if (dirs.length > 0) break
  }
  return Object.freeze(dirs)
}

/** One lookup per shell, home and PATH for the life of the process, so a reload of the plugin does not ask the shell again. */
const spawnDirsCache = new Map<string, Promise<readonly string[]>>()

/**
 * A Finder-launched macOS app gets a minimal PATH (`/usr/bin:/bin:…`), so a
 * bare agent name such as `claude` fails to spawn even when it is installed.
 * Resolve bare commands to an absolute executable by merging `env.PATH` with
 * the user's login-shell PATH. The login shell is asked asynchronously (an
 * interactive zsh takes about a second, which must not stall the Host), once
 * per shell, home and PATH; callers wait for the answer.
 */
export function workspacePtySpawnDirs(env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Promise<readonly string[]> {
  const key = [platform, env.SHELL ?? env.ComSpec ?? '', env.HOME ?? env.USERPROFILE ?? '', env.PATH ?? ''].join('\0')
  let dirs = spawnDirsCache.get(key)
  if (dirs === undefined) {
    dirs = lookUpSpawnDirs(env, platform)
    spawnDirsCache.set(key, dirs)
  }
  return dirs
}

/**
 * Return an absolute executable path for `command`, or `undefined` when none of
 * `dirs` contains an executable `command`. Absolute/relative paths pass through.
 */
export function resolveWorkspacePtyCommand(
  command: string,
  dirs: readonly string[],
  platform: NodeJS.Platform,
): string | undefined {
  if (isAbsolute(command) || command.includes('/') || command.includes('\\')) return command
  // Windows runs only these; npm also puts an extensionless shell shim (`pi`) beside `pi.cmd`, and spawning that fails.
  const runnable = ['.exe', '.cmd', '.bat', '.com']
  const names = platform !== 'win32'
    ? [command]
    : runnable.includes(extname(command).toLowerCase()) ? [command] : runnable.map((ext) => `${command}${ext}`)
  for (const dir of dirs) {
    for (const name of names) {
      try {
        const candidate = join(dir, name)
        const stat = statSync(candidate)
        if (stat.isFile() && (platform === 'win32' || (stat.mode & 0o111) !== 0)) return candidate
      } catch {
        // Not present here; keep searching.
      }
    }
  }
  return undefined
}

/** The spawn cwd: process.cwd() when it exists, else the user's home directory. */
function defaultSpawnCwd(): string {
  try {
    if (statSync(process.cwd()).isDirectory()) return process.cwd()
  } catch {
    // Fall through to the home directory.
  }
  return homedir()
}

export interface WorkspacePtyProcess {
  onData(listener: (data: string) => void): { dispose(): void }
  onExit(listener: (event: { exitCode: number; signal?: number }) => void): { dispose(): void }
  write(data: string): void
  resize(cols: number, rows: number): void
  kill(signal?: string): void
}

/** PTY spawn injected so unit tests never launch a real process. */
export type WorkspacePtySpawn = (
  command: string,
  args: readonly string[],
  options: {
    readonly cwd: string
    readonly env: NodeJS.ProcessEnv
    readonly name: string
    readonly cols: number
    readonly rows: number
  },
) => WorkspacePtyProcess

export interface WorkspacePtySpawnPlan {
  readonly command: string
  readonly args: readonly string[]
  /** Added to the terminal's environment for this launch. */
  readonly env?: Readonly<Record<string, string>>
  /** The agent reports its state through hooks of this kind; the registry adds the reporting when it can. */
  readonly statusHooks?: 'claude'
}

/** Says what an agent id runs: the user's settings for a known agent, or a custom agent's definition. */
export interface AgentResolver {
  resolve(id: string): WorkspacePtySpawnPlan | undefined
}

/** What an agent started in a folder is given beyond its own launch: the shared workspace context (spec 043), or nothing. */
export interface LaunchContextProvider {
  launchFor(agentId: string, cwd: string): { readonly args: readonly string[], readonly env: Readonly<Record<string, string>> } | undefined
}

export interface WorkspacePtyRegistryOptions {
  readonly agents?: AgentResolver
  /** What a known agent gets before it starts: instruction pointers, its MCP config and box model settings. */
  readonly activation?: AgentActivationPort
  /** Looked up at each agent start, so the context is the workspace's as it is then. */
  readonly launchContext?: LaunchContextProvider
  /** Where agents report their state, and the secret they present. Without it no reporting is added. */
  readonly agentStatus?: { readonly url: string; readonly token: string }
  /** Starts a real process behind a terminal. Injected: the policy here never loads a native module. */
  readonly spawn: WorkspacePtySpawn
  readonly env?: NodeJS.ProcessEnv
  readonly cwd?: string
  readonly platform?: NodeJS.Platform
  readonly createId?: () => string
}

interface LiveSession {
  readonly id: string
  /** What runs in it ('shell' or an agent's id) and when it started: the box's terminal list (WebBoxes spec 039) names them. */
  readonly commandId: string
  readonly startedAt: number
  readonly process: WorkspacePtyProcess
  readonly subscriptions: readonly { dispose(): void }[]
  status: WorkspacePtyStatus
  readonly scrollback: Scrollback
  readonly screen: ScreenModel
  /** The terminal's current size, applied to the process and the screen. */
  size: { readonly cols: number; readonly rows: number }
  /** The size each driving view last asked for; the terminal fits the smallest of them. */
  readonly views: Map<string, { readonly cols: number; readonly rows: number }>
  readonly listeners: Set<(event: WorkspacePtyEvent) => void>
  exitCode: number | null
  error: string | null
}

/** What a live subscriber to one session is told. */
export type WorkspacePtyEvent =
  | { readonly kind: 'data'; readonly data: string; readonly cursor: number }
  | { readonly kind: 'exit'; readonly exitCode: number | null; readonly error: string | null }

/**
 * Resolve argv for one allowlisted workspace command.
 * @param commandId - catalog id from the tab.
 * @param platform - Host process.platform.
 * @param env - environment used to pick SHELL / ComSpec.
 */
export function planWorkspacePtyCommand(
  commandId: WorkspacePtyCommandId,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): WorkspacePtySpawnPlan {
  if (commandId === 'shell') {
    if (platform === 'win32') {
      return { command: env.ComSpec ?? 'cmd.exe', args: [] }
    }
    return { command: env.SHELL ?? '/bin/sh', args: [] }
  }
  return { command: commandId, args: [] }
}

/**
 * The environment a terminal process starts with: a real terminal type, true color, and a UTF-8 locale
 * (an app launched from Finder has none, which makes shells and TUIs draw wrong glyphs).
 */
export function terminalEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const locale = env.LC_ALL ?? env.LC_CTYPE ?? env.LANG
  return {
    ...env,
    TERM: env.TERM ?? 'xterm-256color',
    COLORTERM: env.COLORTERM ?? 'truecolor',
    TERM_PROGRAM: 'ACRYL',
    ...(locale === undefined || !/utf-?8/i.test(locale) ? { LANG: 'en_US.UTF-8' } : {}),
  }
}

function isExistingAbsoluteDirectory(path: string): boolean {
  if (path.length === 0 || path.includes('\0') || !isAbsolute(path)) return false
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

/** Table of live native PTY sessions for one ACRYL Workspace Host fiber. */
export class WorkspacePtyRegistry {
  private readonly sessions = new Map<string, LiveSession>()
  private readonly spawnImpl: WorkspacePtySpawn
  private readonly env: NodeJS.ProcessEnv
  private readonly cwd: string
  private readonly platform: NodeJS.Platform
  private readonly createId: () => string
  /** The search path for bare commands; the login shell's answer arrives after the registry is built (see {@link workspacePtySpawnDirs}). */
  private readonly spawnDirs: Promise<readonly string[]>
  private readonly agents: AgentResolver | undefined
  private readonly activation: AgentActivationPort | undefined
  private readonly agentStatus: { readonly url: string; readonly token: string } | undefined
  private readonly launchContext: LaunchContextProvider | undefined
  /** Set by {@link disposeAll}: a start still waiting for the search path then spawns nothing. */
  private disposed = false

  constructor(options: WorkspacePtyRegistryOptions) {
    this.spawnImpl = options.spawn
    this.env = options.env ?? process.env
    this.cwd = options.cwd ?? defaultSpawnCwd()
    this.platform = options.platform ?? process.platform
    this.createId = options.createId ?? (() => `pty_${randomUUID()}`)
    this.spawnDirs = workspacePtySpawnDirs(this.env, this.platform)
    this.agents = options.agents
    this.activation = options.activation
    this.agentStatus = options.agentStatus
    this.launchContext = options.launchContext
  }

  /**
   * Start one allowlisted command inside a real terminal.
   * @param commandId - catalog id from the Terminal/agent tab.
   * @param cwd - optional working directory (a worktree); must be an existing absolute directory.
   */
  async start(commandId: AgentId, cwd?: string, size?: { readonly cols: number; readonly rows: number }): Promise<WorkspacePtyView> {
    // The terminal is planned here; any other id is an agent, and the resolver (when there is one) knows the user's settings.
    const known = isWorkspacePtyCommandId(commandId) ? knownAgent(commandId) : undefined
    const agentPlan: WorkspacePtySpawnPlan | undefined = commandId === 'shell'
      ? undefined
      : this.agents?.resolve(commandId) ?? (known === undefined ? undefined : { command: known.command, args: [] })
    if (commandId !== 'shell' && agentPlan === undefined) {
      throw new Error('@acryldev/workspace: unknown workspace PTY command')
    }
    if (cwd !== undefined && !isExistingAbsoluteDirectory(cwd)) {
      throw new Error('@acryldev/workspace: workspace PTY cwd must be an existing absolute directory')
    }
    const cols = size?.cols ?? DEFAULT_COLS
    const rows = size?.rows ?? DEFAULT_ROWS
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || cols > MAX_PTY_COLS || rows < 1 || rows > MAX_PTY_ROWS) {
      throw new Error('@acryldev/workspace: workspace PTY size is out of range')
    }
    const plan: WorkspacePtySpawnPlan = agentPlan ?? planWorkspacePtyCommand('shell', this.platform, this.env)
    const dirs = await this.spawnDirs
    if (this.disposed) throw new Error('@acryldev/workspace: workspace PTY registry is disposed')
    const id = this.createId()
    let process: WorkspacePtyProcess
    try {
      const resolved = resolveWorkspacePtyCommand(plan.command, dirs, this.platform)
      if (resolved === undefined && !plan.command.includes('/') && !plan.command.includes('\\')) {
        const install = known?.install
        throw new Error(`workspace PTY command not found in PATH: ${plan.command}${install === undefined ? '' : ` - install it with: ${describeInstall(install)}`}`)
      }
      // An agent that reports through hooks gets the reporting launch settings and the terminal's own credentials.
      const reporting = plan.statusHooks !== undefined && this.agentStatus !== undefined
      // In a Shared Context workspace an agent also gets the workspace's context, in its own way; the shell gets nothing.
      const shared = commandId === 'shell' ? undefined : this.launchContext?.launchFor(commandId, cwd ?? this.cwd)
      // A known agent gets its instruction pointers, MCP configuration and box model settings before it starts.
      const activated = commandId === 'shell' ? undefined : await this.activation?.activate(commandId, cwd ?? this.cwd)
      const args = [...(reporting && plan.statusHooks !== undefined ? statusHookArgs(plan.statusHooks) : []), ...(shared?.args ?? []), ...(activated?.args ?? []), ...plan.args]
      const reportingEnv = reporting && this.agentStatus !== undefined
        ? { [STATUS_ENV.terminal]: id, [STATUS_ENV.url]: this.agentStatus.url, [STATUS_ENV.token]: this.agentStatus.token }
        : {}
      process = this.spawnImpl(resolved ?? plan.command, args, {
        cwd: cwd ?? this.cwd,
        env: { ...terminalEnvironment(this.env), ...plan.env, ...shared?.env, ...activated?.env, ...reportingEnv },
        name: 'xterm-256color',
        cols,
        rows,
      })
    } catch (cause) {
      throw new Error(
        `@acryldev/workspace: workspace PTY spawn failed: ${cause instanceof Error ? cause.message : String(cause)}`,
      )
    }
    const subscriptions: { dispose(): void }[] = []
    const session: LiveSession = {
      id,
      commandId,
      startedAt: Date.now(),
      process,
      subscriptions,
      status: 'running',
      scrollback: new Scrollback(),
      screen: new ScreenModel(cols, rows),
      size: { cols, rows },
      views: new Map(),
      listeners: new Set(),
      exitCode: null,
      error: null,
    }
    subscriptions.push(process.onData((chunk) => {
      session.scrollback.append(chunk)
      session.screen.write(chunk, session.scrollback.cursor)
      const event: WorkspacePtyEvent = { kind: 'data', data: chunk, cursor: session.scrollback.cursor }
      for (const listener of [...session.listeners]) listener(event)
    }))
    subscriptions.push(process.onExit(({ exitCode, signal }) => {
      session.status = 'exited'
      session.exitCode = exitCode
      if (session.error === null && signal !== undefined && signal !== 0) {
        session.error = `signal ${String(signal)}`
      }
      const event: WorkspacePtyEvent = { kind: 'exit', exitCode: session.exitCode, error: session.error }
      for (const listener of [...session.listeners]) listener(event)
    }))
    this.sessions.set(id, session)
    return this.view(session)
  }

  /** Every terminal this Host runs, oldest first: in a shared box every attached page shows them (WebBoxes spec 039). */
  list(): readonly WorkspacePtyListEntry[] {
    return [...this.sessions.values()]
      .map(session => ({ id: session.id, commandId: session.commandId, status: session.status, startedAt: session.startedAt }))
      .sort((a, b) => a.startedAt - b.startedAt)
  }

  /** True when a live terminal has this id. */
  has(id: string): boolean {
    return this.sessions.has(id)
  }

  /** True when `command` is an absolute executable file or a program on the search path. */
  async canRun(command: string): Promise<boolean> {
    if (isAbsolute(command)) {
      try {
        const info = statSync(command)
        return info.isFile() && (this.platform === 'win32' || (info.mode & 0o111) !== 0)
      } catch {
        return false
      }
    }
    return resolveWorkspacePtyCommand(command, await this.spawnDirs, this.platform) !== undefined
  }

  /** Write exact terminal input bytes. */
  write(id: string, data: string): void {
    const session = this.require(id)
    if (session.status !== 'running') {
      throw new Error('@acryldev/workspace: workspace PTY is not running')
    }
    session.process.write(data)
  }

  /** Resize one live terminal directly (the HTTP resize route); active stream views do not constrain it. */
  resize(id: string, cols: number, rows: number): void {
    const session = this.require(id)
    if (session.status !== 'running') return
    this.applySize(session, { cols, rows })
  }

  /** Resize one live terminal from one driving view: the terminal fits the smallest size any driving view asks for. */
  resizeView(id: string, view: string, cols: number, rows: number): void {
    const session = this.require(id)
    if (session.status !== 'running') return
    const previous = session.views.get(view)
    if (previous?.cols === cols && previous.rows === rows) return
    session.views.set(view, { cols, rows })
    this.applySize(session, this.effectiveSize(session))
  }

  /** A driving view left: the terminal grows back to the smallest size among the driving views that remain. */
  releaseView(id: string, view: string): void {
    const session = this.sessions.get(id)
    if (session === undefined || !session.views.delete(view)) return
    if (session.status !== 'running' || session.views.size === 0) return
    this.applySize(session, this.effectiveSize(session))
  }

  private effectiveSize(session: LiveSession): { readonly cols: number; readonly rows: number } {
    if (session.views.size === 0) return session.size
    let cols = Number.POSITIVE_INFINITY
    let rows = Number.POSITIVE_INFINITY
    for (const size of session.views.values()) {
      cols = Math.min(cols, size.cols)
      rows = Math.min(rows, size.rows)
    }
    return { cols, rows }
  }

  private applySize(session: LiveSession, size: { readonly cols: number; readonly rows: number }): void {
    if (session.size.cols === size.cols && session.size.rows === size.rows) return
    session.size = size
    session.process.resize(size.cols, size.rows)
    session.screen.resize(size.cols, size.rows)
  }

  /**
   * Follow one session live. `replay` is what the subscriber has not seen yet (from `since`, or the kept
   * tail when it missed more than is kept); everything after it arrives through `listener`, in order,
   * with nothing lost or repeated in between.
   * @param since - the cursor the subscriber already reached, 0 for a first attach.
   */
  subscribe(id: string, since: number, listener: (event: WorkspacePtyEvent) => void): {
    readonly replay: Replay
    readonly status: WorkspacePtyStatus
    readonly exitCode: number | null
    readonly error: string | null
    dispose(): void
  } {
    const session = this.require(id)
    session.listeners.add(listener)
    return {
      replay: this.replayFor(session, since),
      status: session.status,
      exitCode: session.exitCode,
      error: session.error,
      dispose: () => { session.listeners.delete(listener) },
    }
  }

  /**
   * A subscriber that can resume from its cursor gets just what it missed. Any other (first attach,
   * reload, a gap larger than the kept tail) gets the screen as it is now, then what was written since.
   */
  private replayFor(session: LiveSession, since: number): Replay {
    if (since > 0) {
      const direct = session.scrollback.replay(since)
      if (!direct.replace) return direct
    }
    const { screen, cursor } = session.screen.snapshot()
    const tail = session.scrollback.replay(cursor)
    return tail.replace
      ? tail
      : { data: screen + tail.data, cursor: tail.cursor, replace: true }
  }

  /** Snapshot one session for the renderer. */
  read(id: string): WorkspacePtyView {
    return this.view(this.require(id))
  }

  /** Stop one session. Idempotent. */
  async close(id: string): Promise<void> {
    const session = this.sessions.get(id)
    if (session === undefined) return
    await stopPty(session)
    for (const subscription of session.subscriptions) subscription.dispose()
    session.screen.dispose()
    this.sessions.delete(id)
  }

  /** Stop every session owned by this fiber. */
  async disposeAll(): Promise<void> {
    this.disposed = true
    const ids = [...this.sessions.keys()]
    await Promise.all(ids.map(async id => this.close(id)))
  }

  private require(id: string): LiveSession {
    const session = this.sessions.get(id)
    if (session === undefined) {
      throw new Error('@acryldev/workspace: unknown workspace PTY session')
    }
    return session
  }

  private view(session: LiveSession): WorkspacePtyView {
    return {
      id: session.id,
      status: session.status,
      output: session.scrollback.replay(0).data,
      exitCode: session.exitCode,
      error: session.error,
    }
  }
}

async function stopPty(session: LiveSession): Promise<void> {
  if (session.status !== 'running') return
  await new Promise<void>((resolve) => {
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      exitSubscription.dispose()
      resolve()
    }
    const exitSubscription = session.process.onExit(finish)
    const timer = setTimeout(() => {
      try {
        session.process.kill('SIGKILL')
      } catch {
        // The PTY may have exited between the status check and timeout.
      }
      finish()
    }, KILL_GRACE_MS)
    timer.unref?.()
    try {
      session.process.kill()
    } catch {
      finish()
    }
  })
}
