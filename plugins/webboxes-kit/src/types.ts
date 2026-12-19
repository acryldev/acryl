/** The kit's public vocabulary: the calls, what a Blend receives, and the one error type. */

/** The built-in permissions the platform knows today; unknown names are answered false by the platform. */
export const PERMISSIONS = ['box.view', 'box.edit', 'box.deploy', 'box.admin'] as const

/** A built-in permission name, or any other permission name the platform may know later. */
export type Permission = (typeof PERMISSIONS)[number] | (string & {})

/** What `permissions.may` reads the proof from: a fetch Request's `webboxes-person-proof` header, or the header value itself. */
export type PermissionSource = Request | string | null | undefined

export type KitErrorCode =
  /** The platform's rules say no (no rule, not offered, a role too low). */
  | 'refused'
  | 'not_found'
  /** The input does not fit what the operation declares. */
  | 'bad_input'
  /** The box credential was not accepted. */
  | 'unauthorized'
  | 'rate_limited'
  /** The platform, or the other box locally, could not be reached. */
  | 'unavailable'
  /** The other side answered with a failure. */
  | 'failed'
  | 'timeout'
  | 'aborted'

/** Every failure of the kit. `message` is plain words for a developer or a person; `detail` is the platform's own text when that says more. */
export class KitError extends Error {
  readonly code: KitErrorCode
  readonly detail: string | undefined

  constructor(code: KitErrorCode, message: string, detail?: string) {
    super(message)
    this.name = 'KitError'
    this.code = code
    this.detail = detail
  }
}

export type CallOptions = {
  signal?: AbortSignal
  /** Milliseconds before the call gives up. Default 30000. */
  timeoutMs?: number
}

export type AskOptions = CallOptions & {
  /** The same context keeps one conversation with the other box's agent. */
  contextId?: string
  /** How often a task that is still working is looked at again. Default 1000. */
  pollMs?: number
}

export type AgentReply = {
  taskId: string
  state: 'completed' | 'input-required'
  /** What the agent answered (its result, or its question when `state` is input-required). */
  text: string
  contextId: string | undefined
}

/** Who a received operation is made for, as the platform's broker tells the box (FR-008). Locally: the box named `box`, the person `local`. */
export type Caller = {
  org: string
  /** The box that called, absent when a person's own token did. */
  box?: string
  person?: string
  rule?: string
  traceparent?: string
}

export type OperationHandler = (input: unknown, caller: Caller) => unknown | Promise<unknown>

/** An event as the platform delivers it (CloudEvents 1.0). Delivery is at least once: use `id` to ignore a repeat. */
export type CloudEvent = { id: string; type: string; source: string; time: string; data: unknown }

export type EventHandler = (event: CloudEvent) => void | Promise<void>

export type Kit = {
  readonly provider: 'platform' | 'local'
  readonly boxes: {
    /** Calls an operation another box offers. `box` is its id or its name. Resolves the operation's answer. */
    call<Output = unknown>(box: string, operation: string, input?: unknown, options?: CallOptions): Promise<Output>
    /** Answers an operation this box declares in its manifest (served at `/operations/<name>`). Returns a function that stops answering it. */
    offer(operation: string, handler: OperationHandler): () => void
  }
  readonly events: {
    /** Publishes an event this box declares it offers. Resolves how many boxes the platform tried to deliver it to. */
    publish(type: string, data?: unknown, options?: CallOptions): Promise<{ attempted: number }>
    /** Receives an event this box declares it wants (delivered to `/webboxes/events`). Returns a function that stops receiving it. */
    on(type: string, handler: EventHandler): () => void
  }
  readonly agents: {
    /** Sends a message to another box's agent and waits for its answer. */
    ask(box: string, message: string, options?: AskOptions): Promise<AgentReply>
  }
  readonly permissions: {
    /**
     * Asks the platform whether the person behind this request (or proof header value) may do `permission`: `box.view`,
     * `box.edit`, `box.deploy`, `box.admin`. Fails closed: false on no proof, any non-200, a bad body, a network error or the
     * short timeout. Locally, the one local user may do everything (true). Never cache the answer beyond the platform's
     * immediate revocation rule.
     */
    may(source: PermissionSource, permission: Permission): Promise<boolean>
  }
  /** The routes this box serves for the platform: operations, event deliveries (and locally, the agent). Resolves null for any other request. */
  handle(request: Request): Promise<Response | null>
  /** Leaves the local registry. Nothing to do on the platform. */
  close(): Promise<void>
}
