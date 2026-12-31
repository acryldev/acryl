# ACRYLBLENDS documentation

ACRYLBLENDS is the public ACRYL framework, in two parts.

- **The framework** is `import { Acryl } from '@acryldev/blends'`: a small web framework on Web Standards that runs on Node.js (Bun experimental), with each middleware and helper at its own
  subpath (`acrylblends/cors`, `acrylblends/node-server`). Start a project with `npm create @acryldev/blends@latest`.
- **Blends** are apps built from [Cordis](https://www.npmjs.com/package/@deepseek-ai/cordis) plugins: ACRYL's router, shared state and inspector, and a library of plugins extracted from ACRYL
  (instance, settings, live extensions, an agent that extends the app it runs in, tasks, the app manifest, save). `acrylblends init` copies what you pick into your app. You own
  every copied line.

## Start here

| I want to | Read |
| --- | --- |
| Use the framework: handlers, routing, middleware | [Framework documentation](framework/README.md), [Getting started](framework/getting-started/basic.md) |
| Look up a call | [API summary](framework/api/summary.md), [Routing](framework/api/routing.md), [Context](framework/api/context.md), [Request](framework/api/request.md) |
| Use the framework inside a Cordis app | [Acryl in a Cordis app](framework/cordis/acryl-in-a-cordis-app.md), [Mounting](framework/cordis/mounting.md), [Plugin lifecycle](framework/cordis/plugin-lifecycle.md) |
| Move to 1.0 | [Migration to 1.0](framework/cordis/migration-to-1-0.md) |
| Move from 0.4 or 0.3 | [Migration from 0.4](framework/cordis/migration-from-0-4.md), [Migration from 0.3](framework/cordis/migration-from-0-3.md) |
| Create a Blend app and run it | [Getting started](getting-started.md) |
| Let an agent extend my running app | [Extending a running app](agent/extending-apps.md) |
| Describe my app as data | [The app manifest](blends/manifest.md) |
| See every plugin in the library | [The plugin library](plugins.md) |
| Build with Cordis itself | [Building with Cordis](cordis.md) |

## The framework docs (generated)

[framework/README.md](framework/README.md) is the framework's own text, kept in this repository and shipped inside every new app.
`pnpm run verify:framework` fails when the exports map of the package is out of date. The pages write `import { Acryl } from '@acryldev/blends'`; in a
generated Blend app the same names are the vendored plugin source in `plugins/router/src/` (see the app's `AGENTS.md`).

## Our own pages

- [Getting started](getting-started.md) - create an app, run it, add plugins, lock it, save it
- [The desktop shell](desktop.md) - `--desktop`, `npm run desktop`: an Electron window on the app's own server
- [The plugin library](plugins.md) - every plugin: what it does, its service, its config, where it came from
- [Releasing](releasing.md) - the steps of a release and the rule that its gates run the installed package
- [The PTY driver (plan)](plans/pty-driver.md) - M8: a coding agent in a real terminal inside the app folder, acting through the door
- [The PTY driver with real agents](plans/pty-driver-evidence.md) - M8 evidence: claude, codex and pi each build a feature in the terminal tab
- [The 1.0 docs claim audit](plans/docs-1-0-claim-audit.md) - every claim on the framework docs and the sites checked against the code; what was fixed
- [Real-agent runs against 1.0.0-rc.1](plans/release-evidence-1-0.md) - M10 evidence: codex and pi on the agent, notes and chat starters, claude once
- [The Electron adapter (design)](plans/electron-adapter.md) - windows and menu as door verbs, `--window` on look and act, how the desktop shell reaches the door
- [The site patches](plans/site-patches/README.md) - patches for the hand-written pages of acrylblends.github.io (`git am`)
- [WebSocket upgrades on the router (plan)](plans/router-websocket.md) - spec 047 T009: upgrade routes owned by the mounting plugin
- [Build, then check it through the door](plans/door-build-and-check-evidence.md) - the recorded run: an agent builds a page, installs it, and clicks through it in one run
- [The workshop registry](plans/workshop-registry.md) - acryldev/workshop-2026-11-20: how a pull request becomes a listed app, the rules, the rehearsal and its timings
- [After 1.0: tickets](plans/framework-1-1-tickets.md) - 1.0.1 security fix, the 1.1 items with priority and order, what is parked
- [Framework 1.0 readiness](plans/framework-1-0-readiness.md) - audit: the API surface to freeze, the missing upgrade path, what is experimental; each item must-fix or later
- [Workshop readiness](plans/workshop-readiness.md) - the newcomer path walked on 1.0.0 (macOS): the step table, the frictions ranked, and a 90-minute outline
- [The ACRYL frame and IDE in the framework](plans/ide-port.md) - a plan: the ACRYL frame under every app, what ports from ACRYL, DSH as the host, the slices in order, Electron, risks and estimates
- [Publishing the frame's packages](plans/frame-publish.md) - the dry-run pipeline: the one naming value, the original tests, provenance, pack contents, the peer rule, a tarball install that boots the frame, and the npm org it needs
- [IDE port: the packages and their exact dependencies](plans/ide-port-packages.md) - generated from ACRYL's checkout: what ports, what is replaced, the one peer-dependency change
- [IDE port, slice 0: the decision record](plans/ide-slice0.md) - the spike: DSH hosts, the framework as profile rows, measured cost, the DSH pin and its upgrade routine
- [IDE port: the host inversion](plans/ide-host-inversion.md) - owner decision 2026-10-31: our own framework hosts the app, DSH packages are rows of our composition; what it replaces and what it keeps
- [IDE port: where it stands](plans/ide-port-status.md) - live status: what is landed, the slice 6 decisions, the next steps and the open question
- [IDE port, slice 1 against ACRYL's desktop](plans/ide-slice1-frame-comparison.md) - the first frame comparison: the numbers, what matches, and what each difference belongs to
- [IDE port, slice 2: the frame comparison](plans/ide-slice2-frame-comparison.md) - 18 views, 13 within 2%: the frame, both themes, the collapsed sidebar and the terminal pass; the one desktop-only right-panel row and the remaining Settings diffs
- [IDE port, slice 3: chat, models and sessions](plans/ide-slice3-chat.md) - the connect-a-model card, where the key goes, the gate that proves the chat uses it and that a session survives a restart, and the frame numbers
- [IDE port, slice 4: files, the editor, Changes and Review](plans/ide-slice4-panels.md) - the four new comparison views, the committed git fixture both surfaces open, and the numbers
- [IDE port, slice 5: account sign-in](plans/ide-slice5-signin.md) - @acryldev/sign-in ported and mounted in Settings > Models, the account join that keeps the API-key card away, the token boundary and its test, and the comparison
- [Sharing a plugin between people](plans/plugin-share.md) - the plugin-share mini-design: the order of a pull and why no refusal has anything to undo, the plan a person says yes to, and what the app remembers
- [Workshop outline v2](plans/workshop-outline-v2.md) - the refocused workshop: a visual app built and driven by the agent inside it, with the capability each block depends on
- [Extending a running app](agent/extending-apps.md) - extensions, the builder, durable tasks; how an agent writes a plugin
- [The app manifest](blends/manifest.md) - `blend.yaml`: the app as data, parameters, diagnostics, the lock
- [Building with Cordis](cordis.md) - plugins, services, `inject`, effects, events, a scope per task
- [Release notes 0.9.1](release-notes/0.9.1.md) - a fix: apps made by the installed command line start again
- [Release notes 0.9.2](release-notes/0.9.2.md) - Stop cancels the app's own agent, a secrets scan in check
- [Release notes 0.10.0](release-notes/0.10.0.md) - driver-pty: a coding agent in a real terminal in the app, the panel's drivers as a registry
- [Release notes 1.0.5](release-notes/1.0.5.md) - the app's own agent drives the page with a real model; the agent template's tests no longer collide with /hello
- [Release notes 1.0.6](release-notes/1.0.6.md) - the desktop app's windows and menu as door verbs (window, menu, --window), guarded against ending the session; a clean tarball
- [Release notes @acryldev/blends 1.7.18](release-notes/blends-1.7.18.md) - Cordis plugins share to GitHub, the registry and npm, and update in place
- [Release notes @acryldev/create-blends 1.7.18](release-notes/create-blends-1.7.18.md) - released with blends 1.7.18
- [Release notes @acryldev/blends 1.7.31](release-notes/blends-1.7.31.md) - `pack --from .` exports a running app (a folder is copied as git sees it); sign-in 0.2.4
- [Release notes @acryldev/create-blends 1.7.31](release-notes/create-blends-1.7.31.md) - released with blends 1.7.31
- [Release notes @acryldev/blends 1.7.32](release-notes/blends-1.7.32.md) - a desktop app's update copy runs behind an Updating window, a locked file is said in a window, the start has its own log (desktop-shell 0.1.12)
- [Release notes @acryldev/create-blends 1.7.32](release-notes/create-blends-1.7.32.md) - released with blends 1.7.32
- [Release notes @acryldev/blends 1.7.33](release-notes/blends-1.7.33.md) - the Dock and Cmd+Tab name a desktop app as its window does (desktop-shell 0.1.14)
- [Release notes @acryldev/create-blends 1.7.33](release-notes/create-blends-1.7.33.md) - released with blends 1.7.33
- [Release notes @acryldev/blends 1.7.52](release-notes/blends-1.7.52.md) - an upgrade keeps an app's DSH profile when its package was renamed
- [Release notes @acryldev/create-blends 1.7.52](release-notes/create-blends-1.7.52.md) - released with blends 1.7.52
- [Release notes @acryldev/blends 1.7.53](release-notes/blends-1.7.53.md) - no false Electron "download failed" (desktop-shell 0.2.3); the ACRYL screen works on its own server (launcher-desktop 0.2.8)
- [Release notes @acryldev/create-blends 1.7.53](release-notes/create-blends-1.7.53.md) - released with blends 1.7.53
- [Release notes @acryldev/blends 1.7.54](release-notes/blends-1.7.54.md) - Continue in the cloud in the frame (cloud-sessions 0.1.0, blends-frame 0.6.0, ui 0.6.0, workspace 0.4.0)
- [Release notes @acryldev/create-blends 1.7.54](release-notes/create-blends-1.7.54.md) - released with blends 1.7.54
- [Release notes @acryldev/blends 1.7.55](release-notes/blends-1.7.55.md) - Continue in the cloud moves real terminal sessions (cloud-sessions 0.1.1 on session-move 0.3.1)
- [Release notes @acryldev/create-blends 1.7.55](release-notes/create-blends-1.7.55.md) - released with blends 1.7.55
- [Release notes @acryldev/blends 1.7.56](release-notes/blends-1.7.56.md) - Continue in the cloud moves a live chat mid-task (cloud-sessions 0.1.2 on session-move 0.3.3)
- [Release notes @acryldev/create-blends 1.7.56](release-notes/create-blends-1.7.56.md) - released with blends 1.7.56
- [Release notes @acryldev/blends 1.7.57](release-notes/blends-1.7.57.md) - Open in Control Center from the Blends store (acryl:// links: desktop-shell 0.2.5, launcher-desktop 0.2.12, launcher 0.3.1)
- [Release notes @acryldev/create-blends 1.7.57](release-notes/create-blends-1.7.57.md) - released with blends 1.7.57
- [Release notes @acryldev/blends 1.7.64](release-notes/blends-1.7.64.md) - Share live in Control Center; apps answer only their own address by default (`ACRYL_ALLOWED_HOSTS`); the ACRYL CORE starter
- [Release notes @acryldev/create-blends 1.7.64](release-notes/create-blends-1.7.64.md) - released with blends 1.7.64
- [Release notes @acryldev/blends 1.7.63](release-notes/blends-1.7.63.md) - in a shared box the agent reads who asked; speaker arms expire and names survive a Host restart (blends-frame 0.12.0)
- [Release notes @acryldev/create-blends 1.7.63](release-notes/create-blends-1.7.63.md) - released with blends 1.7.63
- [Release notes @acryldev/blends 1.7.62](release-notes/blends-1.7.62.md) - watched sessions no longer leak secret files (T108: node-server 0.5.0, web-server 0.5.0); known limit: a watcher sees what a terminal prints
- [Release notes @acryldev/create-blends 1.7.62](release-notes/create-blends-1.7.62.md) - released with blends 1.7.62
- [Release notes @acryldev/blends 1.7.61](release-notes/blends-1.7.61.md) - lazy C1 chat display rows; Kiro, Ante, Devin, Antigravity and Autohand in a box plus version rows (T107); cloud send preflight (session-move); owed-package release publishing; tar alerts wait on DeepSeek Harness
- [Release notes @acryldev/create-blends 1.7.61](release-notes/create-blends-1.7.61.md) - released with blends 1.7.61
- [Release notes @acryldev/blends 1.7.60](release-notes/blends-1.7.60.md) - new apps install again with npm (skill-mcp-manager 1.3.4 accepts React 19); a pre-publish npm install check
- [Release notes @acryldev/create-blends 1.7.60](release-notes/create-blends-1.7.60.md) - released with blends 1.7.60
- [Release notes @acryldev/blends 1.7.59](release-notes/blends-1.7.59.md) - DeepSeek Harness 0.3 and React 19; catalog agents in a box (T107); lazy client chunks, a bundled door page runtime and compressed JSON responses (T101)
- [Release notes @acryldev/create-blends 1.7.59](release-notes/create-blends-1.7.59.md) - released with blends 1.7.59
- [Release notes @acryldev/blends 1.7.58](release-notes/blends-1.7.58.md) - a picked element reaches a box chat (T109); a brought-back chat's title and saved-copy link (T112); a smaller, faster first page and leaner packages (T101); smaller durable writes (T106); the KV row lock on Postgres (T100); the kit's signed-call verification (TD-013)
- [Release notes @acryldev/create-blends 1.7.58](release-notes/create-blends-1.7.58.md) - released with blends 1.7.58
- [Release notes @acryldev/blends 1.7.51](release-notes/blends-1.7.51.md) - a refused page channel stops retrying; a hosted frame says where it runs; skill-mcp-manager 1.3.3
- [Release notes @acryldev/create-blends 1.7.51](release-notes/create-blends-1.7.51.md) - released with blends 1.7.51
- [Release notes @acryldev/blends 1.7.50](release-notes/blends-1.7.50.md) - the editor bar shows an attached agent's shared session, read-only (blends-frame 0.5.0)
- [Release notes @acryldev/create-blends 1.7.50](release-notes/create-blends-1.7.50.md) - released with blends 1.7.50
- [Release notes @acryldev/blends 1.7.49](release-notes/blends-1.7.49.md) - an attached agent may show its session read-only in a shared box (blends-frame 0.4.0)
- [Release notes @acryldev/create-blends 1.7.49](release-notes/create-blends-1.7.49.md) - released with blends 1.7.49
- [Release notes @acryldev/blends 1.7.48](release-notes/blends-1.7.48.md) - builds are the same in any folder (T104); first release through npm trusted publishing (ui 0.5.0 and six packages that carry it)
- [Release notes @acryldev/create-blends 1.7.48](release-notes/create-blends-1.7.48.md) - released with blends 1.7.48
- [Release notes @acryldev/blends 1.7.47](release-notes/blends-1.7.47.md) - an attached coding agent shows beside its person in a shared box (blends-frame 0.2.25)
- [Release notes @acryldev/create-blends 1.7.47](release-notes/create-blends-1.7.47.md) - released with blends 1.7.47
- [Release notes @acryldev/blends 1.7.46](release-notes/blends-1.7.46.md) - a shared box: who is here, the watch level, shared terminals, "Asked by" (node-server 0.2.1, workspace 0.2.8, blends-frame 0.2.24)
- [Release notes @acryldev/create-blends 1.7.46](release-notes/create-blends-1.7.46.md) - released with blends 1.7.46
- [Release notes @acryldev/blends 1.7.45](release-notes/blends-1.7.45.md) - a packed desktop app starts in a symlinked home (instance, desktop-shell 0.2.1)
- [Release notes @acryldev/create-blends 1.7.45](release-notes/create-blends-1.7.45.md) - released with blends 1.7.45
- [Release notes @acryldev/blends 1.7.44](release-notes/blends-1.7.44.md) - a new app is faster to make (Electron on demand, desktop-shell 0.2.0, instance 0.2.0)
- [Release notes @acryldev/create-blends 1.7.44](release-notes/create-blends-1.7.44.md) - released with blends 1.7.44
- [Release notes @acryldev/blends 1.7.43](release-notes/blends-1.7.43.md) - a Blend declares what it offers and wants (manifest 0.1.4, blends-core 0.6.4)
- [Release notes @acryldev/create-blends 1.7.43](release-notes/create-blends-1.7.43.md) - released with blends 1.7.43
- [Release notes @acryldev/blends 1.7.42](release-notes/blends-1.7.42.md) - upgrade brings an app's frame packages to the current frame release
- [Release notes @acryldev/create-blends 1.7.42](release-notes/create-blends-1.7.42.md) - released with blends 1.7.42
- [Release notes @acryldev/blends 1.7.41](release-notes/blends-1.7.41.md) - Share with team in every app's Settings > Share; the framework by its name
- [Release notes @acryldev/create-blends 1.7.41](release-notes/create-blends-1.7.41.md) - released with blends 1.7.41
- [Release notes @acryldev/blends 1.7.40](release-notes/blends-1.7.40.md) - one copy of settings in an app again (workspace 0.2.6, blends-frame 0.2.20)
- [Release notes @acryldev/create-blends 1.7.40](release-notes/create-blends-1.7.40.md) - released with blends 1.7.40
- [Release notes @acryldev/blends 1.7.39](release-notes/blends-1.7.39.md) - acrylblends own; frame packages carry their source; updates in a Blend copy
- [Release notes @acryldev/create-blends 1.7.39](release-notes/create-blends-1.7.39.md) - released with blends 1.7.39
- [Release notes @acryldev/blends 1.7.38](release-notes/blends-1.7.38.md) - one OS id per app in the desktop shell; one copy of instance
- [Release notes @acryldev/create-blends 1.7.38](release-notes/create-blends-1.7.38.md) - released with blends 1.7.38
- [Release notes @acryldev/blends 1.7.37](release-notes/blends-1.7.37.md) - one copy of app-persistence in an app again (plugin-hub-core 0.2.5)
- [Release notes @acryldev/create-blends 1.7.37](release-notes/create-blends-1.7.37.md) - released with blends 1.7.37
- [Release notes @acryldev/blends 1.7.36](release-notes/blends-1.7.36.md) - acrylblends release-workflow: a v tag builds the app's installers on GitHub and publishes them
- [Release notes @acryldev/create-blends 1.7.36](release-notes/create-blends-1.7.36.md) - released with blends 1.7.36
- [Release notes @acryldev/blends 1.7.35](release-notes/blends-1.7.35.md) - an update never breaks the running app half way, a failed install takes it back; a Blend's chat lists and switches its plugins
- [Release notes @acryldev/create-blends 1.7.35](release-notes/create-blends-1.7.35.md) - released with blends 1.7.35
- [Release notes @acryldev/blends 1.7.34](release-notes/blends-1.7.34.md) - a Blend's chat has the tools its plugins give (app-context 0.2.2); the acryl-app skill loads
- [Release notes @acryldev/create-blends 1.7.34](release-notes/create-blends-1.7.34.md) - released with blends 1.7.34
- [Release notes @acryldev/blends 1.7.30](release-notes/blends-1.7.30.md) - a packed product is named for the product; an app is named as its Blend names it
- [Release notes @acryldev/create-blends 1.7.30](release-notes/create-blends-1.7.30.md) - released with blends 1.7.30
- [Release notes @acryldev/blends 1.7.29](release-notes/blends-1.7.29.md) - staged only, replaced by 1.7.30
- [Release notes @acryldev/create-blends 1.7.29](release-notes/create-blends-1.7.29.md) - staged only, replaced by 1.7.30
- [Release notes @acryldev/blends 1.7.28](release-notes/blends-1.7.28.md) - an installed app shows its product version and opens saved; one copy of each @acryldev package
- [Release notes @acryldev/create-blends 1.7.28](release-notes/create-blends-1.7.28.md) - released with blends 1.7.28
- [Release notes @acryldev/blends 1.7.27](release-notes/blends-1.7.27.md) - staged only, replaced by 1.7.28
- [Release notes @acryldev/create-blends 1.7.27](release-notes/create-blends-1.7.27.md) - staged only, replaced by 1.7.28
- [Release notes @acryldev/blends 1.7.26](release-notes/blends-1.7.26.md) - staged only, replaced by 1.7.28
- [Release notes @acryldev/create-blends 1.7.26](release-notes/create-blends-1.7.26.md) - staged only, replaced by 1.7.28
- [Release notes @acryldev/blends 1.7.25](release-notes/blends-1.7.25.md) - a new app's first test passes whatever its folder is called
- [Release notes @acryldev/create-blends 1.7.25](release-notes/create-blends-1.7.25.md) - released with blends 1.7.25
- [Release notes @acryldev/blends 1.7.24](release-notes/blends-1.7.24.md) - a Linux .deb is named after the product and depends on the sound library
- [Release notes @acryldev/create-blends 1.7.24](release-notes/create-blends-1.7.24.md) - released with blends 1.7.24
- [Release notes @acryldev/blends 1.7.23](release-notes/blends-1.7.23.md) - an installed app's Host finds its server plugin; app versions shown
- [Release notes @acryldev/create-blends 1.7.23](release-notes/create-blends-1.7.23.md) - released with blends 1.7.23
- [Release notes @acryldev/blends 1.7.22](release-notes/blends-1.7.22.md) - staged only, replaced by 1.7.23
- [Release notes @acryldev/create-blends 1.7.22](release-notes/create-blends-1.7.22.md) - released with blends 1.7.22
- [Release notes @acryldev/blends 1.7.21](release-notes/blends-1.7.21.md) - a shared app is a template by its blend.yaml alone
- [Release notes @acryldev/create-blends 1.7.21](release-notes/create-blends-1.7.21.md) - released with blends 1.7.21
- [Release notes @acryldev/blends 1.7.20](release-notes/blends-1.7.20.md) - npm sharing: a clear signed-out message, the share remembered as npm
- [Release notes @acryldev/create-blends 1.7.20](release-notes/create-blends-1.7.20.md) - released with blends 1.7.20
- [Release notes @acryldev/blends 1.7.19](release-notes/blends-1.7.19.md) - packed products get ACRYL Blends' icon again; a desktop app always ends on quit
- [Release notes @acryldev/create-blends 1.7.19](release-notes/create-blends-1.7.19.md) - released with blends 1.7.19
- [Release notes @acryldev/blends 1.7.17](release-notes/blends-1.7.17.md) - a starter's own origin line is dropped
- [Release notes @acryldev/create-blends 1.7.17](release-notes/create-blends-1.7.17.md) - released with blends 1.7.17
- [Release notes @acryldev/blends 1.7.16](release-notes/blends-1.7.16.md) - the app's source is recorded in package.json; Arch Linux packages
- [Release notes @acryldev/create-blends 1.7.16](release-notes/create-blends-1.7.16.md) - released with blends 1.7.16
- [Release notes @acryldev/blends 1.7.15](release-notes/blends-1.7.15.md) - the manifest accepts metadata.from
- [Release notes @acryldev/create-blends 1.7.15](release-notes/create-blends-1.7.15.md) - released with blends 1.7.15
- [Release notes @acryldev/blends 1.7.14](release-notes/blends-1.7.14.md) - share releases the next version by itself; update keeps metadata.from; agent tabs in a WebBox
- [Release notes @acryldev/create-blends 1.7.14](release-notes/create-blends-1.7.14.md) - released with blends 1.7.14
- [Release notes @acryldev/blends 1.7.13](release-notes/blends-1.7.13.md) - update pulls the newer release of a store Blend or a shared GitHub repository
- [Release notes @acryldev/create-blends 1.7.13](release-notes/create-blends-1.7.13.md) - apps record where they came from (metadata.from)
- [Release notes @acryldev/blends 1.7.12](release-notes/blends-1.7.12.md) - acrylblends pack: a Blend's repository releases its own installers
- [Release notes @acryldev/create-blends 1.7.12](release-notes/create-blends-1.7.12.md) - released with blends 1.7.12
- [Release notes @acryldev/blends 1.7.11](release-notes/blends-1.7.11.md) - agents operate the frame; one GitHub sign-in
- [Release notes @acryldev/create-blends 1.7.11](release-notes/create-blends-1.7.11.md) - ADE from the registry
- [Release notes @acryldev/blends 1.7.10](release-notes/blends-1.7.10.md) - a desktop app's window signs in again after its host restarts
- [Release notes @acryldev/create-blends 1.7.10](release-notes/create-blends-1.7.10.md) - released with @acryldev/blends 1.7.10
- [Release notes @acryldev/blends 1.7.9](release-notes/blends-1.7.9.md) - npm run share in every app, with --help
- [Release notes @acryldev/create-blends 1.7.9](release-notes/create-blends-1.7.9.md) - create adds the save plugin's scripts
- [Release notes @acryldev/blends 1.7.8](release-notes/blends-1.7.8.md) - a shared app can be listed in the Blends store under its category
- [Release notes @acryldev/create-blends 1.7.8](release-notes/create-blends-1.7.8.md) - released with @acryldev/blends 1.7.8
- [Release notes @acryldev/blends 1.7.7](release-notes/blends-1.7.7.md) - coding agents start on Windows; the icon in every app
- [Release notes @acryldev/create-blends 1.7.7](release-notes/create-blends-1.7.7.md) - released with @acryldev/blends 1.7.7
- [Release notes @acryldev/blends 1.7.6](release-notes/blends-1.7.6.md) - create --from an already-framed Blend (Control Center, ADE) works
- [Release notes @acryldev/create-blends 1.7.6](release-notes/create-blends-1.7.6.md) - an already-framed starter is not framed again
- [Release notes @acryldev/blends 1.7.5](release-notes/blends-1.7.5.md) - an app's own icon: Settings > App > Icon, the tab, the window
- [Release notes @acryldev/create-blends 1.7.5](release-notes/create-blends-1.7.5.md) - released with @acryldev/blends 1.7.5
- [Release notes @acryldev/blends 1.7.4](release-notes/blends-1.7.4.md) - apps made from a registry Blueprint have the Blends frame again
- [Release notes @acryldev/create-blends 1.7.4](release-notes/create-blends-1.7.4.md) - released with @acryldev/blends 1.7.4
- [Release notes @acryldev/blends 1.7.3](release-notes/blends-1.7.3.md) - Settings > Share: the whole app to your own GitHub, private or public
- [Release notes @acryldev/create-blends 1.7.3](release-notes/create-blends-1.7.3.md) - released with @acryldev/blends 1.7.3
- [Release notes @acryldev/blends 1.7.2](release-notes/blends-1.7.2.md) - new apps are whole again: 1.7.1 was packed without the framework docs
- [Release notes @acryldev/create-blends 1.7.2](release-notes/create-blends-1.7.2.md) - released with @acryldev/blends 1.7.2
- [Release notes @acryldev/blends 1.7.1](release-notes/blends-1.7.1.md) - ACRYL Control Center and ADE start again: the dev script keeps the app's own server-plugin hook
- [Release notes @acryldev/create-blends 1.7.1](release-notes/create-blends-1.7.1.md) - released with @acryldev/blends 1.7.1
- [Release notes @acryldev/blends 1.7.0](release-notes/blends-1.7.0.md) - the CLI publishes as @acryldev/blends; the short name stays as an alias
- [Release notes @acryldev/create-blends 1.7.0](release-notes/create-blends-1.7.0.md) - the scaffolder publishes as @acryldev/create-blends; npm create @acryldev/blends
- [Release notes 1.0.7](release-notes/1.0.7.md) - production serves the extensions the agent installed (read-only); Git Bash paths, two tabs and the word "card" in the door; the panel docks, renders Markdown and says it is working
- [Release notes 1.0.8](release-notes/1.0.8.md) - the door and the panel on a WebSocket (two live windows no longer stall), a Settings menu item and page, windows that cascade
- [Release notes 1.0.9](release-notes/1.0.9.md) - a message typed as the page loads is no longer dropped; a look after a navigate waits for the page; window places
- [Release notes 1.0.10](release-notes/1.0.10.md) - a production install no longer carries vitest (the optional peer for the conformance suites is gone)
- [Release notes 1.1.0](release-notes/1.1.0.md) - a page follows its state over one WebSocket (`watch` of `/api/state/client.js`), so windows no longer use up the browser's six connections
- [Release notes 1.2.0](release-notes/1.2.0.md) - a new app is a repository of plugin folders with snapshots; `create --from` makes a blueprint your own (name, lock, first commit); `init --desktop` installs the ACRYL frame from npm, one framework copy
- [Release notes acrylblends 1.5.3](release-notes/acrylblends-1.5.3.md) - a new app's first run connects a model with Settings > Models in front of the person, and shows no preview notice (`@acryldev/sign-in` 0.1.1)
- [Release notes @acryldev/create-blends 1.5.3](release-notes/create-1.5.3.md) - asks for acrylblends 1.5.3
- [Release notes acrylblends 1.5.4](release-notes/acrylblends-1.5.4.md) - `acrylblends add plugin-share` mounts it, so an app made from a registry starter can pull, list and publish plugins
- [Release notes @acryldev/create-blends 1.5.4](release-notes/create-1.5.4.md) - asks for acrylblends 1.5.4; a registry starter without sharing gets it
- [Release notes acrylblends 1.5.12](release-notes/acrylblends-1.5.12.md) - released with @acryldev/create-blends 1.5.12
- [Release notes @acryldev/create-blends 1.5.12](release-notes/create-1.5.12.md) - a registry entry that already is a finished app in the frame is made again (System Monitor)
- [Release notes acrylblends 1.5.13](release-notes/acrylblends-1.5.13.md) - packed products open side by side (one Electron folder each)
- [Release notes @acryldev/create-blends 1.5.13](release-notes/create-1.5.13.md) - released with acrylblends 1.5.13
- [Release notes @acryldev/create-blends 1.5.14](release-notes/create-1.5.14.md) - a starter may be 64 MB (was 50 MB), so a whole game can be one; and a private GitHub source uses your own GitHub login
- [Release notes acrylblends 1.5.15](release-notes/acrylblends-1.5.15.md) - a new desktop window opens at 85% of the screen
- [Release notes @acryldev/create-blends 1.5.15](release-notes/create-1.5.15.md) - released with acrylblends 1.5.15
- [Release notes acrylblends 1.5.16](release-notes/acrylblends-1.5.16.md) - each packed product opens only its own apps
- [Release notes @acryldev/create-blends 1.5.16](release-notes/create-1.5.16.md) - released with acrylblends 1.5.16
- [Release notes acrylblends 1.5.17](release-notes/acrylblends-1.5.17.md) - the LibreOffice engine (153 MB) is a plugin added on demand
- [Release notes @acryldev/create-blends 1.5.17](release-notes/create-1.5.17.md) - released with acrylblends 1.5.17
- [Release notes acrylblends 1.5.18](release-notes/acrylblends-1.5.18.md) - a pulled plugin's Settings page appears without a reload
- [Release notes @acryldev/create-blends 1.5.18](release-notes/create-1.5.18.md) - released with acrylblends 1.5.18
- [Release notes acrylblends 1.5.19](release-notes/acrylblends-1.5.19.md) - every app has Settings > Skills & MCP (skill-mcp-manager in the frame)
- [Release notes @acryldev/create-blends 1.5.19](release-notes/create-1.5.19.md) - released with acrylblends 1.5.19
- [Release notes acrylblends 1.5.20](release-notes/acrylblends-1.5.20.md) - upgrade keeps the new acrylblends range; the packer packs apps without LibreOffice
- [Release notes @acryldev/create-blends 1.5.20](release-notes/create-1.5.20.md) - released with acrylblends 1.5.20
- [Release notes acrylblends 1.6.0](release-notes/acrylblends-1.6.0.md) - the frame's packages move to @acryldev/*; upgrade moves an app
- [Release notes @acryldev/create-blends 1.6.0](release-notes/create-1.6.0.md) - new apps install @acryldev/*
- [Release notes acrylblends 1.5.21](release-notes/acrylblends-1.5.21.md) - Official and Community labels and a filter in Settings > Plugins > Registry
- [Release notes @acryldev/create-blends 1.5.21](release-notes/create-1.5.21.md) - an app from a repository is its new owner's: own id, private, no licence claim
- [Release notes acrylblends 1.5.11](release-notes/acrylblends-1.5.11.md) - acrylblends update (a Blend's newer release merged into an app, your changes kept) and the in-app update of packed products
- [Release notes @acryldev/create-blends 1.5.11](release-notes/create-1.5.11.md) - released with acrylblends 1.5.11
- [Release notes acrylblends 1.5.10](release-notes/acrylblends-1.5.10.md) - released with @acryldev/create-blends 1.5.10
- [Release notes @acryldev/create-blends 1.5.10](release-notes/create-1.5.10.md) - a registry entry unpacks on Windows with Git's tar first on PATH
- [Release notes acrylblends 1.5.9](release-notes/acrylblends-1.5.9.md) - the workbench opens on a folder it is given (`acryl ade` in a project); @acryldev/workspace 0.1.1
- [Release notes @acryldev/create-blends 1.5.9](release-notes/create-1.5.9.md) - asks for acrylblends 1.5.9
- [Release notes acrylblends 1.5.8](release-notes/acrylblends-1.5.8.md) - a packed Blend product does not ask for a name, also for an app it made before
- [Release notes @acryldev/create-blends 1.5.8](release-notes/create-1.5.8.md) - asks for acrylblends 1.5.8
- [Release notes acrylblends 1.5.7](release-notes/acrylblends-1.5.7.md) - every registry Blend can be made in the frame again; a packed Blend product does not ask for a name
- [Release notes @acryldev/create-blends 1.5.7](release-notes/create-1.5.7.md) - asks for acrylblends 1.5.7; `--from` a registry Blend with its own src/app.ts finishes
- [Share a Blend](framework/guides/share-blends.md) - share an app to your GitHub, list it in the Blends store, make apps from it, release a newer version, update keeping your own changes, and put it on WebBoxes.ai, with the commands that were run as two people
- [Share a plugin](framework/guides/share-plugins.md) - make, publish (GitHub, the public registry), pull (`github:`, `registry:<id>`, the Registry tab), and update a plugin while keeping your own edits, with the commands that were run as two people
- [Release notes acrylblends 1.5.6](release-notes/acrylblends-1.5.6.md) - sharing pushes through your gh login whatever git protocol you chose; an app in a WebBoxes.ai box takes its model key (`@acryldev/blends-frame` 0.1.4)
- [Release notes @acryldev/create-blends 1.5.6](release-notes/create-1.5.6.md) - asks for acrylblends 1.5.6
- [Release notes acrylblends 1.5.5](release-notes/acrylblends-1.5.5.md) - `npm run share`: an app gets a repository of its own on GitHub and is pushed there, after a person confirms the plan (`@acryldev/blends-frame` 0.1.3)
- [Release notes @acryldev/create-blends 1.5.5](release-notes/create-1.5.5.md) - asks for acrylblends 1.5.5
- [Release notes acrylblends 1.5.2](release-notes/acrylblends-1.5.2.md) - an app can run behind a hosting front such as a WebBoxes.ai box (`ACRYL_PUBLIC_ORIGIN`, `ACRYL_TRUSTED_PROXY`, `ACRYLBLENDS_HOST`)
- [Release notes @acryldev/create-blends 1.5.2](release-notes/create-1.5.2.md) - asks for acrylblends 1.5.2
- [Release notes acrylblends 1.5.1](release-notes/acrylblends-1.5.1.md) - pnpm installs and runs an app in the frame (`pnpm-workspace.yaml` written by init and upgrade); an app made with 1.4 starts on Linux with Node 22 and later
- [Release notes acrylblends 1.5.0](release-notes/acrylblends-1.5.0.md) - every new app opens in the ACRYL frame (`init` without `--bare`, and a registry blueprint through `--from`); `upgrade` frames a blueprint; the frame's plugin graph, Registry tab and Connect GitHub
- [Release notes acrylblends 1.4.0](release-notes/acrylblends-1.4.0.md) - a group's app: `plugin pull --from <list>` pulls everyone's plugins in one command, each refused one named while the others run; `add showcase` shows who made what; the agent template's home page shows widgets
- [Release notes acrylblends 1.3.2](release-notes/acrylblends-1.3.2.md) - `upgrade` works again on an untouched app made by 1.2.0, 1.3.0 or 1.3.1, and the gate fails when a release is missing from what it knows
- [Release notes acrylblends 1.3.1](release-notes/acrylblends-1.3.1.md) - plugins from several people in one app: a taken route or widget is refused naming its plugin, the list says who released each one, and every template that installs live can pull; in the frame a pull no longer restarts the app
- [Release notes acrylblends 1.3.0](release-notes/acrylblends-1.3.0.md) - share a plugin between people: `plugin pull` and `plugin publish`, `npm run acryl`, and upgrade moves a dependency forward
- [Release notes @acryldev/create-blends 1.5.1](release-notes/create-1.5.1.md) - `pnpm create @acryldev/blends` installs and starts the app in the frame (it asks for acrylblends 1.5.1)
- [Release notes @acryldev/create-blends 1.5.0](release-notes/create-1.5.0.md) - a registry blueprint opens in the frame (it asks for acrylblends 1.5.0)
- [Release notes @acryldev/create-blends 1.4.2](release-notes/create-1.4.2.md) - a new app has `pull --from`, the showcase and the agent home page (it asks for acrylblends 1.4.0)
- [Release notes @acryldev/create-blends 1.4.1](release-notes/create-1.4.1.md) - a new app has plugin list, remove and route removal in the frame (it asks for acrylblends 1.3.1)
- [Release notes @acryldev/create-blends 1.4.0](release-notes/create-1.4.0.md) - `--desktop` puts the new app inside the ACRYL frame
- [Release notes 1.3.0](release-notes/1.3.0.md) - `create --from` downloads only the app you asked for, checked against its sha512
- [Release notes 1.2.1](release-notes/1.2.1.md) - `create --from` works on a registry larger than one template (it failed past 5000 files)
- [The 1.2.0 release checklist](plans/release-1.2.0.md) - the frame's 16 packages, then acrylblends and @acryldev/create-blends 1.2.0, the tags and the npm-release approval, with the owner's steps marked
- [Release notes 1.0.4](release-notes/1.0.4.md) - act reload and navigate, the page script on every page, runs that outlive the page
- [Release notes 1.0.3](release-notes/1.0.3.md) - Node 26, relative paths in manifest rows, a pasted GitHub address as a source
- [Release notes 1.0.2](release-notes/1.0.2.md) - the chat template closed in production, @acryldev/create-blends --from, the newcomer-path fixes
- [Release notes 1.0.1](release-notes/1.0.1.md) - a security fix for the agent template in production
- [Release notes 1.0.0](release-notes/1.0.0.md) - the 1.0 surface, acrylblends upgrade, what runs in production
- [Release notes 0.11.0](release-notes/0.11.0.md) - WebSocket upgrades on the router, brief prints the address
- [Release notes 0.9.0](release-notes/0.9.0.md) - the framework's home: the Cordis forms as subpaths, one `Acryl`, the source and its history here
- [Release notes 0.8.1](release-notes/0.8.1.md) - the door's plugin verbs work in every web template
- [Release notes 0.8.0](release-notes/0.8.0.md) - every template a Cordis app, the door (`.acryl/bin/acryl`), `clientModules` inside a sub-app
- [Release notes 0.7.8](release-notes/0.7.8.md) - one `plugins/` folder, `AGENTS.md` and `CLAUDE.md` with the app-guide skill, `acrylblends/read-sse`
- [Release notes 0.7.7](release-notes/0.7.7.md) - `kv`: JSON documents for tiny apps; `acrylblends kv import`
- [Release notes 0.7.6](release-notes/0.7.6.md) - `acrylblends check-deps`: app code takes the db port, one file opens the database
- [Release notes 0.7.5](release-notes/0.7.5.md) - the `db` port and numbered migrations; the notes and chat templates use them
- [Release notes 0.7.4](release-notes/0.7.4.md) - hosting adapters (AWS Lambda, Cloudflare, Vercel, Netlify, Bun...), templates from a repository
- [Release notes 0.7.3](release-notes/0.7.3.md) - the chat template, streaming docs
- [Release notes 0.7.2](release-notes/0.7.2.md) - client components without a bundler, serve() on 127.0.0.1, the notes template, production-ready starters
- [Release notes 0.7.1](release-notes/0.7.1.md) - Electron 44.9.3, no shell warning on Windows, forms and sessions guide
- [Release notes 0.7.0](release-notes/0.7.0.md) - .tsx pages on Node.js with no build step
- [Release notes 0.6.4](release-notes/0.6.4.md) - the rename completed, a smaller package, JSX in apps
- [Release notes 0.6.3](release-notes/0.6.3.md) - jsx and css, the stricter save, the desktop page
- [Release notes 0.6.2](release-notes/0.6.2.md) - presets, dev, mount, cache and proxy
- [Release notes 0.6.1](release-notes/0.6.1.md) - add desktop for a plain Acryl app, the create version stamp
- [Release notes 0.6.0](release-notes/0.6.0.md) - the desktop shell
- [Release notes 0.5.1](release-notes/0.5.1.md) - the npm page: a README in the package
- [Release notes 0.5.0](release-notes/0.5.0.md) - the framework is the package root, `@acryldev/create-blends`, and the new docs
- [Release notes 0.4.1](release-notes/0.4.1.md) - the framework docs and an AGENTS.md inside every generated app
- [Release notes 0.4.0](release-notes/0.4.0.md) - the App and `ctx.router.route` migration
- [Release notes 0.3.0](release-notes/0.3.0.md) - what is breaking and how to migrate three lines of a route
