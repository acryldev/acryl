# Tasks: the ACRYL launcher (spec 050)

Design first: the owner reviewed `design/launcher.html` and answered Q1-Q3 on 2026-11-12 (D1-D3 in `spec.md`).

- [x] T001 [design] The owner reviews `design/launcher.html` in lavish-axi; the answers to Q1-Q3 are written into `spec.md` as decisions and
  the open questions removed.
  Done when: `spec.md` has no open question and the design page shows the decided behavior.
  Done 2026-11-12: D1-D3 in `spec.md`.
- [ ] T002 [core] The journey model: `acryl-launcher` provides `launcher` (`journeys()`, `start`, `answer`, `cancel`, events). The nine
  journeys of the design page as data, each step running the existing command, each ending with the equivalent command.
  Done when: a test runs every journey headless against a scratch `ACRYL_HOME` and the app it makes equals the app `acryl new` makes, file
  for file; cancelling a step leaves no process behind.
  State 2026-11-12: eight journeys (all but the model one, T010) and the session in `plugins/acryl-launcher`, each journey walked headless
  to its command (tests/session.test.mjs). A journey ends in the `acryl` command itself, so the app it makes is the app `acryl new` makes by
  construction; the session runs nothing, so a cancelled step has no process. Open: the Cordis `launcher` service, built with T004.
- [ ] T003 [terminal] The terminal face with `pi-tui` and `acryl-ui-tui`, opened by the command Q1 decides; arrows, Enter, Esc back, Ctrl-C
  cancel; works at 80 columns and in light and dark terminals.
  Done when: a pseudo-terminal test drives "create an app" with Enter only and gets a running app; the same on Windows Terminal and on
  Ubuntu.
  State 2026-11-12: `apps/acryl-launcher-tui`, opened by a bare `acryl` in a terminal (D1). tests/pty.test.mjs starts the packed selector
  with the real bundle in a pseudo-terminal, presses Enter four times and checks `acryl new my-app blank` ran (a local stand-in for
  create-acrylblends, no network); it passes on this Mac and runs in the Linux and Windows CI.
  Ubuntu walk 2026-11-12 (z370n, Node 24.14, a scratch home, the published `npx -y acryl@0.2.7` in a pseudo-terminal): the menu shows all
  eight journeys; Enter on "Create an app", Enter at the name (`my-app`) and the starter (Blank) shows "This runs now: acryl new my-app
  blank", then makes the app (131 files), installs it (586 packages, about a minute) and starts it at `http://127.0.0.1:3999/?token=...`;
  Ctrl-C stops it and nothing keeps running. Found on the way and fixed in c7fb29c1: on Node 18 (the Ubuntu default) `acryl` failed with
  "Invalid regular expression flags"; it now says it needs Node.js 22.19 and how to get it (ships with the next release). Seen, not yet
  changed: npm's own install output (audit, funding, a deprecation warning) is the noisiest part of the journey for a beginner.
  Open: the same walk on Windows Terminal.
      State 2026-12-22 (Windows walk, text transcript; screenshot still owed): on mbpi9win the display is covered by the owner's
      full-screen blackout window, which was not touched or changed, so no screen capture was possible. Ran the packed 0.4.5
      selector in a Windows ConPTY pseudo-terminal (node-pty) with throwaway USERPROFILE/HOME/APPDATA/LOCALAPPDATA under
      `%TEMP%\spec050-t003\home` and pressed Enter only: the transcript shows `ACRYL Control Center`, `NO APPS YET`,
      `→ + New app`, name default `› my-app`, starter Blank, `Step 1 of 3: getting my-app (@acryldev/create-blends@latest)...`,
      `created my-app (blank) in ...\home\ACRYL\my-app: 124 files`, `✓ Made. Starting my-app now...`, and
      `● my-app running Web acrylblends.my-app`. Stopped with Ctrl+C; no matching Windows processes remained (0); temp folder
      removed. Screenshot of the Windows Terminal walk is still owed (display blackout).
- [ ] T004 [desktop] The desktop face with `@acryl/ui` over the same service, per Q3.
  Done when: a Playwright run on the window makes the same app as T003; an app made in either face is listed in the other.
- [ ] T005 [one file] The desktop launcher builds as one file per OS (DMG for macOS arm64 and x64, NSIS EXE for Windows x64, DEB for Ubuntu
  x64 and arm64) carrying its own Node; installing and creating an app needs nothing else installed.
  Done when: on a fresh account on this Mac, mbpi9win and z370n (scratch user), the downloaded file installs, creates an app and runs it,
  with no Node, npm or git preinstalled (git: the app-storage note's open item decides).
- [ ] T006 [docs] The workshop guide, the READMEs and acryl.dev start with the launcher: "run `npx acryl`" or "download ACRYL".
  Done when: every page that tells a person how to start shows the launcher first and the commands second.
- [ ] T007 [walk] The owner's walk: from nothing to a running app and a pulled plugin, once in the terminal face and once in the desktop
  face, on each OS, without opening the docs.
  Done when: the owner says it is simple; the screenshots are in the workshop handout.
- [ ] T008 [terminal] The ACRYL CLI reads light or dark from `acryl-ui-tui/scheme.js` instead of its own copy
  (apps/acryl-cli/src/tui/theme.ts resolvePaletteMode, themeDetection.ts schemeOfBackground), once acryl-ui-tui ships types.
  Done when: the rules exist once and the CLI theme tests pass against them.
- [x] T009 [packaging] `npx acryl` downloads only the selector and the launcher: the 454 MB IDE runtime (`acryl-cli-<os>-<cpu>`) stops being an
  optional dependency and is fetched and verified when `acryl ade` is chosen, the way `acryl web` fetches the Web runtime.
  Done when: `npx acryl` on a fresh machine shows the launcher after downloading under 1 MB; `acryl ade` then fetches the runtime once.
      Done 2026-12-22: verified on published `acryl@0.4.5`: `npm view acryl@0.4.5 dist.unpackedSize` is 736,041 bytes
      (< 1 MB); `distribution/acryl-npm-launcher/package.json:10-32,63-70` has no `dependencies` or `optionalDependencies`;
      `tests/bundle.test.mjs:5-8` refuses any bundle that imports a package (`node --test ... bundle.test.mjs` passes). Fresh
      throwaway HOME `/tmp/spec050-t009` with empty npm prefix: `npx -y acryl@0.4.5 --version` prints `0.4.5`; npm cache
      after the fetch is 1.3 MB. Under D14 the runtime is no longer `acryl-cli-<os>-<cpu>` inside this package: `acryl ade`
      fetches ADE once (T023 proof) and `acryl ade --tui` downloads the terminal runtime into `~/.acryl/runtime/<version>`
      once (`managed.js:76-87`, test `managed.test.mjs:56-61`).
- [x] T010 [core] "Set up a model": a command that sets a model provider and key for an app (none exists yet: not in the CLI grammar, the
  acrylblends command or the app door), then its journey.
  Done when: the journey sets a working model for an app made by "create an app" and the command it shows does the same.
  Done 2026-11-12: `acryl model` (status), `acryl model set deepseek` (asks for the key with typing hidden, or reads a pipe; stored once in
  `~/.acryl/model.json`, owner-only, never shown beyond its last four characters), `acryl model clear`. Every app the `acryl` command starts
  gets it as DEEPSEEK_API_KEY unless the environment already names one. The launcher has a "Set up a model" row.
- [ ] T011 [design, then both faces] The launcher as the local app store and control center (owner direction 2026-11-12, spec.md
      "Direction"): every app made with ACRYL on this machine in one list (path, Blend, running or not, address, update waiting), open with one
      key, and upkeep from the same place (update, check, share, stop, remove). Needs one registry of local apps under `~/.acryl` that
      `acryl new` and `acryl deploy` write to. Designed in `design/launcher.html` first, for the owner's review.
      Done when: the owner approves the design, and in the terminal face an app made by `acryl new` appears in the list and opens from it.
      State 2026-11-12: design in `design/control-center.html`, answered by the owner (spec.md D6-D9). Build order: the registry
      `~/.acryl/apps.json` and the list in the terminal face first, then the desktop screen, both before the workshop of 2026-11-20.
      Built 2026-11-12 (terminal face): the list `~/.acryl/apps.json` (plugins/acryl-launcher/apps-registry.js), `acryl apps` / `acryl apps add <folder>` /
      `acryl apps remove <id>`, an app made by `acryl new` (direct or from the launcher) listed when the command ends, the ACRYL home screen
      (apps with state and Blend, then + New app, Blends store, Add an app folder, Health, ACRYL ADE, All things to do; Enter opens, u updates,
      p pulls a plugin), "+ New app" asking for the folder (suggests ~/ACRYL, made if missing), `acryl --tui` (the same screen, needs a terminal)
      and `acryl --gui` (opens the installed desktop app, else fetches its installer). Not built yet: running state and the address in the list
      (the launcher runs nothing and records no port), update-waiting, start/stop, deploy, keep (agent apps); the desktop screen (T004).
- [ ] T012 [desktop] Build the Control Center design (`design/control-center.html`) as the desktop screen (owner 2026-11-12 D10): the list and
      numbers (apps, running, updates, on WebBoxes.ai), recent cards, the selected app's panel (Open, Stop, Deploy, Share, Open folder), search,
      + New app (where, name, starter, surface) and Add a folder; each card shows its surface (Web, Desktop) and CLI (TUI) is greyed out with
      "coming". Runs commands with the Node and npm on the machine and says so when missing (T005 comes after).
      Done when: the screen opens as the first screen of the desktop app on this Mac in an isolated home, makes an app, lists an app made in the
      terminal, and matches the design side by side.
      State 2026-11-12: built as `plugins/acryl-launcher-desktop` (Host routes and the screen in the frame's `shell.overlay` seat, composed on Web
      and Desktop; spec 050 "Desktop face"). Run on this Mac in the worktree's own isolated instance: the screen opens first with the design's nav,
      search, + New app, Add a folder, surface chips (CLI (TUI) greyed "coming"), the four numbers, cards and the selected app's panel; an app made
      through its route (`create-acrylblends` with the machine's npm) was listed, started with `npm run dev` and shown running with its address.
      Each app has a surface in `apps.json`; the terminal list shows it too. Not built (disabled with "coming" or a sentence): updates waiting,
      Deploy to WebBoxes.ai, Share, Open folder, Keep and Discard. A Desktop app starts with `npm run desktop` (own window) from the screen and from the
      terminal's "Open an app" (2026-11-13); "+ New app" in the terminal stays Enter-only and makes a Web app (the surface is chosen on the screen, so the
      terminal journey keeps its three answers).
      2026-11-13 (owner: "desktop should also be working", "pulling from registry acrylblends", the first-run popup, the look): the Blends store view lists the
      public registry (acrylblends.github.io/registry/index.json, 49 Blends, searchable) and "Make an app" runs `acryl new <name> --from <id>` in the chosen
      folder; an app that arrives without its dependencies (a registry Blend does) gets `npm install` first, from the screen's making step and from Start,
      shown as "making" / "starting". Seen live in an isolated home: a Desktop app from the registry (CSV Explorer) installed, started with `npm run
      desktop` and opened its own Electron window, the card showing running. The first-run popup now renders Settings > Models itself (DeepSeek key, third-party
      provider, custom API, account sign-in) with "More providers in Settings" and Later. The screen uses the ACRYL IDE's fonts, pill buttons and tokens, with
      colour for contrast, and the store is a card grid.
      Plugins from the screen (owner, 3 hours before a meeting, 2026-11-13): a running app's panel lists its plugins (made in the app, or pulled with their
      source and author), pulls one from a registry source (`github:owner/repo@version`) and shares one made in the app: the app's own publish plan is shown
      (account, repository, version, license, files, the line a friend pulls it with) and nothing is sent until the person clicks yes (the screen sends
      the door's `publish-confirmed` with the plan they read, as the terminal's prompt does). Seen live on this Mac: a plugin pulled from inboxxobni's
      registry repository, a plugin pushed to inboxxobni/acrylblends-demo-hello v0.1.0 (public repository and release confirmed on GitHub); the app's refusal
      (a test plugin in an old tool shape) is shown in its own words.
- [ ] T013 [desktop, both faces later] An assistant panel in the launcher (owner 2026-11-13, spec.md D11): "just right panel with agents where we can ask
      chat or agent claude/codex to use acryl-control and actually click around and control the app and make instantiation, or ask questions how to use
      ACRYL launcher, where to find what - that'd be super useful. Just take our already existing right panel from ACRYLBLENDS or ACRYL IDE."
      Reuse, do not rebuild: the panel is the Blends frame's right panel (`ide/acryl-blends-frame`, `BlendsFrame.tsx`, the `acrylBlendsRight` seat, in the
      acrylblends repository) with its `agent-panel` plugin, or ACRYL ADE's right sidebar (`plugins/acryl-workspace`) with the chat of the DSH client
      plugins; the agents come from `runtime/acryl-control/src/agent/providers` (`claude`, `codex`, `acp`, `dsh-native`); what lets an agent operate a
      page is the app's door (`plugins/acryl-door` in an app: `look`, `act click|type|press`, `tool call`), mounted for the launcher's own page.
      Needs: (1) the panel mounted in the launcher screen's `shell.overlay` seat (or a seat beside it) on Web and Desktop, collapsible, closed by
      default; (2) an assistant that knows the launcher: a prompt section naming the screens (My apps, Running, Blends store, Health, Settings), the
      commands and where each thing is, in the way `acryl-system-prompt` gives the IDE agent its self-knowledge; (3) the launcher's page operable by the
      door (a person can watch the agent click); (4) outward actions (publish a plugin, deploy) still wait for the person's own click, never the agent's;
      (5) a model must be connected first (the first-run popup, `acryl model`): without one the panel says so and opens Settings > Models.
      Done when: on this Mac, with a DeepSeek key, a person types "make me a blank web app called demo" in the panel and the launcher makes it, lists it
      and starts it by itself, and "where do I pull a plugin?" is answered with the screen it is on; the same in the Desktop window.
      State 2026-11-13 (first slice, the owner asked why the panel was not there): an **Assistant** button in the screen's nav opens the ACRYL IDE's own right panel
      (the `rightbar` seat of `acryl-app-shell`: Files, Changes, Review, Checks, Comments, and terminals where Claude, Codex or any CLI agent runs) beside the
      launcher; the screen leaves that column uncovered (`src/client/right-panel.ts`). Seen live on Web. Not built yet: the agent operating the launcher's own
      page through the door (`look`, `act`), the launcher prompt section, and the no-model-yet message.
      State 2026-11-13 (second slice, owner: "wire to acryl-control, right side pane with agents"): (1) nine tools `acryl_launcher_help`, `_apps`, `_blends`,
      `_new_app`, `_start_app`, `_stop_app`, `_plugins`, `_pull_plugin`, `_publish_plan` (`plugins/acryl-launcher-desktop/src/tools.ts`) over the screen's own service,
      registered in `acrylTools` (the DSH chat has them) and on the gateway's default allowlist (`acryl-agent-control`), where Claude Code and Codex reach them over
      MCP or plain JSON; a publish only prepares the plan, the person's click is the yes. (2) The gateway is on in the shared `agent-control-ui` capability
      (`runtime/acryl-harness-runtime/src/coding-capabilities.ts`, `online: true`: loopback, secret-gated). (3) The Assistant button opens a docked column
      (`AssistantPane` in `acryl-agent-control`, asked for by the `acryl:assistant` window event) with the Claude worker, which starts with the gateway's MCP
      config; "Agent terminals" opens the IDE's right panel for Codex and other CLI agents. Seen live on Web with the real `claude` CLI: asked "make a blank web app
      called demo-from-claude", the agent called the tool, the launcher showed it being made and listed the app. The help tool is the launcher's self-knowledge; a
      prompt section for the DSH chat and the door's `look`/`act` on the launcher page remain.
- [x] T014 [desktop] The launcher's two skins (owner 2026-11-13, spec.md D12): "use either like in our current website acryl.dev fonts, colors
      gradients" and "same style as we have in ACRYL IDE". Skin one is ACRYL ADE's (built); skin two is acryl.dev's: Space Grotesk and JetBrains Mono
      (the same files the site ships, OFL, embedded so the screen works offline), the site's near-black `#171717` page, `#202020` cards, `#f7f7f5` text,
      square corners, 1px `rgba(255,255,255,.16)` borders, JetBrains Mono uppercase eyebrows, inverted buttons and the 64px grid pattern as the only
      gradient. A Settings row picks the skin and the screen remembers it. The site is being restructured by another session (fork6), so the tokens are
      copied once and named in `styles.ts`, not read live.
      Done when: Settings > Look switches the whole screen between the two without a reload, both themes (light and dark) read well, and the screen
      side by side with acryl.dev shows the same fonts and colours.
      Done 2026-12-22: `plugins/launcher-desktop/src/client/skin.ts:3-27` defines the two skins and remembers the choice;
      `styles.ts:116-137` carries the acryl.dev tokens and light variant; `Screen.tsx:55,121,158,876-900` sets
      `data-skin`/`data-tone` and the Settings Look radios; tests `tests/skin.spec.ts` and
      `tests/client/screen.spec.tsx:429-449` pass (47 passed in 2 files, 2026-12-22), including switching without reload,
      site fonts added only for the site skin, and remembering the choice.
- [ ] T015 [blends] The tab icon of an app made with "+ New app" (owner 2026-11-13, a screenshot of a tab wearing DeepSeek's whale: "remove it and replace with
      Acryl favicon or Acrylblends favicon"). ACRYL's own web face is fixed (`brandWebIndex` in `runtime/acryl-harness-runtime/src/web-favicon.ts`: it keyed on
      `productName === undefined`, which is never true, so the swap never ran). An app made with `create-acrylblends` still serves `/favicon.svg` from
      `@deepseek-ai/dsh-web-frontend`. Fix in the Blends-owned frame host (`ide/acryl-blends-frame/src/index.ts`, acrylblends repository): a `tapIndex` on the
      app's `webServer` that drops the page's icon links and adds the Acrylblends mark (`acrylblends.github.io/public/favicon.png`, 64 px, embedded as a data
      URL), then a frame package release (`@acrylblends/blends-frame` 0.1.3) and an `acrylblends` CLI release that pins it (see the release notes of 1.5.3).
      Done when: a new app's tab shows the Acrylblends mark and the served page has no DeepSeek icon link.
- [ ] T016 [desktop, blends] The launcher in the Blends frame, so its right panel is the Blends one (owner 2026-11-13, spec.md D13): chat, Claude Code, Codex and Pi,
      a terminal, no browser, no file viewer. Plan: (1) the launcher screen as a standalone page (a small `main.tsx` over `LauncherScreen`, bundled to one browser file,
      served by the app at its page route); (2) its Host half (`LauncherService`, the routes, the nine tools) as plugins of a Blend `acryl.launcher` (the host
      plugin already uses `acrylblends` and `acryl-loopback-http`, which a Blends app has; `appInstance` is the one service to supply); (3) the app opened in the
      Blends frame, whose left panel (branches, versions) can be hidden for it and whose right panel is the Blends one; (4) `acryl` and the desktop app open that
      Blend as the first screen. The docked Assistant (T013) is then removed. Open question for the plan: Desktop shows the frame page in its window, as the IDE Blend
      (`acryl.ade`) does.
      State 2026-11-13 (spike, scratch app from `create-acrylblends blank`): step (1) and (2) proven. The page bundle (`plugins/acryl-launcher-desktop/src/page/main.tsx`) is
      served at the app's `/`, the host half runs as an app plugin (folder `plugins/acryl-launcher-host/` with a `blend.yaml` row of the same name above `extensions`;
      the folder name must equal the exported `name`), and the Blends frame shows the launcher as its canvas with the Blends right panel (Chat, Claude Code, Codex, Pi,
      Terminal, Files, Git, Browser in its "+" menu). Left: ship it as a Blend `acryl.launcher` instead of a hand-made folder, hide the frame's left panel, make
      `acryl`/Desktop open it, then remove the docked Assistant.
      State 2026-11-13 evening: runnable from main. `corepack pnpm launcher gui` (alias `blend`, scripts/launcher-blend.mjs) makes the Blends app once in
      `~/.acryl/launcher` with `create-acrylblends`, copies the launcher into it (page bundle, Host half from `plugins/acryl-launcher-desktop/blend/host` plus the
      shared `src`, the page route, the `blend.yaml` row) and opens it in a window named ACRYL (the Desktop dev bundle rename) with the frame's left panel hidden
      and its right panel open. Light/dark follows the frame; the acryl.dev look is the default. The docked Assistant (T013's AssistantPane and the launcher's
      Assistant button) is removed. Seen: Claude Code starts from the right panel's "+" in the launcher app's folder. Left: the installed `acryl --gui` and
      Desktop's first screen still open the old overlay; ship the app as the Blend `acryl.launcher` instead of the copy step.
      2026-11-14 (ac99e246): the window is the Blends app's own `npm run desktop` (one window per app, its server started or joined and stopped on close,
      window data in the app), named ACRYL with ACRYL's icon; the page closes the frame's left panel and opens the right one itself, so a browser shows the same.
      The launcher app is 547 MB with its node_modules, too big for the Desktop installer (600 MB budget): Desktop's first screen has to make it on first
      start (as `pnpm launcher gui` does) or the launcher ships as a Blends product of its own.
      Done when: on this Mac the first screen of Desktop is the launcher in the frame, the right panel's Claude, Codex and Pi start in the apps folder and can use the
      launcher's tools, and Web shows the same.
- [ ] T017 [blends] Bring the Blends templates to the current frame (owner 2026-11-14: "a lot of our blends templates have still Old version of left panel right
      panel"): after the launcher's final look and full function are done, refactor every registry template (acrylblends.github.io/registry, 55 entries) to
      the current left and right panels, ready for the 2026-11-20 workshop, where people pull and push Blends and Cordis plugins.
      Done when: every template made from the registry opens with the current frame's panels, and the pull / push cycle for a Blend and for a Cordis plugin
      works from the launcher.
      Cause found 2026-11-14 (architecture-review-2026-11-14.md, finding 2): an app's plugin table (`src/app.ts`) and its `blend.yaml` rows are template
      files. `acrylblends upgrade` brings the copied library plugins up to date but not that table, so Small CRM (made today from the registry, library
      current) has no `plugin-share`: `plugin list` and `plugin pull` are refused. `acrylblends add plugin-share` copies the folder but leaves the table and
      the row to the person. Fix in the acrylblends repository: making an app from a registry template brings its table and rows to the current base
      (or `add` wires what it adds), then the registry entries are regenerated and each is checked by making it, starting it and running `plugin list`.
      Fixed 2026-11-14 in acrylblends 1.5.4 and create-acrylblends 1.5.4 (acrylblends fb1f029c, b7a5e8c3; on npm, tagged): `acrylblends add
      plugin-share` mounts it (row, import, registry entry), and `create-acrylblends --from <id>` adds it to a registry starter that has none. Checked on
      Small CRM: `plugin list` and `plugin pull github:inboxxobni/hello-cycle@0.1.0` work; a fresh app made with the published 1.5.4 has the row and the
      entry. Still open: a check that makes every one of the 55 entries, starts it and lists its plugins (only Small CRM was walked), and the owner's
      remark about old left and right panels, which I have not reproduced (an app made today gets the current frame through `upgrade`): needs the name of
      one template that shows it.
- [x] T018 [cli] `acryl new <dir> --from <registry id>` works from the published CLI (seen 2026-11-14: `acryl` 0.2.4 refuses "acryl new needs the ACRYL
      framework checkout", so the registry's `acryl.music` could only be made from the checkout's CLI).
      Done 2026-12-22: the 0.2.4 refusal does not reproduce on 0.4.5. The selector forwards `new ... --from ...` unchanged to
      `@acryldev/create-blends@latest` (`distribution/acryl-npm-launcher/forward.js:19,44,143-146`; unit test
      `tests/forward.test.mjs:32-48`). Published run: fresh throwaway HOME `/tmp/spec050-t018-pub` and empty npm prefix,
      `npx -y acryl@0.4.5 new my-app --from acrylblends.csv-explorer` exits 0 and makes the framed app (359 files, from
      `acrylblends.csv-explorer 0.1.4`). `create-acrylblends` prints Next (`npm install`, `npm run dev`) and installs/starts
      nothing on this path (the same under a PTY); following those in the same throwaway HOME, `npm install` exits 0,
      `npm run dev` prints `http://127.0.0.1:56742/?token=<redacted>`, and `curl -sS -L
      -c jar -b jar` returns `200 http://127.0.0.1:56742/` (27,472-byte page); stopped, no listener left. Packed runs: `/tmp/spec050-t018` (with `--no-start`) and `/tmp/spec050-t018-exact`, packed
      `/tmp/t018-pack/acryl-0.4.5.tgz` in a temp prefix: the command exits 0 and makes the same 359-file app; `acryl apps`
      on the first lists `my-app  ready  acrylblends.my-app  /private/tmp/spec050-t018/work/my-app`; after its Next steps
      the first page answered `200 http://127.0.0.1:56929/` (27,472 bytes); stopped, no listener left.
- [x] T019 [share] Share a whole app from its card (architecture-review-2026-11-14.md, plan item 2). The app's own command does it: `npm run share`
      (acrylblends `plugins/save/share.ts` and `share-cli.ts`, commits eee8a9b4 and dd63703c on acrylblends main, in the release after 1.5.4): the plan
      (`--json`: repository, new or existing, visibility, changed files) sends nothing; `--confirm <plan>` sends exactly that plan and nothing when the
      app changed since. The launcher's "Share" button (`plugins/acryl-launcher-desktop/src/client/Screen.tsx` SharePanel, `src/service.ts` sharePlan and
      share, routes `share-plan` and `share`) shows the plan and sends on the person's yes; the app need not be running. An app made before the command
      is told to run `npx acrylblends@latest upgrade`. Walked for real 2026-11-14 through the launcher's routes on a scratch home: a private repository
      `inboxxobni/crm` was created, saved to and pushed to; a stale plan was refused. Not looked at in a browser (the browser extension was not connected);
      the screen is covered by its component test.
- [ ] T020 [cli] D14 the one entry point. Slice 1 (selector): no runtime in `npx acryl`; `acryl ade [--web|--gui|--tui]` with ADE kept in
      `~/.acryl/ade`; the terminal agent installed on first use; the launcher's "Open ACRYL ADE" asks browser, window or terminal. Walked 2026-11-17 on
      a packed 0.2.8 selector in an empty home: install 89 KB; `acryl ade` made, installed and served ADE in 88 s; `acryl ade --gui` opened its window
      (the first run fetched Electron, about 4 min). Not walked: `--tui` (the runtime download), Windows.
- [x] T021 [ade] ADE's Settings does nothing ("Settings is not available in this window", seen by the owner 2026-11-17): the workbench root rendered no
      DSH Settings trigger. Fixed in `@acrylblends/app-shell` 0.1.1 (acrylblends f7aeda9b): the shell fills `settings.launcher` with a hidden fallback
      trigger and draws `sidebar.settings`; the Blends frame's gear still wins. Walked 2026-11-17 on a fresh `create-acrylblends --from acryl.ade` +
      `npm install` (Settings opens) and on a Blank Blend (one gear, Settings opens).
- [x] T022 [ade] `acryl ade` should open on the folder it was started in; today ADE's only project is its own install folder (`~/.acryl/ade`), and the
      window and tab are titled `ade`.
      Done 2026-12-22: `distribution/acryl-npm-launcher/managed.js:67-74` computes `ACRYL_OPEN_FOLDER` (not the home or
      ACRYL's own folder), `cli.js:278` passes it to the app; `framework/packages/cli/src/ide-profile.ts:165` and
      `plugins/workspace/src/index.ts:147-148` read `openFolder` into the workbench's first project; tests
      `managed.test.mjs:63-70` and `framework/packages/cli/test/ide-profile.test.ts:454` pass; selector managed/route/bundle
      tests pass 19/19 (2026-12-22).
- [x] T023 [ade, release] A prebuilt ADE per OS (a GitHub release of acrylblends/05-acryl-ade with the installed app), so the first `acryl ade` is one
      download instead of `npm install` (529 MB of node_modules, 74 to 88 s on a fast line). Done 2026-11-17: release v0.1.0 of acrylblends/05-acryl-ade with six
      installers (macOS dmg, Windows exe, Linux deb; arm64 and x64), built by its Release workflow on a `v*` tag, linked from its README and its Blend page; the
      Windows x64 installer installed and opened with Settings working. Left: `acryl ade` still makes ADE from source rather than taking the download; the macOS
      and Linux builds from CI not launched; Windows arm64 not run.
      Done 2026-12-22 (prebuilt path): `distribution/acryl-npm-launcher/ade-release.js` selects the OS/CPU asset from the latest release, takes the
      expected SHA-256 from GitHub's release asset `digest` (never from the download), verifies, unpacks under `<home>/ade` and remembers it in
      `.prebuilt.json`; `adePlan` starts the packaged app's frame host in Node for the browser, its own executable for `--gui`, keeps an existing
      source copy, and falls back to `managedSteps` with a clear message when there is no asset for this OS/CPU, no digest, a download/unpack
      failure or a hash mismatch. `cli.js` `openAde` uses it; `managed.js` stays the source path. Tests: `tests/ade-release.test.mjs` (6 passing;
      asset selection, digest success, hash mismatch fails closed and removes the archive, missing digest never downloads, source/marker reuse,
      prebuilt start steps). Live on AION (macOS arm64, Node v24.14.0), fresh throwaway HOME `/tmp/spec050-t023`: packed `acryl-0.4.5.tgz` from
      this branch, `acryl ade` with `ACRYLBLENDS_PORT=0 ACRYL_NO_OPEN=1`: log shows `downloading ACRYL ADE v0.2.12 (ACRYL-ADE-mac-arm64.dmg, about
      205 MB)`, `verified ... against the release asset digest (sha256 a209de858471dbf7385ba96268c9d2526a40c723838865e644b746f0fe817c55)` (matches
      the GitHub API asset digest), installed at `/tmp/spec050-t023/home/.acryl/ade/ACRYL ADE.app`, started at
      `http://127.0.0.1:51187/?token=<redacted>`, first page answered `200 http://127.0.0.1:51187/` (28,245 bytes); 33 s from command to host;
      stopped, no process or listener left; no npm install or create ran. Not walked live: Linux `.tar.gz` and Windows NSIS installs, the packaged
      window executable (`--gui`), and Windows arm64 (original left items); unit tests cover selection/fallback.
- [ ] T024 [blends] The window and browser launcher as a published Blend, opened by `acryl --gui` and `acryl --web` (D14). Done: acrylblends/63-acryl-control-center (renamed
      ACRYL Control Center 2026-11-17, release v0.1.0 with six installers), registry entry `acryl.control-center` (made and run from the registry 2026-11-17), the ADE card opens ADE in a window or the browser (made in `<home>/ade` on first
      use, walked: made, installed, served, Settings opens), selector routes `--gui`/`--web` to it. Left: the window is named after the folder (`launcher`), not
      ACRYL Control Center, because create renames the package; `npx acryl --web` walked from npm 0.2.10 (made in ~/.acryl/control-center, served), `--gui` not yet.
      State 2026-12-22: window naming is fixed in `managed.js:20-24` (`managedEnv`, test `managed.test.mjs:72-76`), passed
      at `cli.js:224,278`, and read by `plugins/instance/index.ts:76` (test `instance.test.ts:94-104`); selector routing and
      installed-app detection are covered by `managed.test.mjs` and `route.test.mjs` (19/19 passing). Still missing: a live
      `acryl --gui` walk (window opened from the copy); task stays open. (AION attempt made and installed Control Center and
      reached `starting ACRYL Control Center` / `Preparing the desktop window`, but Electron did not open in time; temp cleaned.)
- [x] T025 [blends, registry] create-acrylblends 1.5.6 cannot finish a Blend whose `src/app.ts` has its own registrations: the frame step's library upgrade
      refuses ("src/app.ts ... is not the previous release's scaffold"). Registry entries acrylblends.agent, acrylblends.chat, acrylblends.notes-desktop fail
      (`acryl new --from` them leaves an unframed app), and the registry site's "Every app starter can be created" check is red since 2026-11-17. agent also
      carries a stale `plugins/plugin-share` with no row, which the frame step's `add plugin-share` refuses. Owner of the fix: the acrylblends upgrade step.

      Done 2026-11-17 (acrylblends 666f3eaa, released as acrylblends and create-acrylblends 1.5.7): create runs `upgrade` before it mounts
      plugin-share; `add` mounts a plugin whose folder is there without its row; upgrade's frame step no longer copies plugin-share twice; the
      registry's acrylblends.agent lost its stale plugins/plugin-share. Walked from npm 1.5.7: chat, agent and notes-desktop are made in the frame.

- [x] T026 [cli] `acryl new <dir> --from <registry id>` installs and starts the app the same way `acryl new <dir>` (the blank path) does, and
      `--no-start` works on that path too. Gap found 2026-12-22 while proving T018: on 0.4.5 the selector forwards `--from` unchanged to
      `@acryldev/create-blends@latest` (`forward.js:44,143-146`), which prints `Next: npm install; npm run dev` and installs or starts
      nothing; `--no-start` has no effect. Fix after T023 as its own commit, with a forward test and a published-style proof.
      Done 2026-12-22: `distribution/acryl-npm-launcher/forward.js:44-55,73-92` recognizes the registry-id shape in `--from`
      and lets it take the blank app path (create with `--no-install`, one install, start in a terminal unless `--no-start` or
      `--bare`); sources and explicit `--install`/`--no-install`/`--pm` still go to create-acrylblends unchanged. Unit tests:
      `tests/forward.test.mjs:32-49` (`node --test` forward tests pass 12/12 on 2026-12-22). Packed-selector proof in PTYs,
      fresh throwaway HOMEs and temp prefixes: `acryl new my-app --from acrylblends.csv-explorer` created 359 files,
      installed 677 packages (`acryl: installing my-app (from the shared install when one fits)`; `node_modules` present),
      started (`acryl: starting my-app ...`) and its first page answered `200 http://127.0.0.1:63906/` (27,472 bytes); then
      stopped, no listener left. In `/tmp/spec050-t026-nostart`, the same command with `--no-start` exited 0 after creating
      and installing 677 packages (`node_modules/.package-lock.json` present), with no server/URL and no listener left.
- [x] T027 [ade, update] When `acryl ade` starts and a newer ACRYL ADE GitHub release exists, say so in one line and update
      only on `acryl ade --update` (or on a yes); the check is one cheap GitHub API call, and when GitHub is unreachable it must
      fail silently and never block the start. Open 2026-12-22 from review of T023: once `.prebuilt.json` exists, `adePlan`
      reuses it and never moves to a newer release. Build after T026 if there is time, with a test.
      Done 2026-12-22: `distribution/acryl-npm-launcher/ade-release.js` `isNewerVersion` compares x.y.z tags; `adePlan` with an
      installed prebuilt marker checks the release with a 2 s timeout (`defaultFetchRelease(2000)`) and catches every error
      silently (no message, installed app still starts); without `--update` it downloads/installs nothing and returns the one
      line `ACRYL ADE <new> is available (installed <old>); run acryl ade --update to update`; with `update: true` it downloads,
      verifies against the release digest and installs the newer release, and a failed update (for example hash mismatch) keeps
      the installed app and says `...; keeping the installed ACRYL ADE <old>`. `managed.js` `adeArgs` reads `--update` apart
      from the surface words; `cli.js` `openAde` passes it (and refuses it for `--tui`). Tests: `tests/ade-release.test.mjs`
      (notice, same version silent, offline silent, download+install on `--update`, mismatch keeps old, version compare) and
      `tests/managed.test.mjs` (`adeArgs`); `node --test` on both files passes 21/21 on 2026-12-22. `installAdeArchive` unpacks
      into `<home>/ade.next`, swaps it into `<home>/ade` through `<home>/ade.prev` only after the layout check, writes the
      marker and then removes `ade.prev`; a failed unpack keeps the old app and marker intact (test: failed unpack keeps old,
      successful update swaps in `ade.next`). Not walked live: a real newer GitHub release (latest v0.2.12 equals the installed
      one) or an interactive yes prompt (only `--update` is accepted).
