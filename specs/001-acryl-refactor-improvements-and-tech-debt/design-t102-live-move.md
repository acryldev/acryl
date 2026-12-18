# T102 live mid-task move: SessionController.close patch and cloud-sessions Host path

Status: design note, 2026-12-18, branch `feat/t102-live-move`. Written before implementation, per the Cordis
development protocol.

## Scope

A chat that is open and running in the ACRYL Host (Control Center, ADE, Web, Blends frame) can move to a box
mid-task. `@acryldev/cloud-sessions` already calls `sessionController.close(sessionId)` when the Host service
offers it, but the pinned DSH `SessionController` cannot close a live Agent: it drops the `AgentHandle` returned
by `ctx.agents.resume` / `ctx.agents.create`, so only the creator can dispose the Agent and release the session
writer lock. The prepared upstream change (`_testfield/t102/dsh-session-controller-close.patch`, upstream scratch
commit `0d9e885bcb`, subject `feat(session-controller): add SessionController.close and clear removed on re-add`)
is landed as a pnpm patch under `patches/`, never as an edit inside `deepseek-harness/`.

The terminal agent (`acryl ade --tui`) is not part of this change. It owns its Agent through
`createAcrylSessionBridge`, holds the session writer lock in-process, and serves no Host port; a separate
`acryl cloud send` process therefore gets `SessionAlreadyOwnedError`. The live move there is deferred to task
T113 (a `/cloud` command inside the TUI process that closes its own agent and runs the send, so no second
process fights for ownership).

## 1. Capability and plugin boundary

- DSH `SessionController` (`@deepseek-ai/dsh-api-session-controller`, Host service) owns the live Agent
  lifecycle for Session Remote clients. The patch makes it retain the `AgentHandle`s it creates or resumes and
  exposes `close(sessionId)` beside `resolveAgent(sessionId)`.
- `@acryldev/cloud-sessions` remains the only owner of the move flow and UI. It calls `close` through its
  existing narrow structural `SessionControllerLike` type; it does not import DSH packages. No new plugin or
  Loader row is added.
- Boundary rule: Clean Architecture ch.11 (dependency inversion: DSH owns Agent lifecycle, the ACRYL plugin
  depends on its published service contract) and APOSD (one deep `close` seam hides handle retention, in-flight
  activation waits and disposal order).

## 2. Provides and consumes

- The patched Host package provides `close(sessionId: SessionId): Promise<void>` on `SessionController` and
  `ApiSessionAgentController`; the patched client clears `removed` on `api-session/added`.
- `cloud-sessions` consumes optional `sessionController.close` / `resolveAgent`, the `sessions` service (`list`
  and optional `flush`), and `sessionPersistence` (read-only inspect, write prepare), as before.
- The preflight (`inspect`) stays read-only. When the session is live and `sessionController.close` exists, it
  flushes the live session if `sessions.flush` exists, then runs `inspectMoveToBox` (a read open; no writer
  lock) and returns the inspection. When `close` is absent, a live session still returns `{ live: true }` and
  `prepare` still returns the exact `LIVE_CHAT_MESSAGE`; nothing is changed in the refusal path.
- `prepare` closes first (`await controller.close(sessionId)`), then `prepareMoveToBox`; on a close failure it
  returns `The session could not be stopped here: <message>`; on any later failure or cancel it reopens the
  local chat with `resolveAgent(sessionId)`.
- `close` waits for an in-flight resume/create of the same identity, disposes its owned handle, and is
  idempotent for a cold or absent session. A subagent-owned identity is refused (`ApiSessionSubagentOwnership`).

## 3. Effects and disposal

- The patch adds only an in-memory `handles` Map on the controller; it owns no timers, sockets or durable
  state. `close` removes the entry before awaiting `handle.dispose()`, so repeated or concurrent close sees no
  handle; the handle's disposal stops the loop, waits for quiescence, writes the aborted `turn/end`, drains
  and closes the session write handle, and unregisters the Agent/Session (emitting `api-session/removed`).
- Disposing a running turn cancels with cause `disposed`, writes `turn/end` reason `aborted`, and flushes
  before the writer lock is released; `prepareMoveToBox` can then open the same session for write.
- `cloud-sessions` cleanup order is unchanged: discard the prepared directory, drop the pending move, then
  `reopenLocal` when it had closed the chat. Plugin disposal still cleans up pending moves and reopens closed
  chats; the plugin's existing PENDING/reactivation, unmount and repeated-mount tests stay green.

## 4. Configuration and composition

- The change is a static pnpm patch: `patches/@deepseek-ai__dsh-api-session-controller@0.2.0-rc.2.patch`
  (compiled Host `lib/index.js`, Client `lib/client.js`, type declarations and package READMEs) and
  `patches/@deepseek-ai__dsh-tool-cordis@0.2.0-rc.2.patch` (the service API catalog entry for the new method),
  registered in `pnpm-workspace.yaml` `patchedDependencies` with lockfile hashes. The pinned upstream commit in
  `upstream.json` and the submodule stay untouched.
- No new configuration or row. Behavior is selected by the existing Host service capability: a composition
  whose `sessionController` has no `close` keeps the old refusal; `cloud-sessions` still mounts only on
  `desktop` and `web`.

## 5. Events and durability

- Host lifecycle events: `api-session/removed` on Agent disposal (already emitted); `api-session/added` on the
  next activation; the patched client's `Session.handleAdded` clears its `removed` flag and marks dirty so the
  reopened chat's composer is usable again.
- Durable facts: the DSH log gets the aborted `turn/end` row before close returns. Closing a running tool
  makes DSH record its abort result (`Error: tool call aborted`, error code `ABORTED`); `planMove` replaces
  that cut-off result (and any call left with no result) with `OUTCOME_UNKNOWN_TEXT` / `NOT_STARTED_TEXT`,
  counted in `synthesizedResults`, and offers `CONTINUE_TEXT`, so the box is told the call's outcome is
  unknown and does not retry a side-effecting call. DSH's per-request context user messages
  (`agent-instructions`, `runtime-context`, `skill-catalog`, `time-context`, `tmux-context`) stay local,
  like the box's own regenerated context. No new event type and no change to the cloud record or durable schema.

## 6. Verification

- `plugins/cloud-sessions` Host tests: the refusal path before (controller without `close`: `inspect` returns
  `{ live: true }`, `prepare` returns `LIVE_CHAT_MESSAGE`, nothing closed or written) and after (controller
  with `close`: live inspect flushes and returns the inspection without closing, prepare closes before
  `prepareMoveToBox`, close failure returns the exact sentence and leaves the session open, prepare failure
  and cancel reopen via `resolveAgent`, a closed session with raw persistence snapshot is produced).
- `runtime/harness-runtime` real-composition test: boot the web profile with the patched npm package, make a
  session live through real `SessionController.resolveAgent`, start a turn, call `close`, assert the Agent is
  gone, a second persistence write open succeeds (writer lock released), the log ends in an aborted
  `turn/end`, and a re-resolve works. This is the proof the pnpm patch is actually applied in `node_modules`.
- `plugins/cloud-sessions` client tests: live refusal message unchanged; live preflight returning an
  inspection proceeds to the picker and calls prepare.
- Real proof: Control Center window on AION, throwaway HOME, sandbox box; a long task running in the chat,
  Continue in the cloud clicked through CDP mid-task, box finishes without repeating the cut-off tool call,
  then brought back and continues locally; secrets never logged; box and testfield removed.
- Full headless gate on z370n (`scripts/remote-gate.sh`), not the main Mac.
