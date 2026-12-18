<p align="center">
  <img src="acryl-logo.png" alt="ACRYL logo" width="128" height="128">
</p>

<h1 align="center">ACRYL: everything is a plugin. Build agentic apps.</h1>

<p align="center">
  <strong>Let your users build the product they need.</strong><br>
  Every ACRYL app has its own agent. Your users say "add XYZ", and seconds later the change is live for them and their team.
  You keep shipping the foundation; they keep their layer.
</p>

<p align="center">
  <a href="https://acryl.dev/">Website</a> ·
  <a href="https://acryl.dev/start">Get started</a> ·
  <a href="https://acrylblends.github.io">Blends store</a> ·
  <a href="https://cordisplugins.github.io">Cordis Plugins</a> ·
  <a href="https://discord.gg/cY9KXMex69">Discord</a>
</p>

<p align="center">
  <a href="https://github.com/acryldev/acryl"><img src="https://img.shields.io/github/stars/acryldev/acryl?style=social" alt="Star ACRYL on GitHub"></a>
  <a href="https://www.npmjs.com/package/acryl"><img src="https://img.shields.io/npm/v/acryl?label=npx%20acryl&color=28A745" alt="acryl on npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2EA44F?style=flat" alt="MIT License"></a>
  <a href="https://discord.gg/cY9KXMex69"><img src="https://img.shields.io/badge/Discord-5865F2?style=flat&amp;logo=discord&amp;logoColor=white" alt="Join Discord"></a>
</p>

## Get started

Install ACRYL Control Center in one line. No Node and no admin for the app itself (if git or a desktop library is missing, Linux asks for sudo once), the download is checked against GitHub's sha256, and Windows and macOS open it without warnings because it is not browser-downloaded.

**macOS and Linux**
```sh
curl -fsSL https://acryl.dev/install.sh | bash
```

**Windows (PowerShell)**
```powershell
irm https://acryl.dev/install.ps1 | iex
```

**Homebrew (macOS and Linux)**
```sh
brew install acryl
acryl
```
[Homebrew formula](https://formulae.brew.sh/formula/acryl). `brew upgrade acryl` updates it.

Packages: https://www.npmjs.com/org/acryldev (npm)

**Developers:** `npx acryl@latest`

## What ACRYL is

Build agentic apps from plugins. Start blank, grow with an agent, share what you make. ACRYL is the open platform and framework underneath:
the agent is one part of your app, and our own IDE (ACRYL ADE) is one app built on it.

## Start in one command

You need Node.js 22.19 or newer, npm and git. Nothing to install first: `npx` fetches ACRYL when you run it.

On macOS or Linux with [Homebrew](https://brew.sh), `brew install acryl` installs the `acryl` command (`brew upgrade acryl` updates it); then the same commands run without `npx`: `acryl`, `acryl --gui`, `acryl --web`, `acryl new my-app`. Formula: [formulae.brew.sh/formula/acryl](https://formulae.brew.sh/formula/acryl).

| Command | What it opens |
| --- | --- |
| `npx acryl@latest` | ACRYL Control Center in your terminal: your apps, the Blends store, make, start, share, pull, deploy |
| `npx acryl@latest --gui` | ACRYL Control Center as a desktop app |
| `npx acryl@latest --web` | ACRYL Control Center in your browser |
| `npx acryl@latest new my-app` | A blank app with the agent inside it |
| `npx acryl@latest new my-app --from acrylblends.csv-explorer` | An app made from a Blend in the store, yours to change |

Always `@latest`: an old npm cache or a slow registry mirror can otherwise start an older ACRYL.

`npx acryl@latest --tui` is the same as `npx acryl@latest`. Prefer a download? ACRYL Control Center for macOS, Windows and Linux:
[Releases](https://github.com/acrylblends/63-acryl-control-center/releases/latest).

## How your users build: five steps

1. **Building blocks, not source code.** Every app is assembled from Cordis plugins: UI, data and actions behind stable services.
2. **The agent builds with those blocks.** ACRYL's chat, and Claude Code, Codex or Pi, operate the app through its door. The core code stays untouched.
3. **Sandboxed per person.** Every app runs in its own instance, on your machine or in your own [WebBox](https://webboxes.ai), with your rights only.
4. **Your change is a versioned layer: a Blend.** Save, roll back, share it to GitHub, list it in the store.
5. **The foundation keeps shipping.** `npx @acryldev/blends@latest update` merges new releases under your layer, and your changes stay.

Stop selling features. Sell a platform your customers finish themselves.

## Five nouns: the whole model

| Noun | What it is |
| --- | --- |
| **App** | A folder: `blend.yaml`, its plugins, its data. Copy the folder, copy the app. |
| **Host** | One process per app. It loads plugins and swaps them while the app runs. |
| **Plugin** | The only unit of capability: a page, a tool, a service. |
| **Surface** | Web or Desktop. It draws what the Host serves and owns no logic. |
| **Driver** | An agent working inside the app. The built-in chat is one of many. |

## Share and pull

- **Blends (whole apps):** share your app to your own GitHub repository and list it in the store as Community (`npm run share -- --visibility public --list`).
  Anyone makes an app from it (`npx acryl@latest new their-app --from github:you/your-app#v0.1.0`) and later brings in your next release with
  `npx @acryldev/blends@latest update`, keeping their own changes.
- **Cordis plugins (single capabilities):** publish a plugin to your GitHub (`npm run acryl -- plugin publish <name>`) and pull anyone's into your app
  by its address (`npm run acryl -- plugin pull github:owner/repo@version`).
- **WebBoxes:** deploy any Blend to your own hosted box at [webboxes.ai](https://webboxes.ai), with its agents.

Step-by-step guides: [Share a Blend](framework/docs/framework/guides/share-blends.md), [Share a plugin](framework/docs/framework/guides/share-plugins.md).

## What is in this repository

The reusable building blocks of the platform: the framework (`framework/`: `@acryldev/blends`, `@acryldev/create-blends`, the frame), the runtime
(`runtime/`), the plugins (`plugins/`) and the `acryl` command (`distribution/acryl-npm-launcher`). Products built on them live in their own
Blend repositories: [ACRYL Control Center](https://github.com/acrylblends/63-acryl-control-center), [ACRYL ADE](https://github.com/acrylblends/05-acryl-ade),
[ACRYL SDE](https://github.com/acrylblends/05-acryl-sde). Framework documentation: [`framework/docs`](framework/docs/README.md).

ACRYL builds on [Cordis](https://github.com/cordiverse/cordis), the meta-framework of composable plugins, and on a pinned
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) checkout for its chat agent. ACRYL is not affiliated with, authorized by, or endorsed by DeepSeek.

## Packages

Every reusable package in this repository is published to [npmjs.com](https://www.npmjs.com/) under the `@acryldev` scope. Each package links to its npm page (or its source folder when it is not yet published):

| Package | What it does |
| --- | --- |
| [`@acryldev/absent`](https://www.npmjs.com/package/@acryldev/absent) | An empty package that stands in for a package an ACRYLBLENDS app does not install (the LibreOffice engines DSH brings). |
| [`@acryldev/agent`](https://www.npmjs.com/package/@acryldev/agent) | An offline agent: deterministic model, tools, memory, and a child fiber per run that holds the run's step budget. |
| [`@acryldev/agent-control`](https://www.npmjs.com/package/@acryldev/agent-control) | Agent Control (spec 041): a governed, snapshot-and-act interface to ACRYL's own window for the agent, one Cordis plugin for Web and Desktop. |
| [`@acryldev/agent-panel`](https://www.npmjs.com/package/@acryldev/agent-panel) | A chat panel inside the running app: the person writes what they want, the app's own agent (or Claude Code, Codex or pi started in the app folder)... |
| [`@acryldev/app-context`](https://www.npmjs.com/package/@acryldev/app-context) | The app builder's own docs, as ACRYL IDE's agent has them: a routed index of how a Blends app is made and extended, verified example plugins, and the... |
| [`@acryldev/app-persistence`](https://www.npmjs.com/package/@acryldev/app-persistence) | Saving an ACRYL app to its own git repository: the secret check, the private/public guard, commit and push, and connecting a remote through the... |
| [`@acryldev/app-save`](https://www.npmjs.com/package/@acryldev/app-save) | Save an ACRYL app to its own git repository from inside the app (/app save, /app connect): the secret check and the private-to-public guard, through... |
| [`@acryldev/app-settings`](https://www.npmjs.com/package/@acryldev/app-settings) | Validated settings per namespace in one YAML file in the app's home: defaults, base and stored layers, watch, update. |
| [`@acryldev/app-shell`](https://www.npmjs.com/package/@acryldev/app-shell) | The generic three-column desktop/web app frame (brand sidebar, main surface, resizable details column, theme, platform title-bar spacing) any ACRYL... |
| [`@acryldev/blends`](https://www.npmjs.com/package/@acryldev/blends) | The Acryl web framework (import { Acryl } from "acrylblends") and the acrylblends command that scaffolds Cordis apps. |
| [`@acryldev/blends-core`](https://www.npmjs.com/package/@acryldev/blends-core) | The ACRYL Blends format (blends.acryl.dev/v1alpha1): parse, validate, resolve, compile, lock and inspect Blueprint and Blend manifests. |
| [`@acryldev/blends-frame`](https://www.npmjs.com/package/@acryldev/blends-frame) | ACRYL Blends frame: the workbench around an app being built - a top bar, the branches and versions on the left, the app alone in the centre, and the... |
| [`@acryldev/brand`](https://www.npmjs.com/package/@acryldev/brand) | Configurable brand for the Web and Desktop client: product name, mark, accent color, font and page title, set from the plugin row's config so anyone... |
| [`@acryldev/brand-client`](https://www.npmjs.com/package/@acryldev/brand-client) | ACRYL brand occupants for the DSH Web client's sidebar and conversation-hero slots - the swappable counterpart to... |
| [`@acryldev/builder`](https://www.npmjs.com/package/@acryldev/builder) | The agent's tools for building the app it runs in: write, install, read, list and remove extensions, with real results. |
| [`@acryldev/cloud-sessions`](https://www.npmjs.com/package/@acryldev/cloud-sessions) | Continue in the cloud: move a DSH chat between ACRYL and a WebBoxes box, with the button in the chat header and on the chat's row in the chat list |
| [`@acryldev/coding-capabilities`](https://www.npmjs.com/package/@acryldev/coding-capabilities) | How ACRYL's coding capabilities compose on each product surface: the Loader rows, the packages a surface must make resolvable, and the shell-mode... |
| [`@acryldev/command-reply`](https://www.npmjs.com/package/@acryldev/command-reply) | Shows a host command reply on the Web and Desktop start page, where the conversation that would show it is not drawn yet (spec 049 T002) |
| [`@acryldev/control`](https://www.npmjs.com/package/@acryldev/control) | Host-neutral Cordis control plane for ACRYL |
| [`@acryldev/cordis-plugin-market`](https://www.npmjs.com/package/@acryldev/cordis-plugin-market) | Community plugin discovery and managed package operations for Cordis-based products (ACRYL and stock DeepSeek Harness alike) |
| [`@acryldev/create-blends`](https://www.npmjs.com/package/@acryldev/create-blends) | Create an Acryl app: npm create @acryldev/blends@latest |
| [`@acryldev/db`](https://www.npmjs.com/package/@acryldev/db) | The ACRYL db port: the relational database an app plugin sees through inject: ['db'], whichever provider serves it, with numbered SQL migrations and... |
| [`@acryldev/db-pglite`](https://www.npmjs.com/package/@acryldev/db-pglite) | The embedded Postgres provider of the ACRYL db port, one Cordis plugin: PGlite (Postgres in WebAssembly) with its data folder in the app home, no... |
| [`@acryldev/db-postgres`](https://www.npmjs.com/package/@acryldev/db-postgres) | The Postgres provider of the ACRYL db port, one Cordis plugin: connects to a Postgres or Supabase server (DATABASE_URL), applies the app's numbered... |
| [`@acryldev/db-sqlite`](https://www.npmjs.com/package/@acryldev/db-sqlite) | The SQLite provider of the ACRYL db port, one Cordis plugin: opens one node:sqlite file, applies the app's numbered migrations and provides db |
| [`@acryldev/desktop-shell`](https://www.npmjs.com/package/@acryldev/desktop-shell) | Run the app as a desktop app: an Electron window on the app's own server. |
| [`@acryldev/desktop-web`](https://www.npmjs.com/package/@acryldev/desktop-web) | Run a plain Acryl app (`export default app`) as a desktop app: an Electron window on the app's own server. |
| [`@acryldev/diagnostics`](https://www.npmjs.com/package/@acryldev/diagnostics) | Log files, secret masking, the Cordis file exporter and the support archive shared by every ACRYL surface |
| [`@acryldev/door`](https://www.npmjs.com/package/@acryldev/door) | The door of an ACRYL framework app, one Cordis plugin: an agent working in the app folder looks at the running page (snapshots with refs), acts on it... |
| [`@acryldev/driver-acp`](https://www.npmjs.com/package/@acryldev/driver-acp) | Any agent that speaks the Agent Client Protocol (ACP) as a chat in the agent panel, started in the app folder: DeepSeek Harness (dsh --profile acp)... |
| [`@acryldev/driver-pty`](https://www.npmjs.com/package/@acryldev/driver-pty) | A coding agent (claude, codex, pi, any program) in a real terminal inside the running app: the panel gets a terminal tab, the agent builds through... |
| [`@acryldev/drivers`](https://www.npmjs.com/package/@acryldev/drivers) | The driver contract the agent panel and the driver plugins are written against: chat and terminal drivers, their events, and the registry, with no... |
| [`@acryldev/durable`](https://www.npmjs.com/package/@acryldev/durable) | Durable agent sessions: a crash-safe conversation, task and document runtime on SQLite, with a model layer for OpenAI-compatible endpoints. |
| [`@acryldev/extensions`](https://www.npmjs.com/package/@acryldev/extensions) | Install, update, remove and reload plugins while the app runs; a failed update brings the previous version back; a ledger of every change. |
| [`@acryldev/feedback`](https://www.npmjs.com/package/@acryldev/feedback) | Feedback from the people who use the app: a Feedback button on every page, in production too, that lets them pinpoint the element they mean (or... |
| [`@acryldev/harness-runtime`](https://www.npmjs.com/package/@acryldev/harness-runtime) | ACRYL's runtime around the DeepSeek Harness engine: resolves and composes each surface's profile (the harness plus every ACRYL plugin it runs - the... |
| [`@acryldev/home`](https://www.npmjs.com/package/@acryldev/home) | The app's home page as a place plugins put their widgets: a plugin registers a widget in ctx.effect, the page renders it, and it leaves with the... |
| [`@acryldev/inspect`](https://www.npmjs.com/package/@acryldev/inspect) | The ACRYL inspector, one Cordis service: what every running plugin requires, provides and registers, and what unloads with it, read from the running... |
| [`@acryldev/instance`](https://www.npmjs.com/package/@acryldev/instance) | Where the app keeps things (home, port, run lock), chosen once from the environment or the project folder. |
| [`@acryldev/kv`](https://www.npmjs.com/package/@acryldev/kv) | The ACRYL kv port: named JSON documents for an app too small for SQL, whichever provider serves it, with atomic update and the conformance suite... |
| [`@acryldev/kv-db`](https://www.npmjs.com/package/@acryldev/kv-db) | The kv provider over the ACRYL db port, one Cordis plugin: a kv table in the app's SQL database, so an app that grows into SQL keeps its data |
| [`@acryldev/kv-json`](https://www.npmjs.com/package/@acryldev/kv-json) | The JSON-file provider of the ACRYL kv port, one Cordis plugin: one file, rewritten atomically (temp file, then rename) on every write |
| [`@acryldev/launcher`](https://www.npmjs.com/package/@acryldev/launcher) | The ACRYL launcher's journeys (create an app, install a Blend, pull or share a plugin, update, check this machine, open ACRYL ADE) and the session... |
| [`@acryldev/launcher-desktop`](https://www.npmjs.com/package/@acryldev/launcher-desktop) | The ACRYL screen of the desktop app (spec 050): every app made with ACRYL on this machine, the surface of each (Web, Desktop, CLI/TUI), and New app... |
| [`@acryldev/loopback-http`](https://www.npmjs.com/package/@acryldev/loopback-http) | The one strict same-origin loopback check and JSON helpers behind every private ACRYL Host route (workspace, Agent Control, plugin administration... |
| [`@acryldev/manifest`](https://www.npmjs.com/package/@acryldev/manifest) | The app as data: blend.yaml lists ordered plugin rows with config, parameters and on/off switches; validated, composed and locked. |
| [`@acryldev/mount-anchors`](https://www.npmjs.com/package/@acryldev/mount-anchors) | Visual mount-anchor inspector (spec 039-visual-mount-anchors, Scope A): point at ACRYL's own running UI, click an element, resolve it to its real... |
| [`@acryldev/node-server`](https://www.npmjs.com/package/@acryldev/node-server) | The framework's standalone HTTP adapter, one Cordis service: serves the whole router from a node:http listener where the ACRYL Host is not running |
| [`@acryldev/openai`](https://www.npmjs.com/package/@acryldev/openai) | A real model for the agent: any OpenAI-compatible chat API (OpenAI, DeepSeek, Ollama, LM Studio) over fetch, with tool calls. |
| [`@acryldev/page`](https://www.npmjs.com/package/@acryldev/page) | The page of a framework-hosted app: the ACRYL frame's own minimal document, its index taps applied per request, and the built client assets the... |
| [`@acryldev/plugin-admin`](https://www.npmjs.com/package/@acryldev/plugin-admin) | ACRYL plugin administration, one Cordis plugin for every surface: Settings > Plugins Lifecycle and Architecture tabs (Client) and their private... |
| [`@acryldev/plugin-context`](https://www.npmjs.com/package/@acryldev/plugin-context) | Extension Context Pack: routed docs, verified examples and authoring skills that let the ACRYL agent write its own plugins (spec 037) |
| [`@acryldev/plugin-hub`](https://www.npmjs.com/package/@acryldev/plugin-hub) | Save, share and pull plugins in an app: the pluginHub service (the local store, pulls checked by sha512 and by the services the app provides... |
| [`@acryldev/plugin-hub-core`](https://www.npmjs.com/package/@acryldev/plugin-hub-core) | Saving, sharing and pulling Cordis plugins: dotted plugin names, the source argument, deterministic packing with sha512, the local plugin store, and... |
| [`@acryldev/plugin-share`](https://www.npmjs.com/package/@acryldev/plugin-share) | Share plugins between people: pull a released plugin into the running app (checked by digest), or publish one as a confirmed plan. |
| [`@acryldev/router`](https://www.npmjs.com/package/@acryldev/router) | The ACRYL router, one Cordis service: plugin-owned routes and middleware on Web-standard Request and Response, with an in-process fetch every surface... |
| [`@acryldev/router-http`](https://www.npmjs.com/package/@acryldev/router-http) | The Web adapter for @acryldev/router: mounts path prefixes on the DSH webServer and serves them through the router as Web-standard Request and... |
| [`@acryldev/sandbox`](https://www.npmjs.com/package/@acryldev/sandbox) | Run untrusted code (agent-written tools) in a child process under Node's permission model: read only its own folder, no child processes, no env, time... |
| [`@acryldev/save`](https://www.npmjs.com/package/@acryldev/save) | Save the app to its own git repository, and share it: a repository of its own on GitHub, created and pushed only after a person confirms the plan. |
| [`@acryldev/session-move`](https://www.npmjs.com/package/@acryldev/session-move) | Moving an ACRYL agent session to a WebBoxes box and back (acryl cloud): the DSH session log as a durable session file, and the box's new entries as... |
| [`@acryldev/settings`](https://www.npmjs.com/package/@acryldev/settings) | ACRYL-owned surface preferences: a small settings service (register, get, update, replace, watch) backed by one YAML file in the ACRYL home... |
| [`@acryldev/shortcuts`](https://www.npmjs.com/package/@acryldev/shortcuts) | ACRYL keyboard commands on DSH's own shortcut service, and Settings > Shortcuts, which lists and rebinds every shortcut. |
| [`@acryldev/showcase`](https://www.npmjs.com/package/@acryldev/showcase) | The collective app's showcase: a page at /showcase with a card for every plugin in the app (name, author, version, where it came from, its state, and... |
| [`@acryldev/sign-in`](https://www.npmjs.com/package/@acryldev/sign-in) | ACRYL sign-in: sign in to a model provider with an account (Claude, ChatGPT/OpenAI Codex and the rest of the catalog's flows; DeepSeek through... |
| [`@acryldev/state`](https://www.npmjs.com/package/@acryldev/state) | The ACRYL state service, one Cordis service: observable cells and derived values owned by plugins, readable in process, streamed over the router as... |
| [`@acryldev/support`](https://www.npmjs.com/package/@acryldev/support) | ACRYL support tools, one Cordis plugin: the Web surface writes log files, and Settings > Support downloads a diagnostics archive (system facts plus... |
| [`@acryldev/system-prompt`](https://www.npmjs.com/package/@acryldev/system-prompt) | ACRYL's own shaping of the system prompt on top of the harness's sections: ACRYL identity, pi.dev-style tagged sections, no empty sections, and a... |
| [`@acryldev/tasks`](https://www.npmjs.com/package/@acryldev/tasks) | Durable task records: id, owner, input, status, result, trace; appended to a log in the app's home and readable after a restart. |
| [`@acryldev/ui`](https://www.npmjs.com/package/@acryldev/ui) | ACRYL UI library for the Web and Desktop client: themed building blocks over the app's own primitives (Stack, Card, Field, SwitchField, SettingsRow... |
| [`@acryldev/ui-tui`](https://www.npmjs.com/package/@acryldev/ui-tui) | ACRYL UI library for the terminal (CLI): pi-tui components with the same names and contracts as @acryldev/ui (Stack, Card, Field, SwitchField... |
| [`@acryldev/versions`](https://www.npmjs.com/package/@acryldev/versions) | ACRYL Versions, one Cordis plugin with a Host and a client half: a version is a commit, save makes one, restore brings a version back as a new... |
| [`@acryldev/web`](https://www.npmjs.com/package/@acryldev/web) | The acrylWeb service: where the carrier serves the page (DSH's webServer today), so ACRYL's plugins can check the loopback address without injecting... |
| [`@acryldev/web-server`](https://www.npmjs.com/package/@acryldev/web-server) | The webServer port of a framework-hosted app: the node request and upgrade interface DSH's driver rows register on, backed by @acryldev/node-server's... |
| [`@acryldev/webboxes-kit`](https://github.com/acryldev/acryl/tree/main/plugins/webboxes-kit) | The WebBoxes.ai platform kit for Blends: boxes.call, events.publish, events.on and agents.ask, with a platform provider (a box on webboxes.ai) and a... |
| [`@acryldev/workspace`](https://www.npmjs.com/package/@acryldev/workspace) | ACRYL's first-party workspace shell (spec 040-agentic-multiplexer-ade): a worktree-aware sidebar, a tile-based main canvas... |

The unscoped [`acryl`](https://www.npmjs.com/package/acryl) command is published on npmjs.com as well.

## Run from source

Requirements: Node.js `^22.19.0` or `>=24.0.0`, Corepack (selects the pinned PNPM 12.14.0). Node 25 and later no longer include
Corepack (Arch Linux, Omarchy and mise install the newest Node): run `npm install -g corepack` once first.

```sh
corepack pnpm run upstream:sync
corepack pnpm install --frozen-lockfile
corepack pnpm run build
corepack pnpm run verify
```

Essentials:

- `corepack pnpm run verify` - fast headless loop (typecheck + tests)
- `corepack pnpm run check` - complete headless gate, use before handoff

Repository layout: `framework/` (the Blends framework and its packages), `runtime/` (the stable core), `plugins/` (replaceable capability packages), `distribution/` (the `acryl` command), `deepseek-harness/` (pinned upstream submodule, never edited from a feature branch). `scripts/verify-layout.mjs` enforces it.

## Project links

- Website: [acryl.dev](https://acryl.dev/) · Documentation: [acryl.dev/docs](https://acryl.dev/docs)
- ACRYL Blends: [acrylblends.github.io](https://acrylblends.github.io) · Cordis Plugins: [cordisplugins.github.io](https://cordisplugins.github.io)
- Discord: [discord.gg/cY9KXMex69](https://discord.gg/cY9KXMex69)
- Cordis: [github.com/cordiverse/cordis](https://github.com/cordiverse/cordis) · DeepSeek Harness: [github.com/deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)

## Contributing

ACRYL welcomes contributors interested in agent interoperability, persistent context, Cordis plugins, developer tooling, terminals, editors, dynamic UI, security, and self-extensible software.

Before contributing, read [`AGENTS.md`](AGENTS.md), the [ACRYL orientation](docs/onboarding/orientation_spec_acryl.md), and the [Cordis specification](docs/cordis/cordis_spec.md). Join the [Discord](https://discord.gg/cY9KXMex69) to discuss the project.

## Contributors

Thanks to everyone building ACRYL - every report, idea, and PR counts:

<p>
  <a href="https://github.com/musichen" title="musichen"><img src="https://github.com/musichen.png?size=120" width="60" height="60" alt="musichen" style="border-radius:50%" /></a>
  <a href="https://github.com/levonk" title="levonk"><img src="https://github.com/levonk.png?size=120" width="60" height="60" alt="levonk" style="border-radius:50%" /></a>
  <a href="https://github.com/kuishou68" title="kuishou68"><img src="https://github.com/kuishou68.png?size=120" width="60" height="60" alt="kuishou68" style="border-radius:50%" /></a>
  <a href="https://github.com/smrifat1411" title="smrifat1411"><img src="https://github.com/smrifat1411.png?size=120" width="60" height="60" alt="smrifat1411" style="border-radius:50%" /></a>
</p>

[All contributors on GitHub](https://github.com/acryldev/acryl/graphs/contributors).

Who did what, by name: [CONTRIBUTORS.md](CONTRIBUTORS.md) ([中文](CONTRIBUTORS.zh.md)). Your name belongs here - see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

ACRYL is licensed under the [MIT License](LICENSE).

## Acknowledgements

ACRYL builds on the work of the [Cordis](https://github.com/cordiverse/cordis) community and continues architectural inspiration from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). We are grateful to both projects and to the broader open-source coding-agent ecosystem.
