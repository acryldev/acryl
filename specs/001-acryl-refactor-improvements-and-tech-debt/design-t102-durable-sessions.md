# T102 design: moving an ACRYL agent session to a box and back

**Decision (coordinator, 2026-12-10): D1c.** The DSH loop stays the chat (real approvals, permission mode, titles, UI). Durable is the format a
session takes when it moves to a box and back. D1b (durable driving a real DSH session) is out: a second agent loop on pre-stable contracts.
A (a client-side projection) is out: approvals and the permission mode need a real DSH Agent (see the addendum at the end).

Slices, in order:
1. **The converter**, DSH log to durable file and back. The durable file is written through `@acryldev/durable`'s own API, never raw SQL.
   Text, tool calls and results and their order are kept. A session holding something the converter cannot carry (attachments, subagent trees,
   compaction) is refused with a clear reason until each case is decided; nothing is dropped silently. Going back appends the box's new
   entries to the DSH log and never rewrites what was there. Tests: round trips on real recorded DSH logs, and the file passes the box's session
   import check (trusted engine schema).
2. **Continue after a kill**: one automatic "continue" per interrupted turn at most (no loop), under the session's own permission mode and
   approval prompts.
3. The send and take-back actions, with the box API of webboxesai spec 030 ("Moving a session between ACRYL and a box").

Not landed: `plugins/agent-sessions` and durable's `tools` option (the branch is kept for reference as `102-durable-tools-reference`, head
200079482e16cf4e142c1783daff2b50fae35e9a). The `NodeExecutionEnv` home fix landed on main (6aaf6323). Everything below up to the addendum is the
earlier plan for D1a/D1b and is superseded by this decision; it is kept because the addendum cites it.

---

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

## Addendum 2026-12-10 (spike): what a chat that edits files with approval prompts needs

Question from the coordinator: A (a client-side projection of durable entries into DSH's chat) or D1b (durable driving a real DSH session on the Host)?
Evidence read in deepseek-harness (the pinned submodule) and built in plugins/agent-sessions.

### Facts

1. **Approvals need a DSH Agent on the Host.** The tool pipeline turns an `ask` into `approval.request({ agent, ... })`; with no agent it denies
   ("requires approval, but the call has no agent to route it through", core/tools/src/index.ts serviceAsk). `ui-approval` is "presentation over the
   Agent-scoped Remote Event waterfall", and `request()` "requires an open turn". The permission mode (sandbox and approval policy) is per session:
   `dsh-permission-presets` reads it from the Session projection, `sandbox-policy` from `sandbox/mode` events in the session log. Titles, stats and the
   model picker also read the Session. So **A fails the requirement**: a client cannot fake approvals or the person's permission mode; the Host must
   have a real DSH Agent and Session for the chat.
2. **Today's durable chat cannot edit files.** An agentless call runs under the deployment default, and a default that asks nothing would let it write.
   So the adapter (afc35af9) offers only `read`, `read_image`, `glob`, `grep` unless the app names more. Tested with the widest default (nothing asks).
3. **The DSH loop is a swappable driver.** `dsh-agent` is the contract (`AgentFactory.createAgent/resumeAgent`, the `Agent` handle: send, followup, steer,
   inject, cancel, whenIdle); `dsh-agent-loop` (about 2,500 lines: inbox, turn and step machine, request header, assistant stream, tool calls, resume
   repair) is "the one concrete implementation", and the docs say the driver stays swappable.
4. **The box takes only durable's SQLite schema** (spec 030, "Moving a session"): the unit that moves is that file.

### The options

**A: client projection.** Rejected by fact 1.

**D1b: a durable-backed driver behind `ctx.agents`.** A real DSH Agent and Session exist, so permission mode, approval prompts, titles and the UI work
unchanged, and the durable file is the session of record (so the move needs no converter). The driver must:
- implement `AgentFactory` and the `Agent` handle, and emit every DSH session event the UI and the projections read (v4 vocabulary: turn/step
  start and end, request header and context, assistant message, tool call and result, interruption closers). The session JSONL becomes a
  projection written by the driver after each durable commit, and rebuilt from the durable entries on resume;
- run each tool through `tools.execute({ agent })` so DSH's policy, sandbox mode and approval service apply, inside an open DSH turn, with
  durable recording the call and result;
- decide what owns compaction, model switching and subagents (durable has its own compaction; DSH's `compaction`, `subagent` and `goal` packages
  assume the DSH loop).
Single source of truth: the durable file; the DSH log is derived, written only by the driver, and never accepts writes from another plugin.
Depends on pre-stable upstream contracts: the `Agent` handle, `AgentFactory`, the session event vocabulary and `SESSION_FORMAT_VERSION`
(DSH's CLAUDE.md: "public APIs are pre-stable; update every consumer"). Each submodule bump can break the driver. Size: a second agent loop.

**D1c: the DSH loop stays; durable is the format a session takes when it moves.** The chat is today's DSH chat (real approvals, permission mode, titles,
UI, no client work). Two small plugins: (1) *continue after a kill*: when an agent is resumed on a log whose last turn ended `interrupted`, queue one
"continue" input, so the run goes on by itself (the loop already gives the model `TOOL_OUTCOME_UNKNOWN` for a call with no result, the same
safety as durable's "interrupted and may have partially run"); (2) *the move*: a converter DSH log to a durable session file for
"Continue in the cloud", and durable file to DSH log for "Continue here". Single source of truth: DSH's log locally, durable's file in the box,
one owner at a time (the lease) and conversion only at the hand-over. Limits, stated plainly: a run that is mid-step when the move happens is
continued in the box by a new "continue" input after the interruption notices, not resumed mid-step as durable resumes its own task; the
conversion is lossy for what durable's entry model has no place for (DSH attachments, compaction events, subagent trees), and each loss needs a
decision. It does not run the ACRYL session "on @acryldev/durable" as spec 030 FR-021 words it.

### Recommendation

D1c first. It is the only option that gives a chat that edits files with approval prompts without a second agent loop, and it keeps the owner's rule
(the frame chat is the IDE chat). D1b is the faithful reading of FR-021 and removes the converter, but it rebuilds the loop on pre-stable contracts;
take it only if the owner wants one engine everywhere. This needs a decision by the owner, through the coordinator, because D1c changes what FR-021
promises. What stays valid from step 1 either way: `durable` `tools` option, the `home` fix, and the kill -9 proof of durable's own resume (the box
runs durable regardless).
