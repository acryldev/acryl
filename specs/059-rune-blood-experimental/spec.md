# Spec 059: Rune and Blood, an ACRYL experiment

Status: planned, experimental, nothing built. Written 2026-12-29.

Related: [spec 058](../058-acryl-core/spec.md) (ACRYL CORE: the host, the door and Cordis plugins stay as they are) and
webboxesai `specs/041-rune-blood-experimental/spec.md` and `tasks.md` on main: its X1 waits for E1 here, and its X1 input is the
web build from E4 here. That spec is not changed by this one.

## The owner's words

> we need to explore how we can use it and experiment, like we did with Electrobun as alternative to ElectronJS desktop surface - we can have experimental RUNE-based BLEND

## Sources read (2026-12-29/30, nothing built or run)

- Rune, MIT, commit `a0fe85fd88fafac697e5b502072a240e8b04ac69` (https://github.com/anomalyco/rune):
  [README.md](https://github.com/anomalyco/rune/blob/a0fe85fd88fafac697e5b502072a240e8b04ac69/README.md),
  [WEB.md](https://github.com/anomalyco/rune/blob/a0fe85fd88fafac697e5b502072a240e8b04ac69/WEB.md),
  [ELECTRON.md](https://github.com/anomalyco/rune/blob/a0fe85fd88fafac697e5b502072a240e8b04ac69/ELECTRON.md),
  [ARCHITECTURE.md](https://github.com/anomalyco/rune/blob/a0fe85fd88fafac697e5b502072a240e8b04ac69/ARCHITECTURE.md),
  [crates/rune-cli/README.md](https://github.com/anomalyco/rune/blob/a0fe85fd88fafac697e5b502072a240e8b04ac69/crates/rune-cli/README.md).
- Blood, MIT, commit `48a4b53bb9c8af33f02d4705c7f2ff52313f6552` (https://github.com/anomalyco/blood):
  [README.md](https://github.com/anomalyco/blood/blob/48a4b53bb9c8af33f02d4705c7f2ff52313f6552/README.md),
  [docs/targets.md](https://github.com/anomalyco/blood/blob/48a4b53bb9c8af33f02d4705c7f2ff52313f6552/docs/targets.md).
- The owner's research notes `RuneRust_BloodLang_explore_how_we_can_use.md` (the experiments, risks and final assessment).

No other file was used as a fact for this spec. Everything below that is not marked as read in those sources is a question for the experiments.

## What each one is, in plain words

- **Rune** is a Rust UI framework: its own renderer, text, layout and springs, for macOS, Windows, Linux, iOS, Android and the web
  (Rune README, WEB.md). Every app can run headless: render to PNG, dump the element tree and drive it with scripted input. `rune inspect`
  bridges MCP over a live inspect socket (Rune CLI README). Rune is pre-release and takes issues, not pull requests
  (Rune README).
- **Blood** is a general-purpose language that compiles to native code and WebAssembly (Blood README). It is early pre-alpha, with no
  backward compatibility before 1.0; the ownership checker has known gaps and the cryptography and TLS are unaudited, and its
  README says not to use them in production. `wasm32-unknown` is tested in its CI and needs `wasm-ld` (Blood `docs/targets.md`).
- **Rune does not run our TypeScript or React.** It is not a runtime for existing React, TypeScript or Node apps; a Rune UI is written in
  Rust (Rune README, WEB.md, ARCHITECTURE.md). This is the first misunderstanding to correct: a Rune Blend is a new surface, not our
  current web UI running under another renderer.

## What they could give ACRYL

- Rune could give a generated app a native window on a person's computer and a browser build from the same Rust view code, with an
  agent able to render, inspect and drive it headlessly (Rune README, WEB.md; owner's notes, experiments 1 and 4).
- Rune's web target could give webboxesai spec 041 a prebuilt WebAssembly app to test in a box; that is why E4 here produces the web
  build its X1 waits for.
- Blood could give small deterministic logic modules compiled to WebAssembly and called by a Cordis plugin (owner's notes, experiment 2).
  Whether it is faster or smaller than the same function in TypeScript is a question for E5, not an assumption.

## What they cannot do

- Rune cannot replace our React/TypeScript web surface in place, and it has no established binding with Blood (owner's notes, risks:
  "Rune + Blood integration: no established native binding").
- Rune's web target is experimental: WebGPU on one canvas (`data-rune-canvas`) with the CPU renderer `CpuPainter` as fallback, and the
  WebGL2 GPU renderer was retired (Rune WEB.md). A browser without the needed features must show a recorded failure, not be assumed.
- Blood code is not a sandbox. WebAssembly compilation does not guarantee sandboxing; host-side limits are required (owner's notes,
  risks). Blood's own README calls it pre-alpha and unfit for production.
- Moving off Electron is not a drop-in change: embedded web pages in Rune are only partial (`El::native_view`; Rune ELECTRON.md), and
  our existing web UI remains the production web baseline.

## How a Rune Blend would be built

The ACRYL CORE host (Node, Cordis plugins) stays as it is. Rune is a new **surface** next to web and desktop:

1. The Blend's core is an ACRYL CORE app from the registry: the same framework, Cordis plugins, `blend.yaml` and door as spec 058.
2. The Rune surface is an **optional Cordis plugin**. Enabling it starts a Rune window (native) or loads the Rune web canvas, and
   disables cleanly; the stable core never depends on it and still starts without it.
3. The Rune surface talks to the host over its **local HTTP API**. It calls the host for data and actions; it does not import the core,
   own the data or add a second plugin system.
4. The ACRYL **door** remains the only guarded entry for an outside agent (spec 058 D3). Rune's own `rune inspect` MCP bridge over its
   inspect socket is a local tool for the Rune surface: it can read the element tree, run actions, input, snapshots and accessibility
   audits (Rune CLI README). It is not the ACRYL door, does not know people, roles or plugins, and must not be exposed as a network
   endpoint. The Rune surface plugin may offer it behind the door; the door's checks and secret stay where they are.
5. Blood, if E5 passes, is a logic module the plugin or host calls; it does not become a dependency of the stable core.

## Risks

- Both projects are pre-release and pinned by commit: Rune is pre-release and takes no pull requests (Rune README); Blood warns of breaking
  changes before 1.0 (Blood README). Upgrades are measured experiments, not automatic.
- Rune's browser target depends on WebGPU or its CPU fallback and on current browser features (Rune WEB.md); unsupported browsers are a
  product risk, not an edge case.
- Blood's ownership checker gaps, unaudited cryptography and TLS, and lack of a sandbox make it unsuitable as a security boundary
  (Blood README; owner's notes).
- A new Rust/WebAssembly toolchain and a second language in the same Blend add build and maintenance surface. The experiment must show
  a gain before any of it reaches the stable core.
- Agent-generated Rune or Blood code may be unreliable; E2 measures that on one small app and may fail.

## Experiments

Order: **E1 decides whether E2, E3 and E4 happen. E5 is independent and lowest priority.** Every experiment records the commands, the
raw output and a decision; numbers are only what the run printed, never estimates.

### E1 Rune example headless on Linux and native on macOS

- **Run**: the `web-hello` Rune example from the pinned commit (Rune WEB.md) built and run headless on Linux, and built as a native
  window on macOS; the same screen built once in Electron as the baseline.
- **Measure**: build time, binary size, memory, start time for Rune against the same screen in Electron.
- **Stop**: if the example cannot be built or run headless on Linux or natively on macOS at the pinned commit, or the same screen
  cannot be built in Electron for a fair comparison; record the exact error. If E1 stops, E2 to E4 do not start.

### E2 An outside coding agent changes the app and checks itself through Rune's MCP inspection

- **Run**: an outside coding agent, with only file tools and the running Rune app's `rune inspect` MCP bridge (Rune CLI README), makes
  a small visible change to the E1 app, then reads the element tree, acts, types and captures a snapshot to verify it.
- **Measure**: whether it reads the tree, finds a control, triggers an action, enters text, captures a snapshot, runs an accessibility
  audit and compares before and after without a person's help; the places it failed.
- **Stop**: if the inspect socket or MCP bridge cannot be established at the pinned commit, or the agent cannot complete read, change
  and verify after two equal attempts. Record the failure and the transcript.

### E3 The Rune Blend: Small CRM (CORE) from the registry with a Rune window for its list and form

- **Run**: start the Small CRM ACRYL CORE app from the registry with its Cordis host unchanged; enable the Rune surface as an optional
  plugin; open a Rune window that reads the list and submits the form over the host's local HTTP API.
- **Measure**: that the CORE app starts and serves without the plugin; that enabling and disabling the plugin leaves the core intact;
  that list and form changes reach the host and come back; the window's start time and memory from the run.
- **Stop**: if the Rune surface needs a core change or a non-optional dependency, if the host cannot expose the needed local HTTP API
  without changing the stable core, or if the plugin cannot be enabled and disabled cleanly after two equal attempts. Record why.

### E4 The same Rune screen as WebAssembly in a browser

- **Run**: build the E1 `web-hello` screen with Rune's `scripts/web-build.sh web-hello --out target/web` at the pinned commit to
  `wasm32-unknown-unknown`; serve the output
  over HTTPS or localhost with `.wasm` as `application/wasm` (Rune WEB.md); load it in a browser and exercise the screen. This output is
  also the input for webboxesai 041 X1.
- **Measure**: build time, raw, gzip and Brotli wasm size, first load and start, whether the screen draws and accepts input and resize,
  and console or network errors; compare with the E1 native screen where possible.
- **Stop**: if the web build fails at the pinned commit, the page does not draw or accept input, or serving the wasm needs an
  undocumented header or origin; record the exact error and which browser check failed.

### E5 One small Blood module as WebAssembly called from a Cordis plugin

- **Run**: implement one small deterministic function twice, in Blood and in TypeScript, with the same test inputs; compile the Blood
  module to `wasm32-unknown` (Blood `docs/targets.md`), call it from a Cordis plugin, and run both against the same cases. This is
  independent of E1 and is the lowest priority.
- **Measure**: correctness on the same cases, wasm binary size, load and start time, execution time, memory and the plugin boundary
  cost, all from the run.
- **Stop**: if Blood cannot build the wasm target at the pinned commit, the plugin cannot call the module without changing the stable
  core, the results differ from TypeScript, or two equal attempts fail. Record the failure.

## Decision rules

- E1 gates E2 to E4; E5 runs independently and last. A failed or unmeasured experiment is recorded as failed, not worked around by
  changing the stable core.
- The Rune surface stays an optional plugin. If any experiment needs it in the core, or makes the web or Electron surface depend on it,
  stop and write a separate decision.
- No change to the default box image, the registry, the production surface or the ACRYL CORE boundary comes from this spec. The only
  output is evidence and a recommendation.
- Everything is pinned by commit; any upgrade repeats the affected experiment and its numbers.
- After E1, the owner or coordinator decides whether E2 to E4 proceed. After all experiments, a short decision note says what, if
  anything, is worth a next spec; doing nothing is a valid result.
