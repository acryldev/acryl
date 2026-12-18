import type { Context } from '@deepseek-ai/cordis'
import { installModelSelection, type Agent, type AgentHandle, type AssistantStreamFrame, type ModelSelectionRef } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, type SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-session-persistence'

export type { AssistantStreamFrame }
import type {
  AcrylSessionAttachment,
  AcrylSessionSnapshot,
  AcrylSessionSubscription,
  AcrylToolProjection,
  AcrylTranscriptItem,
} from '@acryldev/control'

export interface AcrylSessionBridgeOptions {
  readonly profile: string
  readonly generationId: string
  readonly attachment: AcrylSessionAttachment
  readonly cwd: string
}

export interface AcrylSessionEventSubscription {
  dispose(): Promise<void>
}

export interface AcrylSessionBridge {
  open(resumeSessionId?: string): Promise<string>
  snapshot(sessionId: string): Promise<AcrylSessionSnapshot>
  /** The full durable event log for one session — the surface's replay/seed source. */
  events(sessionId: string): readonly SessionEvent[]
  subscribe(
    sessionId: string,
    listener: (snapshot: AcrylSessionSnapshot) => void,
    onError?: (error: Error) => void,
  ): Promise<AcrylSessionSubscription>
  /** Live durable-log events for one active session (streaming presentation seam). */
  subscribeEvents(
    sessionId: string,
    listener: (event: SessionEvent) => void,
  ): Promise<AcrylSessionEventSubscription>
  /**
   * Process-local live assistant-stream frames (start/chunk/end) for one
   * active session. Session format v2 no longer persists per-token
   * `assistant/chunk` events in the durable log — `agent/assistant-stream`
   * is the intentionally process-local replacement for in-progress-typing
   * presentation; the durable `assistant/message`/`assistant/attempt`
   * settlement (delivered via `subscribeEvents`) carries the same stream
   * for replay once the attempt settles.
   */
  subscribeAssistantStream(
    sessionId: string,
    listener: (frame: AssistantStreamFrame) => void,
  ): Promise<AcrylSessionEventSubscription>
  submitPrompt(input: { readonly sessionId: string; readonly text: string }): Promise<void>
  /**
   * Switch an already-open session's live model. `agentOptions.provider`/`model`
   * are a one-time construction input to `ctx.agents.create` — not a live
   * setting — so this is the only thing that changes what a running session
   * sends its next request to (`ModelSelectionRef` installed on the agent's
   * own scoped context via `installModelSelection`, per-step prompt assembly
   * reads it fresh).
   */
  selectModel(input: { readonly sessionId: string; readonly provider: string; readonly model: string }): Promise<void>
  cancel(sessionId: string): Promise<void>
  /**
   * Close the active Agent handle of one session without waiting for its turn to finish: a running turn is aborted with cause `disposed`
   * (DSH writes the aborted `turn/end`), the session is flushed and its writer lock released. A cold or already closed session is a no-op.
   * The bridge stays usable: `open(sessionId)` resumes the same session afterwards.
   */
  close(sessionId: string): Promise<void>
  dispose(): Promise<void>
}

function contentText(content: readonly { readonly type: string; readonly text?: string }[]): string {
  return content
    .filter((block): block is { readonly type: 'text'; readonly text: string } => {
      return block.type === 'text' && typeof block.text === 'string'
    })
    .map(block => block.text)
    .join('')
}

function transcript(events: readonly SessionEvent[]): readonly AcrylTranscriptItem[] {
  const items: AcrylTranscriptItem[] = []
  for (const event of events) {
    if (event.type === 'user/message' && event.data.source.kind === 'user') {
      const text = contentText(event.data.content)
      if (text !== '') items.push(Object.freeze({ id: `event-${event.seq}`, author: 'user', text }))
    }
    if (event.type === 'assistant/message') {
      const text = contentText(event.data.message.content)
      if (text !== '') items.push(Object.freeze({ id: `event-${event.seq}`, author: 'assistant', text }))
    }
  }
  return Object.freeze(items)
}

function tools(events: readonly SessionEvent[]): readonly AcrylToolProjection[] {
  const current = new Map<string, AcrylToolProjection>()
  for (const event of events) {
    if (event.type === 'tool/call') {
      current.set(event.data.callId, Object.freeze({
        callId: event.data.callId,
        name: event.data.name,
        status: 'running',
      }))
    }
    if (event.type === 'tool/result') {
      const callId = event.data.message.source.callId
      const existing = current.get(callId)
      if (existing !== undefined) {
        current.set(callId, Object.freeze({ ...existing, status: 'succeeded' }))
      }
    }
  }
  return Object.freeze([...current.values()])
}

function status(agent: Agent): AcrylSessionSnapshot['agentStatus'] {
  return agent.status === 'running' ? 'running' : 'idle'
}

/**
 * Runtime-owned adapter over one native DSH agent/session. It creates or resumes
 * the native agent and derives every presentation value from its durable log.
 */
export function createAcrylSessionBridge(
  ctx: Context,
  options: AcrylSessionBridgeOptions,
): AcrylSessionBridge {
  const handles = new Map<string, AgentHandle>()
  const modelSelections = new Map<string, ModelSelectionRef>()
  const modelSelectionDisposers = new Map<string, () => void>()
  const subscribers = new Map<string, Set<(snapshot: AcrylSessionSnapshot) => void>>()
  const eventListeners = new Map<string, Set<(event: SessionEvent) => void>>()
  const assistantStreamListeners = new Map<string, Set<(frame: AssistantStreamFrame) => void>>()
  let disposed = false

  const notify = (sessionId: string): void => {
    const listeners = subscribers.get(sessionId)
    if (listeners === undefined) return
    void snapshot(sessionId).then((next) => {
      for (const listener of listeners) {
        try {
          listener(next)
        } catch {
          // A presentation listener cannot disrupt durable session delivery.
        }
      }
    })
  }
  const offSessionEvent = ctx.on('session/event', (session, event) => {
    if (!handles.has(session.id)) return
    notify(session.id)
    const listeners = eventListeners.get(session.id)
    if (listeners === undefined) return
    for (const listener of listeners) {
      try {
        listener(event)
      } catch {
        // A presentation listener cannot disrupt durable session delivery.
      }
    }
  })
  // `agent/assistant-stream` is process-local and dispatched per-agent by
  // `@deepseek-ai/dsh-scope`; `{ global: true }` receives every agent's
  // frames and this bridge filters to the sessions it owns, matching the
  // pattern `dsh-api-session-controller`'s own history/follow code uses for
  // the same event.
  const offAssistantStream = ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (!handles.has(agent.session.id)) return
    const listeners = assistantStreamListeners.get(agent.session.id)
    if (listeners === undefined) return
    for (const listener of listeners) {
      try {
        listener(frame)
      } catch {
        // A presentation listener cannot disrupt durable session delivery.
      }
    }
  }, { global: true })
  // The agent's idle/running transition is not a durable event: a turn's last event is written while the agent is still running, and the
  // return to idle follows with nothing logged, so a subscriber refreshed only on events kept showing "running" after every turn.
  const offAgentStatus = ctx.on('agent/status', ({ agent }) => {
    if (handles.has(agent.session.id)) notify(agent.session.id)
  }, { global: true })

  const snapshot = async (sessionId: string): Promise<AcrylSessionSnapshot> => {
    const agent = agentFor(sessionId)
    return Object.freeze({
      profile: options.profile,
      generationId: options.generationId,
      attachment: options.attachment,
      sessionId: agent.id,
      agentStatus: status(agent),
      transcript: transcript(agent.session.snapshotEvents()),
      tools: tools(agent.session.snapshotEvents()),
    })
  }

  const agentFor = (sessionId: string): Agent => {
    if (disposed) throw new Error('ACRYL session bridge is disposed')
    const handle = handles.get(sessionId)
    if (handle === undefined) throw new Error(`ACRYL session ${sessionId} is not active`)
    return handle.agent
  }

  return Object.freeze({
    async open(resumeSessionId?: string): Promise<string> {
      if (disposed) throw new Error('ACRYL session bridge is disposed')
      if (handles.size !== 0) throw new Error('ACRYL session bridge already has an active session')
      const defaultModel = ctx.get('agentDefaultModel')
      if (defaultModel === undefined) throw new Error('ACRYL profile has no default agent model')
      const selection = defaultModel.currentSelection()
      const handle = resumeSessionId === undefined
        ? await ctx.agents.create({
            sessionId: SessionId(`acryl-session-${crypto.randomUUID()}`),
            meta: { cwd: options.cwd },
            agentOptions: { provider: selection.provider, model: selection.model },
          })
        : await ctx.agents.resume({
            resumeSessionId: SessionId(resumeSessionId),
            agentOptions: { provider: selection.provider, model: selection.model },
          })
      handles.set(handle.agent.id, handle)
      const ref: ModelSelectionRef = { current: undefined, assembled: undefined }
      modelSelectionDisposers.set(handle.agent.id, installModelSelection(handle.agent.ctx, ref))
      modelSelections.set(handle.agent.id, ref)
      return handle.agent.id
    },
    snapshot,
    events(sessionId: string): readonly SessionEvent[] {
      return agentFor(sessionId).session.snapshotEvents()
    },
    async subscribe(
      sessionId: string,
      listener: (snapshot: AcrylSessionSnapshot) => void,
      _onError?: (error: Error) => void,
    ): Promise<AcrylSessionSubscription> {
      agentFor(sessionId)
      const listeners = subscribers.get(sessionId) ?? new Set()
      subscribers.set(sessionId, listeners)
      listeners.add(listener)
      try {
        listener(await snapshot(sessionId))
      } catch {
        // Presentation listeners cannot disrupt durable session delivery.
      }
      let active = true
      return Object.freeze({
        whenError(): Promise<Error> { return new Promise<Error>(() => {}) },
        async dispose(): Promise<void> {
          if (!active) return
          active = false
          listeners.delete(listener)
          if (listeners.size === 0) subscribers.delete(sessionId)
        },
      })
    },
    async subscribeEvents(
      sessionId: string,
      listener: (event: SessionEvent) => void,
    ): Promise<AcrylSessionEventSubscription> {
      agentFor(sessionId)
      const listeners = eventListeners.get(sessionId) ?? new Set()
      eventListeners.set(sessionId, listeners)
      listeners.add(listener)
      let active = true
      return Object.freeze({
        async dispose(): Promise<void> {
          if (!active) return
          active = false
          listeners.delete(listener)
          if (listeners.size === 0) eventListeners.delete(sessionId)
        },
      })
    },
    async subscribeAssistantStream(
      sessionId: string,
      listener: (frame: AssistantStreamFrame) => void,
    ): Promise<AcrylSessionEventSubscription> {
      agentFor(sessionId)
      const listeners = assistantStreamListeners.get(sessionId) ?? new Set()
      assistantStreamListeners.set(sessionId, listeners)
      listeners.add(listener)
      let active = true
      return Object.freeze({
        async dispose(): Promise<void> {
          if (!active) return
          active = false
          listeners.delete(listener)
          if (listeners.size === 0) assistantStreamListeners.delete(sessionId)
        },
      })
    },
    async submitPrompt(input: { readonly sessionId: string; readonly text: string }): Promise<void> {
      const agent = agentFor(input.sessionId)
      if (input.text.trim() === '') throw new Error('ACRYL prompt must not be empty')
      const accepted = new Promise<void>((resolve) => {
        const off = ctx.on('session/event', (session, event) => {
          if (session !== agent.session || event.type !== 'user/message') return
          off()
          resolve()
        })
      })
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: input.text }],
        source: { kind: 'user' },
      }))
      await accepted
    },
    async selectModel(input: { readonly sessionId: string; readonly provider: string; readonly model: string }): Promise<void> {
      agentFor(input.sessionId)
      const ref = modelSelections.get(input.sessionId)
      if (ref === undefined) throw new Error(`ACRYL session ${input.sessionId} has no installed model selection`)
      ref.current = { provider: input.provider, model: input.model }
    },
    async cancel(sessionId: string): Promise<void> {
      agentFor(sessionId).cancel({ kind: 'user' })
    },
    async close(sessionId: string): Promise<void> {
      if (disposed) return
      const handle = handles.get(sessionId)
      if (handle === undefined) return
      handles.delete(sessionId)
      const disposeSelection = modelSelectionDisposers.get(sessionId)
      modelSelectionDisposers.delete(sessionId)
      modelSelections.delete(sessionId)
      disposeSelection?.()
      // Unlike dispose(), this does not wait for agent.whenIdle(): disposing the handle aborts a running turn (cause disposed),
      // writes the aborted turn/end, flushes the log and releases the writer lock.
      await handle.dispose()
    },
    async dispose(): Promise<void> {
      if (disposed) return
      disposed = true
      offSessionEvent()
      offAssistantStream()
      offAgentStatus()
      subscribers.clear()
      eventListeners.clear()
      assistantStreamListeners.clear()
      for (const dispose of modelSelectionDisposers.values()) dispose()
      modelSelectionDisposers.clear()
      modelSelections.clear()
      // Durable continuity: idle the turn, checkpoint the session log, then
      // release the native handle. Mirror of Tomo's shutdown sequence, owned
      // here so every surface gets the same durability guarantee.
      const activeHandles = [...handles.values()]
      handles.clear()
      const sessions = ctx.get('sessions')
      for (const handle of activeHandles) {
        try {
          await handle.agent.whenIdle()
        } catch {
          // A disposing agent has no obligation to be idle; proceed to release.
        }
        try {
          await sessions?.flush(handle.agent.session)
        } catch {
          // Flush is best-effort on dispose; persistence already ran per event.
        }
      }
      await Promise.all(activeHandles.map(handle => handle.dispose()))
    },
  })
}
