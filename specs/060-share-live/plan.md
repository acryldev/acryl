# 060 Share live plan: the visitor listener (slice 1)

Status: slice 1 implementation and proof in progress. Feature spec: webboxesai `specs/042-share-live/spec.md` (FR-012, FR-013).

## Does the idea hold?

Yes. The normal port stays as it is. A second loopback listener exists only while the owner shares, and serves a router composition made only of
the app's own mounts, plus explicit app-support mounts (the app's own state keys). Framework routes are absent from that composition, so they are 404
by construction, over HTTP and WebSocket. The app's own code is marked at mount time (a context symbol inherited from the app's own plugins), so a
framework route added in a future release is not in the visitor composition unless someone explicitly marks it. Raw framework routes are not part of
the visitor surface.

## What was found in the code

### Routes: who owns what

- Every HTTP route in an app is either a **router mount** (`ctx.router.route(path, app)` from a plugin's context, owned by that plugin's fiber and
  removed when it unloads) or a **raw route** (`ctx.nodeServer.registerRaw/registerRawUpgrade`, used by `webServer.register` and
  `routerHttp.mount`). `Router.describe()` now lists every mount with its path, owner plugin name, routes and whether it is app-owned.
- **CORE app** (bare Small CRM, todo, ...): `createApp` mounts the app's manifest rows on one router; the app's own page plugins call
  `ctx.router.route` at the app's own prefix (`/` for Small CRM CORE, `/todo` for todo). Framework rows in the same process add framework mounts:
  `home` widgets, `extensions`, `plugin-share`, `door` (`/api/door/...`, a router wrapper that injects its page script, and `/__webbox/levels`) and
  `nodeServer` (the normal port). No frame, chat, agent, workspace or DSH routes exist in a CORE app.
- **Framed app** (Small CRM framed): the frame host mounts the frame plugins (`blends-frame`, DSH/agent/chat/workspace/settings/sign-in/versions/
  plugin-admin/...) on the same router at `/`, with raw routes through `webServer` (`page` serves `/`, `/assets`, `/favicon...`, DSH `/api` raw
  handlers, `routerHttp.mount` prefixes). The app's own rows are composed with `host: true`, mounted at `/app`, and a raw prefix `/app` is claimed
  by `routerHttp.mount('/app')`. So app pages are mixed into the same router as the frame; a visitor listener cannot just forward to the normal
  port.
- **App-owned marking**: `plugins/manifest/app-plugins.ts` tags plugins loaded from the app's own `plugins/` folders; `compose` mounts them under a
  context carrying `APP_OWNED` (`Symbol.for('@acryldev/app-owned')`). `plugins/extensions` mounts dynamically installed app extensions under the
  same marker. `Router.route` reads the caller's context marker, and an explicit `{ app: true }` option is available for app code that is not
  loaded through the manifest (template route rows). Framework plugins never carry the marker, so their mounts are not in the visitor view.
- **Raw routes** carry no visitor view: `nodeServer.registrations()` lists raw exact/prefix/upgrade registrations with owner and appOwned, and the
  visitor listener does not run raw routes. An app that needs a raw route on the visitor surface would need an explicit opt-in; none of Small CRM
  uses one.

### State and live updates

- Small CRM 0.1.3 keeps its data in its own `ctx.crm` service and repository; it has no state plugin and no live page updates in the release
  fetched from the registry (its pages are full HTML responses; the pipeline's small script only posts a drag/drop form). Its pages do not load
  framework scripts or assets (CSS and the tiny script are inline), and it writes only same-app paths under `shell.prefix` (`/app/...` when framed,
  `/...` when CORE). The proof adds a small app-owned live route/plugin in the throwaway copy to exercise the listener's stream path; this is a
  property of the listener, not a claim that Small CRM 0.1.3 ships live updates.
- Apps that use the framework state plugin (`todo` template, `state` example plugin) create cells in app plugins. The visitor surface exposes a
  restricted `/api/state` **app-support mount**: `GET /api/state` lists only app-owned keys, `GET /api/state/<key>` and `/events` answer only
  for app-owned cells, and the `/api/state/ws` socket's `sub` accepts only app-owned keys. Framework cells (for example the extensions cell or
  frame presence) stay 404/`no such state`; the normal `/api/state` mount is unchanged and stays framework-owned. The state client script
  `/api/state/client.js` is the one static framework asset the support mount serves, because an app page importing it needs it.
- Other live updates an app writes itself (SSE, streaming responses, its own WebSocket route) are ordinary app-owned router mounts; they work on
  the visitor listener through the same restricted router and its own `UpgradeHub`. Upgrade handlers written for the normal node server/router-http
  keep working because the WebSocket adapter reads its handshake bindings from whichever `UpgradeHub` attached the request.

### What app pages load from framework paths

- CORE Small CRM pages: no framework paths; everything is inline or under the app's mount.
- Template blank/todo pages: the optional door script `/api/door/page.js` is framework; on the visitor listener it 404s (no door), which is
  correct: a visitor must not drive the page through the door. A page that follows state through `/api/state/client.js` gets the support route
  above. Frame assets (`/assets/...`), DSH client modules (`/plugins/...`, `/api/client-modules/...`), and every other frame path are absent.
- App client modules served by the app's own `clientModules(...)` route are app-owned router routes and work unchanged.

### A shared page at another address

- **Host header**: the visitor listener preserves the `Host` header from the request (for the later tunnel: the public `<appid>.webboxes.ai`
  host, or loopback in direct tests); it never routes on `Host` and never trusts forwarded headers. Every `x-webbox-*`, `x-forwarded-*`,
  `x-acryl-*`, `x-real-*`, `forwarded`, `via`, proxy and client-ip header from outside is dropped before the router and before upgrades.
- **Identity**: every visitor request runs in `runAs(VISITOR, ...)`; `currentPerson()` returns `{ id: undefined, name: 'Visitor', level: 0,
  visitor: true }`, never `undefined` (which means a local person with full rights in the normal Host). `personOf` can never produce level 0;
  the normal gate headers cannot reach the visitor composition.
- **Absolute links and the framed prefix**: the framed app registers under `/app` and writes links/redirects under `/app`. When all app-owned mounts
  share one non-root prefix, the visitor listener maps `/` to that prefix and maps root-relative paths under it while also accepting the already
  prefixed paths, so `/pipeline` and `/app/pipeline` both reach the app and its own `/app/...` links keep working. CORE apps mount at `/` and need
  no mapping.
- **Cookies and the app's own sign-in**: responses pass through unchanged, including `Set-Cookie`; because the public address is the app's own
  origin, host-only cookies and the app's own sign-in work on the shared address. The listener does not merge or read WebBoxes cookies; the frame's
  sign-in routes are absent. App routes that insist on a loopback `Host`/`Origin` (`loopbackOnly`) see the loopback authority in direct tests;
  when slice 2's tunnel forwards a public host, it must either present the app with a declared trusted front or rewrite Host/Origin deliberately,
  and that choice belongs to the tunnel slice, not this listener.

## Cordis mini-design

1. **Capability and boundary**: `SharedAppServer` (`@acryldev/node-server`, service `ctx.sharedApp`) owns one optional loopback listener. It
   provides `start(options?)` and `stop()`; it never starts in `apply`. The app's own routes remain owned by their plugins on `ctx.router`; the
   visitor view is a read-only subset of those mounts, not a second route system.
2. **Provides and consumes**: provides `sharedApp`; consumes `router` (`describe`, `fetchApp`) and optional app-support mounts already on the
   router. Does not consume the gate, frame, door, state or any framework service directly.
3. **Effects and disposal**: `start()` opens the HTTP server and its `UpgradeHub` inside the calling `ctx.effect`; the disposer calls `stop()` for
   that generation. `stop()` is idempotent, closes the hub, the listener and every tracked socket (including upgraded ones), and resolves once the
   port is closed. Disposal of the owning context closes the listener.
4. **Configuration and composition**: `start({ port, maxBodyBytes, maxConnections, idleTimeoutMs })` with defaults port 0 (127.0.0.1), 1 MiB body,
   64 connections, 60 s idle. Starting twice while running returns the same port; the service never listens without an explicit start call. Limits are
   enforced at the listener: content-length and streamed body check (413), connection cap, request/header/socket idle timeouts.
5. **Events and durability**: no durable state and no events; requests are carried through the app's own routes. The visitor view is rebuilt from the
   router's live mounts whenever a mount changes, so plugin unload/load is reflected.
6. **Verification**: `plugins/node-server/tests/share.spec.ts` and `plugins/state/tests/visitor.spec.ts` cover start/stop, app-only routes, framed
   prefix mapping, visitor identity and dropped headers, limits, upgrades, hostile paths; the throwaway-home proof runs framed and CORE Small CRM and
   enumerates every route/raw route/upgrade registered on the running Host, checking the shared port answers only app-owned routes.

## Proof result (2026-12-30)

Passed on Small CRM 0.1.3 in throwaway homes, both CORE (standalone server, door on) and framed (`ide-host.mjs`, production, no door): visitor
opens the pipeline, adds a contact, and receives the owner-side change live over an app-owned event stream; `currentPerson()` is Visitor and
identity/forwarding headers are dropped; every framework route, raw route and raw upgrade registered on the running Host (26 router routes in
CORE, 334 router routes + 36 raw routes/upgrades framed) is 404 or refused on the shared port, while app-owned routes and WebSocket answer;
hostile paths, traversal, absolute-form targets and spoofed Host/forwarded headers are refused. Details and the raw log: [proof.md](proof.md),
[proof.log](proof.log). Unit suites: node-server 589 pass, router 5285 pass (45 skipped), state 44 pass, including the new visitor tests.

## Review round 2 (same branch)

- **Ownership is per fiber, never inherited.** `markAppFiber(fiber)` marks only an app plugin's own fiber; `compose` wraps an app plugin's apply
  and tags its own `ctx.inject` children, but a framework plugin the app plugin mounts with `ctx.plugin()` stays unmarked. Existing caller-context
  registration points are `router.route`, `router.wrap`, `router.support`, `nodeServer.registerRaw`, `registerRawUpgrade`, `gate`, `webServer.register`,
  `routerHttp.mount` and `state.cell`/`derive`; all read the caller's fiber, so a framework plugin or service acting on an app context is not public.
  Installed extensions are **not** shared by default (`plugins/extensions` no longer marks them); the app manifest opt-in is
  `spec.sharedPlugins: [name, ...]`, passed to `extensions.shared` by the templates, and only that named plugin's own fiber is marked.
  Framework plugins mounted by framework code today (`blends-frame` -> `workspaceHost`, `agent-control` workers, `plugin-admin` rows) stay unmarked;
  no template or app plugin mounts a framework plugin as its own.
- **App wraps run on visitors; framework wraps do not.** `router.wrap` records the caller's fiber ownership. The visitor composition applies app-owned
  wraps in order, before the app mounts; framework wraps (door's page script, the frame's app fallback) are absent.
- **App-owned `nodeServer.gate` fails closed.** `gate()` records ownership; `sharedApp.start()` refuses while an app-owned gate exists, and a gate
  added later makes the visitor listener answer 503 until removed (instead of letting a request through).
- **Visitor connection**: `remoteAddress` is `'visitor'` (not loopback), `connection.visitor` is `true`, and `currentPerson()` is `VISITOR`;
  both HTTP and upgrades carry it.
- **Public origin**: `start({ origin })` validates and stores http(s)://host[:port], builds the request URL from it, sets Host and protocol from
  it (also for upgraded requests), and passes `connection.publicOrigin`. `loopbackOnly`/`pageAuthority` accept exactly that origin as the trusted
  front of a visitor connection: a form POST with the matching Origin passes, a foreign Origin is 403; without an origin only a loopback Host is
  accepted (others 400), and app routes using `loopbackOnly` still work on loopback Host. `trustedFront` env is untouched.
- **State machine**: `start`/`stop` share one promise queue; concurrent starts share one listener, stop during start waits then closes, start during
  stop waits then opens; ports are not leaked (tested).
- **Framed prefix**: `visitorPath` uses the raw prefix owned by `app-routes` (the frame's own claim, `/app` in the framed Small CRM), not a guess
  from app mount count; a second app mount at another path stays reachable. Root and root-relative paths map under the prefix; app paths already
  under the prefix or under another app mount are left as they are.
- **Upgrade headers**: the upgrade listener cleans both `headers` and `rawHeaders`; a test reads `c.env.incoming.rawHeaders` in an app upgrade
  handler and sees no `x-webbox-*` or `x-forwarded-*`.
- **Error handler**: the visitor composition wraps app `onError` and the default handler; any 5xx answer becomes plain `Internal Server Error`
  with no stack, message or local path. 4xx responses from the app's handler stay as the app wrote them.
- **`describe()` before Share (slice 3 write-down)**: `sharedApp.describe()` returns every public route (`method`, `path`, `owner`, kind app or
  support) without starting. Control Center should show that list before Share; routes that spend the owner's model key or act as the owner (for
  example the chat and agent templates' model routes, and no-key/credential routes in general) need an explicit note in that preview. Any route an
  app registers is public once marked app-owned, so the list is the source of truth; installed extensions stay off the list until named in
  `sharedPlugins`.
- **Templates**: template route registrations pass `{ app: true }`, and a test scans `plugins/` and `runtime/` source for that option so only app
  code (not a library plugin) can set it.

## Full-app marker for the `share <port>` command

The normal listener (not the shared one) answers `GET /__acryl/share` from a loopback peer with `200 application/json` and the exact body
`{"acryl":true}` (cache-control no-store); any non-loopback peer gets 404. Nothing else is exposed and there is no way to start or stop
sharing through it. The `share <port>` command uses it to refuse a full ACRYL app and tell the person to share from the app itself.


## Slice 3: Control Center (mini-design)

**Where it goes.** A **Share live** button in the action row of a running app in the app detail, next to Open in browser and Stop. It opens its own **Share <app> live** panel directly under the app details, the same place the Share panel opens and above Plugins. Close only hides the panel; sharing continues until Stop or the app closes. It is not a step of the Share panel: it exists only while the app runs and has its own states. Mockup: `design/share-live.html`, at 1440 and 390, light and dark.

**What a person sees.**
1. **Preview**: who can open the listed pages (anyone with the link); that the agent, editor, terminal, files and settings stay private; and the exact route list from `sharedApp.describe()` (method, path, support routes marked as the app's own data). A route that can spend the owner's AI key or act as the owner is declared at its registration (a `router.route` option, returned by `describe()`), gets a warning box above the list and a warning pill beside that route. Buttons: `Share live`, `Not now`.
2. **Allow** (only without a saved key): the request code in large mono, `Open webboxes.ai to allow` (the browser opens once when this step appears; the button opens it again), `Cancel`, and "Waiting for your approval...". Pressing Allow in the browser moves on by itself; the poll lives in the owning plugin, so closing the panel does not stop it.
3. **Live**: the address in mono, `Copy` (then `Copied`), `Open`, `Stop`, the line "Anyone with the link can open and use <app>." and "Closing <app> stops sharing." After Stop the panel shows Stopped and `Start again`; pressing it shows the preview again, then starts with the saved key and no browser step. Offline says "Connection lost. Trying again..." with Copy and Stop.
4. **Plain words**: blocked, removed (the key is dropped, the next Share live asks again), monthly traffic limit reached, too many shared apps, the code ran out, cancelled in the browser: one sentence each in the panel. If the API answers 404 (switch off), no button is shown.

**Cordis mini-design.**
1. **Capability and boundary.** One library plugin `share-live` (row id `share-live`, equal to its package name) owns sharing a running app: the key file, the approval request and poll, the visitor listener's lifetime and the tunnel. Control Center (`acryl-launcher-desktop`) only draws and calls it through the app's door. Its lifecycle is its own: it stops when the app or the plugin unloads.
2. **Provides and consumes.** Provides `shareLive` (state, describe, start, stop, cancel) to the door's operator route `POST /api/acryl-door/share-live` (Bearer door secret, loopback; not a verb, so MCP and the chat never offer it). Consumes `sharedApp` (`describe`, `start({ origin })`, `stop`), `appInstance` (`home`, `name`, `root`) and `@acryldev/share` (`startTunnel`, `request`/`poll`/`start`/`stop`). The tunnel receives the port `sharedApp.start` returned, never the app's normal port; the public URL goes to `start({ origin })`. Control Center forwards the calls on `/api/acryl-launcher/share-live/*`; it never sees the key.
3. **Effects and disposal.** One `ctx.effect` owns the active generation: approval timer, tunnel and visitor listener. Its disposer cancels the timer, stops the tunnel and calls `sharedApp.stop()`; start and stop share one queue, so no timer, listener or tunnel outlives its generation. App quit or plugin unload closes the tunnel and listener (the address shows the offline page; the key stays). Stop closes the tunnel first, then calls the API stop with the key and stops the listener.
4. **Configuration and composition.** Config `{ api: 'https://webboxes.ai', hub: 'wss://hub.webboxes.ai' }` (test overrides only), no UI setting; one instance per app. Key file `join(appInstance.home, 'share-live.json')`, atomic write, mode 0600; never returned in state, shown or logged; deleted on removed or expired. The switch is checked in the plugin with one side-effect-free probe of the share API (404 or unreachable means off; cached 5 minutes); Control Center hides the button while off. Until `@acryldev/share` is published, the dependency is a local file link that is not committed.
5. **Events and durability.** No Cordis events; one in-memory state (`off`, `approving(code, approveUrl)`, `starting`, `live`, `offline`, `stopped`, `blocked`, `removed`, `limited`, `tooMany`, `replaced`) fed by tunnel callbacks and API answers. The only durable fact is the key: same address and no new approval after Stop or an app restart (starting again always shows the preview first).
6. **Verification.** Plugin tests with a fake `sharedApp`, tunnel and API: preview list and risk flags, approve to live, Stop immediate, disposal closes tunnel and listener, saved key skips approval and passes the URL as origin, key file 0600 and absent from status and logs, offline reconnect, each final reason's sentence, 404 hides the button. Control Center screen tests per state, then a real walk in a throwaway home at 1440 and 390, light and dark.
