# Measurement: what one Blend app and one box carry (T101, 2026-12-18, z370n + WebBoxes sandbox)

Phase 2 measurement, nothing changed. Sister notes: [measurement-acryl-new.md](measurement-acryl-new.md) (the `acryl new` flow, AION, 2026-12-10) and [measurement-app-weight.md](measurement-app-weight.md) (five store Blends, z370n, 2026-12-10). Scripts: [proof/t101/](proof/t101/) plus a throwaway `start-measure.mjs` for the standalone server; the throwaway z370n folder and the sandbox box were removed after measuring.

## Setup

- App: z370n (Ubuntu, Node 24.19.0, npm 11.17.0), fresh throwaway HOME, published `acryl@0.4.4` and Blends `1.7.57`, Blank app made with `acryl new demo --no-start`.
- Box: WebBoxes sandbox (dysprosium organization, project Boxes, Blank app), engine standard, data layer sqlite, shared `node_modules` overlay (`WEBBOX_SHARED_NM=1`), Node 24.24.0. Measured through `box_exec`; deleted with `box_delete` after.
- No real home was read or written.

## One Blend app

### Disk and install

| What | Size | Files |
|---|---|---|
| Install (`acryl new demo --no-start`) | 61.1 s total, of which npm install 59 s | 584 package copies |
| Shared Program `blends-1.7.57` | 294.6 MB | 28,551 |
| Fresh app plus Program, hard links counted once | 298.2 MB | |
| App's own bytes not shared with the Program | about 3.6 MB | |
| npm cache left in the home after install | 275 MB | |
| `~/.acryl` after install | 388 MB | |

Package kinds (292.1 MB, 28,528 files):

| Kind | MB | Files | Share |
|---|---|---|---|
| Code (JS, JSON, CSS, assets) | 127.2 | 9,908 | 43.6% |
| Source maps | 50.5 | 4,568 | 17.3% |
| Type declarations | 35.2 | 9,735 | 12.0% |
| Native binaries | 34.0 | 34 | 11.6% |
| Other | 20.6 | 213 | 7.1% |
| Docs, readmes, licences | 10.9 | 2,042 | 3.7% |
| TypeScript sources | 10.9 | 1,611 | 3.7% |
| Tests | 2.8 | 417 | 1.0% |

By scope: unscoped 109.3 MB (160 packages), `@deepseek-ai` 52.6 MB (262), `@acryldev` 35.2 MB (27), `@img` 18.5 MB, `@opentelemetry` 18.3 MB (10), `@google` 10.8 MB, `@anthropic-ai` 8.6 MB, `@xterm` 7.7 MB, `@vscode` 5.5 MB, `@codemirror` 5.4 MB, `@earendil-works` 4.6 MB, `@lezer` 3.3 MB. Duplicate copies: 17 names, 6.8 MB extra (`@xterm/headless` 3 copies, 2.6 MB extra; `@opentelemetry/resources` 5 copies, 1.7 MB extra).

Largest packages (MB): `node-pty` 25.6, `typescript` 23.2, `@img/sharp-libvips-linux-x64` 18.0, `@deepseek-ai/dsh-client-ui-sidebar-documentpreview` 13.9, `@acryldev/workspace` 12.3, `@google/genai` 10.8, `@opentelemetry/semantic-conventions` 9.4, `openai` 9.3, `web-streams-polyfill` 8.6, `@anthropic-ai/sdk` 8.6, `@acryldev/blends-frame` 7.2, `zod` 5.9, `@acryldev/blends` 5.5, `@vscode/ripgrep-linux-x64` 5.5, `dsh-web-frontend` 5.4, `fontkit` 5.4, `dsh-client-ui-settings-account` 5.1, `@earendil-works/pi-ai` 4.5, `react-dom` 4.3, `@acryldev/durable` 3.4, `protobufjs` 2.9, `@types/node` 2.5, `@xterm/xterm` 2.3.

`@acryldev` kinds: code 12.3 MB, TypeScript sources 4.0 MB, source maps 15.5 MB (324 files), types 2.5 MB, docs 0.8 MB. Largest maps: `workspace` 7.4, `blends-frame` 4.0, `durable` 1.3, `router` 0.8, `blends` 0.4, `ui` 0.4.

### Start, first page, memory

Headless `npm run dev` (the frame host a box runs; npm wrapper included):

| Run | Listening | First HTML | First page | PSS |
|---|---|---|---|---|
| first | 1,973 ms | 49 ms | 6 assets: 9,334,334 B JS, 105,626 B CSS | 346 MB (Node 312 + npm 34) |
| warm 2-4 | 1,740 to 2,161 ms | 11 to 37 ms | same | 303 to 314 MB (Node 269 to 279 + npm 34 to 35) |

Standalone `npm start` (the framework server, no frame and no DSH): listening 755 to 956 ms, first HTML 11 to 48 ms, a 786 B page and one 38 B asset. A request without `Accept: text/html` returns 24 B of JSON.

Headless boot opened 1,713 of 28,528 package files (6.0%, 33.7 MB of 292.1 MB) and 219 of 558 package names had a code file opened. 339 packages (147.7 MB, 19,562 files) had no code file opened: unscoped 47.1 MB (122 packages), `@img` 18.5, `@opentelemetry` 18.3 (10), `@deepseek-ai` 13.2 (94), `@google` 10.8, `@anthropic-ai` 8.6, `@vscode` 5.5, `@codemirror` 5.4, `@lezer` 3.3, `@xterm` 2.9. Largest: `sharp-libvips` 18.0, `@google/genai` 10.8, `@opentelemetry/semantic-conventions` 9.4, `openai` 9.3, `web-streams-polyfill` 8.6, `@anthropic-ai/sdk` 8.6, `@vscode/ripgrep-linux-x64` 5.5, `fontkit` 5.4, `dsh-client-ui-settings-account` 5.1, `react-dom` 4.3, `protobufjs` 2.9, `@types/node` 2.5, `@xterm/xterm` 2.3, `@koromix/koffi-linux-x64` 2.3, `undici` 2.1, `@opentelemetry/resources` 2.1, `@smithy/core` 1.9, `@codemirror/legacy-modes` 1.9, `@opentelemetry/sdk-metrics` 1.8, `koffi` 1.7, `@acryldev/router` 1.5, `typebox` 1.4, `brotli` 1.4. Loaded but mostly unread: `node-pty` opened 0.1 of 25.6 MB, `typescript` 8.7 of 23.2 (2 files), `documentpreview` 0.3 of 13.9, `workspace` 0.5 of 12.3, `blends` 0.3 of 5.5, `zod` 0.8 of 5.9, `blends-frame` 2.6 of 7.2, `dsh-web-frontend` 1.4 of 5.4, `@xterm/headless` 0.7 of 4.5, `pi-ai` 1.3 of 4.5, `durable` 2.3 of 3.4, `ui` 0.4 of 1.3.

## One box

### Disk

Image visible, allocated (`du`): about 3,160 MB.

| Part | MB | Notes |
|---|---|---|
| `/usr` | 2,263 | see below |
| `/templates/acryl` | 393 | node_modules 385 allocated / 308 MB apparent, 28,528 files, the same 584 packages |
| `/templates/create` | 12 | create-blends tooling, used on first boot for catalog Blends |
| `/opt` | 100 | yt-dlp 95, yarn 6 |
| `/workspace` excluding node_modules | 8 | `.git` 4, `plugins` 3, `docs` 1, `.acryl` 1, `.home` 1 |

`/usr`: `/usr/local` 1,187 MB (global coding agents 884 MB: `@openai/codex` 408, `@anthropic-ai/claude-code` 306, `@earendil-works/pi-coding-agent` 170; node binary 127; npm 19; corepack 1), `/usr/lib` 899 MB (`x86_64-linux-gnu` 519, Chromium 348, git-core 23), `/usr/share` 91, `/usr/bin` 80.

`/workspace/node_modules` is an overlay (`lowerdir=/var/lib/docker/volumes/wbstore-...`, `upperdir` the box volume): the framework packages are one read-only copy per host (308 MB apparent), not copied per box. The box's own volume is only the 8 MB workspace plus overlay changes. Only the app's Node process runs at idle: no agent or Chromium process.

### Start, first page, memory

- New box: created to ready observed about 11.5 s (`created_at` 22:09:41.49, `started_at` 22:09:46.06, ready at 22:09:53 poll).
- Restart from stopped: `box_get` ready true 2.8 to 3.2 s after API `started_at` (upper bound including poll latency). Inside the box the app starts fast: `ide-host` run epoch 22:12:15.105, `skill-mcp-manager: ready` 22:12:15.192 (87 ms), `frame-url.json` written 22:12:15.314 (about 209 ms).
- First page, fetched inside the box (token login 303 sets a cookie, then `/` 200): HTML 28,749 B, TTFB 3.4 to 5.4 ms (one 34 ms outlier); full page and 6 assets 9,440,017 B (7,920,204 + 40,330 B combo plugin bundles, 633,282 + 740,575 B JS, 29,288 + 76,338 B CSS) in 262 to 379 ms; `cache-control: no-store`.
- Memory: Node RSS 196 MB idle after restart, 222 MB after the first page; cgroup memory 174 MB (166 MiB) after boot, 281 MB (268 MiB) after a few minutes; `memory.max` 1 GiB.

## Carried without being needed (candidates; nothing changed)

App / Program:
1. **Non-runtime files about 110 MB:** source maps 50.5 MB (15.5 MB in `@acryldev` alone), type declarations 35.2 MB, docs 10.9 MB, TypeScript sources 10.9 MB, tests 2.8 MB.
2. **Model SDKs about 40 MB:** `@google/genai` 10.8, `openai` 9.3, `@anthropic-ai/sdk` 8.6, AWS bedrock/smithy about 9, `@earendil-works/pi-ai` 4.5; none opened at boot.
3. **Unopened native and optional packages:** `sharp-libvips` 18.0 and `sharp` 0.9, `@opentelemetry/*` about 18 MB (`semantic-conventions` 9.4), `typescript` 23.2 (8.7 MB / 2 files opened), `node-pty` 25.6 (0.1 opened), `@vscode/ripgrep-linux-x64` 5.5, `dsh-client-ui-sidebar-documentpreview` 13.9 (0.3 opened), `fontkit` 5.4, `@codemirror` about 5.4 and `@lezer` 3.3, `react-dom` 4.3, `dsh-client-ui-settings-account` 5.1, `@acryldev/workspace` 12.3 (0.5 opened, 7.4 of it maps).
4. **Duplicate copies:** 17 names, 6.8 MB extra.
5. **npm cache left in the home:** 275 MB after install.

Box image (belongs to the WebBoxes repository, passed to its worker):
1. Global coding-agent CLIs 884 MB, for box agents; no agent runs for the app.
2. Chromium 348 MB, for the headless-page feature; unused by a Blank app.
3. `/opt/yt-dlp` 95 MB and yarn 6 MB, unused by the app or entrypoint.
4. `/templates/acryl` 393 MB sits in the image beside the 308 MB shared `wbstore` overlay store (same package tree twice); `/templates/create` 12 MB is only used on first boot for catalog Blends.
5. The same `node_modules` payload as the app: about 110 MB non-runtime files, about 40 MB model SDKs, libvips, OpenTelemetry, typescript, node-pty.
