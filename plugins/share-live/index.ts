/**
 * Share live in the app: one owning plugin for a running app's public webboxes.ai address.
 *
 * It owns the key file in the app's home (`share-live.json`, mode 0600), the browser approval request and its poll, the visitor listener
 * (`ctx.sharedApp`) and the tunnel (`@acryldev/share`). Control Center draws this state and calls it through the app's door (the operator
 * route, never a verb); the key is never in a status, a log line or the door's answer. The listener starts only on an explicit share, with
 * the public address as its origin, and the tunnel dials that listener's port, never the app's normal port. Disposal closes the tunnel and
 * the listener; a stopped or offline share starts again with the saved key and no new approval.
 */

import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import {
  type Approval,
  type ApprovalPoll,
  type ApprovalRequest,
  pollApproval,
  requestApproval,
  type ShareApiOptions,
  type Started,
  type Stopped,
  shareAvailable,
  startShare,
  startTunnel,
  stopShare,
  type TunnelOptions,
} from '@acryldev/share'
import type { Context } from '@deepseek-ai/cordis'

export const name = 'share-live'
export const inject = ['appInstance']

/** What a public route can do that its owner should know before sharing: spend the owner's AI key, or act as the owner. */
export type ShareRouteRisk = 'key' | 'owner'

/** One public route, as `sharedApp.describe()` lists it. */
export interface ShareRoute {
  readonly method: string
  readonly path: string
  readonly owner: string
  readonly kind: 'app' | 'support'
  readonly risk?: ShareRouteRisk
}

export type ShareLivePhase =
  | 'off'
  | 'approving'
  | 'starting'
  | 'live'
  | 'offline'
  | 'stopped'
  | 'blocked'
  | 'removed'
  | 'limited'
  | 'tooMany'
  | 'replaced'
  | 'cancelled'
  | 'expired'

/** What Control Center shows; never holds the key, the secret or anything else the person must not read. */
export interface ShareLiveStatus {
  /** The web app has Share live switched on (a 404 from its API means off). */
  readonly available: boolean
  readonly phase: ShareLivePhase
  readonly url?: string
  readonly code?: string
  readonly approveUrl?: string
  /** The app has its own sign-in gate: the shared visitor listener refuses to run beside it. */
  readonly gate: boolean
  /** The web app's own address, for links (for example where shared apps are listed). */
  readonly web: string
  /** Stop closed the tunnel and the visitor listener here, but webboxes.ai did not answer to be told: the address is closed from here. */
  readonly stopUnconfirmed?: boolean
}

/** What becomes public before the first share: the route list and the risk declared on each. */
export interface ShareLiveDescription {
  readonly available: boolean
  readonly gate: boolean
  readonly routes: readonly ShareRoute[]
  readonly web: string
}

/** The slice of `ctx.sharedApp` this plugin uses. */
export interface SharedVisitor {
  describe(): readonly ShareRoute[]
  start(options: { readonly origin: string }): Promise<number>
  stop(): Promise<void>
}

/** The calls to `@acryldev/share` this plugin makes; a test passes stand-ins. */
export interface ShareTransport {
  requestApproval(request: ApprovalRequest, options?: ShareApiOptions): Promise<Approval>
  pollApproval(secret: string, options?: ShareApiOptions): Promise<ApprovalPoll>
  startShare(key: string, options?: ShareApiOptions): Promise<Started>
  stopShare(key: string, options?: ShareApiOptions): Promise<Stopped>
  shareAvailable(options?: ShareApiOptions): Promise<boolean>
  startTunnel(options: TunnelOptions): { stop(): void }
}

export interface ShareLiveDeps {
  /** The app's own home (`appInstance.home`): the key file lives at its root. */
  readonly home: string
  /** The app's name, as the approval page shows it. */
  readonly appName: string
  readonly sharedApp?: SharedVisitor | undefined
  /** Whether the app registered its own sign-in gate (fail closed: the visitor listener refuses to run beside it). */
  readonly hasGate: () => boolean
  readonly transport?: ShareTransport | undefined
  readonly api?: string | undefined
  readonly hub?: string | undefined
  readonly hostname?: () => string
  readonly now?: () => number
  readonly pollMs?: number
  readonly probeMs?: number
}

export interface ShareLiveService {
  status(): Promise<ShareLiveStatus>
  describe(): Promise<ShareLiveDescription>
  start(): Promise<ShareLiveStatus>
  stop(): Promise<ShareLiveStatus>
  cancel(): Promise<ShareLiveStatus>
  dispose(): Promise<void>
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    shareLive: ShareLiveService
  }
}

export interface Config {
  readonly api?: string
  readonly hub?: string
}

const DEFAULT_API = 'https://webboxes.ai'
const DEFAULT_HUB = 'wss://hub.webboxes.ai'
const POLL_MS = 2_000
const PROBE_MS = 5 * 60_000
/** An off answer (a 502 during a deploy, or a stopped switch) is asked again soon, not kept for five minutes. */
const PROBE_OFF_MS = 15_000
/** Stop waits this long for webboxes.ai to be told; the tunnel and the listener close right away either way. */
const STOP_API_MS = 5_000
const KEY_FILE = 'share-live.json'
const KEY_MIN = 32

const defaultTransport: ShareTransport = {
  requestApproval,
  pollApproval,
  startShare,
  stopShare,
  shareAvailable,
  startTunnel,
}

/** The plugin's service: one sharing generation at a time, each operation queued behind the last. */
export class ShareLiveController implements ShareLiveService {
  private readonly deps: ShareLiveDeps
  private readonly transport: ShareTransport
  private readonly api: string
  private readonly hub: string
  private readonly now: () => number
  private readonly pollMs: number
  private readonly probeMs: number
  private readonly keyFile: string
  private phase: ShareLivePhase = 'off'
  private url: string | undefined
  private code: string | undefined
  private approveUrl: string | undefined
  private pendingSecret: string | undefined
  private pendingDeadline = 0
  private keyRead = false
  private keyValue: string | undefined
  private generation = 0
  private queue: Promise<unknown> = Promise.resolve()
  private pollTimer: ReturnType<typeof setTimeout> | undefined
  private tunnel: { stop(): void } | undefined
  private availability: { readonly at: number; readonly value: boolean } | undefined
  private stopUnconfirmed = false
  private disposed = false

  constructor(deps: ShareLiveDeps) {
    this.deps = deps
    this.transport = deps.transport ?? defaultTransport
    this.api = (deps.api ?? DEFAULT_API).replace(/\/+$/u, '')
    this.hub = deps.hub ?? DEFAULT_HUB
    this.now = deps.now ?? Date.now
    this.pollMs = deps.pollMs ?? POLL_MS
    this.probeMs = deps.probeMs ?? PROBE_MS
    this.keyFile = join(deps.home, KEY_FILE)
  }

  status(): Promise<ShareLiveStatus> {
    return this.serialize(async () => {
      if (this.disposed) return this.view(false)
      // A running share never waits on webboxes.ai: a slow or failed switch probe must not hide it or hold up Stop.
      if (this.active()) return this.view(true)
      return this.view(await this.available())
    })
  }

  describe(): Promise<ShareLiveDescription> {
    return this.serialize(async () => ({
      available: this.disposed ? false : this.active() || (await this.available()),
      gate: this.gate(),
      routes: this.deps.sharedApp?.describe() ?? [],
      web: this.api,
    }))
  }

  start(): Promise<ShareLiveStatus> {
    return this.serialize(() => this.begin())
  }

  stop(): Promise<ShareLiveStatus> {
    return this.serialize(() => this.halt())
  }

  cancel(): Promise<ShareLiveStatus> {
    return this.serialize(async () => {
      if (this.disposed) return this.view(false)
      this.generation += 1
      this.clearPoll()
      this.pendingSecret = undefined
      this.pendingDeadline = 0
      this.code = undefined
      this.approveUrl = undefined
      if (this.phase === 'approving') this.phase = 'off'
      return this.view(this.knownAvailable())
    })
  }

  async dispose(): Promise<void> {
    this.disposed = true
    this.generation += 1
    this.clearPoll()
    this.pendingSecret = undefined
    this.pendingDeadline = 0
    this.code = undefined
    this.approveUrl = undefined
    this.stopUnconfirmed = false
    const tunnel = this.tunnel
    this.tunnel = undefined
    tunnel?.stop()
    this.phase = 'off'
    this.url = undefined
    await this.deps.sharedApp?.stop().catch(() => undefined)
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private gate(): boolean {
    try {
      return this.deps.hasGate()
    } catch {
      return true
    }
  }

  private async available(refresh = false): Promise<boolean> {
    const now = this.now()
    const cached = this.availability
    if (
      !refresh &&
      cached !== undefined &&
      now - cached.at < (cached.value ? this.probeMs : Math.min(this.probeMs, PROBE_OFF_MS))
    )
      return cached.value
    let value = false
    try {
      value = await this.transport.shareAvailable({ api: this.api })
    } catch {
      value = false
    }
    this.availability = { at: now, value }
    return value
  }

  /** The last switch answer, without asking webboxes.ai: Stop and Cancel close locally while it does not answer. */
  private knownAvailable(): boolean {
    return this.availability?.value ?? false
  }

  /** Approving, starting, live or offline: an active share stays shown and stoppable whatever the switch probe says. */
  private active(): boolean {
    return (
      this.phase === 'approving' ||
      this.phase === 'starting' ||
      this.phase === 'live' ||
      this.phase === 'offline'
    )
  }

  private view(available: boolean): ShareLiveStatus {
    return {
      available: available || this.active(),
      phase: this.phase,
      gate: this.gate(),
      web: this.api,
      ...(this.url === undefined ? {} : { url: this.url }),
      ...(this.code === undefined ? {} : { code: this.code }),
      ...(this.approveUrl === undefined ? {} : { approveUrl: this.approveUrl }),
      ...(this.stopUnconfirmed ? { stopUnconfirmed: true } : {}),
    }
  }

  private readKey(): string | undefined {
    if (this.keyRead) return this.keyValue
    this.keyRead = true
    try {
      const parsed = JSON.parse(readFileSync(this.keyFile, 'utf8')) as { key?: unknown }
      if (typeof parsed.key === 'string' && parsed.key.length >= KEY_MIN) this.keyValue = parsed.key
    } catch {
      // No key yet, or an unreadable one: the next share asks for approval.
    }
    return this.keyValue
  }

  private saveKey(key: string): void {
    mkdirSync(this.deps.home, { recursive: true, mode: 0o700 })
    const temporary = `${this.keyFile}.${String(process.pid)}.${randomBytes(4).toString('hex')}.tmp`
    writeFileSync(temporary, `${JSON.stringify({ key })}\n`, { mode: 0o600 })
    if (process.platform !== 'win32') chmodSync(temporary, 0o600)
    renameSync(temporary, this.keyFile)
    if (process.platform !== 'win32') chmodSync(this.keyFile, 0o600)
    this.keyValue = key
    this.keyRead = true
  }

  private forgetKey(): void {
    this.keyValue = undefined
    this.keyRead = true
    try {
      rmSync(this.keyFile, { force: true })
    } catch {
      /* nothing to remove */
    }
  }

  private clearPoll(): void {
    if (this.pollTimer !== undefined) clearTimeout(this.pollTimer)
    this.pollTimer = undefined
  }

  private schedulePoll(generation: number): void {
    this.clearPoll()
    this.pollTimer = setTimeout(() => {
      void this.pollOnce(generation)
    }, this.pollMs)
    this.pollTimer.unref?.()
  }

  private async begin(): Promise<ShareLiveStatus> {
    if (this.disposed) return this.view(false)
    if (this.active()) return this.view(true)
    // An explicit start asks webboxes.ai again: a 502 during a deploy must not refuse sharing for five minutes.
    const available = await this.available(true)
    if (!available) return this.view(false)
    if (this.gate()) return this.view(true)
    const shared = this.deps.sharedApp
    if (shared === undefined)
      throw new ShareLiveError(
        'This app cannot be shared live: its server has no visitor listener.',
      )
    const key = this.readKey()
    const generation = ++this.generation
    this.code = undefined
    this.approveUrl = undefined
    this.pendingSecret = undefined
    this.pendingDeadline = 0
    this.stopUnconfirmed = false
    this.clearPoll()
    if (key !== undefined) {
      let started: Started
      try {
        started = await this.transport.startShare(key, { api: this.api })
      } catch (cause) {
        if (this.apiOff(cause)) {
          this.availability = { at: this.now(), value: false }
          return this.view(false)
        }
        throw cause
      }
      if (generation !== this.generation) return this.view(true)
      if (started.status === 'approved') {
        await this.goLive(generation, key, started.url, shared)
        return this.view(true)
      }
      if (started.status === 'blocked') {
        this.phase = 'blocked'
        return this.view(true)
      }
      this.forgetKey()
      this.phase = 'removed'
      this.url = undefined
      return this.view(true)
    }
    this.url = undefined
    let made: Approval
    try {
      made = await this.transport.requestApproval(
        { app: this.deps.appName, computer: (this.deps.hostname ?? hostname)() },
        { api: this.api },
      )
    } catch (cause) {
      if (this.apiOff(cause)) {
        this.availability = { at: this.now(), value: false }
        return this.view(false)
      }
      throw cause
    }
    if (generation !== this.generation) return this.view(true)
    this.phase = 'approving'
    this.code = made.code
    this.approveUrl = made.approveUrl
    this.pendingSecret = made.secret
    this.pendingDeadline = this.now() + made.expiresIn * 1000
    this.schedulePoll(generation)
    return this.view(true)
  }

  private apiOff(cause: unknown): boolean {
    return (
      typeof cause === 'object' && cause !== null && (cause as { status?: unknown }).status === 404
    )
  }

  private async pollOnce(generation: number): Promise<void> {
    if (
      generation !== this.generation ||
      this.phase !== 'approving' ||
      this.pendingSecret === undefined
    )
      return
    if (this.now() > this.pendingDeadline) {
      this.endApproval('expired')
      return
    }
    let answer: ApprovalPoll
    try {
      answer = await this.transport.pollApproval(this.pendingSecret, { api: this.api })
    } catch {
      if (generation === this.generation && this.phase === 'approving')
        this.schedulePoll(generation)
      return
    }
    if (generation !== this.generation || this.phase !== 'approving') return
    if (answer.status === 'pending') {
      this.schedulePoll(generation)
      return
    }
    if (answer.status === 'approved') {
      this.endApproval(undefined)
      this.saveKey(answer.key)
      const shared = this.deps.sharedApp
      if (shared === undefined) {
        this.phase = 'off'
        return
      }
      try {
        await this.goLive(generation, answer.key, answer.url, shared)
      } catch {
        if (generation === this.generation) {
          this.phase = 'off'
          this.url = undefined
        }
      }
      return
    }
    this.endApproval(answer.status)
  }

  private endApproval(phase: ShareLivePhase | undefined): void {
    this.clearPoll()
    this.pendingSecret = undefined
    this.pendingDeadline = 0
    this.code = undefined
    this.approveUrl = undefined
    if (phase !== undefined) this.phase = phase
  }

  private async goLive(
    generation: number,
    key: string,
    url: string,
    shared: SharedVisitor,
  ): Promise<void> {
    this.phase = 'starting'
    this.url = url
    let port: number
    try {
      port = await shared.start({ origin: url })
    } catch (cause) {
      if (generation === this.generation) {
        this.phase = 'off'
        this.url = undefined
      }
      // The app has its own sign-in gate: the listener refuses to run beside it; the status's gate flag says so in plain words.
      if (/nodeServer\.gate/u.test(cause instanceof Error ? cause.message : String(cause))) return
      throw new ShareLiveError('Sharing could not start. Try again.')
    }
    if (generation !== this.generation) {
      await shared.stop().catch(() => undefined)
      return
    }
    let tunnel: { stop(): void }
    try {
      tunnel = this.transport.startTunnel({
        hub: this.hub,
        key,
        port,
        address: '127.0.0.1',
        onState: (state) => {
          if (generation !== this.generation) return
          if (state === 'online') this.phase = 'live'
          else if (this.phase === 'live' || this.phase === 'starting') this.phase = 'offline'
        },
        onEnd: (reason) => {
          if (generation !== this.generation) return
          // In the queue, so the listener stop finishes before a Start waiting behind it starts the listener again.
          void this.serialize(() => this.ended(generation, reason))
        },
      })
    } catch (cause) {
      await shared.stop().catch(() => undefined)
      if (generation === this.generation) {
        this.phase = 'off'
        this.url = undefined
      }
      throw cause
    }
    this.tunnel = tunnel
  }

  private async ended(generation: number, reason: string): Promise<void> {
    if (generation !== this.generation) return
    this.tunnel = undefined
    this.stopUnconfirmed = false
    if (reason === 'stopped') this.phase = 'stopped'
    else if (reason === 'blocked') this.phase = 'blocked'
    else if (reason === 'removed') {
      this.forgetKey()
      this.phase = 'removed'
    } else if (reason === 'over') this.phase = 'limited'
    else if (reason === 'apps') this.phase = 'tooMany'
    else if (reason === 'replaced') this.phase = 'replaced'
    else this.phase = 'off'
    await this.deps.sharedApp?.stop().catch(() => undefined)
  }

  private async halt(): Promise<ShareLiveStatus> {
    if (this.disposed) return this.view(false)
    const generation = ++this.generation
    this.clearPoll()
    this.pendingSecret = undefined
    this.pendingDeadline = 0
    this.code = undefined
    this.approveUrl = undefined
    const tunnel = this.tunnel
    this.tunnel = undefined
    tunnel?.stop()
    const hadShare = this.phase === 'live' || this.phase === 'offline' || this.phase === 'starting'
    const approving = this.phase === 'approving'
    const key = this.readKey()
    const shared = this.deps.sharedApp
    let told = true
    if (hadShare) {
      // Local first: the visitor listener closes here whether or not webboxes.ai answers.
      const local = shared === undefined ? Promise.resolve() : shared.stop().catch(() => undefined)
      const remote =
        key === undefined
          ? Promise.resolve(false)
          : this.transport.stopShare(key, { api: this.api, timeoutMs: STOP_API_MS }).then(
              () => true,
              () => false,
            )
      const [, answered] = await Promise.all([local, remote])
      told = answered
    }
    if (generation !== this.generation) return this.view(this.knownAvailable())
    this.stopUnconfirmed = hadShare && !told
    if (hadShare) this.phase = 'stopped'
    else if (approving || this.phase === 'starting') this.phase = 'off'
    return this.view(this.knownAvailable())
  }
}

export class ShareLiveError extends Error {}

/** Mount the plugin: one effect owns the sharing generation and releases it when the plugin or the app unloads. */
export function apply(ctx: Context, config: Config = {}): void {
  const instance = ctx.get('appInstance') as unknown as
    | { readonly home: string; readonly name: string }
    | undefined
  if (instance === undefined)
    throw new Error('@acryldev/share-live: the appInstance service is not there')
  const shared = (): SharedVisitor | undefined => {
    const service = ctx.get('sharedApp') as unknown as Partial<SharedVisitor> | undefined
    if (
      service === undefined ||
      typeof service.describe !== 'function' ||
      typeof service.start !== 'function' ||
      typeof service.stop !== 'function'
    )
      return undefined
    return service as SharedVisitor
  }
  const node = (): { hasAppGate?: () => boolean } | undefined =>
    ctx.get('nodeServer') as unknown as { hasAppGate?: () => boolean } | undefined
  const controller = new ShareLiveController({
    home: instance.home,
    appName: instance.name,
    get sharedApp() {
      return shared()
    },
    hasGate: () => node()?.hasAppGate?.() === true,
    ...(config.api === undefined ? {} : { api: config.api }),
    ...(config.hub === undefined ? {} : { hub: config.hub }),
  })
  ctx.effect(() => () => controller.dispose(), '@acryldev/share-live: sharing')
  ctx.provide('shareLive', controller)
}
