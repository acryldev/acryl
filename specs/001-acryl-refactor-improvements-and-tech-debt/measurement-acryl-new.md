# Measurement: acryl new (T101, 2026-12-10, AION)

`npx acryl@latest new acryl-app` on AION (Mac mini M4, 10 cores, node v24.14.0, npm 11.9.0), every run with a throwaway HOME and its npm cache inside it. Status: the flow's phases are measured where a manual run could be timed; the scripted cold/warm/shared table is blocked (below), so parts are marked not measured rather than guessed.

## What the flow does (from acryl@0.3.9's code and one manual run)

- `acryl new <name>` (forward.js) runs three steps: `npm exec --yes create-acrylblends@latest -- <name> --no-install` (make), then `node app-install-cli.mjs --home <home>` in the app folder (install, from the shared Program when one fits), then, only in a terminal, `npm run dev`.
- The make step fetches **create-acrylblends@1.7.40**, whose own deprecation line reads "Renamed to @acryldev/create-blends: run npm create @acryldev/blends or npx @acryldev/create-blends". `@acryldev/create-blends` is at 1.7.43, and acryl@0.3.9 still names the old package (`CREATE_SPEC = 'create-acrylblends@latest'`).
- The scaffold is 133 files ("created app (blank) ... 133 files ...").
- The install prints "added 594 packages in 1m" and then "Kept this app's framework as the shared blends-1.7.43: the next app on it adds only its own packages."

## Measured numbers

| Phase | Cold (fresh HOME and cache) | Warm cache | Shared install |
|---|---|---|---|
| npx resolving and fetching acryl@0.3.9 | 1.70 s, 1.07 s, 1.07 s (3 runs); npm cache 1.2 MB | not measured | not measured |
| create-acrylblends@1.7.40 fetch | not separated from the scaffold | not measured | not measured |
| Scaffold (133 files) | not measured | not measured | not measured |
| npm install (594 packages) | "in 1m" (npm's own line, one manual run) | not measured | not measured |
| Shared-install decision | kept (blends-1.7.43), one manual run | - | not measured |
| predev check-node | not measured | not measured | not measured |
| dev to URL / to first 200 | not measured | not measured | not measured |

## Why the table is incomplete

Four scripted harnesses ran on AION and their timings are not trustworthy: child processes spawned from a script started over `ssh host 'bash script &'` die in about 50 ms with no output (whether from bash `$( )` timers, /usr/bin/time, a Python subprocess runner or a Node spawnSync), while the very same commands typed into an interactive session run correctly (the manual run above is one). The timing helper itself also returned 0 ms differences under `ssh -t`. Measured on a TTY directly, `npx --yes acryl@0.3.9 --version` filled 1.2 MB of cache yet reported 0 ms.

## Fixes visible already (ranked, before the remaining phases are measured)

1. **Drop the deprecated create hop** (acryl 0.3.9 calls `create-acrylblends@latest`; that package is deprecated at 1.7.40 and renamed `@acryldev/create-blends`, 1.7.43). One npx resolution and one deprecated package removed; expected saving: the create fetch step, about a second and one npm round trip, plus the deprecation warning for every person.
2. **592-594 packages for a Blank app.** The number is npm's own ("added 594 packages in 1m"). The blank app's dependency set is the first thing to look at: every package that the frame or the host needs only in dev, or at all, removed from the app's default install.
3. **The shared Program works but only after an install ran once.** A default pnpm or an npm shared store would cut the second app's install to its own delta (today the second app reuses the tree only when the first kept it).
4. **check-node and the dev start are per-run costs that can be lazy** (predev spawns a node process on every `npm run dev`; the dev entry imports the whole frame before the first page).
5. **Startup profiling is still due**: `node --cpu-prof` on the app's dev entry (src/main.ts in the Blank template; `scripts/ide-host.mjs` is the generated IDE host) and top self-time modules, deepseek-harness pieces included.

## Next step

Measure the remaining phases interactively in one TTY session on AION (each phase one command, timings from `date +%s` replaced by a single Python one-liner run as its own command), then fill the table and the ranked savings with numbers. No code changed for this measurement.
