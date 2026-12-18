# T111 design: Open in Control Center from the Blends store (acryl:// link)

Status: approved by the coordinator, 2026-12-18, with three additions folded in below (fallback URL confirmed; Community Blend trust tick;
link route rate limit). Task: `specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md`, T111.

## Decision in one paragraph

A Blend card or page links to `acryl://blend/<registry id>`. The OS hands that URL to ACRYL Control Center; its Electron shell
forwards the raw URL to the launcher Host service, which validates the exact shape and then checks the id against the public registry
catalog it already reads for its own store. A valid link leaves one pending "link request" in the launcher's state. The ACRYL screen
(which already polls the state) opens the Blends store at that Blend with the existing New app form and a line saying where it came
from; nothing is fetched, run or installed until the person presses **Make it**. A malformed or unknown link shows a refusal on the
same screen and installs nothing.

## URL contract

Only `acryl://blend/<registry id>` is accepted, for example `acryl://blend/acrylblends.dental-clinic`.

- Raw URL length at most 512 characters.
- Strict raw form: `/^acryl:\/\/blend\/([a-z0-9][a-z0-9._-]{0,127})$/u`, then cross-checked with `new URL(raw)`:
  protocol `acryl:`, host `blend`, pathname exactly `/<id>`, no userinfo, port, query or fragment.
- `<registry id>` must be an entry of the catalog `LauncherService.blends()` already reads (`readBlends`: registry index,
  discovered, placement from the fixed acrylblends.github.io URLs).
- Everything else is refused, including `acryl://new?blend=<id>` (the earlier draft in tasks.md), `acryl://blend/<id>/x`, encoded
  characters, `github:...` sources, absolute URLs (`http:`, `https:`, `file:`, `javascript:`) and text that is not a URL at all.
- The raw URL is never echoed into the page or a log; only the extracted id (after the regex passed) may be quoted.

## Cordis mini-design

### 1. Capability and plugin boundary

- **OS entry and window lifetime stay in `@acryldev/desktop-shell`** (`plugins/desktop-shell`): it owns Electron, the single-instance
  lock, `open-url` / `second-instance` / `process.argv`, and the install-time protocol declaration (`acrylblends.protocols` in the
  app's `package.json`). It decides nothing about which Blends exist.
- **Link policy lives in `@acryldev/launcher-desktop`** (`plugins/launcher-desktop`): `LauncherService` already owns the registry
  catalog (`blends()`), the New app form's data and `create()`. It gains `openLink(rawUrl)`, a pending link request in `state()`,
  `ackIncoming(nonce)` and two routes; its Client half opens the confirm or the refusal. This is where a link becomes a Blend.
- **The packer** (`framework/scripts/pack-blank-mac.mjs` plus new `framework/scripts/lib/protocols.mjs`, copied into the published
  package by `framework/packages/cli/scripts-pack.mjs`) turns the manifest's declared schemes into the three OS registrations.
- **The two sites** (`acrylblends.github.io` cards and Blend detail page; `acryldev.github.io` `/blends` cards) only render the link
  and the fallback. They have no privileged behaviour.
- No new Cordis plugin: the capability is a small extension of two existing plugins with the same lifecycle (the shell and the
  launcher). A separate plugin would add a Loader row and a dependency edge for nothing.

### 2. Provides and consumes

- `desktop-shell` (no plugin service; Electron main): consumes the app manifest (`acrylblends.protocols`, optional) and the Host
  address it already starts or attaches to. Reads: `open-url` event (macOS), `second-instance` argv, `process.argv` on a cold start.
  Calls `POST /api/acryl-launcher/link` on the Host origin with the Host origin as `Origin` header (in a framed app the route sits under
  the `/app` mount: `/app/api/acryl-launcher/link`; a 404 there is retried at the bare path)
  (the existing `ownPage` loopback guard). It never validates a Blend id and never calls `/new`.
- `launcher-desktop` Host: hard `inject` stays `['router', 'appInstance']` plus the optional `acrylTools` it already uses.
  New route paths in `contract.ts`: `LAUNCHER_LINK_PATH = /api/acryl-launcher/link`, `LAUNCHER_LINK_ACK_PATH =
  /api/acryl-launcher/link/ack`. `StateResponse` gains an optional `incoming?: IncomingLink` (a nonce plus either the catalog
  `BlendView` or a `problem` sentence). `LauncherService` gains `openLink`, `ackIncoming`, and `#incoming`; everything else is
  unchanged. `blends()` remains the single source of truth for which ids exist.
- `launcher-desktop` Client: `api.openLinkAck(nonce)`; a `useEffect` on a new `incoming` nonce reopens the screen
  (`visibility.set(true)`), switches to the store view and hands the request down; the existing `NewAppForm` stays the only thing
  that calls `create()`. For a Community Blend the confirm says plainly that its code is not reviewed by ACRYL, and Make it stays
  disabled until the person ticks "I trust this source"; official Blends need no tick. A link-opened form also says that nothing
  has been installed until Make it is pressed.
- The store sites read the registry entry as they do today; no new network call.

### 3. Effects and disposal

- `desktop-shell` holds no timer or listener of its own beyond Electron's events. `open-url` is registered once before `ready`;
  queued URLs (arriving before the Host address is known) are held in one small bounded list (latest first, at most 4; dropped on
  quit). A POST to the Host that fails is logged once and answered by the next link; the app never crashes on a bad link.
- `launcher-desktop` holds one pending `incoming` object in memory (one pending request at a time; a newer link replaces an older
  one that was not yet acknowledged) and cleared by `ackIncoming(nonce)`. `openLink` accepts at most 5 links in a rolling 10 s;
  further posts are ignored (route answers 429) and leave the pending request unchanged. Nothing is written to disk: a link is a
  one-shot notification, not durable state. Unloading the plugin drops it with the service.
- The screen's state poll currently runs only while the screen is open; it will run while the screen is mounted (the 2 s loopback
  read is cheap) so a link that arrives while the person is in ADE underneath still reopens the screen. Disposal is the existing
  `useEffect` cleanup.
- No new process, port, file watcher or child process is created.

### 4. Configuration and composition

- **Manifest declaration**: Control Center's `package.json` gets `"acrylblends": { "protocols": ["acryl"] }`. The packer validates
  each scheme (`/^[a-z][a-z0-9+.-]*$/`) and writes:
  - macOS: electron-builder `build.protocols` -> `CFBundleURLTypes` in the app's `Info.plist` (before the existing ad hoc seal).
  - Linux `.deb`: the same `build.protocols` makes electron-builder write `MimeType=x-scheme-handler/acryl;` in the `.desktop`
    entry and `%U` in its `Exec`; the portable tarball's `.desktop` (`framework/scripts/lib/arch-linux.mjs`, `desktopEntry`) gets
    the same `MimeType` line; the PKGBUILD already installs that file.
  - Windows NSIS: electron-builder has no `protocols` support for Windows, so the packer writes a tiny `protocol.nsh` in its work
    folder and sets `nsis.include`:
    `customInstall` writes `HKCU\Software\Classes\acryl` (default `URL:ACRYL Protocol`, `URL Protocol` empty,
    `shell\open\command` = `"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"`); `customUnInstall` deletes the key unless it is the
    in-place update run (`${isUpdated}`). Per user, like the installer (`perMachine: false`).
  - Apps that do not declare `protocols` (every other Blend) get none of this.
- **Runtime**: in a packaged app that declares protocols, `desktop-shell` calls `app.setAsDefaultProtocolClient(scheme)` for each
  declared scheme (a no-op where the installer already did it; covers the portable tarball). Development runs (`npm run desktop`)
  and other apps do not register anything, so a developer run never takes the scheme from the installed Control Center.
- No Loader row is added or renamed. No runtime schema change. The launcher's existing `create` validation is unchanged.

### 5. Events and durability

- Electron events handled synchronously and once:
  - macOS `open-url` (registered before `ready`): `event.preventDefault()`, take the URL.
  - `second-instance` (Windows/Linux, and macOS when a second launch forwards it): scan argv for the first argument starting with
    `acryl://` (case-insensitive, <= 512 chars); focus/restore the window as today, then take the URL.
  - cold start on Windows/Linux: scan `process.argv` the same way before `ready`.
- What "take the URL" means: `POST <host origin>/app/api/acryl-launcher/link` (falling back to the bare path on 404) with JSON `{ url }` and `Origin: <host origin>`, on
  loopback, with `node:http` (not a browser fetch); queued until the frame Host address is known, then sent. The Host validates,
  applies the rate limit and stores the pending request (200); a rate-limited post answers 429. The shell brings the window to the
  front only when the Host accepted the link, so a page firing links in a loop cannot keep popping the window forward. The screen
  picks the pending request up on its next state read (<= 2 s), acknowledges it with `POST .../link/ack { nonce }`, and shows the
  confirm or the refusal.
- Not durable and not replayed: a link that arrives while the app is starting is held only until the Host answers; a link the
  screen acknowledged is gone. The app itself, once made, is durable as today (folder plus `apps.json`).
- Refusals are normal values (`{ incoming: { nonce, problem } }`), not exceptions: no stack trace, no blank window, no dialog left
  behind.
- `openLink` never calls `create`, never runs a command, never fetches anything from the link. The only network read is the
  registry catalog it already uses (`index.json`, `discovered.json`, `placement.json`).

### 6. Verification

- **desktop-shell** (node:test): `protocolsOf(manifest)` (declared, invalid, absent); `findProtocolUrl(args, schemes)` (cold argv,
  seconds, switches, other schemes, over-length); a fake Host server proving the POST carries `Origin` and the body and that a
  refused/failed POST is logged and does not throw.
- **launcher-desktop** (vitest): `parseBlendLink` table (valid official and community ids; `http:`, `javascript:`, `file:`,
  `acryl://new?blend=x`, extra path, query, fragment, `%2e`, port, userinfo, over-length, empty); service `openLink` with a fake
  catalog: known -> pending `blend` with no `create` call, unknown -> pending `problem`, registry unavailable -> pending `problem`;
  `ackIncoming` clears and a stale nonce does not; a second link replaces the first; a sixth link inside 10 s is ignored (429,
  pending unchanged) and an older timestamp falls out of the window; routes: `POST /link` and `/link/ack` answer
  403 without the own-page origin and 200 from the app's page, `state()` carries `incoming`; client: an incoming blend opens the
  store with that Blend's New app form and a "from a link" note, nothing is created until Make it, an incoming problem shows an
  alert, a link while the screen is closed reopens it, a Community Blend shows the not-reviewed sentence and its Make it stays
  disabled until the trust tick (official needs none), the request is acknowledged once. Loader activation tests stay green
  (PENDING without the router, ACTIVE with it, mount/unmount).
- **packer** (`node --test framework/scripts/lib/*.test.mjs`): scheme parsing; NSIS include text (install and uninstall, key paths
  and command); `desktopEntry` with protocols writes `MimeType=x-scheme-handler/acryl;` and keeps `%U`.
- **sites** (bun test / vitest): `controlCenterLinkUrl` eligibility (official, community, converting, non-acrylblends, bad id);
  button hidden when ineligible; fallback logic with fake timers (blur or hidden cancels; still focused after the timeout goes to
  the download URL).
- **Proof on AION** (throwaway root under `/Users/musichen/_testfield`, CDP, never a screen capture): pack Control Center from
  the branch with the updated packer and local desktop-shell/launcher-desktop builds; check `Contents/Info.plist` has
  `CFBundleURLTypes` with `acryl`; install the `.app` in the throwaway root; start it with a throwaway `HOME` /
  `ACRYLBLENDS_HOME` (via `open --env`), serve the branch's store page locally in a browser, click "Open in Control Center" on a
  Blend card -> the running Control Center comes up on the confirm for the same Blend -> press Make it -> the app is created and
  starts; click an unknown-id link and a malformed link -> refusal shown, nothing installed; before the handler is installed,
  click the same button -> after the timeout the page lands on Control Center's download page. A burst of links past the rate
  limit leaves the pending request and the window where they were.
- **Linux on z370n**: build the `.deb` and portable tarball, inspect the `.desktop` in both (`MimeType=x-scheme-handler/acryl;`,
  `Exec=... %U`) and the PKGBUILD; report the file contents.
- **Windows**: the NSIS include is unit-tested only here; no Windows runtime is available for this task. The live-store
  acceptance on all three OSes follows after the coordinator releases the new framework and Control Center packages.

## Store button and fallback

- Both sites get a helper `controlCenterLinkUrl(entry)` next to `webboxesStartUrl`: `acryl://blend/<id>` only when the entry is
  one Control Center can start (`runtime === 'acrylblends'`, `status !== 'converting'`, id matches the launcher's id regex, and a
  community entry has a valid GitHub repository like WebBoxes requires); otherwise `undefined` and the button is not rendered.
- A shared component/anchor: text **Open in Control Center**, `href` the `acryl://` link. Left click navigates normally and arms
  the fallback: blur or a hidden document cancels it (the browser handed the link to the OS); after 3 s (measured on the packed app:
  the confirm takes about 1.5 s, so 2 s fired before the app came forward), if the page still has focus and is visible, the browser
  goes to `https://acrylblends.github.io/blends/b/acryl.control-center` (the Control Center store page with its download links and
  install line; confirmed by the coordinator). Modified clicks (new tab/window) keep the
  normal anchor behaviour.
- Placement: `acrylblends.github.io` store cards next to "Run on WebBoxes.ai" and the copy command, and the Blend detail page
  next to the terminal command ("Start a project from this"); `acryldev.github.io` `/blends` cards next to "Run on WebBoxes.ai".

## Security review (a link from a web page is untrusted input)

- Only the exact `acryl://blend/<registry id>` shape is parsed; the parser is a strict regex plus `URL` cross-check at the first
  Host boundary. Nothing from the URL is passed to a shell, `create`, `npm`, a folder path or a fetch.
- The id must be in the catalog the launcher already fetched from the fixed registry URLs; the `create` call, when the person
  presses Make it, takes `blend.source ?? blend.id` from that catalog entry, never from the URL text.
- The launcher route is loopback and own-page guarded (same origin), so another website cannot post a link into the app; the
  Electron shell is the only caller in practice.
- Nothing installs silently: a link only opens the confirm; the existing Make it button is the only trigger of `create`, and the
  form shows the Blend's name, description, the Community notice ("its code is not reviewed by ACRYL", with the "I trust this
  source" tick required before Make it is enabled) and the folder/surface choices. Official Blends need no tick.
- The link route accepts at most 5 links per 10 s (beyond that: 429, ignored); the shell focuses the window only on an accepted
  link, so a looping page cannot keep pulling the window forward.
- A refusal never reflects raw link text; it names the reason and, for an unknown id, only the validated id string.

## Rules that decided the boundaries (five books)

- Clean Architecture ch.11 (dependency inversion) and ch.17 (plugin architecture): the Electron shell is the replaceable edge; the
  link policy and catalog live in the launcher's domain service, the store sites are a separate system.
- A Philosophy of Software Design (information hiding, pull complexity downward; define errors out of existence): one deep
  `openLink(rawUrl)` hides parsing, catalog lookup and pending state; every bad link becomes a shown refusal, never a crash.
- Pragmatic Programmer (don't trust input from outside, crash early, DRY): validate at the first boundary and refuse everything
  else; one shared helper for link building and fallback per site.
- Clean Code (small pure functions and names that say what they do): `parseBlendLink`, `protocolsOf`, `findProtocolUrl`,
  `controlCenterLinkUrl`.
- DDD Distilled (ubiquitous language, bounded contexts): "registry id", "Blend", "link request"; the registry catalog is the single
  source of truth for which Blends exist.

## Branches

- `acryldev/acryl`: `feat/t111-open-in-control-center` (this note first; code after your go).
- `acrylblends/63-acryl-control-center`: one-line manifest declaration (`acrylblends.protocols: ["acryl"]`).
- `acrylblends/acrylblends.github.io` and `acryldev/acryldev.github.io`: `feat/t111-open-in-control-center` each.
- No pushes to main; no tags or releases from this task.
