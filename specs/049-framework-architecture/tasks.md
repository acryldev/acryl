# Tasks: the framework's own architecture (spec 049)

**Feature**: `specs/049-framework-architecture/` | **Input**: [spec.md](./spec.md), [plan.md](./plan.md)

**Conventions**
- Tickets found while building a slice, recorded where the slice's decisions live. Each names who found it, when, and the owner's or
  the coordinator's decision on it.
- The acceptance criterion of a ticket is the test or check it names; it is done when that passes on `main`.

## Open

- [x] T001 [found 2026-10-27, slice 17 commit A, AcrylImplementer; coordinator: yes, low priority, after M6] Live activation of an
  `acrylblends` module. An app plugin installed into a running app that declares an `acrylblends/cordis/...` module in
  `dsh.requiresAcrylPackages` gets it linked into the profile, and it is used when its row is already mounted. When it is not, the live
  install path of `acryl-plugin-context` (`materializeRequiredAcrylPackages` in `plugins/acryl-plugin-context/lib/install.js`) refuses
  with what to do, and the module mounts at the next start: an `acrylblends` module is not a DSH bundle, so `ensureProfileBundle` and
  `live.activate` do not apply to it. The refusal and the restart are fine until this ticket.
  Wanted: the running app inserts and activates the module's row (id and name the module, package `acrylblends`) through the Loader,
  with the same reload and rollback the bundle path has.
  Done when: a test installs, into a running app, a plugin that requires `acrylblends/cordis/state` while no row for it is mounted, and
  the plugin's `ctx.state` works without a restart; a second install of a plugin requiring it adds no second row; uninstalling both
  leaves the row as it was before.
  Mini-design: [plan.md, T001](./plan.md#t001---live-activation-of-an-acrylblends-module-2026-10-28-acrylimplementer-mini-design).
  Done 2026-10-28 (a103a36a): `AcrPluginLifecycleController.requireModules` inserts, shares and removes the module rows, called by the
  install and remove paths; the real-Loader tests in `runtime/acryl-control/tests/plugin-lifecycle.spec.ts` and the real-engine tests in
  `runtime/acryl-harness-runtime/tests/plugin-context.spec.ts` (two plugins share one `include:acrylblends/cordis/state` row, none after
  both leave, the row composed again after a restart). Live check: `scripts/live-run.mjs web` with a Blueprint without the framework-kit
  row, a plugin injecting `state` placed in the app's plugins folder, `/reload new`, then `/probe-state` answered
  `probe-state: clicks=4, keys=probe-clicks` on its fourth run, without a restart.
  Limits: a row composed at boot has no owner in memory, so it stays until the next start after its last plugin leaves; the TUI does not
  compose these rows at boot (as for app plugins before).

- [x] T002 [found 2026-10-28, T001's live check, AcrylImplementer; coordinator: a UI defect, fix it, in the place and style the start page
  already uses for errors, no new component, Desktop the same] A host command's reply is not shown on the Web page of a new session.
  `/probe-state` typed on the start page (no session started, no provider key) is answered by `api/commands/execute` with
  `{ kind: 'success', text: ... }`, the composer clears, and no text appears anywhere on the page. Cause: DSH draws a command's reply as a
  conversation node, and the conversation is not drawn while the session is blank (`DefaultConversationViews` returns nothing in the
  `blank` phase); a command does not end that phase. Not ACRYL's code, and the pinned DSH is not edited.
  Done when: a test on the Web page shows a command's success text where the user typed it.
  Done 2026-10-28: the new plugin `acryl-command-reply` (Blueprint row `command-reply`, in `acryl.blank` and so in every built-in Blueprint,
  Web and Desktop) listens to `command/executed` and, while the chat's phase is `blank`, shows the reply as the composer notice (the line
  the composer uses for a command it refused; an error reply as an error). Once the conversation is drawn it shows nothing, so a reply never
  appears twice. It reads the chat through `@acryl/ui`'s new `acrylChat` service (`phase(sessionId)`, DSH's own `conversationPhase`, and
  `notice(sessionId, level, text)`, DSH's `conversation.input.notify`), so the plugin names no DSH package. Tests:
  `plugins/acryl-command-reply/tests/reply.spec.ts` on real Cordis (blank, drawn phases, no text, another session, unloaded),
  `plugins/acryl-ui/tests/chat.spec.ts` (the phase on the start page and in every drawn state, the notice, withdrawn on unload) and the
  built bundle providing `acrylChat` in `plugins/acryl-ui/tests/built-bundle.spec.ts`, the Blueprint rows in `runtime/acryl-harness-runtime/tests/blueprint.spec.ts`,
  and Desktop's profile in `apps/acryl-desktop/tests/profile/profile-blueprint.spec.ts`. Live: `scripts/live-run.mjs web`, `/reload new`
  then `/probe-state` on the start page showed `acryl-probe-state [global]: installed (new) ...` and `probe-state: clicks=1, ...` above
  the composer (screenshots). Import ratchet (`scripts/verify-layout.mjs`): outside the seam unchanged at 104; the seam grows by two lines
  (`frame.ts`'s command event type and `client/chat.ts`'s phase rule), total 135 to 137. A first version raised the outside count to 106
  instead; the coordinator rejected the raise: the direction is fewer DSH imports outside the seam, never more.

### M11 - the Blank app, prebuilt for every desktop (owner, 2026-11-03)

Owner's words: "we should have acryl pre-built Blank version of empty desktop App for macOS arm/intel, windows intel, linux ubuntu
arm/intel for acrylblends Blank app so that we download it and it's easiest for user to start building. no flags, no nothing, no installs
of weird packages. for non-tech it'd be ideal start point." Recorded by AcrylImplementer.

- [ ] T003 [M11] The Blank app as a desktop product: the Blends frame around an empty `acrylblends` Blank app, packaged with its own
  runtime (Node or Electron's, git included or not needed), so it starts from the downloaded file alone. Where each app keeps its source, data,
  cache and logs is `app-storage.md` in this folder (one sealed folder per app in the product's per-user app data root, the same layout on every OS,
  decided in the `AppInstance` family, never `homedir()` or Documents); the person names the app on first start.
  Done when: on a clean user account with no Node, git or npm, opening the app shows the frame with the Blank app running in it.
- [ ] T004 [M11] First start asks nothing technical: no flag, environment variable or terminal command. A model is chosen in the app's own
  Settings (sign in, or paste a key), and until one is set the chat says how in one sentence.
  Done when: the T003 walk reaches a working chat by pressing only the app's buttons.
  Half done 2026-12-22 (implementation and tests proven; packaged-OS walk still open, so this task is not ticked): the first run asks
  nothing technical: `plugins/sign-in/src/client/index.ts:55-69` replaces DSH's preview notice with `SkipPreviewNotice` and fills the
  first-run model step with `ConnectChoice` (`plugins/sign-in/src/client/ConnectChoice.tsx:32-47`, `plugins/sign-in/src/client/ModelsPane.tsx:31`),
  which renders Settings > Models (API key or sign-in) and ends when a credential is stored; until then the chat shows the
  "Connect a model" card (`plugins/workspace/src/client/models/ModelConnect.tsx:27-57`). Tests:
  `plugins/sign-in/tests/client/connect-choice.spec.tsx:25,32,41`, `plugins/workspace/tests/models/ModelConnect.spec.tsx:32,44,66`, and
  `framework/scripts/verify-ide-template.mjs:1845,2128` (takes the DeepSeek key in Settings > Models and the first-run prompt leaves).
  Missing half: no packaged-OS walk yet; `framework/scripts/walk-installed-app.mjs` and `framework/scripts/packed-app-smoke.mjs` do not
  drive first-run Settings > Models or the chat, and the T003 walk on clean accounts is not done.
- [ ] T005 [M11] Builds in CI for macOS arm64 and x64 (signed and notarized DMG), Windows x64 (signed NSIS installer) and Ubuntu arm64
  and x64 (`.deb` and AppImage), attached to one release page with a plain download table.
  Done when: one tag produces all five downloads and each one's size is on the page.
- [ ] T006 [M11] A first change from the chat lands in the app: asked in the chat, the agent builds it through the door, the canvas shows
  it, and a Save point records it, all without a restart.
  Done when: the same walk on each OS ends with the change visible and saved.
  Half done 2026-12-22 (implementation and tests proven; packaged-OS walk still open, so this task is not ticked): the frame chat
  offers the app's agent tools (`framework/packages/cli/templates/agent/plugins/agent-tools/index.ts:19,71,164`; checked by
  `framework/scripts/verify-ide-template.mjs:2189-2213`), the panel's agent builds a route through the door without a restart
  (`framework/scripts/verify-agent-panel.mjs:4,145,159,172`), and Save point records the change
  (`plugins/versions/src/client/VersionsSection.tsx:174`; tests `plugins/versions/tests/versions-section.spec.tsx:94` and
  `plugins/blends-frame/tests/frame.spec.ts:523`). Missing half: no packaged-OS walk on macOS, Windows and Linux yet that asks in the
  chat, sees the canvas change and records a Save point; `framework/scripts/walk-installed-app.mjs` covers storage, self-extension
  and update, not chat or Save point, and the T003/T008 walks are not done.
- [ ] T007 [M11] Updates without reinstalling: the app checks its release page and offers the new version; the person's app folder is
  kept across the update.
  Done when: installing version N, building a change, then updating to N+1 keeps the change and the chat history.
- [ ] T008 [M11] Hand walk per OS: this Mac (arm64, and x64 through Rosetta or an Intel build), mbpi9win (Windows), z370n (Ubuntu x64)
  and an Ubuntu arm64 machine, each from the downloaded file on a fresh account; screenshots of each step for the workshop handout.
  Done when: the five walks pass and their screenshots are in the handout.

### Frame UX (owner, 2026-11-04)

- [ ] T009 [frame UX, owner 2026-11-04] The left and right panels are resizable. Owner's words: "lets make LEft pane and right pane to be
  resizable ... when we need more space to read or comfortable navigate we do it ... so we can click and hold and drag the left and right pane to resize, just like in Super.engineering".
  Owner, on how: "when we click on edge border the cursor changes to left-click and drag to resize, no drag buttons, just intuitive UX".
  No handle or button is drawn: hovering a panel's inner border shows the resize cursor, and pressing and dragging there sets its width (the
  centre, the app, keeps at least 360px; a panel stays between 180px and 60% of the window); double-click on the edge puts the default
  width back; the widths are remembered per app across restarts, and collapsing and reopening a panel returns it at its own width.
  The mockup shows it: [blends-frame-mockup.html](./design/blends-frame-mockup.html), each panel's inner border.
  Done when: in the Blends frame on web and desktop, both panels resize by dragging and reset on double-click, the width survives a
  restart and a collapse, and side-by-side captures with the mockup match.

- [x] T010 [frame UX, owner 2026-11-04] The app's agent extends the app the way ACRYL IDE's agent extends itself (spec 037, guardrailed
  self-extension): ACRYL's Extension Context Pack (`plugins/acryl-plugin-context`: routed docs index, verified examples, authoring
  skills, verify/stage/install, `acryl-system-prompt`) is ported to the Blends app, not rewritten. Owner's rule: the agent "doesn't just
  build random voluntary plugin however he can, but always strictly abides to build cordis plugin that we display in settings and can
  easily enable / disable and share to the CordisPlugins registry" (https://cordisplugins.github.io/plugins,
  https://github.com/orgs/cordisplugins).
  Owner: "composition of those Cordis plugins comprises blend.yml, that is the essence snapshot of any acrylblend app". So the frame
  composes the app in the canvas from its `blend.yaml` (the rows `npm start` composes), and a row added, disabled or removed there, or
  through Settings > Plugins, is what changes the canvas; `src/frame.ts` carries no feature wiring.
  The same snapshot (`blend.yaml` + `plugins/`) is what a person shares, what a saved version holds, and what a blueprint is made from
  (owner: "and we share as snapshot, version or make blueprint from"); one artifact, no second export format.
  Its verbs, in the frame and as agent tools: capture (running composition to `blend.yaml`), load (start or switch an app from a snapshot),
  save version (a commit), push and pull version (the app's remote), push and pull to a registry (the whole app as a Blend entry, one plugin to
  CordisPlugins) - owner: "capture current snapshot, save version, push version, pull version". ACRYL's blend-capture and blend-apply are ported for it.
  Done when: on a fresh Blank app the prompt "please build a simple Notes widget" ends with `plugins/notes` as a Cordis plugin row (no
  hand edits to `src/frame.ts` or `src/routes.ts`), the agent consulted the index first (Trajectory), no guessed imports and no "Not
  reloaded", the widget shows in the canvas, Settings > Plugins lists it, disabling it removes it from the canvas and enabling brings it
  back, and Share packages it in the registry's format.
  Done 2026-12-22: the port is on main: `plugins/app-context/src/index.ts:67,76,94,96` (prompt router, lookup, snapshot and lifecycle
  tools, `appContext`), `plugins/app-context/docs/` and `example-plugins/` with their tests (`tests/lookup.spec.ts:14,39,63`,
  `router.spec.ts:12,22,46`, `manifest.spec.ts:7`, `examples.spec.ts:39`, `plugin-lifecycle.spec.ts:26-64`), skills copied into every
  app by `framework/packages/cli/src/project.ts:297-345` and `init.ts:165-166`, frame row `ide-profile.ts:101`, snapshot port
  `plugins/manifest/snapshot.ts:1-3,96,121,192` with `plugins/app-context/src/snapshot-tools.ts` and `plugins/manifest/test/snapshot.test.ts`,
  Settings > Plugins and Share `plugins/blends-frame/src/app-plugins.ts:327,373,644` and `plugins/plugin-share/package.ts:19,49,138`
  (`plugins/blends-frame/tests/frame.spec.ts`, `plugins/plugin-share/test/plugin-share.test.ts`). Real DeepSeek run
  (`deepseek-official`/`deepseek-flash`, Completed in 33 s, 322K tokens, throwaway homes) on a fresh Blank app: prompt "please build a
  simple Notes widget" listed and read `node_modules/@acryldev/app-context/docs/` pages and examples first (`start-here/this-app.md`,
  `extending/home-widget.md`, `extending/state.md`, `extending/feature-plugin.md`, `verify-before-done.md`,
  `example-plugins/README.md`, state example), wrote `plugins/notes/index.ts` plus its `blend.yaml` row with no edits to `src/frame.ts`,
  `src/routes.ts` or `src/app.ts`, the Notes widget appeared in the canvas, Settings > Plugins listed it, switching it off removed the
  widget and on restored it, Share offered the registry paths and `packagePlugin` wrote the `cordis-plugin` manifest with its service
  contract, and the turn was saved as v2 (`c17d0da`). Evidence: `evidence/T010.md`, `evidence/t010-deepseek-notes-widget.jsonl`,
  `evidence/t010-*.png`, `evidence/t010-enable-disable.txt`, `evidence/t010-package-proof.txt`; full gate passed under `with-build-lock`.

`acryl control list` not seeing an app started with an explicit home, found by the same slice, is in spec 048's ticket
[T011](../048-ide-on-framework/tasks.md).

### M12 - share a plugin between people: publish, then pull into your own app (owner, 2026-11-07)

Owner's words: "the idea is that we're gonna build first agentic apps and share created on the fly plugins between us to try collaborative
mode of agentic software development" (the bootcamp of 2026-11-20), then "person publishes a plugin, person B pulls it into own app", and
"we have https://cordisplugins.github.io for cordis plugins, https://acrylblends.github.io for BLENDS". Recorded by Acryl_main_thread_1.

The registry already exists and is not changed: a public GitHub repository with the topic `cordis-plugin` and a release holding one `.tgz`
is listed by `cordisplugins.github.io` (hourly sync, entry built from the package's contract, sha512 recorded), and the ACRYL IDE pulls it with
`plugin pull github:<owner>/<repo>[@version]` (`apps/acryl-cli`). What is missing is the same two moves inside an `acrylblends` app: its door
has `plugin add <folder>` (local folder, live, with check and rollback) and `package_plugin` writes a folder to `plugin-packages/<name>/`,
neither is a release and neither takes a source. Pulling goes straight to the GitHub release, not through the hourly listing, so a plugin is
usable the moment it is released. Portability (`portabilityIssues`, `verifySnapshot` in blends-core, see `portable-plugins.md`) decides
whether a pulled plugin is accepted, so a plugin made on Windows works on macOS.

This was already decided in the steering discussion (`docs-acryl-project-RnD-ideas-discussions-questions/acrylblends_strategic_direction_steering/
Discussion_acrylblends_strategic_direction_steering.md`, "Portability & sharing" and the opening brief): the registry serves both BLENDs and individual
Cordis plugins; "someone on Windows can push a CP; you on macOS pull it by digest, identical bytes"; and anybody can build a "Frankenstein app" from
other people's plugins. T012 and T018 carry the two parts of that the first draft of this milestone lacked: verification by digest, and the app
remembering where each pulled plugin came from.

Numbering: commits made before 2026-11-07 14:50 name these tasks by their first numbers, T008-T015 under M11. The mapping is T008=T011 (compatibility),
T009=T012 (pull), T010=T013 (package), T011=T014 (publish), T012=T015 (frame), T013=T016 (walk), T014=T017 (guide step), T015=T018 (record the source).
Upstream had already taken T003-T010 and M11 (the Blank app), so this milestone is M12 and the numbers moved; commit hashes are not rewritten.

- [ ] T011 [M12] Compatibility, proven first: one plugin the agent builds in an `acrylblends` app is packed, released on the test org
  (`inboxxobni`) and read by `cordisplugins.github.io`'s sync, and its entry shows the right provides, consumes and compatibility. If the contract
  an `acrylblends` plugin declares is not what the sync reads, the gap and the fix are written here before T012.
  Done when: the entry is listed with the expected compatibility, and the finding (or "no gap") is recorded under this ticket.
  Finding, offline half (Fork3, 2026-11-07; real code, nothing published: a sample plugin injecting `router` and `routerHttp`, `packageManifest`,
  `packFolder` from `@webboxes/plugin-hub`, then the registry's `packageJsonFromTarball` and `pluginFromRelease`). Today the registry would list it as
  `compatibility: "DSH stock"`, `provides: []`, `consumes: []`, with a `dsh plugin ... add` install line, which is wrong for an acrylblends app.
  - G1: `package_plugin` writes no contract (`acryl.requires/provides/slots`). Fix in T013: call the hub's `syncServiceContract` when packaging.
  - G2: `files: ['*.ts', '**/*.ts', 'README.md']` silently drops `plugin.json`, other `*.json` data and `.js` files. Fix in T013: drop the list, let the standard skips apply.
  - G3: `SOURCE_EXTENSIONS` in the hub's `contract.ts` is `.js .mjs .cjs`, so `provides` and `slots` of `.ts` plugins are never seen. Fix: add `.ts .mts .tsx`; needs `@webboxes/plugin-hub` 0.2.0.
  - G4: with a contract, `compatibilityOf` still says "Both" for `router`/`routerHttp` (false) and the install line stays wrong. Fix in `cordisplugins.github.io` (`scripts/lib/discover.mjs` and the badge): the keyword `acrylblends` gives compatibility "ACRYL Blends" and the line `npm run acryl -- plugin pull github:<owner>/<repo>@<version>` (wording final when T012 lands). Not a new registry kind.
  - G5 (seen in code, not run): the hub's `sharePlugin` and `bundleProblem` require a DSH Loader patch (`dsh.bundle.patch`) that acrylblends plugins do not have. T014 handles this without weakening it for DSH bundles.
  - Good: installed `@webboxes/plugin-hub` 0.1.0 has `contract`, `pack`, `pull`, `tarball`, `share` identical to source and its tarball is already deterministic, so it is a dependency, not a copy. Pull reuses `pullPlugin`, `parsePluginSource`, `readTarball`; the `@sha256:` content digest is `digestFiles` over the unpacked package. A new acrylblends plugin `plugins/plugin-share/` owns pull and publish.
  Finding, offline half (Fork3, 2026-11-07; real code, nothing published: a sample plugin injecting `router` and `routerHttp`, `packageManifest`,
  `packFolder` from `@webboxes/plugin-hub`, then the registry's `packageJsonFromTarball` and `pluginFromRelease`). Today the registry would list it as
  `compatibility: "DSH stock"`, `provides: []`, `consumes: []`, with a `dsh plugin ... add` install line, which is wrong for an acrylblends app.
  - G1: `package_plugin` writes no contract (`acryl.requires/provides/slots`). Fix in T013: call the hub's `syncServiceContract` when packaging.
  - G2: `files: ['*.ts', '**/*.ts', 'README.md']` silently drops `plugin.json`, other `*.json` data and `.js` files. Fix in T013: drop the list, let the standard skips apply.
  - G3: `SOURCE_EXTENSIONS` in the hub's `contract.ts` is `.js .mjs .cjs`, so `provides` and `slots` of `.ts` plugins are never seen. Fix: add `.ts .mts .tsx`; needs `@webboxes/plugin-hub` 0.2.0.
  - G4: with a contract, `compatibilityOf` still says "Both" for `router`/`routerHttp` (false) and the install line stays wrong. Fix in `cordisplugins.github.io` (`scripts/lib/discover.mjs` and the badge): the keyword `acrylblends` gives compatibility "ACRYL Blends" and the line `npm run acryl -- plugin pull github:<owner>/<repo>@<version>` (wording final when T012 lands). Not a new registry kind.
  - G5 (seen in code, not run): the hub's `sharePlugin` and `bundleProblem` require a DSH Loader patch (`dsh.bundle.patch`) that acrylblends plugins do not have. T014 handles this without weakening it for DSH bundles.
  - Good: installed `@webboxes/plugin-hub` 0.1.0 has `contract`, `pack`, `pull`, `tarball`, `share` identical to source and its tarball is already deterministic, so it is a dependency, not a copy. Pull reuses `pullPlugin`, `parsePluginSource`, `readTarball`; the `@sha256:` content digest is `digestFiles` over the unpacked package. A new acrylblends plugin `plugins/plugin-share/` owns pull and publish.
- [ ] T012 [M12] `plugin pull <source>` in the door and the CLI of an `acrylblends` app. Sources: `github:<owner>/<repo>[@version]` and a
  `.tgz` path or address first (`store:` and `npm:` follow the ACRYL IDE and are not needed for the bootcamp). It fetches without running anything
  (never a clone, no install scripts), checks the sha512 against the release and, when the source names one (`@sha256:<digest>`), the plugin's
  content digest, so the same bytes arrive on every OS; runs the portability check on the unpacked files, then hands the
  folder to the existing live `plugin add`. Every refusal names what is wrong and what to do; a failed install leaves the app as it was.
  Done when: a test pulls a plugin from a local release fixture into a running app and its route answers without a restart; a tampered archive,
  a CRLF or reserved-name plugin and a plugin needing a missing service are each refused with their reason and change nothing.
- [ ] T013 [M12] `package_plugin` produces a release-ready package: deterministic `.tgz` (sorted entries, LF, no timestamps), a `package.json`
  with the topic `cordis-plugin` and `@deepseek-ai/cordis` as a peer, and the digest recorded.
  Done when: packing the same plugin twice, on macOS and Windows, gives the same sha512.
- [ ] T014 [M12] `plugin publish <name>`: creates the repository (or reuses the person's), the topic and the release with the `.tgz`. An outward
  action: the verb shows the exact account, repository and version and waits for the person's yes in the chat or the frame; the agent never
  confirms for them and no one-click handler publishes (read the handler first). Rehearsed on `inboxxobni` before any personal account.
  Done when: a rehearsal publish on `inboxxobni` shows up as a release and, within the hour, in the registry; declining publishes nothing.
- [ ] T015 [M12] The frame offers both: a Share action on a plugin and a Pull field in Settings > Plugins, calling the T012 and T014 verbs and
  showing their refusals in plain words. No logic lives in the frame.
  Done when: on screen, a plugin is shared from one app and pulled into another by pressing buttons only, shown side by side with the mockup.
- [ ] T016 [M12] The acceptance walk: on mbpi9win (Windows) the agent builds a plugin and it is published; on this Mac and on z370n (Ubuntu) it
  is pulled into a different app and works live with an identical digest on all three.
  Done when: the three digests match and the screenshots are in the workshop handout.
- [ ] T017 [M12] Workshop guide step and a dry run: step 7 of the guide gains "share a plugin, pull a neighbour's", and two people run it
  together at least a week before 2026-11-20.
  Done when: the guide's step passes for two people on different OSes with no help.
- [ ] T018 [M12] A pulled plugin is remembered: the app's `blend.yaml` and lock record its source (`github:<owner>/<repo>@<version>`), release
  sha512 and content digest, so the app (its snapshot, an export, a copy on another machine) can fetch exactly the same plugin again, and an
  app assembled from several people's plugins is reproducible. Removing the plugin removes the record.
  Done when: pull a plugin, snapshot the app, create a new app from the snapshot on another OS, and the same plugin is fetched, verified and
  running; a source whose bytes changed since the record is refused, not silently replaced.
- [ ] T019 [M12, found 2026-11-07 by Fork3, later; owner decision needed] `upgrade` does not give an existing app the `plugin-share` plugin. It brings the
  `acryl` npm script and moves `@webboxes/blends-core` forward, but a new plugin also needs an import and a registry entry in the person's own
  `src/app.ts`, a config entry and a row in `blend.yaml`, and `upgrade` does not rewrite a person's `src/app.ts`. Today an existing app gets a refusal that
  names `npx acrylblends add plugin-share` and the README, then three hand edits (measured on an app made by 0.10.0). Apps newly made by the
  release have it, which covers the bootcamp (attendees scaffold fresh).
  Wanted, if the owner wants it: `upgrade` proposes the three edits as a shown diff the person accepts (as it already does for generated files), never silently.
  Done when: an app made by 0.10.0 is upgraded, the person accepts the diff, and `npm run acryl -- plugin pull <source>` installs a plugin with no hand edit.
- [ ] T020 [M12, found 2026-11-07 by Fork3] Every framed template can pull. `plugin-share` becomes a row of blank, notes, chat and nodejs without bringing
  the agent into them: `packagePlugin` moves out of `builder` (today `plugin.json` says `plugin-share` requires `builder`, which requires `agent` and
  `sandbox`; and it requires `manifest`, which a framed app leaves out as a host row, so that claim is checked). It cannot be part of the frame's own
  composition: it injects `extensions`, which lives in the app's isolated realm, and the frame host has none. Needed by 2026-11-20: the Blank DMG
  (`127-blank-dmg`, `scripts/pack-blank-mac.mjs`, `init --template blank --desktop`) is a framed blank app and today answers "plugin-share is not running".
  Done when: a framed blank app, and the DMG's app, pull `github:<owner>/<repo>@<version>` and the plugin answers at `/app/<route>`; `todo`'s lack of an
  `extensions` row is either fixed or refused in plain words.
- [x] T021 [M12, with T015] A pulled plugin can be listed and removed in a framed app. `plugin list` and `plugin remove` answer "no extensions plugin"
  there because `extensions` is isolated on purpose from the host's DSH rows, which may provide that name. The door and Settings > Plugins reach the app's
  own through the app's scope.
  Done when: in a framed app the door lists and removes a pulled plugin, its record leaves `blend.yaml`, and the DSH host's own rows are unaffected.
  Done 2026-12-22: `plugins/door/src/host/door.ts` now turns an `{ ok: false }` removal result into a `refused` DoorError (exit 1, clear
  message) without reloading pages or touching `blend.yaml`; test `plugins/door/tests/host/reload.spec.ts` covers a missing name, `door` and
  `routes` through the framed `pluginShare` port with no reload. Live proof on a fresh framed Blank app with throwaway homes: pulled a local
  fixture plugin `pomodoro` from a local HTTPS release; `plugin list --json` showed it `active`, with `pulledFrom` and release, and its route
  answered 200 at `/app/pomodoro/hello` while its widget showed in the canvas (`plugins/plugin-share/index.ts:395,415,498`,
  `plugins/extensions/index.ts:342,859`); removing it while ACTIVE exited 0 with `folder: "deleted"`, the same server PID stayed up, the
  canvas dropped the widget with no restart, `/app/pomodoro/hello` became 404, `plugins/pomodoro` was gone, the record left `blend.yaml`,
  and `plugin list` was clean; removing `not-a-plugin`, `door`, `routes` and `acryl-door` each exited 1 with `refused: ... is not installed;
  nothing was changed ...`, leaving `blend.yaml` and the list byte-identical and the app alive. Evidence: `evidence/T021.md`,
  `evidence/t021-proof.json`, `evidence/t021-transcript.txt`, `evidence/t021-active-before-remove.png`,
  `evidence/t021-active-after-remove.png`, `evidence/t021-blend-with-record.yaml`, `evidence/t021-blend-after-remove.yaml`; tests
  `plugins/door/tests/host/reload.spec.ts:243` and `plugins/plugin-share/test/plugin-share.test.ts:178,553`; gate
  `framework/scripts/verify-ide-template.mjs:965-996`. Full gate passed under `with-build-lock`.
- [ ] T022 [M12, found 2026-11-07 by Fork3] A framed pull does not answer "active" before the plugin is reachable. The frame reloads the app's rows
  about 430 ms after the pull for about 4 seconds (one measured run on a loaded Mac), so the route answers 404 and `plugin-share` itself is away; a pull
  in that window says "plugin-share is not running ... restarting".
  Done when: the reload is awaited or avoided, and the plugin answers without a gap after the pull returns.
- [ ] T023 [M12, decided by the coordinator 2026-11-07, owner may overrule] The workshop guide's first command makes the framed app it describes. Found by
  Fork3 running it for real: `npm create @acryldev/blends@latest my-app agent` makes a framework-only app ("init --desktop puts it inside the ACRYL frame"),
  while `docs/framework/workshop/README.md` section 1 says `npm run dev` opens the frame. Decision: `create` passes `--desktop` through to `init` (additive, the
  default stays framework-only so no existing use changes) and the guide's line uses it, spelling out npm's `--` before the flag.
  Done when: the guide's exact first command, run from the published `create`, gives an app whose `npm run dev` prints `acrylblends host: ...` and shows the frame.
- [ ] T024 [M12, owner 2026-11-07, the workshop's shape] A group builds one app together: "the idea is that the group builds together, each builds 1 plugin, and we
  then share it into 1 app - collaboration of humans". Each attendee builds one plugin in their own app with their agent, publishes it (T014), and the
  group pulls every plugin into one shared app, shown on the facilitator's screen or an attendee's app. Plugins must therefore compose without knowing
  each other: a route that is already taken, a name that is already installed or a UI slot another plugin fills is refused with the other plugin's name and
  what to rename, never overwritten; a plugin that fails leaves the others running; every pulled plugin is listed in the shared app with its author
  (T018 records the source) and can be removed (T021).
  Done when: five plugins made by five people (on at least two OSes) are pulled one after the other into one running app and all answer at their routes
  (or fill their slots); a sixth with a clashing route is refused with a plain reason and changes nothing; the guide (T017) has this as its group exercise,
  with the line each person sends the group (`github:<owner>/<repo>@<version>@sha256:<digest>`, as `plugin publish` prints it).
- [ ] T025 [M12, for T024; found 2026-11-07 by Fork3 running five plugins into one app] A pulled plugin whose route is already served is refused, naming the
  plugin that serves it and asking to rename the route, and nothing changes. Today the second mount is accepted and silently shadowed (the first wins), and
  the newcomer's install check passes on the other plugin's answer. `acryl-inspect` already maps each route to the plugin that mounted it (through the
  router's effect labels), so `plugin-share` compares the new plugin's routes with every other plugin's after its mount, and removes it and refuses on overlap.
  The same holds for a home widget id already on the page.
  Done when: in one running app, a sixth plugin with `/pomodoro` is refused with "/pomodoro is served by acrylblends-pomodoro (inboxxobni); rename your route",
  `GET /pomodoro` is unchanged and `plugins/` has no new folder; the same for a widget id.
  What already holds (measured): five plugins pulled one after the other all answer; a same-name plugin by another author is refused and the first stays;
  a plugin that throws is refused and the others keep answering. Gaps: the agent template has no `home` plugin, so a widget plugin is refused there (T020
  covers blank); the list shows no author or source, folded into T021 together with a same-name refusal that names the installed copy's author.

- [x] T026 [M12, found 2026-11-07 by Fork3, low priority] Templates declare `allowScripts` for the packages whose install scripts the terminal needs
  (`node-pty`, `@deepseek-ai/dsh-subprocess-local`, `koffi`, by name only). Today `npm install` of a scaffolded app on npm 11.17 prints "5 packages have
  install scripts not yet covered by allowScripts"; the field is advisory there and the scripts run (measured from the published packages: node-pty spawned a
  PTY, spawn-helpers executable, koffi loads), so attendees do nothing and the guide says so. A future npm that blocks unreviewed scripts would break the
  frame's terminal tabs without it.
  Done when: a scaffolded app installs without the warning on the npm in use at the workshop, and the terminal tab opens a PTY.
  Done 2026-12-22: all six template `package.json` files carry `allowScripts` with only the four names npm 11.17 reports
  (`node-pty`, `@deepseek-ai/dsh-subprocess-local`, `koffi`, `protobufjs`) set to `true`; no wildcard or versioned key. Test:
  `framework/packages/cli/test/cli.test.ts` (every template and a scaffolded app). Live: `npm install` of a scaffolded agent app
  from npm 11.17 printed no allow-scripts warning; adding `esbuild` outside the list printed the warning for `esbuild`.
- [x] T027 [M12, found 2026-11-07 by Fork3, low priority] The frame's `ui` and `workspace` builds are not reproducible across checkout paths and carry the
  builder's absolute path. `@acrylblends/ui` 0.3.0 `lib/client.js` embeds `/Users/.../acrylblends.worktrees/<checkout>/ide/acryl-ui/src/...` in its `\0dsh-css:`
  region comments and derives each CSS-module class prefix from that path, so the same source built in another folder gives different bytes;
  `@acrylblends/workspace` 0.1.0 carries the path in 2 files. Found comparing the packed frame of `c5ed1756` with npm: with the path and the 54 modules'
  prefixes normalized, `ui` is byte-identical.
  Wanted: hash CSS-module names from the package-relative path, strip or relativize the region comments, and add a pack check that fails on an absolute
  home path in any tarball. (Clean Code / Pragmatic Programmer: a build is a function of its source.)
  Done when: the same source built in two different folders packs byte-identical tarballs, and the pack check fails on a planted `/Users/x/` path.
  Done 2026-12-22: `framework/scripts/lib/absolute-home-path.mjs` rejects `/Users/`, `/home/` and `C:\Users\` paths and is wired into
  `framework/scripts/verify-tarball.mjs`, `framework/scripts/verify-frame-publish.mjs` and `scripts/check-tarball-files.mjs`; test
  `framework/scripts/lib/absolute-home-path.test.mjs`, plus a live two-folder build and planted-path pack check.
- [ ] T028 [M12, found 2026-11-08, corrected by Fork3 the same day, blocks the guide for anyone who ran it before 1.3.1] `npm create @acryldev/blends@latest` reused the npx cache: create 1.4.0
  depends on `acrylblends ^1.3.0`, and a machine that ran the guide before 1.3.1 (cache `~/.npm/_npx/<hash>` with create 1.4.0 + acrylblends 1.3.0) keeps getting a 1.3.0-era app while
  create 1.4.0 is still `latest`: `plugin list` answers "no extensions plugin to drive" in the frame, and `frame/app-plugins.mjs` has no route getter. With an empty cache the same
  line already makes a 1.3.1 app (checked in the 1.3.1 tarball). The first version of this ticket blamed packaging; that was wrong. Fix: create-acrylblends 1.4.1 publishes
  `acrylblends ^1.3.1` (branch 134-create-1.4.1), so npx fetches again. Then re-run the guide line from npm with an empty cache, two pulls in a row, list, remove, and a poll of the page
  that must never answer 404.
- [ ] T029 [M12, found 2026-11-08] `npx acrylblends upgrade` stops with "src/app.ts ... is not the previous release's scaffold and acrylblends did not write it; nothing was changed" on an untouched
  app made by 1.2.0, 1.2.1 or 1.3.0. Cause (Fork3): `packages/cli/legacy`, the published scaffolds upgrade recognises (generated by `scripts/build-legacy-layouts.mjs`), stops at 1.1.0, and nothing runs
  the generator in the gate or the release. Fix: regenerate the fixtures through 1.3.1, add a guard so a tagged release cannot be missing from them, release acrylblends 1.3.2. Test upgrade
  from an app made by the published packages of each release, not only from the repo's scaffold.
- [ ] T030 [M12, found 2026-11-08 by Fork3] `scripts/verify-upgrade-frame.mjs` is not portable to Windows: it spawns `npm` without a shell (ENOENT, exit null) and finds the port holder with `lsof`, so it has never run on Windows and CI runs
  it on Linux only (the `check` job). Make it run on Windows (shell or `npm.cmd`, a portable port check) and add it to the Windows jobs, or name in the script why it cannot. Until then upgrade on Windows is covered by the published-package e2e
  (create and acrylblends pinned per era, empty npm cache, `npx acrylblends upgrade`, `npm install`, upgrade again), which ran ALL-OK on mbpi9win for 1.3.2.

### M13 - one name for every part: `acryl` as the entry point, `@acryl/*` as the parts (owner, 2026-11-10)

Owner's words: "use our npm name 'acryl' as main entry point that will point to acrylblends and any other sub part, like @acryl/blends or
@acryl/core etc." Design, facts checked on 2026-11-10 and the questions for the owner: [acryl-namespace.md](./acryl-namespace.md). Recorded
by AcrylImplementer. Updated 2026-11-11 with the owner's answers: `@acryl` is the owner's npm organization and the `acryl` package page is
the owner's; the commands must be short and memorable, with no `--` separator and no pile of flags ("it has to be simple and memorable using
namespaces like @acryl/blends"). The workshop of 2026-11-20 (D8) uses the short commands once T039 passes on all three systems; the old
commands stay as the fallback.

- [ ] T031 [M13] The names are ours: the owner said on 2026-11-11 that `@acryl` is theirs and that npmjs.com/package/acryl is theirs. Still to
  check once, with the owner signed in (this Mac is not signed in to npm): the organization's members and write access, and the owner says
  which names may be reserved before 2026-11-20 (`@acryl/core`, `@acryl/blends`, `@acryl/create-blends`, `@acryl/code`, `create-acryl`).
  Reserving publishes a placeholder version: an outward action, only on the owner's explicit go.
  Done when: the organization's package list or `npm access` shows the owner's accounts with write access, and the owner's answer on
  reserving is recorded here.
- [ ] T032 [M13] The questions of `acryl-namespace.md` answered (the `acryl agent` subcommand, one repository or two, registry id prefix), the
  answers written into that note as decisions, and open question 1 of `spec.md` closed.
  Done when: the note has no open question left and `spec.md` points to it.
- [x] T033 [M13] The core boundary as a test: a check that builds the package set of the Blank template without the frame and fails when it
  imports `agent*`, `driver-*`, `openai`, the frame or a DSH agent package, including the packaged closure and dynamic imports. First finding to
  record: does `acryl-door` still start when the agent plugin is absent (it must use `ctx.get`, not `inject`)?
  Done when: the check runs on `main`, names each offending import, and its result today (pass, or the list the door and any other plugin
  have to fix) is recorded under this ticket.
  First finding, measured 2026-11-11 (not yet a test): the Blank template made with `--bare` (no frame) already is the core. Its
  `package.json` has 7 dependencies (`@deepseek-ai/cordis`, `schemastery`, `@webboxes/app-persistence`, `@webboxes/blends-core`,
  `@webboxes/plugin-hub`, `typescript`, `yaml`); `npm install` adds 17 packages, 32 MB; the same app made with the frame has about 184
  packages and 823 MB. Every plugin under its `plugins/` imports only `@deepseek-ai/cordis` and `schemastery` (the three "agent" matches in
  `acryl-door` are comments). `npm run dev` starts it, and `acryl brief`, `plugin add`, `look`, `act` and `tool call` answer, so an outside
  agent can drive it with the door; its `AGENTS.md` and `docs/framework/` are the instructions. The first question (does the door start with
  no agent plugin) is answered: yes. What is still open: the check itself, and the name `@acryl/core` (today the core is vendored as source
  into each app, `plugins/acryl-router` alone is about 195 files).
  The check, 2026-11-11 (acrylblends `7fcb3c6e`, on its main, not yet pushed): `pnpm run verify:core-boundary`, part of `pnpm run check`.
  It runs `acrylblends init --template blank --yes --install` into a scratch folder and fails on any source import (static, re-export,
  side-effect, dynamic `import()`, `require`) or any package in `package-lock.json` that is the agent pack (`agent*`), a driver (`driver-*`),
  a model vendor (`openai`, `@openai/*`, `@anthropic-ai/*`), the frame (`@acrylblends/*`, `blends-frame`) or a DSH package other than the kernel
  (`@deepseek-ai/cordis`, `schemastery`, `cosmokit`), naming each with file and line. Unit tests: `scripts/lib/core-boundary.test.mjs`.
  Result today: pass (7 dependencies, 17 installed packages, no crossing). What remains for the name `@acryl/core` is the package itself
  (moving the vendored core into it is after the workshop, D8).
- [ ] T034 [M13] `acryl` is the one command and forwards to the parts without changing them. The surface is the v2 discussion's (section 2):
  `acryl` and `acryl web` behave as before; `acryl new` (alias `create`), `acryl install <blend>`, `acryl list`, `acryl update`,
  `acryl blends`, `acryl plugin` (alias `plugins`) and `acryl code` run the existing `acrylblends` CLI and the IDE. Flags reach the parts
  without a `--` (through `npx`/the installed bin; `npm create` needs a separate form, T039).
  Done when: `npx acryl new my-app` makes the same app as `npm create @acryldev/blends@latest my-app -- --template blank --desktop -y --install`
  (file for file), `npx acryl plugin publish hello --owner x` works inside an app, and the existing `acryl` tests still pass. Code only; no publish.
- [ ] T035 [M13, owner's go for each publish, in this order] The canonical names are published: `acryl` with the new subcommands, `create-acryl`
  (`npm create acryl my-app`), `@acryl/blends` and `@acryl/create-blends` (`npm create @acryl/blends my-app`), then `@acryl/create` and
  `@acryl/code`; `acrylblends` and `create-acrylblends` become thin aliases. The v2 discussion's sequence: organization, repository, blends and
  create, core, code and commands, application Blends, Registry and store.
  Done when: an app made by the old command and one made by the new command are identical, `from 'acrylblends'` and
  `from '@acryl/blends'` both resolve in a running app, and ACRYL's own CLI runs on the new package.
- [ ] T036 [M13, after T032] The repository is where the owner decided (question 2): `acrylblends/acrylblends` moved, with its old address
  redirecting, and the pins in `acryldev/acryl` updated.
  Done when: both repositories build from their new places and the old GitHub address opens the new one.
- [ ] T037 [M13, after T033] Core and Full editions of one Blend: a `profiles` field in the Blend format (`core` and `full extends core`), read by
  the resolver, and the Registry offering both.
  Done when: one Blend resolves to a core app with no agent row and a full app with them, from the same id, and both pass the T033 check or
  its inverse.
- [ ] T038 [M13, after T032] Registry ids use the umbrella: a stable id in the Blend's metadata (`com.acryl.crm` in the discussion, `acryl.crm`
  in the registry today; T032 picks one), the npm family `@acryl/blend-*` for Blends that ship as packages, and the old `acrylblends.` ids keep
  resolving.
  Done when: `npx acryl new my-app acryl.notes-desktop` and `acrylblends.notes-desktop` make the same app.
- [ ] T039 [M13, Phase A, before 2026-11-20] Short commands, no `--`, no flag pile: creating an app needs one line and running it one more.
  The defaults of the create command become the frame with agents, the install, and no questions when a directory is given; flags only turn
  things off (`--no-install`, `--bare`). A starter is a plain word after the directory (`my-app notes`), and a registry starter opens inside
  the frame (today `--from` is refused with `--desktop`, so it opens as a bare app: the owner's screenshot of 2026-11-10). `npm create`
  gets the same line through `create-acryl` and `@acryl/create-blends`, whose arguments are all positional.
  Done when: on macOS, Windows and Ubuntu, `npx acryl new my-app` then `cd my-app && npm run dev` opens the frame with the chat and agents, the
  same with `notes`, and a registry starter shows the same frame; the old commands still work; checked from local tarballs before anything is
  published.
- [ ] T040 [M13, Phase A, with T039] The data of an app made by `acryl new` is in `~/.acryl/apps/<id>/data/`, as for an installed app (owner,
  2026-11-11: "data goes to the same location"; the three cases are the table in `app-storage.md`). Findings of 2026-11-11 that shape it:
  (1) the id cannot live in `blend.yaml`, which is committed: a git clone of the app would share the id, so two copies on one machine would share
  one set of chats. It lives in `.acryl/app.json` of the app folder (git-ignored, travels with a moved folder, absent in a clone, which then gets its
  own). (2) The rule "where is the app's home" is repeated in about eight production places (`plugins/instance/index.ts`, `plugins/desktop/frame.ts`,
  `plugins/desktop-web/main.ts`, `packages/cli/src/frame-url.ts`, four spots in `packages/cli/src/ide-profile.ts` including the generated host,
  `packages/cli/src/upgrade.ts`) and hardcoded in about ten `scripts/verify-*.mjs`; they all change together, or the frame, the door and the
  desktop disagree about where the app lives. (3) The engine files chats under the absolute folder they ran in (`sessions/--Users-...--`), so a moved
  app loses them until the engine keys them by app id: that is a change in how the engine names sessions and is not part of this task; the move keeps
  every other file. (4) The door's `.acryl/` folder in the app is its own state and stays there. An app that already has `.acrylblends/` is moved once
  on its first start (copied first, checked file by file, the old folder renamed `.acrylblends.old`, never deleted). The templates' `.gitignore` keeps
  `.acrylblends/` ignored for apps not yet moved.
  Done when: on macOS, Windows and Ubuntu, `npx acryl new shop` then running it writes settings, sessions and logs only under
  `~/.acryl/apps/<id>/data/` (checked with `ACRYL_HOME` set to a scratch folder), nothing under `shop/.acrylblends/`; moving `shop/` to another folder
  keeps its settings and logs; an old app with `.acrylblends/` opens with its data after the move; one function owns the rule and a test fails
  when another file computes it; the instance, CLI, frame, desktop and door tests and the verify scripts pass.
- [ ] T041 [M13, after T035] The sites, READMEs and the workshop guide say `acryl` first: `acryl.dev`, `acrylblends.github.io`,
  `cordisplugins.github.io` and the package pages point to one another and to the same commands.
  Done when: every public page that tells a person how to start shows the same one command.
