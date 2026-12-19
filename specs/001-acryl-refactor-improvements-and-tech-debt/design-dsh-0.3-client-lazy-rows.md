# DSH 0.3 client rows loaded on first use: groups A and B

Date: 2026-12-19. Branch: `feat/dsh-client-lazy-rows` (from `origin/main` at `386f4ee2c`).
Follows the DSH 0.3 first-page measurement on a fresh blank app: the application client-plugin
combos carry 69 rows (8,486,473 B decoded, 1,332,129 B brotli q11), 58 of them DSH rows
(7,771,503 B decoded). Step 2 defers the two lowest-risk groups without patching any DeepSeek
Harness source:

- **Group A, Settings panes:** `ui-settings-general` (102,048 B), `ui-settings-models` (274,955 B),
  `ui-settings-session-log` (5,411 B), `ui-shortcuts` (110,696 B). Together 493,110 B decoded.
- **Group B, viewers:** `ui-trajectory` (388,835 B), `ui-sidebar-documentpreview` (207,145 B),
  `ui-open-in-app` (44,061 B), `ui-plan` (37,331 B). Together 677,372 B decoded.

Groups A and B together remove 1,170,482 B decoded (13.8% of the application combos) and about
184.7 KB brotli q11 (241.8 KB q4) from the fresh first page. Group D stays measure-only; group C1
(approvals and user questions) is out of this slice and must keep its live-event rule.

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
failed request clears its pending promise so a later first-use can retry. The frame client already
injects `slots` and `theme`; it reads the optional `sessions` and `sidebarRight` services through
existing `ctx.inject` scopes, so a frame without them still boots and the lazy triggers are no-ops.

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

### 4. Configuration and composition

The `CLIENT_ROWS` array stays the complete ordered client-row list (including the rows apps
already have in their generated `scripts/ide-host.mjs`); a new exported `LAZY_CLIENT_ROWS` selects
the eight rows by their stable Loader row ids. The generated host script embeds the lazy ids and
builds `hostLayer` with `clientRows.map(row => lazyClientRowIds.has(row.id) ? { ...row, disabled:
true } : row)`. Existing apps regenerated by the CLI keep their own rows and configs through
`mergeHostClientRows`; the same id mapping marks the lazy rows disabled there without duplicate
rows. An app that removed a lazy row still boots; an ensure for that missing row answers 500.

The frame client keeps two fixed groups keyed by the same row ids (`SETTINGS_CLIENT_ROWS`,
`VIEWER_CLIENT_ROWS`) and calls `ensureClientRows` with those ids; the ensure route checks the host-side
lazy set, not a client-supplied trust decision. Group D remains in the measured set and is not
made lazy. Group C1 is omitted and will need its own live-event rule.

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

This keeps every lazy row out of the initial combo; the only ids the ensure route can act on are
the eight in `LAZY_CLIENT_ROWS`.

### 5. Events and durability

No new event type or durable fact. The row graph change travels through the existing DSH
`/plugins/events` live stream (`client-hmr`), and the browser materializes the row from its
single-resource URL. Loader enable/disable state is in-memory composition state; it is not
written to the profile, session log or settings document. A fresh page document request resets
the flags, so there is no replay-critical fact to persist across reloads; two tabs compete only by
document request order, and each ensure/disable is serialized. The route is idempotent and does
not affect session state or model calls.

`plugins/web-server`'s small `serveResource` cleanup for this branch is separate and does not
change these events: when buffering an immutable `/plugins` body throws before `writeHead`, the
request must answer a clean 500 instead of hanging, with a regression test for a resource stream
that errors while buffering.

### 6. Verification

- Unit and build checks for `@acryldev/web-server` including the resource buffering error test,
  `@acryldev/blends-frame`, and the framework CLI (`ide-profile` host script and client-row merge
  tests, including lazy ids and disabled mapping).
- `framework/scripts/verify-ide-host.mjs` (the PENDING boot test) runs in headless Chrome on a
  fresh scaffolded app: first paint has no required client entry pending and its boot graph
  excludes all eight lazy rows; opening Settings loads each group A row once and renders the
  Models and Shortcuts sections; a viewer trigger loads each group B row once and their panel
  renders; a single-page reload ends with all eight lazy rows excluded (waiting for Settings to
  return to the frame-owned lazy gear and checking group B is absent, so either race outcome
  settles without a fixed delay); the ensure route refuses an unauthenticated request (401) and
  an id outside the lazy set (400) and enables nothing. With two pages, page 1 opens Settings
  (group A loads) and page 2 loads fresh: page 1's Settings stays rendered and group A stays
  active. When page 1 closes and page 2 reloads, the reset happens and page 2 ends with all
  eight lazy rows excluded.
- Fresh blank app, throwaway home, headless Chrome measurement after the change: first-page wire
  and combo sizes, lazy row requests only on first use, and compression unchanged.
- Full z370n gate (`node scripts/with-build-lock.mjs corepack pnpm run check`), then push the
  branch and report the sha and numbers. Group D stays measured only; group C1 remains for a
  separate slice with the live-event rule.
