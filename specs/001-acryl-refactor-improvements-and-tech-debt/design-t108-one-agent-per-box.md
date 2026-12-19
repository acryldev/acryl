# T108 design: one agent per box (spec 039 FR-006c), ACRYL side

Status: **Proposed, owner decision pending**, 2026-12-20. No code in this slice. The matching short
text proposed for webboxesai `specs/039-shared-box-hosted-anywhere/spec.md` FR-006c is in
[Proposed FR-006c section](#proposed-fr-006c-section-webboxesai). The coordinator cannot choose
between DSH JSONL and `@acryldev/durable` as the box's agent store on its own: that is the owner's
call. All three options and their costs are below.

## Recommendation and owner decision

Keep **the frame Host's DSH session store as the box's one agent store**, and expose that store to
the WebBoxes side in the **durable session-server contract's shape** (Option A below). The editor
keeps its DSH chat client; the box page chat, MCP `box_agent_*`, `box_session_watch` and other
boxes become clients of the same DSH sessions through one Host bridge. A durable-shaped contract
is used because that is the contract WebBoxes already calls on port 7480 today; its clients can
switch to the Host without learning a second wire shape.

A is the smallest route to real one-store behavior today, but it retires the durable sidecar chat
store for the box agent and makes DSH JSONL the box's agent store, against the owner's decision
that `@acryldev/durable` is the session engine. The reverse direction (Option B) keeps the durable
store and the WebBoxes side, but makes the editor render or run on durable now. Option C keeps the
durable store and gives the editor a durable-backed chat later, once the durable engine reaches
DSH parity. **Owner decision pending; do not build either side until the owner chooses A, B or C.**

## The three options weighed

### A. Host bridge: Host DSH session exposed in the durable session-server shape (recommended)

- **Store:** DSH's JSONL session log in the Host (`session-persistence-jsonl`), one session id per
  chat. `main` is the box page/MCP thread WebBoxes uses today; editor chats keep their DSH-minted
  ids and every one of them is addressable at `sessions/:id`.
- **One agent:** the bridge calls `ctx.sessionController` (`create`/adopt, `prompt`, `cancel`,
  `resolveAgent`) and reads the same `session/event` stream the editor uses. It writes no second
  log, no mirror DB and no second agent.
- **Host changes:** a bridge module in `@acryldev/blends-frame` (routes + projection + stream),
  tests, and a small gate/capability addition. No new package, Loader row, listener or sidecar.
- **WebBoxes changes (later cutover, not in this slice):**
  - Runner `durableProxy` (`ops/webbox-runner/main.ts`) sends the agent-session paths to the Host
    app port when the Host advertises the bridge, and forwards the person envelope; old boxes keep
    port 7480.
  - Box page chat, `box_agent_send`/tasks, `box_agent_chat`, `box_session_watch` and box-to-box
    `ask_box_agent` read/write the Host session `main` instead of `webbox_messages` and
    `box_durable_runs`/sidecar. Loop-engine boxes get the Host agent too (no sidecar needed).
  - Platform tools (`report_progress`, timers, `ask_box_agent`, file area, board/mail and other
    broker tools) and the task/commit follower move to the Host agent. The box container already
    receives `WEBBOXES_BROKER_URL` and `WEBBOXES_BOX_TOKEN`, so the same broker endpoint the
    sidecar calls can be exposed as Host tools; mapping a tool call to the active prompt/request
    id and keeping `commit`/task results is real cutover work.
  - Existing sidecar `main` history is converted once to DSH `main` (see Cutover).
- **Costs:** platform cutover is substantial (page, MCP, tasks, platform tools); DSH does not
  auto-resume a crashed turn (it closes it `interrupted`); the durable submit contract carries text
  only, so editor attachments are not represented in the bridge entries in this slice; speaker
  names for editor turns keep the existing T108 persistence limit.
- **Why still A:** it follows the standing decision that DSH stays the chat (T102 D1c), preserves
  DSH approvals, permission mode, titles, attachments, stats, plan cards, auto-save and branch
  chats unchanged, and gives the editor and box page/MCP literally the same session log and live
  agent.

### B. Editor client of the existing durable sidecar (`main` on port 7480)

- **Store:** sidecar's durable SQLite session `main`; box page chat, MCP and other boxes already
  use it, so the WebBoxes chat/task protocol is largely unchanged.
- **Host changes:** the frame editor must read `/entries` and follow `/watch` (or implement D1b, a
  durable-backed DSH driver behind `ctx.agents` so the DSH UI keeps a real Agent for approvals,
  permission mode and session projections). D1b was rejected earlier as a second agent loop on
  pre-stable contracts; reading durable entries directly leaves no DSH Agent on the Host, so
  approvals, permission prompts and the session's permission mode cannot work (T102 design
  addendum fact 1). A second chat renderer (D1a) is the other route and loses DSH UI parity.
- **Access/auth:** the sidecar on 7480 accepts only `Bearer HMAC(runner token, "durable:<id>")`, and
  the secret exists only in the sidecar's private process environment. The browser cannot reach
  7480 through the gate, and the Host runs as the box user and must not be handed that hidden
  secret. A new runner/gate route for editor-to-sidecar traffic is therefore needed, which is not
  "no WebBoxes change".
- **Speaker parity:** durable entries already have `chat.mention` sender metadata for box-page,
  MCP and box-to-box sends, and `app.stopped` for aborts. The editor's send path would have to write
  the same metadata and render it; today the DSH editor uses `TurnSpeakers` and `Asked by` from
  `turn/start`.
- **Attachment parity:** the durable session server's `submit` body is text (`content` string);
  DSH editor images and file receipts have no durable representation. Supporting them means
  extending the durable protocol and sidecar storage or accepting their loss in the editor.
- **Loop-engine boxes:** a box with `agent_engine = 'loop'` has no sidecar and no durable session;
  the editor would need either a mandatory durable switch for all boxes (memory/disk cost on every
  box) or a second editor chat path.
- **Plain local app:** no sidecar exists; a local app keeps its DSH session, so the frame would
  carry two chat engines/rendering paths depending on where it runs.
- **Host restart:** the sidecar's durable engine resumes an interrupted run, which is its strength;
  direction A gives that up until a separate auto-continue feature is designed.

### C. Keep the durable store; give the editor a durable-backed chat later, once durable reaches DSH parity

- Keep `@acryldev/durable` as the box's session engine and store, as the owner decided. Keep the
  box page chat, MCP `box_agent_*`, `box_session_watch`, runner durable proxy and sidecar session
  `main` as they are today. Give the frame editor a durable-backed chat later, when the durable
  engine reaches DSH parity, so the editor and box page/MCP share durable session `main`.
- **DSH parity still missing in durable:**
  - **Approvals:** DSH's interactive approval prompt is tied to a live DSH Agent and the tool
    pipeline (`approval.request` on the agent scope); durable's tool loop has no interactive
    approval path, so an agentless durable run cannot ask a person before a risky tool call.
  - **Permission mode:** DSH's sandbox mode and approval policy are per-session projections read
    and enforced by the DSH tool pipeline; durable would need an equivalent per-session policy
    and enforcement on every tool.
  - **Attachments:** DSH accepts image and file-upload receipts and persists attachment references;
    the durable session server's `submit` takes text `content` only, with no attachment intake,
    storage or model input path.
  - Also needed for editor feature parity: DSH session titles, stats/token meter, plan/todo cards,
    compaction, and the branch/version UI hooks that read DSH events.
- **Costs:** preserves the owner's engine direction and needs no WebBoxes chat rewrite; the box
  keeps one durable store plus the editor's DSH store until parity lands, so FR-006c is not
  delivered yet and the editor still does not see box-page/MCP turns (and vice versa). Parity is a
  separate engine project: either a second durable chat renderer in the frame (D1a) or a
  durable-backed DSH driver behind `ctx.agents` (D1b, previously rejected as a second agent loop on
  pre-stable contracts), plus migrating loop-engine boxes to durable if they are to share the
  editor. Attachments and approvals in the editor wait for that work.

## Direction A design

### Endpoint, path and port inside the box

- One listener: the Host's existing app port. The runner sets `PORT` (and `webboxes.appPort`) and
  `ACRYLBLENDS_HOST=0.0.0.0`; the frame launcher binds the framework node server to that port. The
  bridge adds **no listener** and does not use port 7480.
- Routes are mounted under the frame prefix `FRAME_API_PREFIX = /api/acryl-blends-frame`, extension
  `/agent`:
  - `GET  /api/acryl-blends-frame/agent/capabilities` - probe, answers
    `{ "contract": "session-server", "version": 1 }` (200).
  - `GET  /api/acryl-blends-frame/agent/sessions/:id` - durable-style status
    `{ id, running, queued, viewers, lastEntry }`.
  - `POST /api/acryl-blends-frame/agent/sessions/:id/submit` - `{ requestId?, content, sender?, whenBusy?, wait? }`,
    answers `{ submissionId, requestId, status, reason? }` (202 for a new prompt, 200 when `wait`
    is true or the request id is already known).
  - `GET  /api/acryl-blends-frame/agent/sessions/:id/entries?after=<cursor>&limit=<1..1000>` -
    `{ entries }`.
  - `GET  /api/acryl-blends-frame/agent/sessions/:id/watch` - SSE (`entry` and optional `presence`
    events), `?after=` or `Last-Event-ID`.
  - `POST /api/acryl-blends-frame/agent/sessions/:id/abort` - `{ actor? }`, answers
    `{ stoppedBy }`.
  - `GET  /api/acryl-blends-frame/agent/sessions/:id/inbox` - `{ items }` projected from DSH's
    pending inbox.
- These are the six actions of `@acryldev/durable/plugin`'s `sessionHandler` plus the capability
  probe. `import`, `release` and `workspace` (session-move) are **not** part of the Host bridge in
  this slice; they stay on the sidecar until session-move gets its own DSH design.
- Inside the box the runner reaches the bridge at `http://<container-ip>:<appPort>/api/acryl-blends-frame/agent/...`
  (the same address it already uses for the app and `/__webbox/levels`). Outside, a person's
  browser reaches it through the gate at `https://<box>.webboxes.ai/api/acryl-blends-frame/agent/...`.
- The capability probe lets the runner cache bridge support per box/Host, like
  `hostEnforcesLevels` caches `/__webbox/levels`; an old Host answers 404 and keeps the sidecar or
  loop path.

### Auth

- Reuse the gate's person envelope already read by `plugins/node-server/src/person.ts`:
  `x-webbox-person` (account uuid), `x-webbox-name` (base64url), `x-webbox-level` (1 watch, 2
  prompt, 3 deploy, 4 admin). No new box token or HMAC is introduced.
- The bridge is fail-closed in a box (`WEBBOX_ID` set): a request without a valid
  `x-webbox-level` is refused 401 with `{ error: 'no_gate' }` (or the Host's refusal envelope on
  RPC), instead of inheriting the Host's local full-access fallback. A plain local app has no
  `WEBBOX_ID` and no bridge routes (or the routes answer 404), so its DSH session is untouched.
- Levels, in one place and matching the rest of the Host:
  - watch (1): read-only. `GET capabilities`, `status`, `entries`, `watch`, `inbox` allowed;
    `POST submit` and `POST abort` refused 403 with code `watch_only` and the existing message
    ("You can watch this box but not change it..."). The SSE stream is read-only and ends when the
    client leaves.
  - prompt (2) and above: `submit` and `abort` allowed. Level 3/4 need no extra right here.
- Paths from the runner (WebBoxes server -> runner -> Host): the WebBoxes server calls the runner
  with its `x-runner-token` and passes the acting person's id, name and box level; the runner
  validates and forwards them as the same `x-webbox-*` envelope to the Host. Runner-to-Host writes
  without a person envelope are refused by the Host. The browser gate already sets these headers
  on editor requests; the same gate path works for direct browser access.
- The authorized person is also the speaker for a bridge-submitted prompt; body `sender` is
  metadata (for `person`/`agent`/task labels) and never grants a level.
- The Host's `x-webbox` headers are trusted from the box's private per-box Docker network (gate
  and runner only), the same trust boundary as today. The sidecar's hidden 7480 secret and
  private-node wrapper stay in place for as long as 7480 serves session-move/old boxes.

### Open security question: what stops a box process or a neighbour from spoofing the person envelope?

- **Through the gate, a browser cannot forge the headers.** `gateRequestHeaders` in
  `ops/webbox-runner/gate.ts` drops every `x-webbox-*` header the client sent, then sets
  `x-webbox-person`, `x-webbox-name` and `x-webbox-level` itself from the authenticated member
  (and sets level 1 for an unnamed editor visitor).
- **A neighbour box cannot normally reach the port.** Each box runs on its own Docker network
  (`networkName(id)` = `webbox-<id>`); only the box container and the runner/gate join it (the
  runner at its fixed address), so another box is not on that network. A machine-hosted box goes
  through the host hub gate with the same per-box boundary.
- **A process inside the box can forge them.** The Host app port listens on `0.0.0.0`
  (`ACRYLBLENDS_HOST`), and `personOf` in `plugins/node-server/src/person.ts` only parses the
  headers: it has no signature, HMAC or peer check. Any process in the box (the app itself, an
  agent, a terminal, a plugin) can connect to `127.0.0.1:<PORT>` or the container IP and send any
  `x-webbox-person`/`x-webbox-name`/`x-webbox-level` values, or no headers at all (which the rest of
  the Host treats as a local full-level person). The sidecar's 7480 secret is hidden from the box
  through the private-node wrapper; the Host bridge has no equivalent protection.
- **Nothing guarantees only the gate can set them for in-box callers.** A fail-closed check that
  refuses missing headers still accepts forged ones. The existing level checks therefore protect
  people arriving through the gate, not an untrusted process running in the box; box app code runs
  in the same container as the Host and can already call the Host's inner DSH routes directly.
- **If the bridge must tell a real gate/runner person from an in-box process, it needs the gate's
  signature.** The gate/runner would sign the person envelope (or issue a signed member token like
  `signMemberToken`) and the Host would verify it. A symmetric secret stored in the box for the
  Host is readable by the same-user box app, so the robust form is an asymmetric gate signature
  verified with a public key in the Host, or a gate-only reachable channel that box processes
  cannot use. This is a security decision for the owner/coordinator before building; without it,
  the bridge assumes a process in the box is trusted with that box's prompt level and only external
  watchers are constrained.

### Which session is "main", and how a new one is made

- `main` is a literal DSH session id: `sessions/main/...` maps one-to-one to DSH session `main`.
  It is the thread WebBoxes already uses (`THREAD = 'main'`).
- `main` is created lazily on the first bridge call (`status`, `entries`, `watch` or `submit`) with
  `sessionController.create({ sessionId: 'main', cwd: appRoot, agentPreset: 'acryl-blends' })`.
  DSH's `ensureSession` adopts an already persisted `main` or an already live Agent; it is
  idempotent and is the single owner of the session's writer lock.
- Every other DSH session id works the same way at `sessions/:id`: a new id passed to `submit` (or
  opened by the editor's `+ Chat`, DSH-minted `session-<uuid>`) is created/resolved through the
  same `sessionController` method. There is no side table mapping WebBoxes threads to Host ids.
- `main` is a normal DSH session: it appears in the editor's History (`real-chats`) once it has a
  turn, can be opened as a tab, and `branch-chats.json` records it on the branch checked out at
  its first turn like any chat. When the editor has `main` open and the bridge submits a turn,
  both use the same live Agent through `ctx.sessionController`/`ctx.agents`; there is one agent and
  one writer.
- Session ids accepted by the bridge: `/^[A-Za-z0-9_-]{1,80}$/`, matching WebBoxes' `THREAD` rule
  and DSH's path encoding. Unknown/invalid ids answer 400 `bad_session_id`; if another process
  owns a persisted session, map DSH `SessionAlreadyOwnedError`/`session/writer-held` to 409
  `writer_locked` (the durable server's code).
- DSH's default model and the app's `acryl-blends` preset apply as they do to an editor chat.
  The box's model key reaches the Host through the existing `DEEPSEEK_API_KEY` / model proxy
  environment; no key is stored in a session entry.

### Event stream and entry projection

The durable contract's entry shape is preserved so WebBoxes `durable-entries.ts` and
`finishDurableTurn` keep working while their transport moves to the Host.

- **Cursor / entry id:** the DSH committed event `seq` (a positive integer in the session log).
  It is monotonic, survives a Host restart and is the same number for every client. `entries`
  returns events with `seq > after` (`after` defaults to 0), ascending, at most `limit` (default
  200, 1..1000). `watch` uses the same cursor from `?after=` or `Last-Event-ID`.
- **Projected entries (pure function from DSH events):**
  - `user/message` with a human source (`user`, including DSH's `user-rpc` source) ->
    `{ id: seq, kind: 'chat.mention', data: { author, name, text, requestId, turn? } }`. Injected
    context messages (`agent-instructions`, `runtime-context`, `skill-catalog`, `time-context`,
    `tmux-context`, etc.) are not projected as chat entries. `requestId` is `source.rpcId` when
    present; `author`/`name` come from the bridge's speaker note for that request id and the
    frame's existing `TurnSpeakers` (see Speaker below).
  - `assistant/message` -> `{ id: seq, kind: 'pi.assistant', model: [{ role: 'assistant', content: [...] }] }`,
    translating DSH content blocks to durable model blocks: `text` stays `text`, reasoning becomes
    `thinking`, DSH `tool-call` becomes `toolCall` with `id`, `name`, `arguments`. `assistant/attempt`
    and `assistant/chunk` are not entries (only committed model-visible messages are).
  - `tool/result` -> `{ id: seq, kind: 'pi.tool-result', model: [{ role: 'toolResult', toolCallId, toolName, content: [{ type: 'text', text }], isError }] }`.
    `toolName` is resolved from the matching tool call in the projected journal when DSH's result
    message does not carry it.
  - `agent/inbox/spliced`, `turn/start`, `turn/end`, `step/start`, `step/end`, `request/header`,
    `system/message`, `workspace/changes`, titles and other bookkeeping stay in the DSH log for
    the DSH client/host plugins and are not entries. Status/submission derivation below reads
    those boundary events.
- **`submit`:**
  - Validate `content` (non-empty string; same size bound as durable server, 1 MB body), optional
    non-empty `requestId`, `whenBusy` in `queue|steer|reject`, `sender` shape.
  - Use `requestId` as DSH's `SessionRequestId`. Call
    `sessionController.prompt({ sessionId, requestId, mode: whenBusy === 'steer' ? 'steer' : 'queue', content: [{ type: 'text', text: content }] })`.
    DSH persists the request id on `user/message.source.rpcId`; submitting the same id again is
    idempotent in the live agent and, after a restart, by reading the session log. A resubmit
    returns the current status and does not queue a second prompt. `reject` answers 409 `busy`
    when the Agent is running (DSH has no reject mode; check `agent.status`/session status).
  - Derive status from the DSH log for that request id: no matching `user/message` yet -> `queued`;
    its turn open (no `turn/end`) -> `placed`; `turn/end.reason.kind === 'completed'` -> `done`;
    any other end (`aborted`, `error`, `blocked`, `max-tokens`, `interrupted`) -> `unanswered` with
    a `reason` string. This is what makes WebBoxes' existing `finishDurableTurn` polling loop work
    unchanged.
  - `submissionId` is a stable positive integer per session+requestId (derived from the
    user/message entry id or a small Host counter); `wait: true` resolves when the turn ends or
    the request signal aborts.
- **`watch`:** SSE frames `id: <n>\nevent: entry\ndata: <record JSON>\n\n`, optional
  `event: presence` with watcher list, `: ping` keep-alive every 15 s. A watcher first reads the
  committed log past its cursor, then subscribes to `session/event`; the pump is serialized so a
  commit cannot be skipped or duplicated between the read and the subscription. Closing the
  request or disposing the Host ends the stream. `Last-Event-ID` reconnects without replaying a
  committed entry.
- **`abort`:** if the Agent is running, call `sessionController.cancel({ sessionId })`. DSH records
  `turn/end { reason: { kind: 'aborted', reason: { kind: 'user' } } }` and closes the running tool
  call; `submit` then reports `unanswered` and `entries` shows the interrupted assistant/tool
  state. `{ stoppedBy }` uses the authenticated actor or `'unknown'`. DSH persistence rejects
  unknown custom event types, so the sidecar's `app.stopped` entry is not fabricated; who stopped
  a turn is Host attribution metadata (same speaker note mechanism), a small documented parity
  difference.
- **`status` / `inbox`:** `running` from the live Agent/session turn state, `queued` from the DSH
  inbox projection, `viewers` from open bridge watch streams, `lastEntry` the highest committed
  DSH `seq`. `inbox` projects pending user messages with sender/content and `followUp`/`steer`
  mode. There is no `wake` value for a DSH session (DSH has no timer/wake model); if a consumer
  needs the durable field, answer `wake: null` rather than inventing one.

### How the box page chat, MCP tools and editor see the same turns

- **One source of record:** DSH's session log for the session id. Every client reads or writes
  that log through the live Host; nothing is mirrored into a second chat store for a bridge box.
- **Editor:** the DSH client already follows `/api/session/*` and `/api/remote.mux` for every live
  session. A prompt submitted by `box_agent_send`, the box page or another box enters the same
  DSH Agent inbox, so the editor sees `turn/start`, the user message, streaming assistant output,
  tool calls, the answer and auto-save versions live. A turn typed in the editor is committed to
  the same log, so bridge `entries` and `watch` clients see it at once. Opening `main` in History
  attaches to the same live Agent; closing the editor tab does not stop a bridge turn.
- **Speaker attribution:** bridge submits know the authenticated person. Before prompting, the
  bridge records that person (and request id) in the same speaker registry the frame already
  serves at `/api/acryl-blends-frame/speaker`; `AskedBy` under the answer then reads the same name
  for turns started by box page/MCP, and projected `chat.mention` entries carry it for box page
  and MCP readers. `TurnSpeakers` needs a request-id (or user-message) association in addition to
  its `turn/start` race, so a queued steering message gets its own sender. Persisting names
  across a Host restart remains the T108 open item; this design does not dip into it beyond not
  losing the bridge's own sender note while the process lives.
- **Box page chat (after platform cutover):** page messages read from Host `entries` for `main`
  and send through `submit`; it no longer needs `webbox_messages` as the chat source. The page's
  existing displays (steps, commit, from) need a small projection from Host entries plus the
  platform's task/commit follower. Old boxes without the bridge keep the current loop/sidecar
  path.
- **MCP (`box_agent_send`, `box_agent_task`, `box_agent_chat`, `box_session_watch`,
  `box_agents_list`, box-to-box `ask_box_agent`):** `box_agent_send` submits to `main` with the
  requester as sender and keeps a `box_agent_tasks` row; `box_agent_chat`/`box_session_watch`
  read Host `entries` (and task rows); task progress, timers, `ask_box_agent`, file/broker tools
  must be offered by the Host agent for full parity. The box container already has the broker URL
  and box token, so the Host can load the same platform tool list the sidecar loads and call it
  with the active prompt's request id. This is a required part of the WebBoxes cutover, not part
  of the Host bridge's session contract.
- **Attachments and non-text content:** the durable contract's `submit.content` is a string.
  Bridge-submitted prompts are text. A DSH editor message with image/file blocks is still
  committed to the same session log and editor; the projection includes its text blocks and does
  not pretend the bridge can redeliver attachment receipts. Extending the contract for images is
  a later decision.
- **Other boxes:** `ask_box_agent` and box-to-box messages already go through `submitTask` ->
  `runTurn` server-side; after cutover they submit to the target box's Host session `main` like a
  person, with the sender label recorded in the prompt/metadata.

### Host restart and failure behavior

- **Committed history survives.** DSH's JSONL persistence is the store; restarting the Host
  reopens `main` and every other session with its events, ids and order. The bridge has no state
  of its own that must be rebuilt; the next request adopts/resumes the persisted session through
  `sessionController`.
- **Streams:** SSE watchers disconnect. A client reconnects with `Last-Event-ID`/`?after=` and
  receives every committed entry after that cursor from the log. `entries` is the catching-up
  path if a watcher was away.
- **A turn that was running when the Host stopped is not auto-resumed.** DSH's crash recovery
  closes the open turn with `turn/end { reason: { kind: 'interrupted' } }` and synthesizes the
  unknown-outcome result for an in-flight tool call. A polling `submit` sees `unanswered`; no
  tool is repeated automatically. The person/MCP caller sends a follow-up (or a future
  auto-continue feature handles it). This is the main behavioral loss compared with the durable
  sidecar and is called out in the WebBoxes cutover notes.
- **In-flight bridge prompt admission:** `requestId` persisted as DSH `source.rpcId` makes a
  retried submit idempotent across restart if the prompt had been admitted; if it had not been
  admitted, it is simply queued once on retry. A torn request cannot create two turns.
- **Speaker/viewer in-memory maps reset:** committed turns and `chat.mention` text remain; names
  of turns from the frame's in-memory `TurnSpeakers` are lost, same as the T108 open item today.

### Cutover order

1. **Host first (ACRYL).** Ship the bridge inside `@acryldev/blends-frame` with the capability
   probe, fail-closed box auth, projection, SSE and tests. The editor stays on DSH chat and is
   unaffected; a plain local app has no bridge; old boxes without the bridge keep loop/sidecar.
   Host `main` can be exercised alone with scripted tests before any WebBoxes switch.
   For an existing box whose sidecar already has `main.sqlite` (`<box home>/sessions/main.sqlite`):
   before switching that box's `main` to Host, stop its sidecar agent process and convert the
   durable turns once into a new DSH session `main` using the existing
   `@acryldev/session-move` helpers (`readDurableTurns` + `dshEventsForTurns` /
   `appendTurnsToDshSession`). Archive/rename the sidecar file after a successful conversion. If
   conversion refuses (for example an unsupported entry), leave that box on the sidecar and report
   the refusal; never run both writers on one thread.
2. **Runner proxy (WebBoxes).** Add bridge detection via `capabilities`; when present, route
   `GET /sessions/:id`, `POST submit`, `GET entries`, `GET watch`, `POST abort` and `GET inbox`
   to the Host app port with the person envelope, awake/use accounting and `Last-Event-ID`
   forwarding. Keep `import`, `release`, `workspace` (and old Hosts) on port 7480 with
   `ensureDurable`, so session-move works during the transition.
3. **Box page and MCP (WebBoxes).** Switch box page transcript, `box_agent_chat`,
   `box_session_watch`, `box_agent_send`/tasks, box-to-box sends and loop-engine boxes to the
   Host session `main`; expose platform tools to the Host agent and move task/commit following
   there; stop mirroring chat into `webbox_messages` for bridge boxes. After no caller uses the
   sidecar chat store, retire the sidecar for chat (it can remain only until session-move moves).

## Cordis mini-design (ACRYL implementation, for the review)

### 1. Capability and plugin boundary

The capability is "the Blends frame's box agent session bridge": a Host HTTP/SSE projection of
DSH session operations for WebBoxes. It belongs to `@acryldev/blends-frame` because that plugin
already owns the frame's Host routes, the app root and the `session/event` listener for auto-save
and speakers; a new package or Loader row would add composition surface without independent
lifecycle. The bridge is a module (`src/box-agent.ts`) wired by the frame Host half, row id stays
`@acryldev/blends-frame` (its package name).

### 2. Provides and consumes

- Provides: routes under `FRAME_API_PREFIX/agent`; no new Cordis service or event.
- Consumes: existing `router`/`routerHttp`/`appInstance`; DSH services read through optional
  `ctx.get()`/`ctx.inject()`: `sessionController`, `sessionPersistence`, `sessionQuery`,
  `sessionProjections`, `agents`. `currentPerson()` from `@acryldev/node-server/person` for the
  gate envelope. The frame's own `TurnSpeakers` (extended with request-id matching) is passed to
  the bridge.
- When DSH session services are absent (a composition with the frame but no chat driver), the
  bridge routes answer 503 or are not mounted; they never fabricate a session or a second log.

### 3. Effects and disposal

The bridge is created inside the frame's existing `ctx.effect`; a `ctx.inject(['sessionController'], ...)`
child effect or the existing frame effect owns:
- route registration (removed on unload);
- the `session/event` subscription used by watchers (removed on unload);
- one abort controller and subscriber set per open SSE watch stream; disposal ends every stream
  and clears timers;
- pending `wait: true` and status waits, rejected/resolved on disposal.
No sockets, files or timers are opened by the bridge. Repeated mount/unmount leaves no watcher,
timer or subscription; provider swap of `sessionController` unloads and remounts the bridge cleanly.

### 4. Configuration and composition

No new config fields or Loader rows. The frame row keeps one Host instance. Bridge routes are
enabled only in a WebBoxes box (`WEBBOX_ID` set) or a test-injected box flag; an ordinary local
app has no bridge and keeps DSH chat untouched. The capability probe answers from the same mount
so the runner can feature-detect old Hosts. WebBoxes's `agent_engine` setting no longer selects a
chat engine for a bridge box once cutover is done; old boxes keep their loop/durable paths.

### 5. Events and durability

No new Cordis events; the bridge observes DSH `session/event` and reads DSH persistence. The DSH
JSONL log is the durable record; entry ids are DSH `seq`, prompt identity is DSH `source.rpcId`.
The bridge keeps only small in-memory maps (request-id to sender, active watch viewers, submission
counters); names persistence is the existing T108 open item. SSE entry frames are written only
after the DSH event is committed.

### 6. Verification

- Pure projection tests for DSH event -> durable entry mapping (user/assistant/tool result,
  reasoning/tool-call translation, skipped bookkeeping, cursor paging, status from turn events,
  request-id idempotency).
- Gateway tests with a scripted session controller: route validation, capability probe, fail-closed
  no-gate refusal in a box, watch level read-only and prompt allowed, submit queue/steer/reject,
  abort, SSE resume from `Last-Event-ID`, restart/recreate gateway, disposal ends streams.
- A real DSH profile test (real Loader composition, like `session-controller-close.spec.ts`):
  create `main` through the bridge, prompt, read entries, watch live events, abort, open the same
  session through the editor's DSH controller and read the same turns, dispose/rebuild the Host
  and prove history/status survive and an interrupted turn closes `interrupted`.
- A real-box proof after implementation: patch a throwaway sandbox box with built
  `@acryldev/blends-frame`, call the bridge through the gate and runner with watch/prompt levels,
  verify the editor shows a bridge-submitted turn and the bridge returns an editor-submitted turn,
  restart the box and reconnect a watch cursor.

## Proposed FR-006c section (webboxesai)

Proposed addition to `specs/039-shared-box-hosted-anywhere/spec.md` FR-006c, for the coordinator
to place in that spec after acceptance:

> **FR-006c implementation (proposed 2026-12-20).** The one agent's sessions stay the frame Host's
> DSH sessions; the Host exposes them in the durable session-server contract's shape under the
> frame's existing app port (`PORT`, the runner's `webboxes.appPort`), at
> `/api/acryl-blends-frame/agent/sessions/:id/{submit,entries,watch,abort,inbox}` (plus `GET`
> status and a capabilities probe). `main` is the literal DSH session id used by the box page and
> MCP; it and every other Host session id are created or adopted lazily through DSH's session
> controller, so the editor and all clients share one live agent and one DSH log. Entry ids are
> DSH event sequence numbers; the SSE stream resumes from `Last-Event-ID` or `?after=`. Auth is
> the gate's existing `x-webbox-person`/`x-webbox-name`/`x-webbox-level` envelope: watch is
> read-only (no submit or abort), Prompt and above may prompt and abort; the runner forwards the
> acting person's envelope and the bridge fails closed without it. The Host persists the session
> in DSH's JSONL log across restarts; an interrupted turn closes `interrupted` and is not
> auto-resumed (the caller continues it). The box page chat, `box_agent_send`/tasks,
> `box_agent_chat`, `box_session_watch` and box-to-box messages become clients of the Host
> session `main`; platform tools and task/commit following move with them. Cutover order: the Host
> bridge first (old boxes keep loop/sidecar), then the runner durable proxy routes the six session
> endpoints to the Host when the capability probe answers and keeps session-move's
> import/release/workspace on the sidecar, then the box page and MCP switch to Host entries and
> stop mirroring chat into `webbox_messages`. Existing sidecar `main` history is converted once
> into DSH `main` before a box switches; the sidecar chat store is retired when nothing calls it.
