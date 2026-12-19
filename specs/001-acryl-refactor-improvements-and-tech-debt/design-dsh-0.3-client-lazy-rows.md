# DSH 0.3 client rows loaded on first use: groups A, B, and C1

Date: 2026-12-19. Groups A and B landed on `main` (branch `feat/dsh-client-lazy-rows` from
`origin/main` at `386f4ee2c`). Group C1 extends them on `feat/dsh-client-lazy-chat-extras` from
`origin/main` without patching any DeepSeek Harness source.
Follows the DSH 0.3 first-page measurement on a fresh blank app: the application client-plugin
combos carry 69 rows (8,486,473 B decoded, 1,332,129 B brotli q11), 58 of them DSH rows
(7,771,503 B decoded). The lazy groups defer the lowest-risk rows and the approved C1 split:

- **Group A, Settings panes:** `ui-settings-general` (102,048 B), `ui-settings-models` (274,955 B),
  `ui-settings-session-log` (5,411 B), `ui-shortcuts` (110,696 B). Together 493,110 B decoded.
- **Group B, viewers:** `ui-trajectory` (388,835 B), `ui-sidebar-documentpreview` (207,145 B),
  `ui-open-in-app` (44,061 B), `ui-plan` (37,331 B). Together 677,372 B decoded.

- **Group C1 display rows:** `ui-tool`, `ui-attachment`, `ui-goal`, `ui-message-feedback`,
  `ui-deliverables` are lazy. The two live-event rows, `ui-approval` and `ui-user-questions`,
  stay boot-enabled: they answer the host `approval/request` and `user-questions/request`
  waterfalls and must never miss an event (the live-event rule below).

Groups A and B together remove 1,170,482 B decoded (13.8% of the application combos) and about
184.7 KB brotli q11 (241.8 KB q4) from the fresh first page. Group D stays measure-only; C1
removes the five display rows from first paint while its two live rows remain booted.

## First-page duplicate RPCs (measured 2026-12-19; not built)

- **Duplicate first-page RPCs:** a fresh blank app calls `agentPresets/list` 4 times (three independent `ui-agent-preset` stores plus the first `connection/reset` refresh; 165 B decoded / 339 B wire each) and `settings/describe` twice (eager mirror read plus first-reset rerun; deliberate per DSH `startup-rpc-budget.e2e.ts`). The calls start after first paint (FCP median 78 ms vs RPC starts 162-301 ms).
- **Why not:** an optimistic frame-side cache simulation (4->1 and 2->1) moved frame-ready 302.9 -> 288.5 ms (within run noise) and saved ~7.3 KB of 1,680,232 B first-page wire (0.4%); a safe generation-aware cache only reaches 4->2 (678 B). Do not build; ask upstream DSH to coalesce `agentPresets/list` across its stores and keep `settings/describe` at 2.

## Cordis mini-design

### 1. Capability and plugin boundary

Lazy admission of DSH client rows belongs to the framework launcher composition, the generated
`scripts/ide-host.mjs` built from `framework/packages/cli/src/ide-profile.ts`, because that file
already owns the DSH Loader row list (`CLIENT_ROWS`) and the host composition. The browser half of
the frame (`@acryldev/blends-frame` client plugin) owns the UI intent: which user action is the
first use of a lazy surface. No DSH package, no DSH client bundle and no `deepseek-harness/` file
is modified.

The launcher keeps each lazy row in its Loader composition with `disabled: true`. DSH 0.3's
`client-modules` already ignores disabled entries (`processOne`: `entry.fiber === undefined ||
entry.disabled`), so the row is absent from the boot graph, the initial `/plugins/??` combo and
the browser's Cordis entries. When the frame asks for a group, the launcher enables only rows in
the fixed lazy set through the ordinary Cordis Loader (`ctx.loader.update(rowId, { disabled:
false })`, then `loader.await()`). `client-modules` recomposes the graph, `client-hmr` pushes it
over the existing live channel, and `ClientEntries.sync` creates the entry; `ClientModuleSystem`
loads the row's single-resource combo (`/plugins/??<package>/client.js&rev=...`) on demand. This
uses existing Loader composition and existing HMR, not a parallel loader, service, or event bus.
No new Cordis service is introduced: the seam is one authenticated host route plus a client helper,
and no other plugin consumes a named capability.

### 2. Provides and consumes

The generated launcher provides:

- An authenticated `POST /api/acryl-frame/client-rows` route on the frame router, accepting JSON
  `{ "ids": ["ui-settings-general", ...] }` and answering `{ "rows": [...] }`. Every id is
  validated against the static lazy set before any Loader call; unknown ids answer 400 and enable
  nothing. The request is authenticated by the frame cookie (`acryl_frame`), the same credential
  the host registers with DSH connection authentication and issues at the token exchange; a
  missing or wrong cookie answers 401. The route is idempotent and `cache-control: no-store`.
- A page-request reset hook on DSH's `webserver/request` waterfall: for a fresh document request
  (`GET /` or `/index.html` without the `token` exchange), it disables every lazy row through the
  Loader before the page handler renders `__DSH_BOOT__`.

It consumes the Cordis Loader (`ctx.loader.entries()`, `update`, `await`), the existing
`frameAuth.matches()` cookie check, `client-modules`' disabled-row scan and the existing DSH HMR
stream. It does not require DSH source edits.

The frame client provides `ensureClientRows(ids)`: a same-origin `fetch` to the ensure route,
coalescing concurrent requests per group and marking a group ensured only after a 2xx answer; a
failed request clears its pending promise so a later first-use can retry. `ensureChatExtrasRows()`
asks for the five C1 display rows; `ensureToolRow()`, `ensureGoalRow()` and
`ensureAttachmentRow()` ask for a single display row for projection and attachment-input
triggers. The frame client already injects `slots` and `theme`; it reads the optional `sessions`
and `sidebarRight` services through existing `ctx.inject` scopes, so a frame without them still
boots and the lazy triggers are no-ops.

The DSH client rows keep their existing provides and consumes. The moved rows' hard Inject
requirements (settings shell, document preview, trajectory, plan, open-in-app) are all provided
by rows that remain active. `ui-settings` (configForms/settingsSchema), `ui-sidebar-right`
(sidebarRight/sidebarRightTabs), `ui-sidebar-documentpreview`'s optional `documentPreviews` service
and the optional slots are already optional from their consumers' side; none of the always-active
rows hard-inject a service provided only by a lazy row.

### 3. Effects and disposal

- Loader row updates are owned by the Cordis Loader and the host context. The reset hook is an
  effect-owned listener (`ctx.effect(() => ctx.on('webserver/request', ...))`), removed when the
  host disposes. The ensure route lives on the host's router and is disposed with its plugin
  context.
- Loader mutations are serialized through one promise chain per host, so a document reset cannot
  interleave with a late ensure request from the page being unloaded. A reset awaits the Loader
  before calling `next()` so the boot graph and initial combo served to the fresh page already
  exclude the lazy rows. A reset error is logged and does not break page serving; an ensure error
  answers 500 JSON without leaving the request pending.
- **Reload policy (decided):** the initial composition marks lazy rows disabled. A page document
  request re-disables any lazy rows enabled earlier in the host process only when no page
  connection is live, and the rows also reset when the live page connection count drops to zero
  (the last page closed). Live page connections are the open gateway stream WebSockets on
  `/api/remote.mux` (the DSH client connection channel), counted by the web server's upgrade
  tracker (`webServer.liveUpgrades(path)`; `webServer.onUpgradesEmpty(path, listener)` fires on
  the last close). There are no request-header heuristics. With a second page open, a new tab
  load or a reload leaves the rows enabled so the first page's Settings, previews and other
  surfaces stay mounted; once the other pages close, the last close or the next zero-live
  document request resets. If a reload's document GET races ahead of its old page socket close,
  the page boots with the rows already enabled (only a bigger first page, never a broken or
  unloaded surface); the old socket close then resets the rows and the HMR graph sync removes
  them, so the page ends with the lazy rows excluded. The reset at zero can only run before the
  new page's gateway socket is open, which is before any of its ensures, so a later ensure
  (including the frame's first-use trigger for a restored nonblank session) re-enables what that
  page needs in serialized order after the reset. Host state is process memory only.
- Client-side effects: the settings launcher bridge is a small observable owned by the frame
  client; it binds the DSH `settings.launcher` props when the settings shell mounts, removes the
  binding on unmount, and opens Settings once the group A rows render. Its window
  `OPEN_SETTINGS_EVENT` listener is disposed with the frame plugin. `ensureClientRows` holds only
  an in-flight promise per group, no timer, socket or durable resource.
- When the host or a client fiber is removed, the Loader disposes the enabled rows in normal
  Cordis order; repeated enable/disable cycles leave no duplicate row and `client-modules` prunes
  removed entries. The launcher does not write `settings.patch.yml` or any profile file.
- C1 live rows (`ui-approval`, `ui-user-questions`) are not in `lazyClientRowIds`, so neither the
  document reset nor the last-page-close reset can disable them, and the ensure route refuses
  their ids. C1 display rows are reset and re-enabled exactly like groups A and B.
- The attachment-input listener is a window `drop` / `paste` / `change` capture listener owned by
  a frame client effect and removed with the frame fiber; it only calls `ensureAttachmentRow()`
  when files are present. The session watcher and its `sessions.list` subscription are disposed by
  their `ctx.inject(['sessions'], ...)` effect.

### 4. Configuration and composition

The `CLIENT_ROWS` array stays the complete ordered client-row list (including the rows apps
already have in their generated `scripts/ide-host.mjs`); a new exported `LAZY_CLIENT_ROWS` selects
the thirteen rows by their stable Loader row ids (A, B, and the five C1 display rows). The generated host script embeds the lazy ids and
builds `hostLayer` with `clientRows.map(row => lazyClientRowIds.has(row.id) ? { ...row, disabled:
true } : row)`. Existing apps regenerated by the CLI keep their own rows and configs through
`mergeHostClientRows`; the same id mapping marks the lazy rows disabled there without duplicate
rows. An app that removed a lazy row still boots; an ensure for that missing row answers 500.

The frame client keeps three fixed groups keyed by the same row ids (`SETTINGS_CLIENT_ROWS`,
`VIEWER_CLIENT_ROWS`, `CHAT_EXTRA_CLIENT_ROWS`) and calls `ensureClientRows` with those ids; the
ensure route checks the host-side lazy set, not a client-supplied trust decision. Group D remains
in the measured set and is not made lazy.

First-use triggers in the frame client:

- **Group A (Settings):** the top bar always renders the frame's gear. Before the DSH settings
  shell mounts, it is a frame-owned fallback button with the same class, aria label,
  `aria-expanded=false`, and DSH rail geometry; once the settings row mounts, the existing
  `settings.launcher` bridge renders the real DSH launcher and the fallback disappears. A click
  (or the window `OPEN_SETTINGS_EVENT`, which the door's frame control uses) calls
  `ensureClientRows(SETTINGS_CLIENT_ROWS)`, waits for the settings shell to bind, and opens the dialog.
  The existing `openAgentsSettings` effect runs when Settings opens as before.
- **Group B (viewers):** ensure once on the first real chat/viewer use: opening or creating a
  chat through the frame's own controls (chat row, History row, `+ > Chat`, chat tab), opening the
  right sidebar's Panel tab or a DSH sidebar open, or the first prompt/turn start in a session
  (`sessions.list` running transition after the initial snapshot). The first nonblank chat needed
  for a restored session is covered by opening it; a fresh blank first page does not load B. The
  trigger is fire-and-forget, logs a failed ensure, and coalesces concurrent calls; DSH's own tab
  and view entries render when the rows activate. Trajectory's `conversation.view` tab and Plan's
  composer controls are registered by these rows, so the trigger runs before the user can open
  those surfaces.
- **Group C1 display rows:** triggered only by host session state or first use, never by a click
  for the live path:
  - Any session with host state `running: true` (the `sessions.list` summary updated from the
    host's `api-session/status` running transition and present on a restored list snapshot) or a
    restored nonblank current session (`blank: false`) ensures all five display rows. This covers
    the first turn of a fresh blank page before the turn's tool calls, deliverables, feedback,
    goal, or attachments are drawn; the booted live rows show their approval/question card even
    while the display rows are loading.
  - Any session whose host projection `userQuestions.active` is non-empty (a timed question after
    timeout or a restored continued question) ensures `ui-tool` so the tool row reopens its card;
    `ui-user-questions` itself is booted.
  - Any session whose host projection `goal` is non-null ensures `ui-goal`.
  - A window `drop` / `paste` / `change` carrying files or a file input selection ensures
    `ui-attachment` for the composer draft rail and drop overlay on a blank composer.
  These triggers run on mount, on the first populated list snapshot, and on list transitions
  (new running session, opened/became nonblank, new active question or goal session); failures
  are logged and coalesced like groups A and B.

This keeps every lazy row out of the initial combo; the only ids the ensure route can act on are
the thirteen in `LAZY_CLIENT_ROWS`.

### 5. Events and durability

No new event type or durable fact. The row graph change travels through the existing DSH
`/plugins/events` live stream (`client-hmr`), and the browser materializes the row from its
single-resource URL. Loader enable/disable state is in-memory composition state; it is not
written to the profile, session log or settings document. A fresh page document request resets
the flags only when no page connection is live, and the last page connection close also resets;
each ensure/disable is serialized. The route is idempotent and does not affect session state or
model calls.

**C1 live-event rule (core).** `ui-approval` registers `ctx.remote.$on('approval/request')` and
`ui-user-questions` registers `ctx.remote.$on('user-questions/request')`. DSH's Gateway
re-delivers pending forwarded waterfalls to every new client event-stream generation and answers a
waterfall with `next()` when no client listener claims it, so a missing listener makes an approval
fail closed (`unavailable`) or a question fail (`NO_PROVIDER`). Cordis snapshots a waterfall's
listener list at dispatch (`vendor/cordis/src/events.ts`), so a lazy row cannot be loaded while an
event is in flight and then join it, and no host session signal can make a listener appear
synchronously. The client Gateway starts the remote-event stream only after `loader.await()`
(`ClientRemoteService` in `packages/api/gateway/src/client/index.ts`), so the two live rows stay
enabled in the boot composition and their listeners exist before any event, including pending
ones re-delivered after a reload, can arrive.

The exact host-side signal for the display rows is the host session running state emitted by the
session controller from `agent/status` (`api-session/status(sessionId, true)`, read as
`sessions.list` summary `running`); by host construction it precedes every approval or question
(`ApprovalService.request` requires an open turn and appends `approval/asked` inside it;
`ask_user_question` runs inside a tool call in that turn). Restored snapshots carry the same
running/nonblank state, and the `userQuestions` and `goal` host projections supply the two
explicit display triggers. There is no host-side hold: when an approval or question is raised
before the display rows finish loading, the booted live row still presents the card, and the
display rows catch up from session state.

`plugins/web-server`'s small `serveResource` cleanup for this branch is separate and does not
change these events: when buffering an immutable `/plugins` body throws before `writeHead`, the
request must answer a clean 500 instead of hanging, with a regression test for a resource stream
that errors while buffering.

### 6. Verification

- Unit and build checks for `@acryldev/web-server` including the resource buffering error test,
  `@acryldev/blends-frame`, and the framework CLI (`ide-profile` host script and client-row merge
  tests, including lazy ids and disabled mapping).
- `framework/scripts/verify-ide-host.mjs` (the PENDING boot test) runs in headless Chrome on a
  fresh scaffolded app: first paint has no required client entry pending, boots the two live-event
  rows, and its boot graph excludes all thirteen lazy rows; opening Settings loads each group A
  row once and renders the Models and Shortcuts sections; a viewer trigger loads each group B row
  once and their panel renders; a single-page reload ends with all thirteen lazy rows excluded
  (waiting for Settings to return to the frame-owned lazy gear and checking group B is absent, so
  either race outcome settles without a fixed delay); the ensure route refuses an unauthenticated
  request (401) and any id outside the lazy set, including the two live-row ids (400), and
  enables nothing. With two pages, page 1 opens Settings (group A loads) and page 2 loads fresh:
  page 1's Settings stays rendered and group A stays active. When page 1 closes and page 2
  reloads, the reset happens and page 2 ends with all thirteen lazy rows excluded.
- C1 live-event verification in `verify-ide-host`, against a loopback-only stub LLM server
  (`127.0.0.1`, random port, dummy key set only in the host process env of the scratch home, both
  cleaned up on exit and on failure): a fresh page boots the two live rows and no C1 display row;
  the first prompt on the fresh blank page makes the stub stream a `bash` call that strictly
  widens the sandbox (`sandbox_permissions: danger-full-access` + justification), so the host
  appends `approval/asked` and forwards `approval/request` immediately; the page ensures all five
  C1 display rows from the host running state, loads them once, and renders the approval card
  (`Waiting for approval`, `Allow once`, `Reject`) without any C1 click; reloading while the
  approval is still pending re-delivers the forwarded waterfall and shows the card again; Allow
  once completes the turn. The same stub then streams an `ask_user_question` call on the first
  turn of a fresh blank chat; the question card is shown and answered, completing the turn. The
  test asserts every stub request came from loopback, every stub request addressed the loopback
  host, every request carrying the dummy key was loopback, and the key never appeared in page or
  host output. The existing restored-nonblank-session check still ends with group B active.
- Fresh blank app, throwaway home, headless Chrome measurement after the change: first-page wire
  and combo sizes, lazy row requests only on first use, and compression unchanged.
- Full z370n gate (`node scripts/with-build-lock.mjs corepack pnpm run check`), then push the
  branch and report the sha and numbers. Group D stays measured only.
