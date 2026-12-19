# T101 lazy plugin graph chunk: real-boot and ship-path proof

Branch `feat/t101-lazy-graph`, code commit `5d04a5fcadc4b41b178055cb20b60179678b61a8` (lazy split `dca1c328a`; merged T107 at `3af8358cd`). z370n, isolated HOME, headless Chrome 158, no model keys, two fresh blank apps made by the checkout CLI: **before** installed `@acryldev/blends-frame` 0.7.0 from npm (eager, 1,153,755 B client.js); **after** installed the branch's staged tarball (691,976 B client.js + 462,847 B `client.GraphView.js`). Both apps otherwise installed the same published packages and checkout CLI tarball.

## First page (same script, fresh Chrome profile)

| Measure | Before (eager) | After (lazy) | Change |
| --- | ---: | ---: | ---: |
| Main plugin combo decoded | 6,733,421 B | 6,271,642 B | -461,779 B (-6.9%) |
| Main plugin combo brotli | 1,414,496 B | 1,267,154 B | -147,342 B (-10.4%) |
| First-page total wire (all requests) | 2,247,196 B | 2,105,486 B | -141,710 B (-6.3%) |
| Graph chunk requests on first page | 0 | 0 | - |

Before/after entry alone: 1,153,755 -> 691,291 B with the lazy split (-462,464 B); after merging main's T107 frame changes the entry is 691,976 B (+685 B), the chunk stays 462,847 B.

## Graph tab

- After: opening Settings > Plugins > Graph requested `/plugins/@acryldev/blends-frame/client.GraphView.js?rev=a3fe3eccfd8d` once: status 200, `content-encoding: br`, 144,984 B wire, `cache-control: public, max-age=31536000, immutable`; the view rendered `208 fibers · 403 relations` with `data-live="live"`.
- Before: opening Graph requested no chunk (the graph was in the combo).
- Rejected chunk: with `client.GraphView.js` moved aside for a fresh host boot, the request answered 404 and the Graph tab showed `role=alert` text exactly: `The plugin graph could not be loaded. Reload the page to try again.`

## Every path an app gets `@acryldev/blends-frame`

- **npm tarball:** `npm pack --dry-run --ignore-scripts --json` listed 209 files including `lib/client.js` and `lib/client.GraphView.js`; package `files` keeps `lib/**` and excludes maps via `!lib/**/*.map`.
- **frame-publish staging:** `verify-frame-publish --only blends-frame --skip-tests --out ...` packed 209 files; the tarball carries both client files and 0 maps. The staging glob for `!lib/**/*.map` was fixed (previously it did not match `lib/*.map`) and now fails if a built `lib/client.*.js` chunk is absent from the staged tarball.
- **an app's own build (spec 052 D18):** full `verify-frame-publish` in a fresh tarball app ran `acrylblends own blends-frame`; the owned build emitted `plugins/blends-frame/lib/client.js` (with `require.async("./client.GraphView.js")`, no cytoscape) and `client.GraphView.js` (462,847 B), the profile row pointed at the owned build, and with the shared install's chunk renamed aside the host served the owned chunk (200, brotli, immutable). `verify-ide-template blank` in real Chrome: first page fetched no graph chunk; opening Graph fetched it once (200; 24 plugins, 210 fibers · 410 relations).

## Checks

- `@acryldev/blends-frame`: build, typecheck, 469 tests pass (includes `tests/bundle-split.spec.ts`, `tests/own-build.spec.ts`, `tests/PluginsSection.spec.tsx`).
- `@acryldev/agent-control` check: 77 tests pass.
- Full z370n gate green on `e3c41f4f` (28 min, `GATE_EXIT=0`, log `t101-gate-e3c4.log`); `5d04a5fc` re-verified with frozen install, root build, full `verify-frame-publish` (18 packages, 14 rows) and this proof.
