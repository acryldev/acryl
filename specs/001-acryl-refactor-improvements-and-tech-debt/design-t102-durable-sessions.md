# T102 design: ACRYL agent sessions on @acryldev/durable, and moving them to a box and back

Status: draft for the coordinator, 2026-12-10. Nothing built yet. The contract for moving a session is final: webboxesai spec 030,
"Moving a session between ACRYL and a box" (merged as 82cb39a).

## What exists, and why DSH's own sessions cannot be the unit that moves

- Desktop, ADE and every Blend run the agent in the frame's Host: DSH's `agent-loop` drives a DSH `Session`. That log is JSONL
  (`dsh-session-persistence-jsonl`), and `dsh-session-checkpoint-policy` writes it down before each model call and each tool call.
- DSH sessions already survive a crash, but they do not continue the run. When the session is reopened, agent-loop closes the interrupted turn
  (`turn/end { reason: interrupted }`, a `TOOL_OUTCOME_UNKNOWN` result for any open tool call). The run stops there until the person
  types again (deepseek-harness `docs/subsystems/persistence.md`, "Crash recovery preserves an interrupted turn").
- The box's import accepts exactly durable's SQLite schema. A DSH log cannot move without a converter, and a converter would still
  not give the box open tasks to resume. So step 1 is what the task says: the session itself runs on durable.
- `@acryldev/durable` (plugins/durable 0.1.0) already provides the `durable` and `durable-models` plugins: one Harness per session
  file, a writer lock, automatic resume, and a session server as a Web handler (`ctx.durable.fetch`). It is not on npm yet (404),
  so apps cannot install it until it is published.

## D1, the one real decision: how a durable session appears in the chat

- **D1a (recommended for step 1): a durable chat beside the DSH chats.**
  - The frame's chat list carries both kinds. "New chat" makes a durable one once the app's switch is on; the switch is off until
    the step 1 proof passes.
  - A small client part draws the durable chat from the session server: `watch` for entries, `submit`, `abort`. It reuses the DSH
    client UI pieces that take plain data (message list, composer) and draws the rest itself.
  - DSH chats keep working as they are.
  - Cost: for a while the frame has two chat renderers. That goes against "the frame chat is the IDE chat" until D1b or a full
    switch replaces it, so this needs your yes.
- **D1b (rejected for step 1): durable underneath DSH's own chat.** That means a durable-backed driver in place of `agent-loop` behind
  `ctx.agents`, writing DSH session events as a projection of durable's entries. The DSH `Agent` contract is the whole loop
  (inbox, the turn and step machine, the v4 session events, approvals, subagents). It would also keep two sources of truth for one
  chat. Possible later, once durable chats prove out.

## Cordis mini-design (step 1)

### 1. Capability and plugin boundary

"This app's agent sessions run on durable" gets one new plugin, `@acryldev/agent-sessions` in `plugins/agent-sessions` (Loader row id =
package name). It has a Host part and a client part. It needs its own lifecycle (it owns a route, a child `durable` fiber and,
in step 2, the move actions) and an on/off switch per app. Its parts:

- It mounts durable as a child plugin: `ctx.plugin(durable, { dir: join(appInstance.home, 'durable'), tools: 'durableTools', instructions })`.
  The folder comes from the AppInstance family only (no `homedir()`, no `ACRYL_HOME`). The engine keeps owning sessions, files,
  locks and resume.
- `durable-models` stays its own row in the profile: it is the replaceable model slot, the named exception in
  plugins/durable/docs/plugin-design.md. It carries no key: the key falls back to `DEEPSEEK_API_KEY`, which `acryl model` already
  hands to apps, read at request time and never written to a session file (durable already tests that).
  - OrcaRouter (`ORCA_KEY`) needs an `openaiCompatibleProvider` row instead. That is a config choice, not code.

### 2. Provides and consumes

- Provides `durableTools`, a `ToolsPort` over DSH's `ctx.tools`. `list()` comes from `tools.schemas()`; `call()` runs
  `tools.execute({ callId, name, arguments, signal })` and passes the `requestId` through (T103). DSH's registry has no `list` and no
  `call`, so durable cannot read `ctx.tools` directly in a DSH Host.
  - Replay safety: a fixed list of reading tools (read, list, grep, glob, web fetch), set in config. Everything else is not
    repeated after a kill.
- Requires (hard `inject`): `router`, `appInstance`, `tools`, `durableModels` (the last one through the child `durable`).
- Route: `ctx.router.route('/api/durable', ...)` wraps `ctx.durable.fetch` behind the frame's own token. No second port (durable's
  `server` option stays unset).
- Change in `plugins/durable`: one config field, `tools` (the service name; default `'tools'` keeps the box sidecar as it is). The
  bridge also refuses a service without `list` and `call`, with an error in place of a crash. This comes with a test.

### 3. Effects and disposal

One `ctx.effect()` in the order a stop needs:

1. the route goes away (no new requests);
2. the child `durable` fiber is disposed: its `Durable.close()` ends the watchers, waits for commits and frees each writer lock;
3. `durableTools` is withdrawn.

A provider swap (`durableModels`, or DSH `tools` reloaded) disposes and reactivates through the same path. The session files stay;
the next activation resumes open runs (durable's `resumeAll`).

### 4. Configuration and composition

- Config: `enabled` (default false until the proof passes), `replaySafe` (tool names), `instructions`. The app's system prompt
  comes from `@acryldev/system-prompt`'s rendered text if it exposes one; if it does not, step 1 says so and uses a fixed short
  prompt.
- Rows go into the frame's profile (`framework/packages/cli/src/ide-profile.ts` writes it): `durable-models`, then
  `@acryldev/agent-sessions`. Desktop and ADE get it as Blends. The CLI comes in a later slice: acryl-terminal mounts the same rows,
  but its terminal view of a durable chat is separate work.

### 5. Events and durability

No new events. Durable's session file is the one truth for a durable chat. DSH logs are untouched. The chat list reads durable
sessions through `entries` and status, and takes a chat's name from its first input.

### 6. Verification (the step 1 gate)

- Package tests: real Loader activation (PENDING without `router` or `durableModels`, ACTIVE with them); disposal frees every lock
  and leaves no timer or socket; repeated mount; the tools port against a real DSH tool registry (schemas, a call, a signal,
  an unknown tool).
- **Kill-and-resume proof** on z370n (AION for one macOS window run):
  - Setup: an isolated HOME; an ADE Blend made from the store, with this checkout's built packages linked in (`file:` overrides);
    the DeepSeek key only as an environment variable.
  - Steps: a durable chat asks for a slow tool that adds one line to a log file and then finishes; the Host's process group gets
    `kill -9` once the tool call is committed (seen on `watch`); `npm run dev` starts again.
  - Pass: the run continues by itself; the line is in the log exactly once (the tool is not repeated, and the model is told it
    was interrupted); the chat shows the finish; nothing is written outside the scratch home (snapshot of the real homes before
    and after, as live-run does).

## Step 2: Continue in the cloud and Continue here (after step 1 passes; the API is final)

These are actions of the same plugin, and the client shows them on a durable chat.

**Continue in the cloud** (box id and thread):
1. Refuse while another process holds the session's writer lock. Then close the session here (`durable.sessions.close`), which
   gives up the run and frees the lock.
2. Snapshot with `VACUUM INTO` through `node:sqlite` into a temporary file, and refuse above 50 MB.
3. Scan every text value for key-shaped strings with the box's patterns (`sk-`, `wbm_`, private keys, AWS, GitHub, Slack). If any
   are found: say what and where, and offer to remove them from the snapshot copy only, never from the live file. Upload only
   after that.
4. Workspace, without touching the person's branch or index:
   - `git stash create` gives a commit of the uncommitted changes (or HEAD when there are none);
   - a temporary ref `refs/acryl/move/<thread>` points at it, `git bundle create` packs it, and the ref is deleted.
5. Send:
   - `POST /api/webboxes/<box>/sessions/import?thread=<thread>` with `x-session-sha256` and `x-session-bytes`;
   - then `POST .../sessions/<thread>/workspace` with the bundle.
   - Errors: 409, 413 and 422 are shown as the box words them. On any failure the local file is opened again, so nothing is lost.
6. The chat then shows "running in the cloud" and follows `GET .../watch` (SSE with `Last-Event-ID`). Locally it does not reopen
   the thread while the lease is `box`.

**Continue here:** `POST .../sessions/<thread>/release`.
1. Check the copy's `x-session-sha256` and `x-session-bytes`.
2. Move any old local file aside, put the copy in `<home>/durable/<thread>.sqlite`, and open it. Opening resumes the run.
3. Workspace changes come back through git from the box (a fetch). That is its own small slice.

**Open question (needed only in step 2):** where ACRYL keeps the person's WebBoxes access token (spec 025). Proposal: the same
secure store as the model key, asked for once. It is never in a session file or a command line.

## Risks known now

1. DSH tools outside a DSH `Agent`: `ToolExecutionInput.agent` is optional, but some tools read it (cwd, approvals, subagents). The
   proof runs file and command tools and lists the ones that fail.
2. Approvals: DSH's approval prompt is tied to a DSH agent. In step 1, durable chats run tools under the app's existing policy guards
   with no interactive approval. That is the same as a box, but it is a change for a local person, and the decision is yours.
3. Two chat renderers until D1b (above).
4. Durable must be on npm before any installed app can use it (`@acryldev/durable` 0.1.0, a release step).
