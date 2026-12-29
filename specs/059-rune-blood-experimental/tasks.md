# 059 Tasks: Rune and Blood experiment

Status: planned, nothing built. Read [spec.md](spec.md) first. Record raw logs and decisions under this feature folder. A failed or
unmeasured experiment is written down as failed; nothing is added to the stable core. Pinned commits: Rune `a0fe85fd88fafac697e5b502072a240e8b04ac69`,
Blood `48a4b53bb9c8af33f02d4705c7f2ff52313f6552`.

- [ ] E1 Rune example headless on Linux and native on macOS
  - Run: build and run the Rune example headless on Linux and as a native window on macOS at the pinned commit; build the same screen
    once in Electron as the baseline.
  - Measure: build time, binary size, memory, start time, Rune against Electron.
  - Stop: cannot build or run on either system, or no Electron baseline; record the error. E1 gates E2 to E4.
- [ ] E2 Outside agent changes the app and checks itself through Rune's MCP inspection
  - Run: an outside coding agent with only file tools and `rune inspect` MCP over the live inspect socket makes a small visible change,
    then reads the tree, acts, types, captures a snapshot and runs an accessibility audit.
  - Measure: whether each step succeeded without a person; every failure.
  - Stop: inspect socket or MCP bridge unavailable, or two equal failed attempts.
- [ ] E3 Rune Blend: Small CRM (CORE) with a Rune list and form window
  - Run: start Small CRM ACRYL CORE from the registry, enable the Rune surface as an optional Cordis plugin, load the list and submit
    the form over the host's local HTTP API.
  - Measure: core starts and serves without the plugin; enable and disable work; data round-trips; window start time and memory.
  - Stop: any core change or non-optional dependency is needed, or two equal failed attempts.
- [ ] E4 The same Rune screen as WebAssembly in a browser
  - Run: build the E1 screen with Rune's `scripts/web-build.sh` to `wasm32-unknown-unknown`, serve with `.wasm` as `application/wasm`
    (Rune WEB.md), load and exercise it. This build is the input for webboxesai spec 041 X1.
  - Measure: build time, raw, gzip and Brotli wasm size, first load and start, draw, input and resize, console and network errors.
  - Stop: build fails, page does not draw or accept input, or serving needs an undocumented header or origin; record the exact error.
- [ ] E5 One small Blood module as WebAssembly called from a Cordis plugin
  - Run: implement the same small deterministic function in Blood and TypeScript with the same cases; compile Blood to `wasm32-unknown`
    (Blood `docs/targets.md`), call it from a Cordis plugin, and run both. Independent of E1, lowest priority.
  - Measure: correctness, wasm size, load and start, execution time, memory, plugin boundary cost.
  - Stop: Blood cannot build the wasm target, the plugin needs a core change, results differ from TypeScript, or two equal failed attempts.
- [ ] Decision note
  - Only after the evidence: say what, if anything, is worth a next spec. The Rune surface stays an optional plugin; the stable core,
    default image, registry and production surfaces do not change from this experiment.
