# Measurement: acryl new (T101, 2026-12-10, AION)

`acryl new` on AION (Mac mini M4, 10 cores, 16 GB, macOS 26.5.1, node v24.14.0, npm 11.9.0), every run with a throwaway HOME and its npm cache inside it. Instrumented with the branch's `ACRYL_TIMING=1` (launcher install phases and total, create scaffold, node-server host and first page). Status: cold, warm-cache and shared-install groups measured three times each; the dev entry profiled.

## Method

- The launcher is the branch's `distribution/acryl-npm-launcher`, bundled with `node tui/bundle.mjs launcher.js` (the bundle also copies `timing.mjs` beside `app-install.js`; without that the packaged launcher cannot install at all). Runs are `node bin.js new <name> --no-start` with `ACRYL_TIMING=1`.
- `ACRYL_CREATE` pinned a `pnpm pack` tarball of the branch's `@acryldev/create-blends` (1.7.43), because the published create has no scaffold line. `pnpm pack` rewrites the `workspace:^` dependencies to the published versions; a plain `npm pack` keeps them and npx fails on it.
- Groups: **cold** = fresh HOME and empty npm cache each run; **warm cache** = fresh HOME, npm cache pointed at the first cold run's cache (still no shared Program in the HOME); **shared** = the first cold HOME, apps 2-4 on its shared Program. Three runs each.
- One interactive TTY session (a login shell with NVM's node). The first session ran over the LAN address; it dropped after the shared-app-4 run, and the dev/profile runs were repeated over Tailscale in the same kind of TTY session. The host was shared with the owner's agents (load about 2.3); numbers are single-host wall times, not a quiet-lab benchmark.
- The dev entry is the shared app's `src/main.ts` with the branch's `plugins/node-server/src` copied over the published one (the app otherwise runs the published framework, which has no timing); HOME is the throwaway shared HOME. The profiled run has a measurement-only 4 s exit timer (`ACRYL_PROFILE_EXIT=1`) because the app's SIGINT stop did not finish while a hung curl request was active; the profile's idle time is that wait.
- One early dev attempt ran without the throwaway HOME and created one test app folder under the real `~/.acryl/apps`; it was removed, and the owner's `~/.acryl` content was otherwise untouched. Every number below is from throwaway HOMEs.

## What the flow does (current main and branch)

- `acryl new <name>` (forward.js) runs three steps: `npm exec --yes @acryldev/create-blends -- <name> --no-install` (make), `node app-install-cli.mjs --home <home>` in the app folder (install, from the shared Program when one fits), then, only in a terminal, `npm run dev`. The deprecated `create-acrylblends` hop is fixed on main (fe68d3f9); the published `acryl@0.3.9` on npm predates it.
- The create step writes the Blank app: 133 files, plugins instance, router, node-server, manifest, save, home, sandbox, extensions, plugin-share, door, web-server, page.
- The install prints "added 594 packages" and then "Kept this app's framework as the shared blends-1.7.43: the next app on it adds only its own packages."
- The app's dev script is `node --watch --import ./plugins/node-server/src/register.ts src/main.ts`; there is no predev check-node in the current Blank template.

## Measured numbers

Seconds per run; medians in brackets. Cold, warm and shared are three runs each (the first cold run is a first-download outlier).

| Phase | Cold (fresh HOME + cache) | Warm cache (fresh HOME, cached npm) | Shared install (2nd-4th app in one HOME) |
|---|---|---|---|
| npx resolving/fetching acryl | not measured here (branch launcher runs from disk; earlier npx measurement: 1.70 s cold, 1.07 s warm) | - | - |
| create hop: make step, derived (total - app-install - scaffold) | 2.92, 2.91, 2.35 [2.91] | 1.57, 1.48, 1.61 [1.57] | 1.48, 3.64, 1.51 [1.51] |
| scaffold (create package's line) | 0.59, 0.57, 0.48 [0.57] | 0.54, 0.54, 0.51 [0.54] | 0.46, 0.47, 0.47 [0.47] |
| npm install (npm's own time) | 74.58, 34.10, 33.04 [34.10] | 6.97, 6.79, 6.89 [6.89] | 0.68, 0.62, 0.61 [0.62] |
| shared Program setup (timed shared-install: seal + APFS clone) | 0, 0, 0 | 0, 0, 0 | 4.12, 3.69, 3.60 [3.69] |
| Program creation/check, untimed (app-install - shared-install - install) | 19.68, 19.49, 19.29 [19.49] | 20.59, 20.48, 20.59 [20.59] | 2.98, 2.10, 0.97 [2.10] |
| app-install whole | 94.26, 53.58, 52.33 [53.58] | 27.56, 27.27, 27.48 [27.48] | 7.78, 6.41, 5.18 [6.41] |
| total (launcher's own line, start to ready) | 97.77, 57.06, 55.16 [57.06] | 29.66, 29.29, 29.60 [29.60] | 9.73, 10.51, 7.16 [9.73] |
| predev check-node | not present in the Blank template | - | - |
| dev to URL (shell wall: process start to the app's listening line) | 0.423, 0.358, 0.356 s | - | - |
| host listening (node-server line; from its module load) | 16, 15, 15 ms | - | - |
| first page served (node-server line; 200 from the first request) | 72, 83, 77 ms | - | - |

The shared app's npm output is "up to date in 539 ms": the shared Program clones the framework tree and the app adds no packages. The 594 packages are the same in every group.

## Where the time goes

- The first app in a HOME pays the package download plus the Program's creation. A breakdown after fix 1 (one warm first-app on AION): 13.0 s prepare-electron, 3.8 s APFS clone into the Program, 0.2 s file stats, and about 3 s of the former sha256. The sha256 was only about 3 s of the old 19.3-20.6 s untimed remainder; Electron's first-use unpack was the largest part, not the hash. After fix 2 the install no longer unpacks Electron: the first-app remainder is 3.4-4.1 s (the clone plus the stats), and the 13.2 s unpack moved to the app's first desktop launch, once, with "Preparing the desktop window (first time)...".
- The shared Program does its job: a later app is 6.4-6.9 s total (before fix 1: 7.2-10.5 s) instead of 13-49 s. Its own costs are the 3.6-4.2 s seal+clone and the 0.2 s stat check.

After both fixes, re-measured on AION (throwaway HOMEs; two runs per group unless noted):

| Phase | Before any fix | After fix 1 | After fix 2 |
|---|---|---|---|
| First app, warm cache (total) | 29.3-29.7 s | 26.0-26.1 s | 13.2-13.3 s |
| First app, cold (total) | 55.2-57.1 s, first 97.8 s | 51.0-71.1 s | 33.3-49.2 s |
| First-app untimed remainder (Program creation + Electron) | 19.3-20.6 s | 16.5-17.0 s | 3.4-4.1 s |
| Shared app (total) | 7.2-10.5 s | 6.4-6.9 s | 6.8 s |
| First desktop launch of an app | silent 13 s in every install | silent 13 s in every install | 13.2 s once, then 0 ms, with the line |
- The create hop is about 1.5 s warm/shared (3 s cold) including its npx install; the scaffold itself is only 0.46-0.59 s.
- The dev entry is fast on this host: 356-423 ms to the URL and 72-97 ms to the first 200 after the node-server module loads. The CPU profile below shows why there is no single hotspot to chase.

## CPU profile of the dev entry

`node --cpu-prof` over the app's `src/main.ts` (startup + one request), 2933 samples, 4.32 s wall, 0.31 s active, 4.00 s idle (the exit timer). Top 20 by self time (active only):

```
57.1 ms  wrapSafe                  node:internal/modules/cjs/loader:1701
13.5 ms  __require                 node:internal/deps/amaro/dist/index:8
12.0 ms  lineLengths               node:internal/source_map/source_map_cache:257
 4.0 ms  lineLengths               node:internal/source_map/source_map_cache:257
 3.1 ms  lineLengths               node:internal/source_map/source_map_cache:257
 3.0 ms  compileSourceTextModule   node:internal/modules/esm/utils:316
 3.0 ms  maybeCacheSourceMap       node:internal/source_map/source_map_cache:157
 3.0 ms  compileSourceTextModule   node:internal/modules/esm/utils:316
 3.0 ms  __export                 .../node_modules/typescript/lib/typescript.js:22
 3.0 ms  lib/web/webidl/index.js   node:internal/deps/undici/undici:4699
 2.5 ms  compileSourceTextModule   node:internal/modules/esm/utils:316
 1.5 ms  wasm-function[160]       wasm://wasm/009f676a:1
 1.5 ms  wasm-function[184]       wasm://wasm/009f676a:1
 1.5 ms  wasm-function[1540]      wasm://wasm/009f676a:1
 1.5 ms  wasm-function[618]       wasm://wasm/009f676a:1
 1.5 ms  wasm-function[1210]      wasm://wasm/009f676a:1
 1.5 ms  wasm-function[1177]      wasm://wasm/009f676a:1
 1.5 ms  compileSourceTextModule  node:internal/modules/esm/utils:316
 1.5 ms  compileSourceTextModule  node:internal/modules/esm/utils:316
 1.5 ms  open                     :0
```

The startup is module loading: CJS wrapping, Node's type stripping (amaro), source maps, ESM compilation, the `typescript` package and undici. No app module holds a measurable self time; lazy imports could save at most a few hundred ms, not a second.

## Ranked fixes (with the measured savings; 1 and 2 are done)

1. **Make the Program's change detection cheap. Done (fix 1).** The check is now file size+mtime plus the hidden lockfile's hash in `program.json`, with the full sha256 only when the stats differ or on `ACRYL_VERIFY_PROGRAM=1`. Measured after: the shared-app check is 0.19 s (was 2.1-3.0 s), the first-app stats 0.18 s, the first-app total 51.0 s cold and 26.0 s warm (was 55.2-57.1 and 29.3-29.7), the shared-app total 6.4-6.9 s (was 7.2-9.7). The old sha256 was only about 3 s of the untimed first-app cost, not the whole 20 s; the breakdown above corrects that. A legacy `sha256.json` Program is verified once and migrated.
2. **Defer Electron's unpack. Done (fix 2, per Program).** The install no longer requires electron; the app's `npm run desktop` calls `prepareDesktopWindow` first, prints "Preparing the desktop window (first time)...", unpacks, and writes `path.txt`; later launches are a 0 ms no-op, and a packed app (electron-builder's runtime, no electron package) does nothing. Measured: the first-app remainder fell to 3.4-4.1 s, the warm first-app total to 13.2-13.3 s, and the first desktop launch costs 13.2 s once with the line.
   - The first version was per app (measured: app 1 12.99 s, app 2 0.90 s, each its own ~200 MB dist; the Program untouched). The per-app disk cost is what spec 052's shared runtimes exist to prevent, so it was replaced by the per-Program prepare below.
   - Per Program, measured on AION (one Program, apps 1 and 2): app 1's first desktop launch took 13.72 s (the Program's unpack: the download plus the dist, 316,608 KB in the Program) and synced app 1 by APFS clone; app 2's took 0.17 s, synced from the Program by clone, and its free-space delta was 264 KB (the apparent 316,608 KB in `du` is the shared clone, not new disk). App 3 still started from the shared Program after both (not retired). A lock serializes the first unpack; the dist and `path.txt` are renamed in from a staging folder, so a crash leaves no half-dist; the Program is re-sealed on Linux/Windows and its `program.json` updated (stats plus the new files' hashes) so the launcher's next check stays `used`. An app with no Program unpacks into itself; a direct `npm run desktop` finds the Program from the app's install marker.
   - Offline first launch (before the clear message): the electron package printed "Downloading Electron binary...", "TypeError: fetch failed", and a Node stack ending "Electron failed to install correctly". The launch now catches it and prints "desktop: the first desktop launch needs to download Electron, and the download failed. Check this computer's internet connection, then run npm run desktop again." and exits 1; the electron package's own two lines still appear, the stack does not.
   - Electron on demand (2026-12-11, the packed launcher, a throwaway HOME, this branch's desktop shell and instance packages): a web-only app's install brought 582 packages (was 594) and no `node_modules/electron`; its first desktop launch took 21.5 s and installed Electron into the Program there ("Preparing the desktop window (first time)...", "added 13 packages", the download and unpack, then the window). A second app installed in 4.4 s from the shared Program and its desktop reached its page in 5.8 s (the app start) with the Program used; its install had pruned the shared Electron again (the app's optional peer), so the launch restored it from the Program by clone/link before starting. An `--omit=peer` install was tried first and rejected: it also dropped the DSH peer packages (`@deepseek-ai/cordis-plugin-group`), and the app's dev server could not start. The honest switch is the desktop shell's optional Electron peer (the framework release), plus the launcher's migration of an old app's Electron dev dependency to an optional peer.
3. **Cut the 594-package default install. Measured 2026-12-10 on the packed launcher's app (AION):** 594 packages, 650,472,099 bytes on disk after the first desktop launch (the electron dist among it). The app's top-level dependencies (its package.json) and what each brings; the closures overlap, so the counts are per dependency, not a partition:

| Top-level dependency | Packages | Bytes |
|---|---|---|
| @deepseek-ai/dsh-base | 298 | 141.6 MB |
| @deepseek-ai/dsh-web-app | 244 | 99.4 MB |
| @acryldev/blends-frame | 82 | 65.3 MB |
| @deepseek-ai/dsh-app-boot | 15 | 3.5 MB |
| electron | 14 | 336.7 MB (after the first window unpacks the 323.3 MB dist) |
| @acryldev/desktop-shell | 14 | 4.9 MB |
| @acryldev/support | 8 | 2.2 MB |
| @acryldev/blends-core | 7 | 2.2 MB |
| @acryldev/plugin-admin | 5 | 2.3 MB |
| @acryldev/settings | 5 | 1.0 MB |
| @acryldev/sign-in | 5 | 2.2 MB |
| typescript | 1 | 24.3 MB |

The largest single packages: electron 323.3 MB, node-pty 26.9 MB, typescript 24.3 MB, sharp-libvips-darwin-arm64 18.4 MB, a DSH client sidebar 14.6 MB, @acryldev/workspace 12.9 MB, @google/genai 11.3 MB, @opentelemetry/semantic-conventions 9.9 MB, openai 9.7 MB, web-streams-polyfill 9.0 MB, @anthropic-ai/sdk 9.0 MB, sharp-wasm32 8.8 MB. By scope: electron 323.3 MB, @deepseek-ai 65.0 MB, @acryldev 31.9 MB, @img 27.6 MB, node-pty 26.9 MB, typescript 24.3 MB, @opentelemetry 21.5 MB, the model providers about 30 MB together.

Proposed cuts, nothing removed yet: (a) Electron on demand for web-only apps (14 packages, the 323.3 MB dist and its download off the default install; the first desktop launch installs it into the Program); (b) a leaner frame preset: the DSH stack (dsh-base 298/141.6 MB and dsh-web-app 244/99.4 MB) and blends-frame (82/65.3 MB) serve the frame's chat and agent; a web-only app that never opens the chat can start without them, and a bare app already can; (c) the optional tools off the default set: node-pty (the terminal plugin), sharp (image processing), typescript (fetch on check), OpenTelemetry, the model providers that are not chosen, web-streams-polyfill (Node 24 has streams natively; verify); (d) trim the small default plugins (settings, sign-in, support, plugin-admin, versions, brand-client, system-prompt, app-context) into an add-on set.
4. **Remove the create hop's npx cost.** About 1.5 s warm/shared (2.9-3.5 s cold) for the npx resolution and install of `@acryldev/create-blends` before the 0.5 s scaffold. The deprecated hop is already gone; bundling or caching the create package would save the remaining 1-1.5 s.
5. **Leave the dev start alone for now.** 0.36-0.42 s to the URL and 72-97 ms to the first page; the profile's 0.31 s active is loader overhead with no hotspot. Lazy imports are a sub-second change; fix 1 and 2 are where the seconds are.
6. **Expect the first cold run to be slower.** 97.8 s versus 55-57 s for the next cold runs is the first download/network warm-up, not code.

The shared Program (the earlier list's fix 3) is confirmed: later apps are about 10 s, versus 30-98 s without it. Its remaining cost is maintenance, targeted by fix 1.

## The packed launcher (proof, 2026-12-10)

`pnpm pack` of distribution/acryl-npm-launcher, installed with npm into a throwaway prefix on AION and run with a throwaway HOME: the prefix install took 117 ms; `acryl new app1 --no-start` (web-only, the published create) took 77.3 s (install 67.7 s, the 594-package download; the Program made); app1's first desktop launch (the app's published desktop-shell) reached its listening line in 18.6 s, the electron package downloading and unpacking and then "starting Electron 44.9.3"; `acryl new app2 --no-start` took 6.2 s and said "Starting from the shared blends-1.7.43" (the Program used, not retired; shared-install 3.4 s, install 0.6 s). The proof caught one packaging bug: timing.mjs was not in the package's files list, so the packed launcher failed at startup with a missing module; fixed in 247db335.
