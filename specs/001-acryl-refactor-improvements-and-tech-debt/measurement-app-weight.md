# Measurement: what a Blend app weighs, starts and holds (T101 phase 1, 2026-12-10, z370n)

Phase 1 of T101: measurement only, nothing removed. Sister note: [measurement-acryl-new.md](measurement-acryl-new.md) (the `acryl new` flow, AION).

## Setup

- Host z370n (Ubuntu, 16 cores, Node 24.19.0, npm 11.17.0). Throwaway `HOME` and `ACRYL_HOME` in `~/scratch-t101/home`; no real home was read or written.
- `acryl@0.3.9` installed in a scratch folder. Five apps made with `acryl make <name> --from <id> --no-start`: Control Center (`acryl.control-center` 0.2.33), ADE (`acryl.ade`), Small CRM, Chat, CSV Explorer. Then `acryl apps reinstall` installed all five, the first one making the shared Program `blends-1.7.43` (114.6 s for all five).
- Scripts: [proof/t101/](proof/t101/) (they expect the `~/scratch-t101` layout). Disk counts follow hard links, so a file shared with the Program counts once.
- Not measured here: WebBoxes boxes (WebBoxes specs/001 TD-007), macOS and Windows start times, a model turn (tools that load on use).

## Disk

| What | Size | Files |
|---|---|---|
| Shared Program `blends-1.7.43` (594 package copies, 564 names) | 585.7 MB | 28,131 |
| Five apps plus the Program, shared files counted once | 678.9 MB | |
| Each app's own bytes (not shared): cc / ade / crm / chat / csv | 3.7 / 5.2 / 29.1 / 26.2 / 29.0 MB | |
| of which, every app: package-lock 0.4, plugins 1.5, .git 0.9, docs/framework 0.5 (100 files) | about 3.3 MB | |
| npm cache left in the home after the installs | 282 MB | |
| Electron user data per app (`~/.acryl/apps/<id>/data/electron`) after 3 / 6 window starts | 28.8 / 73 MB | |

Why crm, chat and csv carry 23 to 25 MB of their own `node_modules`: the Program was made from Control Center's lock, and those apps resolve newer versions of 10 or 11 packages (`@acryldev/workspace` 0.2.7 against 0.2.6, `@acryldev/blends-frame` 0.2.23 against 0.2.20, ...). Those copies are not shared. Their largest files are source maps: `workspace/lib/client.js.map` 6.4 MB, `blends-frame/lib/client.js.map` 3.6 MB.

The Program by file kind:

| Kind | MB | Files | Share |
|---|---|---|---|
| Electron (one package) | 284.2 | 82 | 48.8% |
| JS, JSON, CSS and assets | 127.2 | 9,825 | 21.9% |
| Source maps | 49.3 | 4,396 | 8.5% |
| Native binaries | 49.0 | 45 | 8.4% |
| Type declarations | 35.8 | 9,552 | 6.2% |
| Docs, readmes, licences | 30.4 | 2,111 | 5.2% |
| TypeScript sources | 10.1 | 1,475 | 1.7% |
| Tests | 2.8 | 417 | 0.5% |

By scope: `@acryldev` 31.4 MB in 26 packages, of which 14.2 MB is source maps (45%), 3.3 MB TypeScript sources and 2.0 MB declarations. `@deepseek-ai` 52.4 MB, 260 packages, 4,095 files.

## Start and memory

Headless (`npm run dev`, three warm runs each; the first run ever took 2.0 s):

| App | Listening | First HTML | Page JS | Memory (PSS) |
|---|---|---|---|---|
| Control Center | 1.6 to 1.7 s | 35 to 44 ms | 8.8 MB in 6 files | 304 to 354 MB |
| ADE | 1.4 to 1.6 s | 9 to 35 ms | 10.8 MB in 7 files | 330 to 336 MB |
| Small CRM | 1.3 to 1.4 s | 7 to 40 ms | 8.8 MB | 246 to 283 MB |
| Chat | 1.6 to 2.0 s | 7 to 40 ms | 8.8 MB | 305 to 326 MB |
| CSV Explorer | 1.4 to 1.5 s | 7 to 40 ms | 8.8 MB | 293 to 304 MB |

Of that memory, the host Node process is 213 to 320 MB and the `npm run dev` process that only waits for it is 34 MB.

In a window (`npm run desktop` under Xvfb; first contentful paint read over CDP from the page, counted from the launch):

| App | First paint | Page resources |
|---|---|---|
| Control Center | 2.4 to 2.7 s | 7 |
| ADE | 3.2 to 3.7 s | 50 to 61 |
| Small CRM | 2.1 to 2.6 s | 7 |
| Chat | 2.2 to 2.4 s (3.2 to 3.7 s on its first window starts) | 7 |
| CSV Explorer | 2.1 to 2.5 s | 7 |

Memory with the window open (Chat and ADE, three runs each, Xvfb not counted): RSS 1.2 to 1.3 GB, PSS 670 to 780 MB. Electron 370 to 390 MB, host Node 200 to 330 MB, and two npm processes that only wait (`npm run desktop`, `npm run dev`) 56 MB. The first window runs of the other three missed Electron's processes (Chromium makes them unreadable through `/proc/<pid>/environ`), so their window memory is not recorded.

## What a start uses

- One Chat start (traced with `strace`) opened 1,437 of the Program's 28,109 files (5.1%), 30.4 MB of 582 MB. 214 of the 564 package names had a code file opened. The other 350 were not opened: 444 MB, of which Electron's 284 MB is used by the window, not the server.
- `@deepseek-ai`: 166 packages (39.1 MB) load on every start, the same set for Chat and ADE. 94 (13.2 MB) never load during a start. Of those, 77 (5.9 MB) are named in ACRYL's source (tools and panels that load on use), and 17 (7.3 MB) are named nowhere in ACRYL's source.
- A start writes 8 files outside `node_modules`: the app's SQLite (3 files), two logs, `frame-url.json`, the home's `data/package.json` and an npm debug log. That is not a cost worth working on.

Which direct dependency brings the weight (packages only that dependency brings, from the installed lock):

| Direct dependency | Brings in total | Only it brings |
|---|---|---|
| `@deepseek-ai/dsh-base` | 161.6 MB, 355 packages | 79.3 MB, 139 packages, 11,358 files |
| `@deepseek-ai/dsh-web-app` | 106.7 MB, 344 packages | 48.6 MB, 112 packages, 2,417 files |
| `@acryldev/blends-frame` | 93.8 MB, 195 packages | 31.8 MB, 63 packages, 1,558 files |
| `typescript` | 23.2 MB | 23.2 MB |
| `@acryldev/desktop-shell` | 303.1 MB (Electron) | 2.1 MB |

## Candidates, ranked by what removing them would save (proposals; nothing changed)

1. **Source maps in our published `@acryldev` packages.** 14.2 MB and 152 files in every Program, and most of the 23 to 25 MB each app copies when its versions differ from the Program's. Proposal: stop publishing `.map` files (or publish them in a separate debug package). Low risk; nothing loads them at runtime.
2. **The Program and the app's versions drift apart.** 23 to 25 MB per app, and those packages stop being shared. Proposal: when an app resolves newer versions, refresh the Program or make a new one, so the next app shares again (`app-install.js`). Coordinator decision.
3. **The npm processes around a running app.** 56 MB of memory per open window and npm's own start time. T053b already plans to start the desktop app on Electron-as-Node with no npm; measure the gain there.
4. **OpenTelemetry**, through `dsh-base` -> `@deepseek-ai/dsh-otel`. 18.3 MB and 4,765 files (17% of all files). Not opened during a start. Remove if ACRYL does not export telemetry. That means composing the base without `dsh-otel` (our own base list instead of `dsh-base`).
5. **Model SDKs**, through `dsh-base` -> `dsh-llm-pi-ai` -> `@earendil-works/pi-ai`. `@google/genai` 10.8 MB, `openai` 9.3 MB, `@anthropic-ai/sdk` 8.6 MB, `web-streams-polyfill` 8.6 MB and `protobufjs` 2.9 MB: about 40 MB and over 4,300 files. Not opened during a start; each loads when its provider is used. Keep while people can choose those providers. If ACRYL keeps only OpenAI-compatible providers (DeepSeek, OrcaRouter), only `openai` is needed. Owner decision.
6. **sharp and libvips**, through `dsh-base` -> `dsh-attachment-local`. 18.5 MB. Not opened during a start; resizes image attachments. Keep, or make it an optional install.
7. **The LibreOffice chain**, through `dsh-web-app` -> `dsh-office-to-pdf` -> `libreoffice-kit` (with `fontkit` 5.4 MB, `brotli` 1.4 MB). About 7.5 MB on Linux, never loaded. The engine is already left out (on this Mac the Program's `libreoffice-kit-darwin-arm64` is a 12 KB stub). Remove the rest of the chain, in line with the earlier "LibreOffice out" decision.
8. **`@deepseek-ai/dsh-client-ui-settings-account`**, a DeepSeek account settings page, through `dsh-web-app`. 5.1 MB, never loaded, named nowhere in ACRYL. Remove from the composition.
9. **Duplicate copies inside one Program.** 17 names, 8.3 MB extra: `@xterm/headless` 3 copies (2.6 MB), `@opentelemetry/resources` 5 copies, `undici` 7 and 8. Proposal: lockfile overrides to deduplicate. Small.
10. **`typescript` as a runtime dependency.** 23.2 MB, and every start reads `typescript.js` (8.7 MB) to compile the app's client modules (`plugins/node-server/src/client-modules.ts`). A production path without it exists (`buildClientModules`). Keep it for apps people edit. For boxes and packed apps, use the precompiled path and leave it out.
11. **Electron.** 284 MB, already one copy per computer (hard links into the Program; an APFS clone per app on macOS). Keep for the desktop. A server or box never needs it; it is a devDependency, so a box install with `--omit=dev` drops it (check in TD-007).

Keep, measured:
- **Document preview:** 13.9 MB, of which `client.pdf.js` and `client.excel.js` are 7.1 MB each. Loaded on every start, but only 0.3 MB of it is read (the rest loads on use).
- **Per-app docs and AGENTS.md:** about 0.5 MB per app, read by agents.
- **Electron cache:** about 10 MB per window start. That is Chromium's own cache, which Chromium bounds itself.

## Packed apps on this Mac (sizes read only; not started)

| App | Version | Size | Files | Largest parts |
|---|---|---|---|---|
| `/Applications/ACRYL.app` (the earlier ACRYL desktop) | 0.1.44 | 644 MB | 20,136 | unpacked `node_modules` 417 MB (of which `libreoffice-kit-darwin-arm64` 151 MB, `@aws-sdk` 38 MB, `sherpa-onnx-darwin-arm64` 33 MB), Electron 229 MB |
| `/Applications/ACRYL ADE.app` | 0.1.15 | 522 MB | 16,808 | Electron 244 MB, app `node_modules` 232 MB (`@deepseek-ai` 52 MB, `typescript` 19.6 MB), bundled git 34.5 MB |
| `~/Applications/ACRYL Control Center.app` | 1.0 | under 1 MB | 7 | the entry that opens the Control Center |
