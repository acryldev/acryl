# Ready pull request text for DeepSeek Harness: `SessionController.close`

Status: prepared for the owner to send (stopgap patch in ACRYL's monorepo, T114 removes it once upstream ships this). Target:
`deepseek-ai/deepseek-harness`, base the pinned upstream commit `639ed015397290b3745d163aafe02ffee4aa3f84` (DSH 0.2.0-rc.2).
The compiled change ACRYL carries today is `patches/@deepseek-ai__dsh-api-session-controller@0.2.0-rc.2.patch`; the prepared
source-level patch is the previously made scratch commit `0d9e885bcb` plus retaining the forked child handle described below.

## Title

feat(session-controller): add SessionController.close and clear removed on re-add

## Why

DSH's Host `SessionController` resumes and creates the live Agents for ordinary Sessions, but it drops the `AgentHandle` returned by
`ctx.agents.resume` / `ctx.agents.create`. Only the holder of that handle can dispose the Agent (the handle is the capability, per
`AgentHandle`'s documentation), so:

- there is no Host API to close one live ordinary Session and release its session writer lock;
- an external or same-process consumer that needs to stop a running Session before taking its log (for example ACRYL's "Continue in
  the cloud" live mid-task move, or a Host that wants to free an idle Agent) has to ask the person to close the whole app;
- after `api-session/removed`, a resident Client `Session` stays flagged `removed` forever even when the same identity is activated
  again with `api-session/added`, so its composer remains disabled.

Adding `close(sessionId)` gives the Host one explicit lifecycle operation, and forwarding `api-session/added` to `handleAdded` lets a
closed Session become usable when it is resumed again. It is additive: no existing method's behavior changes.

## Change

1. **Retain owned handles.** `ApiSessionAgentController` keeps a `Map<SessionId, AgentHandle>` and stores every handle from
   `resumeObserved`, `createOrAdopt` (resume and create paths), and the forked child Agent created in `SessionCommandController.fork`
   (which previously called `ctx.agents.create` directly). A failed activation stores nothing.
2. **`ApiSessionAgentController.close(sessionId)` and `SessionController.close(sessionId)`.**
   - Loops: first `assertCloseable(sessionId)`, then waits for an in-flight `resumes.get(sessionId)` or `creations.get(sessionId)`
     activation to settle (`continue` afterwards, so the stored handle is seen), then disposes and removes that identity's handle.
   - A cold or already closed Session is a no-op; calling it twice disposes once.
   - An identity owned by subagent routing (`liveAgent` returns its ownership error, or `hasApiSessionSubagentOwner` on the attached
     Session) is refused with `ApiSessionSubagentOwnership`, matching the existing resume/create fence.
   - An Agent activated outside this controller has no handle in the map and is left running.
   - Disposing the handle stops the loop, drains the active turn (a running turn gets `turn/end` with reason `aborted`, cause
     `disposed`), closes the persistence write handle and releases DSH's single-writer lease, removes the Agent and Session from the
     registries, and emits `api-session/removed`.
3. **Client re-add.** `Session.handleAdded()` clears `removed` and marks the notifier dirty only when it was set; `SessionManager`'s
   `handleSessionAdded` forwards `api-session/added` to it before the existing blank/list handling. A later activation/resume therefore
   re-enables the composer instead of leaving the resident Client Session permanently removed.
4. **Docs and API catalog.** Document `close(sessionId)` on the SessionController facade and in the `tool-cordis` service API catalog
   entry (`close(sessionId: SessionId): Promise<void>`).

## API

```ts
// SessionController (Host service)
close(sessionId: SessionId): Promise<void>
```

- Waits for any in-flight activation of `sessionId`, disposes the Agent handle this controller resumed or created for that ordinary
  Session, and releases its writer lock.
- Resolves after the Agent is disposed (or immediately when there is no owned handle or in-flight activation).
- Throws `ApiSessionSubagentOwnership` for a Session owned by subagent routing.
- Observable effects: `turn/end` reason `aborted` (cause `disposed`) for a running turn; `api-session/removed`; a subsequent
  `resolveAgent(sessionId)` resumes the persisted Session, and the following `api-session/added` clears the Client `removed` flag.

## Tests

Host (`packages/api/session-controller/tests`):

- `agent.host.spec.ts`: closes an owned handle once, clears it, ignores a cold or absent identity; waits for an in-flight resume
  before disposing its handle; waits for an in-flight create before disposing; refuses a subagent-owned identity
  (`ApiSessionSubagentOwnership`).
- `controller.host.spec.ts`: the `SessionController.close(sessionId)` facade delegates and resolves.
- New `session-close.host.spec.ts` with real JSONL persistence, agent-loop test harness and a scripted hanging model adapter:
  - closes a live Agent and releases its writer lock (a second persistence write open no longer rejects with
    `SessionAlreadyOwnedError`), emits `api-session/removed`, re-resolves it (`api-session/added`), and is idempotent;
  - closing a running turn writes an aborted `turn/end` and drains it so a writer open succeeds immediately afterwards;
  - a follow stream continues to receive events appended while the Session was closed and after it is resumed.

Client (`packages/api/session-controller/tests`):

- `session.client.spec.ts`: `handleRemoved()` sets `removed`; `handleAdded()` clears it and notifies subscribers; a second
  `handleAdded()` does not notify again.
- `manager.client.spec.ts`: after `api-session/removed`, `handleSessionAdded(summary)` clears the resident Session's `removed`
  flag and keeps the list row.

Downstream validation (ACRYL, pinned 0.2.0-rc.2 package patched and booted as a real web profile):

- `runtime/harness-runtime/tests/session-controller-close.spec.ts`: live close releases the writer lock; a running turn ends with
  `turn/end` aborted; a forked child remains closeable; re-resolve works after close.
- Real Control Center window proof: a running local bash task moves to a WebBoxes box through `close`, the box finishes without
  repeating the cut-off tool call, and the session comes back and continues locally.

## Notes for review

- The handle is removed from the map before `await handle.dispose()`. A second `close(sessionId)` called while the first one is
  still disposing therefore returns early instead of joining the disposal; a caller that needs to wait for completion should not
  overlap two closes of the same identity. If joining is desired, store the in-flight disposal promise per identity until it
  settles. ACRYL calls `close` once and awaits it per session; upstream may prefer the promise map.
- `retain` stores by `handle.agent.id`, matching the requested `SessionId` in normal paths.
- No new dependencies; no durable format change; TypeScript declarations and compiled `lib/index.js`/`lib/client.js` correspond to the
  source changes.

## Files

- `docs/subsystems/session.md`, `docs/subsystems/session.zh.md`: `SessionController.close` in the documented API.
- `packages/api/session-controller/README.md`, `README.zh.md`: Host/Client contract paragraph.
- `packages/api/session-controller/src/agent.ts`: retained `handles` map, `close`, `assertCloseable`, `retain`, wrapped
  resume/resumeObserved/create paths.
- `packages/api/session-controller/src/index.ts`: `SessionController.close`.
- `packages/api/session-controller/src/commands.ts`: retain the `fork` child handle (added while landing the ACRYL patch).
- `packages/api/session-controller/src/client/sessions/manager.ts`, `session.ts`: forward `api-session/added` to `handleAdded` and
  clear `removed`.
- `packages/api/session-controller/tests/agent.host.spec.ts`, `controller.host.spec.ts`, `session-close.host.spec.ts`,
  `manager.client.spec.ts`, `session.client.spec.ts`: tests above.
- `packages/extensions/tool-cordis/src/api-catalog.ts`: service API catalog entry.
