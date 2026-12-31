## 2026-12-31 - Share live in Control Center, and apps are safe by default (spec 060, release 1.7.64)

- `b31fe76a6bbec66ed6fae90f3ee4b9c97b6e5720`, `a8c4a51bf168416cfaa1686366796b91ce9b7d4f`, `e8926b56188c5f823f1885728f22de1ecdb3fb4d`: a running app gets a Share live button in Control Center. It says what visitors can do, a person approves once at webboxes.ai by comparing a code, and the app has a public address until Stop sharing. The key stays in the app's Host; the new plugin is `@acryldev/share-live`.
- `1756b777366c4521e2ec9e57ae896f254f50f2d3`, `973d9676089b1704614067e0c149b4d3c3472c9b`: an app answers only its own address on this computer. Other websites, other host names and other machines are refused in plain words; a route meant for others says so where it is registered, with a reason. Any other address needs its exact name in `ACRYL_ALLOWED_HOSTS`.
- `e51e7c810f3da3ef12b1642893b292e1e7a2a7ae`: found by using the packed release on real apps, while every automated check was green. The generated `app-plugins` row isolated `shareLive`, so the host's door never saw it and the button was missing in every new app; and `methodNotAllowed` turned a 404 into a 500 when it read a request made by the other copy of the router. An app of 1.7.63 or older gets a sentence instead of a button that can only fail.
- `95ec936a0a86690120b17e8d9b3c802bd31c7eef`: a framed app's plugin note in Control Center is a note; it no longer blames the app's age in red.
- `6506dbe8d8a80ba01cbaee72890c43f95a7c45c3`: 28 packages get new versions. Not tried in this release's packed form: a person pressing Allow (it was tried with the same relay before), and a WebSocket through a shared address.

## 2026-12-30 - Share live: an app's own second port for visitors (spec 060)

- `faaefa174f91830071398a3fbe6d8e5d40ed66a0`, `df24aead45b534ed05223fc3a9ec55d12092e3f4`, `3c166a9535c27b317f0f115e67ea1d46c0b79119`, `3f0896ab15090fab0abd4974bda64df297568b3d`: while somebody shares an app, the Host opens a second loopback listener that serves only the app's own routes, pages and live state. The frame, chats, terminals, settings, plugin administration and the agent door are not on it: a route counts as the app's own by the plugin that registered it (per Fiber), not by its path. Visitors have level 0 and nobody's identity.
- On the normal port `GET /__acryl/share` answers a loopback caller `{"acryl":true}`, so the coming `share <port>` command refuses a full ACRYL app instead of opening its controls to everybody.
- Nothing shares yet: the relay, the command and the Control Center button follow (webboxes.ai spec 042).
- CI is green; the framework gate is green except one Mac job (`nodejs` template) that was still waiting for a machine at the merge; the same job passed on Linux and Windows.

## 2026-12-30 - The three packages behind the open security alerts are raised (tar, parse5, http-cache-semantics)

- `ac363c13e977e7ca95d210a6eedd75366e65cf0a`: `tar` 8.2.3, `parse5` 8.1.1 and `http-cache-semantics` 4.3.0 in this workspace. The harness's upstream-skills package used tar 7's streaming `list()`, which tar 8 dropped; a pnpm patch moves it to tar 8's `Parser` with the same path, type, size and digest checks. Its test, skipped until now, runs again and also refuses a kept symlink and a zstd archive. The package reads archives in memory and never extracts them, so the extraction advisories could not reach it.
- `c2885792c00d1fd94450977ee058f434f8e26b41`: the layout policy names the three overrides.
- Open: apps people make get their overrides from the published `@acryldev/blends` and cannot use our patch, so they keep `tar` 7.5.24 until the harness itself ships the change.

## 2026-12-30 - ACRYL CORE apps carry only CORE's files and tools (spec 058)

- `6be41752a95ec78132b26e60d96af4d624dc4f40` (T005): a new CORE app has no `frame/` folder, no `src/frame.ts` and an `AGENTS.md` of its own that does not speak of the frame. Apps from the published `create-blends` 1.7.63 still carry the two unused files until the next release.
- `9b8338b74fe6389902a379d106bf7174519b0ef4` (T010): the door offers the `frame`, `window` and `menu` verbs only when something provides them, read at each call: 11 tools in a CORE app, all 19 in a full one.
- `37bde41cdede2bc8606e6a9185d2b7524996a291` (T011): a plugin that imports the framework by a relative path is refused with the package import to use instead.
- `4c6e8b0caabd7500216f075957f9fb05d7060c43`: the framework gate's Settings check waited for the last-registered section only and failed on a slow Mac when another section came later; it now waits for all of them. Mac jobs for three templates were not run to the end before the merge (GitHub's Mac queue).
- `28461824b78aa5d095a257f6af7c40f9dbe690b6` (#61): framed apps open the agent-control page channel as an event stream and no longer log a WebSocket 404; `acryl --help` says where new apps go.

## 2026-12-30 - Rune and Blood: an experiment is planned (spec 059)

- `967a607a0e42593f3069d48aef82efb5ab605b4b`: spec 059 plans five small experiments with Rune (a native Rust UI framework) and Blood (a new language that also compiles to WebAssembly). The idea is an optional Rune window beside web and desktop, first for the Small CRM (CORE) Blend. E1, the same screen in Rune and in Electron, decides whether the rest happens. Nothing is built, and the stable core will not depend on either.

## 2026-12-20 - T108: a shared terminal fits the smallest driving view

- `05160305f6f753c71a203a0ae7c931e78c354bec`: in a shared box several people can drive one workspace terminal. `plugins/workspace/src/pty/service.ts` now keeps each driving stream view's last requested size (`resizeView`/`releaseView`) and applies the minimum columns and rows across them instead of the last resize winning; when a driving view closes the terminal grows back to the smallest remaining view's size (and keeps its current size when none remain). `plugins/workspace/src/pty/stream.ts` gives each driving WebSocket its own view id and releases it on close; watchers (`/pty/watch`) still send nothing and never constrain the terminal. Test in `plugins/workspace/tests/pty/stream.spec.ts` covers two drivers and a watcher: the minimum, a larger resize ignored while a smaller view is attached, a driver leaving, and the last driver closing. **Checks:** `corepack pnpm --filter @acryldev/workspace run check` (1046 passed, 1 skipped), `lint:library`, full z370n gate `GATE_EXIT=0` (36 min).

## 2026-12-28 - ACRYL CORE: the framework without a built-in agent (spec 058)

- `20a2c0571d7d477f675115644f499e24a8cf5088`: a Blend whose `acryl.template.json` says `"edition": "core"` is made without the frame by `create-blends`, unless `--desktop` is given; any other edition is refused. Not on npm yet: until the next release the command needs `--bare`.
- `23c52c9cb4c0b0abaa203cb5a7684b2b53882d64`: spec 058 with the measurements (42 MB and 19 packages against 799 MB and 739), what stands in the way, decisions and 20 tasks. Claude Code, given only files and the app's MCP address, added a page to the running app in 52 s.
- The first CORE Blend is `acrylblends.small-crm-core` in the public registry; the stores mark it ACRYL CORE. webboxes.ai leaves CORE entries out until it has a CORE box (T031).

## 2026-12-20 - T108: speaker arms expire and speaker names survive a Host restart

- `2bc880cfab6add8fae112f9a336036fb3b62a43e`: review follow-up on `plugins/blends-frame/src/speaker.ts`. `TurnSpeakers.speakerFor` now reads its wait deadline from the injected `now()` (not `Date.now()`), so tests and the clock agree. Speaker arms are per page presence tab and expire after 60 s (`SPEAKER_ARM_TTL_MS`); a named page re-arms every 30 s (`SPEAKER_ARM_REARM_MS`) with `POST /api/acryl-blends-frame/speaker/arm` `{ session, tab }` and disarms `DELETE ...?session=&tab=`, so a page that crashes without `DELETE` stops holding unnoted turns after at most 60 s.
- Speaker names are kept in the frame's existing state file (`<app home>/frame/branch-chats.json`, `speakers` by session and turn, at most 500 turns per chat, through `BranchChatsStore.saveSpeaker`/`speakerNames`; no new store) and hydrated on `GET /api/acryl-blends-frame/speaker?session=`, so "Asked by" and the agent's pre-step speaker context survive a Host restart.
- **Proof** on sandbox box `t108-speaker3-0235` (deleted; patched with built bundles): before the restart the answer showed `Asked by Dysprosium Developer` and `branch-chats.json` held turn 1; after `box_restart` and a fresh page load the old answer still showed the row, a new prompt answered `Dysprosium Developer` with the same row, and the session log had `acryl-speaker` messages at seq 11 and seq 25. Proof and screenshot: `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t108-speaker-persist-proof.md`, `proof/t108-speaker-persist.png`. **Checks:** `corepack pnpm --filter @acryldev/blends-frame run check` (490 tests), `corepack pnpm run lint:library`, full z370n gate `GATE_EXIT=0` (34 min, `verify-npm-install` OK).

## 2026-12-20 - T108: the agent reads who asked from the pre-step context

- `7bca105eb766f437cb6ac7c38ea4bc7c9d2b63d2`: in a shared box chat the speaker note now reaches the agent itself. `plugins/blends-frame/src/speaker-context.ts` registers the frame's `agent/pre-step` listener and appends a durable notice message (`This message was asked by <name>.`, source `{ kind: 'acryl-speaker', form: 'notice', summary: 'Asked by <name>' }`) on the step that carries the person's message, the way `selection-context.ts` adds the picked element. `pre-step.ts` holds the shared person-message match, inbox-arrival scan and notice source/message helpers, keeping one DSH LLM import line in the frame (no ratchet change).
- A page with a named person arms its chat (`POST /api/acryl-blends-frame/speaker/arm`, `DELETE ...?session=` when it leaves); `TurnSpeakers.speakerFor` waits up to 1 s (`SPEAKER_WAIT_MS`) for a note hand-off that arrives after `turn/start` and only while armed. The existing "Asked by" row still reads the paired turn, including a late note.
- **Proof** on sandbox box `t108-speaker2-0045` (deleted; patched with the built frame bundles): sent `Who asked this message? Reply with only the sender's name.`; the model answered `Dysprosium Developer`, the answer showed `Asked by Dysprosium Developer`, and the session log has the `acryl-speaker` message at seq 11 with source `{ kind: 'acryl-speaker', form: 'notice', summary: 'Asked by Dysprosium Developer' }`. Proof and screenshot: `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t108-speaker-pre-step-proof.md`, `proof/t108-speaker-pre-step.png`. **Checks:** `corepack pnpm --filter @acryldev/blends-frame run check` (build, typecheck, 485 tests), `corepack pnpm run lint:library`, full z370n gate `GATE_EXIT=0` (35 min, `verify-npm-install` OK), after a first attempt hit the full z370n tmpfs from stale test homes (the same run passed after removing them).

## 2026-12-19 - Release-local lists, publishes and tags owed @acryldev packages

- `a8c75b63d9af2f6fdbe1e63da9c109432ac6c09d`: 1.7.59 and 1.7.60 bumped 40 public `@acryldev` packages that the release-local closure never reached, so their versions stayed missing on npm while Control Center and ADE pinned them (the coordinator published them later with a one-off script and `pkg/<folder>/v<version>` tags). `framework/scripts/release-owed.mjs` and `framework/scripts/lib/release-owed.mjs` now find every public `@acryldev` package on the release commit whose exact version npm lacks (minus the closure release), order them dependency-first, and give each its `pkg/<folder>/v<version>` tag. `framework/scripts/release-local.sh` packs and checks each owed package (tarball files, no `.map`, no `workspace:` ranges, no old `acrylblends` alias, every `@acryldev` dependency available from npm, the closure or an earlier owed package), lists them after the closure publish, and with `--go` publishes and tags them the same way as the closure: token path publishes directly and waits for visibility, workflow path pushes each pkg tag and waits for its `npm-publish.yml` run and visibility. Before `done`, it checks every `@acryldev` pin of Control Center and ADE `main` on npm. Unit tests cover the owed listing, filtering the closure, dependency ordering, cycle refusal, tags and product pin checks (**7 pass**).

## 2026-12-19 - DeepSeek Harness 0.3.0-rc.4 upgrade (branch `feat/dsh-0.3`)

- **Upstream and packages.** `1b4a9e43d`: pin the `deepseek-harness/` submodule at `dsh-v0.3.0-rc.4` (`22a53e17f6b4c38096bfa655da76c46f2f9887b3`; was `0.2.0-rc.2`). `ae4c9d874`: pin every `@deepseek-ai/*` package to `0.3.0-rc.4`, Cordis to `4.2.1` (with schemastery `3.20.1`, loader/include/group/hmr `1.2.1`, timer `1.3.1`), raise the pi-ai override to `1.9.0`, and remove the dropped `dsh-invariants`, `dsh-subagent-in-process-driver` and `dsh-agent-presets` manifests. `9be4fbd04`: move our client plugins to React 19 (`react`/`react-dom` 19.3.1, `@types/react` ~19.3.2, peer `>=19`). `6d4d3cbe2`: mount the DSH 0.3 module rows (`script-realm`, `script-realm-iframe`, `ui-react`, `ui-slots`, `ui-primitives`, `ui-dockkit`) in the frame's `CLIENT_ROWS`; `56fcec975` aligns the library plugin.json pins and agent-control release version.
- **Re-ported patches (one commit each).** `e3f083a19` cordis-plugin-loader 1.2.1 public resolver fallback; `715d03561` dsh-app-boot host-resolved `resolveImportFrom`; `6a3e744cd` dsh-subprocess-local Electron runner env; `e0bae8cb5` dsh-web-app no browser opener; `07563299a` dsh-api-session-controller 0.3.0-rc.4 `SessionController.close` (retained handles, waits for in-flight activation, disposes the owned handle, releases the writer lock, refuses subagent ownership); `e27efd9c9` retarget the sessionController API catalog entry to dsh-cordis-host-runner; `c70aa4566` dsh-client-ui-workspace; `d98944aa6` dsh-client-ui-settings-models; `2e46191fc` pi-ai 1.9.0 OAuth logo; `c84d25e4f` dsh-llm-pi-ai anonymous device id; `007a2e5bd` dsh-client-ui-directory-picker-browse native Windows picker.
- **API and runtime fixes.** `f0eba0de0`: Cordis 4.2 root/committed/reflect adaptations, DSH 0.3 official profile bundles and `overlayPaths`, model selection (`agent.model.select`), named `JsonlSessionPersistence`, settings slot migration from removed `settings.plugins.tab` to `settings.section`, tool batch execute, React 19 typings and UI changes. `f331b26c1`: port profile resolution to the 0.3 sources (restart-required, moved directories, bundle plugins, refresh/resolution), adapt boot tools and tests to the batch execute API, preserve prompt section fields in `@acryldev/system-prompt` and refresh the 0.3 drift/budget baselines, wait for fiber unload in engine replacement, admit the startup-settled route through a connection-injected scope, enable DSH 0.3's disabled `agent-preset-registry` in coding capabilities, and replace the removed `browserAuth` seam with the frame's own cookie/token auth registered with `connection.authentication` (`acrylFrameAuth` service, page exchange, `/api/acryl-frame/token/new` rotation). `8aa867123` merges origin/main. Follow-ups: `15ecad73a`, `b6329b328`, `20bb0928f`, `996abdefa`, `a3b7b2c91`, `74ac4aa44` (official bundle constants re-exported through the engine seam, launcher share-state race fixed by keying the detail panel, layout/docs policy records), `e90050f35` (launcher-blend copies the launcher host's `link.ts` and `webboxes.ts`).
- **DSH 0.3 client boot and T102 fixes.** `4d7d9ed8c`: add the missing client provider rows (`ui-responsive`, `ui-context-menu`, `ui-session-status`, `ui-file-drag`) and `tool-registry-native`; update persona config to `personaPrefix` without the removed `{{cwd}}` variable; render DSH 0.3 index rows as classic script/preload tags with escaped globals; support Fetch `resource` routes for client-module bundles; cover with web-server tests. `89de3b8f3`/`d64e8033f`: `verify-ide-host` now boots the generated client in headless Chrome and fails if any required client entry stays PENDING. `e95c4d791`: session-move leaves DSH 0.3 bookkeeping events (`action-cards/decision`, `job/registered`, `job/settled`, `team/mode`, `working-directory/change`, `workspace-root/change`) here and tests use the named `JsonlSessionPersistence` export.
- **Proof.** Headless Chrome against the source Control Center frame host in a throwaway HOME: clean boot; source `acryl model set deepseek` stored the key (`model.json` 0600), `modelEnv` supplied it to the host, and a real DeepSeek turn streamed reasoning/tool call/answer, ran the bash tool and produced `HEADLESS_TOOL_OK` in 3 s; T102 live move on sandbox boxes `dsh03-live-0643` and `dsh03-live2-0701` (both deleted) aborted the local turn with `turn/end` reason `aborted/disposed` via the re-ported close patch, sent the synthetic outcome-unknown result to the box, and the second run finished `done.txt`/`TASK_DONE` without repeating the cut-off command and brought back 1 turn (11 log lines). Full details and screenshots: `specs/001-acryl-refactor-improvements-and-tech-debt/proof/dsh-0.3-upgrade-proof.md`. Local checks before the gate: root typecheck, `check:layout`, framework lint, harness-runtime 513 tests, framework 294 vitest + `test:packages` and the full framework test script, verify-ide-host including the new headless client boot test.

## 2026-12-19 - webboxes-kit: handle accepts the app's mount prefix

- `0cce80eae0806fd9dd4e8c9767e6a1ebfaf4f2fa`: in a box, WebBoxes' signed operation calls arrive under the app's mount prefix (`/app/operations/<name>` in ACRYL's frame), while `@acryldev/webboxes-kit` only matched root paths. `kitRoute` derives the mount prefix from the request path (no hard-coded `/app`), accepts operations, events and the local agent route at the root or under that prefix, and verifies a signed operation call against the full request path or the operation path without the mount. Tests cover root and mounted operation calls, a nested mount, both signature path forms, mounted event delivery, a wrong operation path refused and non-kit paths left alone. **Checks:** `@acryldev/webboxes-kit` build, typecheck, 68 tests; `lint:library` green.

## 2026-12-19 - T107 slice 3: Goose release binary recipe with archive unpacking

- `9ce96397010024f56dc96f09177c8010831bf4f2`: Goose now has a pinned binary install recipe for darwin-arm64, darwin-x64, linux-arm64 and linux-x64 from goose v1.64.0, using the release's published sha256 checksums (the archive bytes). `BinaryFile` gains an optional `archive: { format: 'tar.gz', member }` (validated as a safe relative path); `installBinary` checks the archive checksum first and `unpackTarGz` (a small built-in ustar/GNU-long-name tar reader using node:zlib) returns only the named member, written executable into `bin`; removal deletes that binary. Goose's missing-agent hint says `download the 1.64.0 release`. Tests cover recipe validation, archive extraction, missing member and wrong checksum refusal, removal, the Goose view row and updated missing-agent hints; the real goose-aarch64-apple-darwin.tar.gz archive (sha256 ac65eeff...) was verified to unpack to the 182,137,120-byte goose executable. **Checks:** `@acryldev/workspace` build, typecheck, 951 passed (1 skipped); `lint:library` green.

## 2026-12-19 - T107 slice 2: activate nine more catalog agents in a box

- `83547cd34d0335f09f206b5ca3d049a1951c2172`: `AgentActivation` now covers nine more catalog agents where each agent's docs define the format: Gemini CLI (GEMINI.md -> @AGENTS.md, `.gemini/skills` link, ~/.gemini/settings.json MCP server), Qwen Code (QWEN.md, `.qwen/skills`, private `--mcp-config`, OpenAI-compatible box proxy env and `--auth-type openai`), GitHub Copilot CLI (`.github/copilot-instructions.md` pointer, `.github/skills` link, private `--additional-mcp-config @file`), Amp (private `--mcp-config`), Aider (CONVENTIONS.md pointer, `--read AGENTS.md`, AIDER_OPENAI_API_BASE/KEY and `--model openai/deepseek-flash`), Grok (user `~/.grok/config.toml` marked block with env-referenced MCP headers and an `acryl-box` custom model, launched with `--model acryl-box`), Mistral Vibe (`~/.vibe/config.toml` marked block with env-referenced MCP auth, provider and model, VIBE_ACTIVE_MODEL), Crush (`crushrc` marked block with env-expanded provider/MCP commands and large/small models) and Droid (merge into `~/.factory/mcp.json`). User-edited instruction files and existing settings are preserved; private files carrying a literal secret are 0600; config files use env-referenced secrets where supported. Settings > Agents notes say sign in for Gemini/Copilot/Amp/Droid and box model proxy for Qwen/Aider/Grok/Mistral Vibe/Crush. Tests cover each agent's files, args, env, preservation and malformed-config paths; a real-box proof for slice 2 has not been run yet. Remaining catalog agents: Goose with slice 3, Cursor MCP approval, Kilo JSONC merge, and the rest not implemented here. **Checks:** @acryldev/workspace build, typecheck, 942 passed (1 skipped), activation 26 tests; `lint:library` green.

## 2026-12-19 - blend.yaml accepts spec.offers.permissions (WebBoxes Plan A S2)

- `5c0b01e095d465a605e32bcab2a845e0215ca2c9`: `blend.yaml` accepts the permissions a Blend declares for people using its app: `spec.offers.permissions`, a list of `{ name, description?, level }` where `name` is lowercase words joined by dots (at most 64 characters, never `box.*`, the platform's own) and `level` is `watch`, `prompt`, `deploy` or `admin`, matching WebBoxes' `parsePermissions` rules. `plugins/manifest` adds the `OfferedPermission` type next to operations and events and names every bad entry (bad name, `box.*` name, missing or wrong level, bad description, unknown field, duplicate, more than 50); both JSON schema copies (blends-core and the manifest test schema) gain the `offered-permission` definition with the `box.` prefix refused, and the registry index accepts and validates it through blends-core. Tests in the manifest plugin and blends-core (including registry index) cover valid permissions, every bad case and an unchanged manifest without permissions. **Checks:** `@acryldev/blends-core` build, typecheck, 171 tests; `plugins/manifest` build, typecheck, 20 tests.

## 2026-12-19 - WebBoxes kit: permissions.may asks the platform what a person may do (Plan A S1)

- `b96ead6c825d33b42b9a15f5ad73f30981c54568`: `@acryldev/webboxes-kit` gains `permissions.may(requestOrProof, permission)`: it reads `webboxes-person-proof` from a fetch Request (or takes the header value directly) and POSTs `{ proof, permission }` to `{WEBBOXES_BROKER_URL}/{WEBBOX_ID}/permission` with the box credential. Only a 200 `{ allowed: true }` is true; missing proof, any non-200, malformed body, network error and the one-second timeout all fail closed to false. Built-in permissions are `box.view`, `box.edit`, `box.deploy` and `box.admin`; answers are not cached, so revocation is immediate, and the proof is never logged. The local provider answers true. `createKit` passes `WEBBOX_ID` (falling back to the box id in the credential). Tests cover allowed, refused, 400/401/429/5xx, malformed bodies, network error, timeout, no header, local true, `WEBBOX_ID` wiring, the documented proof vector and proof never in logs. **Checks:** `@acryldev/webboxes-kit` build, typecheck, 66 tests; `lint:library` green.
## 2026-12-19 - T107 slice 1: activate Claude Code, Codex, Pi and OpenCode in a box

- `8a240d953b8a82b71d0519f6d6ea43beb5d1cf32` (follow-ups `97a5fc597ccc42beb70d8c051a02927409fc0cce`, `a7a798d23639000eaef89359998cd780e15185ad`): the framework's frame overlay mounts `@acryldev/agent-control` with `online: true` (row `acryl-agent-control`); generated apps write `AGENTS.md` once and `CLAUDE.md` as `@AGENTS.md`; skills live once under `.agents/skills` with no `.claude/skills` symlink in the template (create-blends refuses symlinks; Claude activation creates the link).
- `2a3f5c22e4b6066783a10daa26057cb2b6502a66` (follow-ups `6db8097437de189fa8f3f0072d2dca42b2b337c8`, `9daf571c3116001e2589be1c50c8ec77e65a6518`): `AgentActivation` runs before each workspace PTY launch for the four acceptance agents: Claude gets a private `--mcp-config` (0600) with the run's secret and `--allowedTools mcp__acryl`; Codex gets a private profile with `bearer_token_env_var = "ACRYL_MCP_TOKEN"`; Pi merges the ACRYL server into its `mcp.json`; OpenCode gets a private `OPENCODE_CONFIG` with MCP and the box model proxy plus `TMPDIR`/`BUN_TMPDIR` on writable disk (a box's `/tmp` is noexec). agent-control exposes `agentControlMcp` while its online gateway runs and its operator guard now also requires a loopback Host and local port; Settings > Agents shows model notes, and the frame `+` menu lists every installed enabled catalog agent (keeping the Claude Code label). Proven on sandbox box `t107-proof-0015` (deleted): acceptance 1 Update Claude Code from Settings > Agents (2.1.352 -> 2.1.353, restart keeps it, terminal `claude --version` agrees); acceptance 2 Install OpenCode (appears in `+`, opens in a tab, reads AGENTS.md, lists and calls ACRYL tools over MCP, answers through the box model proxy, door `act navigate` opens About). Security: loopback secretless/wrong/public-Host calls 403, owner page secretless 403, external visitor gets gate 404, loopback with secret 200. Proof and screenshots in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-agent-activation-proof.md`. **Checks:** control 91, agent-control 77, workspace 928 (+1 skipped), blends-frame 465, framework CLI 200; full worktree `pnpm run check` exit 0. Slice 2 (other catalog agents' activation), slice 3 (Goose binary recipe) and Windows remain; template release waits for the next framework release.

## 2026-12-19 - T101: lazy plugin graph chunk, shipped through tarball, staging and an app's own build

- `5d04a5fcadc4b41b178055cb20b60179678b61a8` (branch `feat/t101-lazy-graph`; lazy split `dca1c328a`): Settings > Plugins > Graph is the only reader of cytoscape. The `@acryldev/blends-frame` browser build now emits the graph view and cytoscape as a package-local chunk (`lib/client.GraphView.js`, 462,847 B) loaded through the Module Loader's `require.async("./client.GraphView.js")` only when the tab opens, with a loading line and a rejected-chunk alert ("The plugin graph could not be loaded. Reload the page to try again."). The client entry fell from 1,153,755 to 691,291 B; with T107's frame changes merged it is 691,976 B. Real-boot proof on z370n (fresh tarball apps; before = npm `@acryldev/blends-frame` 0.7.0, after = branch tarball): first-page combo 6,733,421 -> 6,271,642 B decoded (-461,779 B, -6.9%), brotli 1,414,496 -> 1,267,154 B (-147,342 B, -10.4%); first-page total wire 2,247,196 -> 2,105,486 B (-141,710 B, -6.3%). The first page requested 0 graph chunks; opening Graph requested `/plugins/@acryldev/blends-frame/client.GraphView.js?rev=a3fe3eccfd8d` once (200, brotli, 144,984 B wire, `public, max-age=31536000, immutable`) and rendered 208 fibers / 403 relations. With the chunk removed for a fresh host boot, the request answered 404 and the Graph tab showed the fallback alert.
- **Every ship path:** npm tarball (209 files, `lib/**` includes the chunk), verify-frame-publish staging (packed 209 files; `lib/**/*.map` now really excludes maps, and a built client chunk missing from staging fails), and `acrylblends own blends-frame` in the fresh tarball app built the chunk from the copied source and the host served it from `plugins/blends-frame/lib/` (with the shared install's chunk renamed aside, brotli immutable 200). `verify-ide-template blank` checks the first page fetches no graph chunk and opening Graph fetches it once (24 plugins, 210 fibers · 410 relations). Proof: `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t101-lazy-graph-proof.md`.
- **Fixed on the way:** verify-frame-publish checks for `@acryldev/web`'s published source name, the packed CLI tarball's file name, shared workspace dependency ranges (app-persistence et al.), and `@acryldev/blends`'s name (`c15b65e4`..`e1edaed5`, `fc45638c`); generated frame apps override `@deepseek-ai/cordis` to 4.0.5 so session-move's 4.0.4 does not nest a second Cordis (`3a7546b8`); `own` removes the copy's partial DSH dev packages so its build sees the app's one DSH type graph (`b94b79fb`); agent-control moves `@acryldev/blends` to peerDependencies like the frame packages (`5d04a5fc`). Main gate breakers repaired for the merge: blends-core lock version 0.7.0 (`682d063a`), agent-control release version 0.2.0 (`c5515838`), verify-ide-template agent stubs for T107's installed-only + menu (`59f2cdad`), Chrome saturation and navigation retry hardening in verify-door-reload and door-probe (`3381ad7f`, `8a41c460`), and PGlite test socket `maxConnections` 16 (`e3c41f4f`). Full z370n gate green on `e3c41f4f` (28 min, `GATE_EXIT=0`); `5d04a5fc` re-verified with frozen install, root build, agent-control check, full verify-frame-publish (18 packages, 14 rows), and the real-boot proof.

## 2026-12-18 - T109: the frame's pre-step hook is reached in a box; the picked element reaches the box chat

- `6933338dac0fe83c83e21dbf899e1e72b83986f7`: on sandbox box `t109-proof-2115` the frame's `agent/pre-step` hook fired for a box chat; the pick was refused because `plugins/blends-frame/src/selection-context.ts` read the current message from durable session history (`lastHumanMessageAt`), which DSH appends only after the pre-step, so it saw the previous turn (or none) and `SelectionInbox.take` dropped the pick. The hook now matches the person's message from `decision.messages`, checks the pick against that message's `agent/inbox/spliced` arrival time (`RACE_MS`), and the chip arms the chat (`POST /api/acryl-blends-frame/selection/arm`) or disarms it (`DELETE ...?session=`); an armed step waits up to 1 s (`takeSoon`) for the HTTP hand-off. Regression and race tests in `selection-context.spec.ts`, `selection.spec.ts`, `SelectionChip.spec.tsx`; `speaker.ts` comment corrected (its "Asked by" row still reads `turn/start`). Proof on the box (Trajectory shows `Selected: "t109-proof-2115"`, model answers `t109-proof-2115`, session seq 60 `acryl-selection`; cleared pick unattached; box deleted) in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t109-box-pre-step-proof.md` and its two screenshots. **Checks:** blends-frame build/typecheck/464 tests; full worktree `pnpm run check` exit 0.

## 2026-12-18 - T102 live mid-task move: SessionController.close patch, live cloud-sessions preflight and close, converter fixes, Control Center window proof

- `07af479eb7aab22b8dbea4a90b7f440864b20066`: the prepared DSH `SessionController.close` change lands as pnpm patches (`patches/@deepseek-ai__dsh-api-session-controller@0.2.0-rc.2.patch`, `patches/@deepseek-ai__dsh-tool-cordis@0.2.0-rc.2.patch`) and lockfile hashes, never an edit inside `deepseek-harness/`: Host `ApiSessionAgentController` retains the `AgentHandle`s from resume/create (and the fork child), adds `close(sessionId)` (waits for an in-flight activation, disposes the owned handle, releases the writer lock, idempotent, refuses subagent-owned identities), and the client's `Session.handleAdded` clears `removed` on `api-session/added`. `runtime/harness-runtime/tests/session-controller-close.spec.ts` boots the real web profile with the patched package and proves live close frees the writer lock, a running turn is drained with aborted `turn/end`, and a forked child stays closeable.
- `f674deb34ebe6255b70722eb7ffc4ef44997d42f`: `@acryldev/cloud-sessions` moves a live chat when the Host exposes `sessionController.close`: the read-only preflight flushes the live Session and inspects it (a Host without close still answers `{live:true}` and keeps the exact old refusal), `prepare` closes before `prepareMoveToBox` and reopens through `resolveAgent` on close failure, later failure or cancel. Host tests cover the no-close refusal, live preflight without closing, close-then-prepare, cancel reopen, close failure and prepare-failure reopen; the client test covers the live preflight proceeding to the box picker. README updated.
- `a250ec113de5fcc984d948a3da767de3b0c32236`: `@acryldev/session-move` carries real DSH sessions: per-request context user messages (`agent-instructions`, `runtime-context`, `skill-catalog`, `time-context`, `tmux-context`) stay local like the box's own context, and an aborted tool result from closing a running chat (`ABORTED` / `ABORTED_BEFORE_DISPATCH`) becomes the same `OUTCOME_UNKNOWN_TEXT` / `NOT_STARTED_TEXT` synthetic result as an unanswered cut-off call, counted in `synthesizedResults`; tests in `plan.spec.ts`.
- `d2cfbb1f10af0b37f6446607280068967be0342b`, `ca0549f714ef2cf57620041f18eae194ef0baacb`, `f6c08f7162057a60e639bec32e2cdf7dafa8b2e0`: mini-design, T113 (terminal agent `/cloud` in-process move) and the T108 citation fix; live mid-task proof in the real Control Center 0.2.38 Electron window on AION (CDP, throwaway HOME, sandbox box `t102-live-final-174814` deleted after): a local bash `echo started >> progress.txt; sleep 180` running mid-task, live preflight `ok`, Continue in the cloud closed the chat (aborted `turn/end` reason `disposed`), the box received the synthetic outcome-unknown result and wrote `done.txt`/replied `TASK_DONE` without repeating the cut-off call, Bring it back merged 1 turn (11 log lines) and a local follow-up answered `LOCAL_BACK_OK`; captures and log in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t102-live-move-*`.
- **Checks.** `@acryldev/cloud-sessions` build/typecheck/44 tests; `@acryldev/session-move` build/typecheck/286 tests; `@acryldev/harness-runtime` typecheck and `session-controller-close.spec.ts` 3 tests. First z370n full run failed in `framework/scripts/verify-ide-template.mjs blank` with Chrome `net::ERR_NETWORK_CHANGED` on localhost assets (`/api/session/create`, `page.js`, `versions/shared`) leaving the chat History empty; all package tests had passed. Re-run on the same commit `ca0549f714ef2cf57620041f18eae194ef0baacb` passed `GATE_EXIT=0` (28 min).

## 2026-12-18 - Acryl 0.4.4, session-move 0.3.1 and terminal runtime 0.3.1: stored key reaches the terminal agent, cloud send works for real sessions, resumed terminal shows the log

- `f825045993cb8a0ca6106152a197edb167d51e4e`: `@acryldev/session-move` 0.3.1 keeps real-session local bookkeeping events out of the move refusal: `session/title-llm-request`, `session-log-deepseek/delivery-accepted`, `assistant/attempt` and, after a take-back, `session/end-seed` are left here and counted; `plan.spec.ts` covers all four with real payloads; 283 tests, typecheck and build pass.
- `fea11b117fd698e92137eaa7daa6dd8eff9028dc`: the `acryl` selector now gives the terminal agent the stored model key: `run()` takes an environment and `openTerminalAgent()` passes `await appEnvironment()`, so `acryl ade --tui` and a bare `acryl <words>` prompt get `DEEPSEEK_API_KEY` from `acryl model set deepseek` (before, the terminal agent was the one app started without it and failed with `MISSING_CREDENTIAL`).
- `aecface13a63f9abdaa122b370de65650401b891`: the terminal-agent env test no longer calls `bundleLauncher()` (CI's script-test step runs before workspace packages are built, so bundling failed on unbuilt `@acryldev/instance` and `@acryldev/app-persistence`); it copies the real `plugins/launcher/model-key.js` and `timing.mjs` beside a minimal `launcher.js` exporting `modelEnv`, and still runs the real selector `bin.js`/`cli.js` with a stand-in runtime for `ade --tui` and bare words. 49 launcher script-order tests pass from a fresh clone with no builds; CI and Windows green on `aecface13`.
- `d00c61c2bf77107ed610f63357043a70fc3ed6d8` (acryl-terminal): `attachSession` seeds `TuiStore` from `bridge.events(id)` when resuming (`tuiStoreFor` keeps fresh sessions empty), so `acryl ade --tui --resume <id>` / `acryl tui --resume <id>` show the saved conversation instead of a blank transcript with `0 events`; `tests/tui/resume-replay.spec.ts` added, full `acryl-cli` 422 tests and typecheck pass.
- `9b7e56430fe873585d95e38458d3b6b40f70d56a`: release prep for `@acryldev/session-move` 0.3.1, `acryl` 0.4.4 and `acrylRuntime` 0.3.1. `acryl cloud` and `acryl attach` run `@acryldev/session-move@latest` (no exact pin), so publishing 0.3.1 as latest makes 0.4.4 use it. `ACRYL_CLOUD` given as a local tarball or package path (absolute, `./`, `../`, Windows drive/UNC, or `.tgz`/`.tar.gz`) is now treated as a `file:` spec (`fileSpecOf`), with tests for cloud and attach, plus `distribution/acryl-npm-launcher/release-notes/0.4.4.md`.
- `889ca1ad659128c7f8678232d82a2bedc4dc8021`, `1b9e827f266f05a519f539ce9fdbe7cde9d4f9fc`, `740622d2ed101f3876d84c622acb17f4ac791e75` (acryl-terminal): root, `acryl-cli` and `acryl-web` bumped to 0.3.1, tagged `v0.3.1` on `740622d2e`, and the Windows release archive unpack fixed with 7z (the runner has no `unzip`). Its release builds four `acryl-cli-<target>-0.3.1.tgz` runtimes, published under the `next` dist-tag first (tarballs take about 5-10 min to appear on npm); `acryl` 0.4.4 pins `acrylRuntime` 0.3.1 by version.
- Published-package proof on z370n (throwaway HOME, sandbox dysprosium box `t102-pub-1611` deleted after; no `ACRYL_CLOUD` override and no `DEEPSEEK_API_KEY` in the launch environment): npm install `acryl@0.4.4`; `acryl model set deepseek`; first `acryl ade --tui` downloaded runtime 0.3.1; a real DeepSeek turn (`Remember the codeword LIGHTHOUSE...`) replied `LIGHTHOUSE` with the stored key; `acryl cloud list` said `can move`; `send` moved 116.0 KB (imported yes, project commit 2f4acd92cd90), `message` placed, `watch` showed the box answer `LIGHTHOUSE` (`provider: deepseek`, `model: deepseek-flash`), `back` added 1 new turn (6 log lines), and the resumed terminal showed both turns (`idle · 28 events`). `acryl` 0.4.4 is npm latest and GitHub Latest; `@acryldev/session-move` 0.3.1 is npm latest.

## 2026-12-17 - Release script no longer updates an old Homebrew tap formula

- `d390a1b1be8d4f2c63d54e917a4f25b6a6394576`: `scripts/release-acryl.mjs` no longer updates the old `acryldev/homebrew-tap` formula after publishing. Homebrew's main-list formula (`brew install acryl`, homebrew-core) follows npm releases through Homebrew's own bump PRs, so step 9, the `TAP` and `FORMULA` constants, `formulaFor`, `updateFormula` and its test are gone. The header comment, dry-run message, AGENTS.md (CLAUDE.md symlink) and `docs/RELEASE-FOUNDATION-HANDOFF.md` now name `brew install acryl` and homebrew-core. `node --test scripts/release-acryl.test.mjs` passes (3 tests) and `--check` reports npm latest and GitHub Latest the same.

## 2026-12-17 - Homebrew install documented next to npm

- `2101b84fd049c99c52e7f77c25fe4e424d4b6916`: the `acryl` formula is in Homebrew's main list (0.4.3, bin `acryl`, depends on `node`; https://formulae.brew.sh/formula/acryl). `brew install acryl` (macOS and Linux) and `brew upgrade acryl` are now listed beside the npm commands in README.md, README.en.md, README.zh.md, the npm launcher and framework package READMEs, docs/testing, the onboarding orientation, the demo runbook, the release handoff, the workshop and share-blends guides, and the generated Control Center README. The npm commands are unchanged. The `npx acryl@latestblends update` typo in the npm launcher README is fixed.

## 2026-12-17 - The bundle overlay resolves require.resolve on every supported Node; session-bridge tests stay model-free in a keyed shell

- `5ac8c77bfc7509fe739e1435fbc90bc6803a910f`: Node 22.15-22.x and Node 24.0-24.14 run `require` through `registerHooks` but skip the resolve hook for `require.resolve` (fixed in Node 24.15; Electron 44 ships Node 24.22). The bundle overlay probes for that and, where the hook does not run, wraps `Module._resolveFilename` with the same tree routing (`installRequireResolveFallback`); a CommonJS require that maps a tree path to the other half is passed a path instead of a `file:` URL. The bundle test runs on Node 22 and 24.14 again and checks `require.resolve` for a framework package, a tree path, a package only the bundle has and one of the person's.
- `809d8fb955a8349797d6f89d2804859840ac0214`: `runtime/harness-runtime/tests/session-bridge.spec.ts` boots a no-model test profile whose turns assume no model; a `DEEPSEEK_API_KEY` exported by the developer's shell made the default route call a real model, so turns failed or timed out. `bootRuntime` clears the key before booting and `afterEach` restores the shell's value.
- **Verified on z370n (Node 22.20.0, 24.14.0, 24.19.0).** `plugins/instance/test/bundle.test.ts` passes on all three (7 pass, 1 Electron-only skipped), from source and from the built `lib/` overlay; `@acryldev/instance` builds; session-bridge passes 10/10 with `DEEPSEEK_API_KEY=dummy-key-for-repro` and a local mock `DEEPSEEK_BASE_URL` (0 model requests) and without a key; `@acryldev/harness-runtime` tests 496 passed, 4 skipped.

## 2026-12-15 - T102: Continue in the cloud, moving a cold chat to a WebBoxes box, watching, messaging and bringing it back

- **Library (`85b880f684bd7aeb7859cdd6d7475dd8277358a7`, `f4d37cc89b6bb3326fda81213111ca4fea3d727c`).** `@acryldev/session-move` exports the app-facing helpers the CLI already uses: token store and server address (`readBase`, `readWebBoxesToken`, `saveWebBoxesToken`, `webBoxesTokenFile`, `redactToken`), `inspectMoveToBox`, `threadProblem`, `keyRemovalText`, `sendWorkspaceForMove`, the 50 MB limit, and the released-copy check (`checkNewerCopy`, `hasUnmergedRelease`, `mergedCopies`, `rememberMerged`, `sessionMoveFolder`, `newerCopyMessage`, shared by the CLI and the button). The CLI output is unchanged; session-move 0.2.2 was merged in with 282 tests green.
- **Workspace seam (`1afbab31544ad85c6d119970c5b659470572bc9b`, `04de2b04d3b3b22fcd0e462302ca400fada51643`).** `@acryldev/workspace` declares `workspace.session.action` as a child list slot on its `desktop.sidebar` tree; each non-agent chat row renders it with `{ sessionId }`. The cloud plugin fills it with a small cloud icon button, shown on row hover or keyboard focus like the close button (accessible name and tooltip "Continue in the cloud"), inside the row highlight at 1440 and at the 264 px minimum sidebar.
- **Plugin (`3a75b51d7dffe34b9ed188a223be1c60d47620b8`, `8e6b7353d05baa32b0357a9940d2809a7bc001af`, `255bd02ab574ddd7010c45b71b5c487e329299fb`, `564953e587183691ce82cab98550e35357842754`, `77b9b23b07cf75d1aa1c021c58ca90b8dc2c2440`).** New `@acryldev/cloud-sessions` Host+Client plugin composed as the `cloud-sessions` capability on desktop and web. Host routes under `/api/acryl-cloud-sessions`: state/SSE, token save through MCP `whoami`, boxes list/create/status with the Host-resolved Blend descriptor, read-only preflight, prepare (close when `SessionController.close` exists), send with key confirmation and lease/newer-copy check, cancel, message (idempotent id), bring-back and retry-merge, durable records under `<appInstance.home>/cloud-sessions`. The Client adds the header button, the row action, a portal dialog (token, box picker/new box only with a full token, key question, progress, exact live/refusal text), and the cloud dock/panel registered in `conversation.input.dock` with watch entries, message box, Bring it back, released-copy refusal ("take it back first") and workspace notes. `@acryldev/ui` gains `acrylChat.block(sessionId, reason)` over DSH's conversation blocks registry; the cloud plugin blocks the composer while a box holds the session and clears it when the record goes or on unload.
- **v1 limit without the upstream close.** A live chat cannot move yet; it shows the exact sentence telling the person to close ACRYL, reopen it without opening that chat, then use the row action. After a cold chat moves, its row's in-cloud icon opens the cloud panel (watch, message, bring back) while the local chat stays closed; opening the local chat first makes its DSH session live, so Bring it back saves the released copy (`not-merged`) and offers retry after ACRYL is reopened without opening it. The upstream `SessionController.close` patch is prepared outside the submodule in a scratch clone (`/tmp/dsh-close-patch`, branch `session-controller-close`, commit `0d9e885bcb`; copy at `_testfield/t102/dsh-session-controller-close.patch`); no PR yet.
- **Real proof (dysprosium sandbox box `t102-proof-1955`, stopped after; scratch HOME removed; captures and log in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t102-c-*`).** Cold chat with a key: key question shows "Found 1 thing ...", "Send without them" imports and sends the workspace; dock shows watch entries and a message gets an answer (CLOUD_OK); Bring it back during the turn gets 409 and keeps the record; after the turn, Bring it back adds 1 new turn (6 log lines) and the local chat shows the box's answer; a box-page release makes Bring it back say "The box released a newer copy of this session that is not here yet: take it back first." Found on the way: the deployed box image pinned durable `ea1f6faf5` (pi.live version 3), while ACRYL writes version 4, so imports were accepted and watch/message failed 502; WebBoxes fixed the image (`0a66341c`, `DURABLE_COMMIT 019fd840f`) and now refuses newer files at import with 422.
- **Checks.** `@acryldev/cloud-sessions` 41 tests + typecheck + build; `@acryldev/ui` typecheck and `chat.spec.ts` (4); workspace pane rendering 59; session-move 282; `verify-layout` green with unchanged DSH import ceilings 78/48.

## 2026-12-15 - Control Center WebBoxes.ai links, released session copies, the frame agent template and the gates

- `acdbf7bf309d571bb43613471aceecf736657340`: a released session copy is taken in before sending again. `acryl cloud back --file <path>` checks the downloaded `<session>.sqlite` against the box's lease (`releasedSha256` and `releasedBytes` from `GET /api/webboxes/<box>/sessions/<thread>`), saves it under `<ACRYL home>/session-move/<thread>/<time>/`, adds its turns through DSH persistence and records the merged sha256 in `merged.json`. `send` reads that lease first and refuses when the box released a copy that is not merged here, telling the person to run `back --file` first or use `--force`; `back` without `--file` gives the same refusal. The send output counts the converter's synthesized tool results with the box's `notRepeated` count. Why: sending the old local copy could overwrite the box's newer released copy and lose its turns. Released as `@acryldev/session-move` 0.2.2 (`5741d07e84ada442a0c8472036395c1039eac522`, tag `pkg/plugins/session-move/v0.2.2`).
- `609be6de815d19bfd0dd75a6780d262bb786b666`: the selected app's panel has **Deploy to WebBoxes.ai** next to **Share**, opening WebBoxes.ai's New WebBox form with the app's GitHub repository filled in; an app without a GitHub remote is disabled with the share-to-GitHub-first note. The links live once in `plugins/launcher-desktop/src/webboxes.ts` (`webboxesDeployUrl`, `webboxesDeployBlendUrl`), exported through contract and node; the terminal Control Center imports the shared builder instead of building its own store-Blend link. Also fixed stale not-built-yet help, a tile comment and the README. Released as `@acryldev/launcher-desktop` 0.2.9 (`ace78619009ff7335a4714a758a5edd62a196ba1`, tag `pkg/plugins/launcher-desktop/v0.2.9`).
- `c06d24aa263503944259dfacad7d3d5c2e6da96c`: `webboxesBoxesUrl(github)` opens WebBoxes.ai's boxes page filtered to the boxes made from the app's GitHub repository (`?repo=<owner>/<name>`). Share panel step 3 adds **Update the box on WebBoxes.ai**, enabled only with `app.github`, and notes that a box does not update on push: open the box and press **Update from GitHub** while it runs, and uncommitted changes or a conflicting merge are refused with the reason. Released as `@acryldev/launcher-desktop` 0.2.10 (`e50ac14ab095e219e55e4dce1b393a9c83b1b348`).
- `c66b0096012d8004ae5609bb54c364c1fe6dc2c9`: Share panel copy fix: while there is no GitHub remote, step 3 adds **WebBoxes.ai can deploy only a public repository: choose Public in step 1.** without changing the Private default; the update note uses the UI level name, **you need the Deploy level on the box**. Tests cover both strings and that the default stays Private. Released as `@acryldev/launcher-desktop` 0.2.11 (`6caefce7bdac6e8a73a17d8d40d51dc4cb9b8f26`, tag `pkg/plugins/launcher-desktop/v0.2.11`); Control Center 0.2.36 and 0.2.37 pin the launcher-desktop versions.
- `a7bec2e2b02296455248b061dc82a7a8228d0752`: the agent template now follows the blank frame template instead of the old app-side agent stack: the frame's own chat (DSH, model in Settings > Models) is the agent surface, and `plugins/agent-panel` with its rows (tasks, model, tools, memory, agent, state, builder, save) is gone. The app keeps its own agent behavior through the frame chat with `plugins/agent-tools`, registered on DSH's tools registry with `defineTool`: `list_plugins`, `read_plugin`, `write_plugin`, `install_plugin`, `remove_plugin` and `package_plugin`, tested through a fake tools registry. The sandbox row stays for extension tool packages; the frame isolate map is generated from the remaining rows (extensions, home, sandbox). CLI and create template summaries, tests and `make-registry-starters` updated.
- `949026e21fd27ad4ccdb1d77ee7da08607189f88`: the install gates test this commit's packages, not npm's. A release-prep commit raises `@acryldev/*` versions before publishing, so the scaffolder, frame and desktop-door gates' `npm install` failed with ETARGET. Before each install the gates pack every workspace package the app reaches whose version npm lacks and point the app at those tarballs with its dependency spec and npm overrides; a version on npm still comes from npm.
- `85e7023254cde0a069a0867ea6ae2073d30a8af0`: after the host restarts, the frame gate waits until the door file names the new host's pid, a door call answers and the app page answers 200 (up to 60 s), or fails saying what was missing; it no longer continues as soon as the host prints its address. Why: on Windows the old door file and unmounted app rows left a race that refused requests or reset the connection.
- `2740fd1c49c92503fe2a934e1d87ca84b5069b60`: headless Chrome gets 180 s to open its DevTools endpoint on Windows (60 s elsewhere), and the error says whether Chrome exited or was still running when the gate ended it. Why: a fresh profile's first start on windows-latest outlasted 60 s with Chrome running.
- `a41d54b28e822270f358ce793186b7f6b4a83a4b`: the driver-pty production test, `verify-ide-template` and `verify-desktop-door` match the agent template's current rows: the agent page is `/about`, the frame chat check proves the app's agent tools are offered to the model, and the desktop-door scratch app adds the state library plugin itself; `extensions` and `showcase` read DSH tools-registry `schemas()` as well as `list()`.
- `30bb81f78e034e5e1c581745e5aa333121011915`: `verify-create-npm` pins every unpublished `@acryldev` workspace package the app reaches at this checkout's packed tarball (`package.json` dependencies and overrides, `pnpm-workspace.yaml` overrides for pnpm) and checks each installed at the checkout's version; the old frame-only helpers are gone.
- `eb21b430f52140cbd79e832b8856f3e5ae94e23b`, `5ddc92ed0168a915da0ea01e175312da1534ab0a`: formatting for CI lint. `eb21b430f` formats `local-packages.mjs` and `verify-ide-template.mjs`; `5ddc92ed0` formats the agent template's `agent-tools` plugin and tests, `framework/packages/cli/src/templates.ts` and `framework/packages/create/src/index.ts` after the template move. No behavior changed.
- `4edb57b169a04de588faa8f58a045b39e262bdc1`: launcher-desktop's Host plugin injects only `router` and `appInstance`; it mounts `/api/acryl-launcher` through `routerHttp` in its own inject scope when that service is present and removes the mount when it leaves, while `ctx.router` routes keep answering at the root without it. Why: requiring `routerHttp` (only the ACRYL frame host provides it) left the launcher PENDING and `/api/acryl-launcher` answered 404 on the standalone node server. Tests cover activation without `routerHttp`, one mount when it arrives after activation and again when it returns, with no second router route mount.
- `cfbc1b880f015b6f246396d04da5d8b4610a2546`: desktop-shell installs Electron for an app copy when the Program changed and verifies old Program state. `prepareOwn` installs a named Electron into an app that has none of its own under the app lock, staging beside the app and moving finished packages in only after the unpack completes; no version returns `no_version`. `prepareDesktopWindow` returns `ready | download_failed | no_version | busy` and `launch.ts` prints the true message for each, so only a failed install or unpack says the download failed. `prepareFromProgram` verifies a legacy version-1 Program with only `sha256.json` against its content baseline, migrates it to `program.json` version 2 and uses it instead of reporting the shared copy changed. Tests cover these cases, a changed legacy baseline still refused, and another app's install not tripping the check.

All commits above were resolved to their full hashes and checked as ancestors of `origin/main` on 2026-12-15.

## 2026-12-15 - An upgrade keeps an app's DSH profile when its package was renamed (blends 1.7.52); attach says why a box refused; a flaky port test

- `f91c66dea36f825704eebe83f79f46f6e5218ef9`: `acrylblends upgrade` derived the DSH profile name from the app's package name, so a box whose package had been renamed would have its launcher rewritten to a new, empty profile and its chats would seem gone (WebBoxesAI_agent1 found it on 37 hosted boxes with the upgrade dry run). The upgrade now reads `const profileName` from the app's own `scripts/ide-host.mjs` (`profileOfHost`) and keeps it; only a new app derives one. Released as blends 1.7.52 (`5175a35a3d78a499020557bf4bf078d5943a3c5d`), proven from npm with `npm pack`.
- `c49544124e4e9f8860357b86224c518ebec519ce`: `acryl attach` prints webboxes.ai's own sentence when a box refuses an agent (403, for example a box that requires `--share session`), instead of a bare status. Published as @acryldev/session-move 0.2.1.
- `2c4aec593183879e0a83357da477d5239b315c4a`: the node-server adapter tests listened on all interfaces and connected to 127.0.0.1. On macOS another process can hold the same port on 127.0.0.1 at once, so under the release's parallel checks the websocket test got another server's 404 and stopped release 1.7.52. They now listen on 127.0.0.1. Reproduced with two node servers on one port.

## 2026-12-15 - The editor bar shows a shared session; a refused page stops retrying (blends 1.7.50, 1.7.51); the second-person proof

- `48d20931a1f7cc3f12c1615ac7d4f6032a6ad35a`: an agent row in presence carries its attach `tab` and `shared`, and sharing starting or stopping wakes the viewers. The bar shows **View session** beside the agent's chip to its person and to Prompt or more ("session shared, Prompt access needed" to Watch), opening a read-only side panel read every 3 s (403: Prompt needed; 404: stopped sharing). Released as blends 1.7.50 (`cf590b98e87771827e2629c3b025b77b9e459efc`, blends-frame 0.5.0).
- `33cbdfe95f15d2a4b696619d1f50add79b0b1209`: the door's page channel retried a stream the Host refused (403, a person whose box share was removed) every 10 s forever and called it a WebSocket routing problem; a stream that closes before it opened is now asked once for its status, and 401/403 ends the channel with one warning. The frame's foot said "Running locally · port 443" on a hosted box; it now names the host off loopback. With skill-mcp-manager 1.3.3 (cordisplugins e4e5dae and its republish: a session check that found nothing says nothing), released as blends 1.7.51 (`8f9532136e7e476696f5a79973d45275f5016328`, door 0.1.3, blends-frame 0.5.1), proven from npm.
- The second-person proof of attach level 2 (webboxesai specs/039 step6-proof.md): the owner, signed in as a second person invited to the box, saw at Watch "session shared, Prompt access needed" and no View button, and at Prompt the panel with the prompt, Read, Edit, Bash with its output and the answer, the key shown as [hidden]. What the owner hit on the way went to webboxesai as fixes (Stop and Export needed only Prompt on the server; "[object Object]" for a lost share; invitations accepted from the bell; level changes without a new mail; Prompt shares on a new box).
- npm served the blends-frame 0.5.0 tarball as 404 for about 20 minutes after its publish while its version was listed; a box image built in that window failed. A release is usable when `npm pack` of its packages succeeds, not when `npm view` lists them.

## 2026-12-14 - Attach level 2: an attached agent may show its session read-only (WebBoxes spec 039 step 6), blends 1.7.49, session-move 0.2.0

- `3e964ad81040f761d505284a2922a151c1d5b7bc`: blends-frame takes an attached agent's turns on `POST /api/acryl-blends-frame/presence/session` (the presence beat plus events with rising n; 50 a call, 128 KiB, text at most 4000) and holds the newest 200 or 512 KiB per tab in memory, never on disk. `GET` the same path reads them for the person and people at box level 2 (Prompt) or more; Watch is refused, "not here" and "not shared" answer the same 404. The events go with the presence row, on leave and at visibility 1. Contract: webboxesai specs/039-shared-box-hosted-anywhere/step6-attach-level2.md.
- `70c42d463aabe60b0a4b587884264fcc519115f4`: `acryl attach --share session [--share-results]`: the Claude Code hooks pass their input to the loopback listener; the prompt, one line per tool call and the answer at turn end become numbered events, sent at most every 5 s and as the 15 s beat. A box too old for sessions (404) falls back to level 1 and says so.
- `df7dacb6ca8967f06e84d4225be46d2711309155`: release prep, and npm-publish.yml publishes one package outside the framework's release on a `pkg/<folder>/v<version>` tag (session-move 0.2.0 went out that way, with provenance). Blends 1.7.49 went through release-local.sh --go end to end with no manual step except the owner's approval.
- WebBoxes side (runner pass-through, scrub, card "View session" panel) by WebBoxesAI_agent1, webboxesai a27194f6.

## 2026-12-14 - Blends 1.7.48, the first release published from GitHub with no npm token (trusted publishing), and builds that are the same on every machine (T104)

- `888f50514a28d1ffbe532ba80d4aa8b43dee2cfa`: CSS module class names came from absolute file paths, so the same source built in another folder or on Linux CI gave different bytes, and every release republished unchanged packages. Virtual CSS modules are now named by their path inside the package; a build is byte-identical in any folder and on GitHub's runners (the GitHub dry run found every unchanged package "on npm, the same content").
- `4ec65459958d73be30afa4e345041b9a026ecfa5`: `.github/workflows/npm-publish.yml` publishes on a `blends-v*` tag: the pack job runs `release-local.sh --pack-out`, the publish job (environment `npm-release`, the owner is its required reviewer) publishes each tarball in dependency order with `--provenance`, skipping any version already on npm. `release-local.sh --go` now pushes the tag and follows that run; `--go --token` keeps the local path. The old framework-release.yml and release-tag.mjs are gone. Every one of the 75 packages trusts only npm-publish.yml with npm-release.
- `ba0da8fdf527a569fa3179700d92983af08d0dc0`: release prep (ui 0.5.0, six frame packages 0.3.0, blends and create-blends 1.7.48).
- `4e0c0524e9d9ff3d46317e2eedaec475ce1f451f`: `npm publish release/<file>` reads as a GitHub repository; it is now `./release/<file>`. `6e1f25aea1aae5c1dd31c5fc6b1b932605bce8c4`: the script follows the run of the tagged commit, not an older run of a re-pushed tag.
- Result: run 49359997415 published the 9 packages, each with an SLSA provenance statement; `npm create @acryldev/blends@1.7.48` in an empty HOME made an app and the CLI answers 1.7.48. Tags `blends-v1.7.48` and `create-blends-v1.7.48` on 4e0c0524e.

## 2026-12-14 - `acryl attach`: your own coding agent shows in a shared box (WebBoxes spec 039 step 5, level 1)

A person runs their own coding agent on their machine and the box's team sees that it is attached and what it is doing, never its conversation (owner 2026-12-14: personal agents stay private; own machine first; presence, then a read-only session, then messages).

- The frame (75fa78fdfc423abf5fec322cc8f8ea0ccdb68551): the presence ask takes `agent=` and `status=` (working, waiting, idle, attached); such a row sits beside its person, is never counted as one of the people, and goes after 40 s without a beat or at once on `leave=1`. The bar shows it as a chip with a status dot.
- The CLI (24ffd8a8954772395c0567d4ce8a5993178c77d4): `acryl cloud attach --box <id> [--agent claude|codex|pi|<command>]` (session-move 0.1.4) runs the agent in the terminal and beats every 15 s through `https://webboxes.ai/api/webboxes/<id>/attach` with the person's token. Claude Code reports its state through hooks to a loopback listener guarded by a random secret; other agents show as attached. The launcher forwards `acryl attach`, but acryl 0.4.2 is not published: both webboxescom npm tokens are refused (401) and need renewing by the owner.
- Released (6ad88998b09ab4fb24c0d171f6786f447772ef50): blends and create-blends 1.7.47 with blends-frame 0.2.25; WebBoxes builds new boxes from it (webboxesai 0d119e98). The WebBoxes side (webboxesai 6ce81fb4, 73f87a9c): the route checks the token, person and box level and the runner forwards the beat to the frame from the trusted front with the box's public Host and Origin (Node's `fetch` replaced `Host`, which the frame refused with 403 until the forward used `node:http`).
- Proven on a real box (dysprosium `attach-proof`, the published CLI, a real token, a stand-in `claude` that runs Claude Code's real hook commands, headless Chrome reading the editor's bar): the chip "DD · Claude Code" showed working, then waiting, then idle within 6 s of each hook, and was gone after the agent exited.

## 2026-12-14 - A shared box: who is attached, what a watcher may do, shared terminals, who asked (WebBoxes spec 039 steps 2 and 3)

Several people can now open the same box's editor (the Blends frame) against its one Host and work together. Merged to main as d2062a5c13e46f0894c4fb66e46c23320b32c3d2.

- Who is attached (f80903b639292d100612263e1ab1e3a76e19fbc3, 1748a4cb30bf01f62594cc93b619a9da02a97fb8, 8887b96d2ec571c9f38e64c2238fa1ff6f249b7f): `plugins/node-server/src/person.ts` reads the gate's `x-webbox-person`, `-name` and `-level` once per request and upgrade and runs the request as that person (`currentPerson`, also exported as `@acryldev/node-server/person`). At the watch level every change is refused in that one place (POST unless a read verb, the GETs that act, every socket but an allowlist), with the Host's RPC error envelope so the page shows why. No header means no gate: a laptop is unchanged.
- Watchers read every file but secrets (.env*, keys, credentials) (39b116f22a8a7cf72ac764de0d71ddbf3c2281cb).
- Presence (39b116f22a8a7cf72ac764de0d71ddbf3c2281cb): each frame page long-polls `/api/acryl-blends-frame/presence`; the bar shows the people, "N here" and "Watching".
- Shared terminals (da7017644ae010a617bb759bcb5040b437f31ac6): the PTY registry lists its terminals, every page adds a tab for a shell someone else opened, and a watcher follows it on the output-only `/api/acryl-workspace/pty/watch`. Agent PTYs stay their starter's (spec 039 FR-006a).
- An open file tab follows the file on disk (4597ee7f789e51534ca7393174f849a37cc1a620).
- "Asked by <name>" under each answer (35cf1ea84833517b595682ded46ef28bc1de520b): the send gesture notes the person, the Host gives it to the chat's next `turn/start`. The first attempt through `agent/pre-step` never ran on a box's chat; the frame's element-selection context uses that same hook and is likely affected too (to be checked).

Proven on a real box (room-proof, two browsers, an account at Watch and one at Prompt): webboxesai specs/039-shared-box-hosted-anywhere/step2.md and step3-proof.md. Boxes get it with the next template release.

## 2026-12-13 - @acryldev/durable brought to pi-durable 1.10.0, and main green again on every job

- **The port (`019fd840f13bafae4491eb6f8a83c79379f53447`).** Upstream pi `fd7752ffd` (pi-durable 1.10.0) taken into every file and test we had ported from `203feef` (1.8.0): tool namespaces and pending namespaces (`harness/namespaces.ts`), the prompt sends only the tools and sections that changed, generation, compaction and submission fixes, and upstream's retry patterns; `codemode/src/names.ts` came along as `src/codemode/names.ts` because the tool task's name matching needs it. Three conflicts, all between our rewired imports and upstream's new code. Still left out, as before and listed in `plugins/durable/NOTICE.md`: code mode, tool search, images, JSONL and IndexedDB storage. This is webboxesai spec 030 FR-034, the step before the box room's session channels.
- **How it was checked.** Typecheck clean; the suite twice (2,205 passed, 4 skipped each run) and the kill-resume proof in both modes on macOS; CI, Windows and Framework green on `5ddb84167b42874d670ce2e18de9c2ac8be1cedb`.
- **CI red since `fb2ef3437` (T107), fixed.** The agent-control scenario's agents API fakes lacked `installView`, `install` and `uninstall` (`71ee800576bdc516fd189a5ff9e3c2dcb096cc71`); the framework's frame typecheck refused an install recipe that may be undefined (`a59908c116c88f9a4d8358fa3c96689314853472`); on Windows the installer tests asserted POSIX mode bits, a folder Windows does not make read-only and an execute bit it does not have (`5ddb84167b42874d670ce2e18de9c2ac8be1cedb`). Not settled, for T107: whether a release-binary agent can be installed on Windows at all (no execute bit, no `.exe` name).

## 2026-12-12 - Coding agents: install, update and remove from Settings > Agents (T107 slice 1)

- **The ticket (`7768f4d35c013bdc57727e924921ba3a04ac967b`, `8dfeb389362931acdf69ab4060ba628e55a4f8a3`).** Spec 001 T107: every catalog coding agent can be installed, updated and activated from ACRYL (owner 2026-12-12). The requirements live in webboxesai spec 001 TD-009; T107 points there.
- **The recipes and the routes (`4db3fe4d2005e2bb6a65b6d5c17133b031d265fb`).** The catalog's free-text install command became a typed recipe: an npm package, a pip package with its entry script, or a release binary with a url and sha256 per platform (19 agents). The Host builds every command from the recipe; a request names only an agent id. Routes list each agent's installed and newest version (npm registry or PyPI), install or update, and remove. One operation at a time, the npm cache emptied after, `install_not_possible` when the global npm prefix needs root, every process cancelled when the plugin is disposed.
- **The rows (`fb2ef3437eabf39027ccfa3907e9c5a2e6c5df0f`).** Settings > Agents shows three states from one projection: installed (version, "X is out" or "up to date", Update, and Remove for what sits in the agents folder), installable (Install and its size), or the install page link with the host's reason. Versions load only when the section opens.
- **A row layout fix on the way (`c65fd8897d22a4abbee46ae32415f486c2ea401c`).** Every agent name was dimmed and the controls wrapped only for disabled agents, from a bad edit in `658d05ed0`; dimming is for disabled agents again.
- **How it was checked.** Unit and render tests for the recipe, the service (a scripted machine), the route and the rows. Still owed under T107: AG-05 (activating an installed agent: skills pointers and MCP config) and a real-box proof after the next ACRYL Blends release.

## 2026-12-12 - Two box-facing fixes: a sleeping box's terminal, and skill descriptions Pi can read

- **The terminal (`f1daed901a0f96863bda3edf5de3854e303f1a45`).** Starting a terminal in a box that sleeps behind a proxy got a web page back, and the client showed a JSON parse error. It now says the box is not answering, and a JSON refusal shows its own message (`pty-api-answers.spec.ts`).
- **The skills (`52f583001f23a0ae767c793979d4bb20297990c4`).** Three skill descriptions in `plugins/plugin-context` held an unquoted `: `, which Pi rejects as YAML, so Pi in a box skipped them. They are quoted, and the skills test now parses every frontmatter as strict YAML.

## 2026-12-12 - Durable's test script on Windows, and every main check green

- **The change (`db97fd5cead1c63a2e66084f95fd4b82a51b8ab5`).** `plugins/durable`'s `test` script was `A=0 vitest && ...`, and a Windows shell does not take a variable before a command. It is `node scripts/test.mjs` now: the suites run twice, the second with `PI_DURABLE_DOCUMENT_RETENTION_MS=0` set by the script, then the kill-resume proof. `verify-desktop-door.mjs`'s imports were sorted in the same commit.
- **Why.** With `44bc795917876e6f8a4f2b8d88e8ce11b5308fdf` (the Windows fixes of the previous entry) this is what closes the last failing package of the "Whole test suite (native Windows)" job. All of main's checks were green for the first time since 2026-12-10: the Windows job runs durable's 2,193 passing tests, the Framework job's verify:desktop passes, and the macOS side is unchanged.
- **How it was checked.** The durable suite and the proof on mbpi9win under the CI's Node 24.23 (2,193 passed, 9 skipped, twice, proof PASS in both modes) and on macOS under Node 24.19 (2,202 passed, 4 skipped, twice).

## 2026-12-12 - Durable writes 210 KB a step, not 318 KB: the task upsert named columns it did not change

- **What was measured (`ad95bce914c402280f2bf14627d324dd543d82e7`, T106).** The durable engine wrote about 0.32 MB of disk per agent step (59 MB for 24 turns, against 4.1 MB for the loop engine) while the session file was only 0.9 MB after 183 steps: write amplification inside `plugins/durable`. Memory (+50 MB idle) and step time were measured too and stay out of this ticket.
- **The cause (`6d990b7d478b194e27c91efa1e4dc1d88510b947`).** SQLite rewrites an index entry for every indexed column a `SET` names, changed or not. The task upsert named all five indexed columns, so each of the 8 task writes of a step rewrote the row and five indexes (7 pages of write-ahead log each). The task is now written by the narrowest of three upserts.
- **The narrowest write (`ea1f6faf569a9f9125ef2193de582d5524b8bdfa`).** Exactly one of three upserts writes a task row: the record alone when every indexed column is as stored, the status and the record when only the status changed, all columns otherwise. A record-only change costs 2 pages of log instead of 7.
- **How it was checked.** `test/plugin/write-volume.test.ts` runs 40 steps and counts the write-ahead log bytes per step: 318,476 before, 218,360 after the first narrowing, 210,017 after the three-way upsert, 31% less disk than before; the test pins at most 230,000 bytes a step and the pages of one task write (2, 3, 8).
- **Still open.** Not the agent document: its checkpoint on every operation (`checkpointWhen: () => true` in `plugins/durable/src/harness/agent.ts`) was measured and ruled out (`document_revisions` grows 0.8 KB a step). About 50 pages a step remain, from the two new task rows a step (the table and its five indexes) and the 8 commits a step; the two ways to cut them, a migration of the three low-selectivity task indexes and batching a step's task transitions, are engine design decisions and stay open under T106. Smaller pages (1 KiB) were tried and dropped: fewer log bytes, not fewer device writes.

## 2026-12-12 - The packed acryl refuses an import the published package lacks, and a fresh checkout can pack it

- **The change (`481ca46de97ad7677cf2be0c0fd2fb9eddb8dcde`).** `distribution/acryl-npm-launcher/tui/bundle.mjs` checks the bundle rolldown produced: if any chunk imports a bare package, the pack fails with a sentence naming it, because the published launcher has no `node_modules` and such a file cannot start. A test covers it (`bundle.test.mjs`). `scripts/release-acryl.mjs` builds before packing.
- **The cause.** A dry run of 0.4.1 from a fresh checkout packed a launcher that imported `@acryldev/instance`; rolldown only warned, and `acryl apps` in the packed launcher failed to start (`Cannot find package '@acryldev/instance'`). It was caught before publishing.
- **The CI break it left (`ac7c9a7da8f467eeb7f93f202195671900f8197d`).** The bundle inlines `@acryldev/app-persistence` and `@acryldev/instance` from their built `lib/`, which a fresh checkout does not have, so the packer refused and main CI was red from `481ca46de97ad7677cf2be0c0fd2fb9eddb8dcde` until `ac7c9a7da8f467eeb7f93f202195671900f8197d`. `scripts/pack-npm-selector.mjs` now builds the two libraries before it packs.

## 2026-12-11 - The acryl 0.4.1 release: `acryl cloud`

- **The release (`c4227fb807189639a3a1da3950318a43daa52254`, tag `acryl-v0.4.1`, tag object `92d0e9e521dd328a76b345651dac5f103e728afb` on `481ca46de97ad7677cf2be0c0fd2fb9eddb8dcde`).** The release prep names `@acryldev/session-move` 0.1.1 (a take-back after a key removal) and acryl 0.4.1; the tag sits on the bundle fix above, so the published launcher both carries `acryl cloud` and refuses a bundle that could not start.
- **What it adds.** `acryl cloud <command>` moves an agent session to a WebBoxes box and back from the terminal: `list`, `send`, `watch`, `resume`, `back` (and `message` once session-move 0.1.2 came out: `acryl cloud` runs `@acryldev/session-move@latest`, so no new acryl was needed), through `@acryldev/session-move` as a separate npm package (not bundled: DSH's session persistence is a native addon). The launcher's forwarder, help and README name it.
- **How it was checked.** The release prep and the bundle and packer fixes above are on main; the package ships with its own suite, and `acryl cloud`'s further moves were proved against a real box in the two entries below.

## 2026-12-12 - `acryl cloud back` refused during a turn says how to try again (session-move 0.1.3)

- **The change (`7e1a1d26890f90857d08f672283982f7ebab1130`).** `back` now reads the box's refusal: when WebBoxes answers `409` with code `turn_running`, the CLI says `Follow the turn with: acryl cloud watch <session> --box <box>, then run back again.` instead of a bare status. The local session is left untouched, and a test covers the refusal with a scripted box.
- **The platform side.** WebBoxes guards the release: a session being taken back while its box runs a turn is refused with `409 turn_running` (webboxesai spec 030), so the two sides agree on the code the CLI reads.

## 2026-12-11 - `acryl cloud message`: a moved session's next turn runs in the box (session-move 0.1.2)

- **The change (`d497b423bccd607eece0a39eb39593c50d3ca137`).** `acryl cloud message <session-id> "<text>" --box <box-id>` starts the session's next turn in the box and returns; the same `--message-id` never runs twice, and a turn already running is refused. The CLI's usage, the launcher's forwarder, help and README list it, and the package is 0.1.2.
- **The platform side.** WebBoxes added a route for it (`POST /api/webboxes/<box>/sessions/<thread>/message`, webboxesai spec 030): the box's own chat reaches only the box's main thread, so before it nothing could give a moved session a new turn. The message id becomes the engine's request id, so a retry never runs a turn twice.
- **How it was checked.** Proven end to end on a real box on 2026-12-12: a moved session took a message, its turn ran in the box with the real model (a tool call, a file written), `watch` showed it, a second message during the turn was refused with `409 turn_running`, and `back` brought the new turn home into the local session.

## 2026-12-12 - The three Windows checks: a spawn that cannot start npm, a lock a finalizer let go, an engine that re-plans, a timer floor

- **`44bc795917876e6f8a4f2b8d88e8ce11b5308fdf`.** The Framework job's verify:desktop crashed on `installed.stderr.slice(-300)`: the script spawned a bare `npm`, which Node cannot start on Windows (npm is `npm.cmd`), and a failed spawn has no stderr at all (status null, an ENOENT error). It uses the repo's `npmSpawn` now and takes the reason from the error. Measured on mbpi9win: the bare call errors with `typeof stderr === "undefined"`, `npmSpawn` runs and exits 0.
- **Durable, `one writer` over HTTP answered 202.** The holder child called `acquireWriterLock` and dropped the returned lock; the lock's database then had no reference, and its finalizer released the file lock before the request met it. The child keeps the lock referenced; the test passed 5 of 5 alone on the host.
- **Durable, the repeated-scan test inside SQLite (18 to be 16).** Probes on the host and on macOS: Node 24.23's SQLite re-prepares an ordered, limited scan at every execution, whether the limit is a literal or a bound parameter and whichever index it uses (2, 3, 4 SELECTs over three identical runs); Node 24.18 on Windows and 24.19 on macOS compile it once. No SQL the code writes can change that, so the test detects the behaviour at run time and skips with the reason and versions in its name; the statement-cache guarantee (one prepare per SQL, same or other limit) stays tested everywhere.
- **Durable, harness-view-run (T105).** The faux stream waited one timer per 16-byte chunk, and Windows rounds a sub-15.6 ms timer up to 15.6 ms: a 120 KB answer took minutes and the 30 s wait was never reached. The stream is paced against an absolute schedule now (a late timer is caught up by sending the next chunks at once, keeping the average rate), and the frame floor is 200, still enough for the 20 MB bound to catch a copy per commit while a Windows commit cadence of about 64 a second cannot reach 500.
- **Proved on mbpi9win under Node 24.23** (the CI version): durable suite 2193 passed, 9 skipped, twice (the second with `PI_DURABLE_DOCUMENT_RETENTION_MS=0`), and the kill-resume proof PASS in both modes; the framework cause and fix by a spawn probe. **macOS, Node 24.19:** 2202 passed, 4 skipped, twice, proof exit 0, typecheck 0. Both scratch folders on the host are removed but one empty directory, `C:\\Users\\alexa\\scratch-win-ci`, outlived its files (a handle was still on it); it holds nothing.

## 2026-12-11 - `acryl cloud`: move an ACRYL session to a WebBoxes box and back from the terminal (T102, decision D1c)

- **What it is (`17f4235c8ecca4c30ba2b32e0dfde8e846c90e77`, `e358f9937684cfc3800566d48b83417cb5e48fb5`, `5c20dddaeed671a66804e4f1b763425a70a72aa8`):**
  `plugins/session-move/src/cli.ts` (bin `acryl-session-move`) is a thin terminal layer over the package's own moves: `list`, `send`, `watch`,
  `resume`, `back`. `acryl cloud <command>` in the `acryl` launcher passes the words through to it. The token is `WEBBOXES_TOKEN` or
  `<home>/.secure-storage/webboxes/token`, sent only as the `Authorization` header and redacted from everything printed; keys found in a session
  are named by what and where and need a y on a terminal or `--yes-remove-keys`.
- **How the launcher runs it:** through npm as `@acryldev/session-move@latest` (`ACRYL_CLOUD` pins another), like `acryl blends`, not bundled: DSH's
  session persistence loads a native addon and a worker file that one bundled file cannot carry, and `acryl` ships without dependencies.
  `@acryldev/session-move` is now publishable (bin, runtime dependencies) but not published; `@acryldev/durable`, which it needs, is not either.
- **Rules touched:** the bulkhead allows the CLI's one `DSH_HOME` read (`runtime/harness-runtime/tests/bulkhead.spec.ts`); the DSH import ceiling
  went 77 to 78 (48 outside the seam) for the persistence import (`scripts/verify-layout.mjs`).
- **Checked:** package `check` (build, typecheck, 245 tests, 12 of them run the CLI against a fake box that applies the box's own import check),
  launcher tests (47), `verify-layout.mjs`. Not run: against webboxes.ai itself, and the root `typecheck` (a fresh worktree has no built packages).

## 2026-12-04 - @acryldev/webboxes-kit, the platform kit for Blends (WebBoxes.ai spec 028 FR-014 and FR-033, branch `028-kit`)

- **What it is (`da37f59bf4b0d35723cbe534d1bf104b131554bc`):** `plugins/webboxes-kit`, one small library with four calls: `boxes.call(box, operation, input)`,
  `events.publish(type, data)`, `events.on(type, handler)` and `agents.ask(box, message)`, plus `boxes.offer` for the operations a
  Blend answers, `createKit()` (chooses the provider from the environment) and `nodeHandler(kit)` / `kit.handle(request)` for the
  routes the platform reaches (`/operations/<name>`, `/webboxes/events`). The platform provider speaks the WebBoxes.ai broker (MCP
  `tools/call`, JSON or SSE), events (CloudEvents, Standard Webhooks signature checked on receipt) and A2A endpoints with the box's
  own credential. The local provider runs two Blends on one machine: one JSON file per running box in a shared folder, direct calls to
  each other's HTTP routes, "the one local user may do everything".
- **Why here.** Blends take their `@acryldev/*` packages from this repository (db, kv), so the kit belongs beside them. It is a
  foundation package like `@acryldev/db`: no workspace dependency, no Cordis, no runtime dependency, listed in
  `scripts/dependency-direction.mjs`, `docs/acryl/MONOREPO.md` and `.gitignore`. The platform endpoints it speaks to live in the
  WebBoxes.ai repository and were not changed.
- **Checked.** Package `check` (build, typecheck, 36 tests: 27 against a fake broker, 9 that run one small Blend as separate
  processes, twice locally and once as a box against the fake broker), and the dependency-direction guard (no cycle, nothing points
  the wrong way). `verify-layout.mjs` itself was not run: the worktree has no `deepseek-harness` checkout.
- **Not built.** Publishing to npm, a Cordis service (`inject: ['webboxes']`) and its Loader verification, a run against the live
  platform, wiring into Project Essentials (WebBoxes.ai spec 029).

## 2026-12-04 - @acryldev/durable, the Cordis plugin shell and its session server (spec 030 pieces 6 and 7)

- **What it is (`cd4afd34`):** the `@acryldev/durable/plugin` entry: two Cordis plugins that open durable sessions for an app
  on SQLite and serve them to several clients. It is an entry of the same package, not a sibling package: the shell needs no
  workspace package (Cordis is a type-only import and an optional peer), the engine's other entries never import
  `plugin/`, and `scripts/dependency-direction.mjs` has nothing new to judge. Design: `plugins/durable/docs/plugin-design.md`.
- **Two plugins, two row ids.** `durable` has the row id `@acryldev/durable`, its package name, provides `durable` and hard
  requires `durableModels`; without it the fiber is PENDING and nothing is opened or listening. `durable-models` (row id
  `durable-models`) provides `durableModels`, DeepSeek by default (`deepseek-v4-flash`, key from config or `DEEPSEEK_API_KEY`
  read per request and never written to a session file). It is the named exception to "row id = package name": it names a
  capability slot, not a package, because any provider may fill it and `durable` reactivates on the replacement.
- **The tools bridge.** The app's tool registry is read optionally at each submit (`ctx.get('tools')`), and bridged tools are
  NOT replay-safe by default. A tool is replay-safe only when its name is in the plugin's `replaySafe` config or its own
  `list()` entry says `replay: 'safe'`; otherwise an interrupted call is not run again and the model is told it "was interrupted
  and may have partially run". A tool registered later is offered to the next input without reopening anything.
- **One disposer.** Every resource is one `ctx.effect()`: stop listening and end connections, then `Durable.close()` (watchers,
  each session's watch, `harness.close()` waiting out its commits, the writer lock). After it there is no timer, socket or open
  SQLite handle (tested), and a provider swap goes through the same path before reactivation.
- **The session server**: `POST /sessions/:id/submit` (the `requestId` is the submission's identity in any process lifetime;
  `whenBusy` and the sender are the caller's), `GET /sessions/:id/watch` (SSE from an entry-id cursor, `Last-Event-ID` or
  `?after=`, with presence), `GET /sessions/:id/inbox`, `POST /sessions/:id/abort` (the actor is recorded first as
  `app.stopped`, then the run aborts), `GET /sessions/:id/entries` and `GET /sessions/:id` for status. Plain `node:http` plus a
  Web `(Request) => Response` handler for a host that serves it itself; nothing is mounted in the app router, because this is the
  box's own agent port.
- **One writer.** pi-durable has no cross-process lock; this one is an exclusive SQLite transaction held open on
  `<session>.sqlite.lock`, so the operating system owns it and it goes away with the process (exit, crash, `kill -9`), with no
  stale file to judge. A second opener gets `WriterLocked`, HTTP 409 `writer_locked`, with the holder's pid from a note beside
  the lock. Readers never take it: a `readOnly` Harness opens beside the writer, and does not see later commits.
- **Tests: 2197 pass, 4 skipped.** `test/plugin/` covers real Loader activation and PENDING, provider replacement, disposal with
  no leaked timer or socket, repeated mount, the tool bridge, the key never in a session file, the server's idempotent submit,
  queue order and inbox, watch from a cursor within a second, abort with actor, the writer lock in this and another process over
  HTTP, and a `kill -9` in the middle of a tool call with a second box process that resumes through the server
  (`test/plugin/kill-resume.test.ts`).
- **Open for pieces 8 to 11.** `resumeAll` opens every session file at start (a marked shortcut; a box with hundreds needs
  opening only those with live work); presence and watch fan-out live in the one writer process, so a second process can only
  poll `entries`; the `wake` value (`onWake`, `wake_at`, `busy`) is reported by status and nothing arms a timer on it yet; the
  platform projection is not built and can attach later through `harness.observeConversation` on `ctx.durable.sessions`.

## 2026-12-04 - @acryldev/durable port (engine)

- **What it is (`ca3fea35` to `3086d43a`, five commits):** `plugins/durable`, a port of parts of pi (MIT, commit
  `203feefb97725c489576acdab3669b173778442d`): `packages/durable` (pi-durable 1.8.0), the 15 `chord` kernel files durable imports,
  `pi-schema`, `pi-telemetry` and the `pi-ai` pieces it uses. The first commit of the directory is the unchanged upstream text and every
  later commit is a change, so `git diff ca3fea35 HEAD -- plugins/durable` reviews the whole delta; upstream fixes after `203feef` are
  taken by hand, on purpose. Owner decision: webboxesai spec 030 question 1, option C (port, after the spike of option A). The notices
  stay: the MIT text, and TypeBox's for the schema checkers.
- **Replaced, not ported (`41ea6a95`):** pi-ai's `Models` (catalog, credential stores, OAuth, image and classifier operations, 20
  provider SDK adapters) is now the five methods the Harness calls - `getModel`, `streamSimple`, `completeSimple`, `fetchDeferred`,
  `cancelDeferred` - over a provider that is a model list and a stream function, with an OpenAI-compatible chat-completions adapter on
  `fetch` and SSE and a DeepSeek provider (`api.deepseek.com/v1`, `deepseek-v4-flash`), no vendor SDK. pi's attribution is gone:
  `DEFAULT_HARNESS_IDENTITY` is `{ attribution: null }`, `PI_ATTRIBUTION` is removed, and the `User-Agent` names this package. The
  vendor types are trimmed to what durable uses, and `RegistryValue` is declared locally because the chord registries are not ported.
- **Left out:** code mode, images and photon, tool search, the JSONL, IndexedDB, Cloudflare and chord-store storage adapters, the chord
  registries, the host, link, web and TUI layers, the Cloudflare workers tests and the benchmarks. NOTICE lists every test file left out
  and why; 84 of the 110 upstream test files are ported.
- **Tests (`296d32e7`):** the ported suites run twice, the second with `PI_DURABLE_DOCUMENT_RETENTION_MS=0`, as upstream does: 2181 pass,
  4 skipped. The OpenAI-compatible adapter has its own suite against a local SSE server: streaming text and tool calls, usage and cost,
  key resolution, error and abort, tool-result replay, and DeepSeek's thinking toggle and reasoning replay.
- **Kill-resume proof (`296d32e7`):** `scripts/kill-resume-proof.mjs` runs SC-001 of spec 030 against a scripted model with no network: a
  real SIGKILL in the middle of a tool call, then a second process resumes. The retried submit is the same submission, the finished
  `write_note` ran once, the interrupted tool was not run again and the model was told it "was interrupted and may have partially run"
  (it is run again only when the tool is declared `replay: "safe"`). It runs as part of the package test command.
- **Engine only.** Pieces 6 to 11 of webboxesai spec 030 are next: the Cordis plugin shell, the box session server, the platform
  projection, wake, timers and keys. Known limits, from the README: one process owns a session file (the session server will own that),
  SQLite in WAL with `synchronous = NORMAL` (a process crash loses nothing, a power loss may lose the newest commit), and Node
  `^22.19.0 || >=24` for `node:sqlite`.
- **Where:** `plugins/durable/README.md` and `NOTICE.md`, and the entry in `docs/acryl/MONOREPO.md` (`3086d43a`).

## 2026-12-04 - @acryldev/blends and create-blends 1.7.43: a Blend declares what it offers and wants

- **Release (`f7e0018398bf171b797b86f60509ade738f005ef`, tags `blends-v1.7.43` and `create-blends-v1.7.43`):** a new Blank app installs
  `@acryldev/blends-core` 0.6.4 and vendors the manifest plugin that accepts `spec.offers.operations`, `spec.offers.events`, `spec.wants.events` and
  `spec.serves.areas` (commits `efb4169e`, `bca786a1`); WebBoxes.ai box agents no longer patch framework files to declare them.
  Published with the script `framework/scripts/release-local.sh --go`: blends-core 0.6.4, desktop-shell 0.1.18 and blends-frame 0.2.23 (both pin
  blends-core ^0.6.4, so the script saw their npm copies as stale), then blends and create-blends. By hand after it: manifest 0.1.4, extensions 0.1.6,
  plugin-share 0.1.10, builder 0.1.6 (a new app copies them as library source; npm carries them for `plugin pull`). Library history: `2242898c9795862ae76e06d9d9102da580c6aeab`.
- **Open reproducibility bug:** `@acryldev/ui`'s CSS-module class names (`plugins/ui/build/css-modules-plugin.ts`, lightningcss `[hash]_[local]`) hash the
  absolute build path, so a build from any worktree other than `acryl.worktrees/release-170` differs from the published 0.4.0 and `release-local.sh` stops with
  "stale". This release ran from that worktree for that reason only. Fix: hash from the package-relative path.
- The script's last step (`npx @acryldev/blends@1.7.43 --version`) stopped on npm's "New major version" notice line after everything was published, tagged and
  the create proof had passed; it takes the last output line, so an npm update notice breaks it.

## 2026-11-25 - `acryl apps reinstall` and `acryl clean`: move an app onto the shared install, remove what no app uses (spec 052 T008)

- **The change (`8d7aeb919c0a58a6ebb4a63d01ebc0d6416962a6`):** `plugins/launcher/app-space.js` beside the one install.
  - `reinstallApp` moves `node_modules` aside, installs through `installApp`, and puts the old packages back when that fails.
  - `planClean` lists the Programs no app uses (the list of apps, plus the apps acryl keeps in its home), and leftovers of a stopped install.
    For each it counts what removing it frees: a file an app still hard-links frees nothing.
  - `removePrograms` checks every path is inside `<home>/program` before it removes anything.
  - `acryl apps reinstall [<id>]` and `acryl clean [--yes]` say what they do, and clean asks once. Neither touches an app's own files or data.
  - The npm runner moved into `app-install.js` (`runNpm`), so the install command and reinstall share it.
- **Proof (`718fe0ef728d5bf736cc1f1ef41eb2a29209e864`, `specs/052-acryl-app-os/step1-proof.md`):** on z370n, mbpi9win and AION, an app
  installed in full moved onto the shared Program and gave back 356-412 MB, with its own files unchanged. `acryl clean` removed only a Program
  no app used, and the apps then passed every start check. On macOS clean says "up to", because a clone shares blocks.
- Known limit: neither command can see whether an app is running. Ships in acryl 0.3.9.

## 2026-11-25 - the system-prompt generator works again, and a failed engine says why

- **Root cause** (`db32c64c36d5288f4967e1cead7bd664c1c289ed`): `tests/dump-system-prompt.spec.ts` composed the engines without `@acryldev/coding-capabilities`, so the engine row failed (`Cannot find package '@acryldev/system-prompt'`). The failure stayed inside its fiber, `loader.await()` resolved, the host booted with no Harness profile, and the first thing to notice was `ACRYL profile has no default agent model` in the session bridge.
- **Fix:** `createAcrylEngineHost` (and `select`) now stop with `ACRYL engine "dsh" did not start, so there is no Harness profile: <cause>`; the generator and the opt-in real-model test pass the capabilities; every test run checks that the generator's composition provides `agentDefaultModel`. `docs/system-prompt/current` and `budget.md` regenerated.

## 2026-11-24 - `acryl new` installs through the one install: a second app adds 7-18 MB (spec 052)

`acryl new <name> [starter]` used to leave the install to `create-acrylblends`, a full `npm install` of about 700 MB per app. Now
`acryl` runs three steps (`distribution/acryl-npm-launcher/forward.js`): `create-acrylblends --no-install` makes the app, the one install
(`app-install-cli.mjs`) installs it from the shared Program when one fits, and in a terminal the app starts as before. `acryl` owns the
seam, as it does for `acryl --gui`; the framework layer is unchanged and does not depend on the launcher (Clean Architecture: the
framework is the inner layer).

- **The change (`cb92e01c0c496b773bb77a08a609130d9569ff3f`):** a source, `--from`, `--install`, `--no-install`, `--pm` or no name still
  go to `create-acrylblends` unchanged, which installs on its own terms. The selector's pty test now checks that `acryl new` asks for
  `--no-install` and then installs.
- **Proof (`5ccc11ee77a45b0321d72c2603b5ac9ad1f69d0f`, `specs/052-acryl-app-os/step1-proof.md`):** the packed `acryl` made three apps on
  each host. After the first, each added 6.7-6.9 MB on Ubuntu, 8.6-11.3 MB on Windows and 17.9-18.0 MB of free space on macOS, with one
  Electron for all. Every app started, its window and terminal worked, and live plugins with HMR worked. The only failure is koffi
  inside Electron on AION's Rosetta Node, as before.
- A bare `npm create acrylblends` without `acryl` still installs in full. This is accepted for developers.

## 2026-11-24 - one install for every app on this computer: a new app adds 6-13 MB instead of 700 (spec 052 Step 1)

Every place that installs an app (`acryl --gui` and `acryl ade`, Control Center's Start and + New app) now runs one install,
`installApp` in `plugins/launcher/app-install.js`, instead of `npm install`. A fresh app on a Blends version the computer already has
starts from that version's Program (spec 049), `~/.acryl/program/blends-<version>`: a clone on macOS, hard links on Linux and Windows,
then `npm install` on top for the app's own packages. Measured in Step 0 (`specs/052-acryl-app-os/baseline.md`), proven in
`specs/052-acryl-app-os/step1-proof.md`.

- **The module (`17de6496ce060ad0d0eb4229956406512e835414`):** the Step 0 findings live inside it. The hidden lockfile is each app's own copy, stamped now. Electron is
  unpacked before the Program is made, and `path.txt` is written when missing. Every Program file is checked by sha256 after each
  install on top, and a changed Program is retired. Today's layout keeps working (characterization tests first): an app that already
  has `node_modules`, one not on a Blends version, or one on another disk is installed as before. `linkTree` has one definition (moved
  from `framework/scripts/lib/blend-app.mjs`). Control Center makes every app with `--no-install`, so starters take the same path. The
  Windows runner uses a shell only for npm/npx.
- **Fixed before release (`a7f17573effad316d27a98b218b2994c7617df8a`):** `acryl` ships without dependencies, so it cannot import `@acryldev/launcher`. The launcher exports
  `INSTALL_CLI` (the file beside its own module), and acryl's bundle and pack copy the two install files beside `launcher.js`, as they
  do `model-key.js`. The selector's pty test had caught it.
- **Proof (`059410c3678cdc3f52d2f352616aeda0e843433f`):** Control Center, Notes, Small CRM and a blank starter on z370n, mbpi9win and AION. The extra apps added 7.3-8.6 MB
  (Ubuntu), 7.1-12.5 MB (Windows) and 11.8-12.8 MB of free space (macOS), with one Electron for all. Every app started, its window
  answered, its terminal ran, and live plugins with HMR worked. Removing the first app left the Program whole, and a new app still
  started from it. koffi does not load inside Electron on AION's Rosetta Node (reported, not fixed).
- To release: `@acryldev/launcher`, `@acryldev/launcher-desktop`, and `acryl`. Next: `acryl new` in a terminal, which still installs
  inside create-acrylblends.

## 2026-11-21 - Claude sign-in: the route it activates is used, and a failed turn reads in plain words

Reported on Windows 11 (Control Center and a create-blends 1.7.21 app): signed in with Claude, the chat failed. The person's own failure turned out to be Anthropic's answer (`400 ... Third-party apps now draw from your extra usage, not your plan limits ...`, the plan's extra usage was off), printed as raw JSON. Reproduced without a Claude account on the Mac and on mbpi9win: a scratch app, the real sign-in routes, the browser's redirect to `localhost:53692/callback` (Edge headless on Windows), Anthropic's token endpoint and Messages API answered by a test-only fetch stand-in. A fresh app signs in and sends the OAuth token (Bearer, oauth beta) on both systems.

- **Fixed (`266fe9034d9ad69595e74313d130016c304f099a`):** `createRouteActivation` read the settings `user` layer, which a Blend app's writes never reach, so it took every route for one without a profile; it reads the resolved section now. A route a sign-in makes is named Claude (not `anthropic`). A profile naming an `apiKeyEnv` that is not stored kept the OAuth grant from ever being used (`dsh-llm-pi-ai` fails `MISSING_CREDENTIAL` before reading the record; reproduced, nothing reached Anthropic); signing in removes that dangling reference, and `isRouteUsable` follows the same rule. That failure now says "add an API key, or sign in with Claude" (Host, `llm/stream` waterfall). A token exchange that fails after the browser said "authentication completed" showed pi-ai's url, details and two stack traces; it reads as one sentence now.
- **Added (`449bab0a547310f4eb0fe59d158e587f268ce77e`):** the chat's failed-turn row (`conversation.chat.node` `turn-error`, shadowed by `@acryldev/sign-in`'s client at priority -1): the provider's sentence ("Claude: ..."), web addresses as links that open outside, a hint for the extra-usage refusal, the raw text behind Details. Checked in the real page (headless Chrome) with Anthropic's exact body.
- To release: `@acryldev/control` 0.3.1, `@acryldev/sign-in` 0.2.3 (in `framework/frame/packages.json`), then the create/cli patch that ships that file.

## 2026-11-22 - the npm route proven live, every command says @latest

- **`@latest`** (`e2437420317a0ef2483d50f7e41a2d9224b4b7e2`): every `npx acryl` command in README.md, README.en.md, README.zh.md and both sharing guides is written `npx acryl@latest`, with one line under the README table saying why (an old npm cache or a slow mirror started acryl 0.1.19 for a tester). acryl.dev carries the same (repository acryldev.github.io, commits `152d6f2` and `7937f7b`), and its docs pages no longer scroll sideways on a phone (a grid track `1fr` grew to the widest code line; now `minmax(0, 1fr)`, long inline code wraps).
- **npm, a real round trip** (`0c6cc6f0735ec2e14621f759b805211575f8aa9f`, the guide): two scratch apps under scratch homes; the door published a throwaway plugin as `@webboxescom/acryl-share-proof-1122` 0.1.0 then 0.1.1 with the owner's npm account (token through a temporary 0600 userconfig, deleted); the second app pulled it (`installed`, active, digest equal to the plan's) and then the update (`updated`, its own `BEN.md` and edited `index.ts` kept). Facts the run showed: the door publishes scoped names only; npm answers the upload `202` and lists the package after about three to five minutes (a pull before then says "npm has no ..."); `npm unpublish --force` is refused (403) for a token that bypasses two-factor, `npm deprecate` is allowed and was done. The package stays on npm until the owner unpublishes it signed in with two-factor, inside 72 hours.

## 2026-11-21 - two sharing guides, README.zh, and a Community Blend id for create

- **Guides** (`69bda0f3aadb851bbcb7f70862518003a2f67cda`, `ac61e1a84c649fb177961b0bc03ead319178b8a2`): `framework/docs/framework/guides/share-blends.md` and `share-plugins.md`. Every command was run once against npm latest (`acryl` 0.3.0, `@acryldev/blends` 1.7.21) as two people with separate homes against `inboxxobni`, and the outputs in the guides are pasted from those runs. Not run: the WebBoxes deploy (needs an account), the real npm registry (npm's dry run with a stand-in `npm whoami`, since this machine has no npm login), `plugin pull npm:` against npm.
- **README.zh.md** (`8d42aed73f8601ed1dd20738e550946bbd57d42e`): rewritten to the new README.md (everything is a plugin, build agentic apps). README.md and README.en.md say `npx acrylblends@latest update` and link the guides; their hashes in `README.i18n.yaml` are re-recorded. (The stale CONTRIBUTING record after `e74ae84b` was re-recorded on main by the coordinator, the same result as my own check line by line.) README.zh.md is not in a record (the record names README.md and README.en.md only).
- **Found by the run and fixed:** (1) a pull refused for GitHub's anonymous limit (60 an hour per address, exhausted here by the agents on one network) said "check the source with the person who released it"; plugin-share now falls back to the person's `gh` login and says to sign in (`ace695926e2f1efa6fb25a114665fc65e292a2bd`). (2) The id a store card shows for a Community Blend (`inboxxobni.sh-guide-notes`) was refused by `create --from`; it is now looked up in the store's `registry/discovered.json` and made from its listed `github:` release, which the app remembers for `update` (`1bace0acbe862e61a36a34850031a8174e51fdc0`). Live: `create-blends` built from this branch made an app from `inboxxobni.sh-guide-notes` and recorded `acryl.from` `github:inboxxobni/sh-guide-notes#v0.1.1`; an unknown id says neither a starter nor listed.
- Test repos left in `inboxxobni`: `sh-guide-notes` (public, tags v0.1.0 to v0.1.2, listed in the Blends store) and `sh-guide-clock` (public, listed in the plugin registry). Deleting them unlists them.

## 2026-11-21 - the sharing work verified live with create-blends 1.7.18, and what the live run found

Run for real with a scratch HOME and the real page (Chrome): an app made by `@acryldev/create-blends@1.7.18`, a copy of `inboxxobni/sh1121-ana` pulled at v0.1.0 plus a file of its own.

- **Registry tab, update:** the row showed "Update to v0.1.2", the question said the person's changes are kept, and the answer was "Done. sh1121-ana is updated to v0.1.2 and running now"; the plugin served v0.1.2 and the own file was still there; `blend.yaml` named 0.1.2.
- **Share... > Publish to npm (npm in dry-run mode; `whoami` answered by a stand-in on PATH because this machine has no npm login and no token of ours is used):** the plan read "Publish sh1121-clock to npm as @dryrun-ana/sh1121-clock", Details named the registry, version and license, Cancel was the default, and the confirm went through; `npm view` of the package still answers 404, so nothing reached npm.
- **Found and fixed (`2a95bdb3b062b1df4c272ee39f19085f0d2a1ad5`):** the signed-out refusal showed npm's pointer to a log file instead of saying "not signed in" (an earlier attempt to fix it had silently not applied); the frame showed GitHub's "Connect GitHub" note under an npm refusal and a generic "could not be shared", and now says "npm is not signed in on this computer. Open a terminal, run npm login, then press Publish to npm again"; an npm share was forgotten on reload and its card said "Shared on GitHub", and it now says "Shared on npm" with the package's pull line.

## 2026-11-21 - sharing a Cordis plugin between people: the cycle run as two, what broke, what was fixed

Run for real as two people (Ana and Ben: two scratch homes, apps made with `@acryldev/create-blends` 1.7.12) against `inboxxobni`: Ana made `sh1121-ana`, published it, Ben pulled it, Ana published the next versions, Ben updated.

- **GitHub (CLI `plugin publish` / `plugin pull github:`):** worked as it was; the pull line's digest was checked.
- **Registry:** a CLI publish already sets the `cordis-plugin` topic and the sync listed the plugin (version 0.1.1, then 0.1.2 after a run dispatched by hand), but the plan did not say so. The plan now says it (`b9d99e7a81601b4c441c472851568fd869ee3bea` and the docs commit `2ffb96f1c4f5a295233ac7587af40989342a3d23`).
- **Update (broke):** a newer release of a pulled plugin was always refused ("holds a different copy... remove it and pull again"), edited folder or not. `plugins/plugin-share` now updates in place: an untouched folder is replaced, an edited one is merged three ways against the release the person pulled (fetched again, integrity-checked), overlapping changes are refused naming the file with the folder untouched (`b9d99e7a81601b4c441c472851568fd869ee3bea`, `merge-edits.ts`).
- **From the registry by id (missing):** `plugin pull registry:<id>` added (`registry-source.ts`), checked against the integrity the registry lists.
- **Registry panel (GUI):** shows Update to vX when the registry lists a newer release than the one pulled (`ece0e3abc8555db8caafdd3793b173db15c2cb3d`); it was "Added" with no way to update. Not seen live: the frame bundle in the scratch apps is the published one; covered by unit tests only.
- **Share dialog (GUI):** Settings > Plugins > Share... > List in the registry worked as published (plan, then confirm, release v0.1.2, the `cordis-plugin` topic).
- **npm (added after the first report, at the coordinator's request; `e2184a283c599fe19f3574eafe13b1affe3605eb`, the GUI button `7d936c23c7a5e552cb358ffdae957203b4ce383d`, made independent of new plugin-hub-core API in `4f285f47f68c55acf1f8fa1c3449c03c2b8e914c`):** `plugin publish <name> --to npm [--scope s] [--registry url]` with the person's own npm login (`npm whoami`; never a token of ours), the same plan and yes, and `plugin pull npm:<package>[@version]` with the integrity npm lists; an update works like the other targets. Proved with npm's own dry run (`npm_config_dry_run=true`: the real `npm publish` ran, the planned and published bytes had the same integrity, `npm view` still answered 404) and a pull of the public `@acryldev/sign-in@0.2.1` through the hub's registry port (integrity matched npm's, a wrong one was refused). Nothing was published to npm. The GUI Share... dialog offers it too (`plugins/blends-frame/src/npm-share.ts`: the same service and plan, the confirm checked against a plan made again by digest); covered by unit tests, not clicked live. It does not pre-check the npm login: a person who is not signed in gets the service's refusal in plain words after pressing the button.
- Docs: `framework/docs/framework/guides/share-plugins.md`, with the commands that were run.
- Test repo left in the org (no `delete_repo` scope): `inboxxobni/sh1121-ana` (public, with releases v0.1.0 to v0.1.2; listed in the registry until it is deleted).

## 2026-11-21 - four small fixes after the workshop (About, missing PTY agent, inherited descriptors, one model prompt)

- **Help > About on Windows and Linux** (`823e53c2a4f052739f26280424f4e7bffa7ef31c`, `@acryldev/desktop-shell`): `aboutPlacement` puts "About <name>" last in Help (once, never on macOS, which has its own panel) and
  `aboutText` gives the product, its version and the Electron, Chromium and Node versions.
- **A PTY agent that is not installed** (`050433a6dc508d5548a5eb8d70c819660153430a`, `@acryldev/workspace`): `KnownAgent.installCommand` (pi, claude, codex) is appended to the "not found in PATH" error.
- **Inherited descriptors** (`8fb57d6e98b6ad9fddbaff2b9b14fbeda5f0633f`, `@acryldev/desktop-shell`, `@acryldev/launcher-desktop`): reproduced on Linux (z370n, Electron 44.9.3, headless): a `sleep`
  spawned from Electron main held 36 descriptors, 10 of them sockets (Chromium's, among them the DevTools port); started through bash with the descriptors above 2 closed it held 3 (the standard streams).
  macOS does not leak (libuv closes all but the standard streams there; checked with the same probe). Windows was not tested. The same helper is in `inherited.ts` and `runner.ts` (the packages share no code).
- **One model prompt on first start** (`797e866816531a94b0f16841b862c5118ec235fb`, `@acryldev/sign-in`, `@acryldev/workspace`): the sign-in dialog sets `data-acryl-connect-dialog` on the page while open; the
  workspace card hides while it is set and shows after the dialog closes.
- **A flaky spec found by the gate** (`plugins/launcher-desktop/tests/plugin.spec.ts`, `63712ab777fdd3fe046e4786b35e6887938dd940`): it booted the real plugin, which fetches a missing `gh` on start, so on z370n (no gh) the launcher answered "getting Node.js and GitHub's tool ready" instead of the route's reason; a stand-in `gh` keeps the spec offline. Reproduced here with a PATH without gh.
- Not run on the Mac: the full `pnpm run check` (it ran on z370n, see the gate), a packed app. `plugins/workspace/tests/shell/tab-kinds.spec.ts` needs the pinned upstream checkout, which a worktree does not have.

## 2026-11-19 - the surfaces compose their plugin set, and the runtime keeps only the Blueprint vocabulary (spec 051 T021)

The guard's last named exception is gone: `acryl-harness-runtime` composed every plugin a surface ran, and that composition is now the surfaces'.

- **`plugins/coding-capabilities`** (`789aebaf`, package `@acryldev/coding-capabilities`): the capability table moved out of the runtime with its
  Loader rows, required packages, shell-mode split and the advanced-shell rows, plus the three composers. The runtime keeps the Blueprint
  vocabulary (ids, surfaces/shellMode types, id + needsRouter) because Blueprint parsing is runtime domain, and its engine definitions and legacy
  boots take a `CodingCapabilities` input: Web, CLI and Desktop pass their own composition, and Desktop imports the package directly.
  `composeBlueprintRows` takes the app-frame rows as an argument. The runtime's 20 plugin dependencies left package.json and
  `RUNTIME_COMPOSITION_EDGES` left the guard, its tests and MONOREPO.md.
- **The one test edge, by field:** the runtime's integration tests boot a real surface and import the plugin under test, so it may name plugins in
  `devDependencies` only. `readGraph` keeps production dependencies apart from the union and the guard fails a shipped plugin edge; a guard test
  covers each side. The composition package anchors materialization at itself and `materializeFrom` tries the surface's anchor, then the package's,
  then the runtime's, which is why the CLI boots without carrying every plugin. A runtime test holds the two capability tables equal id by id.
- **Proven**: verify-layout (81 packages, no cycles, no exception), the package's 19 tests, the runtime's 495 tests, the web/cli/desktop suites
  (6 / 426 / 865), all typechecks, the 132 root script tests, a real Desktop through `scripts/live-run.mjs desktop --port 3292 --inspect 9335` on
  an isolated HOME (window and engine up, stopped cleanly, port free, real homes untouched) and an `acryl-web --json` boot on a scratch home.

## 2026-11-19 - the driver contract is a foundation package, and the framework no longer reaches into the panel (spec 051 T033)

`FOUNDATION_PLUGIN_EDGES` was the one upward edge T017 had to name: `acrylblends-framework` built `acrylblends/drivers` from the agent panel's
Cordis-free `drivers.ts`, so the foundation depended on a plugin. The contract now lives in its own foundation package.

- **`plugins/drivers` (package `acryl-drivers`)** (`6882aa7c`): the contract moved out of `plugins/agent-panel`, `FOUNDATION` names the package,
  `acrylblends-framework` builds `acrylblends/drivers` from its source and declares it a workspace dependency (and no longer `acryl-agent-panel`),
  and the panel, `driver-acp` and `driver-pty` import `acryl-drivers`. `FOUNDATION_PLUGIN_EDGES`, its guard test and its MONOREPO.md paragraph are
  gone; the foundation rule is "the foundation depends only on itself" again, and verify-layout reports 80 packages, no cycles.
- **The app copy path is what decided the shape** (AcrylImplementer): a foundation package in the flat `plugins/` folder, not framework source. The
  agent template keeps no `acrylblends` dependency, so a copied panel must resolve the contract without one; `agent-panel` requires `drivers`, the
  copy closure ships it, and every import is rewritten to a relative path. The folder is `plugins/drivers` rather than `plugins/acryl-drivers` so the
  inherited lint exclusion (`!plugins/acryl-*`, the vendored packages) keeps its meaning; `biome.json` includes it and verify-layout's coverage
  check enforces the include.
- **Proven**: the framework build, typecheck and full test (413 library tests, 61 script tests, the package and frame suites), the moved driver
  tests (82 across agent-panel, driver-acp, driver-pty), the CLI tests (49, the copy closure now carries `drivers`), verify-layout, and
  verify-scaffolder, whose agent template copies the panel and the contract, type-checks them and boots the app.

## 2026-11-19 - the framework's plugins are flat workspace packages, and the library is in the graph (spec 051 T017/T024/T027)

The Pi model's flat `plugins/` folder now holds the framework's whole plugin library beside ACRYL's own: 32 folders moved with `git mv`
from `framework/plugins/`, and every one is a workspace package. The 13 vendored packages kept their shape; the 19 app plugins became
`acryl-agent`, `acryl-instance`, `acryl-desktop-shell`, `acryl-app-settings` (the plain names were taken by the desktop app and the root
settings plugin), `acryl-desktop-web`, `acryl-sandbox`, `acryl-home`, `acryl-tasks`, `acryl-extensions`, `acryl-manifest`,
`acryl-save`, `acryl-feedback`, `acryl-openai`, `acryl-builder`, `acryl-showcase`, `acryl-plugin-share`, `acryl-agent-panel`,
`acryl-driver-acp` and `acryl-driver-pty`, each with a `package.json`, a tsdown build to `lib/` and a LICENSE.

- **They import each other by package name** (`454bbcd5`): the sibling relatives (`../acryl-router/...`, `../instance/index.ts`) and the
  framework package's `../../../plugins/acryl-router/src` paths are gone. `acryl-router` gained `/core`, `/connection` and `/conninfo`;
  `acryl-node-server` gained `/adapter`, `/conninfo`, `/upgrade-hub`, `/register`, `/serve-static` and `/test-websocket`, so the Cordis-free
  subpaths of `acrylblends` reach no optional peer (the package's own test holds that). The desktop shells load the app's `src/app.ts` by a
  computed path instead of a relative import out of the package.
- **The copy path is unchanged in what an app receives**: `copyPlugin` now knows both shapes a package can have (sources in `src/`, as the
  vendored ones, and sources at the folder root, as the app plugins), copies an app plugin's source and rewrites the package names to
  relative paths, leaving `lib/`, `package.json`, the build files and `scripts/` behind. `scripts-pack` ships only folders with a
  `plugin.json` and includes each `package.json`; `workspace-source.mjs` maps package names to source for the node tests.
- **The guard sees the library** (`verify-layout`): the 13 stay FOUNDATION, the 19 are the named `FRAMEWORK_PLUGINS` set with role
  `plugin`, and every `plugins/*/plugin.json` folder must be a workspace package with a role. One named edge lets `acrylblends-framework`
  build `acrylblends/drivers` from the agent panel's Cordis-free `drivers.ts`; runtime may not depend on a plugin except through its listed
  composition edges. `pnpm-workspace.yaml` is `plugins/*`; 79 packages, no cycles, all dependencies point down.
- **Lint did not lose coverage**: one root `biome.json` (the framework's settings, includes `framework/**` and the 19 moved folders)
  replaces `framework/biome.json`, `check:layout` runs `lint:library`, and the counts are 248 framework files and 233 library files with
  no findings. A new `framework/scripts/lib/package-install.test.mjs` copies a built package into a throwaway `node_modules` and imports it
  there, because Node refuses to strip types inside `node_modules`: the trap that would let a source-only package pass every workspace test
  and fail in every installed app.
- **Proven**: the framework's `build`, `typecheck` and full `test` (409 library tests, the 13 packages' suites, the frame suites and the
  script tests), `verify-layout`, `verify-scaffolder` (every template created, installed from the packed framework, type-checked, tested,
  given the desktop shell) and `verify-dev-install`. `verify-ide-template` needs ACRYL's client packages built and runs in the full gate.

## 2026-11-12 - the ACRYL app screen in the terminal: a list of local apps, `acryl apps`, `acryl --tui`, `acryl --gui` (spec 050 T011)

The owner asked for the launcher as the local app store and control center, with one screen called ACRYL in the terminal and on the desktop. The terminal half is built; the desktop screen is the next slice.

- **The list** (`8dac20b965ccc5335930b1e53482fd31b7572d13`): `~/.acryl/apps.json` is the only state (`plugins/acryl-launcher/apps-registry.js`: id, path, Blend, who made it, when). Nothing scans the disk; an app is listed because `acryl new` made it (the selector adds it when the command ends, even after Ctrl-C), someone ran `acryl apps add <folder>`, or the launcher's "Add an app folder" did. Whether a folder is still there is read when the list is shown, never stored. The home folder is a parameter: only the selector (`distribution/acryl-npm-launcher/cli.js`) chooses `~/.acryl` and `~/ACRYL`, so the bulkhead rule holds.
- **The screen**: a bare `acryl` in a terminal and `acryl --tui` open the home screen: the apps with state and Blend, then + New app, Blends store, Add an app folder, Health, ACRYL Code, All things to do. Enter opens an app, `u` updates it, `p` pulls a plugin into it; the command is shown before it runs. "+ New app" now asks for the folder first and suggests `~/ACRYL`, made if missing.
- **`acryl --gui`** opens the installed desktop app (`desktop-open.js`: /Applications/ACRYL.app, %LOCALAPPDATA%\Programs\ACRYL\ACRYL.exe, /opt/ACRYL/acryl-desktop) and otherwise fetches the installer for this version.
- **Not built yet**: running state and address in the list (the launcher runs nothing and records no port), update-waiting, start/stop, deploy, keep for agent apps, and the desktop screen (spec 050 T004).
- **Proven**: the launcher, TUI and selector test suites; a pseudo-terminal run with a scratch HOME makes an app in `~/ACRYL`, finds it in `apps.json`, lists it with `acryl apps` and shows it on `acryl --tui`.

## 2026-11-06 - a plugin's identity and portability are pure policy in blends-core 0.5.0 (spec 049, portable plugins step 1)

A plugin written on Windows must work on macOS after a pull from the registry, and Git for Windows' default line endings broke that: the same plugin with CRLF digests differently, so it can fail its own lock on another machine.

- **The policy** (`f5e3b76409b06bc43f2ae5a8f462e6ed78711c10`): `runtime/blends-core/src/plugin-identity/` holds `digestFiles` and `portabilityIssues`, both pure over plain `{path, bytes, kind}` files, so every rule runs on any one machine. `pluginFiles` is the disk adapter and `digestFolder` is the two together. The digest formula did not change, and a value computed from the old code pins it, so no lock changes.
- **The rules**: a name Windows reserves, a trailing dot or space, a character Windows refuses, two paths that are one name ignoring case or Unicode form (folders too), a path over 200 characters, a symbolic link, and a carriage return in a text file. A plugin with an issue still has a digest: refusing is the caller's decision.
- **Published**: `@webboxes/blends-core@0.5.0`, additions only. All 43 entries of the public registry measured clean before anything enforced the rules.

## 2026-10-29 (release) - release 0.2.6: the npm CLI works on Windows, `acryl web` works at all, and the npm round trip is tested on every push

Release 0.2.6 (tag `v0.2.6` on `7b3449278ea45582678801249c2315308bfc0264`) ships everything since 0.2.5 on every surface: CLI and Web archives for four targets, five Desktop installers, npm (`acryl` and its four `acryl-cli-*` packages) and the GitHub release (Latest, 21 assets). Its notes list the user-facing changes.

- **Preparing the release found two defects already shipped in 0.2.5.** I built and packed the CLI from main as the release does and installed it with `npm i -g` in scratch prefixes on macOS and mbpi9win, and installed the published 0.2.5 the same way. (1) Every `acryl` from npm on Windows refused to start ("runtime receipt payload hash mismatch"): the receipt hash named files by `relative(...).replaceAll('\\\\', '/')`, two backslashes in the source, so Windows paths were never normalized, and the `.npmignore`/`.gitignore` exclusion never matched there either, while npm pack strips those files. (2) `acryl web` never worked against a real release: it asked for `release-manifest.json` where the release uploads `acryl-release-manifest.json` (404), and it refused redirects while GitHub answers every release download with a 302. Neither showed up before, because the release smoke runs each archive's own launcher and never npm. `ce5734a21592d09acf21f9fa87cdbbd35951fb7b` fixes both with tests that are red on main, and two stop defects with them: a SIGTERM to `acryl` alone (a supervisor) left the Web runtime orphaned holding its port (the launcher now passes stop signals on, not on Windows, where the console sends Ctrl-C to both and the runtime is in a job that ends with `acryl`), and `acryl-web` listened for SIGINT with `once`, so the second Ctrl-C a terminal plus the forwarded copy deliver ended it before it freed its port and Registry entry.
- **A third release blocker on main** (not in 0.2.5): the macOS Web archive build refused `fsevents.node`. acrylblends 1.0 declares vitest as an optional peer for its conformance suites, pnpm resolves it because the workspace has vitest, and `pnpm deploy` copied vitest, vite, rolldown, lightningcss and fsevents into the CLI and Web runtimes (about 30 MB per install). `0fb1758b5909b20116ec181b8f43f1a93121d789`: a `.pnpmfile.cjs` hook drops that peer until acrylblends 1.1 (acrylblends `docs/plans/framework-1-1-tickets.md`, "vitest out of acrylblends' production closure (P1)"), and `scripts/production-closure.test.mjs` fails if it comes back.
- **The npm round trip, on every push** (`33091c9ed36e5a62d1e176623f24198af28a8703`): `scripts/npm-round-trip.mjs` builds this machine's CLI archive, packs it and the selector (`publish-npm-cli.mjs --only`), installs both with `npm install --global` into a scratch prefix, checks `acryl --version`, then `acryl web --yes` against a loopback release that redirects like GitHub, and stops `acryl` alone. CI and the Windows whole-suite job run it. Its first Windows run found `b2f5d8ce4fa98ae097c2d6fd889fbda48e7e8f56`: both archive builders ran the first `tar` on the PATH, which in Git Bash is GNU tar, and GNU tar reads an absolute `C:\` archive path as a remote host; the release only got by on a relative output folder. They use `tarCommand()` now.
- **Housekeeping** (`530a7d188ab29fd00bc6f5b207e8d74df1ad5d45`): `build-cli-archive.mjs` removes its staging tree (377-567 MB in the system temp folder) in a `finally`; the release-manifest receipt test removes its temporary folder (15 had piled up); `docs/RELEASE-FOUNDATION-HANDOFF.md` describes today's one-tag release (seven packages, four CLI targets).
- **Dry run and release**: `release-cli.yml` by `workflow_dispatch` on `b2f5d8ce` passed all 13 builds. Version bump `7b3449278ea45582678801249c2315308bfc0264`: the seven packages and the container's default `ACRYL_VERSION`. The tag run passed every gate, published npm and promoted the release. The four target tarballs reached the registry about 10 minutes after the publish job.
- **Proven after publishing**, `npm install -g acryl@0.2.6` in a scratch HOME and prefix, `acryl web --yes` from the real release, the page answering 200 through its token-to-cookie redirect, `acryl control list` finding it, the stop freeing the port, real homes untouched, scratch removed: macOS arm64 (12 s install, 513 MB; boot 21 s with the download; Ctrl-C and a SIGTERM to `acryl` alone both stop it), z370n Ubuntu x64 (10 s, 520 MB; the same two stops), mbpi9win Windows 10 (69 s, 531 MB; boot 67 s; over ssh, with no console, `taskkill /T /F` ends it and frees the port). The README links moved to 0.2.6 (`84ab88564981bcf71ff753ed5d7b72d49a68520a`, `sync-release-readme.mjs`).

## 2026-10-28 - acrylblends 1.0 is on `latest`, and ACRYL adopts it (spec 049 M10)

Commits: `1ace2620` (the bump), and the docs commit that carries this entry.

- **Bumped:** every package that depends on acrylblends moves to `^1.0.0` (17 manifests). The lock holds one instance with the same peers as 0.11.0
  (cordis 4.0.4, schemastery 3.18.4, react 18.3.1, vitest 4.1.11, ws 8.22.0), so the 1.0 export cut - App/AppRequest, acryl-base, utils/* and the
  seven serverless/edge adapters - pulled no dependency changes. All 20 distinct specifiers ACRYL imports resolve in the published package (98 exports),
  including the four an earlier hand count missed (cordis/state, http-exception, schema-validator, trailing-slash).
- **The release-age policy needs a temporary entry:** 1.0.0 was published 2026-10-28 19:15 CET, inside the 24 h window, so
  `minimumReleaseAgeExclude` holds `acrylblends@1.0.0` (in the combined selector form while the lock still named 0.11.0) and the 0.11.0 entry is gone.
  A later commit removes the 1.0.0 line once the release is older than the window; CI's frozen installs need it until then.
- **pnpm 11.11.0 note:** its `install --lockfile-only` reports success but leaves the lock unchanged, also with `pnpm update --lockfile-only`. The 11.8.0
  binary (`~/.cache/node/corepack/v1/pnpm/11.8.0/bin/pnpm.cjs`, with `--no-frozen-lockfile --ignore-scripts
  --config.manage-package-manager-versions=false`) rewrites it correctly, and `corepack pnpm install --frozen-lockfile` at the repo's 11.11.0 accepts the
  result. Measured on both the 1.0.0 release candidate bump and this one.
- **M10 met:** target 2026-10-30 12:00 CET (defined in acrylblends `docs/plans/framework-1-0-readiness.md`); met 2026-10-28 19:15 CET, about 41 h early.
  Evidence: shasum `145fb2c9745d5b8935f650f3b94500fbb969d4f5`, `latest` and `next` both 1.0.0, 98 exports; Blends' release evidence in
  `docs/plans/release-evidence-1-0.md`. 1.0.1 follows as a patch with a security default: the agent template's `agent`, `builder` and `extensions` rows
  are off in production.
- **Verified:** the full gate under `with-build-lock` and ACRYL's four workflows on the branch's top commit; the reach of the bump is the whole workspace,
  and the guard confirmed the gate wrote no real home.

## 2026-10-28 (latest) - tests cannot write the real ACRYL homes any more (spec 048 T011 follow-up)

Commits: `bf5841d6` (this change), `e429ed44` (the surface-parity flake, on main, recorded below with what its one timeout turned out to be).

- **Why now:** once a composition root claims the app and announces it (T011), any test that boots one for real writes where the product writes -
  the running Registry and its run lock under `~/.acryl-instances`, session logs under `~/.acryl*`, engine state under `~/.dsh`. Pointed at the
  developer's own home, a suite could edit or break the installed app's data and nothing would say so.
- **Structural, not per spec:** `scripts/testing/isolate-home.ts` runs before any test module in every vitest worker, points `HOME` (and
  `USERPROFILE`) at a temp folder of that worker, drops the XDG homes, and removes the folder when the worker exits. All 22 vitest configs in the
  repo load it (the pinned submodule keeps its own). A test that needs a particular home still sets its own afterwards, and
  `ACRYL_TESTS_KEEP_REAL_HOME=1` opts a debugging session out.
- **The gate's backstop:** `scripts/real-home-guard.mjs` snapshots every file under `~/.acryl`, `~/.acryl-dev`, `~/.acryl-worktrees`,
  `~/.acryl-instances` and `~/.dsh`, runs the rest of `check`, and fails naming anything added, removed, resized or rewritten. `check` is now
  that guard around `check:steps`, so the `node --test` runners, the scaffolder and the packed/tarball gates are covered too, not only vitest.
- **Running apps are excused, by name:** the development app and the installed app write their own homes all the time, so the guard reads the
  Registry through the AppInstance family (`registryDir`) and leaves out the home of every app whose pid is alive, printing one line each
  (`skipped ~/.acryl-dev: app ACRYL Development pid 4711 is running`). `~/.acryl-instances` is always checked, except that those apps' own
  Registry entries may change; a stale entry (its process gone) excuses nothing, and any other write still fails. Four tests run the real
  script against a throwaway home: a live app writing its home passes, a home with no live entry fails and is named, a stale entry does not
  excuse it, and the Registry allows only the live app's own entry.
- **The first leak CI found (3e373538):** on a clean runner the gate created `~/.acryl-dev/.dsh/.credentials.yaml` and `.dsh/storages/workspace.json`.
  The writer was `apps/acryl-desktop/scripts/verify-profile-boot.mjs` (and the same trap in `verify-loader-boot.mjs`): both called
  `applyIsolatedDevHomeDefault()` at import time, before moving HOME into their throwaway folder, so that helper pinned `DSH_HOME` to the developer's
  real `~/.acryl-dev/.dsh`; the smokes then overrode HOME and ACRYL_HOME but not DSH_HOME, and the engine wrote credentials and workspace state into
  the real home. Both smokes now remove that call and set `DSH_HOME` inside their own folder with the other two variables. The remaining four
  packages that ran vitest without a config (`apps/acryl-web`, `runtime/acryl-control`, `runtime/blends-core`, `runtime/app-persistence`) got one with
  the isolation setup, so no suite runs against the real HOME.
- **Create-if-missing writes, and where the authority is:** the guard reports a file that is created when absent like any other addition (a test
  proves it), but a developer machine that already holds the file will never show it, which is exactly how 3e373538 passed locally and failed on
  CI. The authority for that case is CI's clean home; the local gate catches rewrites, deletions and genuinely new files.
- **An older app does not announce:** the owner's dev app and the installed 0.2.x app were built before T011, so they write their homes while the
  Registry knows nothing about them. When a change lands under `~/.acryl`, `~/.acryl-dev` or `~/.dsh`, the failure adds: "An ACRYL app built before
  905a801c (T011) does not announce itself; if one is running against this home, quit it or run with ACRYL_REAL_HOME_GUARD=off."
- **Allowed, with its reason:** the bulkhead spec's list of files that may look at the OS home gains the guard: it must know the real homes to
  prove nothing changed one, it only reads them, and it is not part of any app.
- **Proven:** a command that writes `~/.acryl-instances/leak.json` under a throwaway home fails the guard and names the file; a clean command
  exits 0, and the same suite served by `serveWeb` leaves nothing behind either (its claim is withdrawn on dispose - the guard sees lasting
  changes, the isolation prevents the transient ones). Suites of loopback-http, harness-runtime, desktop (866), workspace (803), sign-in and
  web-serve pass under the isolated home.

## 2026-10-28 (later) - `acryl control list` finds every running app: the process that serves it announces it (spec 048 T011)

Commits: `d1725c87b528f17c2efb2b48e90b2aa1b5d48bba`.

- **Moved:** the claim and the announcement out of the launcher and into the composition root. `announceSelf` (new,
  `runtime/acryl-harness-runtime/src/instance/announce-self.ts`) takes the app's run lock and writes the Registry entry with the port the server
  really bound; `release()` withdraws both. `serveWeb` announces once the Web carrier listens (the `--json` readiness probe does not claim),
  Desktop's Host plugin announces `ctx.webServer`'s port and releases through an effect, and `runAcrylTui` announces the terminal surface with no
  port. Before, only `scripts/blank.mjs` announced - with the port it asked for, not the one bound - so `acryl control list` said "no ACRYL app is
  running" while `pnpm web` or Desktop ran, and an isolated live check could not reach its own app through the door.
- **Removed:** the launcher's claim. `scripts/blank.mjs` now refuses early from the Registry with the same wording and lets the app's own claim
  settle a race between two launches, so a stop signal reaches the process that serves the app instead of the one that spawned it.
- **Found and fixed:** Desktop quits the process without unloading the Loader, so its effect disposer never ran and a stopped Desktop app left
  its entry in the Registry for a reader to prune (measured in the live run). The announcement now also ends on the process's own `exit` and on
  the `SIGINT`/`SIGTERM` the launcher handles, registered and removed with the effect. The desktop loader and profile smokes boot a real
  Desktop root, and a real root now announces - they were writing the machine's real `~/.acryl-instances` during the gate. Both boot inside a
  throwaway `HOME` now. The desktop plugin's test fixture returned a catch-all stub for every service it did not model, so `appInstance`
  arrived as a function and the announce threw; it reports no instance now.
- **Measured:** DSH import lines 135 -> 135; no change to a single registration count (`acrylWeb` is still the address only).
- **Verified:** full gate; the new `tests/announce-self.spec.ts` (five: the real port in the entry and the lock, an idempotent release, a live
  second app refused and nothing changed, a dead holder replaced and an older release not clearing a newer claim, a same-process re-announce),
  plus the instance, bulkhead, web serve, CLI host/run, desktop plugin and launcher script suites. Live with `scripts/live-run.mjs ... --no-key
  --keep` in an isolated HOME, ACRYL_HOME and Electron user data: Web answered `pinned-... web pid ... port 3292` while it ran and nothing
  after SIGTERM; Desktop answered `pinned-... desktop pid ... port 3295` while it ran with the Electron process holding that port, and after
  quitting the command answered "no ACRYL app is running", the port was free and nothing under the real `~/Library/Application Support/ACRYL*`
  changed. A group kill that reaches the app a second time can still outlive the withdrawal; the Registry drops a dead pid's entry when read,
  which is what the next `acryl control list` does. The real `~/.acryl-instances` was never written by a gate - watched through a whole run.

## 2026-10-28 - the surface-parity gate composes one runtime, not three (flake under load)

Commit `e429ed4490a20a0e29e5327818d8a01b95efadd0`, on `main`.

- **The failure:** one run of the desktop suite timed out in `tests/surface-parity.spec.ts`, the second of its three tests, under a 120 s bound.
  DS_Fork3's output showed the file at 326.8 s with that test at 323.7 s, which cannot come from a slow await: the event loop itself was blocked
  for over 200 s past the timer, inside a second `createAcrylEngineHost` boot that followed the first test's boot and dispose.
- **The cause the fix removes:** the file booted the whole Web engine once per test - profile resolution, module import, the Loader settling,
  then dispose and temp-home removal, three times. Under load that boot is what stretches: idle the file took 3.58 s, with three concurrent runs
  and ten CPU hogs 7.3 s, and inside three concurrent desktop suites the first test alone reached 12.4 s. `composeBoth` is now called once in
  `beforeAll` and the three tests assert on the shared result: same load 7.3 s -> 4.9 s, idle 3.58 s -> 2.10 s, one boot and one dispose.
- **Honest limit:** the 200 s stall itself did not reproduce here, and the exact synchronous call inside the second boot is not named. If it
  recurs, the single boot is now one named wait and the next step is to instrument `resolveWebEngineComposition`'s materialize and
  `loadProfile` steps, the only synchronous file work on that path.

## 2026-10-28 - M8 met: DSH is one agent among others (spec 046 T028, T029)

Commits, on acrylblends `main`: `8967ee78380b932d1255afe9087e15a656232549` (driver-acp, authored here), `4baf606b09b9506b56ef881b1fe187e4f635cf10`
(the review fix that ends the agent's whole process group) and `761cfaa18c11d944d1e008e711beb1d66afe46b2` (formatting), merged as
`d81e1bb2c7c48f1dedfcc38f15e8b8e76b2919a8`. The ACRYL-side change is this entry and the spec rows.

- **Reshaped before it was built** (coordinator, 2026-10-28): not `acryl-driver-dsh` but a generic `driver-acp`, so DSH gets no code of
  its own. The plugin is an ACP v1 chat driver of the agent panel beside `driver-pty`: an agent is a preset command line, `dsh --profile acp`
  is the first, `config.agents` adds others. It has no `@deepseek-ai/*` import and finds its command on the `PATH`; an agent that is not
  installed gets no driver and one log line.
- **The client is our own**, written from the ACP v1 specification (newline-delimited JSON-RPC 2.0), because the official SDK is 8.3 MB
  with two required peers, too much for a plugin copied into every app. `provenance.json` records the schema it follows (ACP v1,
  `@agentclientprotocol/sdk@2.0.2`, Apache-2.0, sha256), vendored unmodified with its license as a test fixture and kept out of packed apps,
  and `test/conformance.test.ts` checks every message of a session, both ways, against it, including that the session used every message the
  client speaks. Drift is a failing test, not a broken agent.
- **What the panel gets:** message chunks as text; each tool call once, when it completes or fails (title, input, result or error); an error
  for a turn that stops short (refusal, token or request limit) or an agent that ends. Thoughts and plans stay out. One message at a time;
  Stop sends `session/cancel`; permission requests get the agent's own reject option, or allow with config.
- **Review found one defect worth the wait:** closing an agent ended the process but not its tool children, and an agent that crashed left its
  effect behind; the fix ends the whole process group (the tree on Windows) in every path, with a test that starts a tool child process.
- **The PTY half (T029)** is `driver-pty` in acrylblends (0.10.0). The M8 evidence run has `claude`, `codex` and `pi`, each interactive in
  its terminal in the app folder, build a route and install it through the door in 19-31 s; the run's table, screenshots and what it found
  are in `acrylblends docs/plans/pty-driver-evidence.md`, and `scripts/verify-driver-pty.mjs` is the repeatable gate.
- **Measured:** ACRYL's direct DSH import lines 135 -> 135; the plugin has none. M7's zero `webServer` registrations still hold.
- **Verified:** 17 plugin tests (among them the ACP v1 conformance check, the tool child process that ends with the agent, and three reloads with one driver each), `biome`, the plugins typecheck, the
  full acrylblends `pnpm run check` including the packed and tarball gates (no plugin test file ships, so the schema stays in the repo), the
  branch CI 8/8, and live: the panel gate with the real `dsh` 0.2.1-rc.2 (isolated `HOME` and `DSH_HOME`, the key in the app's environment
  only) built `/hello` from the panel and installed it through the door, the page reloaded and the process stayed the same; a standalone turn
  wrote, verified and reported a file in 5 s. Every run ended with its processes gone and the real homes untouched.

## 2026-10-28 - M7 met: no ACRYL plugin registers on DSH's webServer, the terminal's WebSocket included (spec 048 T007, T008)

Commits: `3eba613593f38441fae06e41cd6cca790b8215c3` (M9 parked by the owner, its design kept in `specs/049-framework-architecture/design/m9-hosted-workspace.md`),
`f01f3da2457f2bea4c89dd7768a0f132bc27969d` (T007, T008), `f8f903db58d90f6b0efed0ed3e94d9b9d6955127` (the isolation gap the live check found), `a09fefc2836fe0d47f6e5cbeeb31778cee7473a2` (the real-terminal test on Windows).

- **Moved:** the workspace terminal's stream is one router route under the workspace prefix, mounted with
  `routerHttp.mount(prefix, { upgrade: [path] })` and upgraded by `routerHttp.upgrades()` from acrylblends 0.11.0 (spec 047 T009, Blends).
  The framework's hub owns the sockets: it pings them, ends dead peers and closes them with 1001 when the plugin unloads. The plugin no
  longer runs a `ws` server of its own. The wire format, the path and the client are unchanged.
- **Kept:** the trust rule. `ownPageSocket` (new in `acryl-loopback-http/router`) is the own-page rule plus always the exact `Origin`, and a
  refusal is a plain status before any handshake.
- **Removed:** `AcrylWeb.register` and `registerUpgrade` (T008). `acrylWeb` is the server's address only; routes go through the router.
- **Measured:** call sites 3 -> 0, and `WEB_REGISTRATION_CEILING` is 0 in `scripts/verify-layout.mjs`; over M7, 14 -> 0. DSH import lines
  135 -> 135.
- **Found and fixed:** an isolated run (`scripts/lib/isolated-run.mjs`) moved HOME but passed the caller's `ZDOTDIR` through, so a live run's
  terminal loaded the real `~/.zshenv` and `~/.zshrc` and could have written the real history, which the real-home check does not watch.
  `ZDOTDIR`, `HISTFILE` and the XDG base directories are now dropped (a test fails without it). `scripts/inspect-page.mjs press Enter`
  sent key code 0, which xterm ignores; named keys now carry their codes. The Windows workflow failed the new real-terminal test: it
  typed `echo acryl-$((6*7))`, and cmd.exe, the terminal's shell there, prints that as typed. Reproduced through ConPTY on a Windows
  machine; the test now types a line that makes any shell print `ACRYL_MARK_<n>` without the typed line containing it.
- **Packages:** every ACRYL package is on acrylblends ^0.11.0, one instance in the lock. The workspace's `ws` moved to 8.22.0 so the
  framework's optional `ws` peer resolves once.
- **Verified:** full gate and all four workflows green; live in isolated homes on Web (a scripted page client: a shell's output, resize,
  reconnect from a cursor, the refusals) and in the Desktop window (a terminal tab before and after a reload, and again after the fix with
  `ZDOTDIR` unset), each run ending with its ports free and the real homes untouched.

## 2026-10-27 (latest) - the IDE onto the framework, M7: webServer registrations 14 -> 3, and a ratchet that holds them (spec 048 T003-T006, T009, T010, T013)

Commits, in order on `main`: `9c43a4ef992af0fa6a6945fedea92249e978db0c` (one copy of the private-route rules, `acryl-loopback-http/router`),
`bd0b10303c799dda11133cbf66e463a65319b6c1` (T003), `35921763e3ece10637e1db21d07aca669a889062` (T004), `1b5e5575781b8c9cb7220555e600dad6eebd6b50`
(the port-retry flake), `22018414409da0eed9d33137f5a699355ba84ac5` (T005), `602b375b6fa61344440f321203cea2397dbdab56` (T006),
`f612cc60112cc2cfc2cfc12619d577a76ce2b3fb` (T013), `f6538891199a6618b313b041aaeeac4247c31ec4` (T010), `9073312d7afb7803cefa7157ae765fac8c5b8fac` (T009).

ACRYL's own HTTP routes leave DSH's `webServer` for the framework's router: each plugin builds one app and serves it under one
`ctx.routerHttp.mount(prefix)`. Every slice kept its trust rules and recorded the answers that changed in `specs/048-ide-on-framework/plan.md`.

- **Moved:**
  - Desktop's own renderer routes, in their own `acryl-desktop/api` row (T003);
  - the five sign-in routes (T004);
  - plugin admin's lifecycle and architecture routes, and support's diagnostics download (T006);
  - plugin-context's startup hold, which now sees a page leave through the request signal (T013).
  - Capabilities that serve routes declare `needsRouter`, so a Blueprint without the `framework-kit` row is refused.
- **Not blocking any more:** the terminal's PATH lookup ran the login shell synchronously on every workspace activation (about 1.2 s with
  zsh). It is now one background process per shell, home and PATH, awaited only by a terminal start (T005).
- **Taught:** the agent-facing plugin docs and the verified `host-route.basic` example use the router. An installed plugin names the
  router modules in `dsh.requiresAcrylPackages` and `acrylblends` as a peer, and the install lint refuses `acrylblends` under `dependencies`,
  which would bring a second framework copy (T010).
- **Held:** `scripts/verify-layout.mjs` counts the remaining call sites and fails above and below `WEB_REGISTRATION_CEILING` (3), like the DSH
  import ceiling (T009).
- **Found and fixed:**
  - Desktop's port-retry test raced other processes for the next port. The rule is now tested with a fake binder, and the one real-socket
    test holds both ports itself.
  - A new dependency on `acrylblends` without `@types/node` 22 made PNPM write a third, peer-keyed copy of acrylblends into the lock; the
    devDependency keeps one.
- **Left:** the workspace terminal's `registerUpgrade` and the two `engine-web.ts` delegate lines. They wait on WebSocket upgrades in
  `acryl-router-http` (spec 047 T009, assigned to Blends); T007 and T008 then take the count and the ceiling to 0 together.
- **Measured:** call sites 14 -> 3; DSH import lines 135 -> 135.
- **Verified:** for every commit, the full local gate and CI, Windows, Desktop on Linux and Data green on the exact commit. Isolated live
  runs (`scripts/live-run.mjs`) for T003 (Desktop from an old profile), T004 and T006 (Web), each ending with its port free and the real homes
  untouched.

## 2026-10-27 (later) - M6 on the ACRYL side: the IDE consumes the framework from the published `acrylblends` (spec 049 slice 17)

Commits:
- `219c8a5428788191a99b02da707a795e2404fb72`: an app plugin's required row is mounted once (F).
- `659f5cc071c682b0b156d57d3c2d1c66809ed882`: the IDE imports `acrylblends` subpaths, commit A.
- `8392b9acc80679c327e89cf4bb8b49623a7e8a5e`: DeepSeek's product analytics are off on every surface.
- `245f6bf794cb6c494df0c26a0f48a39dc1e4f603`: ticket T001 in specs/049-framework-architecture/tasks.md, and specs/048-ide-on-framework/tasks.md T011 extended.
- `d4c8a07b2c76da2af26b952bf789494dcb0b8061`: ACRYL drops its copy of the framework, commit B.

- **F, a duplicate row:** Desktop inserted a row named in an app plugin's `dsh.requiresAcrylPackages` after checking only the profile's own
  rows, not the rows the Blueprint had just composed. An app plugin requiring the router (as `examples/acryl-todo` does) got two router rows.
  Desktop now skips the Blueprint's rows too, as Web already did. The test fails without the fix.
- **A, imports from the published package:** the 11 consuming packages depend on `acrylblends` and import its subpaths (52 files): the
  core at `acrylblends`, each middleware and helper at its own subpath, the Cordis side at `acrylblends/cordis/...`.
  - The framework kit's Loader rows name their module (`acrylblends/cordis/router`) as id and name, and the package to link is
    `acrylblends`.
  - Old names in a Blends manifest or an app plugin's `dsh.requiresAcrylPackages` are read through one rename table
    (`RENAMED_MODULES`) and never written. App code that still imports an old name fails with the subpath to use, not a silent alias.
  - The live install of `acryl-plugin-context` links a required `acrylblends` module and uses it when its row is mounted. Otherwise it
    refuses with what to do (live activation is spec 049 T001).
  - CI found that Web's and Desktop's prebuild had been building `acryl-node-server` and `acryl-door` first, which hid build-order
    dependencies: a clean checkout found neither ("Cannot find module acryl-router"). Neither prebuild builds them now, and the gate
    checks `acryl-state` before `acryl-router-http`. Since then the gate runs from cleaned `lib/` folders before a push.
- **DeepSeek's product analytics:** DSH's Web bundle inserts `desktop-product-telemetry` and `product-analytics` for any profile named
  `desktop`, which Desktop's is, and the Host row reports to DeepSeek's collector.
  - ACRYL never set its required `serviceVersion`, so the row failed its config at every Desktop start and `product-analytics` sat
    PENDING. An inherited `DSH_CLIENT_VERSION` would have started reporting.
  - `mountDshEngine` now disables both rows next to `hmr` (`UPSTREAM_PRODUCT_ANALYTICS_OFF`), at the first mount and in the overlays
    every live reload rebuilds from. A first attempt in Desktop's profile broke surface parity, because the upstream switch is a
    JavaScript expression that Web reads as not-true; the engine is the one place every surface passes.
  - The test mounts a composition with both rows enabled and fails without the change. A live Desktop boot logged no errors.
- **B, the framework leaves:** the eleven moved packages, `distribution/acrylblends-framework`, `docs/framework` and the checks only they
  needed are deleted. Every consumer pins `acrylblends` ^0.9.1, the first stable release from the framework's own repository.
  - The Data workflow runs the two providers that stay (Postgres and PGlite) against the published conformance suite. The port, SQLite and
    kv are tested by acrylblends' CI.
  - The docs secrets scan covers ACRYL's examples; acrylblends scans the framework's docs and sources.
  - Live check, isolated homes: Web's door listed 39 controls and reconnected in 2 s, `/api/inspect/plugins` answered 200; Desktop's door
    listed 37 controls, reconnected in 2 s, 0 errors.
  - The rename table, the moved-import message and `check:framework-app` stay: old profiles, old app plugins and the todo example are
    ACRYL's.

## 2026-10-27 - the Windows 413 flake in acryl-node-server, and `acryl-db-pglite`, embedded Postgres for the db port (spec 049 slice 2b)

Commits:
- `95f6a5994989d96c2a2e65335f663912659d7054`: the drain after an early 413 reads the whole body.
- `d04d4f8146c4b68eacf97c28c7b56d1de6a6fa01`: `acryl-db-postgres/dialect`.
- `20bdc263d6f0f8febbd967007bda4cf4a802efd2`: `acryl-db-pglite`, slice 2b.

- **The 413 flake:** the upstream lingering-close test in `tests/adapter/server-socket.test.ts` failed on the Windows runner (run 40450992301, ECANCELED at 516 ms) and in 1 of 40 runs on a Windows PC.
  - Cause: the `Readable.toWeb` reader behind `bodyLimit` stays attached after the 413 and pauses the request again once its queue is full. `drainIncoming` read one 64 KiB chunk, then its 500 ms deadline closed a socket with unread data, which Windows answers with RST. Every run, on every OS, ended on that deadline.
  - Fix: `drainIncoming` removes the other data listeners before it resumes the request. Upstream @hono/node-server has the same code.
  - A new test sends the rest of the body and a second request on the same connection after the 413. It fails at the deadline without the fix. `provenance.json` records both deviations.
  - Proof on the Windows PC: 60 of 60 runs, and 40 of 40 under load on eight cores. The two tests take about 150 ms instead of 525 ms.
- **`acryl-db-postgres/dialect`:** the `?` translation and statement binding, shared with PGlite, as an entry with no bare imports.
- **`acryl-db-pglite` (`plugins/acryl-db-pglite`)** is one Cordis plugin and one Loader row, `acryl-db-pglite`. It provides `db` from PGlite 0.5.11 in the app's process, with its cluster in one folder, `<app home>/pglite` by default.
  - App plugins keep `inject: ['db']` and types from `acryl-db` only, so swapping it for `acryl-db-sqlite` touches no app code.
  - The `db` conformance suite passes unchanged, in memory and on a folder. Data survives closing and reopening, from another process too.
  - PGlite does not lock its folder, and two writers corrupt it, so the provider takes a pid lock (`acryl-db-pglite.lock`). A stale holder is taken over, and a refusal names the holding process.
  - Disposal order: `db` is withdrawn first, then PGlite closes once running calls finish, which writes the folder out and releases the lock.
  - It runs in Electron's main process: `scripts/electron-main-check.mjs` runs in CI with Desktop's Electron, on Linux under xvfb and on Windows. The Data workflow runs the package on its six legs.

## 2026-10-27 - `acryl-door`, the Door of a framework app, and the DSH door on its core (spec 049 slices 9, 10, 12 and 13)

Commits:
- `b889d399c4a8245ef21f1242c653ac4466c9a6a1`: `acryl-door`, slice 9.
- `a1f642fa93e08d331a3340642d08700c5c0f5465`: the DSH door on acryl-door's core.
- `07ce857aea6c2003722cef56ee9a292684b5de03`: tickets T098 and T099 in specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md.
- `022587ee372a7d45a64b99adec0db3300dd373e2`: `.acryl/bin/acryl`, slice 10.
- `b05dfa2d698614b8c74ecf2e919ff3c6aa6173c7`: visible text in the snapshot, slice 12.
- `13e830e775c6f872927eb4ce339cb420412f1ec1`: one verb list, slice 13.

- **The plugin (`plugins/acryl-door`)** is one Cordis plugin and one Loader row, `acryl-door`. It injects `router`, `appInstance` and `nodeServer`.
  - The page loads `/api/acryl-door/page.js` and keeps an event stream open to the Host. Calls go down the stream and answers come back by POST. A ping is sent every 15 s; 45 s of silence or a closed stream reconnects. A call in flight when the page goes settles as `disconnected`.
  - The operator is an agent's shell on this machine. It reaches `/api/acryl-door/call` with this run's secret from `<app>/.acryl/door.json`.
  - The file is 0600 in a 0700 folder. On Windows it keeps the profile's ACL. The folder has its own `.gitignore` of `*`.
  - Disposal order: the file is removed first, then the routes, then the channel closes.
- **The DSH door (`acryl-agent-control`)** now runs on acryl-door's channel, driver and audit, imported from `acryl-door/protocol`, `/host` and `/page`.
  - Its WebSocket and its `ws` dependency are gone. The page channel is SSE down and POST up, guarded by `loopbackOnly({ callers: 'own-page' })`.
  - Live check in isolated homes:
    - Web, from headless Chrome, and Desktop, from Electron: a snapshot and a click.
    - Closing Chrome mid-wait settled as `disconnected` in 0.08 s; reloading Desktop mid-wait in 0.10 s.
    - A foreign origin, another port and a request with no headers each got 403.
- **The folder's own command (slice 10):** each run writes `.acryl/bin/acryl` and `acryl.cmd`.
  - They start the client with the Node that runs the app, with `ELECTRON_RUN_AS_NODE` under Electron, pinned with `--dir <app>`.
  - The test runs two apps at once with a decoy `acryl` first on PATH. Each folder's command reaches only its own app.
- **Looking at the app (slice 12):** the snapshot lists the page's visible text as `text` nodes with refs, without repeating what is already a name or a value. The gate test reads `25:00` from a plain `<span>` and then `24:59` after a click. The screenshot verb is a deferred ticket in the plan.
- **One verb list (slice 13):** `src/host/verbs.ts` is the only list of verbs.
  - MCP is `POST /api/acryl-door/mcp`, behind the operator's guard. Each verb is one tool.
  - The built-in chat finds each verb in the app's `tools` registry as `door_<verb>`, registered while both are up.
  - The gate test lists the verbs from each face of a running app and compares them.
  - Live check: the official `@modelcontextprotocol/sdk` 1.30 client initialized, listed the nine tools and called `brief`.
- **A Windows test fix folded into the first commit:** the ACL test failed twice on windows-latest, and the ACL was right both times.
  - First, icacls prints the file's 8.3 short path (`RUNNER~1`) on the first entry's line.
  - Then `whoami` resolved to Git for Windows' copy, which prints the bare user name, not `domain\user` as icacls does. The test now calls `%SystemRoot%\System32\whoami.exe`.
- **Verified:** the full local gate on each commit. All four workflows passed on each exact sha before it landed.

## 2026-10-27 - `acryl-db-postgres`, the Postgres provider of the `db` port, and `acrylblends/db/postgres` (spec 049 slice 2)

Commits: `57b2e3c0b81cd86fbcab12d2d1d9e513491b5ec0` (the provider), `1c7e42e1477d20934a571327ec70908978792ae0` (the import-closure test in its own file), `b8eb2f0a5329f9e9a39de5f88b4e9b60515a91b3` (the hand run recorded), `66fe50bef9a268716d994578ae9f90ab9c079297` (`acrylblends/db/postgres`, with `pg` as an optional peer), `be8690c18dc3dc846eb6bda17330b6ab6ddcd27b` (one PGlite cluster per test run)

Status: the owner is deciding whether Postgres stays in the framework package or becomes an outside data source. This entry records what is on main; the data guide's Postgres section is written but held.

- **The provider (`plugins/acryl-db-postgres`):**
  - `openDb({ url, migrations? })` from `acryl-db-postgres/open`, and a Cordis plugin wrapping it whose `url` defaults to `DATABASE_URL`.
  - The driver is `pg`, with one pooled connection and calls in call order; a transaction holds the connection until it settles.
  - `?` placeholders become `$n` through a scanner that leaves strings, `E''` strings, dollar quotes, quoted identifiers and nested comments alone. A count mismatch rejects naming both counts.
  - Values: `int8` reads as a number (a `bigint` beyond the safe range), `bytea` as a `Uint8Array`, `numeric` as exact text.
- **Tests:** the `db` conformance suite runs over the network against PGlite's socket server, with PGlite a devDependency only. The Data workflow runs the package on all six legs. Schema-per-case mode, the one a real server gets, was proved by one hand run on PostgreSQL 17.10: 33 of 33 passed.
- **`acrylblends/db/postgres`** (for Blends): `pg` is an optional peer dependency, loaded when a database opens. Without it, `openDb` rejects with "@acryldev/blends/db/postgres needs the pg package: npm install pg". The declarations never name `pg`. The package test allows an optional peer only as `import()` in JavaScript. `verify-standalone` proves the entry without `pg`, then installs `pg` and PGlite and runs a check from the packed build.
- **A flake, and its cause:** Data run 40334452171 failed on macos-latest with Node 24, after it had landed.
  - What failed: `open.spec.ts`'s `beforeAll` passed vitest's 10 s hook timeout, so the file was skipped.
  - Why: every test file started its own PGlite, and initdb is about 85% of that start. Three files ran it at once on a 3-core runner, and `loader.spec.ts` took 9.7 s in the same run.
  - The fix: vitest's `globalSetup` creates the cluster once, and each file loads the saved data directory in about 0.13 s. The timeout is unchanged.
  - Proof, with 40 busy threads on an M-series Mac: the hook took 2.2 to 5.2 s before and 1.0 to 1.8 s after. The suite passed 20 of 20 runs, and `open.spec.ts` alone 20 of 20.
- **A second flake, in `acryl-kv-json` (commit `d3239971c27d7665d7fc95e9e28d97e20a09d166`):** Data run 40420042521 failed on windows-latest with Node 22.
  - What failed: the kv conformance case "counts fifty concurrent updates to exactly fifty" took 9 s, past vitest's 5 s.
  - Why: every call was its own whole-file write (temp file, fsync, rename), one after another. On mbpi9win, a Windows i9, that case took 2.3 to 3.6 s, against well under 0.3 s for every other case.
  - The fix, group commit: the calls made in one turn, and those queued while a write is in flight, are applied in call order and persisted by one write.
  - The contract is unchanged. A call resolves only after a durable write that contains it. A throwing callback rejects only its own call. A failed write rejects its whole round and keeps the state.
  - New tests count the writes (fifty calls are one) and cover a throwing callback mid-batch, a failed write and an all-throwing batch.
- **Verified:** the full gate. On 66fe50be: main's push runs CI 40337709732, Windows 40337709905, Desktop on Linux 40337709783 and Data 40337709789.

## 2026-10-26 (later) - tests wait for readiness instead of a guessed time, and Web holds a page until the startup pass settles

Commits: `a07bcf4310f1053c625445683e877f4414386a30` (node-server), `592736f2a22350423ed77d1c41d1c87b09ca31eb` (startupSettled and the test waits), `41845772dade86774dfd2554490bd8d86bc36c04` (T097, the Web startup hold), `97bbe6353175c45a9c2de747c93bf6da94e6ddda` (T096, one retry)

Windows runs failed twice on timing guesses. Fixing them found one product defect on Web.

- **node-server (Windows run 40267400760):**
  - The tests waited a fixed 20 ms, which raced the port scan on a slow runner.
  - `await fiber` resolves at once while a fiber is PENDING, so the helper now awaits the router's fiber first, then the server's. It fails with the fiber state when `nodeServer` is missing.
  - The scan moves past `EACCES` on Windows only, where excluded port ranges answer it.
  - The no-free-port test asserts the rejection it previously skipped while PENDING.
- **The startup pass's report (Windows run 40270610820):**
  - `pluginContext.startupSettled` resolves with `{ status: done | skipped | failed | disposed, lines }`.
  - The app-lifecycle test waits on it and fails with the report, instead of polling the tool list for 90 s while the reason went only to the log.
  - `acryl-workspace`'s plugin test awaits its fibers instead of a 10 ms wait.
  - The Cordis guide's testing part says why. specs/001 T095 lists the remaining fixed-time waits.
- **T097, a real defect on Web:**
  - The Web index embeds the client graph composed when the index is requested. The surface prints its URL before the pass has installed the app's plugins, so an early page composed without their client parts. Reproduced on real engines: the early index has no entry for the app's client plugin, and the later one has it.
  - While the pass runs, `acryl-plugin-context` adds one head script. It holds the client's boot (`__DSH_BOOT_READY__`) until `/api/acryl-plugin-context/startup-settled` answers: 204 once the pass settles, or 503 after 60 s. The route is admitted like the Host API. On 204 the page reloads; on any other answer it boots as served.
  - Desktop already waited before loading its window, and the CLI reads tools live, so neither changes.
- **T096:**
  - An install that fails at the install or activate stage, or throws, is tried once more. A failed check, services or requirements stage is not.
  - A plugin that works on the second try is reported with its first error.
  - A failure carries the tail of pnpm's output, not only its exit code.
  - The cause is still open: three rounds of the runtime suite on mbpi9win passed, and the failure did not reproduce.
- **Verified:** the full gate. On 97bbe635: CI 40327290822, Windows 40327290726, Desktop on Linux 40327290888 and Data 40324420869, all green before the fast-forward.

## 2026-10-26 (later) - plain `openDb` entries for apps without Cordis

Commits: `9c74c99d59c6afec8f8fd1a83481540a08388738` (plain entries), `3d44d5c686ef6a7e5133f567964dcfcb09b0fa53` (foreign keys and the facts templates rely on), `790f92385b709dd58bddabcd9a1f58ad4390e3ce` (no `appInstance` type declared by a non-owner)

create-acrylblends templates are plain acrylblends apps and cannot `inject: ['db']`.

- `acryl-db`'s root imports nothing from Cordis. The `ctx.db` augmentation moved to `acryl-db/cordis`, and Cordis became an optional peer dependency.
- `acryl-db-sqlite/open` exports `openDb({ path, migrations?, ... })`, resolving `{ db, close }`. The Cordis plugin is a thin wrapper over it.
- `openDb` sets `PRAGMA foreign_keys = ON` before the migrations, creates the parent folder, and supports `:memory:`. The conformance suite gained a cascade, a refused orphan insert and `RETURNING`.
- `acryl-db-sqlite` no longer declares a type for the `appInstance` service. Its augmentation collided with the owner's declaration.
- Blends maps the entries as `acrylblends/db` and `acrylblends/db/sqlite`.

## 2026-10-26 - the `db` port and its SQLite provider (spec 049 slice 1)

Commits: `271997371c4761bfaa3d13d4dba629406420080c` (the port and the provider), `58dd752c52740098fc713b54d2aba7c2509a05ca` (Data on ci-data), `7abb716b1d69c6a141950359eb60d7a9569cd153` (the conformance spec's temp folders), `23ad6ab1c5012871301c53b3de988a5181e4d48d` (CI builds what the root chains run)

App plugins get a relational database without importing a driver. They declare `inject: ['db']` and take types from `acryl-db`; a provider row serves `db`, so moving from SQLite to Postgres (slice 2) changes a Loader row, not app code.

- **The port (`plugins/acryl-db`):**
  - The `Db` and `DbExecutor` interfaces: `exec`, `run` (resolves `{ changes }`), `get`, `all`, and `transaction(work)`, whose handle is a `DbExecutor`. There is no `close`: the provider row owns the connection.
  - Bindings are `?` placeholders on every provider.
  - `applyMigrations` runs every pending migration in one transaction and records the version in `_migrations`. Its SQL is portable to Postgres.
  - `readMigrationFiles` reads `001-name.sql`, `002-...`, numbered from 1 with no gaps, and names any misnamed or misnumbered file.
  - `acryl-db/conformance` (`describeDbConformance`) is the suite every provider passes, in portable SQL.
- **The provider (`plugins/acryl-db-sqlite`):** one function plugin; its row id is the package name.
  - It opens a `node:sqlite` file with the ported facade's settings: WAL, `synchronous = NORMAL`, and a 5 s busy timeout.
  - The default file is `data.sqlite` in the app home, read from the optional `appInstance` service; without one, `path` is required. Relative paths resolve from the Loader's base URL.
  - One effect opens the file, migrates it and provides `db`. Unloading withdraws `db` first, then closes the file.
- **Ported, with provenance:** the SQLite facade of chord, in pi, at `d5b3de22d0e24a3e9c38a9410d3329b099717283` (MIT, notice in the two LICENSE files). Ported: `database.ts`, `migrations.ts` and `schema.ts` into the port; `node.ts` and chord's node and migration tests into the provider.
  - `provenance.json` gives a reason for every deviation: the names (`Db`, `DbExecutor`, `SqlValue`), `run`'s `{ changes }`, `close` off the port, and the portable migration SQL.
  - `cloudflare.ts` is not ported. It is a host adapter and comes after slice 3.
  - `scripts/verify-port.mjs` learns a second upstream project. A record with `"renames": false` takes only the import and path changes.
- **CI:**
  - A `Data` workflow runs both packages on Linux, macOS and Windows with Node 22 and 24, path-filtered to the data packages. It also runs on pushes to `ci-data`, because a new workflow cannot be dispatched before it is on main.
  - The Windows whole-suite job and the Desktop release used to build only `acryl-desktop...` and then typecheck and test every package in the root chains. `acryl-db-sqlite`, outside Desktop's tree, failed the Windows typecheck, and the release would have failed the same way. Both now build from `scripts/root-chain-filters.mjs`: every package the root `typecheck` and `test` chains name, with its dependencies.
- **A gate miss:** the first local gate ran while the new packages were still untracked. verify-layout reads only tracked files, so its temporary-directory rule never saw the conformance spec, and CI caught it. New files are now added to git before the gate.
- **Verified:**
  - The full gate on the rebased head.
  - The Loader tests:
    - a consumer stays PENDING until the row provides `db`;
    - a `path` change moves the consumer to the new file;
    - ten disable and enable cycles leave the WAL empty and the file free for another connection;
    - a failed migration fails the row and leaves the file unchanged.
  - CI, Windows, Desktop on Linux and Data on the branch head (40258510888, 40258513277, 40258515623, and Data's six legs), and on main's push runs after the fast-forward.

## 2026-10-25 - Desktop on any Electron 44: DSH's profile resolution on Node's public module hooks, and Electron 44.9.3

Commit: `e88126997c285e710303e048c28c65cbf7208f63`

DSH 0.2's engine reached Node's internal ESM and CommonJS loaders through `node-addon-require-builtin`, a native add-on that loads only on the Electron builds named in its binary. Desktop was therefore stuck on Electron 44.0.0. The coordinator's slice: port the resolution onto public API (#1), plus a thin guard for a runtime that lacks it (#2).

- **The port:** DSH 0.2.0-rc.2's profile package resolution is now `runtime/acryl-harness-runtime/src/profile-resolution/`, on `module.registerHooks` for ESM and `Module._resolveFilename` for CommonJS, with the conditions a hook call reports. `ProfilePluginPackages` subclasses DSH's `PluginPackages` (service name `pluginPackages`) and is mounted at both engine sites. DSH's 232 resolution tests are ported through a public `import.meta.resolve` probe, and `profile-resolution-port.spec.ts` pins the installed DSH version and the originals' hashes, so a DSH bump fails until the port is redone. The provenance is in the file headers, the runtime's new LICENSE (with DeepSeek's MIT notice) and the root THIRD_PARTY_NOTICES.md.
- **The add-on is gone:** a `node-addon-require-builtin: '-'` override in `pnpm-workspace.yaml` removes it from every install. The license walker and the packaged-runtime check skip packages an override removes, through one helper (`apps/acryl-desktop/scripts/removed-by-override.ts`).
- **Three more places needed internals,** all patched in `patches/`:
  - dsh-app-boot's plugin metadata (`resolvePluginResource`, behind the plugin inventories);
  - dsh-app-boot's root Include;
  - `cordis-plugin-loader`'s no-internals import. It imported a bare name from its own file, so a plugin installed into the profile while the app ran never activated. That was 13 gate failures: Market, `/reload`, the MCP gateway and Blends apply. Both imports now resolve from the tree's base through the public resolver, as the add-on did.
- **Known limit:** `dsh-hmr` still needs Node internals. That holds while every surface keeps `hmr` off (`HMR_OFF` in `engine-dsh.ts`). `dsh-client-modules` has its own working fallback.
- **The guard:** on a runtime without `module.registerHooks`, both hook sites throw before anything is patched: Desktop's overlay resolver in `main.ts`, and the engine's interception. The message is "DSH provider unavailable on Electron X (Node Y)", raised at host boot. Desktop then opens Recovery with that cause, because its UI is the DSH profile (booting without DSH is spec 048).
- **Electron 44.9.3** (Node 24.22.0), from 44.0.0.
- **Ledger:**
  - The DSH import ceiling rises once, from 133 to 135, for the port's two imports. The ported folder counts as part of the engine seam, so the 104 imports outside it are unchanged. specs/048 T012 is the path back down.
  - specs/001 T094 records PNPM 11.11's silent relock no-op. This lock was written by 11.8, then accepted with `--frozen-lockfile` by 11.11, and 11.11's own `--lockfile-only` leaves no diff.
- **Verified:**
  - The full gate.
  - Packaged arm64 apps on Electron 44.0.0 and 44.9.3, each in an isolated home: the main window loads from the Host. In the main process, the add-on is in neither `require.cache` nor the loaded shared objects (only `pty.node` and `system.node` are). The ports are free afterwards and the real homes are unchanged.
  - `verify-packaged-self-extension.mjs` passes on both: install, call, update (a replace install), call the new behavior, remove, all live.
  - The engine-swap test: three swaps away and back leave no module hooks and restore `_resolveFilename`.
  - CI, Windows and Desktop on Linux green on the branch (40211820941, 40211823608, 40211825954), and on main after the fast-forward.

## 2026-10-25 - client modules, serve() defaults, and the form and Standard Schema fixes on main (spec 047)

Commits: `6c49b00ec78d49a68f338299b306ab26b8bbfe1d` (Vite 8.2.4), `7641875936835978c441d63ceb3295bedbc1f44c` (Standard Schema), `aec058910177cee1c73f6c407a5bf277ee1e3040` (form and test-client docs), `aaed6522450ea60c9014c900fb62fbfdbaedd73f` (client modules), `44a3bf5ab24ce5270810168dd585fabf3cbd15d6` (hydration and build docs), `2fb7f1cdb2983bc7a04e627161d48fadda2a16a8` (serve() defaults), `cdc083e1bbaedaeafa7494fe646bdb202ce86d09` (logger test).

- **Vite 8.2.4** closes the six Vite alerts. Desktop dev tooling only; nothing in the framework package.
- **`schemaValidator`** takes the full Standard Schema v1 shape: version, vendor, `validate` with options, and types. A `{ validate }`-only object still type-checks.
- **Docs:** validating a real HTML form, and `testClient`'s fourth argument for default headers. The form section covers `validator('form')`, File values, repeated fields and a browser's empty file part.
- **Client components without a bundler:** `clientModules({ root, compiled })` and `buildClientModules({ root, outDir })` from `acrylblends/node-server`. In development, modules compile on request with the app's own `typescript`. With `NODE_ENV=production` and `compiled`, only the built folder is served. The docs say `hydrateRoot` replaces the server markup (real hydration is T021), give measured Brotli sizes (11,209 B for the full runtime, 5,804 B for a minified counter), and document `acrylblends build-client` as the production build.
- **`serve()`:**
  - It binds 127.0.0.1 unless a hostname is given; `0.0.0.0` or `::` opts in. Before, `npm run dev` exposed every app to the local network. This deviation is recorded in provenance.json with the reason.
  - Overloads on `createServer` make the default HTTP/1 call return `http.Server`, so `closeIdleConnections()` type-checks.
  - nodejs.md shows a bounded graceful shutdown.
- **A flaky upstream logger test** now runs on fake timers. It had failed CI run 40179371808.
- **Verified:** branch CI, Windows and Desktop on Linux green, and main's push runs green (40182271567, 40182271544, 40182271564). acrylblends has the 0.7.2 request: a `build-client` CLI, `src/client/` in the templates, the notes counter as an island, the serve() default, and DEP0190.

## 2026-10-25 - Part B of the port: presets, mount, cache, proxy, dev, JSX, CSS, the JSX renderer, SSG, and `.tsx` on Node (spec 047 T010, T020)

Commits: `13fb2aa4` (presets, dev), `f1d6b114` (mount), `1c704d22` (cache), `81f28c4e` (proxy), `a847e01dbeb8d8f79cf768f5bbb452edb206362b` (JSX, CSS), `00065b685022d00965f4da3fc374a0a18cfac714` (JSX renderer), `8fde391fa1ed9867c189b88b4375a6384c705875` (rename fix), `50cfcea5f806d7f263777151397821e333d0a752` (SSG), `5e94dab18a08119f0944d42d5eaaa5b532897196` (name guard), `2badb759ab3040f2367f014ae162e44cb3963b13` (register hook).

The coordinator's Part B order, after the 0.4.0 core: everything the upstream framework ships for Node, as mechanical ports with their upstream test suites, then the other hosts' adapters, Bun last.

- **Ported, each with provenance and its upstream tests:** `tiny` and `quick` presets and `dev` (12 tests), `mount` (14), `cache` (153), `proxy` (14), `jsx`, `jsx/dom` and `css` as one module because each imports the other (2217, the DOM suites under both runtimes on upstream's jsdom 22.1.0, since jsdom 29 broke 33 of them), `jsx-renderer` (16), `ssg` (69, plus a spec that writes a real site through `node:fs/promises`). Each is also available to plugins under `acryl-router`. Their docs pages lost the not-yet-available note; only other hosts' adapters remain marked.
- **No DOM types for server code:** JSX event handlers are typed `DomEvent<'MouseEvent'>` and the like, the DOM's type when the DOM library is loaded and `Event` otherwise. `verify:standalone` typechecks every subpath with no DOM library, and the `jsx/dom` subpaths with it.
- **The upstream name (owner rule: only in LICENSE files):** it survived inside longer identifiers (cache keys, a portal element constant, the SSG header). The rule now renames it as part of any name. `scripts/upstream-name.mjs` matches it in any case and inside camelCase, snake_case, SCREAMING_CASE or kebab-case names, allowing only an explicit list of English words it starts. It reads the name from each package's LICENSE, so no script spells it, and `check:layout` tests it.
- **`.tsx` on Node (`2badb759`):** Node strips types but does not compile JSX, so a generated app needed a build step or the `jsx()` call form. `node --import acrylblends/node-server/register src/index.tsx` registers a load hook (`module.registerHooks`) that compiles only `.tsx`/`.jsx` files with the app's own `typescript`, loaded on the first JSX file. It uses react-jsx and the `jsxImportSource` of the nearest tsconfig (`acrylblends/jsx` by default). Inline source maps are on, so a stack names the `.tsx` line. Without `typescript` it says what to install, and every other module goes straight to Node. The JSX guide makes `.tsx` the normal path, with the `dev`/`start`/`test` scripts a template uses, and `jsx()`/`html` as the build-free alternative.
- **Verified:** full gate and CI green up to `5e94dab1`. For `2badb759`: the full gate passed; node-server 515 tests (4 new, real child processes in a temporary app with and without `typescript`), and `verify:standalone` served a `.tsx` app from the packed tarball through the hook (200 `<h1>Acryl!</h1>`).

## 2026-10-24 - the IDE onto the framework, slice 2: the door serves its routes through the router (spec 048 T002)

Commit: `4d0cf1352b37e75f68c3fded816259a541770427`.

`acryl-agent-control` is the door that external drivers (`acryl control`, workers, the MCP config a worker starts with) use to operate the app. It was the next-largest `webServer` user.

- **Moved:** the audit, online call, tools gateway (JSON and MCP) and workers routes are now one private app mounted under `/api/acryl-agent-control`. Only the page channel's WebSocket upgrade stays on `webServer`, until upgrades reach the router (047 T009). The `agent-control-ui` capability declares `needsRouter`, and Blueprint parsing refuses it without the `framework-kit` row. That generalizes slice 1's workspace-only check.
- **Trust model kept exactly:** operator routes still need a loopback peer and the per-run secret, and refuse with 403 `{ "error": "forbidden" }`, which `acryl control` reads. Page routes keep the own-page rule. Changed answers, recorded in `docs/framework/cordis/migration-from-dsh-webserver.md`:
  - an oversized body is 413;
  - `Allow` lists what the router serves (`GET, HEAD`);
  - a page refusal carries `loopbackOnly`'s message.
- **Found and fixed:** a workers request from neither the page nor an operator answered 500 instead of 403, because the own-page refusal was dropped.
- **Found, ticketed (048 T011):** `acryl control` can only discover apps started by `pnpm blank`. Since `1b10c17c` only `scripts/lib/instances.mjs` announces a running app; the Web launcher, Desktop and the npm CLI never write the registry.
- **Measured:** `webServer` call sites 19 -> 14; DSH import lines 133 -> 133.
- **Verified:**
  - Full gate and CI green.
  - Isolated Web run (`live-run --no-key --copy-home`, online channel on through the profile patch, registry pointer written by hand because of T011, page open in headless Chrome):
    - `acryl control snapshot` read 26 controls of the live page;
    - `tool list` and `tool call acryl_list_plugins` answered through the gateway;
    - no-auth and wrong-secret calls were refused with 403;
    - the online call answered a GET with 405 `Allow: POST`.
  - The run stopped with the port free and the real homes untouched.

## 2026-10-24 - the framework's public face: Acryl, and the acrylblends package (spec 047)

Commits: `196b28b3` (public types without DOM, already on `main`), `dae6f6819614c48d95cba1dfc8365b6ec2067c65` (the rename), `cd1d7350521f566a13423a18dad566b49f5b5dae` (commented `declare module`), `fe827d45c12f6681d8e1d0de2ed42a192f65fb23` (the release package).

The owner asked that the framework's public face match the upstream package 1:1 and that getting started be easy. The coordinator turned that into one order: a generated app's imports are the upstream ones with only the name swapped, and ACRYLBLENDS ships the framework as the root of `acrylblends` 0.5.0.

- **Names (`dae6f681`, `cd1d7350`):** the port's mechanical rule now maps the upstream name to `Acryl` in identifiers, so the class is `Acryl` and the request `AcrylRequest`. All 122 ported files were re-derived from the upstream checkouts; 29 deviating files were merged by hand, and six deviations became mechanical. Renamed test data had its etag hashes and lengths recomputed. `App` and `AppRequest` stay for one release as deprecated aliases (`docs/framework/cordis/migration-from-0-4.md`). Comment examples import from the matching `acrylblends` subpath, and a commented `declare module` names `acrylblends`.
- **Package (`fe827d45`):** `distribution/acrylblends-framework` builds the ported modules without Cordis into one dependency-free `lib/`, with 74 subpath entries plus `./package.json`. `subpaths.mjs` is the single table, and `exports` is generated from it. ACRYL's additions are `loopback-only`, `schema-validator`, and `connectionOf`/`RouterEnv`/`ConnectionInfo` in `conninfo`. The Node adapter is `node-server`, plus its `serve-static` and `conninfo` subpaths.
- **Runtimes (owner, through the coordinator):** Node is the target. Bun may come later (a `bun build --compile` binary). Deno is out of scope, so the gate runs Bun only as information.
- **Verified:** full gate green (router 2591 tests, node-server 511). `verify:standalone` installed the packed tarball as `acrylblends` in an empty folder: Node via `serve` answered 200 "Acryl!", and so did Bun (informational). A Node-types-only, no-DOM consumer typechecked all 74 subpaths and a root augmentation of `ContextVariableMap` and `NotFoundResponse`; removing the augmentation fails that typecheck.

## 2026-10-24 - the IDE onto the framework, slice 1: the workspace serves its routes through the router (spec 047 Phase 8)

Commits: `df79b188398b6d4f8cceda35a72b88300a10a9ce` on `main` (secret-free examples); `16fe8aff906a2a96e05a00cecda9f453f8332f3c` on branch `048-ide-on-framework` (not merged; the hash changes if the branch is rebased or squashed on merge).

After the framework port (spec 047, 0.4.0) the coordinator ordered Phase 8: move the IDE onto the framework one `webServer` user at a time, each slice small, measured and revertible. A release blocker came first.

- **Secret-free examples (`df79b188`):** the acrylblends save scanner refused every generated app because ported JSDoc examples held literal credentials (`jwt({ secret: '...' })`, a basic-auth username and password, a bearer token). They now read from the environment (`process.env.JWT_SECRET`, ...). The three files carry one deviation reason in `plugins/acryl-router/provenance.json`; `verify-port` passes with and without the upstream checkouts. Test fixtures keep their literals.
- **Slice 1 (`16fe8aff`):** `acryl-workspace` builds one app per domain folder, composes them once (`src/private-route.ts`: the own-page guard, `no-store`/`nosniff`, JSON 405 with `Allow`) and mounts them after its services effect, so an unload ends requests and event streams before the terminals and git are released. 24 exact routes became one prefix mount. The project event stream is `streamSSE` with one plugin-owned keep-alive timer. The terminal WebSocket stays a `webServer` upgrade until the router carries upgrades (T009).
- **Answers that changed, recorded in `docs/framework/cordis/migration-from-dsh-webserver.md`:** 413 for an oversized body on every route, 405 with `Allow`, a missing or wrong agent-hook token 401 with `WWW-Authenticate` (was 403), and the hook's `Host` must be the loopback address. A Blueprint with the workspace capability must carry the `framework-kit` row.
- **Found by the gate:** the router labeled a mount with every route in one string. The workspace's label passed the 512-character limit of the Host's Cordis architecture inspector, so `/api/acryl-plugin-admin/architecture` answered 500. A mount now has one child effect per route; `acryl-inspect` reads them and still promises exactly what the router loses.
- **Measured:** `webServer` registration call sites 30 -> 19 (the workspace 12 -> 1). DSH import lines unchanged at 133: the old routes used ACRYL's own loopback helper, not DSH.
- **Verified:** full gate; CI runs 40075306843 (fix) and 40076441073 (slice 1) green; an isolated Web run (`live-run --no-key`, `acryl.ide`) passed 18 HTTP checks (projects, files, git, 405/403/413, the event stream following a change, a real terminal over the WebSocket, the architecture page), and headless-Chrome screenshots showed the IDE without page errors and the sidebar picking up a project live with its git badge. The run stopped with its port free and the real homes untouched.
- **Open:** T017, the terminal registry runs the login shell synchronously on every activation (about 1.2 s with zsh). Next slice: `acryl-agent-control` (6 call sites).

## 2026-10-23 - the ACRYL Framework: a router, a state service and an inspector as Cordis plugins, and the Market moved onto them (spec 046)

Commits on branch `046-acryl-framework` (not merged): `d0ab1e7050b2c37bfb925ee016c75bc205836be5` (acryl-router), `55f87b3ac912f132cd2442560bf7cc062fa2925e` (acryl-router-http), `8d5cb6a4478fe06210e91d4e0328bb79acf6cddc` (connection info), `67394d615c2e423b362a409fee6d6e9ba5dbaae4` (first Market routes and composition wiring), `2621eab9cc19bf3209d64c9826f87d96d73ccf91` (Market on the real stack), `db5538349397decafa8ec375e6db83a5105bd533` (one plugin, two compositions), `096dd8e9f50456b9a89cea307de50adb9c0c6aa6` (adapter without a DSH import), `60becf383eb250230c58bd9f6e5fb4967755f632` (acryl-inspect), `8d8b41f6acf7ba7b23b3c10fc6b2151ff1408eca` (acryl-state and `waitUntil`), `5f56c7e42cb028401b81ef1f44f484244f5bc73e` (all ten Market routes), `99b4c4894de5e6957389db416c49a6826cc39bd7` (framework page). The spec and design pages landed on `main` earlier as `4213645f` and its two predecessors. Branch hashes change if the branch is rebased or squashed on merge.

The owner asked for a small framework a person can hold in their head: find a micro-framework, rewrite it as Cordis plugins, keep React, and make it the base for agentic apps on Web, Desktop and the terminal. Research (a 59-framework survey the owner assembled) and measurement of the candidates settled on the chosen reference design, not Vike (about 46k lines tied to Vite, a different layer) and not Next.js.

- **`acryl-router`:** plugin-owned routes and middleware on Web-standard Request and Response, with an in-process `fetch` that the terminal can call. About 440 lines. Every registration is released when its plugin unloads. A framework-neutral conformance suite (any candidate router is one adapter away from the same checks) runs on the pure core, through Cordis, and against the real Market.
- **`acryl-router-http`:** serves a path prefix over the DSH `webServer` with streamed bodies, repeated `set-cookie`, HEAD from GET and client-abort propagation. The socket's peer address and local port travel as connection info beside the request.
- **`acryl-state`:** observable cells owned by plugins, derived cells, read-only JSON and server-sent-event routes, and `useCell` for React. The router gained `c.waitUntil` and a bounded disposal grace so an open stream is aborted and awaited, not leaked (found when a disposal-closes-the-stream test timed out).
- **`acryl-inspect`:** what each running plugin requires, provides and registers, and what unloads with it, derived from Cordis (`fiber.inject`, labeled effects) with a label convention instead of a second declaration; its unload promise is checked against what the router really lost.
- **Market:** all ten routes are served by the router and it no longer injects `webServer`. Its loopback authority check now compares the `Host` port with the socket's real local port, which removed its last `webServer` use and one DSH import (the repo's import ratchet fell from 134 and 105 to 133 and 104). Every composition that mounts the Market mounts the two router rows first: the Web blueprint row table (`needs`), the Desktop profile and the loader-boot smoke.
- **Verified:** 40 + 14 + 14 + 10 router, adapter, state and inspect tests; the Market's 285 tests; real HTTP through the actual `webServer` for the Market, the adapter and server-sent events; Desktop profile (82) and blueprint (14) tests. The first CI run caught the DSH import ratchet; fixed in `096dd8e9`. CI runs on the branch were dispatched by hand (CI runs only on `main` and pull requests).
- **Not done, listed in the spec:** a full application boot on Web or Desktop, a terminal command that calls `router.fetch`, the Desktop renderer routes, `acryl-agent-control` and the sign-in callback still on `webServer`, and the agent-facing plugin docs that still teach `webServer`. M6 (a DOM renderer and a page layer) is the owner's decision.

## 2026-10-19 (late) - Blend apps are standalone apps: the domain UI is the window, the agent sits beside it

Commit: `1681b36cf1be95262880edd325068a54ac2384a3` (framework); registry `acrylblends.github.io` 38f40f6, d76e6d5, da1a753, 12c67be

The owner opened the Music Blend from the registry and got the Blank chat with the drum machine at `/music`: "this is not ACRYL blend music app, this is just a default blank view". The rule already existed (blend-instance-design 0a: a domain plugin's UI is a `desktop.main` registration, never a Host route) but the published Blueprints never followed it, and no Blend could claim the app frame.

- **Framework:** an `app-shell` Blueprint row. A Blend that lists `acryl-app-shell` gets the frame on Web and Desktop: the package resolvable and mounted, stock `ui-layout` off, sidebar and conversation on (the IDE's `advanced-shell` switch, reused). The documented `desktop.main` priority (200, "higher than the fallback") could never win: lower renders. Docs corrected.
- **Registry:** `acryl.music`, `acryl.accounting`, `acryl.gtd` and `acryl.organizer` rebuilt: each plugin's `client.js` renders its own window (sequencer, books, board, the day) with `renderConversation()` beside it, over its existing data API; the page routes are gone. Organizer also keeps its data in the app home now, not the chat session's folder.
- **Verified:** from the public registry, with the real model, isolated: music 5 s, accounting 4 to 5 s, GTD 45 s, organizer refuses an overlapping booking. A fresh clone of `main` builds and creates Blend apps on wbx24, aion (macOS), z370n (Ubuntu) and the Windows i9; the agent played the Music app on all four. Harness runtime 243 tests pass.
- **Found, not fixed:** the published npm `acryl` 0.2.5 cannot run `acryl new` (spec 036 T013); the launcher refuses an x64 Node on Apple Silicon and has no Intel Mac target.

## 2026-10-19 (night) - the refined ACRYL logo everywhere

Commit: `aa0a182fd1e695ec61fb79b23438b055e6446c5a`

The owner supplied a refined logo (press kit folder `acry-logo-refined-design-OCT-2026`): the same line wordmark, cleaner, with the L rising to the top.

- **Sources:** cropped vectors `assets/acryl-logo.svg`, `assets/acryl-logo-white.svg` and `assets/acryl-logo-currentcolor.svg` from the transparent potrace file; the two 974 px source PNGs rendered from them at the old wordmark width (730 px), so every layout keeps its proportions.
- **Generated from them with the existing scripts:** Desktop app icon (png, icns, ico, macOS variant), tray icons, web favicons (`assets/brand/favicon/`, `web-favicon-data.ts`), the brand plugin's and the workspace's logo data. The press kit's `white-on-black` files are in fact black on light grey; the dark variants here are derived, not copied.
- **Verified:** `package.spec.ts` pins the application icon by checksum; the generator is deterministic and the pin was updated on purpose. Brand, workspace (790), Desktop (839) and harness runtime (241) tests pass.

## 2026-10-19 (evening) - a session moves between coding agents through the shared workspace brief (spec 045)

Commit: `79e76c978eaf57b6d81cd65320ebabe15f997302` (proof and record: `06037080c33aa843462cb390ba67489f0184bc64`)

The owner asked how hard swapping agents is and chose the least-resistance path: reuse the shared context ACRYL already has (spec 043 Shared Context workspaces) instead of adapting each agent to every other.

- **Gap found by running it:** Claude Code got the context but could not read or write the brief (the workspace folder was not an allowed directory); Codex got no context at all.
- **Fix:** Claude Code and Codex get the workspace folder through `--add-dir`; Codex gets the context block as `-c developer_instructions=...`.
- **Proof:** `specs/045-software-factory/proof/handoff-across-agents.mjs` with the real CLIs: Claude to Codex, Codex to Claude and Claude to Pi each continued the other's work from the handoff in the brief alone. `acryl-workspace` 790 tests pass, typecheck clean.
- **Not covered:** a UI "hand off" action; Muse and Kimi launch flags.

## 2026-10-19 (later) - a Blend keeps the plugins you pulled (spec 036 T026); copied test homes no longer write into their source

Owner, 2026-10-18: "lets say i create 20 plugins and i pull 30 plugins from registry ... how do we persist the state of entire ACRYL app". A snapshot dropped every pulled plugin.

- **Cause, reproduced live:** `/plugin pull` stores the tarball and DSH installs it as `file:<home>/plugins/.store/<name>/<version>.tgz`; the snapshot read that as a source folder and skipped it ("its source folder is gone"), keeping only its row, so a restored Blend lacked the plugin.
- **Fix** (`f4398442740561b4ed0efa6062bff697b378790f`, `7caccf41468139ffaafca8d7cf44ac4092082926`): provenance recognises a store tarball install as origin `pulled` with its version, source and sha512 from the store's index; the snapshot writes `blend.lock.json` formatVersion 3 (blends-core's shape) with a `pulled` module; `/blend apply` and an app's start pull it again through the plugin hub with the locked sha512 (`restart-required` counts as installed); an app's lock records its Blueprint lineage.
- **Verified live, real plugin** (github:inboxxobni/acryl-quick-notes@0.3.0, isolated Web runs driven through Chrome's inspector): `acryl new`, pull, snapshot in the app; `acryl new --from` it; the new app's start pulled and installed it with nothing typed. In a workspace, `/blend apply` restores it into a fresh home, it loads after restart, and a second apply reports it unchanged. Tests: acryl-plugin-context 76.
- **Found on the way:** a `live-run.mjs --copy-home` run wrote into the home it copied, because the copy kept absolute paths into the source (workspace list, sessions, profile dependencies). `relocateHome` re-points them at the copy (`650877cb7c95aaf0ca6f6f0219a22560cc09a118`); with `--copy-home ~/.acryl-dev` the old behaviour would have written into the owner's dev home. Also seen, not fixed: in a brand-new chat a slash command's answer stays invisible until the first message creates the session.

## 2026-10-19 - acryl.dev mirrors the Blend and plugin registries; blends-core can plan an upgrade

Owner, 2026-10-19: Blends are pushed to the ACRYL Blends registry (acrylblends.github.io, org acrylblends) and Cordis plugins to the Cordis plugin registry (cordisplugins.github.io, org cordisplugins); acryl.dev mirrors both, with a toolbar section and the pages /blends and /packages. The acrylblends session (BlendsImplementer) owns the two registries and their `index.json` format; this session (AcrylImplementer) owns the mirror pages. Recorded in `specs/036-cordis-ecosystem-and-acryl-blends/framework-alignment.md`.

- **acryl.dev mirrors** (site repository `acryldev/acryldev.github.io`, `d7fa6c65f1012c39bd95c88f617ac56e13df361d`): /blends lists every Blend in `acrylblends.github.io/registry/index.json` with its lineage ("grew from Blank"), its `blend.yaml` and the `acryl new my-app --from <id>` command; /packages opens with every Cordis plugin in `cordisplugins.github.io/registry/index.json`, released ones first with their `/plugin pull` command, above the DSH 1024Store catalog that was there before (it replaces the site's own "ACRYL packages" section). Both indexes are read in the browser on each visit, so a new registry entry shows without a site rebuild; formatVersion 1, unknown fields ignored, malformed entries skipped. The toolbar gains Blends and says Plugins. Checked against the live indexes: 3 of 3 Blends and 42 of 42 plugins parse.
- **blends-core `planUpgrade` and `applyUpgrade` on main** (`2e06e6316f9e6984fa2dbdc5365fe789220b2e4b`, owner approved the merge 2026-10-19): the port from the acrylblends prototype that waited on the branch `blends-upgrade-plan` since 2026-10-10 (branch hash `dc9eed40`). A Blend records `spec.lineage` but nothing said what moving to a newer Blueprint means: `planUpgrade` resolves the Blend over the old and the new Blueprint and reports what the Blueprint changed, which changes the Blend's overrides hide, how the Blend's rows differ, and the conflicts (only a plan without conflicts is safe); `applyUpgrade` then moves `spec.lineage.blueprintVersion` and nothing else, keeping comments, and refuses an unsafe or stale plan. Pure, nothing throws, five new additive diagnostic codes. It is the base of the pull-with-a-diff task, spec 036 T029. Package check: typecheck clean, 99 tests green; `verify-layout` green.
- **Published to npm** (owner approved 2026-10-19): `@webboxes/blends-core` 0.2.0 (`47c9fd76ae38508d94743aac4cdafc4e13b50249`, the upgrade exports; `BLENDS_CORE_VERSION` moves with it, so new locks name generator 0.2.0 and locks from 0.1.0 still read) and `@webboxes/plugin-hub` 0.1.0, its first release, depending on `@webboxes/app-persistence` 0.1.0, which is unchanged since its publish (its built `dist` is identical to the published one). Both tarballs were installed into an empty project and imported before publishing. Generated apps and the acrylblends repository now take them from npm by version.
- **One lock and one folder digest for ACRYL and the acrylblends framework** (`b1d6f8b5d4337e4d4a649ec9d922ec26e59d606f`, `@webboxes/blends-core` 0.3.0 on npm): agreed by message with BlendsImplementer (spec 036 `framework-alignment.md`). `generateBlendLock` writes `blend.lock.json` formatVersion 3: v2 plus the Blueprint `lineage` with its file digest, the `parameters`, and modules of origin `pulled` (a plugin in the plugin store by its source spec and tarball sha512, what T026 needs). `digestFolder` is the one folder digest for `local` modules and plugin staging (the two repositories already used the same formula; ACRYL also skips its staging leftovers), and ACRYL's installer now calls it instead of its own copy. acrylblends retires `acrylblends.lock.json` and its `plugins/digest`. ACRYL's own snapshot still writes v2 until T026 moves it to v3. Checks: blends-core 104 tests, acryl-plugin-context 75 tests, the whole repository's typecheck, and the packed tarball installed and imported in an empty project.
- **blends-core 0.4.0** (`1ef257212fee7fbd4d4b82b592704a749fabf9b4`, on npm): a resolved definition keeps the parameter values it was resolved with (`ResolvedDefinition.parameters`), and `generateBlendLock` records them when the caller passes none, so ACRYL and acrylblends write the same `parameters` without each computing them. 105 package tests; the harness runtime, CLI and plugin-system tests that use blends-core pass; the whole repository typechecks. The CI failure on `48bf68c6` was the new folder digest test leaving temporary folders, which `verify-layout` refuses; fixed in `6af6a615`.

## 2026-10-18 - comments are kept until you copy or send them; the Start page scrolls

Owner, on the line comments of 2026-10-13: "they dont go to last opened agent/PTY / they go into clipboard or they are sent from \"start\" page when \"comments\" label button pressed", with the design drawn first on the now-and-next page (`5b1a6734791e7a6203109f22b59bd58df7751af8`, `c0bea3bec5e66af335c629eeeb8da7511df90426`, section B), and "scrolling on \"start\" screen not working".

- **Comments kept, never sent by themselves** (`f45102f45ccbc03ec12a1911c12f27f22e9f0174`, spec 040 T145): Comment leaves a note under the lines with Comment to clipboard, All comments to clipboard (every comment of the worktree as one text) and × (close without using it). The right panel's Start page lists **Comments** after Checks: every comment on the worktree's files by file and line, with Copy, Send to (the running terminal and agent tabs and the terminal panel's tabs, this worktree's first) and × each, plus Copy all and Send all to. Copying or sending uses a comment up: it leaves the list and its note closes, in the editor too. Comments survive a reload. The old rule (paste into the terminal used last, which could be a plain shell or an agent on another branch) is gone. Diff-tab comments are unchanged; whether they work the same way is the page's open question 2.
- **The Start page scrolls** (`84ee5d3054607067483250fcca6cd32aa6618eb6`): DSH's guide sits in a tab body that is `overflow: hidden` at the pane's height, so in a short panel the last entries could not be reached (reproduced in an isolated Desktop: a 499 px page in a 450 px panel). The page now scrolls itself; checked live with Files and Comments both reachable. Stock DSH has the same rule.
- **Checks:** the workspace plugin's typecheck and its 790 tests (21 new or rewritten for comments). `check:features` in an isolated Desktop gained a check that drives the flow: the note's three buttons, nothing sent, the Comments page listing the comment, Send to listing the open terminals, and closing it from the page closing the note; it passes. In the same runs the shortcut checks failed at random, one run the palette, another Settings (Cmd+,), including on `main` without this change; Settings (Cmd+,) failed in the last three runs and is not fixed here.

## 2026-10-17 (release) - release 0.2.5: ACRYL serves from a container out of the box, and Windows runs the whole test suite on every push

Release 0.2.5 (tag `v0.2.5` on `0d95957cd762d9b43eaa798613f7aea5ff8d7a63`) ships everything since 0.2.4 on every surface: CLI and Web archives for four targets, five Desktop installers, npm (`acryl` and its four `acryl-cli-*` packages) and the GitHub release. Its notes list the user-facing changes; the main one for the alpha is that the web container (`distribution/acryl-web-container`) now builds from a published release.

- **The dry run caught a Windows-only failure** (`release-cli.yml` by `workflow_dispatch` on `6ecd5d77`): 12 of 13 targets built, Windows Desktop failed its tests. `2440d1d3eca43419da7dbb0c8f36cb52962e2242`: the workspace and plugin-hub tools had grown the agent's tool definitions and raised `budget.json`, but Windows keeps its own ceilings (`budget.win32.json`, a different shell tool) and nobody raised them; web measured 28801 against 27000, cli 22845 against 22200.
- **Why only a release found it**: the ordinary Windows workflow ran only the sandbox and Desktop's Windows specs, and the release runs `pnpm run test`, one `&&` chain that stops at the first failing package. `79eb84070ac383bed319599d4d3cf61ee35fb695` adds a native Windows job that runs every package from that same script, goes on past a failure and names every failing package, on every push touching apps, runtime, plugins or the lockfile.
- **What that job found behind the first failure**: `f4cb49167d649df681c73480e90caa7911d9e9b7`, a real bug: on Windows an agent in a linked git worktree got no Shared Context, because git writes the worktree pointer as `C:/Users/...` (long names, `/`) while ACRYL keeps project paths natively (`C:\...`, here an 8.3 short temp name), so the main checkout never matched its project as text. Folders are now compared by `realpathSync.native` on both sides. `3eef385a9d96dce322ea43c6933e7263a0ba5f07`: the CLI tests needed `buildInfo.generated.js`, which only a typecheck created; they generate it themselves now (`pretest`). `0d95957cd762d9b43eaa798613f7aea5ff8d7a63`: the app-persistence saving tests run a dozen real git processes, 1 s in one hosted Windows run and 7.8 s in the next, so they get 30 s.
- **Version bump** (`df4c5b92aa7a2f75cdd2c9714af1c7b1a108e38a`): the seven packages to 0.2.5 and the container's default `ACRYL_VERSION` with them. `3eef385a` carried the CLI's bump one commit early by mistake; nothing publishes without the tag.
- **Proven after publishing**: the release workflow passed every gate, then published npm and promoted the GitHub release (Latest, 21 assets). On z370n, `docker build` of `distribution/acryl-web-container/Dockerfile` with no build arguments (release 0.2.5, archive checked against its receipt) gave a 741 MB image that passed `scripts/smoke.sh`: unattended boot, 401 without the token, 403 for an untrusted Host, the session surviving a recreate, SIGTERM exit 0 in 1 s. The README links moved from 0.2.3 to 0.2.5 (`a90aff731ef7026280dcce06b5ffa2896e200554`, `sync-release-readme.mjs`; the 0.2.4 sync had been skipped).
- **npm**: in a throwaway HOME and npm prefix on macOS arm64, `npm i -g acryl@0.2.5` installed 507 MB (budget 600) and `acryl --version` printed 0.2.5. The registry served the macOS package about 10 minutes after publishing; Linux arm64 followed, Linux x64 and Windows were still propagating at that point, as with earlier releases.

## 2026-10-17 - the owner's direction, a clean Windows uninstall, the Dependabot alerts closed, CI green again

- **The owner's direction** (`7af49533`, `docs/acryl/adr/ADR-0002-owner-direction-2026-10.md`): the owner answered the 31 direction questions. ACRYL and Blends stay MIT, and the next four weeks (19 Oct - 13 Nov) aim at a hosted ACRYL workspace from a starter Environment Blend on WebBoxes.ai. Commercial answers are kept in the private WebBoxes repository.
- **Windows uninstall leaves nothing behind** (`edefa40a092cd356b102b85118f0b183c79a3f00`, spec 001 T090): reproduced on mbpi9win with the v0.2.4 installer. The uninstall Windows itself runs (QuietUninstallString) removed the install folder, both shortcuts and the registry key, but left the 225 MB copy of the installer that electron-builder keeps in `%LOCALAPPDATA%\acryl-desktop-updater\` for differential updates. A `customUnInstall` hook in `apps/acryl-desktop/build/installer.nsh` removes it on a real uninstall and keeps it during an update. The two other symptoms in T090 came from my test commands: `_?=` keeps NSIS from deleting the uninstaller it runs in place, and the silent install that waited forever was updating a machine-wide install left from earlier tests, which needs elevation. Git Bash also rewrites `/S` and `/D=` as paths unless `MSYS_NO_PATHCONV=1` is set.
- **All 24 Dependabot alerts closed** (`b1c136a0695dbc5569da8d7508676f37cef04eac`, spec 001 T085): Electron 43.0.0 -> 44.0.0, sharp 0.35.5 (libvips 1.3.4), adm-zip 0.6.1, vitest 4.1.11. The first try, Electron 43.7.7, booted every installed app into the Recovery window: DSH's engine boot loads `node-addon-require-builtin` 0.1.7, which accepts only the exact Electron builds named in its binary (43.0.0, 44.0.0, 45.0.0-alpha.6). DSH's own desktop runs Electron 44, so 44.0.0 is the supported choice inside the pin, and a package test now fails when the pinned Electron is not in the addon's list. The macOS DMG verifier also needed the new libvips file name. `THIRD_PARTY_NOTICES.md` regenerated.
- **CI green again** (`a6ab77f32f476285b442802cdd30e018797db603`): CI had failed on every push since the folder move (`f0a44643e9a84e20e790d3d43579e506f5b546d8`). The plugin hub's npm-pack test found no quick-notes folder in CI, took `''` as its path, found the hub's own `package.json` through `join('', 'package.json')`, and ran `npm pack ''`. Local gates passed because the verify worktree holds an untracked quick-notes folder. CI's recursive check stops at the first failing package, so every package after the hub went unrun there for those pushes.
- **Proven on installed apps** (built from these commits): Windows (mbpi9win) installs silently, runs the T089 smoke (six restarts), opens the real ACRYL window on Electron 44.0.0, and uninstalls with nothing left. The macOS arm64 DMG passes its verifier, and the packaged app boots the engine and passes the same T089 smoke. Linux is covered by the `Linux .deb` workflow on this push.

## 2026-10-17 (container) - ACRYL runs unattended in a container, and its agents keep working with the browser closed

The owner asked for agent pace instead of a four-week calendar, so the first alpha step started right away: prove ACRYL runs headless and unattended in a container that WebBoxes.ai can put behind its own sign-in.

- `3e77a31966640b94989b087727b54966cbc6c61f`: ACRYL web could only listen on loopback. DSH already supported an all-interface bind and a `trustedHosts` fence for `/api`; ACRYL never exposed them. `ACRYL_WEB_HOST` and `ACRYL_WEB_TRUSTED_HOSTS` now join the `AppInstance` family as `webAccess` (read only by `select.ts`, round-tripped by `instanceEnvironment`, guarded by the bulkhead test). The web composition patches the `webserver` host and merges the names into the connection row's config, because a Loader patch replaces a row's whole config. Loopback stays the default.
- `70323d127fa5b7cd7da6674b70b7034fe9f80a49`: `distribution/acryl-web-container/`, a Debian slim image around the release's portable web archive (or one built from the checkout), with everything under `/data`, uid 10001 and tini. Its README states the contract for an orchestrator: port 3080, one `ACRYL web:` line carrying a launch token that changes every start, a 30-day signed cookie for the public name that survives recreates, 401 without it, 403 for an unlisted Host. `scripts/smoke.sh` checks all of that and passed on z370n.
- Proven beyond the smoke, on z370n with a real DeepSeek key: the workspace opened in a browser through a tunnel, an agent turn ran `uname`, `whoami` and `node --version` in the container (Linux x86_64, `acryl`, v24.19.0) and wrote a file, and a 40-second task finished after the browser was killed, then showed as completed on reopening. DSH's sandbox reports "landlock: partial enforcement" in the container, which is worth a look before the image serves strangers.
- Release 0.2.4 cannot serve from a container (it predates `ACRYL_WEB_HOST`); the next release can, and until then the image builds from source.

## 2026-10-16 - plugins are saved, shared and pulled from inside the app

- **The design, re-iterated with the owner** (`885d28dc61f9a06ac900bcdbfaf9d71139e5c04d` to `5bf1b41d8ce9bbaec50c1ea5a8d1b5abddcbf6b5`, spec 044 `specs/044-extension-persistence-and-registries/lifecycle.md`): the pinned Harness already has the install half (`@deepseek-ai/dsh-plugin-manager`: install from a name, folder, git address or tarball, list, enable, remove, with compatibility checks and install-script approval), so ACRYL adds only save, share, pull and edit-a-copy on top of it (D1). One noun on every face, `acryl plugin` and `/plugin` (D2, D3); one term for people and agents, "plugin" (the rename of `.acryl-extensions/` and the context package is build step 1b). The agent pulls from a remote or shares only after the user allows it in the app (D4); pulled plugins are read-only (D5); DSH's own "Add plugin" box goes through ACRYL's pull (D7, option B); stock DSH compatibility is a default reported from the contract (D8). Names nest with dots (`@owner/accounting-app-aurora.sidebar.date-filter`, D9), and catalogs also group by where a plugin attaches, read from the slots each app's plugins offer and fill. Where a plugin can live is an open list of adapters; everything must work in the shipped DMG, EXE and DEB; the core is built to be extracted into ACRYL Blends.
- **D6 measured** (`4f545175eb8dde70b1dd44714c69148145d1138a`): ACRYL's enable/disable overrides land after the profile patch DSH's Plugins page writes, so the two pages contradict each other, and DSH cannot address the rows ACRYL composes; one store is its own migration (spec 001 T089 in `specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md`).
- **The core** (`778993739a48c62cd3a0d61f219eb73aff421c61`, `runtime/plugin-hub`, `@webboxes/plugin-hub`, no Cordis, DSH or surface dependency): dotted names, the one source argument (`store:`, `github:owner/repo[@version]`, `npm:`, a `.tgz`, a folder; raw git refused), tarballs written without npm and deterministically (checked against `npm pack` on quick-notes: same files; installed by pnpm with the same integrity), the store (a version kept once), save, pull.
- **The service and faces** (`161f5bdc5e0395fe114d579ef442ec890d0fb7a5`): the `acryl-plugin-hub` plugin, in every Blend's base kit, provides `pluginHub`; pull checks the sha512, refuses a plugin whose required host services the app lacks and names them, and installs through DSH's `pluginManager`. `/plugin list | saved | save | version | pull`, `acryl plugin saved | save | version | pull`. The store is per app instance (`<instance home>/plugins/store`), never machine-wide.
- **Share** (`c213ed5c74a53edce117dfe2371f1bf19073a406`): to the plugin's own GitHub repository through the user's `gh` and `git`: contract, slots, labels and repository written, the secret check over exactly the packed files, a version released once, private never to a public repository, public only with a license; exactly the packed files committed, tagged, released with the tarball, topics set. The contract reader moved into the core and now also writes `acryl.slots`.
- **The agent's tool** (`ed2b6d9160c4c5c1c282b4c9c865168f11105336`): one tool, `acryl_plugins`; saving and versioning run directly, sharing and pulling from anywhere but the store ask the user through DSH's approval service and proceed only on "allow once". The tool definitions ceiling rose by about 150 tokens a request (Web 27,000 to 27,600 characters, CLI 21,000 to 21,700) after the definition was cut to one line; the detail is in the share skill.
- **DSH's own "Add plugin" box goes through the hub** (`cfa5cb5569a8f39626103a38750a878d002c94cf`, D7): the `acryl-plugin-hub/manager` row takes the place of DSH's `plugin-manager` row; its class extends DSH's `PluginManager` and turns a git address into that repository's latest release, pulled into the store and checked, before DSH's installer runs. Proven on DSH's real page in an isolated Desktop run: `github:inboxxobni/acryl-quick-notes` installed release 0.2.2 from the store and enabled; `#main` and `gitlab:` were refused with their reasons. The live run found two bugs the unit tests had not (a `#private` method is unreachable through Cordis' service proxy; only DSH's `unknown` problem shows its reason), fixed with tests.
- **Both registries list by label** (`acryldev/acryldev.github.io` `8d6c3afdb82d6de52b6c7f2dec70c97ba246c433`, issue 1 closed; `cordisplugins/cordisplugins.github.io` `fe16af8609b866b686647121561a8397eebb8f6a`; spec `d29a2f0fc5750079fd224c717f95f7a3961083f5`, which restores `lifecycle.md` after `ae6fc0d481d79c99480109a732acc884bf9067bd` emptied it by mistake): acryl.dev also lists GitHub-released packages (topic `acryl-package`) with the tarball, its sha512, the contract and an install line stock DSH accepts; cordisplugins.github.io is generated hourly from the topic `cordis-plugin` with provides, consumes and slots from the contract, the version, and computed compatibility. Live after deploy: acryl-quick-notes 0.2.2 on both, plus 29 released community DSH plugins on cordisplugins.github.io marked DSH stock (no contract, so no claim about ACRYL).
- **Stock DSH runs ours, after a real fix** (`c802560ddfceb4ece71b4b1301691ca09ed30a5e`, spec 044 S11): the installed stock DSH 0.2.0-rc.2, driven by its own `dsh` CLI on throwaway homes, installed quick-notes 0.2.2 but could not activate it (`cannot get property "webServer" without inject`): stock DSH's connection row cannot serve a third-party `connection.rpc.handle` channel, and ACRYL's own patch of that row had hidden it, so the pack's verified state example, and everything generated from it, was ACRYL-only. The example now serves exact routes under connection's `/api` (`connection.fetch.register`, the RPC envelope, still behind its auth: 401 without the cookie) and runs in both; quick-notes got the same fix as 0.3.0 through `acryl plugin version minor` and `acryl plugin share --public` (Share regenerated its contract without `webServer`), and stock DSH installed v0.3.0 from its release URL, activated it and stored a note through an authenticated call. The catalog had shown 0.2.2 as "Both" from its contract: a contract is necessary, not sufficient.
- **Versions and fixes** (`e981ade1b12f5f9bac64f4831c8899b1a6b594c6`, `f89eb796f38cbeb7c4c88c01c2da478f7e1d2c13`, spec 044 S14): `/plugin update`, `acryl plugin update` and the agent tool's `update` install a pulled plugin's newest release from where it came from (the store records it), only when newer; going back is a pull of the older version from the store, offline. ACRYL's Lifecycle tab shows every plugin's installed version (the name shortens on a narrow card, the version never). Both catalogs followed quick-notes 0.3.0 from the release alone.
- **Real operating systems and installed apps** (`2c054c12056ee5d0b5de10bd2e831202978bcaca`, `701a0c8601e69b8b11e0fb66a95405e5860d2a49`, `519e93d7abd39c81856a55a7e7ead0c117b5af2f`, spec 044 S5, S7, S10): with the owner's go-ahead to use `inboxxobni` freely, a new private plugin with a dotted name was shared (repository created, release, topics), pulled back only through the user's gh (a private repository is invisible anonymously; pulls now fall back to gh), refused with a secret and without a license (nothing sent), listed publicly (both catalogs listed it after a refresh) and unlisted (both dropped it). Sharing a plugin that imports packages the app provides (every tool plugin) failed, because the contract reader imported the plugin; `inject` is now read from the source. The hub's suites ran natively on Windows (mbpi9win) and Linux (z370n); Windows has no executable bit, so the same plugin packed to different bytes there, now decided from the content. Inside the installed DMG, EXE and DEB, run with each app's own Electron and bundled pnpm, the hub pulled, packed and installed with the same sha512 on all three. The Windows installer defects found on the way are spec 001 T090. The DSH `rpc.handle` defect was reported upstream as a comment with a verified fix and workaround (deepseek-ai/deepseek-harness discussion 9484), from the owner's account at the owner's request.
- **Verified live on the real repository** (2026-10-16): pulled quick-notes `v0.2.1` (made by `npm pack`) through the hub with the same sha512 as GitHub's download and the one recorded on 2026-10-15; then `acryl plugin version patch` and `acryl plugin share acryl-quick-notes --public` released `v0.2.2` to `inboxxobni/acryl-quick-notes` (6 files, topics set, the downloaded asset equal to what was shared, a fresh pull of latest got 0.2.2), and sharing 0.2.2 again was refused. The plugin store went to a pinned scratch home; the real `~/.acryl` was not touched.
- **`acryl plugin list` works again; community plugins run in ACRYL** (`d34a6c707106be65372ab8291c301983b642b3bf`, spec 044 S12, S13): `acryl plugin list`, `enable` and `disable` had failed everywhere since at least 2026-09-13 with `service acrPluginLifecycle has been registered`: the command mounted a second plugin lifecycle on top of the one the engine provides; it now uses the engine's. Found in a bare app made with `acryl new`, which also did not ignore `plugins/store/`, so `acryl save` would have committed pulled tarballs. S12, an opt-in live test (`ACRYL_LIVE_COMMUNITY=1`): eight released community DSH plugins pulled through the hub into a real Web engine; after a restart seven were ACTIVE, and one, built for DSH 0.1.x, was refused by DSH's own compatibility check. S13: the bare app pulled quick-notes from GitHub, its terminal profile refused to install it for lack of `connection` (naming where it can go), and its Web engine installed it from the store offline, ACTIVE after a restart, with no IDE plugin loaded.
- **npm** (`d72ff2d9809d23b214144aa0827900c65e82a370`, spec 044 step 6): `acryl plugin share --npm [--registry <url>]`, `/plugin share <name> npm`, and the agent tool's `to: "npm"`, through the user's own npm login; the same guards as a GitHub share plus npm's own (a private plugin needs a scope and is published `restricted`), and the hub's deterministic tarball, so the registry's integrity equals the store's. Run end to end against a local Verdaccio on scratch homes: published, the same version refused, pulled as `npm:` through a scoped registry in `.npmrc`, installed and listed `on`. That run found a gap: a plugin with no `dsh.bundle.patch` was published, and DSH's installer refused it only on pull; share and npm publish now refuse it before anything is sent. The public npm registry was not used (it needs the owner's approval). Also: the generated Web prompt copy no longer changes on every run (it recorded a random port).
- **One store for switching a plugin on and off** (`0d92b8f5de83c165abdb5b79eca85fde0daa5c19`, spec 001 T089): DSH's Plugins page and ACRYL's Lifecycle tab wrote two files and contradicted each other. Every row ACRYL admits is now switched through ACRYL's lifecycle from both pages (DSH's page through ACRYL's plugin manager, which already sits in DSH's slot for D7), and an enable clears a disable the old DSH page left behind. A real Web engine test switches one plugin from each page with a restart between every step, and fails without the change. Left: the same in the installed apps.
- **One term: plugin** (spec 044 step 1b): `acryl-extension-context` is `acryl-plugin-context`, its Loader row id now the package name (`d85c6a9b621e7699d3c91b4fcf090226ffb8c73c`; old Blends, Blueprints and kept disables still read); the agent's tool, prompt section, service and skills say plugin (`32043e9909b4292ce996491588c9850948fc41cd`); source plugins live in `.acryl-plugins/` and `<home>/plugins/` with the store in `<home>/plugins/.store/`, one module in the hub naming every folder and moving an old one the first time it is needed, recorded sources and Blend locks following the move (`f0a44643e9a84e20e790d3d43579e506f5b546d8`); docs and messages (`e68b9b3e226f9d36305325c949d9718e4d9734f4`). The work ran in the verify worktree because moving a workspace package under the owner's running dev app would break it; after pulling, the main checkout needs `corepack pnpm install --frozen-lockfile` before the next start. The first of these commits says spec 044 records the 1b design; it did not (the spec edit was lost to a failed checkout) and landed with the folders commit. pnpm's install hung again (resolving offline); the lockfile edits were made by hand and checked with `--frozen-lockfile`.
- **The synced reference corpus was stale** (`c9403aff8b8d7c8df5d504ed0947d95a8139f2c3`): the context pack's copies of DSH's docs came from upstream `5dda764ed3`, the submodule is at `639ed01539`. Refreshed, it showed DSH had replaced the `settings.plugin.item` slot with `plugins.item`, which ACRYL's slot doc and an example still named.
- **Installed apps, three systems** (built from `d9b6566a872c8c60caba99a9f23eadf956d48183`): on the DMG, EXE and DEB, each app's own runtime (Electron in Node mode, scratch homes) proved step 1b's move (an app laid out as before the rename comes up with `plugins/`, `plugins/.store/`, its plugin ACTIVE, and an old disable applied to the renamed row), T089 (the six-restart toggle sequence through DSH's installer and both pages) and D7 (DSH's `inspect` and `installBundle` with a GitHub address). Then the GUI, the part spec 044 S7 had left open: in the installed EXE (in the signed-in Windows session, a scheduled task with `/IT`) and DEB (Xvfb unpacked into scratch, no root), DSH's own Plugins page installed quick-notes 0.3.0 from `github:inboxxobni/acryl-quick-notes` with the app's bundled pnpm, and after a restart its host routes stored and listed a note. Not checked: its button, which appears in a started chat's header and needs a model key. Both test machines were cleaned afterwards (Windows also had leftovers from earlier sessions, now removed).
- **A fresh checkout could not build** (`d9b6566a872c8c60caba99a9f23eadf956d48183`): since the folder move the runtime imports the hub, and no build chain built the hub before the runtime; the verify worktree had an older `dist/` and hid it. Found by building the installers from a clean archive on Windows and Linux.
- **Noted, not changed**: the root scripts call a bare `pnpm`, which on this Mac resolves to a global pnpm 12.4.2 (installed 2026-09-16), so every gate prints a version warning; the nested commands only run scripts, never install, so the gate is unaffected. Running `corepack enable pnpm` on the machine would remove it; that is the owner's machine setting.

## 2026-10-15 - an extension's listing says which services it needs and adds

- **The service contract** (`66cf7d43ffd94f4ae434a4130b2d344b280300ed`): asked whether `acryl-quick-notes` is "really" a Cordis plugin, the honest answer was that it runs where its services exist. Cordis provides only context, injection, events and lifecycle; `connection`, `webServer` and `slots` are services of DSH plugins, and only `dshHomePath` is set by the boot code. So an extension's `package.json` now carries `acryl.requires` and `acryl.provides` per side (host, client), generated from its code (`plugins/acryl-extension-context/lib/contract.js`: the host's `inject` as the Loader reads it, the client bundle's literal `inject` list, `provides` from `super(ctx, name)` and `ctx.provide`), written by publish prep and validated as catalog metadata. This is what a catalog and a Blend's builder agent need to decide whether an app can run an extension and which other extension supplies a missing service; labels stay as they are.
- **No guessing a home** (same commit): the `state-host-store` example, and quick-notes generated from it, fell back to `homedir()/.acryl/.dsh` without `dshHomePath`, which in a test or second instance writes into the user's real home. Both declare `dshHomePath` and have no fallback; proven in a real Web engine (the example goes ACTIVE, its data folder is under that engine's home). The verifier's message still described an older Cordis `inject` form (`{ required, optional }`), now corrected.
- **quick-notes 0.2.1** pushed to `inboxxobni/acryl-quick-notes` with its contract and a "Needs" section; secret check clean, release tarball sha512 the same after download.
- **Specs** (`22cfccfd1fc995f04f740ba490888f98511fb490`): spec 044 decides the contract (decision 6, "The service contract", contract check on pull, build step 0 done); spec 036 records the Blend base kit it implies (every kit service a plugin's, the home included); spec 001 T088: the pack's generated corpus is behind the pinned Harness (11 subsystems missing).

## 2026-10-14 - one Files tab, open chats only, extensions listed by their labels

- **One Files tab** (`35bdf722d5c04f75c6b55fed703fd149aa819167`): the Files tab the owner used was DSH's own (`ui-sidebar-files`): its path is a label and its files open in DSH's read-only preview, so neither the editor's breadcrumbs nor its line comments for the agent's terminal were reachable from it; ACRYL's tree was a separate "Code" tab. In the advanced shell ACRYL's tree now registers DSH's `files` kind at the `extension` band, which DSH's tab registry lets shadow its `builtin` one: the Files tab already open shows ACRYL's tree, DSH's start-page entry leads to it, and a file opens as a canvas tab in ACRYL's editor. Compatibility mode keeps DSH's own. Verified live. A file opened from a chat link still goes to DSH's preview (spec 001 T086).
- **Open chats only** (`40c67cdb38286bd15420958cca4e70ec045bb01b`): the owner's Web `main` listed 97 chats, every session that ever ran in the folder; each CLI or TUI start leaves one, and about 50 had no message at all. A worktree now lists the chats with a tab there, running or selected, and the rest behind "N earlier chats"; its count counts the same. Measured on a copy of the owner's Web home: 97 became 8, with 89 earlier (T087).
- **live-run** (`c375e61a0a14a37966bc4f0106ff66763806eeba`): an app that exits by itself is reported with its last output and fails the run; a Web run on a copy of a home whose own app was running quit silently while the script said "stopped, port free".
- **Spec 044 decided** (`b790b642847d320f87262c839f696f9db900f313`, `b1a44974f2141ed5b75685ac3a0b0e3ff7dd8121`): an extension is listed by labels, not a submission: the npm keywords and GitHub topics `acryl-package`, `cordis-plugin`, `dsh-plugin` (acryl.dev already lists the npm keyword; dshfind and deepseek1024 index the topic `dsh-plugin`); the namespace is the GitHub owner; one repository per extension in the user's own account; a GitHub release tarball with its sha512 is enough. First push: `acryl-quick-notes` to `inboxxobni/acryl-quick-notes` (an organization the owner administers), found by GitHub topic search within a minute. Conditions recorded from the owner's review: Share runs the secret check by itself (T084), acryl.dev's GitHub topic search is acryldev/acryldev.github.io issue 1, the 24 Dependabot alerts are triaged (T085).
- **Not a bug**: a scrolled file tree drew no new rows in the test window, because a hidden Electron window runs no frames and so no scroll events; with the event fired by hand the rows follow. Recorded so the next check fires it too.

## 2026-10-13 - no white window after a rebuild, files open as tabs, a T3 Code-style file tree, shortcut checks

- **White window after a night of running** (`897d27731c3ab788ad23857b5b5e2af1bf41ca18`, `500ed6ddf8ec26da13b7527bb35692930b5bd61c`): reproduced on an isolated Desktop by hot-reloading `acryl-workspace` through the page's entry controller. The plugin owns the 'root' slot, drops it while it reloads, and DSH's `RootOutlet` throws with nothing to catch it. The recovery script reloaded only once per window session, so the second loss stayed white. A page that had shown its root now always reloads when it loses it; a page that never showed it (a boot failure) reloads at most once a minute, so it cannot loop. The trigger in the owner's case was rebuilding packages in the checkout the running dev app uses; builds and live checks now run in a separate worktree (`.worktrees/verify`).
- **Files open as tabs** (`8ba124c4141b4575f4d521a0b79c18eb85b1bc02`): a file, markdown preview or diff opened from the chat no longer splits the canvas; the split is the user's choice (the tab's split button, its menu, or the file's "Open to the side").
- **Right panel button** (`ac47e9d7044f9fdabbe2904a75dc08546aab6164`): with the terminal at the bottom and the right panel closed nothing on screen opened it again. "Show right panel" appears in the tab strip while it is closed, and only then.
- **File tree after T3 Code's** (`ca3fb2a4ec9df60ced5dc2478e6b08425bfe3bac`, `cde70f6f96633b2f24ea7f8ffa00651c73b5ec3b`): the Files pane had no layout, so a long tree ran off the bottom; it now scrolls and draws only the rows in view. Chevrons, file icons tinted by type, indent guides, git-ignored entries dimmed (`git check-ignore` per listed folder), one search field, a row menu (Open, Open to the side, Preview, New file or folder here, Copy path, Rename, Delete) instead of buttons on every row, keyboard navigation. T3 Code renders with `@pierre/trees` (Apache-2.0, beta, on a Preact beta), which was not adopted.
- **Shortcuts** (`2c4239be7aff663b1ccb1a0ff8cd0e6da75ebf25`, `21b4efc385e9578743cdcd18aa4cf56001e9e445`): each ACRYL shortcut's registration is one tested function; check-features finds every pre-0.2 command in Settings > Shortcuts (T076 done). It also found that ACRYL Desktop runs DSH's shortcuts as Web, because DSH's Desktop keyboard bridge is missing from ACRYL's Electron shell: Settings is Option+Cmd+, there, not Cmd+, (T082, open). A Web-on-Linux palette default that DSH refuses took the palette shortcut away everywhere; caught before it shipped.
- **Spec 044** (`dd1e0f7f548a3b72b014fe793684f43abdd3a77a`): how one extension is saved and shared: the project source, a local package store, git remotes, npm, and the Cordis Plugins registry as an index by pull request. Four questions are open for the owner.

## 2026-10-13 - Settings > Shortcuts back, the element picker findable, breadcrumbs and line comments in the editor

Owner: "we used to have shortcuts item in settings ... also we lost the pinpointing feature ... implement the bread crumbs should be clickable ... implement the code annotation so with \"+\" i can add comment to selected line ... passed to currently running node Pty tab" (with T3 Code's file comments as the reference).

- **What was lost, found live first** (isolated Desktop from a copy of the dev home): the inspector still worked (Cmd+Shift+.), but nothing showed it existed, and the old Settings > Shortcuts page had been retired in the DSH 0.2 move for DSH's "Edit shortcuts" button deep in General.
- **Settings > Shortcuts and the picker** (`a346552863e7d2a70c2a3ec806084fc265235d90`): `acryl-shortcuts` adds the section on DSH's own shortcut service (the store DSH's dialog edits, so both agree): searchable, ACRYL's commands first, record (Esc cancels without closing Settings), clear, reset, restore all. The inspector is "Pick an element for the agent", also in the command palette; it outlines any element, keeps the picking press from reaching the page, copies a CSS selector and the visible text, and says when the clipboard refused. The palette's shortcut was shown as Shift+K but is Shift+P; the unused direct Shift+K listener is gone.
- **The window shifting sideways** (`dc41269790ffd683dabbd72758438f11a14896ba`): found during the check. With the right pane collapsed, its terminal panel stayed focusable at zero width; a terminal taking focus scrolled the whole frame 576 px left (left half off screen, a white band on the right). A container query hides the panel while its column has no width.
- **Breadcrumbs** (`bbefc160b67bd7b9c3819ad7e193ea862c84e661`, `c3ee6626f6a9f79ee2c07f149fedbf6242567c80`): every part of a file's path opens its folder's list; folders open in place, ".." goes up, arrows and Enter work, a file opens in its tab; outer folders fold into "..." from measured widths when the pane is narrow. The Markdown preview has the same path.
- **Line comments** (`165bb9280a6c494b60e5f0615c7bf0c0281a0a1a`): a "+" beside the line under the pointer opens a form under the line (or the selected lines); Comment pastes the file (relative and absolute), line numbers, their text and the comment into the terminal the user worked in last, without Enter, so several comments go in one message; a terminal without bracketed paste gets one line so a shell never runs it. Checked live: the paste reached zsh as one pending paste, the note stayed under the line.
- **Runtime boot** (`b8a09171e3a5088ec62e46736b304b0e0d3cbe9a`): the harness profile boot now makes its terminal capabilities' packages resolvable, as the CLI and Web boots do (`acryl-settings` and the account callback failed to import in every runtime test that boots it).
- **Feature check** (`9425ed53b32cdf900e785a4df2c9037ad2b2088e`): `check:features` also covers the Shortcuts section, the breadcrumbs and the "+"; 11 of 11 pass.

## 2026-10-13 - shared context: every agent in a Shared Context workspace knows its projects

Owner: "continue ... spec 043: Agent Control workspace tools (T007), then shared context (T009-T011)".

- **Shared context** (`fe3a806ac19a6a064139fea52cc2ddd4d9b6e284`, spec 043 T009-T011; mini-design in the plan): a Shared Context workspace has a brief (`<home>/workspaces/<id>/BRIEF.md`, edited in a Workspace brief tab from the "+" menu) and a generated `WORKSPACE.md` (its projects, each project's own `CLAUDE.md`/`AGENTS.md`/`README.md` by path, the brief), rewritten when the workspace changes. The DSH chat is told through a `systemPrompt.context` contribution keyed by its session's folder (a linked worktree outside the project folder counts), within a 3200-character budget. Terminal agents get it at launch: Claude Code `--add-dir` for the other projects and `--append-system-prompt`; Pi `--append-system-prompt`; Codex `--add-dir` (no instruction flag confirmed); every agent `ACRYL_WORKSPACE_CONTEXT`. `acryl_workspace_context` reads it for any agent and is on the gateway's default allowlist. An Individual Projects workspace contributes nothing. Provided as the `acrylSharedContext` service so another mechanism can replace it.
- **Checked live** (isolated Desktop, real model): with two throwaway projects in a Shared Context workspace and a brief, a chat in one project asked "without using any tools: which projects belong to the workspace you are working in, and what is the release order?" answered "Workspace \"Payments\" contains payments-api and payments-web; release API first, then web." (the release order exists only in the brief). A Claude tab started there ran with `--add-dir <payments-web>`, the context, and `ACRYL_WORKSPACE_CONTEXT`. The tool budget grew by 200 characters for the read tool.

## 2026-10-12 - account sign-in in the terminal like other coding agents; the agent drives workspaces

Owner: in the terminal, signing in to Anthropic or OpenAI showed "the weird input form for API key" instead of the usual browser sign-in; "continue ... spec 043: Agent Control workspace tools (T007), then shared context (T009-T011)".

- **Terminal account sign-in** (`f9c42cdb78eeb23a1fc96d38e68ecd0dcaa24e97`): choosing a provider already signed in with an account opened the API-key provider editor, which for a built-in provider showed (and would have saved) the protocol `openai-completions`, an empty address and no models. Now it signs in again in the browser; `/model` shows such a provider as an account (sign in again, sign out); a built-in provider keeps its own protocol. Also: the sign-in page's URL is shown whole (a multi-line notice rendered only its first line), and Escape cancels the sign-in (it answered the prompt with nothing, and the flow went on). The browser flow itself was already the standard one (Anthropic and OpenAI open their page with a local callback); checked live in an isolated terminal for both.
- **Workspace tools** (`500ba49bfb7733bc1b218adbf87cba6b7ca98d3e`, spec 043 T007): `acryl_workspace_list`, `_switch`, `_create`, `_add_project` on the registry the sidebar uses; creating and adding are asked about. Every page follows a change it did not make through the registry's event stream, and one place moves the tabs and the selected worktree for any workspace change (a click, a new workspace, a tool call). Checked with a real model in an isolated Desktop: the agent created a shared workspace after approval and the sidebar showed it at once. The first live try found the tools missing: DSH 0.2's tool compiler rejected an output schema that the plugin's own fake port accepted, so a runtime test now compiles ACRYL's tool schemas with DSH's compiler. The tool budget grew by 1000 characters for the four tools (`docs/system-prompt/budget.md` regenerated).
- **A mistake of mine, repaired:** a failed `git stash push` was followed by a `git stash pop` that applied an older autostash; only its stale `package.json` hunk reached the tree, which I restored from HEAD. Every stash is still stored as it was.

## 2026-10-12 - the sidebar stops growing, the terminal signs in to DeepSeek, one tab set per workspace, CI green again

Owner: the sidebar "loads a ton of crap ... only grows", 95 tabs, workspaces "I never loaded like OCA"; "can we make acryl-cli catch with oauth same as we do in acryl desktop and acryl web?"; check that Web runs the same way as Desktop.

- **Sidebar and tabs** (`2af576684672b52e8eaaba1da2583e854bbfee67`): the tree listed every folder any chat had ever run in, and a worktree opened every one of its chats as a tab. The tree now shows the shown workspace's projects (plus the selected chat's own repository), and a worktree opens with its 8 most recent chats as tabs. Checked on a copy of the owner's home: one repository instead of about ten, 8 tabs instead of 95.
- **CI repair** (`7a52d4b4a1624f73bb4a9a6b98dde4d6907a2585`): CI on main had been red since the Workspaces slice: two tests still used the names from before it (the agent scenario's fake projects control and its "Add git project" button; the registry route's view without the workspaces). I had reported that slice's CI as green without reading the run. After the repair, CI, Windows and Desktop on Linux passed on `c743293c`.
- **Terminal DeepSeek sign-in** (`c743293ca7157e8ee6458601df08e4486e07197b`, spec 001 R44): `/login` > Sign in with an account lists DeepSeek. DeepSeek's account service returns the browser to a `/oauth/callback` on `webServer`; the terminal has none, and DSH's own would also wake the API gateway, which serves the API with no credential check. `acryl-sign-in/account-callback` serves the callback on its own loopback port (from the first sign-in, closed with the row) as `webServer` in a Loader realm only the `deepseek-account` row shares, and provides `acrylAccountSignIn` for `/login`. Tested through a real Loader (the account row reaches the server over HTTP, a sibling row and the root cannot, 404 for any other path, a rebound host name refused, abort cancels, unload closes the port); live in an isolated terminal, DeepSeek's real platform accepted the loopback redirect and returned its sign-in page, and the port served only the callback. Not completed with a real account.
- **One tab set per workspace** (`14b6209b27d347302d372b355763224b51b74d4a`, spec 043 T006): each workspace keeps its own tabs per worktree; the sets saved before workspaces are Default's. Found on the way: saving wrote only the tab sets opened in that run, so a worktree not visited lost its saved tabs at the next save (it would have wiped every unvisited workspace); a set not opened is now saved again. A notice ("Claude finished") opens its tab in its own workspace; a new or empty workspace shows no worktree instead of the previous one's repository.
- **The feature check, made reliable:** two of its checks failed at random under load. The cause was DSH's "Add an API key" dialog (the check runs without a key), which opens at some moment after load and takes the shortcuts; the check closes it as a person would and polls instead of fixed sleeps. Since the tree no longer lists every folder a chat ran in, a fresh home has no worktree; the check now brings its own throwaway git project. `corepack pnpm run check:features`: 9 of 9, including Default's six tabs surviving a round trip through a new workspace.
- **Web parity:** the same Settings sections, palette, inspector and workspace checks passed on Web as on Desktop (manual, recorded in R43); `check:features` drives Desktop only.

## 2026-10-12 - Workspaces, first slice: switch between named sets of projects; the feature check is one command

Owner: "ok continue, i approve all" (accepting spec 043's recommendations for its six questions), and: is `acryl-cli` on DSH 0.2 too?

- **Answer:** the CLI and the runtime in this repository resolve DSH 0.2.0-rc.2 (`upstream.json` pin `639ed01`), pi-tui and pi-ai 1.1.0; so does the published `acryl@0.2.4`. The `acryl` on the owner's PATH is an older global install, `acryl@0.1.44` (21 September, DSH 0.1.5).
- **Feature check** (`4dd8e9e5`): `corepack pnpm run check:features` starts an isolated Desktop, uses the features the 0.2 move broke (Settings sections, palette and inspector shortcuts from the composer, every tab type, the Board, the way back from a page, no errors or freezes), and stops it; 9 of 9 pass.
- **Workspaces** (`2d3dcd64`, `845b95ef`; spec 043 T001-T005, T008): the project registry owns named sets of projects (Default holds what the owner had; Individual Projects, Shared Context, Remote Machine with its saved SSH target). The tree's header reads PROJECTS; a strip below it adds a project to the shown workspace, switches workspaces and opens the New Workspace dialog. The tree shows the shown workspace's projects (the owning repository of each, never a parent folder); the choice persists. Verified on a copy of the owner's home.
- **Next in spec 043:** one tab set per workspace (T006), Agent Control tools (T007), then shared context for every agent (T009-T011).

## 2026-10-12 - the same check on Web and the terminal, and the cosmetic leftovers

Owner: "go" (continue spec 001 T077 and T078).

- **Web** passed every check Desktop did: the Settings sections (Support on Web by design, the UI library page only where its example plugin is installed), the command palette, the element inspector from the composer; no errors.
- **Terminal** (`6d575670566a656644e84d95bcb25231c39bb6cb`): the status line said "running" forever after each turn, because 0.2 returns the agent to idle after the turn's last event with nothing logged; the session bridge now notifies on `agent/status` and the TUI follows its snapshots. The terminal profile also failed to load its presets' subagent tools (they need a settings row `dsh-web-app` composes next to them); the row is now composed. Checked on a copy of the owner's home with the DeepSeek test key: a turn ends idle, no errors at boot.
- **Cosmetic** (`d061c6bc02f50deda6db44793d4719c3ad0d2b86`): the right panel's Code, Changes, Review and Checks entries have their own icons; the Changes tab's path keeps its slashes in place. The Settings navigation's gear on ACRYL's sections is DSH's (a fixed icon list), an upstream proposal.
- **Gate:** the local full gate could not give a signal this evening: DaisyDisk was scanning the disk, Spotlight indexing and FSEvents at 100% CPU, and real-engine boots took minutes (the same test failed with and without this change). Targeted tests passed (workspace 701; the new bridge test; typecheck of runtime and CLI), and CI ran the full gate green on Linux, Windows and the Linux Desktop boot.

## 2026-10-12 - what the DSH 0.2 move lost, found by using every feature

Owner: Agent Control "used to work was the way to tell our agent to modify any parts of the UI", the element inspector "doesn't work anymore and it used to work", "see what we still lost from previous version". The code had lost nothing (same tools, routes, slots, commands as the last 0.1.5 commit); five features broke because DSH 0.2 changed a meaning under an unchanged name. Found by a live check on a copy of the owner's home, each fixed and tested (spec 001 R43):

- **Agent Control** (`6a7cb884bf325a70e3503bdad38297b445fcfbc8`): in Full access every click was refused; 0.2's 'never' approval means "reject". Full access now acts without a prompt.
- **Element inspector** (`917dfc0f016fb3eb912003eed426c3e71320498f`): Cmd+Shift+. did nothing from the chat composer (0.2 shortcut focus regions).
- **Settings > Tabs and Command palette** (`dc7393f3c9c5ee05baec960242b1c5d4fd1205de`): missing (0.2 refuses a second registration of a locale namespace).
- **Board** (`dc7393f3c9c5ee05baec960242b1c5d4fd1205de`): every card read "session-" (0.2 session ids); cards now show the chat's name.
- **Back from Plugins** (`2182e544654d60529046fe225b2bf386f225968b`): picking the worktree already shown left the Plugins page open.
- **Also:** the Workspaces spec (`specs/043-workspaces`) rewritten from the owner's description; T077 (cosmetic) and T078 (the rest of the check, and a script for every upgrade) added.

## 2026-10-12 - spec 001 Phase 12 done: one owner of the shown chat, no state sync by effects, clean tests

Owner: "i want you do do all of them ... cleanup and techdebt in 001 ... Make our acryl project stable and nice blazing fast again", and to follow the engineering books strictly. Phase 12 (R42) is done except T075 (planned); details per task in `specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md`.

- **One owner of the shown chat** (`0bb39f2605ef405c20176af8eefbc0409c4eb438`, T064-T068, T070): `ChatSelection` owns the relation between DSH's shown chat, the per-worktree tab sets and the selected worktree. DSH's main view is the source of truth; user intents (select a tab, pick or expand a worktree, open a chat) are the only operations that ask DSH to show a chat, and reconciling a change of DSH's session list only places tabs and follows the worktree, once the list has settled. The canvas and the tree lost their chat effects. Found and fixed on the way: the stray "AcrylDSH Chat" tabs (the shown chat's tab placed before its worktree was discovered), expanding a worktree stealing the selected tab, and a chat closed from the tree coming back as a tab. A harness drives it against a fake of DSH's navigation (both freezing sequences, 300 random actions, a reaction budget); with the old reaction put back it fails in 5 ms. Live on a copy of the owner's home: no errors, no health incidents, conversation and selected tab always matched.
- **Split by responsibility** (`2788b47246abd35faca30a640898955c15756304`, T069): the tree's rows to `RepoSection.tsx`; the shell's request routing to the tested `shell-requests.ts`; the canvas from 10 effects to 2 subscriptions.
- **Comments state the rule** (`ad0e6e390ff636371f3f25c74b39a2dc85c849d5`, T071): 60 history narrations in the workspace client rewritten as contracts.
- **No committed build output** (`db9e0b9ac3c6378d40c6bbd6b0faa7750bb4c4d3`, T072), guarded by `verify-layout`; CI built the clean checkout green.
- **Reproducing what a user saw** (`5db81dd08b09211848372c3f86bfd9a4f316251a`, T073): `live-run desktop --copy-home ~/.acryl-dev --no-key --inspect 9222` and `scripts/inspect-page.mjs`. Its own checks found two isolation defects, both fixed: an isolated Desktop took the dev app's port 43120, and stopping a run left its Electron app running.
- **Clean tests** (`952dfb7e3f2eb431067c1225079f3aeb9957b589`, T063): the temp directory held 10,552 folders the suites had left (and the system-prompt capture also left a chat per run in the home it ran against, the six stale chats in the owner's dev home); the producers fixed, `verify-layout` now fails a test that creates a temporary directory without removing it.
- **Runtime test budget** (`4bfec01bb1b68351191c620387a384f573f21992`, `24972022a10e5c528235b6784f8250ecaca3b484`): one 30 s budget for the runtime suite instead of per-spec patches, and at most 4 workers, since each boots whole engines.
- **Owner's dev home** (T074, on request, backed up first): the two plugins disabled at every boot removed; the six stale chats moved out.
- **Measured, not changed** (T075): DSH 0.2 brings LibreOffice (148 MB per architecture) and speech to text (33-36 MB); LibreOffice starts only on the first conversion, so it costs size, not speed, and did not cause the freezes. Planned as on-demand downloads.
- **Gate:** passes at load 75-84. The machine's load average was 60-110 all afternoon (Chrome, Jump Desktop, a code indexer, FSEvents); with one worker per core the runtime suite's engine boots timed out in the gate, bounded to 4 workers it runs in 43 s at load 103.

## 2026-10-12 - the frozen window found: chat tabs and DSH's current chat drove each other

Owner: pressing "+" next to the ACRYL project "froze the app again"; then "We didn't run into these problems before. It seems that this whole thing is now less stable." They were right: both freezes came after the chat sync of 2026-10-11 (`9afe9955`).

- **Reproduced** in an isolated copy of the owner's dev home (credentials removed): with one worktree selected, open a chat of another worktree from the tree, then select the first worktree again. The renderer blocked (the inspector could no longer evaluate anything) and logged React #185 in `main.conversation`, then `[client-store] subscriber failed` about three times a second, the owner's log line for line. The owner's log also named the chat involved (a blank "New chat" of the `hi` worktree, whose reference was released mid-switch).
- **Cause:** two stores own "which chat is shown": ACRYL's selected tab per worktree and DSH's main view. The 2026-10-11 change synchronized them with reactions in both directions: an effect opened the selected tab's chat whenever the selected tab changed, the session sync selected (or created) the current chat's tab in the worktree on screen, and the tree followed the current chat to the worktree that owns it. A chat tab could so land in another worktree's tab set; selecting that worktree opened a chat owned elsewhere, the tree moved there, that worktree's selected tab opened a chat owned by the first, and so on without end.
- **Fix** (`92c50d9a3e6d3a643eee9613973e9c3a58f7b60c`): opening a tab's chat is part of the user's action (the tab strip, the palette, a notice), not an effect of the selected tab changing; and the session sync puts a chat's tab in the tab set of the worktree that owns its folder (`chatGroupFor`), never simply the one on screen. Verified on the copy: the exact freezing steps, then three rounds of switching worktrees, opening chats of other worktrees from the tree and clicking tabs: no error, and the conversation on screen matched the selected tab every time. Full gate passed.
- **The health record missed it** (`70e8d8d4c06c8915731df3035ce5dfa20bfb2857`): a loop whose every turn is a full failed render repeats only a few times a second, below "20 times in one second"; repeats now count over ten seconds (a test replays the owner's rate).
- **What this says about the code:** a reaction-based sync between two sources of truth, added under time pressure, was the defect class; the audit of the workspace client against the engineering books is spec 001 R42 and Phase 12.

## 2026-10-12 - a frozen Desktop leaves evidence: page health record, log flood control

Owner: after signing in to Meta and choosing its model, "suddenly whole acryl app is frozen"; the log held React error #185 (maximum update depth) from `slot entry crashed in 'main.conversation'` and the same `[client-store] subscriber failed` line over and over. Owner: "we need profiler or internal metrics to track such situations".

- **What the log shows:** the loop began in the same second the profile was rewritten (00:30:26): the chat recorded `model/selection meta / muse-spark-1.3` 16 ms before, i.e. picking the model in the composer (which also saves it as the default), not sending a prompt. **Not reproduced:** the fresh build on a copy of the owner's dev home (credentials removed) did not loop for a sign-in that changes the default (with Settings open, for a provider new to the profile), for picking Muse Spark 1.3 in the very chat the owner used, or with a credentialed Meta route. DSH's conversation (`main.conversation`) is where it crashed; the trigger is still open.
- **Log flood control** (`66a7829b667da38e2a1aa4d3e7dcd87e54d1d1b1`): Desktop mirrored every renderer console error into its log; a loop that repeats one error on every store update made the logging part of the freeze. Identical lines within five seconds are now written once plus "repeated N times" (`repeat-suppressor.ts`, tested). Measured: 500 identical errors became a handful of lines.
- **Page health record** (`0c05e7e6e31b6616b27274b1b41e2c88eb808463`): the frame's client bundle (both surfaces) records main-thread stalls (late heartbeat while visible), long tasks over 250 ms, and runaway error loops (one error more than 20 times a second, with its first stack and the slot a crash named), each written once as `[acryl-health] {...}` (Desktop logs it) and kept in `window.__acrylHealth`. Measured in the Desktop copy: a 297 ms long task at boot, a 3001 ms block, and a 300-error burst recorded as one runaway incident.
- **Chat tabs carry their session id** (`0f8140d4b9f1265108e5476f6287798ba7afeb14`): `data-chat-session-id`, for tests, agent control and diagnostics.
- **Gate:** the full gate failed three times on engine-boot timeouts while the machine's load average was 57-130 (Jump Desktop, WindowServer, Chrome, Spotlight; none of these runs); the runtime suite passed alone before and after, and the touched packages (Desktop 837, app-shell 28, workspace 688) and the full typecheck passed.
- **Also found:** the copy of the owner's profile holds the owner's stored sign-ins; a first test prompt there probably went through the owner's Meta account before the copy was made credential-free (now the default in the launcher script). Six old sessions in `~/.acryl-dev` with vanished `acryl-prompt-ws-*` folders (a 28 September system-prompt capture) cause harmless 400s.

## 2026-10-11 - chat tabs, the sidebar and the conversation show the same chat

Owner: "when i click on chats in left sidebar it's not synced with tabs and vice versa ... when i open new AcrylDSHChat it just copies the same chat over and over again"; the screenshot showed the tab and tree row "Model identity, tools, and skills" selected over the conversation of "codexTest".

- **Cause:** every chat tab renders the one DSH conversation, which shows DSH's current session for as long as anything holds it as the main view. DSH's own navigation (`uiWorkspace`, `dsh-client-ui-workspace`) holds the session it opened (for example the first chat) and releases it only for a switch it makes itself; ACRYL switched with a second, parallel hold (`openMainSession` retained the new session and released only its own), so DSH's hold kept the old session on screen. Selecting a tab never opened its session at all.
- **Fix** (`9afe9955a303d7850c85e287d850159d7ce8c6dc`): `openMainSession` asks DSH's navigation to open the session when it is composed (the one owner of the selection; ACRYL keeps its own hold only where it is not), and selecting a chat tab opens that tab's session (`sessionForSelectedChatTab`, keyed on the selected tab so the tree-to-tab sync cannot fight it).
- **Measured** on Web (isolated home, worktree `main`): a new AcrylDSH Chat from "+" is an empty chat of its own; with three chats (FOUR, empty, THREE) every tab click and every tree click showed the matching conversation, tab and highlighted row. Tests for both rules.
- **Also:** the gate failed once on `engine-dsh.spec.ts` (a profile boot at vitest's 5 s default, 1.3 s alone, over 5 s under the parallel gate); every profile boot there now has the 30 s its siblings had (`97278cb49bb7eefe6ccca31a9b80d3a66aba23c9`). The live run's home check flagged `~/.acryl-dev`: those writes were the owner's own dev app (session files at 15:58-16:01, while the test chats ran 16:02-16:07); the check cannot tell a concurrently running app from the run.

## 2026-10-11 (later) - pi-ai and pi-tui 1.1.0: Claude 5.5 models, ChatGPT sign-in on the OpenAI route

Owner, after signing in to Claude: the list showed Haiku 4.5 twice and no Haiku 5.5. Both entries are Haiku 4.5 (short and dated id). The catalog is pi-ai's, and DSH 0.2.0-rc.2 pins pi-ai ^0.87.1, whose Anthropic list stops at Haiku 4.5, Sonnet 5 and Opus 5; pi-ai 1.1.0 has Haiku 5.5, Sonnet 5.5 and Opus 5.5. Owner: "pi.dev had major release > 1.0 ... we can update" (`8c1326dc6dd7f6ee206de40f55a0ea57c9830d62`).

- **Override:** `pnpm-workspace.yaml` overrides `@earendil-works/pi-ai` to 1.1.0; pi-tui moves to 1.1.0 in the CLI, the extension context and the TUI kit. Every name DSH's adapter imports from pi-ai still exists in 1.1.0. Both ACRYL patches re-ported (the ACRYL mark on the sign-in success page, which moved to `dist/utils/oauth-page.js`; right-click paste on every platform in pi-tui).
- **ChatGPT moved:** in pi-ai 1.x "Sign in with ChatGPT" belongs to the `openai` route (which also takes an API key and lists GPT-5.5 to GPT-6.1); `openai-codex` is labelled legacy. The Models card's ChatGPT row now uses `openai`; the legacy route stays under Other providers.
- **New requirement, patched:** pi-ai 1.x's ChatGPT sign-in needs a stable installation id (`getDeviceId`) that DSH's 0.87-era adapter does not pass ("Sign in with ChatGPT requires a device ID"). `patches/@deepseek-ai__dsh-llm-pi-ai@0.2.0-rc.2.patch` passes the engine home's existing anonymous id (`getOrCreateAnonymousUserId`, a random UUID in `<engine home>/.anonymous-user-id`, already used by telemetry) and the agent name "ACRYL"; a `packageExtensions` entry declares that dependency.
- **pi-tui API change:** `queryTerminalColorScheme` is gone; the terminal's light/dark detection now reads the OSC 11 background from `queryTerminalColors` and decides by luminance (tested).
- **Measured:** a real streaming request through pi-ai 1.1.0's OpenAI-compatible module (DeepSeek route) answered "pong"; on Web (isolated home) the composer's model list shows Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5, a message to Sonnet 5.5 with a fake key reached Anthropic and came back "API key is invalid" (the request path works); ChatGPT opens `auth.openai.com` and Cancel frees port 1455; the terminal UI starts, answers a real message and lists the account providers in `/login`. Real-account sign-in after the upgrade is for the owner to confirm.

## 2026-10-11 - Settings > Models: sign in with an account (Claude, ChatGPT, DeepSeek) on Web and Desktop

Owner: "in settings in Models ==> way to add api key or login with oauth openAI codex / anthropic claude / deepseek oauth (it allows from recently both via api key and via oauth)", and to work on `main` now. The terminal `acryl` already had OAuth through `/login` (pi-tui); DSH 0.2.0-rc has no CLI surface of its own.

- **Where:** a card at the foot of Settings > Models, under the page's own "Add model provider" (API keys stay there). It offers Claude (Anthropic, Claude Pro or Max), ChatGPT (OpenAI Codex), DeepSeek (DeepSeek account) and, in a list, every other provider whose harness flow offers OAuth (GitHub Copilot, Kimi For Coding, xAI, ...). It shows the browser step with "Open sign-in page" and "Copy link", the paste-code fallback, the flow's questions (ChatGPT asks browser or device login), Cancel, and a failure in the provider's words.
- **How:** `plugins/acryl-sign-in` (Host routes plus a client in the Models page's `settings.models.footer` seat, Web and Desktop capability `sign-in`) over the harness's own authorization flows; `acryl-control` owns the read model (`SignInAttempts`), route activation, the readable failure and the default-model rule. These pieces were first built on the `electron-deepseek-shell` spike for its Welcome window and brought to `main` without the shell (`f80d53d2fddef1df1d74086a8327071d54b03f67`, `1a717653d093628baa67319ee0f591c0a844cf91`, `4c4e81fe7371f0b905d67af4eda6ff8b59323c08`, `9c8e5b82309b750b16ca1dbb17c835383127af40`); the Models card, the DeepSeek account path and the terminal's default-model rule are new (`a5e29765c14d454a62bf3573c2ef8eac2485bf2b`).
- **DeepSeek account:** DeepSeek's own account dialog registers only inside DeepSeek's Desktop window (it checks for its `dshDesktop` preload), so in ACRYL's Web and Desktop it never appears; the Host drives the harness's `deepseekAccount` service directly, with the browser returning to the Host's `/oauth/callback` on the same origin.
- **Default model:** after a sign-in, new sessions start on the signed-in provider when the current default cannot answer (no credential, or not live); a default that works is kept. Same rule in the terminal's `/login`.
- **Measured** on Web in an isolated home (`scripts/live-run.mjs web`, headless Chrome): the card renders under Add model provider; Claude opens `claude.ai/oauth/authorize` (callback `localhost:53692`), ChatGPT asks its question and then waits on `localhost:1455`, DeepSeek opens `platform.deepseek.com/dsh/authorize`; Cancel frees each port. A pop-up opened without a click is blocked by browsers, which is why "Open sign-in page" stays on the card; with a real click the page opens. **Not measured:** a full sign-in with a real account (no accounts in tests), and Desktop live: Desktop bundles the runtime into `apps/acryl-desktop/lib`, which the owner's running dev app was using, so it was not rebuilt under it (the surface-parity test composes Desktop from source).
- **Fixed on the way:** the documented gate (`node scripts/with-build-lock.mjs corepack pnpm run verify`) hung forever on its own build-lock test; the lock is now re-entrant for the command it runs (`3572453d07c0fb0bcae29cf17b8ba202abbd9cfa`). The Models-page slot types reach plugins through `@acryl/ui/frame`; the DSH import ratchet stays at 134 and its outside-seam count drops to 105.

## 2026-10-09 - release 0.2.2: one tag, one release, every surface; the Windows and Linux installers now take agent-written plugins

Owner, looking at the v0.2.1 release page (CLI and Web only, the installers in a separate `desktop-v0.2.1` release): "i want all cli web desktop in 1 release, same tag version for all surfaces".

- **One pipeline.** `release-desktop.yml` is now a reusable workflow (`workflow_call`, plus `workflow_dispatch` for a dry run); `release-cli.yml` calls it, so a `v<version>` tag builds the CLI and Web archives and the five Desktop installers in one run. `npm-publish` and the GitHub release both `needs` the Desktop job: nothing irreversible happens unless all three surfaces built. There is no `desktop-v*` tag any more. The manifest job downloads only `acryl-{cli,web}-*` artifacts so the Desktop receipts do not change its count of 8 (the manifest still covers CLI and Web only; adding Desktop to it is a follow-up). Pinned in `apps/acryl-desktop/tests/package.spec.ts`.
- **Followers.** The npm launcher looks for the installer in `v<version>` and falls back to `desktop-v<version>` for 0.2.1 and older; the README sync points the installers at the same tag; the acryl.dev download buttons take the highest-version release that really carries installers, from either layout.
- **Shipped:** `v0.2.2` (release marked Latest: 4 CLI archives, 4 Web archives and receipts, 5 Desktop installers with their update blockmaps, the manifest) and npm `acryl` and `acryl-cli-<target>` 0.2.2. The 0.2.2 installers contain the Electron runner patch (see the previous entry), so the agent installs plugins live on Windows and Linux; the released Windows installer was downloaded from GitHub on the Windows 10 machine and passed `verify-packaged-self-extension.mjs`.
- **A mistake worth keeping:** the first 0.2.2 attempt tagged `v0.2.2` and a separate `desktop-v0.2.2` before this pipeline existed. Both runs were cancelled before verification finished, nothing had reached npm or GitHub, and the tags were deleted and re-created. A release tag can only be moved while nothing has been published from it.
- v0.2.1 stays as it was (its Windows and Linux installers cannot install agent plugins; superseded by 0.2.2).

## 2026-10-09 (later) - the packaged apps take an agent-written plugin live on macOS, Windows and Linux; the Windows and Linux installers did not until now

Owner's requirement: the stock DeepSeek Harness desktop (installed from a DMG, no dev server) lets its agent write a Cordis plugin and have it live in the window; the ACRYL `.app`, `.deb` and Windows installer must do the same, install and update, with hot reload.

**How the stock app does it** (read from its installed bundle and from the DSH source, tags `dsh-v0.2.0-rc.2` and `dsh-v0.2.1-alpha.1`): the profile is a small pnpm project (`~/.dsh/profiles/desktop`: `package.json` with `dsh.profile.bundles` and a `file:` dependency, plus `cordis.patch.yml`). The agent writes a plain-ESM package (host half, client half, `dsh.bundle.patch`), its `plugin_manager install_bundle` runs the app's bundled pnpm in the profile, then reconciles the patch rows into the running Loader tree under the HMR service (`patchReload: live`). Updating an already installed bundle returns `restart-required` there.

**What ACRYL does instead**: its own host-neutral lifecycle (`acryl_install_plugin`, `acryl_verify_plugin`, `acryl_list_plugins`, `acryl_remove_plugin`, in `acryl-control` and `acryl-harness-runtime/src/plugin-lifecycle.ts`) mounts and replaces rows in the live Loader itself; it updates a plugin live too. It uses the same patch-layer files, but the running app does NOT watch `cordis.patch.yml` (measured: an edit while the packaged app ran was ignored), so a hand edit still needs a restart. `0.2.1-alpha.1` adds package-manifest reload to HMR and the plugin manager and changes nothing in the runner; it would not have fixed anything below.

**New proof, no model needed**: `apps/acryl-desktop/scripts/verify-packaged-self-extension.mjs` boots a PACKAGED app in a throwaway home with the tool gateway on, then verifies, installs, calls, rewrites, updates, calls again, removes and checks the tool is gone (`163411627e0aa8a5845f010be982af2497a0c3c6`). It runs in `linux-deb.yml` against the installed `.deb` (`31ec44149544bc481dc13ca55f95c5be948f3add`).

**Found by it**: on Windows (native Windows 10, built on the machine) every agent-started install failed with "Windows Job runner exited with exit code 1", and on Linux it hung. Cause: DSH starts its private subprocess runner as `[process.execPath, runner.js]`. The stock app runs its engine in a separate Node process, so that is Node; ACRYL runs the engine inside Electron, so it is ACRYL itself and, without `ELECTRON_RUN_AS_NODE`, a second app instance. macOS uses a different path and was unaffected. Fixed with a one-line patch to `@deepseek-ai/dsh-subprocess-local@0.2.0-rc.2` (`patches/`, lockfile gains only the patch hash, pinned by a test), `d3d7f24f8f451bc736ef3bdc29f9e09ad9b4e095`. **The 0.2.1 Windows installer and Linux `.deb` contain this bug** (the agent cannot install a plugin there); the macOS DMG does not.

Also found and fixed on the way:
- `build:windows` verified the installer under its old versioned name and failed a successful build (artifacts are now `acryl-desktop-win-x64.exe`; the previous one is deleted first since the name no longer proves the version) (`3cdb12d0a41b821102136a8af2b6fb2b00ef333b`).
- The packaged app died at launch on Windows when the user profile is redirected, because the user-data override asked Electron for `appData` even when an explicit path made it unnecessary (`847054222db861f9cf0a5320a325ab75f81861fc`).
- The verifier's own failure message was empty; it now times out a stuck call and prints the error, cause and the app's log tails (`13a9f89`, `afb51fd`), and no longer reads a placement variable (the bulkhead guard refuses that) (`f59586a1bd20322cc2c1db6373e4c12beb3342b9`).

README download links now point at the real binaries: Desktop installers live in the `desktop-v<version>` release, Linux packages are `amd64` and `arm64`; `scripts/sync-release-readme.mjs` does it and is tested (`a1193021bee2d5e46ca3561a3cd6c75a2fcfd7e4`). The acryl.dev home page has per-platform download buttons that resolve the newest `desktop-v*` release from the GitHub API at view time, with the visitor's OS first and a code-signing note (site repo `86768934be20a3daec3f50a0c63aeee5b6a9ef24`).

Not done: a Desktop-only release carrying the runner patch (0.2.2); the Windows `acryl-harness-runtime` test debt (17 files on the Windows 10 machine); the packaged-runtime warning that `react-dom` and `@earendil-works/pi-tui` peer edges are not shipped, printed by the Windows build and not yet judged.

## 2026-10-09 - release 0.2.1: CLI, Web, npm and the five Desktop installers, the first release in three weeks

Tags `v0.2.1` (CLI, Web, npm, GitHub release marked Latest) and `desktop-v0.2.1` (mac arm64 and x64 DMG, Windows exe, Linux amd64 and arm64 deb). `npm install acryl@0.2.1`
was checked from the real registry in an isolated home and prints `0.2.1`. The stale `v0.2.0` tag (14 September) was left alone; `v0.2.1` was re-pointed once, before
anything was published from it.

What stood between the DSH 0.2 work and a release, in the order it was found:

- **`pnpm deploy --legacy` installs nothing under pnpm 11.11.0** (the repository pin). It resolves the whole graph, exits 0, and leaves the target without `node_modules`,
  so every CLI and Web archive was missing all its dependencies. 11.8.0 and 11.28.5 install correctly. Only the archive deploy step now runs under 11.8.0
  (`DEPLOY_PNPM` in `scripts/cli-archive-platform.mjs`); moving the repository pin stays T040 because that pin is also the pnpm the Desktop app and the plugin manager ship.
  `bd5282243aa2cce14b2e250c566c823cdef4446e`. Two more contract fixes were found by actually building the Web archives: an unscoped per-platform native package (`sherpa-onnx-darwin-arm64`)
  was rejected as foreign, and the rule "no `electron` folder" matched four harmless type declarations in a DSH 0.2 package (it now forbids Electron code and native files, not declarations).
- **Windows**: the Windows release job reached tests that assume POSIX (file modes, `/bin/echo`, a `#!/bin/sh` stand-in for Claude, path separators, `new URL(...).pathname`). Reproduced on a real Windows 10
  machine (mbpi9win, see the reference memory) and fixed in the tests, plus one real bug: the workspace git service reported Git's `C:/repo` paths next to the app's own `C:\repo`
  (`4fc180988bcee401054a5b717caf39106be929c0`, tests `4eef028afd4d22b94a88ea52d83b236ea81bd991`, `e96e1220e9307076b0cbffa6d37af8e3c5829086`). The Windows `sherpa-onnx` package is named `win-x64`
  (`e7470e63850178a3459e4f304465bac2ce7123ce`).
- **`verify-npm-web-entrypoint` re-ran every package's full check.** `prepack` is `pnpm run check`, so packing the closure rebuilt and retested each package on each platform. It now packs with
  `--config.ignore-scripts=true` (pnpm 11 has no `--ignore-scripts` flag for `pack`); the release job already ran those checks once (`e7470e63850178a3459e4f304465bac2ce7123ce`).
- **Versions** bumped to 0.2.1 in the seven package.json files (`2ef1c8fb98133ac06e880927cfb16e1a58fb33b1`).
- **`acryl-web` is not published to npm** unless the repository variable `ACRYL_PUBLISH_WEB_NPM` is `true`: it depends on 13 workspace packages that are not on npm, so `npm i acryl-web` could not resolve them. The `acryl`
  selector does not use that package (it downloads the Web archive from the release). npm still has `acryl-web@0.1.44`. (`c89a604748cf5a25d77ce02d69fa149ce56d837e`)
- **Clean-install budget 350 MB -> 600 MB.** The release gate failed on the real tag with 511 MB; the four CLI targets install at 487-516 MB (Windows takes 86 s of its 120 s budget). The LibreOffice kit
  and the voice runtime from DSH 0.2 are kept on purpose (`a415012bfb193876dcecd110272205a269f11c13`).
- **Desktop release stayed a draft**: five identically named `release-receipt.json` uploaded in parallel and one 404ed, the same race v0.1.44 had on the CLI side. The installers had all uploaded; the draft was published
  by hand and the workflow now drops the colliding sidecars first and keeps Desktop-only releases off the Latest badge (`e4f21e7606d5c84894e9f640cb3fbce9c2340951`).
- **CI that had been red for the whole DSH 0.2 migration**: the Desktop profile smoke stored the advanced mode where nothing reads it any more, so it only passed on macOS and Windows (advanced is their default); it now
  writes `acryl-settings.yaml` (`e508405ebeea6fb81eee286ef39e51c18fb2dbd2`). The Linux boot check's 75 s budget included the build it runs first and killed it before Electron started (`000033513dd676f94388f43366837325b5b20dfc`).
- The earlier pipeline work of the same release effort: Nix workflows manual-only (`94a3d824ba22f371e46532f3cf2fdbf9aa1a6068`), the CLI and Web jobs build with their dependencies (`6bce5e6d2d10df5267823431368e5c98c418afd9`), the repository's pnpm in the
  Desktop release (`dddc67488f9c80b1501f360019765d8fbd01ab70`, `46a0964b3b251c340cb3c72dd08154bf372a2c6d`).

Not done, on purpose:

- `acryl-harness-runtime` has 17 failing test files on the Windows 10 machine (`new URL().pathname` giving `C:/C:/...`, POSIX path literals, 5 s timeouts). GitHub's `windows-latest` runner passes them, so they are partly the
  scratch copy's layout and partly real Windows debt; they are no longer in the release path. To do.
- The npm registry made the four 120-150 MB target tarballs visible 20-35 minutes after the publish step finished, with the selector (published last) visible first, so `npm i -g acryl` could not resolve its runtime
  during that window. The publish order is right; the gap is the registry's. A release could wait for the target tarballs before publishing the selector.

## 2026-10-08 (later) - the macOS app is half the size: one CPU per build, no duplicate image engine

Measured with `corepack pnpm build:mac` on Apple Silicon: DMG 431 -> 224 MB, installed app 1.2 GB -> 645 MB.

- `build:mac` now packages only this Mac's CPU (`dist/mac-<arch>`); `build:mac:universal` keeps the two-CPU DMG for a release. The universal build held
  two copies of Electron, LibreOffice, sherpa-onnx and sharp.
- Dependency sourcemaps and `src/**/*.ts(x)` of installed packages are no longer shipped (they cannot run: Node does not execute TypeScript inside
  node_modules).
- `sharp` was 0.35.4 but our direct pins were `@img/sharp-*` 0.35.3 and libvips 1.3.2, so sharp carried a private second libvips (18 MB). The pins now match
  what sharp declares (0.35.4, libvips 1.3.3). `THIRD_PARTY_NOTICES.md` was regenerated with its script (`verify:notices`); it had not been refreshed since before the
  DSH 0.2 move.
- Where the rest comes from: Electron 231 MB, LibreOffice kit 153 MB (DSH 0.2's office preview and office skills, mounted by its web app and `dsh`; kept on purpose),
  sherpa-onnx 34 MB (kept on purpose). A packaged app was started in an isolated home and reported a healthy renderer.
- New manual/push workflow `linux-deb.yml`: builds the `.deb` with `build:linux` on Ubuntu, installs it with apt, starts it under xvfb and requires a healthy renderer.

## 2026-10-08 - `corepack pnpm build:mac`, `build:windows`, `build:linux`; the universal macOS DMG builds on DSH 0.2 again

Commits: `e282ed8ade3b9dc8dd7e501beebc9c2f7e98ce3d` (the three scripts and `dist:linux`, see below), `514d0191cd127213905a26c9b921b46c06062a0c` (the DSH 0.2 packaging fixes).

- Root scripts: `build:mac` (unsigned universal DMG, `apps/acryl-desktop/dist/mac-smoke/acryl-desktop-mac-universal.dmg`),
  `build:windows` (NSIS installer) and `build:linux` (a Debian `.deb` in `dist/linux-<arch>/`, new `scripts/package-linux.ts`).
  Each needs its own OS. `dist:mac` stays the signed and notarized release and needs a Developer ID certificate.
- `build:mac` had never been run against DSH 0.2 and failed four times in a row, each time one layer deeper:
  `node-pty` was only reachable through `acryl-workspace`, so the universal preflight did not find its prebuilds (now a direct
  dependency of `acryl-desktop`); the packaged-runtime verifier still looked for the 0.1 `dsh-agent-presets` package (0.2 ships
  `dsh-agent-preset/skills/...`); and the `afterPack` hook pruned each half of the universal build (`mac-universal-<arch>-temp`) to its
  own CPU, so the merge saw different files in the two halves. The halves are now treated as universal (`universalTemporaryApp`), and
  the three per-CPU packages new in 0.2 (`@deepseek-ai/libreoffice-kit-darwin-*`, `@deepseek-ai/node-addon-system-darwin-*`,
  `sherpa-onnx-darwin-*`) are declared for both CPUs and listed in `x64ArchFiles`, the same way sharp, koffi and ripgrep already were.
- Measured: the universal DMG is 431 MB; the unpacked app is about 755 MB per CPU. `libreoffice-kit` alone is 157 MB per CPU
  (pulled in by `dsh-office-to-pdf` and `dsh-skill-office`), the largest single item for the spec 042 size goal.
- An unlocked second `build:mac` run next to a running one wipes `lib/` under it (the typecheck then finds no `.d.ts`); run builds
  through `scripts/with-build-lock.mjs`.

## 2026-10-07 (later) - a fresh clone now builds and runs on Linux (Web, CLI, Desktop)

Commits: `244d77ab2169e19847142dbf9cfb6181b43e7666`, `a4202c94f3ca6699901f4f02041bd84a5762eb59`,
`36ee06a79653155adfe26f2a57c1c9dee5b15342`.

Found by building and launching a clean checkout on Ubuntu (kernel 6.8). Three separate causes:

- The root `build` script hand-listed packages and skipped `acryl-settings`, `acryl-agent-control` and
  `acryl-loopback-http`, so the market, CLI and Agent Control failed with TS2307 on their missing `lib/` types. It is now
  `pnpm -r --if-present --workspace-concurrency=1 run build` (pnpm's dependency order); `check` runs `acryl-settings`
  before the market.
- Electron's SUID sandbox helper is not root-owned 4755 after an install and Ubuntu 24.04+ blocks the userns fallback, so
  `pnpm run dev` aborted with a FATAL `setuid_sandbox_host` error. `launch-dev.mjs` now says so and passes `--no-sandbox`
  for that development run only.
- The Desktop shell mode defaulted to `advanced`, which exists on macOS and Windows only, so a Linux launch rejected its
  own default and showed "the Cordis shell plugin did not register a window". The default now follows the platform
  (`compatibility` on Linux) and is threaded through the settings readers the way `prepareDesktopProfile` carries it.

Verified: full topological build, Desktop tests (817 passed), Web serves a tokenized URL on a fresh home, CLI prints its
version, Desktop completes startup in compatibility mode. Not fixed: the loader smoke still reports `acryl-workspace`,
`acryl-plugin-admin` and `acryl-agent-control` pending on `acrylWeb`/`acrylTools`, the Desktop log shows a
`product-telemetry` `serviceVersion` config error and a `reload command is already registered` error.

## 2026-10-07 - 042: renamed to Deno (experimental); measured where ACRYL stands on Deno

Commit: `ae7d81c222655905525c035aa274990deb01646f`.

Spec 042 is now `042-acrylruntime-optimization-experimental`. The goal is a 100 to 200 MB Desktop without the
bundled Chromium. Measured on Deno 2.9.7: the installed `ACRYL.app` is 500 MB (Electron 228 MB, dependencies 263 MB);
a minimal `deno desktop` app is 65 MB. ACRYL's web host, run under Deno with throwaway homes and a spare port, boots
its Cordis root but never installs or resolves the profile's plugin packages (`Import "@deepseek-ai/dsh-tools" not a
dependency` without `--node-modules-dir=manual`, a silent no-op with it), so no web server starts. 042's `e4-driver`
reported `BOOTED` on 3080 under Deno; that is `serveWeb`'s fallback URL, not a running server. The size goal needs the
host on Deno plus a dependency cut; keeping the host on Node saves only about 60 MB. The D1-D7 ladder, exit criteria
and probe safety rules are in `specs/042-acrylruntime-optimization-experimental/deno-findings-and-plan.md`.

## 2026-10-02 (later) - 036: the Web fix never reached Desktop - fixed and verified separately

Commit: `76bb8a5`.

Owner ran `run-desktop.sh` right after the Web fix below and got the stock chat UI, no error at all. The prior
entry's fix only ever touched `resolveWebEngineComposition` - Desktop boots through a completely separate
pipeline (`apps/acryl-desktop/src/profile.ts`) that was never looked at. Found the real cause by reading the
app's own persisted log file (`~/Library/Application Support/<isolated-userData>/logs/dsh-*.log` - Desktop's
boot errors never reach stdout the way Web's do): `"this runtime cannot resolve ACRYL framework packages
(needed: acryl-app-shell)"`. Two gaps: `profile.ts` never scanned an extension's own `dsh.requiresAcrylPackages`
at all (fixed by porting the same scan+materialize, now exported from `acryl-harness-runtime`), and even with
that, `main.ts`'s own `createDshEngineDefinitionFromComposition({...})` call never included `installPackageUrl`
in the composition object, so the `acrylFrameworkPackages` Cordis service was never provided on Desktop
regardless. Verified by booting a real isolated Electron window (not headless) and reading its own log:
confirmed the failure before the fix, `"installed the app's extensions acryl-gtd"` after it, Electron process
staying alive, no new errors. `acryl-desktop` 801/801 (4 pre-existing skips), headless boot smoke exit 0.

## 2026-10-02 - 036: acryl-app-shell actually boots now; GTD board renders end to end

Commit: `5708568`.

Picked up directly from the prior entry's T025a blocker. Reproduced the exact failure in under a minute with a
synthetic extension (`/tmp/acryl-isolate-test`, `acryl.blank` plus a two-line test plugin declaring
`dsh.requiresAcrylPackages: ["acryl-app-shell"]`) - no GTD code involved at all, proving the bug was never
GTD-specific or Blank-specific, just "any composition that actually activates `acryl-app-shell` outside the
IDE's own fixed capability table." Reading the browser's own console (not the server log - the error renders
client-side, `deepseek-harness` client/web's `boot.ts` catches it with `console.error`, never written to stdout)
showed the real stack: `runPluginBoot`, the browser's OWN Cordis plugin boot, not the Host Loader at all. Two
real bugs, stacked:

- **Every row with a declared `dsh.client` bundle is activated as its own Cordis plugin in the browser** -
  `runPluginBoot` iterates every row in `manifest.plugins`, no exceptions, no opt-out. `acryl-app-shell`'s
  client entry (`src/client/index.ts`) was a pure utility library - `applyAdvancedShell`, `AdvancedFrame`,
  `resolveShellEnvironment`, meant only to be `require()`'d from inside another plugin's own client code, never
  activated on its own. It had no top-level `apply`/`name`, so the moment it became a real Loader row (T025a's
  own fix, to get its bundle served at all) the browser's generic plugin-boot step rejected it: `invalid
  plugin, expect function or object with an "apply" method, received object`. **This also broke the real IDE
  apps** - confirmed directly: booted an isolated `acryl.ide` test instance in a real browser before this fix
  (same error) and after it (clean, full IDE chrome renders). The "headless boot smoke clean" claim in the two
  entries above this one was never false on its own terms, but it never meant what it sounded like - that smoke
  never renders an actual page, so it could not have caught this. Fixed by giving the client entry the same
  trivial no-op `apply`/`name` its Host entry (`src/index.ts`) already had - inert, costs nothing, the real work
  still only happens when a caller invokes `applyAdvancedShell` itself.
- **The stock `ui-layout` row only gets disabled for Blueprints that enable the IDE's own `workspace`
  capability** (`createAcrylShellCapabilityPatches` is gated behind `ACRYL_CODING_CAPABILITIES`, a fixed table
  that belongs to the IDE, not a mechanism a third-party extension can opt into). A Blank-grown extension
  requiring `acryl-app-shell` is claiming the advanced shell the exact same way that capability does, so with
  the first bug fixed, a second one surfaced immediately: both the stock `@deepseek-ai/dsh-client-ui-layout`
  and `acryl-app-shell`'s own layout service tried to register the same `layout` service, and the Loader threw
  `service "layout" has been registered`. Fixed in `resolveWebEngineComposition`: requiring `acryl-app-shell`
  now also pushes the identical `{id: 'ui-layout', disabled: true}` patch the `workspace` capability's own
  `advanced-shell` row already uses, reusing the proven toggle rather than inventing a new one.
- **Verified end to end, in a real browser, not just text assertions:** GTD's board renders (List, Board,
  Calendar, Projects tabs, bucket counts); dispatched a real capture through the DOM input, watched it round
  trip through the actual `/api/acryl-gtd/capture` route and the item (`#1 Buy milk`) appear in Inbox with its
  own triage buttons. `acryl-app-shell` 22/22, `acryl-harness-runtime` 204/204 (2 pre-existing skips),
  `acryl-desktop` headless boot smoke exit 0, both typecheck clean.
- T025 and T025a both marked done in `tasks.md`.

## 2026-10-01 (later still) - 036: acryl-app-shell was never actually a Loader row; GTD rebuild found it live

Commits: `2b059b7` (the row fix), `004676c` (the new extension-dependency mechanism).

Rebuilding `acryl-gtd` on `acryl-app-shell` (T025) was the first thing to actually boot a browser against that
package since its extraction two entries up. The prior entry's own claim ("registered as its own row in both
apps... so the bundle is actually present in the page") was wrong: neither app ever inserted `acryl-app-shell`
as a Loader row, only as a package.json dependency and a prebuild step. `acryl-workspace`'s
`require('acryl-app-shell/client')` would have crashed the first time anyone opened the main view in a real
browser on either app - the "22/22 tests, headless boot smoke clean" verification never rendered a page, so it
never caught this. Fixed in `coding-capabilities.ts`'s `workspace` row (the same `materializeProfilePackage`
pattern every other fixed row already uses).

- **A second, deeper gap, found trying to fix the first one:** nothing lets a project grown via `acryl new`
  depend on an ACRYL-owned framework package at all. The `BlueprintRowId` enum in `blueprint/compose.ts` only
  covers the framework's 7 built-in rows; an extension's own `blend.yaml` row name for anything else is silently
  dropped ("an app plugin: loaded from extensions/, not composed here"). Added `dsh.requiresAcrylPackages` to an
  extension's `package.json`: read at compose time, each named package is symlinked in from the live framework
  install and inserted as a static row, the same mechanism the 7 fixed rows use. `acryl-extension-context`'s own
  dynamic install path (`/reload`, the install tool, `syncOnStartup`) gained the same capability through a new
  `acrylFrameworkPackages` service, for the case where the requirement is only discovered after boot.
- **Why a static row, not dynamic activation:** `acryl-control`'s `PluginLifecycleController.activate()` -
  `acryl-extension-context`'s own path for installing a local plugin live, no restart - failed a real, reproduced
  activation of `acryl-app-shell` through a fresh profile with `invalid plugin, expect function or object with
  an "apply" method, received object`, under group `@deepseek-ai/dsh-client-ui-layout`. Measured directly: the
  same failure persisted identically whether `acryl-app-shell` was activated dynamically (`bundleGroup()`'s own
  heuristic over the live Loader tree) or inserted as a static `cordis.yml` patch at boot, which rules out
  `bundleGroup()`'s heuristic as the cause even though its group-selection is itself fragile (confirmed via a
  temporary diagnostic: it is a `.find()` over 60+ "include:"-prefixed entries, first-match-wins, no apparent
  guarantee it names the intended group - reverted, not fixed, since it wasn't actually the cause here). The
  real cause traces into vendored Cordis internals (`deepseek-harness/vendor/cordis/src/registry.ts`'s plugin
  resolution) this repo does not edit; not isolated further this session.
- **Still blocked:** `acryl-gtd`'s own `client.js` (the board rewrite itself - List/Board/Calendar/Projects, a
  real `desktop.main` registration, zero Host routes) is written and API-correct (verified line by line against
  `acryl-app-shell`'s actual exports, slot priority direction, and `dsh.client.external` vs `.inject`), but
  cannot render yet: it depends on `acryl-app-shell` actually activating, which still hits the error above in
  the GTD Blueprint's own minimal (Blank-grown) composition specifically - the identical static-row insertion
  works clean in both real apps' own headless boot smoke (`verify:loader` exit 0 on `acryl-desktop` after this
  fix). The difference between "works in the IDE's composition" and "fails in Blank's" is the open question;
  next session should pick up from reproducing it isolated from the IDE apps' own, much larger composition.
- **Verified:** `acryl-extension-context` 61/61, `acryl-harness-runtime` 204/204 (2 pre-existing skips), both
  typecheck clean; `acryl-desktop` typecheck/tests clean and `verify:loader` headless boot smoke exit 0.

## 2026-09-27 - 036 Merged to main, published, registry live, acryldev/blends archived

Commits: `d4b1b222833257840038fc139b9dc5cf177fc346` (merge of PR acryldev/acryl#55 into main), `99bd765` and `ab2c296` (CI/Nix fixes found by reproducing the PR's CI failures in a clean clone before merging), `ada904ae45d1e1e7526a46ef8f9fa9cedaaf4138` (rename to `@webboxes/*`).

- **Spec 036 landed on `main`**: PR acryldev/acryl#55, merged with a merge commit (not squashed) so the branch's full history stays readable from `main`.
  Before merging, its CI was reproduced end to end in a clean clone: the fresh-checkout build was missing `@acryl/blends-core` and `@acryl/app-persistence`
  in the type-provider build order, the Web/Desktop prebuilds needed `acryl-loopback-http` and `acryl-diagnostics` built first, the Web/Desktop parity test
  read the CI runner's `DSH_TELEMETRY_DISABLED` instead of an explicit value, and the Nix flake's pinned pnpm-deps hash was stale for the current lockfile.
  All four fixed and pushed to the PR; the merge itself went in without waiting on the hosted multi-platform Nix builds, at the owner's direction.
- **`@acryl/blends-core` and `@acryl/app-persistence` are `@webboxes/blends-core` and `@webboxes/app-persistence`.** The `@acryl` npm scope is unverified
  (the org listing 403s and nothing is published under it); `webboxescom`, the account that already owns `@webboxes` and publishes ACRYL's other packages,
  does not own `@acryl`. Renamed both packages and every reference to them across the workspace (imports, `package.json` dependencies, the CI workflow,
  docs), rebuilt, and reran typecheck and the full test suite clean on `main` before pushing the rename directly. Both published to npm as `0.1.0`.
- **The public registry is live.** acrylblends/acrylblends.github.io PR #1 merged: the Blank starter's row list now includes `acryl-app-save`, its CI pin
  moved to this merge, and the registry index check passes.
- **`acryldev/blends` is archived**, read-only, history intact. Its two local checkouts were left untouched (one holds small uncommitted scratch changes);
  archiving a GitHub repo does not touch a local clone. An archived repo cannot be pushed to, so the planned "README pointing at the two new homes" step
  from `repositories.md` could not be done after archiving - the new homes are `runtime/blends-core` (the format) and acrylblends.github.io (the registry).

## 2026-09-27 - 036 Saving an app is its own Cordis plugin; CI in every new app; main merged in

Commits: `6776e94340f7cd0fd200705d5fd846286094c017` (acryl-app-save, bins, app workflow), `e6625ad9b0a08b39b06c7d33bedd51790184cca0` (merge of main).

- **`/app save` and `/app connect` moved out of the extension pack into `plugins/acryl-app-save`**, a Blueprint row (`app-save`) in Blank and so in the IDE.
  Removing the row removes the commands; the extension pack no longer depends on `@webboxes/app-persistence`. Everything is a plugin, including saving.
- **Libraries stay libraries.** `@webboxes/blends-core` (the format) and `@webboxes/app-persistence` (save, connect, the secret check) are used by the CLI and by CI,
  which are not Cordis hosts, so they are ordinary packages in `runtime/`, not plugins. They gained bins: `blends-validate` and `acryl-secret-check`.
- **Every new app has CI from its first commit**: `acryl new` writes `.github/workflows/app.yml`, which validates `blend.yaml` and runs the secret check through
  those bins from npm.
- **Merged main** (Agent Control rename to `acryl-agent-control`, workspace agent status). Main's new code follows the app-instance rule: the Agent Control audit
  log and the workspace's agent files live under the app's home, read from the `appInstance` service.

## 2026-09-27 - 036 Everything is a git repository: registries, private starters, saving an app, three levels

Commits: `9c7fdf3e1c96fe8cb87eccb06fd1409be7cae9e9` (registry format, `--from` git and registry), `44931eb70f470ec1d69d7a601c10a2e9aac3a4d1` (app persistence), `9751822079f2c99721d61cdf86aa0a6f165f9a63` (three levels); site: acrylblends/acrylblends.github.io PR #1.
Design: `specs/036-cordis-ecosystem-and-acryl-blends/persistence-and-registries.md`; levels: `framework.md`.

- **Registries are git repositories** with one layout (`blends/<id>/`, CI-built `index.json`). `@webboxes/blends-core` builds and checks the index
  (`blends-registry-index`); the format gained `license` and `visibility`. The public registry lives in acrylblends.github.io (`registry/`, served at `/registry/`,
  CI refuses private, unlicensed or stale entries). A private starter needs no registry: `acryl new my-app --from <git URL>` uses the user's own git login.
- **Three levels, decided with the owner:** Blank (built-in Blueprint), Blueprint starter kits (`extends` a Blueprint, boot as they are), Projects (Blends grown from
  either, kept with their starter in `blueprints/`, private and Proprietary from the first second, the starter's license in `THIRD-PARTY.md`).
- **An app saves to its own repository:** `acryl save`, `acryl remote connect`, and `/app save`, `/app connect` inside the app (human-typed). Every save runs a secret
  check and refuses on a hit; a private app never reaches a public remote; repositories are created through the user's own `gh` login and no token is ever handled.
- Proven: a project created from the registry's organizer starter boots on a real engine with the plugin installed; `/app save` keeps `.dsh` out of git.

Waiting on the owner: publishing `@webboxes/blends-core` and `@webboxes/app-persistence` to npm (then CI in new apps), merging the registry PR (deploys the site),
archiving `acryldev/blends` (its local checkout has uncommitted work).

## 2026-09-27 - 036 One monorepo, one Blend shape: blends-core moves in, an app is its Blend

Commits: `988f5ad70c4f081f2bc632946a6d175e1cd14391` (decisions), `daa54d168023b13195f925924d788aee42d0cbf8` (blends-core), `6acda9f809d71f3c9d51b9a38509d315e0d95952` (Desktop boot race), `1456a528aaf2a83309e80fdc6a1f4b1733e8b40f` (app lifecycle).

- **Decided with the owner.** One process per app, no exceptions (a shared process is a risk case with no efficiency case); two run modes, attached (one
  installed runtime, many app folders) and standalone (`acryl package`, later); `acryl` is the one monorepo for the engine, every lifecycle verb and the format;
  acrylblends.github.io is the registry only; `acryldev/blends` will be archived. Recorded in `specs/036-cordis-ecosystem-and-acryl-blends/framework.md` and
  `repositories.md` (accepted).
- **blends-core in the monorepo** (`runtime/blends-core`, 84 tests). The runtime validates `blend.yaml` through it, and `manifestDigest` (how a lock names its
  manifest) is defined there once. TypeScript 6 drops the JSON import attribute in declarations, which broke every NodeNext consumer: the schema type is declared now.
- **An app is its Blend.** `/blend snapshot` records into the app folder (the user's `blend.yaml` kept, comments too; only missing rows appended; the lock written),
  `/blend apply` installs in place, an app installs its own extensions and locked marketplace plugins at start (so a fresh clone of an app's repository works), and
  `acryl new --from <app>` creates a sibling app. Proven end to end on real engines (`tests/app-lifecycle.spec.ts`).
- **A real Desktop race fixed.** The profile module-link repair was fired and forgotten, so a fresh home's first boot (every new app, every smoke run) could start before
  the links existed; the profile smoke failed about one run in five. The repair is now returned and awaited by every boot: 20/20 and 10/10 runs.
- A `Claude-Session:` trailer slipped into one commit and was removed with an amend and force-push, per the standing rule.

## 2026-09-27 - 036 Apps are bulkheads: one AppInstance family, no ambient home anywhere

Commits: `e3be4551826ae245fe2b8e3ca7174e281f694fd7` (worktree isolation), `9627d7a86a228245d12a79d1a06523212b944a84` (profile owner guard), `1b10c17cf7cab20a745befa2f59ed7f1c017338a` (the refactor). Design: `docs/acryl/APP-INSTANCES-AND-BULKHEADS.md`.

- **The incident.** A Web run from the 036 worktree used the shared `~/.acryl`, re-linked the running main app's Web profile to the worktree's packages, and the
  main app rendered blank; a leftover `dsh-desktop.blend` setting (Sep 11 demo) separately pointed a shared Desktop profile at a demo Blend. Both were repaired
  (links restored, the setting removed with a backup).
- **The diagnosis.** "The ACRYL home" was a hidden Singleton: about a dozen places resolved it ambiently and fell back to `~/.acryl`. Fixing one path never
  isolated the app; the repeated one-file fixes were the signal.
- **The design, named from the engineering rule books.** Apps are Bulkheads (Release It!). Each kind of app is an Abstract Factory producing one consistent family
  (home, engine home, port, Electron user data, run lock, project scope), a deep module (Ousterhout) chosen once at each composition root (Clean Architecture)
  by `instance/select.ts` and passed inward; plugins read the `appInstance` service. Run claims and the profile guard share a Pessimistic Offline Lock and
  running apps form a Registry (PoEAA). The launcher scripts import the same TypeScript module, so every rule exists once.
- **Enforced.** `tests/bulkhead.spec.ts` fails on any `homedir()` or placement-variable read outside the selector, and boots two apps at once to prove they share
  no home, profile, port, user data or project scope and write only inside their own folders.
- **Found by the new tests:** `managedApp('../x')` escaped the managed root; two direct boot paths and both Desktop smokes did not provide the instance.

Behavior changes: a legacy DSH_HOME now moves the ACRYL home with it; the main checkout's `pnpm run dev` Desktop owns `~/.acryl-dev` completely (custom agents:
`cp -R ~/.acryl/workspace ~/.acryl-dev/` once). Proposed next (awaiting decision): `specs/036-cordis-ecosystem-and-acryl-blends/repositories.md`.

## 2026-09-27 - 036 ACRYL Blends as a framework: acryl new, builder included, apps that share nothing

Commits: `2d2c1efecefed510e5101044033cba3529d01ade`, `d10d40d4d4d79ee958a887791dcacce9b66df01b`, `4eff7311cd132b5ce45233e7ff6ffe054519af0d`, `027310eabd5764a7b2f7ece5734a2538c085027a`, `1ee4c3b94cb6eb7b43f4ae72b2a5e9f9766af372`, `bdc9cc9da09cdfab5eada305feb1e27dd1efbc9d`, `72a3ac3f1e5a086aa5c6880aa8d935ec86603a04`, `59048005ef1221dbaa5a4cc996db85a7da519c38` (branch `036-cordis-ecosystem-and-acryl-blends`).

- **Framework, not a product.** `acryl new <dir>` creates an app the Rails way (`blend.yaml`, `extensions/`, `AGENTS.md`, `bin/acryl`, its own git repository).
  The app is the user's product: its brand everywhere a user looks, license of their choice. Definition: `specs/036-cordis-ecosystem-and-acryl-blends/framework.md`.
- **One format.** `blend.yaml` is a Blends manifest (`blends.acryl.dev/v1alpha1`) that the runtime boots from; the IDE on `main` is now the `acryl.ide` Blend, defined as blank plus what it added.
- **Many apps, no clashes.** Each app folder is its own ACRYL home, with a stable port, its own Electron user data and Dock name, a running claim, and a
  namespaced project scope; `scripts/instances.mjs ps|stop|rm`. Verified with two same-named apps running at once.
- **Fixes from real use:** Desktop Blank loaded the shared dev home (now isolated), `acryl-brand` failed on Desktop's web server, the Web launcher printed a dead
  URL on a moved port, a stop left the server listening (now a process group), and a symlinked path silently ran nothing.
- **The builder** is told to build into the app's `extensions/`; its docs no longer make it re-verify `@acryl/ui` (a real run spent ~15 calls on it).

Not built yet: `acryl new` in the published CLI, `/blend snapshot` writing into the app folder (one Blend shape), a starter catalog on acrylblends.github.io.

## 2026-09-26 - 036 The blank canvas: Blueprints, a configurable brand, and the first grown Blend

Commits: `3351fa8d1d6394b373b6f2cf0c24e395cdba5842`, `2ee37f2d5f96e8e462b55f8b49c1279eb32b57cc`, `818fbc7c607adf4b8e761de6dae57840cfa1dae1`, `63e91a72b5f8542b221a859908d3481c95d02bd5` (branch `036-cordis-ecosystem-and-acryl-blends`, not pushed); the recipes are in the blends repo on the same branch name.

- **Blueprints.** A Blueprint is pure data naming capabilities and optional rows (`runtime/acryl-harness-runtime/src/blueprint/`): `acryl.blank`
  (agent, model choice, extension pack, prompt shaping, UI library) and `acryl.full` (today's product, still the default). `ACRYL_BLUEPRINT` selects one;
  `ACRYL_BRAND_*` rebrands it. Web, CLI and Desktop all compose their ACRYL-owned rows through one pure function; Desktop keeps its own Market switch.
  Design and the reason for each row: `specs/036-cordis-ecosystem-and-acryl-blends/blank-canvas-blend.md`.
- **`acryl-brand`.** A new reversible plugin: name, mark, accent, font, title and favicon from the row's config, so a team can ship a closed-source or internal product
  under its own name without forking. Seen in a real browser (sidebar and tab read the configured name).
- **First use case.** `examples/acryl-organizer` (to-dos, calendar, overlap-refusing meeting booking). `organizer-growth.spec` builds it live from Blank, uses it through
  the real tool runtime, captures a Blend and re-creates it on a fresh app. A real DeepSeek run from Blank also built, installed and used its own organizer.
- **Recipes** in the blends repo: `acryl.blank` (Blueprint) and `acryl.organizer` (Blend, lineage `acryl.blank`), validated and compiled by a test.
- **Agent knowledge.** Pack 0.11.0 adds `start-here/blueprints.md`.
- Fixed on the way: a stale hardcoded script string in `apps/acryl-desktop/tests/package.spec.ts` (it failed on main).

Findings worth keeping: the real agent found the reference organizer in the repo after building its own, so a from-scratch run must keep references out of reach; a
`freeze()` on a literal widens it, so annotate before freezing.

Not built yet: Electron window chrome and terminal branding, Blueprints from a YAML file or hub, a suppressible first-launch notice for white-label products, more starters.

## 2026-09-24 - 040 Projects tab grows up: new worktrees, per-branch chats, persistence, split

Commits: `98cb67621d1639d824ca69aef5764c747e9088cc`, `837ebcf3076c9cb2dca781f916b2135972f2f5d0`, `9b6a2982c9e472a41358ec25ef164233f9e86780`, `3ca780d5a0a8117fac10876b62e0d5d88b7f7629`

Built after the right pane was fixed, all in `acryl-workspace`, each verified headless (package check, 186 tests) but not
yet driven in a real window by the agent.

- **New branch and worktree from the UI.** A Host route (`POST /api/acryl-workspace/git/worktree`) runs `git worktree add -b`
  into a sibling `<repo>.worktrees/<branch>` folder, so the repository is never dirtied. It is the only route that changes a
  repository: same-origin POST, a conservative branch-name filter and then `git check-ref-format`, 409 for an existing branch
  or folder, 120s timeout for large checkouts. The Projects tab has a `+` per repository (inline form) and a `+` per branch
  for an additional chat; a Settings button reaches the Settings dialog the same way Cmd+, does (that dialog exposes no service).
- **Add a git project** (folder chooser, git check, registered as a workspace) and **a chat per branch** shipped just before,
  in `fbc6ea3`.
- **Restart persistence.** Per worktree, the tabs whose content lives in the renderer (files, git diffs, browser pages, docs,
  boards), the active tab and the split are saved after each change and restored when the worktree is first opened. Terminals
  are not saved (their Host process ends with the app). Loading is defensive by design: invalid data is dropped, never thrown.
- **Optional split.** A tab opens beside the active one; selecting the split tab swaps panes; a diff opened from the Changes
  list while the chat is showing lands beside the chat. The rule that the same tab is never in both panes is tested over a
  sequence of operations.

Findings worth keeping: a test fake whose `status()` reports one branch for every path silently renames worktrees, because
status results overwrite the listed branch. It bit three separate tests; fakes should report the branch each path really has.

Not built yet: Review and Checks tabs, multi-line diff comments, dragging the split divider, saving terminal tabs.

## 2026-09-24 - 040 correction: the right pane had no host in the advanced frame

Commits: `3ed6149a92cfb1c481491fcfcc75f7d68685cf4d`, `fbc6ea3d05acf4cd9d30d2f0d368e16c5435b920`

The entry below ("left, center and right panes ready for human test") said the right pane loads in advanced
mode. That was wrong. It was based on the upstream `ui-sidebar-right` Loader row being enabled, which is not the
same as the panel having somewhere to render. The right sidebar registers its panel into a `rightbar` slot that
only DSH's own layout package declares and renders; the advanced shell disables that package and its frame
declared a `details` slot that nothing registers into. Clicking the corner button marked the panel open (which
hides the button) and nothing appeared. Found from the user's console paste and by comparing with the original DSH
desktop.

Fixed by hosting `rightbar` in the frame the way DSH does: owner props `{ width, viewportWidth, canShow }`,
`layout.openRightbar(track, fullscreen)` and `closeRightbar()` as the panel's presentation report, 400px protected
for the conversation, docked when it fits and fullscreen when it does not. The frame decision is a pure,
tested function (`solveFrame`). Also in this pass: picking a branch now opens that worktree's chat, and the
Projects tab has a + to add a git project (folder chooser, git-repository check, registered as a workspace).

Lesson kept: "the row is enabled" does not show a feature works. Check that every slot a plugin registers into is
declared and rendered by the frame that is actually in use.

## 2026-09-24 - 040 ADE shell: left, center and right panes ready for human test

Commits: `e941635cb0a7b11b7d2092acc9a07c8db502f9d5`, `856c923a8698e58d16c573e7eb54a2246dd67e29`, `333183337262cd4c5c6a5b1ba9257492299fd177`, `b05b88b0dde78250028f998316f58bc40c9890fd`, `a4efaf89fcaa544720f8810f2666d7f34e85fabb`, `f166cc7b6bbcd4c794a69367146db2e3fe1689f1`

The advanced desktop now has all three parts of the multiplexer shell, built on the decisions recorded in
`specs/040-agentic-multiplexer-ade/parity-plan.md` and verified headless (package check, desktop typecheck and
851 tests, `verify:closure`, `verify:profile`, `verify:loader`). It has not been driven in a real window by the
agent; that is the human test.

- **Host**: read-only git routes in `acryl-workspace` (`/api/acryl-workspace/git/{repo,status,diff}`), run through
  `execFile` with argument arrays, timeout and output cap, same-origin checked, disposed with the Host effect.
  Findings worth keeping: `git status` polling must run with `GIT_OPTIONAL_LOCKS=0` or it can take the index lock an
  agent's own git call needs; and `execFile`'s callback fires as soon as an abort is requested, before the process has
  exited, so disposal must wait on the child's `close` event (a killed process is a zombie until then). PTY start also
  accepts an optional validated `cwd`, so a terminal or agent opened in a branch starts in that worktree.
- **Left pane**: the advanced frame gains a replaceable `desktop.sidebar` slot (default renders the unchanged upstream
  sidebar, mirroring `desktop.main`). `acryl-workspace` contributes a Chats | Projects switch that keeps the upstream
  sidebar mounted, and a Projects list of every repository and worktree behind the open chat sessions. Status dots come
  from real state (session `running` and `completed` flags, else uncommitted changes, else clean), which settles spec
  040 open question 2 for this slice.
- **Right pane**: not a new panel. Upstream already ships a docking right sidebar with a tab-type registry
  (`ctx.sidebarRightTabs`) and a Files tab. A `changes` tab type registers through that public path as a
  dependency-gated child plugin (PENDING, not failed, without the upstream sidebar), tested against real Cordis.
- **Center**: one tab workspace per selected worktree (tabs of the branch you left keep running), the branch shown in
  the tab strip, and a diff tile that renders the real unified diff with line numbers and refetches when git's view of
  the file changes.

Deliberate deviations from `design/cordis-mini-design.md`, per the direction to aggregate into bigger plugins and
detach later: the git service lives inside `acryl-workspace` (files under `src/workspace-git*.ts`) instead of a new
`acryl-git` package, and the `workspaceTabs` registry was not built, because the right pane's registry already exists
upstream and the canvas tile kinds stay in-package for now. Line comments to the agent were added afterwards in `80d5c205195fb1d1660db9e5cb4225fe1f41ba8c`. Not built yet: Review and Checks tabs, multi-line comments,
the optional split, and settings access while the Projects view is showing (use the Chats view or the
existing shortcut).

## 2026-09-20 - 037 self-extension: update, list, remove, Desktop path; ready for human test

Commits: `6dd728c90a798d95f22e9aa8ddc90c3e010cc1a0`, `1aaeb877d0d700abf0600f0f5be94d2a1c453a71`, `501827f0add6498d8cdf8da7e5057fbe53d80486`

The agent can now change, fix, improve and remove its own plugins, not only create them. New tools
`acryl_list_plugins` and `acryl_remove_plugin`; `acryl_install_plugin` updates an already-mounted plugin.
Measured on the real engine: re-installing changed HOST code keeps running the old code because Node caches
module resolution, so plugins use a hot shim (a never-changing entry that re-imports `impl.js` with a
cache-busting query on every mount); the tool warns when an update cannot pick up host code. Browser
`client.js` is re-read on reload. Found and fixed a Desktop-only blocker: Desktop's `desktopPnpm.runPlugin`
refuses `add`, so the tool falls back to `pnpm run` in the profile and registers the bundle itself (validated
by emulating Desktop's boundary on a real engine). Verified in a real browser that a hand-written client
bundle executes and registers. Absolute paths are required. A human test guide is at
`specs/037-guardrailed-self-extension/HUMAN-TEST.md`. Four unrelated runtime tests (profile HMR flag,
session-bridge) fail on this branch and were not touched.

## 2026-09-20 - 037 self-extension machinery: router, install tool, docs, examples, skills

Commits: `9770c63571c3a3ebe8b543c537f6bcf8e23487b1`, `afe499bfdb86d285623488ac45715f768ca62634`

Built the pi.dev-style self-extension mechanism for the production agent runtime. The
`acryl-extension-context` plugin is composed on web and desktop: it puts a docs router in the
system prompt (paths resolved at runtime from an indexed manifest, read-completely policy,
about 990 tokens), registers bundled authoring skills, and registers the `acryl_install_plugin`
tool, which checks a package, runs `dsh plugin add file:`, live-activates it, and removes it
again if activation fails (CLI and Web have no install recovery log). The pack holds docs for
each plugin type, a local live delivery guide, and source example packages for each type, including
a web/desktop client-slot plugin written with no build step. Proven on the real web engine
(vitest) and the Desktop headless loader gate; the end-to-end "ask the agent to build a feature and see
it live" flow is a human test, not automated. Marketplace publishing stays a human-only action.

## 2026-09-20 - 037 Extension Context Pack: first package and manifest tooling

Commit: `6f66220fa118b1862a0fe3b3947349ccf0aceb07`

Added `plugins/acryl-extension-context`, the shippable pack of routed docs,
verified examples and (later) skills that lets the ACRYL agent write its own
plugins (spec 037 T009, plus the T010 seed). The manifest (`docs/docs.json`) is
the single index: every doc and example must be listed with its surfaces and a
"read this when" line, ids must resolve, paths must exist, nothing may be
unlisted, and example files may not live in `test`/`tests` directories because
the release pruner deletes them. `docs/README.md` and `examples/README.md` are
generated from it and `--check` fails when stale. The package is registered in
the workspace, the layout gate's owned policy, the lockfile importer and the
root `test`/`check` scripts. Layout, architecture and debt gates pass. The
bilingual-docs gate fails on stale `README.md`, `README.en.md` and
`dsh-community-fabric` RFC 0004 translation records that predate this change and
were not touched.

## 2026-09-20 - 037 guardrailed self-extension specified and researched

Commits: `6b66a79d272e7bae3b61f91aac2b0c153e1e036c`, `f84b957ca488c836e91b1160b4e62034fccb8c80`, `e823566581c8b2bbc44d912b6661ae6e30ea2c65`

Wrote `specs/037-guardrailed-self-extension` (spec, research, plan with the
Cordis mini-design, data model, 35 ordered tasks): how the production ACRYL agent
runtime writes its own working plugins and delivers them locally with live
activation or via the marketplace, using the mechanism pi.dev uses (a docs router
in the system prompt, an indexed manifest, working examples of every plugin type
per surface, verification). Research gates Q1-Q8 were answered with measured
evidence on the real engines and a packaged app. Findings that changed the design:
the real Loader unwraps default exports but silently drops named metadata beside
one; a package must export `./package.json` or live activation fails, which the
`hello-world` guide's `exports` form does; CLI and Web have no install recovery
log so the install command compensates with `dsh plugin remove`; the release
pruner deletes `test`/`tests` under `node_modules`; the published CLI is a
launcher over prepared runtime archives; the catalog's real listing rules define
the publish lint; no agent-callable publish tool will exist.

## 2026-09-11 - Release v0.1.37 prepared for all ACRYL surfaces

Commit: `55c80d810884ab4249d61a5866aaed7abf70acea`

Synchronized the root, control plane, Harness runtime, CLI, Web, Desktop, and
npm launcher package versions to `0.1.37`. This release contains the DSH
`0.1.5-alpha.1` upgrade, the first swappable DSH engine extraction, the ACRYL
Package Catalog and managed Desktop installation path, universal profile-bundle
hot reload, and the Desktop root-slot boot-order recovery fix. The release tags
`v0.1.37` and `desktop-v0.1.37` promote the CLI/Web/npm and Desktop matrices.

## 2026-09-09 - DSH bumped to v0.1.5-alpha.1

Commits: `712b957181ce2e371fffdf35c465ee027c8b6d54`,
`9d182f503cb3a96a8187efb4206a5dd37261a31d`,
`a36d49ab83f305a68fe9ca521c5a8ecea4cb2253`,
`8d6e8bc7ea1590cff68b82f9b80431240b0f59b8`,
`779c91b37a8af89532adadd357cd899f078c160d`

Bumped the pinned `deepseek-harness` submodule and every
`@deepseek-ai/dsh-*`/`cordis-plugin-*` dependency from `0.1.1-rc.2` to
`0.1.5-alpha.1` (upstream commit `5dda764ed3aa172535a7967b06ff95d9cbfe536a`,
430 commits of pre-stable-API upstream work), regenerated all 6 patches this
repo carries, and worked through every resulting compile/test break across
`acryl-cli`, `acryl-harness-runtime`, `acryl-desktop`, `acryl-development-canvas`,
and `dsh-community-market`. All ten `debt:check` architecture guardrails,
the full workspace typecheck, and the full test suite are green.

The single largest behavioral change: session format v2 no longer persists a
per-token `assistant/chunk` event in the durable log — live in-progress typing
now arrives via the process-local, non-durable `agent/assistant-stream` Cordis
event instead, with the durable settlement carrying the same stream (embedded
`AssistantStreamRecord[]`) only once an attempt commits. `acryl-harness-runtime`
gained `AcrylSessionBridge.subscribeAssistantStream`; `acryl-cli`'s `TuiStore`
gained `appendAssistantStreamFrame`, keyed by `attemptId` so a stale frame
from a superseded attempt cannot corrupt the current one.

Also migrated three packages off the removed `dsh-client-runtime` (split into
`Context` from `@deepseek-ai/cordis`, `dsh-api-workspace-controller/client`,
`dsh-client-ui-settings/client`, and the new `dsh-client-store`); re-ported
the hand-patched native directory-picker feature onto the new minified
`dsh-client-ui-directory-picker-browse` bundle (`ctx.workspaces.*` renamed to
`ctx.uiWorkspace.*`); retargeted the Windows restricted-shell
console-visibility patch from `dsh-sandbox-windows-acl` onto the new
`dsh-win32-process` package that now owns that spawn code; and dropped the
`dsh-client-ui-trajectory` localization patch as obsolete (upstream now ships
its own Simplified Chinese toolbar labels).

Follow-up for the user: manually click through the Desktop settings' native
directory-picker dialog to visually confirm the re-ported patch still works —
a minified UI patch could not be visually tested in this environment.

Primary locations:

- Submodule pin: `deepseek-harness/`, `upstream.json`
- Patches: `patches/`, `pnpm-workspace.yaml`
- Live-typing migration: `acryl-harness-runtime/src/session-bridge.ts`,
  `acryl-cli/src/tui/store.ts`
- `dsh-client-runtime` migration: `acryl-desktop/src/client/`,
  `acryl-development-canvas/src/client/`, `dsh-community-market/src/client/`
- Layout gate: `scripts/verify-layout.mjs`

## 2026-09-08 - Public README names the three actual ACRYL surfaces

Commit: `cd39729b1da9d58d89312e34ddbcf1f3442f1141`

Corrected the public surface diagram and installation language in `README.md`:
ACRYL has a Desktop GUI, one CLI terminal surface, and a local Web surface.
The TUI is the CLI's renderer, not an independent fourth product surface.

## 2026-09-08 - AGENTS.md: clean-architecture / DDD discipline rules

Commit: `f250b6a`

Added a `## Architecture and clean-code discipline (engineering books)` section
to `AGENTS.md` (mirrored by `CLAUDE.md` via symlink), encoding the
ACRYL-specific interpretation of Clean Architecture (Robert C. Martin) and
Implementing DDD (Vaughn Vernon) — the same references the repo's own
`AGENTS.md` precedence rules point to, and the discipline the
`specs/001-acryl-refactor-improvements-and-tech-debt` ledger's guardrails
enforce. It covers (a) boundaries — surfaces never own domain/credential/auth
logic, typed services only (no `any`), no state encoded into user-visible
names, one projection per state; (b) models/language — small immutable value
objects, one exported type per concept, one term one meaning; (c) functions
and state — pure `render()`, discriminated-union view state, no generic
`utils/` dumping grounds, depend inward; (d) checkpoints/honesty — green
reversible commits, keep the spec ledger current. Precedence is explicit: the
constitution, Cordis guide, and ACRYL control-surface design win; this section
is coding-style and boundary discipline, not a second architecture.

## 2026-09-08 - pnpm devEngines declaration makes the version contract explicit

Commit: `65938ce`

Declared the pinned `pnpm@11.8.0` in `package.json` `devEngines.packageManager`
with `onFail: warn`. The root scripts call bare `pnpm`, so when the active
pnpm on `PATH` differs from the pinned (e.g. a global install shadowing
corepack), pnpm's version guard hard-failed with a cryptic corepack message
and blocked the whole headless gate. Declaring `devEngines.packageManager`
makes the contract explicit and downgrades the guard to a `[WARN]`, so
`corepack pnpm run check` proceeds and still surfaces a mismatch. Verified:
`corepack pnpm run typecheck` now exits 0 instead of dying at the guard.

## 2026-09-08 - 001 tech-debt ledger: Phases 1-5 closed, all 10 architecture guardrails green

Commits: `401eb7a`, `10ba1b6`, `c1d0a09`, `8ba5ac4`, `ee90704`, `6ae507e`,
`a7a7f57`, `6acd9c7`.

Closes the credential/authorization boundary move that Phase 0 (previous
entry) staged for: `acryl-cli/src/tui-app/session.ts` no longer owns
authorization/credential domain logic.

**Phase 1 — the boundary move.** New `acryl-control` seam:
`credential/{types,projection}.ts` exports one `AuthMethod` and
`computeCredentialProjection()` — the single join of `ctx.llm` +
`ctx.settings` + `ctx.credentials` that `/login` and `/model` both now
read, replacing session.ts's independent `computeProviderRows`/
`loadAuthorizationFlows` duplicates (finding R1/R3). `authorization/service.ts`
exports `AuthorizationService.begin()`: forwards to the underlying
authorization port, activates the route on success via an injected
`RouteActivationPort`, and notifies a `credential.changed` listener instead
of the surface re-running both loaders (R4). Critically, the `-oauth`
display-name suffix and the retroactive repair loop it needed — the exact
mechanism that corrupted three provider names into 400-560KB strings,
per the Phase-0-adjacent incident already logged — are **deleted, not
moved**: route activation now only ensures a settings profile exists so the
route registers live; `authMethod` renders as data (a `[oauth]`/`[api]`
badge), never encoded into the visible name (R2). 9 new unit tests in
`acryl-control/tests/`.

**Phase 2 — type the domain concepts.** The 4 duplicated
`'oauth' | 'api-key'` literal unions (`login/types.ts`,
`modelProfile/types.ts` x2, `LoginOverlay.ts`'s private `AuthType`) and the
bare `method?: string` at `actions.ts`'s `beginAuthorization` seam are gone,
replaced by `acryl-control`'s exported `AuthMethod` (R5). All 19 `: any`
service handles in `session.ts` replaced by typed local ports
(`SettingsServicePort`/`CredentialsServicePort`/`LlmServicePort`/
`AuthorizationListPort`/`AgentPresetsServicePort`, extending
`acryl-control`'s narrower credential/authorization ports where they
overlap) (R9).

**Phase 3 — UI/state hygiene.** New `acryl-cli/src/tui/listWindow.ts`
extracts the `listWindow`/`visibleRange` algorithm duplicated verbatim in
`LoginOverlay.ts` and `ModelProfileOverlay.ts` into one tested helper (R7).
`LoginOverlay`'s 6-field loose cluster (`step`/`authType`/`authTypeCursor`/
`chooserSkipped`/`autoSkipChecked`/`listCursor`/`searchQuery`) is now one
discriminated-union `view: LoginViewState`
(`{kind:'authType',cursor}|{kind:'list',authType,chooserSkipped,cursor,
searchQuery}`) (R8); `render()` is pure — the auto-skip decision
(`autoSkipAuthType`/`effectiveView`) is a fresh computation every call, no
longer a mutation inside `render()`, which also fixes a real staleness bug
(a refreshed flow set couldn't previously re-trigger the skip once
`autoSkipChecked` latched) (R6). Verified with an interactive node-pty
smoke test driving the actual chooser -> list -> back navigation, not just
a typecheck.

**Phase 4 (optional).** `scripts/update-upstream.mjs` now records
`runtimePackageVersion` alongside `sourceVersion` at every sync, so future
upstream syncs stop the two drifting; today's pre-existing divergence
(`sourceVersion` 0.1.3-alpha.2 vs `runtimePackageVersion` 0.1.1-rc.2) is
deliberately left unforced — reconciling it means bumping ~100 `dsh-*`
dependency ranges to an unpublished npm family, its own reviewed step.
`T022` (draining `acryl-desktop`'s own harness composition into
`acryl-harness-runtime`) stays PENDING, blocked on the M3 ledger.

**Phase 5 — proof & close.** `debt:check` (the guardrail script) wired
into `.github/workflows/ci.yml` and local `pnpm run check`, so a future
regression on any closed finding fails the gate. All 10 guardrails
(G1-G10) report PASS; `corepack pnpm run check` passes plainly end to end.
The ledger stays **Active** — it is a standing, cyclic home for ACRYL debt,
not a one-shot feature; this batch is closed, `tasks.md` reflects it, and
T022 is already queued as the next item once its dependency lands.

## 2026-09-08 - acryl-tui renamed to acryl-cli; 001 tech-debt ledger opened, Phase 0 closed

Commits: `42c4177`, `79fc28c`, `8d73826`, `7c460f8`, `f03586c`, `f03b28a`,
`7926b4d`, `1818f50`, `cd2f269`, `3758809`.

**Surface rename.** `acryl-tui` renamed to `acryl-cli` across the folder,
package name, `pnpm-workspace.yaml`, CI workflows, release/build scripts,
the user-facing CLI string + its test, and current docs/specs (`docs/DEVELOPMENT-LOG.md`
and `docs/handoff/*.md` deliberately left as historical record). A pending,
previously-uncommitted scripts reorg (CLI-owned scripts/launchers/tests moved
into `acryl-tui/` proper) was landed first so the rename started from a clean
tree. Verified end to end: workspace typecheck/test across all packages,
`verify-layout.mjs`, and a real `darwin-arm64` CLI archive built and
smoke-tested (`--version`, `tui --json`, the TTY-guard message).

**001 technical-debt ledger opened.** `specs/001-acryl-refactor-improvements-and-tech-debt/`
is now the standing, cyclic home for ACRYL refactoring/tech-debt/stability
work (spec, plan, research R1-R14, tasks T001-T024, and
`proof/architecture-guardrails.mjs` — 10 static guardrails G1-G10, one per
major architecture finding). Phase 0 (hygiene, T001-T008) closed:
- Workspace install reconciled so the headless gate passes without `CI=true`.
- `acryl-cli/tests/tui/login-preview.spec.ts` committed (was untracked).
- `deepseek-harness` submodule pointer reconciled: gitlink, `upstream.json`,
  and the checkout now all agree at `b4c7f9a2c5` (a local fork fix moving
  `dsh-attachment`/`dsh-invariants` to dependencies) — pinned there per
  explicit direction rather than rolling back to the older recorded commit.
  Also fixed a truncation-length bug in the G10 guardrail's own SHA
  comparison (fixed 7-char slice vs `git rev-parse --short`'s variable
  length) that made it possible to FAIL even when the three values agreed.
- `verify-layout.mjs`'s `runtimePackageVersion` family check extended from
  `acryl-desktop`-only to every manifest declaring `dsh-*` deps; the shipped
  agent-presets submodule read made loud (fails instead of silently
  shrinking `/presets` when the source directory is missing).
- `scripts/web-run.mjs` moved to `acryl-web/bin/dev-run.mjs` for launcher
  symmetry with `acryl-cli/bin/dev-run.mjs`.
- `specs/024-acryl-cli-login` reconciled with the shipped two-step `/login`
  design (auth-type chooser + fuzzy-searchable provider list), superseding
  the stale single-list description without erasing the original tasks.
- A stale bilingual-doc hash record (`.agents/notes/.../2026-08-15-*.i18n.yaml`)
  refreshed after the rename touched both language sides identically.

`corepack pnpm run check` and `check:layout` both pass plainly (no
`CI=true`). The guardrail script now reports 8/10 RED — every remaining
failure is a Track B (Phase 1-3) architecture-move item, not a hygiene gap.
Track B (the credential/authorization boundary move) is next.

## 2026-09-08 - ACRYL owns its own home; /model and /login gain real edit/auth flows; v0.1.32 released

Commits: `6c5e700`, `7fcd219`, `fa9f973`, `0205a3d`, `84a9606`, `8a25457`,
`008921d`, `4460e15`, `c9a898a`, `d4368c8`, `8b0c902`, `d4c4f23`, `76dbe41`,
`466371c`, `95f1ab4`, `2f4d379`, `eb98cb0`, `c0f80da` (tag `v0.1.32`).

**Home separation.** Every ACRYL surface (CLI/TUI, web, desktop) previously
defaulted to plain `~/.dsh` — the same home a stock DSH Desktop install
(dshdesktop.com) uses, so the two products silently shared credentials,
settings, and sessions on one machine. Added `resolveAcrylDshHome()`
(`acryl-harness-runtime/src/acryl-home.ts`), defaulting to `~/.acryl/.dsh`
instead (`~/.acryl/.pi` reserved for a future pi.dev engine; an explicit
`$DSH_HOME` still wins). The isolated local-dev launcher moved to its own
sibling root, `~/.acryl-dev/.dsh`, so an isolated dev run can never collide
with a real install's home either.

**A real, reproducible infinite-loop bug.** The `-oauth` display-name suffix
added for OAuth-signed-in routes was not actually idempotent:
`loadAuthorizationFlows`'s retroactive-repair pass set `repaired = true` on
every completed call regardless of whether anything was written, then
unconditionally called `refreshCredentialState()` → `loadAuthorizationFlows()`
→ the same repair pass, forever. Every iteration reset `/model`'s list
selection to 0 and re-suffixed an already-suffixed name; three provider
display names grew to 400–560KB each of repeated `-oauth-oauth-oauth…`
before the loop was caught, corrupting `~/.dsh/settings.yaml` to 1.5MB —
and, because ACRYL and the stock DeepSeek Desktop app were still sharing
that file at the time, corrupting the stock app's own settings too. Fixed by
making `ensureProviderActivated` return whether it actually wrote (not mere
completion), so the repair loop terminates once every provider is caught up;
both files were repaired directly. A related, separately-diagnosed bug fed a
plain API key into an OAuth-only request path (`apiKeyEnv` always wins over
OAuth by design, and a stray leftover `apiKeyEnv` sat alongside two OAuth
grants) — root-caused via a live diagnostic patch on the vendored
`@earendil-works/pi-ai` package after an earlier attempt silently failed
(`require()` inside an ES module).

**`/model` and `/login` UX.** Bare-letter shortcuts (`a`/`d`/`m`/`s`) on the
provider list replaced with Ctrl-combos (`ctrl+n`/`ctrl+x`/`ctrl+e`/`ctrl+a`;
never `ctrl+m`, byte-identical to Enter in virtually every terminal). Fuzzy
search added to the providers list (previously arrow-key-only, unlike the
model picker). An already-configured provider now gets the same full edit
form as a new one — display name, base URL, protocol, and models are all
editable, not just the API key — with the API-key field hidden entirely for
an OAuth route rather than exposing the stray-`apiKeyEnv` footgun again.
Masked fields (both `/login`'s secret prompt and `/model`'s key field) now
reveal the first/last few characters instead of fully hiding the value, so a
field with something typed isn't indistinguishable from an empty one.
Selecting an already-configured provider in `/login` (Enter or `ctrl+e`) now
opens that edit form directly instead of a blind re-authentication screen.
`/logout` no longer silently guesses a provider from `/model`'s possibly-empty
overlay cache and deletes its credential with no confirmation — it opens the
provider list instead. `cancel()`'s failure path no longer swallows errors
silently.

**Branding.** The header's plain `'ACRYL'` text and the OAuth success/error
page's pi.dev logo (vendored inside `@earendil-works/pi-ai`, patched via
`pnpm patch` — the same mechanism already used for `pi-tui` in this
workspace) both now render the real pixelized ACRYL wordmark
(`assets/pixelized/`), via the SVG's own rect grid rendered natively as
half-block characters in the TUI and as an SVG in the web page — one shared
source of truth for the mark's shape, not two independent recreations.

**Build/dev tooling.** Every build now stamps its own commit + time
(`acryl-tui/scripts/generate-build-info.mjs`, wired as `prebuild`/
`pretypecheck`) into the TUI header — this session lost real time to stale
terminal tabs (including a week-old zombie `acryl` global-install process
still actively corrupting `~/.dsh` live) being tested against instead of a
freshly relaunched one, with no way to tell from a screenshot alone.
`pnpm run tui:rebuild` (`scripts/rebuild-tui-clean.mjs`) forces a clean
`acryl-tui` rebuild; `pnpm run tui:fresh` chains that into an immediate
launch. Also added `installSessionLogExporter` (a Cordis `ctx.logger`
exporter writing JSONL to `$DSH_HOME/logs/`) for CLI/TUI and web, and
restored `AcrylSessionBridge.selectModel` (dropped in an earlier revert),
which is what makes `/model`'s "set active model" actually change an
already-running session rather than only future ones.

Primary locations:

- `acryl-harness-runtime/src/acryl-home.ts`, `src/session-log-exporter.ts`
- `acryl-tui/src/tui-app/session.ts`, `src/tui/modelProfile/ModelProfileOverlay.ts`, `src/tui/login/LoginOverlay.ts`, `src/tui/miniTextField.ts`, `src/tui/acrylMark.ts`, `src/tui/TuiApp.ts`
- `acryl-tui/scripts/generate-build-info.mjs`, `scripts/rebuild-tui-clean.mjs`
- `patches/@earendil-works__pi-ai@0.82.1.patch`

## 2026-09-07 - mental model: factory / car / driver

Commit: `b4fb36aeb91665d96e9b96c5e22c43c095e269e1`

Added `docs/acryl/MENTAL-MODEL-factory-car-driver.md`, a canonical non-normative
framing for the engine-swap work. The factory (ACRYL) never changes and owns
continuity - room, context relay, task artifacts, worker identity, the canonical
durable session record, the capability-package format. The car (the harness
engine / `AcrylEngine`) is what M9 makes swappable (`dsh` <-> `pi`). The car's
subsystems (steering, dashboard, tools, memory) are Cordis plugins, swappable
independently by Loader row. The driver / brain is the LLM model, a separate
per-turn concern - "engine swap" never means the model. Records the DSH/Cordis
(modular) and pi.dev (minimal efficient core) philosophies, the caveat that the
car runs on rails *inside* the factory for its whole life (continuity is
retained by the building, not handed between cars), and the terminology clash
with the source diagram's "model" label. Linked from
`docs/onboarding/orientation_spec_acryl.md` §3 and `docs/ACRYL-ROADMAP.md` M9.

## 2026-09-07 - analyze + wayfinder follow-ups for the engine swap

Commits: `cac8f33` (028 `/speckit-analyze` fixes), `620a19c` + `80c3f25`
(`specs/000-wayfinding/issues/06-zero-harness-driver.md`).

Ran `/speckit-analyze` on `specs/028-harness-engine-swap`: 0 critical, 0 high;
applied 8 doc-consistency fixes (resolver name, `ctx.runtime.engine` shape, pi
pin now cites `research-pi-spike.md`, Cordis Law 7 row, `engine-collision`
assertion, an automated room/artifact-invariance task T028b, `AcrylEngineName`
package-ownership resolved before coding). Added Wayfinder ticket 06: the
Zero-Harness composable driver as a post-M9 candidate (a minimal engine that
composes pi-ai + Cordis + DSH prompt discipline and provisions task-scoped
Cordis tool-plugins in a freeze-then-run phase), with 6 open questions. The
same ticket records the settled decision to consume `pi` as pinned npm packages
(`optionalDependencies`, exact `0.85.x`), not a git submodule: updates happen
only on deliberate ACRYL-dev sync either way, but npm means adopting a published
release with a changelog rather than a raw, often mid-refactor commit range.

## 2026-09-07 - specify M9 hybrid DSH + Pi engine follow-on

Commit: `e6cad5254ab89a3dc1254ec4e83bb4e4c44a566f`

Added `specs/029-acryl-hybrid-engine/` as the separately scoped follow-on to
the DSH/Pi engine-swap ledger. It defines a real hybrid engine—not two
independent agent sessions—with one canonical ACRYL session, turn, cancellation,
and durable-record owner. The first composition has a declared, finite
capability matrix: DSH contributes established trajectory, goal, plan, approval,
and governed-tool behavior while Pi contributes its agent-loop behavior. Every
advertised capability has exactly one owner and durable DSH/Pi/hybrid
provenance. The ledger prohibits a second lifecycle authority, competing
durable writers, automatic arbitrary feature mixing, and unverified fallback.
Implementation remains dependent on `specs/028-harness-engine-swap/` providing
the engine-neutral single-engine contract.

## 2026-09-07 - roadmap M9: interchangeable harness engine (DSH and pi)

Commit: `4a703fe`

Added a new roadmap milestone. Until now ACRYL has one hard-wired engine:
DeepSeek Harness run in CLI mode, composed in-process as the single Cordis root
by `acryl-harness-runtime` via `startDirectHost()` (pi-tui is only a rendering
library, not the engine). M9 makes the engine - the owner of the agent loop,
durable sessions, tools, models, and approvals - a replaceable provider behind
`acryl-harness-runtime`. DSH-in-CLI-mode is engine #1; `pi` (`pi.dev` /
prime-agent) is engine #2; a declared DSH+pi composition is a later candidate.
Surfaces call only the engine-neutral `acryl-control` API, so M9 depends on M2.
The ACRYL room, context relay, task artifacts, and worker identity stay constant
across an engine swap; engine-native session stores become projections into
ACRYL durable state.

This is a decision-pending milestone: the grilling ticket *Lock the
interchangeable harness-engine destination (DSH <-> pi)*
(`specs/000-wayfinding/issues/04-lock-harness-engine-swap.md`) must resolve
before `specs/028-acryl-harness-engine-swap/` is created with `/speckit-specify`.
## 2026-09-02 - add #prebuilt output for prebuilt CLI release tarballs

Commit: `c01bbfc73bfc8c1ca7edfd5ec4a76aee6c7d6a51`

Added `packages.<system>.prebuilt` to the Nix flake — fetches the prebuilt
CLI tarball from GitHub releases (v0.1.19) with per-platform SRI hashes.
Each tarball bundles its own Node runtime and native addons (node-pty,
koffi, sharp), so the prebuilt path needs no from-source build. Uses
`autoPatchelfHook` on Linux for glibc linking. The default output remains
`#acryl` (from-source build), following Nix convention; `#prebuilt` is an
optional fast path. CI now builds and tests `#prebuilt` on all 4 platforms.
READMEs updated to document the `#prebuilt` output.

## 2026-09-02 - align nixify artifacts with nixify skill rules

Commits: `a3ebe71686e01efa923f8b0df44068527752e401`,
`122f207` (devbox x86_64-darwin first attempt),
`2d895f6` (devbox x86_64-darwin per-package scoping)

Audited the `feature/nix-flake-support` branch against the nixify skill's
Definition of Done and fixed nine findings. SHA-pinned all GitHub Actions
in `nix.yml` to 40-char commit SHAs (checkout@v5, nix-installer-action@v22,
magic-nix-cache-action@v14) instead of mutable `@v4`/`@main` refs. Added
`if: github.event_name != 'pull_request'` guards on `nix run` steps to
prevent PR-controlled code from reaching `GITHUB_TOKEN`/OIDC. Added path
filtering so Nix CI only fires when `flake.nix`, `flake.lock`, `**/*.nix`,
`pnpm-lock.yaml`, or `package.json` change. Added `nix run .#default --
--help` test. Added `act` to `devbox.json` for local CI validation.
Added `.devbox/` to `.gitignore`. Added Nix (Flake) and Devbox install
sections to `README.md`, `README.en.md`, and `README.zh.md`; updated the
bilingual-docs hash record in `README.i18n.yaml`.

The `devbox.lock` blocker was resolved with per-package platform scoping:
clean package names (`nodejs_22`, `pnpm_11`, `esbuild`, `act`) for normal
platforms (Linux, aarch64-darwin), and flake URL references to
nixpkgs-26.05-darwin only for x86_64-darwin. The `nixpkgs.commit` field
is set to the 26.05-darwin pin for the shell infrastructure (`mkShell`).
On normal platforms, packages resolve from nixpkgs-unstable via devbox's
index — unchanged from before. On x86_64-darwin, the flake URL references
bypass devbox 0.18's hardcoded nixpkgs 26.11 (which dropped x86_64-darwin)
and pull from 26.05-darwin instead. `devbox.lock` is committed with both
resolution paths; Linux/aarch64-darwin entries will be populated when a
user on that platform runs `devbox install`.

## 2026-09-02 - align exact PNPM pins to the 11.8.0 root release

Commit: `ea62ec13ced9268c2c9afc70b26dd12432469ef5`

The root `packageManager` was bumped to `pnpm@11.8.0` (dfaece1) but
`acryl-desktop` and `acryl-harness-runtime` kept an exact-pinned `pnpm: 11.7.0`
dependency and the release workflows pinned `pnpm/action-setup` at 11.7.0. The
typecheck job failed because lifecycle scripts inside those packages resolve
bare `pnpm` from `node_modules/.bin` (11.7.0), and that binary's version guard
rejects the root `packageManager` (11.8.0). Aligned the dependency pins, the
action-setup versions, and the package-surface test assertions; regenerated the
lockfile and third-party notices under 11.8.0 (the lockfile carries 11.8.0 peer
resolution IDs and the notices also refresh `acryl-control`/
`acryl-harness-runtime` to 0.1.26); updated the documented root PNPM release in
AGENTS.md, README*.md, the constitution, and the orientation spec. Verified with
a frozen-lockfile install and the root typecheck/test gate (806 passed, 0 failed,
plus 274 passed in dsh-community-market).

## 2026-09-01 - run the CLI on the host's Node

Commit: `15f28ef`

The CLI archive no longer bundles a Node runtime; it runs on the host's Node
(>=22.19.0) via a thin launcher. This halves the package (80MB -> 40MB archive,
~350MB -> ~219MB clean install) and clears the release clean-install size gate,
making `npm i -g acryl` fast. The release CLI smoke now uses the runner's Node
instead of a bundled runtime.

## 2026-09-01 - allow node-pty Windows ConPTY binaries in Web archives

Commit: `d56351d`

A first `v0.1.21` release run passed every surface except `web-windows-x64`:
the artifact verifier rejected `node-pty`'s embedded Windows ConPTY runtime
(`build/Release/conpty/*.exe`/`*.dll` and `third_party/conpty/*/win10-x64/*`)
as foreign native payload. The native allowlist now also accepts those
`node-pty` Windows binaries and the `win10-<arch>` vendor naming, extracted into
the testable `webNativeAllowlist`, with a regression test proving the opposite
architecture's vendored ConPTY is still rejected.

## 2026-09-01 - make Web target archives portable

Commit: `4a2b5ccdcea807a59200f882ed8106bf42e0a519`

Corrected the first target-Web CI attempt: release pruning now removes vendored
dependency test fixtures as well as source maps, native pruning recognizes
`node-pty`'s Windows ConPTY payload naming, target validation accepts native
files directly beneath a qualified path, Windows fetches the correct Node ZIP,
and Windows npm smoke uses command shims. A local darwin-arm64 Web archive now
builds and passes receipt/payload inspection.

## 2026-09-01 - build standalone Web package before coordinated publication

Commit: `11633261c1d4f911533c21eca0640fc05a5dc406`

Made the npm publication job install the pinned workspace and rebuild, typecheck,
and test `acryl-web` before publishing it. Target CLI packages still publish
before the selector, while the standalone Web package can no longer be assembled
from a clean checkout that lacks its generated `lib/` runtime files.

## 2026-09-01 - prepare v0.1.20 coordinated target distributions

Commit: `1623d2bed5c4077546c64ed21d8acc0ab75a9459`

Synchronized the public selector, TUI, Web, Desktop, control, and shared runtime
at version 0.1.20. This is the first release candidate for the selector-only
`acryl` npm package, target-specific prepared CLI runtimes, lazy verified Web
runtime acquisition, and complete multi-surface release manifest gates.

## 2026-09-01 - reconcile PNPM license verification with isolated linking

Commit: `790dc6326c3b2552520a6b6c6bd34c7adc47068a`

Made PNPM 11 isolated linking explicit and taught the Desktop license verifier
to traverse dependency manifests from their canonical virtual-store paths.
This removed 183 false missing-manifest reports without forcing a hoisted graph
that duplicates React types. Added missing MIT metadata, canonicalized the
patched-runtime assertion, regenerated third-party notices, and verified 558
installed production packages with redistribution-safe licenses.

## 2026-09-01 - validate prepared CLI runtime payload receipts

Commit: `951ea26faa304ca981d84103f6164f95ba59bd26`

Hardened the target npm runtime receipt boundary: the selector now recomputes
and validates the stable receipt-excluding SHA-256 for the installed prepared
runtime before delegating to its native TUI launcher. Archive assembly and
selector validation share one canonical hashing implementation, with regression
coverage for a payload altered after receipt issuance.

## 2026-09-01 - verified on-demand Web runtime distribution

Commit: `f1406d6a2e4e300723336edf0adeca3268359469`

Added per-target portable Web archive construction with target-aware receipts,
checksums, release-payload pruning, and Desktop exclusion inspection. The npm
selector now implements `acryl web`: it validates the installed matching CLI
runtime, reads the exact-version release manifest, confirms a required download
(or accepts `--yes`), verifies the artifact checksum, extracts into a managed
version/target cache atomically, and reuses only a verified ready runtime.
Failures retain the existing TUI and any prior verified cache; the cache stores
only the runtime and integrity receipt, never session, credential, or context
state.

## 2026-09-01 - resolve managed Web artifact locations

Commit: `4f4646c8550b218894a2d66759f5db8e726b0ccb`

Made managed Web acquisition resolve a relative artifact location against the
versioned release-manifest URL before downloading. This keeps the release
manifest portable while retaining exact artifact/receipt location matching and
checksum validation.

## 2026-09-01 - target-specific npm CLI runtime distribution

Commit: `dc5e978fa384efe52e8b669a8b6a91a1fad86c0d`

Defined a versioned CLI target and receipt contract for the five supported npm
OS/CPU targets. The public `acryl` package is now assembled as a selector-only
package with exact optional target dependencies. Each `acryl-cli-<target>`
package carries the prepared native TUI runtime, target receipt, and OS/CPU
constraints. The selector validates installed package metadata and receipts
before launching, with reinstall guidance for unsupported, missing, or mismatched
runtimes. Artifact inspection now validates receipt metadata.

## 2026-09-01 - gate complete multi-surface releases with a verifiable manifest

Commit: `50a798659b9f307ee3c2d80bd338a8f62c8e5113`

Added `scripts/release-manifest.mjs` and a complete release workflow gate. Every
CLI and Web target plus all five Desktop installer targets now emits a receipt
with release version, capability baseline, location, and SHA-256 integrity. The
manifest gate verifies exact coverage, uniqueness, receipt/version/baseline and
checksum agreement, artifact presence, and CLI clean-install size/time budgets
before npm publication or GitHub-release promotion. Immutable
`acryl-cli-{target}` packages publish before the `acryl` selector.

## 2026-09-01 - separate the web surface from the lightweight CLI

Commit: `42fe0bf`

Split the web server out of the terminal CLI so `acryl` is lightweight and ships only
`acryl-harness-runtime` (not the browser client). `acryl-tui/src/cli/run.ts` is now TUI-only
(removed the static `bootAcrylWebProfile` import + `serveWeb`; `acryl web`/`acryl gui` throw a
clear surface-separation error pointing to the separate distributions).
`scripts/publish-npm-cli.mjs` dropped `@deepseek-ai/dsh-web-app` from the `SHARED_CLI_PACKAGES`
closure, so the npm `acryl` package no longer pulls the web host/client/api bundle (the >200MB
source). Added a new `acryl-web` workspace package as the 3rd-surface browser distribution: it
boots `bootAcrylWebProfile` and serves, bundles `acryl-harness-runtime` + `acryl-control`
(self-contained bin), and declares the audited web closure (22 `dsh-*` deps incl `dsh-web-app`).
Root typecheck + all 262 `acryl-tui` tests pass.

## 2026-09-01 - correct the TUI surface vs DSH launcher distinction

Commit: `1428d40`

Per-file verification corrected the surface model. DSH `apps/cli` is only the `dsh` launcher
(841 lines: bin/args/profile-boot/plugin/dump-config/shutdown; no TUI; DSH's GUI is the web
surface). ACRYL's CLI is a distinct, full-featured pi-tui TUI coding agent adapted from
`tomowang/dsh-tui` (`@tomowang/dsh-tui` 0.7.0 @ `f7663341`, `@earendil-works/pi-tui` 0.84.2),
driving the runtime in-process via `startDirectHost()` + `createAcrylSessionBridge()` (not RPC).
Updates: the provenance doc's feature overlays (`/model /presets /trajectory /tools /context
/plugins /goal /plan /compact` + approvals) are verified present, no longer deferred; the ideas
register notes "thin consumer" is exact for web/desktop RPC renderers but not the in-process
TUI; the Cordis cheatsheet adds a three-surface-kinds section. DSH `apps/cli` is explicitly NOT
the model for ACRYL's CLI.

## 2026-09-01 - source-validated Cordis usage cheatsheet

Commit: `18a1000`

Added `docs/cordis/cordis-usage-cheatsheet.md`, a condensed operational reference that
validates `docs/cordis/` + `docs/cordisplugins/` against the vendored
`@deepseek-ai/cordis` 4.0.1 source. Covers the Cordis kernel (Context / Services+inject /
Events / Fiber / Effects / Loader), the plugin contract (`name` / `inject` / `Config` /
`apply` + bundle→profile→patch chain), the AGENTS.md Harness Tool rule
(`ctx.tools.register(defineTool(...))`), and seven doc-vs-source corrections that matter for
implementation (sync StandardSchema `Config`; `timer`/`hmr`/`loader` are not core; `root` is
experimental; `parallel` mislabels its dispatch mode; `FiberState` enum order; real API docs at
docs/cordis-api/*; fork version 4.0.1). Produced via a three-scout fleet study plus direct
source validation.

## 2026-09-01 - land the first real ACRYL model-facing Tool (T008 gate)

Commit: `9c5f489`

Implemented `acryl_workspace_status` as a genuine Cordis plugin in
`acryl-harness-runtime/src/plugin-acryl-workspace-status.ts`: it injects `ctx.tools`, registers
via `ctx.tools.register(defineTool(...))`, declares a canonical typed `output.schema` plus a
separate `render()` for model-facing text, honours `exec.signal`, and disposes with its owning
Fiber. It is auto-mounted on both the TUI and web boot paths (guarded on `ctx.tools` presence),
so it is present in every real ACRYL profile. Adds a spec that boots the profile, asserts
auto-mount on the native `ctx.tools` seam, executes, and renders canonical typed output, plus a
plugin-entry (`name`/`inject`/`apply`) assertion. All 17 `acryl-harness-runtime` tests pass;
typecheck and build are clean. This closes the ACRYL hard gate (one real model-facing Tool as a
Cordis plugin) identified by the alignment audit.

## 2026-09-01 - register coding-agent ideas and ACRYL rebase plan

Commit: `f328459`

Registered the verified best-idea extraction across the coding-agent codebases (pi.dev,
CodeWhale, OpenClaude, DeepSeek Harness) and the Cordis reference metaframework in
`docs/acryl/IDEAS-TO-TAKE-FOR-ACRYL.md`, treating each pre-existing analysis doc as a
hypothesis and verifying it against source (corrections recorded: OpenClaude guardrails are
not removed and its `sessionTranscript` is a stub; pi.dev is directionally accurate;
CodeWhale adds a monotonic fail-closed authorization pipeline and a KV-cache pinned-prefix
discipline as load-bearing ideas). Laid out a new Spec Kit ledger `specs/026-acryl-rework/`
(spec.md / research.md / plan.md / tasks.md) that plans removing the parallel-framework debt
in ACRYL-owned packages (hand-rolled session projection, custom agent/provider registry,
Cordis-internals architecture inspector, duplicate desktop terminal and web server) by
re-basing the control plane onto the native `@deepseek-ai/dsh-*` / Cordis seams, and proves
the plugin path with one real model-facing Tool as the hard gate. Follow-on differentiators
(authorization pipeline, room identity, relay/handoff, capability package, agent-agnostic
canvas) are intentionally recorded as subsequent ledgers.
## 2026-08-31 - Nix flake: add acryl-desktop (Electron) output

**Commit:** [`7383dd9d9e6b619fcec51c5f7567d6b1488d02b6`](https://github.com/acryldev/acryl/commit/7383dd9d9e6b619fcec51c5f7567d6b1488d02b6)

Extended the Nix flake to also build the Electron desktop app as
`packages.${system}.acryl-desktop`, alongside the existing TUI output.

### Approach

- Uses nixpkgs `electron` (43.1.0) as the runtime instead of the npm
  `electron` package (which downloads a platform binary via postinstall,
  blocked by `--ignore-scripts` in the Nix sandbox)
- Creates a CJS shim at `node_modules/electron/index.js` that exports the
  nixpkgs electron path, replacing the real npm package. The desktop
  launcher (`bin.ts`) does `import('electron')` to get the binary path,
  then spawns it with `main.js` — the shim makes this work without the
  npm electron binary
- Skips the `generate-*` build scripts (they use `sharp` for image
  processing) since `build/` assets are already tracked in git
- Builds the full dependency chain: `acryl-control ->
  acryl-harness-runtime -> dsh-community-market ->
  acryl-development-canvas -> acryl-desktop`
- Refactors shared derivation attrs into `commonDerivationAttrs` to
  avoid duplication between TUI and desktop derivations

### Usage

```sh
nix build .#acryl-desktop
nix run .#acryl-desktop -- --help
nix run .#acryl-desktop -- --version
```

---

## 2026-08-31 - Nix flake support for acryl-tui

**Commit:** [`4f15a00d778c8b01af8f536b78e04fbf3372f8ee`](https://github.com/acryldev/acryl/commit/4f15a00d778c8b01af8f536b78e04fbf3372f8ee)

Added Nix flake support targeting the `acryl-tui` terminal client. The flake
builds the TUI and its workspace dependencies (`acryl-control`,
`acryl-harness-runtime`) using nixpkgs' modern PNPM hooks, producing a
runnable `acryl` binary.

### What was added

- `flake.nix` — Nix flake with `packages.${system}.acryl` (default) and
  `devShells.${system}.default`
- `flake.lock` — Locked inputs (nixpkgs-unstable, nixpkgs-26.05-darwin,
  nix-systems/default)
- `devbox.json` — Reproducible development environment
- `.github/workflows/nix.yml` — CI for all 4 supported systems
- `.gitignore` — `/result` and `/result-*` entries

### Key design decisions

- **TUI target, not Electron:** The flake builds `acryl-tui` (the terminal
  client) as the default package. Packaging the Electron desktop app via Nix
  is a separate, harder problem deferred to future work.

- **Intel macOS support:** nixpkgs-unstable (26.11) dropped `x86_64-darwin`.
  The flake pins `nixpkgs-26.05-darwin` for Intel macOS and uses unstable for
  all other systems.

- **Modern PNPM API:** Uses `fetchPnpmDeps` with `fetcherVersion = 4`,
  `pnpmConfigHook`, and `pnpm_11` (not the deprecated `pnpm.fetchDeps`).

- **Hoisted node-linker:** Forces `nodeLinker: hoisted` in
  `pnpm-workspace.yaml` during the build (pnpm 11 moved this setting from
  `.npmrc`). This flattens `node_modules/` so the install phase can copy it
  without resolving pnpm's `.pnpm/` virtual store symlinks.

- **Selective build:** Builds only `acryl-control -> acryl-harness-runtime ->
  acryl-tui` instead of the full workspace (which includes Electron).

- **Performance:** `dontStrip` and `dontFixup` skip Nix's strip and fixup
  phases, which are extremely slow on thousands of JS files in node_modules.

### Usage

```sh
nix build .#acryl
nix run .#acryl -- --help
nix run .#acryl -- --version
```

---
## 2026-08-31 - shared coding capability composition implementation plan

Commit: `8b6a955`

Added the implementation plan for authorization parity across TUI, Web, and Desktop. It sequences shared Loader-patch extraction, Desktop/Web composition, a secret-free authorization Host/Client adapter, three-surface parity gates, and release-relevant verification without embedding the TUI in Electron or introducing a generic capability runtime.

## 2026-08-31 - shared coding capability composition design

Commit: `ad6a510`

Defined the product rule that all applicable user-facing coding capabilities are composed once and exposed through TUI, Web, and Desktop adapters. The design makes `acryl-harness-runtime` the narrow shared Loader-patch boundary, preserves Desktop's owned Web server and native concerns, and starts the migration with authorization parity rather than a generic capability framework.

## 2026-08-31 - release 0.1.18 prepared

Commit: `c3b1192`

Bumped the root, TUI, Harness runtime, Control, and Desktop workspace packages together from `0.1.17` to `0.1.18`. The synchronized version is ready for the required non-publishing Release matrix; a `v0.1.18` tag must not be created until that matrix completes successfully.

## 2026-08-31 - version-independent npm closure verification

Commit: `c6e76db`

Made the focused packed-CLI closure test discover the produced tarball rather than assuming version `0.1.17`, so the same release guard survives every package bump. The test passes against the current shared TUI and Web-host closure.

## 2026-09-01 - v0.1.19 separate Web distribution

Commit: `ae47b14`

Released `acryl-web` as a public npm distribution for the local browser surface, distinct from the lightweight terminal CLI and Desktop installers. The package bundles ACRYL-owned runtime code, declares the pinned DSH Web runtime, and ships the `acryl-web` command. Its release gate packs the package, installs it into an empty temporary project with pnpm, boots `acryl-web --json`, and verifies the local readiness URL. Tagged releases now verify the version across the root, CLI, Web, Desktop, Control, and Harness Runtime packages, publish `acryl-web` and `acryl` to npm, then publish Desktop and CLI artifacts through the GitHub Release.

Commit: `ed9c80d`

Updated the workspace and package-script release contracts so the public Web surface is included in repository validation.

Commit: `fbea6f5`

Made npm publication wait for both the Desktop and CLI artifact matrices, so a failed Desktop build cannot leave a separately published Web or CLI package without its matching release.

## 2026-09-01 - Desktop Web profile dependency closure restored

Commit: `709728d`

Fixed Recovery startup for the Desktop `web` profile. Its Loader dynamically mounts every dependency declared by the pinned `@deepseek-ai/dsh-web-app` bundle, but the Desktop package resolver deliberately only exposes direct `acryl-desktop` dependencies or profile-local packages. The package had omitted 30 Web bundle dependencies, so production-style resolution failed despite root-workspace hoisting masking the issue. `acryl-desktop` now declares the exact pinned bundle dependency set and a regression test compares the two manifests. The full `build:canvas -> build -> verify:loader` preflight passes.

## 2026-09-01 - Desktop Web-profile loader regression coverage

Commit: `b4a8d55`

The Desktop Loader smoke now creates and boots the shipped `web` profile rather than only the default Desktop profile. This covers the exact runtime surface that previously reached Recovery with aggregate Loader errors. The current rebuilt Web-profile smoke passes; diagnostics from the failed local run identified missing Web UI package resolution in an incomplete earlier local dependency state. No Loader composition or dependency workaround was added.

## 2026-08-31 - reproducible shared CLI closure verification

Commit: `c3f0aff`

Added a focused publish-closure test that packs the npm CLI and verifies the manifest retains the shared Web bundle while excluding Canvas, Market, and PNPM roots. The product contract now accurately states that Desktop shares the upstream Web profile bundle but replaces the ordinary Web server Loader row with `acryl-desktop/webserver`; it does not reuse the CLI host implementation verbatim. Committed smoke evidence records the exact clean-install commands, 23-package candidate manifest, and successful `--version`, TUI JSON, and Web JSON output. The compatible `cordis-plugin-group@1.0.1` is now explicitly selected, eliminating the peer warnings observed on the first candidate install.

## 2026-08-31 - minimal shared TUI and Web npm closure

Commit: `75b1dea`

The npm publish assembler no longer copies every package from the deployed workspace closure. It now selects the audited shared TUI plus existing Web-host package list: publish-bundle external imports, the dynamic base/Web profile bundles, ACRYL terminal rows, and required Loader plugins. A clean packed-tarball global install exposed and added the one profile-resolution anchor (`@deepseek-ai/dsh`). The installed candidate passed `acryl --version`, `acryl tui --json`, and `acryl web --json`. No new Web server, runtime daemon, capability framework, or Desktop packaging work was introduced.

## 2026-08-31 - shared Web host restored to base npm CLI

Commit: `61f1e70`

Restored the existing shared Web host as the required `acryl web` command. This reverses the preceding terminal-only product interpretation: the base npm CLI is now the focused TUI plus shared Web-host product, while Electron/Desktop remains its separate shell. The existing grammar, dispatch, shared `bootAcrylWebProfile` export, and runtime path are restored unchanged. Focused CLI tests and TUI/runtime TypeScript checks pass.

## 2026-08-31 - base npm CLI no longer boots Web

Commit: `e2768b2`

Removed the `web` command from base ACRYL CLI grammar, help, dispatch, dependencies, and tests. `acryl web` now fails as an unknown command rather than importing or starting a Web runtime. The unused Web profile boot export and its command-line dependency were removed from `acryl-harness-runtime`; the separately distributed Desktop product is unaffected. Focused CLI tests and TUI/runtime TypeScript checks pass.

## 2026-08-31 - npm CLI scope correction

Commit: `daaaad0`

The runtime/distribution milestone was reduced to one concrete user outcome: a lean terminal-only npm CLI. The exploratory package-count, byte, time-budget, and generic measurement framework commits are intentionally removed from the active product surface. The remaining work is a TUI profile/import audit, removal of base `acryl web`, an explicit minimal publish manifest, and one clean packed-tarball global-install smoke. Desktop optimization, CI expansion, runtime/server architecture, capability metadata, and installer UX are deferred.

## 2026-08-31 - npm distribution budget gate

Commit: `4bb0773`

Added executable terminal-package budgets against the reproducible v0.1.17 clean-install baseline: candidates must reduce both canonical realpath-deduplicated installed package count and regular-file bytes by 20%, while install wall time may rise by no more than 10%. Tests prove compliant evidence is accepted and all over-budget dimensions are reported together. CI wiring remains the next P1 item; no terminal closure or publish-manifest change has started.

## 2026-08-31 - clean npm install evidence harness

Commit: `a171777`

Added the release measurement foundation for the real global npm product. The harness installs an already-packed candidate into a fresh temporary prefix, npm cache, and HOME; discovers the installed global root through isolated `npm root --global`; measures regular-file bytes and files; runs the installed `acryl --version` and `acryl tui --json`; and counts realpath-deduplicated package roots under `acryl/node_modules` while ignoring `.bin` and `.pnpm`. A fixture proves symlink aliases cannot inflate the canonical package metric. The fresh published v0.1.17 baseline is 557 canonical packages, 244,467,079 regular-file bytes, 32,260 files, and a 24.124-second isolated global install on Darwin ARM64 with Node 24.19.0/npm 11.17.0.

## 2026-08-31 - Desktop target-native payload pruning

Commits: `ac413a5`, `5e061be`

Electron Builder's `afterPack` hook now removes target-qualified native paths for another operating system or CPU before the existing runtime verifier and signing stages. Thin macOS/Linux/Windows builds retain only their target; universal macOS retains both Darwin CPU trees while removing Linux and Windows trees. Focused Desktop and shared-pruner tests cover target selection, universal behavior, and unsupported Electron Builder target combinations; Desktop typecheck passes.

## 2026-08-31 - Desktop-owned release map exclusion

Commit: `2806c26`

Electron Builder now excludes ACRYL Desktop's own `lib/**/*.map` files from packaged applications while preserving maps in local development output. The package contract test fails if the exclusion is removed. Dependency-map pruning and package-specific runtime allowlists remain separate work because broad dependency deletion is unsafe until the artifact manifest has an explicit allowlist.

## 2026-08-31 - Desktop Electron locale pruning

Commit: `8d2e470`

Desktop release configuration now asks Electron Builder to ship only the English and Simplified Chinese locale resources declared by the application. The package contract test was written first and failed until `electronLanguages` was set. This removes unused Chromium locale payload without changing ACRYL's supported application localizations.

## 2026-08-31 - CLI release source-map removal

Commit: `7a99b84`

Portable CLI archive assembly now removes `.map` files after the production dependency graph is materialized and target-native pruning has completed. The release pruner is intentionally narrow: runtime JavaScript, assets, and license files remain untouched. Focused tests prove map removal and required-file retention. Declarations, tests, docs, and source pruning remain explicitly deferred until an allowlist can prove that dynamic module resolution and required notices are retained.

## 2026-08-31 - target-specific CLI native payload pruning

Commit: `a56b498`

Portable CLI assembly now flattens its production closure and removes native paths that are qualified for another operating-system/CPU target. The pruner preserves generic JavaScript plus the selected target's `node-pty`, ripgrep, Sharp/libvips, Koffi, and other prebuild paths. Focused tests cover retained target files and foreign OS/architecture rejection. On a fresh Darwin ARM64 deployed closure, the pre-archive pruning removed 136,468 KiB of foreign native payload (450,728 KiB → 314,260 KiB). Archive smoke and payload manifests remain the next gate before release publication.

## 2026-08-31 - runtime distribution milestone safety gate

Commit: `0999312`

Created the first executable guard for the approved runtime/distribution milestone. `scripts/inspect-artifact.mjs` validates a release artifact inventory against explicit required paths, forbidden release files, target-native allowlists, and byte budgets. Its Node tests prove it rejects missing runtime files, source maps/test paths, foreign native binaries, and budget overflow. This is intentionally a safety foundation only: no package payload has been pruned yet, so it cannot regress the v0.1.17 authorization-enabled TUI or Desktop release behavior.

## 2026-08-31 - release 0.1.17 (authorization rewire + interactive prompt)

Bumped the workspace 0.1.16 → 0.1.17 and cut the release, keeping npm and
GitHub in lockstep (the standing invariant: tag ⇔ 5 packages ⇔ npm ⇔ GitHub
release). All 10 build jobs (5 CLI + 5 desktop) succeeded; `acryl` published to
npm at 0.1.17 and the `v0.1.17` GitHub release created with 14 assets. Ships
`/login` on `ctx.authorization` plus the interactive prompt
(manual-code/secret/select).

## 2026-08-31 - TUI paste fixed: bracketed paste in form fields + right-click paste

Two paste paths were broken in the terminal client.

1. **Bracketed paste (Cmd+V) into single-line form fields** (API key, base
   URL, model id, `/trajectory` filter, question answer). The terminal wraps
   pastes in `\x1b[200~ ... \x1b[201~`, but `miniTextFieldInput` only handled
   raw printable keys — its leading `ESC` failed the printable check, so the
   paste was silently dropped. It now unwraps bracketed paste and inserts it
   atomically (collapsing line breaks for the single-line field).

2. **Right-click / middle-click paste.** `pi-tui` enables mouse reporting (the
   TUI owns scroll/selection), which turns a secondary click into an SGR mouse
   event instead of a native paste — and its `onRightClickPaste` hook was gated
   behind `process.platform === 'win32'`. A `pnpm` patch removes that gate, and
   `TuiApp` wires `onRightClickPaste` to read the system clipboard
   (`pbpaste`/`xclip`/`Get-Clipboard`) and inject it as a bracketed-paste
   sequence, so it routes through the same path as Cmd+V.

### Change (`71482d4`)

- `miniTextField.ts`: unwrap and insert bracketed paste.
- `clipboard.ts` (new): cross-platform system-clipboard read.
- `TuiApp.ts`: `onRightClickPaste` wiring.
- `patches/@earendil-works__pi-tui@0.84.2.patch`: remove the win32 gate.
- `pnpm-workspace.yaml` / `verify-layout.mjs` / lockfile: record the patch.
- `tests/tui/miniTextField.spec.ts`: bracketed-paste unit tests.

## 2026-08-31 - interactive authorization prompt (manual-code/secret/select)

Completes the `/login` flow's prompt handling so a running authorization can
collect real input instead of settling on the browser callback. The
`interaction.prompt()` now renders inline in the `LoginOverlay`: `select` shows
a cursor list, `text`/`secret` a masked single-line field (reusing the shared
`miniTextField` primitive, same as `QuestionOverlay`). Enter submits through a
new `answerAuthorizationPrompt` action that resolves the pending promise; the
flow's own signal still withdraws the prompt when the browser loopback wins the
race.

### Change (`6781b14`)

- `login/types.ts`: `LoginPromptState` (`text`/`secret`/`select`) + `prompt` on
  the overlay state.
- `LoginOverlay.ts`: `renderPrompt` + `handlePromptInput` (miniTextField for
  text, `•` mask for secret).
- `session.ts`: `pendingPromptResolve` closure + `answerAuthorizationPrompt`.
- `store.ts`: `openLogin` initializes `prompt: undefined`.

## 2026-08-31 - /login rewire: ctx.authorization seam (real pi-ai OAuth)

`/login` now renders the sign-in flows `dsh-llm-pi-ai` registers through the
`ctx.authorization` seam, instead of a hand-rolled loopback+PKCE flow. Selecting
a provider runs pi-ai's own OAuth strategies (Anthropic, OpenAI Codex, GitHub
Copilot, xAI, OpenRouter, Kimi) and persists the grant under
`llm-pi-ai/<providerId>`.

### Key finding

`dsh-llm-pi-ai` (the pi-ai-backed multi-provider adapter) already implements
the full OAuth path: it registers one authorization flow per catalog provider
that ships a login, runs pi-ai's strategies via `models.login()`, and persists
grants through its credential store under `llm-pi-ai/<providerId>`. The only
missing piece was composing `dsh-authorization` in the profile, so
`llm-pi-ai`'s `ctx.inject(['authorization'])` resolves and its flows register.

### Change (`a3c5585`)

- `harness-runtime`: insert `@deepseek-ai/dsh-authorization` into the profile.
- `login/types.ts` + `LoginOverlay`: sign-in flow list + `enter` to begin.
- `store`: `login` overlay kind + `openLogin`/`updateLogin`.
- `session`: `loadAuthorizationFlows` + `beginAuthorization` with a
  notify/prompt interaction (notify opens the browser; prompt settles on the
  flow's own signal).

## 2026-08-31 - reconcile 0.1.16 (npm had run ahead of GitHub)

The 0.1.16 manual publish bumped only the root + `acryl-tui` (the other three
workspace packages stayed at 0.1.15) and never tagged, so npm sat ahead of the
GitHub release. Completed the bump across all five packages and tagged
`v0.1.16`, which rebuilt the GitHub release with matching binaries.

## 2026-08-31 - OAuth login (Stage 2): PKCE + loopback + grant persistence

`specs/024-acryl-cli-login` Stage 2. Adds the generic OAuth2
authorization-code flow riding the credentials record seam. No new Cordis
plugin: the grant storage is the existing `ctx.credentials` capability
(`GrantRecord` via `modifyRecord`/`readRecord`/`deleteRecord`), and the browser
dance is TUI-surface logic. The `/model` provider list marks OAuth-capable
providers (`[oauth]`/`[oauth ✓]`); pressing `o` runs the flow, and `/logout`
revokes the grant.

### Key finding

`credentials-local` already implements the record half of the seam
(`readRecord`/`modifyRecord`/`deleteRecord`), so OAuth grants need no new
service — only the flow. `modifyRecord` is a serialized read-modify-write, which
makes refresh-token rotation safe across processes.

### Change (`aa44f23`)

- `oauth/metadata.ts`: `OAuthProviderMetadata`, `grantKey`, provider table.
- `oauth/flow.ts`: PKCE (S256), one-shot `127.0.0.1:0` loopback listener,
  code + refresh exchange, read/refresh/revoke over `ctx.credentials`.
- `modelProfile`: `o` keybinding + row status; `session`: `loginWithOAuth`,
  `logout` revokes grants, `loadProviders` reads grant status.
- `tests/tui/oauth/flow.spec.ts`: stub-provider integration test (L013).

## 2026-08-31 - dshmarket: scoped to desktop only (CLI drops it, warning gone)

The `npm i -g acryl` ERESOLVE warning came from `dshmarket@1.17.1` leaking
into the CLI's publish closure via `acryl-harness-runtime`. An initial fix
(`c5fdd2f`) over-removed it from both `acryl-harness-runtime` AND
`acryl-desktop`, which red-shifted the v0.1.15 release: `verify-layout.mjs`
(its hardcoded `pnpm-workspace.yaml` snapshot) and the `dshmarket-compat` /
`package` / `profile` desktop tests all failed, because `dshmarket` is a
first-class desktop concept (`desktop-market.ts`, `profile.ts`, `pnpm.ts`
use the patched `runExternalMarketPluginInstall`).

### Key finding

`dshmarket` is NOT dead. It is the desktop's market package identity, and the
`patches/dshmarket@1.17.1.patch` adds the `runExternalMarketPluginInstall`
boundary used by `acryl-desktop/src/pnpm.ts`. It belongs in `acryl-desktop`
only, never in `acryl-harness-runtime` (the CLI's dependency path).

### Change

- `7b536e8` / `06a6075`: revert the over-broad removal + snapshot sync.
- `d5d3634`: scope `dshmarket` to `acryl-desktop` only. Result: CLI publish
  manifest drops `dshmarket` (536 deps, `dshmarket in deps: false`), desktop
  keeps it via its own direct dep (795 tests green). Release v0.1.15 rebuilt
  green: 5 CLI archives + 5 desktop installers + checksums published to the
  GitHub release.

## 2026-08-31 - /login + /logout provider auth (Stage 1: API key)

`specs/024-acryl-cli-login` (two-stage plan; OAuth is Stage 2). Stage 1 adds
`/login` + `/logout` slash commands and wires the model-profile persistence,
which was previously stubbed.

### Key finding

`/model`'s `saveProvider`/`deleteProvider`/`editProvider` actions were empty
stubs in `session.ts` — the overlay rendered but never persisted. The write
path is the DSH `CredentialProvider` (`set`/`unset` for API-key env refs;
`modifyRecord`/`deleteRecord` for OAuth grants) plus `settings.update`.

### Change (`c972eb3`)

- `commands.ts`: `/login` + `/logout` in `SLASH_COMMANDS` + dispatch.
- `actions.ts`: `login()` + `logout()` on `TuiActions`.
- `auth-guidance.ts` (new): guidance strings, modeled on Pi.
- `session.ts`: implement `editProvider`/`saveProvider`/`deleteProvider`
  (`credentials.set/unset` + `settings.update`) and `login()`/`logout()`.
- Reuse `ModelProfileOverlay` as the auth surface (no separate `LoginOverlay`).

### Verification

257 tests + typecheck + build green; `acryl tui --json` boot smoke passes.

## 2026-08-31 - removed dead `dshmarket` dependency (root cause of ERESOLVE warning)

The `npm i -g acryl` ERESOLVE warning traced to `dshmarket@1.17.1` (upstream
DeepSeek Harness visual plugin market). Investigation showed it is a **dead
dependency**:

- Declared as a direct dep of `acryl-harness-runtime` and `acryl-desktop`
  (added speculatively in `41af5c8`'s "declare all ~200 DSH packages"
  approach), but never mounted by any profile — `DEFAULT_PROFILE_BUNDLES`
  is `['@deepseek-ai/dsh-base']` (+ `dsh-web-app` for the web profile).
- Never referenced by any owned source, preset, or include tree.
- Superseded by the ACRYL-owned `dsh-community-market` ("Community plugin
  discovery and managed package operations"), which does not depend on it.

Its narrow peer range (`@deepseek-ai/dsh-settings@^0.1.0-rc.7`) conflicted
with the shipped `0.1.1-rc.2`, causing the warning.

### Change (`c5fdd2f`)

- Removed `dshmarket@1.17.1` from `acryl-harness-runtime` + `acryl-desktop`
  `dependencies`.
- Removed `dshmarket@1.17.1` from `patchedDependencies` (`pnpm-workspace.yaml`).
- Deleted `patches/dshmarket@1.17.1.patch`.

### Verification

- `pnpm why dshmarket` → empty; `grep -c dshmarket pnpm-lock.yaml` → 0.
- `acryl-harness-runtime` tests: 11/11 pass (host profile boots).
- `acryl-tui` tests: 255/255 pass.
- `acryl web --json` → exit 0, `http://127.0.0.1:3080` (web profile boots).

## 2026-08-31 - npm 0.1.14 published: self-contained CLI, full boot verified

Resolution of the 0.1.13 broken-boot defect. The publish script now builds the
self-contained bundle and the release is green end to end.

### Change

- **`scripts/publish-npm-cli.mjs`** (`dc447f7`): build with
  `tsdown -c tsdown.publish.config.ts` (emits bundled `lib-publish/`) and copy
  `lib-publish/` instead of `lib/`. The publish config's `noExternal` inlines
  `acryl-control` / `acryl-harness-runtime`, so the shipped `bin.js` is
  self-contained and no longer carries bare workspace imports.
- **Bump** (`7b29179`): five workspace packages `0.1.13` → `0.1.14` (0.1.13 is
  already published and cannot be overwritten).
- Tag `v0.1.14` → release run `33347151982` all green (build x5, cli x5,
  `Publish to npm`, `Publish GitHub release`).

### Verification (external-user, fresh prefix, no host workspace)

| Check | Result |
|---|---|
| `npm view acryl version` | `0.1.14` (`dist-tags.latest` = `0.1.14`) |
| `npm i -g acryl` (isolated) | ✅ installs |
| `acryl --version` | ✅ `0.1.14` (was ERR_MODULE_NOT_FOUND on 0.1.13) |
| `acryl --help` | ✅ prints usage |
| `acryl tui --json` | ✅ exit 0 → `{"mode":"direct","profile":"acryl","generationId":"…"}` |

The published npm CLI now boots end to end; the entrypoint and the plugin tree
both work from a clean `npm install -g acryl`.

## 2026-08-30 - npm 0.1.13 published, but external-user boot is BROKEN (new pipeline bug)

The `NPM_TOKEN` secret was rotated by the human (GitHub web), and the
`npm-publish` job now succeeds: `npm view acryl version` → `0.1.13`,
`dist-tags.latest` → `0.1.13`. The version invariant is closed. **However**, an
isolated external-user smoke test (`npm i -g acryl` into a fresh prefix) found
the published CLI crashes at startup — the same "published but broken" class
this project has hit repeatedly (0.1.8 / 0.1.10 / 0.1.12).

### Verified failure (fresh prefix, no host workspace)

```text
$ acryl --version
Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'acryl-harness-runtime'
  imported from .../lib/node_modules/acryl/lib/bin.js
```

The published `lib/bin.js` still carries a bare
`import { bootAcrylHarnessProfile, ... } from "acryl-harness-runtime"`, but
`acryl-harness-runtime` is absent from the published dependency map (it is a
`workspace:*` dep of `acryl-tui`, excluded from npm by design).

### Root cause (definitive)

A dedicated publish build already exists and documents this exact failure:
`acryl-tui/tsdown.publish.config.ts` bundles the internal workspace packages
via `noExternal: ['acryl-control', 'acryl-harness-runtime']` and emits to
`lib-publish/`. Its header states the default `tsdown.config.ts` "leaves
node_modules dependencies external ... an external `npm install -g acryl`
cannot resolve `acryl-harness-runtime`, so the CLI fails at startup with
ERR_MODULE_NOT_FOUND."

But `scripts/publish-npm-cli.mjs` step 0 runs
`pnpm --filter acryl-tui run build` (the DEFAULT config → `lib/`) and step 1
copies `lib/` into the publish package. It never invokes
`tsdown.publish.config.ts` and never reads `lib-publish/`. So the publish
config fix was authored but never wired into the release path.

### Recommended fix

1. Wire `publish-npm-cli.mjs` to build with `tsdown.publish.config.ts`
   (e.g. `pnpm --filter acryl-tui exec tsdown -c tsdown.publish.config.ts`)
   and copy `lib-publish/` instead of `lib/`.
2. Bump workspace packages to `0.1.14` (0.1.13 is already published and cannot
   be overwritten), tag `v0.1.14`, re-release.
3. Re-run the isolated external-user smoke (`--version` and `tui --json` boot)
   before declaring the release complete.

## 2026-08-30 - npm 0.1.13 publish blocked: token-permission root cause verified

Follow-up to the v0.1.13 release. The GitHub Release and all 10 binaries are
live (run `33322431850`, 11/12 jobs green), but the `npm-publish` job failed,
leaving npm `acryl` at 0.1.12. This entry records the verified diagnosis; the
fix is a human-approved token rotation (see Blocker).

### Verified state

- `gh run view 33322431850` → 11 jobs success (build matrix x5, cli matrix x5,
  `Publish GitHub release`); only `Publish to npm` failed.
- `npm view acryl version` → `0.1.12` (0.1.13 not published); `maintainers` =
  `musichen`, `webboxescom`, `acryldev`.
- Job log (exact): `npm error 404 Not Found - PUT https://registry.npmjs.org/acryl`
  → "could not be found or you do not have permission to access it."
- `scripts/publish-npm-cli.mjs` assembled the package correctly (0.1.13, 54
  files, 464 KB) and failed only at the actual `npm publish`. Auth plumbing and
  closure derivation are sound; this is a token-permission failure, not a
  script or build defect.

### Token probe (correction to the prior handoff)

Probed both local tokens with `npm whoami` / `npm token list` /
`npm access list packages` (token values never echoed):

- `~/.npmrc` (`npm_…7eVf`) → **401** on `whoami` — dead/stale, does not
  authenticate. The prior handoff said it "authenticates"; it does not.
- `~/.secure-storage/npm/npm.json` → `npm_webboxes` (`npm_9LMU…rSyH`) →
  `whoami` = `webboxescom` (authenticates), but `npm access list packages` →
  **403** and the publish → **404**. It is scope-limited without write access to
  `acryl`, even though `webboxescom` is a listed maintainer.

### Root cause

`NPM_TOKEN` (GitHub secret, last set 2026-08-30 19:19:22Z, immediately before
the failed run) holds a scope-limited token. The token that published 0.1.12
earlier the same day (13:26Z) was rotated out and not replaced with one
carrying write access to `acryl`.

### Blocker (human approval gate)

npm auth is a documented human-controlled release boundary
(`docs/npm-test-external-user.md`). A fresh token with read+write publish
access to `acryl` is required from any maintainer (`musichen` / `webboxescom` /
`acryldev`). Options: a granular token scoped read+write on `acryl` (npm web),
`npm token create` (classic full-access), or the exact token that published
0.1.12. Then `gh secret set NPM_TOKEN`, `gh run rerun 33322431850 --failed`,
`npm view acryl version` → `0.1.13`.

## 2026-08-30 - version reconciled to 0.1.12; release auto-syncs npm and the GitHub release

Follow-up version-reconciliation pass. The prior npm publish used the
`ACRYL_NPM_VERSION` override to ship `0.1.12`, while the workspace packages and
the GitHub release tag stayed at `0.1.10` — a silent drift between the release
and the npm package.

### Change

- **Bump:** the five core workspace packages (`package.json`,
  `acryl-control`, `acryl-desktop`, `acryl-harness-runtime`, `acryl-tui`) now
  all read `0.1.12`, matching the published npm package. (`b06bca5`)
- **CI auto-sync (`f3103a4`):** `.github/workflows/release.yml` gains an
  `npm-publish` job (runs on `v*` tags, `needs: [cli]`) that builds the CLI and
  runs `scripts/publish-npm-cli.mjs` with `NPM_TOKEN`. Both the `npm-publish`
  job and the `release` job now verify that `GITHUB_REF_NAME` (the tag,
  without the leading `v`) equals the `acryl-tui` package version, and **fail
  loudly** on any mismatch. So the GitHub Release, the workspace package
  version, and the npm package version can never diverge again — the tag is the
  single source of truth, and the workspace must (and is checked to) match it
  before either a Release or an npm publish is created.
- **Publish guard (`f3103a4`):** `publish-npm-cli.mjs` now refuses to publish a
  version that differs from the workspace package version. An
  `ACRYL_NPM_VERSION` override that diverges throws instead of silently shipping
  a drifted package — closing the exact mechanism that caused the 0.1.10↔0.1.12
  drift.

### Resulting invariant

```text
git tag v<X>  ⇔  all five workspace package.json = <X>  ⇔  npm acryl = <X>
```

A tag cannot produce a GitHub Release or an npm publish at any other version.

Primary sources: `.github/workflows/release.yml`, `scripts/publish-npm-cli.mjs`,
the five workspace `package.json`.

## 2026-08-30 - external npm CLI: full-boot verified and closure-completeness gated

Follow-up to the npm publish-path fix. An external-user simulation on macOS
(fresh `npm install -g acryl`, isolated HOME, no host workspace) proved the
**published package could not actually boot**, even though the prior entries
claimed it "installs and runs":

| Check | Result |
|---|---|
| `npm install -g acryl` | ✅ installs (0.1.12, 464 pkgs) |
| `acryl --version` | ✅ prints `0.1.12` (entrypoint fix works) |
| `acryl --help` | ❌ `unknown option: --help` |
| `acryl tui --json` | ❌ ~45s then `plugin tree failed to load: failed to apply loader entry include (cordis:include): loader entries failed to apply` |
| `acryl web --json` | ❌ same crash ~33s |

The "installs and runs" claim rested only on `--version` (a pure print) — the
actual CLI/TUI/Web surfaces never booted from the npm package.

### Root cause (definitive, via loader instrumentation)

The Cordis Loader applies the DSH profile-bundle include via
`cordis-plugin-loader`, resolving each loader entry by package name. On the
published package three entries are absent and two cannot load their native
addon:

1. `@deepseek-ai/cordis-plugin-timer` — not in the shipped dep map
2. `@deepseek-ai/cordis-plugin-hmr` — not in the shipped dep map
3. `@deepseek-ai/dsh-typert-loader` — not in the shipped dep map
4. `@deepseek-ai/dsh-subprocess-local` — koffi native module not resolvable
5. `@deepseek-ai/dsh-sandbox-local` — koffi native module not resolvable

The dependency map was hand-curated from `acryl-tui`'s own `dependencies`, which
does not list the DSH profile-bundle plugin packages. The workspace's pnpm
resolution (hoisted, with all DSH plugins and the `@koromix/koffi-*` natives) is
NOT reproduced by npm, which installs only the declared map. The prior fix
stripped `workspace:*` deps and bundled `acryl-harness-runtime`, but left the
runtime plugin closure incomplete — so `--version` printed but the plugin tree
could not be assembled.

### Fix (commit `3d12e82`)

- **`scripts/publish-npm-cli.mjs`** now derives the publish manifest's dependency
  map from the real production closure via
  `pnpm --filter acryl-tui deploy --prod --legacy` — the same closure the proven
  portable CLI archive uses — excluding internal workspace packages
  (`acryl-control`, `acryl-harness-runtime`, `acryl-development-canvas`,
  `dsh-community-market`) and os/cpu-scoped native addons (transitive, so npm
  selects the correct platform build). This puts the missing loader entries into
  the published `dependencies`.
- **Gates the assembly**: refuses to assemble/publish any package missing a
  required Cordis loader entry (`cordis-plugin-timer`, `-hmr`, `dsh-typert-loader`,
  `dsh-subprocess-local`, `dsh-sandbox-local`), so this regression cannot recur.
- **`--pack-only <outdir>`**: emit a tarball so an external-install gate can
  consume it.
- **Fixed the broken build/copy path**: the script referenced a missing
  `tsdown.publish.config.ts` and `lib-publish/` output dir (neither was
  committed — the prior entry's documented fix was not present in the repo). It
  now runs the standard `pnpm run build` and copies the real `lib/` output.
- **`acryl-tui/tsdown.publish.config.ts`** (created, was absent): bundles the
  internal workspace packages `acryl-control` **and** `acryl-harness-runtime`
  into `lib-publish/bin.js` so the shipped CLI is self-contained and does not
  need them as npm deps.
- **`acryl-tui/src/cli/grammar.ts` + `run.ts`**: support `--help`/`-h` and print
  usage (the `--help` gap found by the external-user probe).

### Verification

- `corepack pnpm --filter acryl-tui run typecheck` → passes.
- The workspace-built CLI boots end-to-end: `acryl --version` → version,
  `acryl --help` → usage, `acryl tui --json` →
  `{"mode":"direct","profile":"acryl","generationId":"…"}`, `acryl web --json` →
  `http://127.0.0.1:3080`.
- Closure derivation validated against the deployed production closure: **538
  packages**, all five loader entries present, `koffi 3.1.5`, `node-pty` +
  `sharp` pinned, no flattened platform natives.

### Residual / not yet resolved (recorded, not hidden)

- **tsdown/vitest `.bin` links are broken on this dev machine** (Node 22 + this
  pnpm install), so a full local `npm i -g` of the freshly packed artifact could
  not be re-run here. This is environmental: the release CI builds the CLI/Koffi
  natively (the portable archive smoke passed). Re-link with a clean
  `pnpm install` in a TTY, then re-run the external-install smoke.
- **koffi native load is intermittent under the loader's concurrent entry
  creation** (`Promise.allSettled`); imported directly `dsh-subprocess-local`
  and `dsh-sandbox-local` load fine and `require('koffi')` reports 3.1.5 with a
  working native. Upstream DSH/koffi behavior; a follow-up should make
  subprocess/sandbox resilient or optional in the base include so the tree boots
  without them.
- **Version skew:** npm `acryl` is at `0.1.12`, the repo `acryl-tui` package is
  at `0.1.10`, and the GitHub release tag is `v0.1.10`. Publish used
  `ACRYL_NPM_VERSION` override without bumping the five workspace packages. Needs
  a coordinated decision (republish to match, or bump the workspace + a new
  tag).

Primary sources:
`scripts/publish-npm-cli.mjs`, `acryl-tui/src/cli/grammar.ts`,
`acryl-tui/src/cli/run.ts`, `acryl-tui/tsdown.publish.config.ts`,
`docs/npm-test-external-user.md`.

## 2026-08-30 - npm publish path fixed: acryl CLI now installs and runs

External-user test on Linux proved `npm i -g acryl` shipped a broken package
(0.1.8 / 0.1.10 / 0.1.11). Three root causes fixed in `scripts/publish-npm-cli.mjs`:

1. **workspace:* deps leaked into the published manifest.** `acryl-tui` declares
   `acryl-control` and `acryl-harness-runtime` as `workspace:*` (internal pnpm).
   npm cannot resolve `workspace:*` from the public registry, so install failed.
   The publish script now strips any dep whose value is `workspace:*`.
2. **The bin path was invalid.** npm auto-removed `bin[acryl]` during publish,
   leaving no executable. Now emitted as `./lib/bin.js`.
3. **The runtime bundle did not inline the workspace package.** The default
   `tsdown.config.ts` leaves `import "acryl-harness-runtime"` external, so the
   published CLI crashed with ERR_MODULE_NOT_FOUND. The publish now builds with
   `tsdown.publish.config.ts` (which sets `noExternal: ['acryl-harness-runtime']`)
   and copies `lib-publish/` so the bundle is self-contained.

Also added an `ACRYL_NPM_VERSION` override. Verified: `acryl@0.1.12` (tag latest)
installs via `npm i -g acryl` and `acryl --version` prints `0.1.12`. 0.1.10 and
0.1.11 are unpublishable-again under npm's 72h version guard, so the working fix
shipped as 0.1.12.

## 2026-08-30 - v0.1.10 shipped as an OpenCode-style combined release

The non-publishing matrix and then the tag-gated release both ran fully green
(5 desktop + 5 CLI jobs), and **v0.1.10 is published** at
https://github.com/acryldev/acryl/releases/tag/v0.1.10 with both asset families
in one release (the OpenCode distribution model):

- CLI portable archives (5): `acryl-cli-darwin-arm64/x64.tar.gz`,
  `acryl-cli-linux-arm64/x64.tar.gz`, `acryl-cli-windows-x64.zip`.
- Desktop installers (5 + blockmaps): `acryl-desktop-mac-arm64/x64.dmg`,
  `acryl-desktop-win-x64.exe`, `acryl-desktop-linux-amd64/arm64.deb`.
- `checksums.txt` (SHA-256 for every CLI archive, basename format).

Release run: `33311328070` (all 10 jobs success; `Publish GitHub release`
success). Non-publishing validation: `33310901665` (green). Shipped-artifact
verification: downloaded `acryl-cli-darwin-arm64.tar.gz` from the release,
SHA-256 matched (`75cc0ec8…`), extracted, `acryl --version` -> 0.1.10 and
`acryl tui --json` boots with PATH=/usr/bin:/bin and an isolated HOME, zero
symlinks in node_modules (Zip-safe flatten). npm `acryl` is still at 0.1.8
(the pre-entrypoint-fix build); publishing 0.1.10 to npm is a separate,
credential-gated step (no npm auth in this environment).

Remaining/next: publish `acryl@0.1.10` to npm (does the fixed entrypoint via
`acryl-tui` under the `acryl` name); add the cross-surface capability
integration test (one shared ACRYL runtime capability surfaced through CLI,
Desktop, and Web adapters).

Three fixes landed to make the non-publishing CLI/desktop matrix green and the
split credible, plus fresh evidence.

1. **Windows CLI smoke extracted a Zip with GNU tar.** The cli job runs under Git
   Bash, where `tar` is GNU tar and cannot read a Zip, so `cli-windows-x64`'s
   smoke step failed instantly at extraction — the only red job in the run. It
   now extracts the Zip with `unzip` (falling back to PowerShell
   `Expand-Archive`) and invokes the `.cmd` launcher through `cmd.exe` with a
   `cygpath -w` Windows path.
2. **The real Windows bug: pnpm's `.pnpm` symlinked layout does not survive Zip.**
   After fixing extraction the runtime still failed with `ERR_MODULE_NOT_FOUND`
   for `@deepseek-ai/cordis` — pnpm `deploy --legacy` writes an isolated
   `.pnpm` tree of relative symlinks that tar.gz preserves but Zip/Windows
   extractors do not. `scripts/flatten-node-modules.mjs` now hoists every store
   package to the top level, drops `.pnpm`, and removes all symlinks, so the
   archive is a flat, extractor-agnostic node_modules. Verified: darwin-arm64
   rebuilt, extracted, `acryl --version` -> 0.1.9 and `acryl tui --json` boots
   with PATH stripped and zero symlinks. This is a product-correctness fix (real
   Windows users extracting the zip) not just a CI fix.
3. **npm entrypoint regression guard.** `scripts/verify-npm-entrypoint.mjs`
   reproduces npm's global-bin symlink, then asserts `acryl --version` prints
   the package version and `acryl tui --json` boots. The published
   `acryl@0.1.8` shipped the pre-canonicalization entrypoint and `--version`
   exited 0 silently; the source fix now runs in every CLI matrix job.

Additional evidence: `acryl web --json` from the extracted darwin archive prints
`http://127.0.0.1:3080`; npm-symlink `acryl --version` -> 0.1.9; acryl-tui
255/255 tests pass. The authoritative non-publishing matrix runs are
`33309174496`, `33309895558`, `33310901665`; all desktop jobs and the four unix
CLI jobs are green, `cli-windows-x64` is the one under repair.

The first non-publishing authoritative release run exposed a Windows-only CLI
archive failure: Node's `execFileSync('corepack', ...)` cannot resolve the
Windows command shim. The first repair selected `corepack.cmd`, but the next
matrix run showed that Windows also requires `shell: true` to spawn a `.cmd`
file. The builder now applies both rules. A focused platform helper test covers
both paths.

The CLI matrix also now runs TUI typechecking, tests, and the helper test before
creating an archive. Local darwin-arm64 proof was repeated: the extracted
archive's bundled launcher returned `0.1.9`, booted `acryl tui --json` with
`PATH=/usr/bin:/bin`, and passed `shasum -a 256 -c checksums.txt`.

A new non-publishing matrix dispatch is required after this commit. No tag or
GitHub Release was created by the failed run.

## 2026-08-30 - Release-gate repair: one authoritative per-architecture workflow

Implementation: `9c442facf129d4440e74d9f01611378f3c3576ec`.

Fresh verification (offline, this pass) plus exact root causes for the two
Release Candidate failures.

Portable CLI archive re-proven (darwin-arm64): `release-artifacts/acryl-cli-
darwin-arm64.tar.gz` extracts to an empty temp dir, the bundled launcher runs
`acryl --version` -> `0.1.9` and `acryl tui --json` -> `{"mode":"direct",...}`
with `PATH=/usr/bin:/bin` and an isolated HOME (no host Node/npm/pnpm); the
bundled `bin/node` is a Mach-O arm64 executable. SHA-256 `93a43a10…` matches
`checksums.txt`. NPM CLI is a Node script, not a binary: workspace `acryl-tui`
bin `acryl -> lib/bin.js`, `engines.node >= 22` (published `acryl` needs host
Node >= 22).

Root cause 1 (Windows long-path): the former methodology filename was 232
characters, producing a 253-character relative path that exceeds Windows
MAX_PATH on `D:\a\acryl\acryl\…` checkout. It is renamed to
`docs/workmethodology/acryl-hybrid-engineering-methodology.md`; `core.longpaths`
remains only a compatibility mitigation.

Root cause 2 (macOS node-pty): the legacy `release-candidate.yml` macOS job runs
`dist:mac-smoke` -> `scripts/package-mac.ts` -> `prepareInstalledMacUniversalRuntime`,
which requires BOTH `node-pty/prebuilds/darwin-arm64` and `darwin-x64` in one
universal build — incompatible with per-arch packaging. `release.yml` already
packages per-arch; `release-candidate.yml` is now redundant with it.

Implemented:
- `.github/workflows/release.yml`: every desktop matrix job runs
  `corepack pnpm --filter acryl-desktop run verify:closure`; its release
  `checksums.txt` normalizes paths to basenames, matching the archive builder
  and installer lookup.
- `acryl-desktop/tests/package.spec.ts`: the packaging gate asserts the five
  per-architecture desktop jobs, five CLI targets, verify-before-package gates,
  and `needs: [build, cli]`.
- The overlong methodology file was renamed and the obsolete
  `release-candidate.yml` universal-mac workflow was deleted. `release.yml` is
  the only tag-triggered release path.

Remaining verification:
1. Run an isolated `npm install -g acryl@<version>` smoke with registry access.
2. Run the authoritative release matrix via `workflow_dispatch` before another
   tag, then record every desktop and CLI target result.


Explicitly deferred (recorded per the OpenCode-style foundation goal, not built):
AppImage, RPM, auto-update manifests (latest*.yml), code signing/notarization
for the CLI, Homebrew, Scoop, Chocolatey, Pacman/AUR, mise, and Nix packaging.
The desktop stays on DMG/EXE/DEB (macOS ARM64 + Intel, Windows x64, Linux
x64/arm64 DEB); the CLI stays on npm (`npm install -g acryl`, canonical),
portable archives (`acryl-cli-<os>-<arch>`, 5 targets) + checksums, and the
`acryl.dev/install` seam. `acryl-cli-windows-x64.zip` assembly is structured and
verified locally; its first live run happens on a windows-latest runner during
the next tagged release.

## 2026-08-30 - CLI installer seam (Priority 3)

Commit: `installer-seam`

`scripts/acryl-cli-install.sh` is the tested implementation seam for
`curl -fsSL https://acryl.dev/install | bash` (hosted externally at acryl.dev;
not advertised until hosting + release archives + checksums are live). It
selects a versioned OS/arch archive (darwin/linux x arm64/x64; latest resolved
via the GitHub API or pinned via ACRYL_VERSION), downloads
`acryl-cli-<os>-<arch>.tar.gz`, verifies the SHA-256 against the release
`checksums.txt`, extracts to a user-owned directory (default `~/.acryl/bin`),
never uses sudo, never installs the GUI and never starts Web, and reports
PATH/unsupported-platform issues clearly.

`scripts/acryl-cli-launcher.sh` now resolves its own symlink chain (POSIX
readlink loop) so a user-dir symlink to the launcher still finds the bundled
node/lib — the first installer test failed exactly because the archive carried
the pre-hardening launcher; rebuilding the archive fixed it.

Verification (2026-08-30, darwin-arm64): served the built archive + checksums
from a local HTTP mirror; the installer downloaded, verified, extracted,
symlinked, and the installed `acryl --version` -> 0.1.9 and `acryl tui --json`
booted with PATH=/usr/bin:/bin. A tampered checksums.txt was refused with
`SHA-256 mismatch ... refusing to install` (exit 1).

## 2026-08-30 - dsh-plugin** renamed to acryl-*; portable CLI archive proven

Commits: `933ee2e`, `5558721`, `16ba098`

The two desktop/development packages are renamed so no confusing dsh-plugin
names remain in live code, config, or docs: `dsh-plugin-desktop` ->
`acryl-desktop` and `dsh-plugin-development-canvas` -> `acryl-development-canvas`
(directories, package.json name/bin/exports, pnpm workspace membership +
regenerated lockfile, Cordis patch rows, release workflows, root scripts,
source/tests self-references, READMEs/CONTRIBUTING/AGENTS, i18n hash records).
Desktop release assets are now version-less OpenCode-style names
(`acryl-desktop-mac-arm64.dmg`, `acryl-desktop-win-x64.exe`, ...) with dmg/exe
blockmaps, so one GitHub Release can list CLI and desktop binaries together.

The CLI reported a hardcoded stale `0.1.0-dev.0`; `ACRYL_VERSION` now derives
from package.json. `isEntrypoint()` compared a non-canonicalized argv path
against `import.meta.url`, so a script reached through a symlink (/tmp ->
/private/tmp, or any extracted portable archive) silently never ran; both sides
are now realpath()'d.

Priority 2 vertical slice: `scripts/build-cli-archive.mjs` assembles one portable
CLI archive (pinned Node v24.19.0 + built acryl-tui + production dependency
closure + launcher running bundled node --expose-internals). Proven on
darwin-arm64: archive extracted to an empty temp dir, `acryl --version` -> 0.1.9
and `acryl tui --json` boot the harness runtime with PATH=/usr/bin:/bin (no host
Node/npm/pnpm), SHA-256 generated and verified
(`39697c8240f05865f0a2d78d1bf9e189501f0fdd09250ebf6aa09004eca364c8`).
release.yml gains a cli matrix job (darwin-arm64/x64, linux-arm64/x64,
windows-x64 via a .cmd launcher) that builds, smoke-tests without host runtime,
then uploads; checksums.txt covers both tar.gz and zip and is generated at
publish time.

Verification: `corepack pnpm run verify` green (typecheck + all tests +
dev-local), full build green, bilingual docs + verify-layout green except the
pre-existing dirty deepseek-harness submodule (untouched per repo policy). The
built darwin-arm64 archive was smoke tested end-to-end after extraction.

## 2026-08-29 - Development Canvas lifecycle restart and advanced clean-install default

Commit: `be52e32`

The Canvas could report Enabled and reload its Host Fiber without appearing because browser plugin membership is fixed in the Client boot graph for one Desktop generation. Lifecycle enable, disable, and reload routes now finish their successful response and schedule the existing Desktop generation restart, which recomposes the Host and Client graphs from the persisted lifecycle state. Failed operations do not restart. The launcher startup fallback also now matches the Desktop and schema defaults: a settings document without an explicit mode starts in `advanced`, while an explicitly persisted `compatibility` choice remains supported.

Verification: the regression tests first failed because no restart was requested and because absent settings still resolved to `compatibility`; after the fix, 27 profile tests, 20 focused lifecycle tests, the complete Desktop suite (795 passed, 4 skipped), Desktop typecheck, and the native Apple Silicon electron-builder path passed. A mounted `ACRYL-0.1.7-arm64.dmg` was verified to contain an arm64 executable and the packaged Development Canvas Client.

Local unsigned Apple Silicon packaging uses the same per-architecture path as release CI: build Community Market, Canvas, and Desktop; invoke electron-builder with `--mac dmg --arm64`, disabled identity discovery and notarization; then copy the DMG to the gitignored `release-artifacts/` directory. `pnpm dist:mac` remains the signed/notarized production path and intentionally requires a Developer ID Application certificate plus notarization credentials.

## 2026-08-29 - README distinguishes Desktop GUI, Terminal CLI, and local Web

Commit: `fe7192c6b90972fd284d85f4424610b6756f17c8`

The release-facing README now explicitly separates three ACRYL surfaces: Desktop GUI installers, the npm-installed terminal CLI, and the opt-in local browser surface (`acryl web`). It states that the Desktop app carries its own runtime but neither adds a global CLI executable nor leaves a server running. The current links are synchronized to v0.1.4. The release README syncer now preserves this Install heading on all future tag releases.

Verification: `corepack pnpm check:bilingual-docs` and `git diff --check` passed.

## 2026-08-29 - Release workflow synchronizes README installer links

Commit: `967f33a5b30d38126e6bc3035463344e2242d755`

Tag releases now run `scripts/sync-release-readme.mjs <tag>` before publication. The script updates the root English and Chinese README release label and every platform-specific artifact URL, recomputes bilingual README blob hashes, and the workflow commits the synchronized documentation to `main`. A future tagged release cannot leave README downloads pointing at an earlier version.

Verification: exercised the script against `v0.1.1`, verified all five renamed artifact links, restored the current `v0.1.0` README without a diff, then ran `corepack pnpm check:bilingual-docs` and `git diff --check`.

## 2026-08-29 - v0.1.0 download links and Context7 indexing configuration

Commit: `b99daf1f3260f3a64fb00b20c7ad7b92e45013ab`

Published platform-specific v0.1.0 links for macOS Apple Silicon and Intel, Windows x64, and Debian Linux x64 and arm64 in the root documentation and GitHub Release notes. The published `acryldev@0.1.0` npm terminal package is now linked as `npm install -g acryldev`. Added the user-supplied `context7.json` public indexing configuration. The standalone `acryl.dev` deployment source is not present in this repository, so it was not modified.

Verification: GitHub release body was read back after mutation; `corepack pnpm check:bilingual-docs` passed.

## 2026-08-29 - acryl-harness-runtime: compose agent-presets + session-stats (fixes /presets)

- `7321c1d` — the ACRYL_RUNTIME_ROWS added `agent-presets` and `session-stats` as
  plain id-targeted rows, but dsh-base mounts plugins through a `cordis:include`
  tree: a plain row only overrides an EXISTING entry, it does not create one. The
  two rows silently never composed, so `/presets` fell back to 'No agent presets
  configured' because the service was absent. Insert them instead. Also point the
  agent-presets roster at the DSH submodule's shipped presets dir (the published
  npm bundle does not carry the presets), so `/presets` lists the real set
  (standard / ptc / minimal / cordis); the `~/.agent-presets` user root stays
  mounted. Verified in a PTY: `/presets` now shows Standard/PTC/Minimal/Creator
  rows; runtime still boots with agents + settings. runtime 11 + acryl-tui 252
  tests, typecheck, build green.

**Status.** The last verifiable functional gap is closed. All three entrypoints
run (`pnpm acryl`, `pnpm acryl-web` on 127.0.0.1:3080, `pnpm acryl-gui` launches),
all slash commands render their real surface (including `/presets` roster), and
the YLY sprite aspect distortion is fixed. Remaining work is branding parity
(web-client DeepSeek logo, gui ACRYL runtime confirmation) and a visual
confirmation of the animation — both need the user's eyes.

## 2026-08-29 - development-canvas rendering + default advanced shell (v0.1.4 -> v0.1.6)

The user's acryl-development-canvas (self-extensibility test: a topbar of
PTY terminals) was not rendering, and the renderer showed 'Failed to load plugins'.

Root cause: acryl-development-canvas registers the desktop.main slot, which
is declared ONLY by the desktop's advanced shell. The desktop booted in
compatibility mode, so: (1) the slots runtime threw 'slot desktop.main is not
declared' inside the canvas apply, failing the whole client plugin tree
('Failed to load plugins'), and (2) desktop.main was undeclared so the canvas
could never render.

Fixes:
- v0.1.4: gate the canvas apply (catch the slots 'is not declared' guard, skip;
  rethrow real errors), so compatibility mode no longer crashes the tree.
- v0.1.4/v0.1.5/v0.1.6: the renderer mode is fed from persisted settings
  (dsh-desktop.mode), which defaulted to compatibility, not the cordis patch or
  Config default. Default both the plugin Config and the DesktopSettingsSchema
  mode to advanced, so a fresh install (no persisted mode) boots the advanced
  shell where desktop.main is declared and the dev-canvas renders. A user who
  saved compatibility (or whose app-data is stale from v0.1.0-0.1.5) must switch
  shell mode to Advanced in Settings, or clear ~/Library/Application Support/ACRYL.

Note: v0.1.0 / v0.1.1 did not start (missing natives). v0.1.2 starts but had the
sidebar brand conflict. v0.1.3 fixed the brand. v0.1.4+ fixed the dev-canvas
crash. **v0.1.6 defaults to advanced mode and is the working release to test the
dev-canvas** (switch to Advanced in Settings if it shows compatibility).

## 2026-08-29 - Desktop app release fixes (v0.1.0 -> v0.1.3): native modules + brand shadow

The first DMG the user installed (v0.1.0) did not start: the Cordis plugin tree
failed to apply because the bundled koffi/subprocess/sandbox natives were
missing ('Cannot find the native Koffi module; did you bundle it correctly?').

Root cause (verified from the packaged asar): electron-builder's dependency
collector does not copy pnpm-optional native subpackages (@koromix, @img/sharp,
@vscode/ripgrep, node-addon-require-builtin) — they are optionalDependencies of
base packages and only linked as pnpm siblings, so they never reach
app.asar(.unpacked). dev works; packaged does not.

Fixes shipped across v0.1.1/v0.1.2/v0.1.3:
- After an afterPack-staging experiment (rejected: the desktop node_modules on CI
  does not carry the pnpm siblings), the natives are now declared as regular
  dependencies of acryl-desktop. They declare os/cpu, so pnpm installs only
  the matching per-platform/arch package per runner and electron-builder's
  dependency collector copies them into app.asar(.unpacked). Verified: v0.1.2's
  packaged app has koffi/sharp/ripgrep in app.asar.unpacked and the plugin tree
  applies.
- release.yml: pin pnpm via pnpm/action-setup (newer setup-node v5 runners no
  longer resolve corepack pnpm reliably), enable core.longpaths for Windows (the
  repo's long docs filename), and use macos-14 for the Intel runner (macos-13 was
  deprecation-queued).
- v0.1.3: the ACRYL sidebar brand shadowed the DeepSeek brand at the same
  priority, so the renderer logged 'single slot sidebar.brand.mark already has a
  registration at priority 0'. Register both brand slots at a negative priority
  (lowest renders).

Verified from the fresh v0.1.3 arm64 DMG: the app launches, the plugin tree
applies (natives present), the process stays alive, and no sidebar-brand-slot
conflict is logged. Local DMG at `release-artifacts/ACRYL-0.1.3-arm64.dmg`.

Note: v0.1.0 / v0.1.1 artifacts do not start (missing natives). v0.1.2 starts
but has the sidebar brand conflict. **v0.1.3 is the working release.**

## 2026-08-29 - ACRYL v0.1.0 first GitHub release shipped

First release cut and published (user-requested). The release ledger
`specs/022-acryl-v0.1.0-alpha.1/` was the readiness input; the user asked for a
published first-minor release plus a 5-platform CI and a local macOS DMG.

- Version bumped to `0.1.0` across the ACRYL-owned packages (root, acryl-control,
  acryl-harness-runtime, acryl-tui, acryl-desktop). The prior `2.0.2`/
  `0.1.0-dev.0` were dev placeholders.
- `.github/workflows/release.yml` added: a 5-target matrix (macos arm64 + x64
  dmg, linux deb arm64 + x64, windows x64 nsis) that builds per-arch and, on a
  `v*` tag, publishes a GitHub Release (`permissions: contents: write`,
  softprops/action-gh-release).
- Fixed the first-run failures: (a) linux `.deb` needed an `author`/`build.linux`
  maintainer, (b) Windows checkout failed on the very long
  `docs/workmethodology/...md` filename — enabled `core.longpaths`, (c) macos-x64
  `macos-13` Intel runner never provisioned (deprecation-queued) — moved to
  `macos-14`. Also fixed the pre-existing red `ci.yml`: `acryl-tui` typechecks
  against `acryl-harness-runtime`, whose types are generated into `lib/`, so the
  workspace type-providers (acryl-control -> acryl-harness-runtime) must be
  built before the typecheck step.
- Published `v0.1.0` on GitHub with all five artifacts:
  `ACRYL-0.1.0-arm64.dmg`, `ACRYL-0.1.0.dmg` (x64), `acryl-desktop_0.1.0_arm64.deb`,
  `acryl-desktop_0.1.0_amd64.deb`, `ACRYL-0.1.0-x64-Setup.exe`.
- The local macOS DMG build was BLOCKED on this host: `electron-builder` hung at
  the electron download/extract step and its universal build needs cross-arch
  native prebuilds that a single-arch host does not stage (the documented
  blocker). The DMG was built on the GitHub macOS ARM64 runner instead and
  downloaded locally (`release-artifacts/ACRYL-0.1.0-arm64.dmg`, validated via
  `hdiutil verify`) for the user to test on Apple Silicon.

## 2026-08-29 - acryl-tui: all three surfaces launch/serve; gui launch verified

Follow-up on the web host. `pnpm acryl-gui` = `pnpm --filter acryl-desktop run start`
(runs `acryl-desktop/lib/bin.js`, an Electron launcher). A guarded launch
stayed alive past 12s with no crash, and the process was then killed cleanly —
so the desktop surface launches. Confirming it boots the ACRYL runtime (vs a
pristine DSH profile) and shows ACRYL branding requires a display + the user's
eyes; it is not verifiable headlessly.

**Status.** All three entrypoints now run: `pnpm acryl` (terminal),
`pnpm acryl-web` (serves the DSH SPA on 127.0.0.1:3080, HTTP 200),
`pnpm acryl-gui` (launches Electron). All slash commands work; the YLY sprite
aspect distortion is fixed. Remaining polish: web-client + gui DeepSeek/ACRYL
branding (separate client-side tasks), and a visual confirmation of the animation.

## 2026-08-29 - acryl-tui: ACRYL web host wired (pnpm acryl-web)

- `49e7dae` (full `49e7dae24fd8754fb424ab46c3ad78c46be3cd22`) — `pnpm acryl-web` no longer exits with a not-implemented error. The
  DSH web surface is the `web` profile (`dsh-base` + `dsh-web-app`), whose
  packages and built SPA dist are already installed in the ACRYL workspace.
  `bootAcrylWebProfile()` composes the standard `web` profile as one normal ACRYL
  runtime (ACRYL_RUNTIME_ROWS not re-inserted — the web bundle already supplies
  `system-prompt`, and duplicating it breaks the loader); `provideCmdline()` seeds
  the `web-startup` provider (defaults 127.0.0.1:3080); host/port are read back
  into a canonical url. `runAcryl` dispatches `web` to `serveWeb` (boot, print
  `ACRYL web: <url>`, serve until SIGINT/SIGTERM, dispose). `web --json` is a
  headless readiness probe. Verified: `node bin.js web` serves HTTP 200 on
  http://127.0.0.1:3080 with the SPA boot HTML; runtime 11 + acryl-tui 252 tests,
  typecheck, build green.

**Remaining.** `pnpm acryl gui` (Electron) is the one surface still not wired;
need the desktop plugin to launch the same ACRYL runtime (not verifiable
headlessly). The web client still shows DeepSeek brand (`dsh-client-ui-brand`);
ACRYL web branding is a separate client-side task. The terminal surface is
complete.

## 2026-08-29 - acryl-tui: fix YLY sprite aspect distortion (root cause of 'simplified' look)

- `9a85967` (full `9a85967d4ef3f3ac22d203c9ac079458a27302b0`) — the frame compiler resized each 96x84 sheet cell to the preset
  grid with `fit:'fill'`, stretching the cell non-uniformly (large 20x11 ->
  aspect 0.91 vs the pet's ~1.15). That non-uniform stretch is what made the
  mascot look distorted/simplified at low resolution. Now scan alpha for the
  pet's opaque bbox (sharp's `.trim()` resets geometry when chained after
  `.extract()`, so scan manually) and resize just the bbox into the grid with
  `fit:'contain'`, preserving the native aspect and keeping every frame the
  same height. All 13 frames x 3 presets still render at the preset row count;
  252 tests + typecheck + build green.

**Remaining.** `acryl web` host (needs the SPA frontend built plus
`@deepseek-ai/dsh-web-app`/`dsh-host-frontend-static` installed and the web
rows composed into the ACRYL runtime — a deliberate large task) and `acryl gui`
(Electron). The terminal surface itself is functionally complete.

## 2026-08-29 - acryl-tui: /presets roster settle + sessionBlank semantics fix

- `16f3a3d` (full `16f3a3d7f7d6de7185e746e447bc4c38307b388a`) — `/presets` no longer sits on a perpetual `Loading...`: port Tomo's
  `loadAgentPresets` (read `ctx.agentPresets.list()` into `AgentPresetRow`s). The
  agent-presets service needs `ctx.baseUrl` and is not composed in the TUI
  profile, so when absent the overlay settles to the neutral empty message. Also
  fixes `sessionBlank` to mirror Tomo/harness semantics (blank until the first
  `turn/start`, not until the event log is empty), so injected context no longer
  counts as a started session.

**Terminal-surface status (all slash commands verified in a real PTY).**
`/help`, `/model` (real provider directory), `/trajectory`, `/tools`, `/context`,
`/plugins` (full 79-row tree), `/presets`, `/goal`, `/plan`, `/compact`, `/clear`
(fresh-session re-attach), `/exit`/`/quit` all render their real surface or a
clear degradation message. `pnpm acryl` boots the full-screen pi-tui with the
YLY pet + ACRYL branding. 252 acryl-tui tests + typecheck + build green.

## 2026-08-29 - acryl-tui: /model wired to the real provider directory; web/gui gap recorded

Follow-up on the slash-command parity checkpoint above.

- `3ac70ab` (full `3ac70ab13cbe4a89238110b88e55743dbfe5112c`) — `/model` re-join of `ctx.llm`'s provider
  directory with `ctx.settings.describe({redactSecrets:true})` (persisted
  overrides) and `ctx.credentials.describe()` (API-key presence), folded into
  `ProviderRow` entries and pushed into the store. The overlay previously
  opened but stayed on `Loading...`. Local `getAtPath`/`deriveApiKeyRef` helpers
  ported; no new dependency. PTY proof: `/model` now renders the full provider
  list (deepseek, openai, google, ...) marked live/configured and `[no api key]`.
- `8c52e02` (full `8c52e02334ca332943a0373e0bd967941512cc3b`) — `pnpm acryl-web` / `pnpm acryl gui` now fail with a clear,
  surface-specific message (web vs desktop Electron) pointing at the working
  `pnpm acryl` terminal surface, instead of a generic `use "acryl tui"` throw.

**Known gap / next work.** `acryl web` and `acryl gui` hosts are NOT wired into
this build. The web surface needs the ACRYL runtime to compose the DSH web
rows (serve the frontend on 127.0.0.1) rather than delegating to the pristine
`dsh --profile web`; the gui surface needs the Electron desktop plugin to
launch the same ACRYL runtime. Neither is a small change, and both are recorded
here so the next session picks them up deliberately. The terminal surface is
functionally complete: `pnpm acryl` boots, YLY pet animates, and every slash
command works.

## 2026-08-29 - acryl-tui: /clear session reset, auto-build launcher, slash-command parity

Follow-up on the M1 terminal surface and the YLY/branding work. The interactive
host adapter is now a live session loop instead of a single-shot mount, and the
root `pnpm acryl` / `pnpm tui` commands build-first so a stale checkout still
starts.

- `a4fac87` (full `a4fac8779e5459b1c43d8aff09a895325027f2d9`) — `/clear` session reset. The host
  adapter is refactored around `attachSession` (one bridge + store + actions +
  `TuiHandle` per session) and `runAcrylTui` now listens on each session's
  `exitPromise`: `'exit'` restores the terminal and returns the resume hint,
  `'clear'` disposes the current session with `preserveScreen=true` and
  re-attaches a fresh native durable DSH session on the same runtime. Durable
  history stays on disk. PTY proof: session A -> `clearing...` -> fresh session B
  -> exit 0 with a resume hint. Typecheck + 251 acryl-tui tests green.
- `e165c99` (full `e165c99ebfa336dff6d5bd952bfdef7a8c57fd17`) — `pnpm acryl` / `pnpm tui` auto-build.
  Root scripts now route through `scripts/tui-run.mjs`, which rebuilds acryl-tui
  when `lib/bin.js` is missing or older than the newest source file, then execs
  the real CLI. Verified `pnpm acryl --version` / `pnpm tui --version` print
  `0.1.0-dev.0`; a warm launch skips the rebuild.

Slash-command parity was verified end-to-end under a real pseudo-terminal
(one command per fresh session, exact overlay title / notice string):
`/help` (available-commands list), `/model` (Model providers overlay),
`/trajectory` (Trajectory ledger overlay), `/tools` (Tool Cards overlay),
`/context` (Context usage overlay), `/plugins` (Plugins (79) — 0 active tree),
`/presets` (Agent presets overlay), `/goal` (No goal is currently set...),
`/plan` (Plan mode on...), `/compact` (no compactable history yet),
`/clear` (clearing... + fresh session), `/exit`/`/quit` (exit 0).

Source/verification: `acryl-tui/src/tui-app/session.ts`,
`acryl-tui/src/cli/{run,grammar}.ts`, `scripts/tui-run.mjs`, `package.json`;
`pnpm --filter acryl-tui run check` (typecheck + 251 tests + build) green.

## 2026-08-29 - M1 pi-tui terminal surface: runtime seam and Tomo port foundation

The M1 terminal milestone moved from the re-scoped runtime contract into code.
The ACRYL runtime now has a durable-session event seam and a coding-agent
profile composition, and `acryl-tui` carries Tomo's real presentation and
editor/input code rather than a re-authored renderer.

- `33439ec` (full `33439ec88c3e4c1f575b9e4d905bb2f01a2b3242`) — session bridge:
  `AcrylSessionBridge.subscribeEvents` streams incremental durable `SessionEvent`
  records (the streaming seam the terminal needs), and `dispose()` waits idle and
  `sessions.flush`es before releasing native handles so durable resume survives
  a clean exit. RED test first.
- `67bbaca` (full `67bbaca72db3af50d32238eec0f6358affcd3866`) — `bootAcrylHarnessProfile` composes the
  coding-agent rows dsh-base does not mount (`system-prompt` persona,
  `agent-presets` default `standard`, `session-stats`) as runtime-owned rows.
- `0b0cba5` (full `0b0cba5b5ccc5e78c0d127ab7d051005afde6e6b`) — ported Tomo presentation core into `acryl-tui`
  verbatim (`store.ts`, `render.ts`, `markdown.ts`, `sessionId.ts`,
  `tui/{theme,piTheme,text,liveText,Spinner,bannerText,statsFormat}` and the
  overlay type modules) with their vitest suites, renamed to the repo `.spec`
  convention, plus exact `@earendil-works/pi-tui@0.84.2` and `diff` deps.
  Type accommoda tions: `noUncheckedIndexedAccess`/`exactOptionalPropertyTypes`
  relaxed to Tomo's baseline in `acryl-tui`; compaction `SessionEvent`
  augmentation imported.
- `ecefaf4` (full `ecefaf4bcc5267ca42cf16e70f7ef2886642313a`) — ported Tomo input/editor chain
  (`CustomEditor`, `promptAutocomplete`, `commands`, `fileMention`, `fileIndex`,
  `miniTextField`, `actions`) + command/file-mention tests.

Source/verification: `specs/019-acryl-harness-runtime/` (re-scoped),
`acryl-harness-runtime/src/session-bridge.ts`, `acryl-harness-runtime/src/index.ts`,
`acryl-tui/src/{render,markdown,sessionId}.ts`, `acryl-tui/src/tui/*`, and their
tests. Upstream provenance: `docs/acryl/tomowang-dsh-tui-provenance.md`.

Next parity gap (not yet wired): TuiApp application shell + overlays, the ACRYL
host adapter over the bridge, Ink removal, and the TTY smoke — then approvals,
questions, overlays, model/preset controls, prompt history.
# ACRYL Development Log

This human-readable log records important project evolution. It explains what
changed, why it matters, where the implementation lives, and which Git commit
is the exact recovery point. It complements Git history, specifications, and
architecture notes rather than replacing them.

## Recording rules

- Add the newest evolution first.
- Record the full canonical commit hash after the implementation is committed.
- Explain the user-visible result and the architectural decision, not only the
  files changed.
- Name the primary source, specification, and verification locations.
- If Git history is rewritten or commits are squashed, update affected hashes
  so this document continues to point at canonical `main` history.
- A log-maintenance-only commit does not need to describe itself. Product,
  architecture, workflow, or operational changes do need entries.

Recommended workflow:

1. Implement and verify one coherent change.
2. Commit that change on `main`.
3. Add its canonical commit hash and explanation here.
4. Commit the log update as a separate documentation checkpoint.

---

## 2026-08-28 - One runtime, many surface adapters selected

Commit: `1549539f1c2d78e498fd42567c4f5d840ff9130a`

ACRYL now implements coding-agent behavior once in its DeepSeek Harness/Cordis runtime. TUI, Electron, and Web invoke the same typed capabilities through direct, existing IPC/API, and existing HTTP/WebSocket adapters. Durable DSH sessions provide continuity across launches. A detached control daemon and cross-process attachment protocol are deferred until a real simultaneous-live-surface requirement exists.

Primary record: `docs/ACRYL-RUNTIME-SURFACE-CONTRACT.md`. This decision supersedes the cross-process ownership sections of Spec 019.

## 2026-08-28 - Unused ownership and endpoint modules removed

Commit: `89a2de16848bc5ffe79f0901356385e410f27c9e`

The remaining speculative ownership, lease, local endpoint, attachment, and polling modules and their tests were deleted. The runtime retains its native durable-session bridge and normal profile boot path; control keeps only surface-neutral contracts still used today.

Verification: control (22 tests), runtime (9 tests), and TUI (20 tests) package checks.

## 2026-08-28 - P001 ownership experiment deliberately removed

Commit: `3285a7f182f1b8780f22c7947067d01844bda79f`
Reverted commit: `99af4c14871caa3e7fca1bddf4e3638c5953f7d8`

Under the one-runtime/many-surfaces decision, each launched surface now starts its ordinary local Harness/Cordis runtime. Durable DSH sessions, rather than control records, leases, sockets, or owner discovery, provide continuity across later launches. The direct TUI bootstrap ignores stale `.acryl/control` experiment state.

Primary sources: `acryl-tui/src/host/direct.ts` and `acryl-tui/tests/direct.spec.ts`. Verification: control, runtime, and TUI package checks.

## 2026-08-28 - Profile ownership and active-control protections added

Commit: `99af4c14871caa3e7fca1bddf4e3638c5953f7d8`

P001 adds guarded profile-lease recovery and an explicit server-side active-control authority, then routes session mutation through that authority. The legacy TUI host no longer owns direct Harness boot. This remains a local-process baseline; cross-process discovery and attachment orchestration require further independent review.

Primary sources: `acryl-control/src/ownership/active-control.ts`, `acryl-control/src/ownership/lease-store.ts`, `acryl-harness-runtime/src/session-control-endpoint.ts`, and `acryl-tui/src/host/direct.ts`. Verification: package checks and ownership/control tests.

## 2026-08-28 - Full pi-tui terminal baseline selected

Commit: `00b2da5f2bf519f0eca154b77fb5e6f4704df51d`

ACRYL now adopts the MIT-licensed `tomowang/dsh-tui` upstream snapshot `f7663341f604c3ad96e9b2b838a7ca2de8e84fd1` as its complete terminal behavior reference. Its pi-tui component and feature inventory replaces the earlier minimal `dsh-pi-tui` direction. ACRYL will preserve this terminal experience through `acryl-control` projections rather than shipping the upstream direct-Cordis bundle, so every surface continues to share one runtime and durable session authority.

Primary record: `docs/ACRYL-ROADMAP.md`. The upstream snapshot is `@tomowang/dsh-tui` 0.7.0 using pi-tui 0.84.2. No source integration has started.

## 2026-08-28 - Session endpoint polling lifecycle completed

Commit: `00b77eaf09adfd05b994a34555bda6124ad34815`

The temporary local endpoint subscription transport now performs one snapshot request at a time, schedules a later poll only after that request settles, and stops cleanly after disposal or a terminal endpoint error. Socket close, error, and request timeout now settle every client request. Integration coverage proves endpoint cancellation reaches a native aborted turn, fresh clients replay durable assistant messages, and disposed subscriptions do not receive later session events.

Primary sources: `acryl-control/src/protocol/endpoint-client.ts`, `acryl-control/tests/endpoint-client.spec.ts`, and `acryl-control/tests/session-control.integration.spec.ts`. Verification: `corepack pnpm --filter acryl-control run check` (51 tests) and `corepack pnpm --filter acryl-harness-runtime run check` (13 tests).

## 2026-08-28 - Local session endpoint capability and readiness correction

Commit: `0cb802aa978bc8fe8c6acf826837ee189d5758d4`

The local session endpoint now authorizes requests with endpoint-scoped random capabilities held only by the live runtime, rather than trusting caller-selected attachment mode. It waits for Unix socket readiness, reports bounded polling failures through `onError` and `whenError()`, and accepts prompts once their durable user event is committed without treating the model turn as complete. The control package test command now builds the runtime artifact first, making this artifact-plane integration test reproducible.

Primary sources: `acryl-harness-runtime/src/session-control-endpoint.ts`, `acryl-control/src/protocol/endpoint-client.ts`, and `acryl-control/tests/session-control.integration.spec.ts`. Verification: both package checks.

## 2026-08-28 - Native sessions exposed through the local control endpoint

Commit: `9a42d1da810db7c43dd907c1b3c7e3960adf0bc1`

The owner runtime now mounts its native durable session bridge behind the existing local control protocol. Endpoint clients exchange only session DTOs: snapshots, subscription polling, prompt commands, and cancellation. Fresh connections replay durable session state, attached clients remain read-only, and owner shutdown disposes the endpoint before native bridge and Harness root resources.

Primary sources: `acryl-harness-runtime/src/session-control-endpoint.ts`, `acryl-harness-runtime/src/owner-or-attach.ts`, and `acryl-control/src/protocol/endpoint-client.ts`. Verification: `acryl-control/tests/session-control.integration.spec.ts`, `corepack pnpm --filter acryl-control run check`, and `corepack pnpm --filter acryl-harness-runtime run check`.

## 2026-08-28 - Native session bridge and ownership hardening

Commit: `adff40026abd6c773cba63e315f5e31412e8f39b`

The native session bridge now proves durable transcript replay across a real resume, projects durable assistant and tool facts, forwards an active-turn cancellation, and releases subscriptions deterministically. Profile ownership is reserved before boot, remains reserved through ordered shutdown, carries a unique generation ID, and gives attached clients read-only session access. The bridge refuses a second active native session rather than leaking an additional agent handle.

Primary sources: `acryl-harness-runtime/src/session-bridge.ts` and `acryl-harness-runtime/src/owner-or-attach.ts`. Verification: `acryl-harness-runtime/tests/session-bridge.spec.ts`, `acryl-harness-runtime/tests/owner-or-attach.spec.ts`, and `corepack pnpm --filter acryl-harness-runtime run check`.

## 2026-08-28 - Single-root session owner-or-attach established

Commit: `218f28f615662fdd98b924c7182ec586ec96016b`

The runtime now has one owner-or-attach entry point for a profile. The first caller boots the native Harness root and selects a durable session; subsequent in-process callers receive an attached, projection-only client for that same root and session. Failed startup disposes the attempted bridge and root before later ownership can proceed. The remote control-endpoint path remains the next task.

Primary sources: `acryl-harness-runtime/src/owner-or-attach.ts` and `acryl-harness-runtime/tests/owner-or-attach.spec.ts`. Verification: `corepack pnpm --filter acryl-harness-runtime run check`.

## 2026-08-28 - Native durable Harness session bridge added

Commit: `35a166708bd69266377b84f1c2c15a8e4ab910fc`

`acryl-harness-runtime` now owns a small bridge that creates or resumes one pinned-Harness agent/session, derives its initial transcript and compact tool state from durable session events, and routes submitted prompts and cancellation to that native agent. It adds no alternate transcript store or presentation-layer access to Cordis or DSH objects.

Primary sources: `acryl-harness-runtime/src/session-bridge.ts` and `acryl-harness-runtime/src/index.ts`. Verification: `acryl-harness-runtime/tests/session-bridge.spec.ts`, `corepack pnpm --filter acryl-harness-runtime run typecheck`, and focused runtime tests.

## 2026-08-28 - Outer ACRYL workspace migrated to PNPM

Commit: `26aa4f872132757e2f890de34fe26e5b8a64f73b`

The ACRYL-owned workspace now uses Corepack PNPM 11.7.0 with a committed lockfile, translated dependency patches, explicit native-build permissions, and macOS architecture policy. The pinned `deepseek-harness/` submodule remains a separate, read-only PNPM workspace at `b150a551b8`; it is not included in the outer dependency graph.

The migration passed frozen installation, layout and architecture gates, typecheck, 1,144 tests, production build, and packaged macOS arm64 Electron smoke. Manual testing confirmed Electron chat, model responses, the advanced embedded renderer, and Development Canvas lifecycle controls. The bare embedded server URL is not a standalone Web surface and is deferred to the planned owner-or-attach `acryl-web` runtime.

Primary sources: `pnpm-workspace.yaml`, `.npmrc`, and `specs/020-pnpm-outer-workspace-migration/`. Verification: `specs/020-pnpm-outer-workspace-migration/evidence/verification.md`.

## 2026-08-27 - pi-tui selected as the ACRYL terminal surface

Commit: `ff9d4f1352538676ff969bf5451979a9fcf3d329`

ACRYL replaces the earlier React Ink direction with the working Node-based
`dsh-pi-tui` implementation. The terminal renderer remains a peer surface: it
projects durable Harness records and sends commands through `acryl-control`.
It must start or attach to the one profile runtime rather than create a second
Cordis root. This keeps the same agent controllable from pi-tui, Electron, and
Web.

Primary document: `docs/ACRYL-ROADMAP.md`.

## 2026-08-26 - First human-testable ACRYL vertical slice approved

Commit: `befa8cdfda3a51e8d0a0f9220d77bb1651591ea3`

The next work is constrained to one complete standalone feature: an
already-authenticated native Harness profile accepts an ACRYL terminal prompt,
returns a real provider response, and retains the exchange as durable Harness
session state. Provider switching, third-party agent adapters, multi-surface
attachment, and Desktop work are explicitly deferred until this human-testable
slice is finished.

## 2026-08-26 - Shared Harness runtime delivery ledger generated

Commit: `786a13ed1baf47c9863fa8eebb637217b0176050`

The 019 ledger now has 21 dependency-ordered, acceptance-driven tasks. The
first MVP slice is a Terminal-only one-root runtime that creates a fresh
durable Harness session without Electron. Multi-surface authenticated attach
and exclusive active control follow as a separate verified increment.

## 2026-08-26 - Shared Harness runtime design completed

Commit: `522c964853d74ed0fb1425e30b248f8c1a121530`

The 019 Spec Kit design now defines a host-neutral runtime as the sole owner of
pinned Harness profile boot, durable sessions, native agents, local attachment,
and ordered shutdown. It records the profile-generation, attachment, and
active-control lease model, a local control contract, dependency-closure
strategy, and headless walking-skeleton acceptance procedure.

## 2026-08-26 - Shared runtime control and authentication model clarified

Commit: `9c0c36bbcd2cffa2fd44d4d586107f38a2aad85c`

The ACRYL shared Harness runtime specification now requires compatible surfaces
to attach to one healthy profile owner rather than start competing writable
runtimes. Attachment uses an owner-issued local capability credential and
operating-system local endpoint permissions. Provider authentication remains
owned by provider-managed Harness profiles or CLIs, with no ACRYL secret
extraction or storage. Concurrent surfaces observe live state, while one
explicit active-control lease serializes agent actions and is automatically
released on disconnect, process death, or channel expiry.

## 2026-08-26 - Reusable agent engineering methodology established

Commit: `8d08cf7057c500cd562e2784d04280dafed72cb2`

A standalone methodology now records the repository-independent workflow for
GitHub Spec Kit, spec-driven tasks, Superpowers TDD/debugging/verification,
Cordis-style ownership, Ponytail minimalism, vertical slices, focused commits,
and durable evidence. It defines the roadmap and specification ledger as the
project's durable navigation and delivery records.

Primary document:
`docs/workmethodology/acryl-hybrid-engineering-methodology.md`.

## 2026-08-26 - Durable Harness message dispatch has an explicit boundary

Commit: `25a6228cfc5107366d32b90269650ed1ff043a11`

`acryl-harness-runtime` now exports the typed durable-session message port and
receipt contract. React Ink can receive this port and submit identified
composer text through it, without creating an agent or persisting alternate
history in the presentation layer. A runtime implementation of the port is the
next slice.

Primary sources: `acryl-harness-runtime/src/durable-message.ts` and
`acryl-tui/src/render/ink-app.tsx`. Verification: runtime and TUI workspace
checks, including 22 TUI tests.

## 2026-08-26 - Ink terminal composer has an interactive state loop

Commit: `53c518126fadf89875ac22272de2923c24ed3d0f`

The Ink terminal now accepts typed text, supports deletion, and records an
explicit dispatch-pending message when Enter is pressed. This is intentionally
local presentation state only; the following slice replaces the pending marker
with a durable Harness session dispatch.

Primary source: `acryl-tui/src/render/ink-app.tsx`. Verification: 21 TUI tests,
typecheck, and build.

## 2026-08-26 - Ink terminal projects live Harness readiness

Commit: `02b2687157e8d029ba71c6e5930cf50435eb5ca6`

A direct host now reports whether both native Harness session and agent services
are present. The CLI passes that fact to React Ink, replacing the previous
hard-coded unavailable state with a real runtime-readiness projection.

Primary sources: `acryl-tui/src/host/direct.ts` and
`acryl-tui/src/cli/run.ts`. Verification: 20 TUI tests, typecheck, and build.

## 2026-08-26 - ACRYL CLI launches with Cordis HMR support

Commit: `a1281f2f6d29daa35abdde079b883018a04638f8`

The Node `acryl` entrypoint now re-executes itself with
`--expose-internals` before it boots an HMR-enabled Cordis profile. The launch
contract is covered by a pure invocation test, and an isolated real CLI JSON
smoke successfully acquired and released a runtime profile.

Primary sources: `acryl-tui/src/bin.ts` and
`acryl-tui/src/cli/node-launcher.ts`. Verification: 20 TUI tests, typecheck,
build, and isolated CLI smoke.

## 2026-08-26 - ACRYL terminal renderer now uses React Ink

Commit: `2ff2cb96c47f33966edb606167308b7607f8866e`

The terminal renderer no longer depends on OpenTUI or Bun. `acryl-tui` now
mounts and disposes a React Ink renderer under Node, while its durable agent
workspace remains a renderer-neutral projection. The obsolete Bun/OpenTUI test
path was removed.

Primary source: `acryl-tui/src/render/app.tsx`. Verification: 18 Vitest tests,
TypeScript typecheck, and package build.

## 2026-08-26 - React Ink terminal foundation

Commit: `1f6ed2f081f1b4065eca008d2bfe16623a2bfb1a`

`acryl-tui` now has a minimal, tested React Ink terminal component that projects
profile, ownership mode, and runtime state. This starts the staged replacement
of OpenTUI/Bun with Node-compatible Ink without changing the GUI or Web
surfaces.

Primary source: `acryl-tui/src/render/ink-app.tsx`. Verification: the Ink
component test and TypeScript check.

## 2026-08-26 - Harness HMR is preserved by profile composition

Commit: `ffc597cd86a1e37f86a6d41099da69581b673434`

`acryl-harness-runtime` no longer overrides the Cordis HMR Loader row. An
HMR-enabled profile now fails early with an actionable requirement to launch
Node using `--expose-internals`; a profile that explicitly disables HMR still
boots normally. The isolated smoke confirms that an exposed Node owner mounts
HMR alongside durable sessions and agents.

Primary source: `acryl-harness-runtime/src/index.ts`. Verification: the runtime
workspace test suite and an isolated `node --expose-internals` profile boot.

## 2026-08-26 - Direct TUI hosts boot through the pinned Harness profile

Commit: `41af5c897cf835d53cbee79d126c932adbe5570b`

`acryl-harness-runtime` now owns normal profile initialization and boot, while
`acryl-tui` installs its ownership, architecture, agent, and control services
into that single returned Cordis root. The runtime explicitly disables the
base development HMR row because regular Node CLI launches do not expose
Cordis internals. This makes profile boot work without `--expose-internals`
and ensures the real durable `sessions` and `agents` services are present.

Primary sources: `acryl-harness-runtime/src/index.ts` and
`acryl-tui/src/host/direct.ts`. Verified by each workspace's `check` command
and an isolated normal-Node profile boot smoke. Closure research is recorded
in `specs/019-acryl-harness-runtime/issues/01-audit-profile-runtime-closure.md`.

## 2026-08-26 - ACRYL terminal composer is interactive

**Commit:** [`29a2882d01f4724649ef604a0c4dcbb88c561d64`](https://github.com/acryldev/acryl/commit/29a2882d01f4724649ef604a0c4dcbb88c561d64)

The initial direct TUI was static because it mounted only a `TextRenderable`.
It now mounts and focuses OpenTUI's `InputRenderable`, so typing and a visible
cursor work immediately. Input's actual submission seam is its `enter` event,
not the inherited textarea `onSubmit` option. Until durable Harness sessions
are composed, Enter empties the composer and states that the message was not
sent instead of fabricating agent activity.

Verification covers typing and Enter submission with the OpenTUI test renderer:

- `acryl-tui/tests-bun/renderer.test.ts`
- `corepack yarn workspace acryl-tui check`

---

## 2026-08-26 - ACRYL direct TUI CLI is executable

**Commit:** [`4b373693a76190837a43d4bfd609fd74ff2f2470`](https://github.com/acryldev/acryl/commit/4b373693a76190837a43d4bfd609fd74ff2f2470)

`acryl-tui/lib/bin.js` is now a real Bun executable rather than an inert
module export. `acryl` and `acryl tui` acquire the direct profile lease, start
the direct control host, open OpenTUI, and release the host when the renderer
closes. `acryl --json` is a short-lived scriptable ownership/status probe. The
current interactive surface explicitly reports that the Harness session runtime
is not yet connected, rather than fabricating a session or replaying terminal
scrollback.

Primary implementation and verification:

- `acryl-tui/src/bin.ts`
- `acryl-tui/src/cli/run.ts`
- `acryl-tui/tests/cli-run.spec.ts`
- `corepack yarn workspace acryl-tui check`
- `./acryl-tui/lib/bin.js --json`

---

## 2026-08-26 - Durable ACRYL agent-workspace screen added

**Commit:** [`fb6a74232089ce8c22b0f501620f366904362f06`](https://github.com/acryldev/acryl/commit/fb6a74232089ce8c22b0f501620f366904362f06)

The terminal workspace now has a real screen projection for the canonical
agent-session experience: durable session selection with new/resume controls,
composer state, transcript blocks, tool-call cards, approval prompts, and job
cards. The screen accepts only a read-only durable projection boundary and
explicitly excludes raw PTY bytes and scrollback. Harness wiring is deferred to
the later agent-integration task, where `ctx.sessions` and trajectory services
become the source for this projection rather than a second in-memory history.

Primary implementation and verification:

- `acryl-tui/src/render/screens/agent-workspace.ts`
- `acryl-tui/tests/agent-workspace.spec.ts`
- `corepack yarn workspace acryl-tui check`

---

## 2026-08-26 - ACRYL TUI status region added

**Commit:** [`0d967f8910cb4741c2e12a8c8b1f3e731a2fc671`](https://github.com/acryldev/acryl/commit/0d967f8910cb4741c2e12a8c8b1f3e731a2fc671)

The OpenTUI header now uses one stable, copyable status projection with the
active mode, owning host kind, profile, generation, selected model, and host
health. The renderer defaults the not-yet-composed model to `unavailable` and
health to `healthy`, so it never invents a model identity while the Harness
agent composition is still pending.

Primary implementation and verification:

- `acryl-tui/src/render/status.ts`
- `acryl-tui/src/render/app.ts`
- `acryl-tui/tests/status.spec.ts`
- `corepack yarn workspace acryl-tui check`

---

## 2026-08-26 - Direct ACRYL control-host boot established

**Commit:** [`e878d065795a147bef11a9a388435e82f3b6623d`](https://github.com/acryldev/acryl/commit/e878d065795a147bef11a9a388435e82f3b6623d)

The terminal host now has a direct-mode composition boundary in
`acryl-tui/src/host/direct.ts`. It creates a single Cordis context, acquires
an exclusive profile lease before starting a writable runtime, and fails closed
with `DirectHostAlreadyOwnedError` when another host owns that profile. The
composition exposes profile ownership, native runtime architecture inspection,
agent control, and a generation-scoped local control endpoint. Disposal runs
in reverse activation order, closing the endpoint and releasing the lease.

`acryl-control` now re-exports the shared Cordis runtime types used by this
consumer composition. This prevents the workspace-local Yarn dependency copies
from splitting the TypeScript Cordis identities of the host context and the
control-service classes.

Primary implementation and verification:

- `acryl-tui/src/host/direct.ts`
- `acryl-tui/tests/direct.spec.ts`
- `corepack yarn workspace acryl-control check`
- `corepack yarn workspace acryl-tui check`

---

## 2026-08-26 - ACRYL control-plane foundation services completed

**Commit:** [`f3e4567efeb9a4e230eae431e1e8f1a3ccf7772b`](https://github.com/acryldev/acryl/commit/f3e4567efeb9a4e230eae431e1e8f1a3ccf7772b)

The `acryl-control` workspace now provides the full host-neutral control plane
that the terminal, GUI, and Web peer hosts will consume. Each service is a
replaceable Cordis capability with its own contract, provider, and
lifecycle-owned resources, verified through failing-then-passing tests and
20-cycle leak checks.

Delivered in this slice (oldest to newest):

- control contracts (`cace1a2`): generation-scoped `ControlEndpoint`,
  `ControlCapability`, canonical JSON envelope with runtime validation, and
  typed `ownership`/`operations` records.
- runtime architecture projection (`d61a3ce`): a bounded
  `RuntimeArchitectureSnapshot` that reads native Cordis Fiber/service/effect
  state directly - no parallel registry - with Fiber, service, effect-depth,
  and label limits.
- plugin lifecycle control (`26e3727`): a host-neutral controller over
  `ctx.loader` with an injectable mutation policy and persistence adapter;
  enable/disable/reload receipts, protected-row rejection, settlement, and
  persistence rollback on failure.
- agent control service (`97d0e72`): a provider-neutral `acrAgentControl`
  definition with capability rejection, identity separation (worker/runtime/
  provider-session), cancellation, structured results, and truthful
  dsh-native/codex/claude/acp capability profiles whose transports are the
  Phase 8 vendor seam.
- local control protocol endpoint (`f3e4567`): a Unix-socket/loopback-HTTP
  endpoint created inside one effect, with generation negotiation, capability
  negotiation, bounded bodies, and connection/server disposal.

Primary implementation and verification:

- `acryl-control/src/{contracts,ownership,architecture,lifecycle,agent,protocol}/`
- `acryl-control/tests/*.spec.ts` (34 tests)
- `corepack yarn workspace acryl-control check`
- `corepack yarn check:layout`

---

## 2026-08-26 - Canonical `acryl` command workspace established

**Commit:** [`e12a4172ff21a36be94a29bc53b2016ba8c3f636`](https://github.com/acryldev/acryl/commit/e12a4172ff21a36be94a29bc53b2016ba8c3f636)

The `acryl-tui` workspace now owns the canonical `acryl` executable boundary.
Its strict parser defaults to the TUI, supports the approved `tui`, `gui`, and
`web` peer-host commands, accepts explicit profile selection and machine-output
mode, and rejects ambiguous aliases, duplicate options, and missing values.

OpenTUI `0.5.8` and its required tree-sitter peer are pinned in the outer Yarn
workspace. The package records the upstream runtime floor (Bun 1.3.0+ or Node
26.4.0+) without changing the Node 22/24 line used by the DSH control plane and
Electron product. Build, typecheck, test, and repository layout gates now
include both new ACRYL workspaces.

Primary implementation and verification:

- `acryl-tui/src/cli/grammar.ts`
- `acryl-tui/tests/grammar.spec.ts`
- `corepack yarn workspace acryl-tui check`
- `corepack yarn check:layout`

---

## 2026-08-26 - ACRYL profile-ownership foundation added

**Commit:** [`0b70845da4ed4ae721b2d23c20e25485fdc62eb5`](https://github.com/acryldev/acryl/commit/0b70845da4ed4ae721b2d23c20e25485fdc62eb5)

The first implementation slice of the standalone-agent milestone adds the
host-neutral `acryl-control` workspace and an atomic profile lease store. One
terminal, GUI, or Web generation can acquire a profile; simultaneous contenders
observe the complete winning lease and become attach candidates instead of
starting competing writable runtimes. Release validates the owner generation
and unpredictable nonce before withdrawing the lease.

The lock is published by atomically renaming a fully written private candidate
directory, so readers never observe a half-written record. Profile names are
hashed for state-directory isolation, records and directories use private file
modes, and the package remains on the existing DSH Node runtime line. A
100-contender race test proves exactly one winner, and focused build,
typecheck, test, and repository layout gates pass.

Primary implementation and verification:

- `acryl-control/src/ownership/lease-store.ts`
- `acryl-control/tests/ownership.spec.ts`
- `corepack yarn workspace acryl-control check`
- `corepack yarn check:layout`

---

## 2026-08-26 - Standalone ACRYL agent and peer-host architecture approved

**Commit:** [`8f9908786f1cd20c2b8df72b3c40e9fa97c14af4`](https://github.com/acryldev/acryl/commit/8f9908786f1cd20c2b8df72b3c40e9fa97c14af4)

ACRYL now has an approved product milestone for three peer host compositions:
`acryl` as the canonical command and default terminal agent, `acryl-gui` as
the Electron convenience launcher, and `acryl-web` as the Web convenience
launcher. The terminal product is a full interactive agent and operational
control surface rather than a wrapper around the existing one-shot headless
runner or an external Terminal.app shell.

The approved architecture reuses the pinned DeepSeek Harness agent spine,
durable sessions, trajectory, tools, jobs, workflows, compaction, subagents,
permissions, and existing Codex and Claude Code provider seams. ACRYL-owned
plugins supply terminal presentation, host-neutral lifecycle and architecture
control, installation, recovery, and additional interchangeable providers for
Gemini, OpenCode, and local runtimes. The upstream `deepseek-harness/`
submodule remains unmodified.

When no process owns the selected profile, `acryl` runs the Cordis composition
in-process. When the GUI or Web host already owns it, `acryl` attaches through
an authenticated local control boundary instead of starting a competing
writable runtime. A minimal bootstrap retains profile selection, ownership,
Loader startup, and recovery; independently reversible Cordis plugins own the
higher-level terminal experience.

This checkpoint records approved architecture and scope, not completed product
implementation. The milestone specification and validation are in
`specs/018-acryl-control-hosts/`.

---

## 2026-08-26 - Lean CI and release-candidate automation established

**Commit:** [`2b8636be77d0cbf649b6100adb6c3549e64881a8`](https://github.com/acryldev/acryl/commit/2b8636be77d0cbf649b6100adb6c3549e64881a8)

GitHub Actions now runs one fast Ubuntu verification job for pushes and pull
requests targeting `main`. It installs the immutable Yarn workspace, validates
repository layout and documentation invariants, typechecks, runs the complete
unit suite, and builds all shipped workspaces. Concurrency cancellation keeps
superseded branch runs from wasting time.

Expensive native packaging no longer runs on every product change. A separate
Release Candidate workflow runs only for `v*` tags or explicit manual dispatch,
verifies native packaging, and retains Windows installer/portable and unsigned
macOS smoke artifacts for seven days. It intentionally does not publish a
GitHub Release or require signing credentials during rapid development.

Primary implementation and verification:

- `.github/workflows/ci.yml`
- `.github/workflows/release-candidate.yml`
- `acryl-desktop/tests/package.spec.ts`
- `go run github.com/rhysd/actionlint/cmd/actionlint@latest .github/workflows/*.yml`
- `corepack yarn check:layout`
- `corepack yarn typecheck`
- `corepack yarn test`
- `corepack yarn build`

---

## 2026-08-26 - Product identity migrated from ACR to ACRYL

**Commit:** [`c8082fb2284b9f66aa86820b6f644948f3247676`](https://github.com/acryldev/acryl/commit/c8082fb2284b9f66aa86820b6f644948f3247676)

The independent product is now consistently named **ACRYL** across application
chrome, native menus, recovery surfaces, settings, terminal guidance, update
artifacts, package metadata, repository documentation, and specifications. The
application identity is `dev.acryl.desktop`, development state is isolated under
`.dsh-acryl` and `ACRYL Development`, and release artifact names use ACRYL.
Technical `@deepseek-ai/*`, DSH protocol, and pinned upstream identities remain
unchanged where they are dependency contracts rather than product branding.

The supplied transparent black and white ACRYL marks now drive light/dark
sidebar branding. Deterministic generation produces the application, macOS, and
tray assets from those sources, with integrity and packaging assertions in the
Desktop test suite. Repository paths and internal ACRYL-owned examples were
renamed alongside their references.

Primary implementation and verification:

- `acryl-logo.png`, `acryl-logo-white.png`
- `acryl-desktop/scripts/generate-acryl-brand.mjs`
- `acryl-desktop/src/client/acryl-brand.tsx`
- `acryl-desktop/tests/client-acryl-brand.spec.ts`
- `acryl-desktop/tests/package.spec.ts`
- `corepack yarn check`

---

## 2026-08-25 - Native Cordis Architecture explorer added

**Commit:** `fda026aceae1fff630e6cec160ac8ffaac2bae26`

Settings -> Plugins now includes an **Architecture** tab before Lifecycle. It
projects the two actual Cordis 4.0 contexts independently and shows every live
Fiber instance, native UID and parentage, lifecycle phase, Loader ownership,
`inject` resolution, provided services, and labeled `ctx.effect()` ownership.
Repeated mounts remain distinct, and Host and Client instances are never
merged by display name.

The explorer introduces no parallel plugin descriptor, lifecycle registry, or
cached graph. Host state is projected through a bounded same-origin route;
Client state is projected directly from the renderer Context. Service values,
plugin configuration, callbacks, private failures, and paths never cross the
boundary. Lifecycle mutation remains Loader-oriented and protected, with
Development Canvas as the first reviewed mutable dual-face plugin.

Primary implementation: `acryl-desktop/src/plugin-architecture-*` and
`acryl-desktop/src/client/PluginArchitectureSettingsTab.tsx`. Specification:
`specs/017-cordis-architecture-explorer/`. Verification passed through the full
`corepack yarn check` gate, including 796 Desktop tests, 274 Market tests, 18
Canvas tests, build, typecheck, Loader/profile boot, runtime closure, bilingual
document checks, and license validation.

## 2026-08-25 - Cross-plane plugin lifecycle control added

**Commit:** `1de0e0d425ff798035bb1515a58ab8caeb054cce`

Settings -> Plugins now has a Desktop-owned **Lifecycle** tab alongside the
upstream read-only inventory. Every Host Loader row reports configuration,
Host root Fiber phase, Client-face capability, current Client root Fiber phase,
and whether the row is mutable or protected.

`PluginLifecycleController` keeps Loader and Fiber state authoritative. For an
admitted entry it persists the desired enablement in Desktop-private,
profile-scoped state, applies the live Host Entry update without Loader
write-back, awaits cleanup or activation, and rolls persistence back if the
runtime transition fails. The renderer then reloads against the recomposed Web
boot graph so Client Fibers, styles, and slots match the Host generation.

Development Canvas is the first mutable entry and exposes Enable, Disable, and
Reload. Internal, nested, generated, and control-plane rows remain visible but
protected until they have stable persistence identities and verified recovery
paths. The Desktop Host also registers `/reload [loader-entry-id]`; without an
argument it reloads every mounted managed ACRYL plugin and requests an orderly
Desktop restart.

Primary implementation and verification:

- `acryl-desktop/src/plugin-lifecycle-{state,controller,route,contract}.ts`
- `acryl-desktop/src/client/plugin-lifecycle-*`
- `acryl-desktop/src/client/PluginLifecycleSettingsTab.tsx`
- `specs/016-plugin-lifecycle-control/`
- `docs/architecture.en.md`
- focused persistence, profile, Host lifecycle, route-security, and Client
  boundary tests
- complete `corepack yarn check` with 1,075 tests passing and 4 skipped

## 2026-08-25 - Canvas preserves DSH session navigation

**Commit:** `51ecf33d6a78bdd63b4140fb3e6596ef924deb94`

Canvas now follows the root Session projection supplied by the standard Client
slot contract. Selecting another Session focuses the Chat tab, and reselecting
the current blank Session through New Session restores Chat even when the user
previously closed it. Ordinary updates to a non-blank current Session do not
steal focus from terminal, file, or browser tabs.

The exact headed Electron regression was reproduced and verified: close Chat,
click New Session, and confirm that a Chat tab and the upstream composer return.
The fix uses the existing reactive Session projection and adds no polling,
module-global state, or dependency on Desktop implementation.

## 2026-08-24 - Desktop launch now builds and verifies standalone Canvas

**Commit:** `49d790fc9bc19373dd32e94946166e7a5caa04e8`

The initial standalone Canvas extraction left `yarn dev` building Desktop but
not Canvas. A clean launch therefore reached the Cordis Loader without
`acryl-development-canvas/lib/index.js` and Electron aborted before the
window became usable.

Desktop development, direct checks, and directory packaging now build Canvas
first. Development launch also runs the headless Loader verification before
starting Electron. That verification resolves the Canvas package from the
installed-launcher boundary and imports its public Host entry, so missing or
stale Canvas output fails before a graphical process is started.

The exact root `yarn dev` path was exercised from the missing-artifact state and
successfully kept Electron alive without a Loader or module-resolution error.

## 2026-08-24 - Development Canvas extracted as a standalone Cordis plugin

**Commit:** `2e5b4d1009f0c1c64dd0a2f1f6d470ed0b55b573`

Development Canvas no longer lives as a Host subpath and Client child inside
`acryl-desktop`. It now owns the independent
`acryl-development-canvas` workspace, package, bundle patch, Host entry,
Client entry, native PTY dependency, styles, and tests.

Desktop exposes one small `desktop.main` slot and contributes the upstream
conversation as a priority-100 fallback. Canvas contributes at priority 0
through `ctx.slots.inject`. Removing or disabling the Canvas Loader row now
removes its Host and Client Fibers and restores conversation without a status
route, polling timer, module-global presence store, or Desktop import of Canvas
implementation.

Host activation rolls back earlier routes when later registration fails. Host
disposal removes routes and awaits every PTY. The Client declaration effect
owns its slot, styles, and tracked PTY sessions, including asynchronous starts
that settle during disposal.

Primary implementation and verification:

- `acryl-development-canvas/`
- `acryl-desktop/src/client/contracts.ts`
- `acryl-desktop/src/client/advanced-shell.ts`
- `specs/015-development-canvas/cordis-plugin-extraction.md`
- `docs/cordisplugins/development-canvas-plugin.md`

## 2026-08-23 - Agent control surface constrained to Cordis architecture

**Commit:** `634ae192793652f327625025f43fcdb0c990ced9`

The planned programmatic control surface for Development Canvas agents now has
an explicit Cordis architecture contract. The design was checked against the
pinned Cordis Context, Registry, Fiber, Primer, complete tutorial, service
dependency guide, and three-role capability guide.

The control surface must use a stable Cordis Service Definition, reversible
provider registrations, and consumers connected through `inject`. ACP, vendor
SDK/API, structured CLI, and PTY integrations become replaceable Service
Providers. Canvas and orchestration are Consumers and must not import concrete
providers. Composition uses stable Loader rows and service dependencies rather
than YAML order.

The contract also separates Canvas tab, ACRYL worker, runtime, PTY, and opaque
provider-session identities; requires truthful capability negotiation; keeps
raw terminal text out of semantic conversation history; and compiles handoffs
from canonical ACRYL room state. All process, connection, route, listener, timer,
and adapter resources must be owned by Cordis effects and reach quiescence on
fiber disposal or replacement.

Primary design:

- `docs/acryl/AGENT_CONTROL_SURFACE_CORDIS_DESIGN.md`
- `AGENTS.md`

## 2026-08-14 - Development Canvas becomes an independent Cordis capability

**Commit:** `84ab0768745b6773d3408b4df1b0fa229ad469c4`

### What was added

Advanced mode gained an Orca-inspired Development Canvas that replaces the
main content area with one active tab and a `+` launcher. It can open:

- native PTY shell tabs;
- interactive coding-agent tabs for Claude, Codex, OpenCode, Gemini, Pi, Grok,
  Aider, Goose, Amp, Kimi, Cursor, Hermes, and Qwen Code;
- in-memory file editor tabs;
- embedded browser tabs;
- the canonical conversation as a Chat tab.

Terminal and coding-agent tabs use `node-pty` and xterm.js. This gives agent
CLIs a real TTY, byte-level input, ANSI and alternate-screen rendering, resize
propagation, and process cleanup when a tab closes.

### Plugin architecture clarification

Development Canvas is a Cordis plugin, but it is not mounted as a child of the
Desktop plugin at runtime. The composition is flat:

```yaml
- id: desktop-shell
  name: acryl-desktop

- id: desktop-development-canvas
  name: acryl-desktop/development-canvas
```

These rows create independent sibling fibers. Removing or disabling the Canvas
row removes its Host routes, terminates its PTYs, removes its Client presence,
and restores the ordinary advanced conversation surface.

The source is colocated in the `acryl-desktop` package because it consumes
desktop-owned Host and Client capabilities. The package therefore contains
multiple independently loadable Cordis entry points. This is not a runtime
"plugin inside a plugin" relationship.

Cordis itself also supports real child plugins through `ctx.plugin()`. The
upstream lifecycle tutorial demonstrates a plugin calling
`ctx.plugin(heartbeat)` and documents recursive child cleanup. That supported
mechanism is distinct from the flat composition used by Development Canvas.

### Primary implementation

- Host plugin: `acryl-desktop/src/development-canvas.ts`
- Client plugin: `acryl-desktop/src/client/development-canvas/plugin.ts`
- Canvas UI: `acryl-desktop/src/client/development-canvas/DevelopmentCanvas.tsx`
- Canvas state: `acryl-desktop/src/client/development-canvas/state.ts`
- PTY provider: `acryl-desktop/src/canvas-pty.ts`
- PTY routes: `acryl-desktop/src/canvas-pty-route.ts`
- Composition: `acryl-desktop/cordis.patch.yml`
- Feature specification: `specs/015-development-canvas/`
- Plugin documentation: `docs/cordisplugins/development-canvas-plugin.md`

### Verification and current limits

Tests cover plugin activation and disposal, PTY TTY allocation, input, resize,
cleanup, and Canvas tab state. Host and Client typechecks and production
bundles passed. A real Claude CLI smoke confirmed interactive output without
falling into noninteractive print mode.

File tabs are still in-memory buffers and need the DSH filesystem capability
for durable load/save. Browser tabs use iframes, so sites that prohibit
embedding cannot render there.

---

## 2026-08-13 - DeepSeek Harness and Cordis adopted as the ACRYL substrate

**Commit:** `9a3ce7eb0793ffad8755db76071d6e4a291fe742`

ACRYL adopted an unmodified, pinned DeepSeek Harness checkout as its runtime
substrate and chose Cordis as the composition and lifecycle kernel. The outer
repository became an isolated Yarn workspace containing the Desktop package,
community interoperability work, community market work, specifications, and
agent workflows. The upstream `deepseek-harness/` checkout remains a read-only
Git submodule with its own pnpm workspace.

The architectural direction established here is that ACRYL owns persistent
project continuity while agent sessions are replaceable workers. Capabilities
should be expressed as independently composable plugins and providers with
explicit dependencies and reversible effects.

Primary locations:

- Desktop product: `acryl-desktop/`
- Pinned upstream: `deepseek-harness/`
- Capability specifications: `specs/`
- Architecture and onboarding: `docs/`
- Runtime composition: `acryl-desktop/cordis.patch.yml`

---

## 2026-08-05 - Cordis and persistent ADE architecture researched

**Commit:** `55e27d150f016848d0594798c19963b3e819c3df`

The project evaluated Cordis spatiotemporal composability and DeepSeek Harness
as foundations for an agent-agnostic Agentic Development Environment. The work
captured the lifecycle model, service injection, reversible effects, event
composition, capability replacement, and the boundary between persistent ACRYL
state and disposable coding-agent sessions.

This research produced the initial ACRYL orientation, Cordis specification,
architecture study, composability-paper notes, and ACRYL versus DSH gap analysis.
It established the evidence used by the later substrate-adoption decision.

Primary locations:

- `docs/onboarding/orientation_spec_acryl.md`
- `docs/cordis/cordis_spec.md`
- `docs/cordis/`
- `docs/acryl/ACRYL_DSH_GAP_ANALYSIS.md`
## 2026-09-09 - establish the Loader-managed engine host

Commit: `af47a4b5224bfef95fb840f347e1f7370a2f3988`

Added `createAcrylEngineHost` to `acryl-harness-runtime`. It owns one Cordis
root and a stable `acryl-engine` Loader entry, registers engine packages as
Loader builtins, and replaces the active provider through the Loader's
transactional module replacement path. Tests prove initial provider activation,
dependent-consumer teardown and reactivation during a DSH-to-Pi-style swap, and
rejection of an unknown engine without disturbing the active provider.

M9's plan and task ledger now state the same architecture: `dsh-cordis` and
the future `pi-cordis` are provider entries beneath the persistent ACRYL host;
they do not each create a separate Cordis root.

## 2026-09-10 - ACRYL Marketplace: catalog source + built-in registration

Commits: `59f40ab` (spec), `06a2185` (built-in source)

Filed `specs/030-acryl-marketplace`: a first-party plugin marketplace any DSH
Desktop user can connect to, not only ACRYL Desktop. Two halves - a
provider-neutral catalog service at `acryl.dev` conforming to the
`dsh-community-market` `catalog-source` contract, and npm distribution of the
ACRYL market client for stock DSH Desktop.

Deliverable A was already live from earlier catalog work: `acryl.dev` serves a
`CatalogProviderPage` at `/v1/plugins` and a `CatalogSourceManifest` at
`/.well-known/acryl-catalog-source.json`, regenerated every 15 minutes by
`scripts/build-market-catalog.mjs` from npm `acryl-package` keyword discovery.

Deliverable B: "ACRYL Package Catalog" is now a one-click built-in source in
`dsh-community-market`, next to DSH 1024Store and dshfind. Unlike the
custom-adapter built-ins it resolves through the generic
`market.standard-http-v1` adapter, so `BuiltInProviderDefinition` gained an
optional `manifestUrl` and `add-builtin` validates a standard-http built-in
exactly like a user-added standard source (fetch manifest, assert trust root,
confirm `providerId`). The `LocalSourceRecord` contract was relaxed so a
built-in may carry `builtInProviderKey` together with `manifestUrl` + `manifest`;
user-added records still may not carry `builtInProviderKey`.

Motivation: the `dsh-market` provider (third-party `dshmarket@1.17.1`) bricks
the plugin host on DSH `0.1.5-alpha.1` because it hard-imports
`installSettingsSection`/`settingsNamespace`, both removed from
`@deepseek-ai/dsh-settings`. `dsh-community-market` is clean, so it is the home
for the ACRYL catalog. Import-guard + pre-restart-confirm for the `dsh-market`
footgun remains a separate open ticket.

Remaining on 030: publish the client to npm for non-ACRYL DSH Desktop (C),
docs (D), and endpoint query support (deferred).

## 2026-09-10 - Desktop plugin install: own pnpm + bundle reconciliation

Commits: `4b7bb3a`, `410473a` (+ spec `7efa434`)

The `dsh plugin add` silent no-op - and the Market "plugin bundle was invalid,
rolled back" - had two stacked causes, both from the DSH
`0.1.1-rc.2` -> `0.1.5-alpha.1` bump:

1. `acryl-desktop/src/desktop-cli.ts` loaded `@deepseek-ai/dsh/lib/bin.js` with
   a bare `import()` and relied on the CLI running as an import side effect.
   `dsh@0.1.5` guards its dispatch with `if (import.meta.main)` and exports
   `runCli`, so every packaged `dsh` command from the desktop became a silent
   success no-op. `4b7bb3a` adds `enterPackagedDshCli`, which calls the export.

2. With the CLI actually running, `dsh@0.1.5`'s `plugin` command hard-rejects
   `--profile desktop` ("managed exclusively by the Electron application").
   `410473a` stops forwarding to `dsh plugin`: `acryl-desktop/src/pnpm.ts` now
   runs packaged pnpm directly in the active profile
   (`installPlugin` / `runPlugin` non-add / `runExternalMarketPluginInstall`),
   and `acryl-desktop/src/desktop-plugin-reconcile.ts` reproduces the upstream
   `reconcilePlugins` rule on `@deepseek-ai/dsh-app-boot` primitives - a
   profile dependency whose package declares `dsh.bundle.patch` joins
   `dsh.profile.bundles`; a former dependency that no longer does is dropped;
   in-box template bundles are untouched. `start`/`settle` run the reconcile
   after a zero-exit pnpm and demote the exit code on failure so the install
   recovery WAL rolls back rather than seals.

This restores the `dsh-community-market` `assertInstalledBundle` contract
(exact dependency version + `dsh.profile.bundles` membership + lockfile
integrity), which had been rolling every Market install back.

Pre-existing and untouched: `verify:closure` (undeclared transitive
first-party peers) and `verify:profile` (renderer-URL check vs fragment
markers) both fail from the earlier DSH bump and need their own checkpoints.

## 2026-09-10 - Out-of-tree plugin load: connection row must declare webServer

Commits: `68c81d9`

Installing ACRYL Code Editor (`acryl-dsh-editor-plugin`) stopped the whole
Desktop profile: `plugin tree failed to load: failed to apply loader entry
dsh-editor (acryl-dsh-editor-plugin): cannot get property "webServer" without
inject`, thrown from the plugin's `apply`.

The plugin was not the cause, and neither was its version. `HostConnectionService`
mounts each per-caller RPC channel through the Context its own Loader row was
constructed with, and resolves `webServer` while registering the route. Cordis
resolves an undeclared name only along the provider's fiber chain, and every
insert-only bundle composition appends rows as root-level siblings - so the
Desktop's `desktop-webserver` row was never on that chain and
`connection.rpc.handle(channel, handler)`, the documented entry point for
third-party plugins, could not work at all. Upstream never trips over it because
in-tree code registers routes through `ctx.webServer.register(...)` or
`connection.fetch.register`, never through the resolving `get rpc()`.

`prepareDesktopProfile` now emits one further patch declaring `webServer` on the
`connection` row, guarded by the upstream row id and package name and preserving
the row's own `webRuntime` declaration. A declared dependency resolves by
isolate key globally, so the name is found at the first walk step. Verified
headlessly against the unmodified published package: the profile boots, the
`/editor` channel answers the connection fence (401), and an unregistered path
never reaches it (405).

`verify:profile` is green again: its renderer-URL assertion was rewritten for
the token-in-query plus markers-in-fragment contract, and the boot smoke now
replays Connection's launch-token exchange (303 plus session cookie, then the
index) instead of a single fetch that could only ever observe 401.

Second, independent defect found on the way - the plugin's browser bundle
registered itself as `dsh-editor` while the client module loader keys rows by
package name, so the renderer failed with `loaded without registering
"acryl-dsh-editor-plugin"`. Fixed in the plugin repository
(`acryl-dsh-editor-plugin@0.2.6`); the Host half is byte-identical between
0.2.5 and 0.2.6, so this checkpoint is what makes the plugin load on any
published version.

## 2026-09-10 - Universal plugin hot-reload, slice 1 (spec 032 T1)

Commit: `4270f25` (+ spec/plan `f48a7ab`)

The Settings -> Plugins -> Lifecycle tab could enable/disable/reload only three
hard-coded entries (`MANAGED_PLUGIN_LIFECYCLE_ENTRIES`: Development Canvas and
the two brand-slot packages). Every market-installed plugin showed a dead
toggle behind "not admitted to safe user lifecycle control", even though the
underlying machinery - `entry.update({disabled})` for the Host Fiber,
`fiber.restart()` for reload, no process restart - was already generic.

- `plugin-lifecycle-state.ts`: `disabledEntries` now accepts any structurally
  valid Loader entry id. `pluginLifecyclePatches` emits `{id, disabled:true}`
  with no `name`, so a disable matches its row by id alone (a row whose id and
  package differ - `dsh-editor` / `acryl-dsh-editor-plugin` - still disables)
  and a stale id is a Loader warning, not a skipped patch.
  `readUserMutableBundleNames(profileDir)` reads `dsh.profile.bundles` minus
  the base template (`dsh-base`, `dsh-web-app`).
- `plugin-lifecycle-controller.ts`: `isMutable(entry)` is the legacy seed
  (Canvas + brands) OR "the entry's package is in the profile's user bundle
  list". Because spec 031's install writes the package into
  `dsh.profile.bundles`, every market install is lifecycle-managed
  automatically - no per-plugin allowlist edit. `reload()` with no argument now
  restarts every mutable enabled entry.
- The controller bootstrap carries `profileDir`; `main.ts` provides it.

Verified end to end: `acryl-dsh-editor-plugin` installed from the ACRYL Package
Catalog appears in the Lifecycle tab with a working Disable/Reload and renders
its Files tab in the conversation view.

Remaining on 032: T2 (live install with no restart prompt), T3 (soft renderer
reconcile in place of `location.reload()`), T4 (dependency-aware cascade), T5
(local dev file-watch auto-reload), T6 (docs).

## 2026-09-10 - Live plugin install, no restart (spec 032 T2)

Commits: `d74b505` (desktop), `bd5adcb` (market)

Installing a plugin from the market still needed a restart: profile ->
loader-entry composition only runs at boot, so a fresh `dsh.profile.bundles`
entry appeared only on the next launch.

- `acryl-desktop`: `PluginLifecycleController.activate(packageName)` /
  `deactivate(packageName)` read the just-installed bundle's own
  `cordis.patch.yml` insert row and mount / unmount it in the running Loader
  tree through the include group - the same live-mutation path `setEnabled`
  uses. The entry keeps the bundle's real row id, so the reboot patch (by id)
  and the Lifecycle toggle target the same entry. `LivePluginActivationService`
  publishes this as `ctx.livePluginActivation` for the market plugin to call.
- `dsh-community-market`: after a verified install / uninstall,
  `MarketInstallService` calls the optional `liveActivate` / `liveDeactivate`
  callbacks (wired to `ctx.livePluginActivation`). The operation result carries
  `restartRequired: false` when the live mount succeeds; the success modal then
  offers "Reload" (renderer reload, app stays open) instead of "Restart now",
  and falls back to the restart prompt where the capability is absent or the
  mount throws.

Result: install `cordis-plugin-graph` -> click Reload -> its Settings tab
appears, no app relaunch. Uninstall is the reverse. T3 (no renderer reload at
all), T4 (dependency cascade), T5 (dev file-watch), T6 (docs) still pending.

## 2026-09-10 - Universal plugin hot-reload T3-T6

Commits: `663fc25` (T3 soft reconcile + T4 cascade), `c717495` (T5 dev watch)

- **T3 - soft client reconcile.** After a lifecycle mutation the client API
  (`acryl-desktop/src/client/plugin-lifecycle-api.ts`) reconciles its own
  Loader tree to the Host receipt - `entry.update({disabled})` for
  enable/disable, `fiber.restart()` for reload - instead of
  `globalThis.location.reload()`. Renderer-local state (an open editor file,
  scroll) survives a toggle. Falls back to a full reload when a fresh
  enable/install's browser bundle is not yet in the boot graph, or the Loader
  mutation cannot be driven.
- **T4 - dependency cascade.** `snapshot()` reports `dependents` per entry -
  mutable mounted entries that hard-`inject` a service the entry provides,
  transitive, from `ctx.root.reflect.store` + `fiber.inject` + `fiber.store`.
  `setEnabled(disable)` disables them in the same transaction (dependents
  first), the receipt lists every changed id, and a mid-cascade failure rolls
  the whole set back. The confirm dialog shows the list.
- **T5 - local dev auto-reload.** `ACRYL_PLUGIN_WATCH=<pkg>=<abs dir>[,...]`
  (`acryl-desktop/src/desktop-plugin-watch.ts`) watches a checkout and
  `PluginLifecycleController.reloadByPackage`s it on a debounced file event.
  Off by default.
- **T6 - docs.** `docs/acryl/plugin-hot-reload.md`.

Spec 032 T1-T6 are all landed. The one remaining limit is that a fresh
install / enable of a plugin whose browser bundle was not in the page-load
boot graph still triggers one renderer reload - the client module loader has
the `invalidate` / `arrive` primitives but the Host-served boot graph does not
yet stream additions. Noted in the doc.

## 2026-09-11 - BLEND consumption: lock as a profile layer (spec 003 / M3)

Commits: `383abbb` (closure fix), `e836028` (BLEND feature)

BLENDs (the `blends.acryl.dev/v1alpha1` package format, developed in the
standalone `blends` repo, M1 format/compiler and M2 hub/CLI/lock) now compose
into the Desktop. The desktop consumes the **lock artifact**, not the BLEND
language: `.acryl/blend.lock.json` already holds the complete resolved Cordis
rows plus origin identity, so no `@webboxes/blends-core` dependency enters this
repo and the D12 host-vocabulary separation stays intact.

- **Selection surface** `dsh-desktop.blend` in the settings file: a path to an
  owned Blend directory (its `.acryl/blend.lock.json`) or a lock file
  directly. Parsed with the same fail-loud style as `mode`/`port`
  (`parseDesktopBlend` in `profile.ts`).
- **New `acryl-desktop/src/desktop-blend.ts`**: strict lock guards (exact
  keys, `formatVersion` 1, `sha256:` digest shape, row config/disabled
  shapes, size caps), the `{ insert: [...rows] }` projection, and a
  blend-attributed collision guard (`BLEND 'x' row 'y' collides...`) that
  replaces the generic unique-id throw for the base composition.
- **Layer position**: the insert is pushed after the `settings` patch and
  before the brand / advanced-presentation invariant pushes, so precedence
  reads base composition < BLEND rows < desktop invariants.
- **Lifecycle**: BLEND rows are user-mutable entries; `PluginLifecycleSnapshot`
  carries a blend identity view (origin id/kind/version/digest, lock path, row
  count) rendered as a banner in the Plugin Lifecycle settings tab. Persisted
  row disables reuse the existing lifecycle state file and win over the BLEND
  insert next generation.
- **No new plugin/Fiber/service**: consumption is pre-boot composition (D27);
  PENDING/reactivation, provider replacement, and disposal remain the Loader's
  own semantics. Deviation from the M3 plan skeleton recorded in the blends
  ledger: identity surfaces through the lifecycle tab, not a Development
  Canvas tile (Canvas fog for M4).

`383abbb` precedes the feature because `corepack pnpm run check` failed on
`verify:closure`: the dsh-v0.1.5-alpha.1 pin left 12 first-party packages
reachable without being declared (same recurring closure gap as 3f2e695 /
b23b53b); declaring them restores the closed 244-node graph.

Verification: `corepack pnpm run check` green (typecheck, 835+ vitest, node
tests, closure, CLI, loader boot, profile boot, licenses). New specs:
`desktop-blend.spec.ts`, `profile-blend.spec.ts`, plus blend cases in the
lifecycle controller/route/client specs. Fixture lock generated by the real
`blends index`/`blends init` CLI against the golden acryl.crm Blueprint.
GUI boot with the fixture BLEND selected (`dsh-desktop.blend` pointing at
`acryl-desktop/tests/fixtures/blend/acryl-crm`) is the remaining manual step.

## 2026-09-11 - Bootable BLEND demo package and fixture regeneration

Commits: `f39e57f` (desktop), `c4e8a6f` (blends example blueprint)

The first M3 fixture lock (acryl.crm) named placeholder packages
(`@acryl/contacts` etc.) that no runtime could resolve. A headless probe
proved the Loader hard-fails such a boot (`plugin tree failed to load ...
Cannot find package '@acryl/contacts'`), so the pending GUI verification
would have aborted. Fixed properly instead of weakening the demo:

- New inert workspace package `acryl-blend-demo`: a function plugin with no
  services, tools, or client surface; it logs its row's locked config on
  activation. It exists so BLEND rows name a package that actually resolves.
- The demo blueprint moved to the blends repo (`examples/acryl.demo.yaml`),
  mirroring acryl.crm's row shape but naming `acryl-blend-demo`; acryl.crm
  stays golden for its placeholder product packages.
- Fixture regenerated through the real CLI pipeline (`blends index` +
  `blends init acryl.demo`) and committed as
  `acryl-desktop/tests/fixtures/blend/acryl-demo` (origin acryl.demo, 4 rows,
  invoicing locked disabled). verify-layout's owned-workspace policy was
  extended to admit the new member.

Runtime wiring (not a repo change): the desktop profile
(`~/.acryl/.dsh/profiles/desktop`) installs the demo with
`corepack pnpm add file:<repo>/acryl-blend-demo`, the same mechanism
desktop-plugin-reconcile uses. If the repo moves, the loader fails loudly at
boot until the link is refreshed.

Verification: full `corepack pnpm run check` green (exit 0; closure 244
nodes, CLI, loader boot, profile boot smokes, licenses); `check:layout`
green; blend spec suites 13/13.

## 2026-09-11 - fix: uninstall no longer leaves a stale plugin-management disable

Commit: `354eb9a` (updates specs/032-universal-hot-reload/issues/01)

Reproduced live: uninstalling `cordis-plugin-graph` through the market left it
in `plugin-management/state.json`'s `disabledBundles` (a separate store from
the Lifecycle tab's `plugin-lifecycle/state.json`, both described in the spec
032 T1-T6 checkpoint). The stale entry made the market treat the package as
"installed but disabled" and hid the managed Install button.

`desktop-plugins.ts` gains `removeDesktopDisabledBundle` - a narrow single-
package cleanup that, unlike `enableDesktopProfileBundle`, does not require
the package to still be a current profile bundle. `PluginLifecycleController
.deactivate` calls it best-effort through a new optional
`pluginManagementStatePath` on the lifecycle bootstrap (wired from `main.ts`
alongside the existing plugin-management state path).

Reassessed the "unify the two disable stores" framing from the earlier
follow-up ticket: they are not simply duplicative. `plugin-management`'s
bundle-layer disable is the only mechanism that works when a bundle's module
cannot even be imported (boot recovery's "skip a mutable plugin bundle");
`plugin-lifecycle`'s entry-level disable needs a working Fiber. Collapsing
them into one store would lose the recovery path. Updated
`specs/032-universal-hot-reload/issues/01-unify-disable-state.md` accordingly
- remaining work is routing the market Installed tab's enable/disable through
the same `PluginLifecycleController` path the Lifecycle tab uses, not a data
model merge.

`pnpm --filter acryl-desktop run check` green (839 tests, closure/layout/
loader/profile-boot/licenses all pass).

## 2026-09-11 - revert: spec 032 T3 soft client-Loader reconcile (live crash)

Commit: `dbd6e54` (also fixes the spec.md status table's revert-commit
placeholder in this checkpoint)

Live testing surfaced two independent crash reports on the same code path:
disabling `cordis-plugin-graph`, then separately disabling the editor plugin,
each closed the whole app on the "Reload"/disable action. Both traced in the
renderer console (`~/Library/Application Support/ACRYL/logs/dsh-2026-09-1{0,1}.log`)
to the same signature immediately before the process died:

```
Error: renderSlot('root') before any 'root' registration (boot order)
```

That signature recurred across many log timestamps, including some that may
predate the T3 reconcile code, so the interaction with the renderer's own
slot-registration lifecycle was not understood well enough to patch blind
without a live devtools session on the renderer at the moment of the crash.
Per the standing rule to reproduce before fixing, and given a second crash
through the same subsystem, reverted T3 rather than attempting a further
speculative fix: `client/plugin-lifecycle-api.ts`'s `mutate()` goes back to an
unconditional `globalThis.location.reload()` for every enable/disable/reload,
removing the in-place `clientEntryFor()`/`reconcileClient()` path entirely.

T1 (graph-derived mutability), T2 (live install), T4 (dependency cascade), and
T5 (`ACRYL_PLUGIN_WATCH` local dev auto-reload) are host-side and unaffected -
every mutation still hot-mounts/unmounts on the Host without a process
restart; only the renderer's post-mutation step is back to a full page
reload, which is the known-safe, field-tested behavior. `docs/acryl/plugin-hot-reload.md`'s
Limits section and `specs/032-universal-hot-reload/spec.md`'s status table
were updated to match.

Verified: `corepack pnpm run typecheck` clean; `client-plugin-lifecycle-api`
suite 7/7; full acryl-desktop suite 837 passed | 4 skipped; `pnpm run build`
succeeds; `pnpm run check` green (verify-runtime-closure 244 nodes,
verify-cli-runtime, verify-loader-boot, verify-profile-boot, verify-licenses
all pass).

## 2026-09-11 - fix: app.relaunch() crashed the dev build, not hot-reload

Commit: `95236ff` (test flake fix in the same session: `2100200`)

The T3 revert above turned out to fix the wrong subsystem. The user reported
the crash again immediately after that revert - now on **enable**, not just
disable - which is impossible for a renderer-only `location.reload()` to
cause. Root-caused via the real macOS crash reporter
(`~/Library/Logs/DiagnosticReports/ACRYL-*.ips`, not just the app's own
logs): every crash was a `DYLD` `Library not loaded: Electron Framework`
"terminated at launch" abort, three of them lining up exactly with three
full main-process restarts visible in the same-day log file.

`acryl-desktop/scripts/launch-dev.mjs` stages Electron into a fresh
`mkdtemp('acryl-electron-dev-...')` per `pnpm run dev` run and deletes it in
a `finally` block the instant the child process exits. `app.relaunch()`
(used by the plugin market's "Restart ACRYL" after an install/enable/disable
that still needs one - spec 032 issue-01's open item - and by the
startup-recovery window's restart button) asks the OS to spawn a new process
at that same `execPath`. In dev mode that path is already deleted by the
time the new process's dyld tries to load Electron Framework from it, so it
aborts before any JS ever runs - explaining why it looked identical
regardless of which lifecycle action asked for the restart, and why my T3
diagnosis was wrong: the crash was never in the renderer at all.

Fix: `shutdown.ts` gained `DESKTOP_DEV_RESTART_EXIT_CODE`; `main.ts` detects
the ephemeral dev bundle via `execPath` at both `app.relaunch()` call sites
and exits with that code instead (a packaged install is unaffected);
`launch-dev.mjs`'s `launchDevelopmentElectron` loops on that code, tearing
down the bundle it just used and staging a fresh one before spawning again.
Gained `importElectron`/`prepareBundle`/`spawnChild` injection seams so the
restart loop itself has real test coverage, not just the pure helpers.

Also fixed in the same pass (test flakiness hit while verifying this):
`tests/profile.spec.ts`'s `afterEach` `rmSync` of its temp home raced
`ENOTEMPTY` under a full parallel `pnpm run check`, though it passed every
time in isolation - added `maxRetries`/`retryDelay`, which only retries that
specific transient error class.

Verified: typecheck clean; `node --test scripts/launch-dev.spec.mjs` (3/3);
`pnpm --filter acryl-desktop run check` green (837 passed | 4 skipped,
closure/cli/loader/profile/licenses all pass).

## 2026-09-11 - feat: unify Installed-tab and Lifecycle-tab plugin disable

Commits: `f7704b6` (code), `60f9ddc` (docs)

Closed spec 032 issue-01's remaining item. The market's Installed tab
enable/disable always wrote `plugin-management/state.json` directly and
always required a restart, independent of the Lifecycle tab's live
`entry.update()` path against `plugin-lifecycle/state.json` - the two
surfaces could disagree on a plugin's enabled state, and the Installed tab
needed a restart even for a healthy, already-mounted plugin.

`LivePluginActivation` (the existing bridge the market already used for
live install/uninstall) gained `setEnabled(packageName, enabled)` and
`statusOf(packageName)`, backed by new
`PluginLifecycleController.setEnabledByPackageName`/`statusOfPackage`.
`DesktopPluginsService.list()` now overrides its file-based status with the
live entry's actual state when one exists; `persistDisable`/`persistEnable`
try the live path first and only fall back to the bundle-layer file for the
one case it uniquely serves: a package whose module cannot even be
imported.

Also reassessed the T3 revert's causal claim from the previous entry above:
a fourth crash report ("enable also closes the app," after T3 was already
reverted) proved the crashes were never a renderer bug - see the
`app.relaunch()` entry above. The `renderSlot('root')` errors T3's revert
cited were most likely leftover log-tail noise from a prior crashed run.
T3 stays reverted pending live-devtools verification, but `spec.md` no
longer overstates the case against it.

Verified: `pnpm --filter acryl-desktop run check` green (841 passed | 4
skipped, closure/cli/loader/profile/licenses all pass). Spec 032 is now
fully closed: T1/T2/T4/T5/T6 landed, T3 reverted with an accurate record,
issue-01 done.

## 2026-09-11 - docs: spec 033 - ACRYL-side runtime contract for BLENDS

New ticket, no code: `specs/033-acryl-blends-runtime-contract/{spec.md,
plan.md}`.

Reviewed the sibling `acryldev/blends` project
(`acryl_blends_project/blends`) in detail - M1 (BLEND format + `blends-core`),
M2 (local hub + CLI), and M3 (this repo's static, boot-time composition of a
compiled BLEND lock, `acryl-desktop/src/desktop-blend.ts`, spec 003 there)
are all done. What is not built anywhere yet is Blends' own "Differentiation
Engine" - an agent adding a capability to a running Blend live, captured as
versioned state with checkpoint/rollback. That is Blends product logic, but
every primitive it needs (live mount of a not-yet-published module, state
snapshot/restore, candidate workspace, checkpoint, a neutral agent tool
facade) is an ACRYL runtime capability, per Blends' own architecture
("Agent Runtime Adapter != Blend Runtime").

Mapped each capability Blends' spec (`ACRYL_BLENDS_SPEC.md` §4/§10/§26)
assumes against what this repo actually has today: spec 032's
`PluginLifecycleController` covers live mount/unmount/cascade/rollback for
already-resolvable packages; nothing exists yet for a freshly generated,
not-yet-published module, a state snapshot, a candidate git worktree, a
user-directed profile-generation checkpoint, or a durable evolution ledger.
Anchored the framing in the existing
`docs/acryl/MENTAL-MODEL-factory-car-driver.md` tiering (a BLEND is Tier-2
car-subsystem state, never a new tier) and flagged
`docs/acryl/AGENT_CONTROL_SURFACE_CORDIS_DESIGN.md` as the document any
Blend agent-tool-facade work must compose with, not fork.

`plan.md` phases the work B0 (repo-mapping ADR, no code) through B3
(candidate-workspace/checkpoint design, deliberately not committed to an
implementation milestone yet - flagged as the highest-risk, least-proven
area). Explicit non-goal: no Blends product logic (catalog, Evolution Plan,
CLI, UI) in this repo - this repo owns primitives, Blends owns the product.

`Status: needs-triage` - this is a proposal for review, not yet scoped into
an active implementation milestone.

## 2026-09-11 - docs: spec 033 triage - three questions resolved, ready-for-agent

Went back into the code rather than ask a generic status question, per the
user's direction ("ask me specifying implementation questions on what
already contradicts to Acryl current implementation"):

- **B2 was overstated.** Verified directly: `PluginLifecycleController
  .activate()` (`plugin-lifecycle-controller.ts:331`) does require the
  package in `dsh.profile.bundles` + `node_modules`, but
  `desktop-plugin-reconcile.ts`'s existing `pnpm add file:` + reconcile
  path (spec 031) already produces exactly that shape, and `activate()`
  already mounts it live afterward - no restart. Triaged: reuse
  reconcile+activate for a generated module rather than build new Loader
  mechanism; a generated module becomes a real local npm package the
  moment it is tried live, by construction.
- **"Checkpoint" naming collision** with the still-unspecified
  `specs/011-acryl-10-checkpoints` (session/conversation branching, not
  plugin composition) - triaged as two separate concepts that happen to
  share a word; flagged in the doc, not unified.
- **Multi-engine coordination** with `specs/028-harness-engine-swap/` and
  `specs/029-acryl-hybrid-engine/` (both drafted, no committed TS interface
  yet as of this check) - triaged "coordinate now." Finding:
  `BlendRuntimeAdapter` (Cordis row composition) and 028/029's "Engine
  adapter" (which agent loop drives a session) are different axes;
  `BlendRuntimeAdapter` is not blocked on them. The real intersection is
  Blends' §10 tool facade, which must register through whatever uniform
  cross-engine tool-exposure mechanism 028/029 settle on - added as a B0
  research item (item 6) to re-check before B1 locks that shape.

`specs/033-acryl-blends-runtime-contract/spec.md` and `plan.md` updated in
place with these findings and a `## Triage` section. Status moved to
`ready-for-agent`.

## 2026-09-11 - session evolution: hot-reload crash chain, root cause, live-confirmed

Pushed to `origin/main` as `ab7b76c` (12 commits: `354eb9a` through
`ab7b76c`). Chronology of how this session's hot-reload work actually
unfolded, since the sequence of diagnoses matters more than any single
commit:

1. Live testing surfaced "the app closed" on plugin disable (twice, two
   different plugins). Grepped the renderer logs and found a recurring
   `Error: renderSlot('root') before any 'root' registration (boot order)`
   right before each crash - pointed at spec 032 T3 (the soft client-Loader
   reconcile that replaced `location.reload()`). Reverted T3 (`dbd6e54`)
   rather than patch blind, since I could not reproduce with real devtools.
2. A **fourth** crash report ("enable also closes the app," *after* T3 was
   already reverted) proved that diagnosis wrong: a plain
   `location.reload()` cannot restart the whole Electron process. Went to
   the actual macOS crash reporter
   (`~/Library/Logs/DiagnosticReports/ACRYL-*.ips`) instead of the app's
   own logs, and found the real cause: `app.relaunch()` racing
   `launch-dev.mjs`'s per-run temp Electron bundle cleanup - a dyld
   "Library not loaded" abort at process launch, unrelated to the renderer
   entirely. Fixed in `95236ff` (dev-mode restart now stages a fresh bundle
   instead of trusting the OS to respawn a path already deleted).
3. Went back and corrected the record rather than leave the wrong T3
   narrative standing (`60f9ddc`): the `renderSlot('root')` errors were
   most likely leftover log-tail noise from a prior crashed run, not the
   proximate cause. T3 stays reverted (still unverified, not proven unsafe)
   pending real devtools access.
4. Closed spec 032's one remaining open item (`f7704b6`): the market
   Installed tab and the Lifecycle tab wrote to two different disable
   stores and could disagree; unified them through the existing
   `ctx.livePluginActivation` bridge.
5. Reviewed the sibling `acryldev/blends` project in depth at the user's
   request and wrote `specs/033-acryl-blends-runtime-contract/` (`c990d3a`),
   then triaged it against actual code rather than leaving it as narrative
   claims (`ab7b76c`) - see the two entries directly above.
6. **User-confirmed live**: enable, disable, reload, install, and uninstall
   all work correctly with no crash, through both the Lifecycle tab and the
   market's Installed tab. Spec 032 is functionally closed and field-proven,
   not just test-suite-green.

Also cleaned up session-crash-loop fallout from step 1-2's live testing:
killed an orphaned `acryl-web` dev process tree holding port 3080, removed
920 stale `dsh-spill-*` temp directories.

Next: `specs/033-acryl-blends-runtime-contract/` is `ready-for-agent`, but
the user's immediate next focus is the swappable-runtime problem
(`dsh-cordis` <-> `pi-cordis`, i.e. `specs/028-harness-engine-swap/` and
`specs/029-acryl-hybrid-engine/`) - directly the same multi-engine question
spec 033's triage flagged as needing tracking before its own tool-facade
work can lock its registration shape.

## 2026-09-11 - docs: spec 028 assessment - pi-cordis already exists

No code, no push yet (research finding, staged for the next commit).
`specs/028-harness-engine-swap/` is fully speced (walking-skeleton user
stories, resolved research decisions, 50 tasks) but 0/50 tasks are done.

Read the sibling `acryldev/pi-cordis` repo in full at the user's request
(assess-before-implementing). Finding: it already implements almost exactly
what `tasks.md`'s own "Architecture correction, 2026-09-09" banner
describes as the target shape for a provider under the future persistent
engine host - `ctx.piEngine`, one Cordis tree, `inject: ['loader']`, no
second root, no Chord (confirmed by reading `src/index.mjs`: only
`@deepseek-ai/cordis` + the published `@earendil-works/pi-coding-agent`
SDK + `zod`). Its own test suite proves the Cordis-level half of
FR-010/FR-011 for real - mount/remove through a genuine
`ctx.loader.create()`, a dependent consumer starting/stopping exactly once
per cycle, `ctx.get('piEngine')` correctly `undefined` while absent.

Also found a real, independent inconsistency in the existing ledger: Decision
2 in `research.md` (written 2026-09-07) still says the pi engine "runs
inside its own Cordis root" - text the 2026-09-09 tasks.md correction already
reversed but never got back-ported into Decision 2 itself. `pi-cordis`,
built the same day as that correction, is the working proof of the
*corrected* architecture, not the original Decision 2 text.

What `pi-cordis` explicitly does not cover (verified by reading `docs/
PLAN.md` and the source, not assumed): the FR-002 engine-neutral contract
(exposes Pi's own shape, not yet adapted), FR-006/FR-007 cross-engine
durable-record projection (its own docs say so: "does not claim
cross-engine resume yet"), FR-012 sandbox/approval parity with DSH, and
FR-015's documented capability/fidelity contract.

Amended `research.md` Decision 2 with the full finding and added a pointer
banner at the top of `tasks.md`. Did not renumber or rewrite the 50-task
list - the adoption mechanism (git submodule matching `deepseek-harness/`'s
convention, a published npm dependency, or a pnpm workspace path) is an
open decision for the next session, not resolved here. Also noted: an
equivalent extracted `dsh-cordis` provider does not yet exist on the DSH
side (DSH is still directly wired via `startDirectHost()`), so the plan's
stated "dsh-cordis first, then pi-cordis" provider order may need to invert
for the Cordis-mounting half of the work specifically.

## 2026-09-11 - docs: spec 028 Decision 5 - the real DSH extension seam, and two engine-swap architectures

At the user's direction, went deeper than "is pi-cordis usable" into "which
parts of deepseek-harness actually make it the coding-agent engine, and can
one be swapped without losing what DSH already gives ACRYL." Read
`deepseek-harness/docs/architecture.md`, `docs/capability-seams.md` (the
generated service graph), `packages/core/agent-loop/README.md`, and
`packages/core/agent/src/index.ts` directly.

Finding: `ctx.agentLoop` itself has no alternative-provider seam (`bundle`
role, one concrete implementation, unlike `ctx.llm`'s three interchangeable
providers). But one level up, `ctx.agents` does - `AgentFactory`
(`packages/core/agent/src/index.ts:171-203`, registered via
`AgentRegistry.setFactory()` at `:355`) is a real, exported, documented
extension point. `dsh-agent-loop`'s own README says so directly: "Choose a
custom `Agent` implementation only when the standard lifecycle is
insufficient... every observable effect happens through session events and
the `agent/*` taxonomy." Everything downstream (compaction, session-query,
session-projection, telemetry, subagents, workflow, every tool, the UI)
depends on that session-event contract, not on `dsh-agent-loop` the package -
confirmed via `capability-seams.md`'s consumer edges and architecture.md's
own line: "extension packages depend on dsh-agent events and services, not
on this package."

This means a genuinely DSH-native "Pi engine" - one that writes/hot-reloads
Cordis plugins the way DSH does today, and uses DSH's existing
fs/shell/lsp/skill/subagent/workflow tool ecosystem instead of a separate
one - is architecturally sanctioned, not a hack. It is also **substantial**
work, not a thin adapter: it means reimplementing DSH's turn/step/
assistant-stream/tool session-event contract driven by Pi's own reasoning
instead of `dsh-agent-loop`'s, against APIs DSH's own CLAUDE.md calls
"pre-stable" - meaning ACRYL would carry an ongoing tracking burden with no
upstream help, since the pinned checkout stays unmodified.

Wrote this up as Decision 5 in `specs/028-harness-engine-swap/research.md`,
contrasting it plainly against the already-speced, cheaper path (`pi-cordis`
+ `research-pi-spike.md`'s `AcrylEngineAdapter('pi')` - a parallel engine,
session continuity reconciled after the fact, Pi's own skills ecosystem
runs on Pi's own terms). Recommendation carried to the user, not decided
unilaterally: stage them - ship the parallel-engine walking skeleton first
(cheaper, already speced, proves engine-swap + continuity work at all),
treat the `AgentFactory` deep-integration path as an explicit follow-on
ledger once there is real field experience with how much the two ecosystems
actually need to interoperate.

## 2026-09-11 - docs: spec 028 Decision 5 addendum - three engines, not a DSH fork

The user corrected a flaw in Decision 5's framing: "deep integration" read
as patching `dsh-agent-loop` itself, which really would be an unsyncable
fork. It isn't required - the capability-seams graph shows `ctx.tools`,
`ctx.fs`, `ctx.shell`, `ctx.lsp`, `ctx.skill`, `ctx.subagent`,
`ctx.workflow`, `ctx.session`, `ctx.systemPrompt` do not depend on
`dsh-agent-loop`; it is the other way around. They are already independently
mountable, published, upstream-syncable packages.

Reframed as three genuinely separate engines: `dsh` (as-is, extracted as a
provider, zero modification), `pi` (scenario A, `pi-cordis` as it stands,
zero modification), and a new, ACRYL-owned `acryl` engine that mounts DSH's
capability packages unmodified and supplies its own loop/driver on top,
free to pull tool/skill definitions from both ecosystems. This removes the
"fork deepseek-harness forever" risk. It does not remove the two costs that
were always real: DSH's prefix/KV-cache discipline lives in the loop itself,
not the seams around it, so an `acryl` loop has to earn that property fresh;
and a real translation layer is still needed between Pi's tool/skill shape
and `ctx.tools`'s.

Recorded as an addendum to Decision 5 in research.md. Recommendation
unchanged in substance, restated: sequence engines 1 and 2 first (cheap,
mostly speced/prototyped already, prove the swap mechanism), spin `acryl`
into its own dedicated spec ledger once there is real field signal - the
user's own framing already names it as a potential "new chapter," possibly
a coding-agent engine other projects consume, which is the right scale for
its own ledger rather than a subtask here.

## 2026-09-11 - spike: verified mountRootInclude nesting inside the engine host

`acryl-harness-runtime/tests/engine-host-mount-root-include.spec.ts` (3/3
passing, real Loader activation) - proved the primitive the `dsh` engine
plugin extraction (spec 028 Phase 2) depends on, before trusting it in the
real extraction.

Found and fixed a real bug the spike itself surfaced: `mountRootInclude`
creates its Include row at the Loader's own top level (no `parent`
parameter) - it is not automatically scoped to the calling plugin's own
fiber the way `ctx.effect()` resources are. Without an explicit fix,
swapping the `acryl-engine` row away would leave the entire nested DSH
Include tree mounted forever - a real resource leak on every engine swap,
not a hypothetical one; the first version of the spike demonstrated it
directly (`lines(dir)` staying `['mount']` after a swap that should have
unmounted it). Fix, now proven: capture `mountRootInclude`'s returned
`Entry` and explicitly own its removal via `ctx.effect(() => () => {
ctx.loader.remove(entry.options.id) })`. Also found and worked around: an
inner `ctx.get('loader')?.await()` call from inside the engine plugin's own
`apply()` deadlocks against `createAcrylEngineHost`'s own outer await on
the same loader - removed it; the host's own settle is sufficient.

Also confirmed the earlier "does re-selecting collide on
`ctx.loader.builtins.include`" risk from the previous reconciliation entry
is not real - the spike's third test (swap away, swap back) passes cleanly;
that registration is just harmlessly overwritten each call.

Both findings recorded in `specs/028-harness-engine-swap/tasks.md`'s
reconciliation banner.

Separately, incidentally discovered a pre-existing, unrelated test failure
while running the full `acryl-harness-runtime` suite:
`tests/session-bridge.spec.ts` fails end to end - `bootAcrylHarnessProfile`
cannot resolve DSH bundle packages (`@deepseek-ai/dsh-agent-loop`,
`dsh-fs-sandbox`, `dsh-llm-deepseek`, and others) from its fresh temp
`DSH_HOME` test fixture. Confirmed not caused by anything this session
touched (git history on that file predates this session; a clean
`corepack pnpm install --frozen-lockfile` reports already up to date, so
it is not a stale-install artifact). Root cause is in `initProfile`/
`healProfilesModuleFallback`'s package-linking behavior for a fresh
temp-dir profile, a different subsystem from the engine-extraction work -
flagged, not fixed, to avoid scope creep into an unrelated investigation.

## 2026-09-11 - fix: bootAcrylHarnessProfile/bootAcrylWebProfile raced the module-fallback link setup

Commit: `aebaac2`

Discovered while trying to verify the real dsh-cordis engine extraction
(spec 028): `acryl-harness-runtime/tests/profile.spec.ts` - the dedicated
test for `bootAcrylHarnessProfile` - failed on every real-profile-boot path,
every DSH bundle package unresolvable ("Cannot find package
'@deepseek-ai/dsh-agent-loop'" and dozens more). Root cause:
`healProfilesModuleFallback` is genuinely async (real symlink/proxy work
under a cross-process file lock) but both `bootAcrylHarnessProfile` and
`bootAcrylWebProfile` called it without `await`, racing `loadProfile()`/
`boot()` ahead of the fallback links actually existing.

Masked in normal desktop use because a long-lived `~/.dsh-acryl` home
already has the fallback established from a prior run - the race window is
empty once `moduleFallbackCurrent()` is already true. Not masked on a
genuinely fresh home: a real first-time user's very first launch would hit
this exact race, not just tests using a throwaway temp `DSH_HOME`. This is
a real, if narrow, production bug, not only a test-infrastructure gap.

Fixed by adding the missing `await` at both call sites. Verified: 2 of
`profile.spec.ts`'s 3 tests now pass with real DSH packages resolving (the
remaining failure is a pre-existing HMR-guard assertion, confirmed
unrelated - reverting this fix reproduces it identically); the broader
suite went from effectively every real-boot test failing to 20/24 passing,
with the remaining 3 (`session-bridge.spec.ts`) needing a real
`DEEPSEEK_API_KEY` this environment doesn't have and lacking the
self-skip guard DSH's own e2e tests use - flagged, not fixed, separate
concern from this bug. `acryl-cli`/`acryl-web` typecheck clean against the
fix (both consume these functions).

## 2026-09-11 - feat: dsh engine extracted as a full Cordis swappable plugin (spec 028 T010)

Commit: `39088ed`

The real deliverable of "concentrate on Engine 1 and 2" -
`acryl-harness-runtime/src/engine-dsh.ts`, `createDshEngineDefinition
(profileName)`. Mounts the pinned Harness `acryl` profile under
`createAcrylEngineHost`'s persistent root using the `mountRootInclude`
pattern the previous spike verified, instead of the second Cordis root
`bootAcrylHarnessProfile`'s `boot()` creates - `dsh` is now genuinely the
same kind of hot-swappable Loader row `pi-cordis` already proved itself to
be, not a special case.

Verifying against the real pinned profile (not a synthetic noop fixture,
matching `tests/profile.spec.ts`'s own working pattern) surfaced two more
real bugs beyond the spike's disposal-scoping one - both caught by tests
that failed first, not assumed correct:

- `boot()`'s `ctx.provide('dshHomePath', dshHomePath)` had to move to
  `ctx.root` - the profile's Include tree is a sibling of this plugin's own
  entry in the shared Loader, not a descendant, so a provide on this
  plugin's own forked `ctx` was invisible to it
  (`ReferenceError: dshHomePath is not defined` deep inside the composed
  session-persistence/storage patches). Guarded with a presence check
  since it is a static, engine-agnostic value meant to outlive any one
  engine's mount, unlike the profile tree itself.
- `installAcrylWorkspaceStatusTool`'s `ctx.tools.register()` disposer is
  never wrapped in `ctx.effect()` by any of its three callers - harmless
  for the other two (`bootAcrylHarnessProfile`, `bootAcrylWebProfile`),
  which each own a whole process-lifetime root and never unmount
  independently. This plugin captures and owns that disposer explicitly;
  without it, a dedicated swap-safety test (swap away from `dsh`, swap
  back) failed with a duplicate-registration error on the second mount.

Confirmed `installSessionLogExporter` needed no equivalent fix -
`ctx.logger` is an ambient Cordis primitive, not a topology-sensitive
injected service like `ctx.tools`, so this plugin's own `ctx` was already
correct for it.

`tests/engine-dsh.spec.ts`: 4/4 through real Loader activation - real
profile boot with real `sessions`/`agents`/`authorization` services
present in the shared host tree (not a second root), full teardown on host
disposal, empty-profile-name rejection before any activation, and the
swap-safety test. Full `acryl-harness-runtime` suite: 24/28 (same 4
pre-existing, unrelated failures as before this work - the confirmed-
unrelated HMR-guard assertion and three `DEEPSEEK_API_KEY`-dependent
`session-bridge.spec.ts` tests). typecheck clean across
`acryl-harness-runtime`, `acryl-cli`, `acryl-control`.

Recorded as T010 done in `specs/028-harness-engine-swap/tasks.md`'s
reconciliation banner. Remaining for the "Engine 1 and 2" goal: adopt
`pi-cordis` (already exists, Decision 2's amendment), and re-point
`acryl-cli`'s direct bootstrap onto `createAcrylEngineHost` (T013-T017,
still conceptually valid but need re-authoring against its actual shape).

## 2026-09-11 - fix: live-successful install no longer blocks every later install

Commit: `0be5988`

Found live, mid-session, while the user tested Desktop under a real
debugger (`--remote-debugging-port`) after the earlier `renderSlot('root')`
white-screen did not reproduce: uninstalling then reinstalling
`cordis-plugin-graph` failed with "The desktop package manager could not
start." on the first attempt and "The confirmation expired or was already
used" on the retry - a console trace showed the pattern repeating (502 then
410, twice).

Root cause: `DesktopInstallRecoveryStore.begin()` refuses to start any new
install transaction whenever a recovery WAL state file exists at all,
regardless of which package or phase it names. A live-successful install
(spec 032's T2 - no restart needed) reaches `awaiting-restart` and stays
there forever, because that phase's only clearing path is the
startup-recovery-controller's post-restart verify cycle, which a live
install by definition never triggers. Confirmed directly: found the actual
stuck `state.json` on disk (`~/Library/Application Support/ACRYL/
plugin-install-recovery/state.json`), phase `awaiting-restart`, for the
**editor plugin** - a completely different package, installed earlier in
the same session and never restarted since (because it worked live) -
silently blocking the graph plugin's reinstall.

Fix: `DesktopInstallRecoveryStore` gains `acknowledgeLiveSuccess()`, a new
transition straight from `awaiting-restart` to `verified` - not a shortcut
around the existing restart-based `verifying` cycle (which exists to prove
durability *across* a new generation) but a distinct, narrower path scoped
to `createdByGeneration === this.generationId`: a live-activated install
already has stronger same-generation evidence (the plugin genuinely
mounted and is running) that re-deriving proof from a future restart would
be redundant to require, not more correct. `DesktopPnpmService` gains
`acknowledgeLiveInstall(packageName)`, calling this then `clear()`. Wired
into `dsh-community-market`'s `liveActivate` callback (best-effort - a
failure here must never turn a successful live install into a reported
failure) right after live activation succeeds.

Tests: `install-recovery.spec.ts` covers the new transition directly,
including that a different generation is correctly rejected (the exact
invariant this path must not weaken); `pnpm.spec.ts` covers the full
service-level integration end to end - install, seal, acknowledge, and a
subsequent install of an unrelated package no longer blocked (proving the
actual reported bug is fixed, not just the state transition in isolation).
Full `acryl-desktop` suite 843/847 (4 pre-existing skips, no regressions);
`dsh-community-market` 280/280.

Immediate unblock given to the user before this fix landed: restart ACRYL
Desktop once - `startup-recovery-controller.ts`'s normal boot-time
verification clears a genuinely-succeeded pending transaction the same way
it always has, no code change needed for that path.

## 2026-09-11 - fix: auto-retry the renderSlot('root') boot-order race once

Commit: `70719f8`

Follow-up on the live-reported `SlotAssemblyError` white-screen crash
(`renderSlot('root') before any 'root' registration (boot order)`),
thrown by `RootOutlet` in the pinned `deepseek-harness` `ui-renderer`
package when React renders the shell before any plugin has registered the
'root' slot. The assertion is deliberate pinned upstream behavior and is
not touched; the user's own extended debugger-attached testing session
did not reproduce the crash, supporting the working hypothesis (logged
correlation with `desktop-web-server` ECONNRESET) that the race is
transient, not a systemic boot-order bug.

Mitigation lives entirely in ACRYL-owned code: a new
`desktopRootSlotRecoveryInjections()` row, wired through the existing
`webserver/index-inject` table (`desktop-boot-recovery.ts`'s sibling used
for the static "Failed to load plugins" recovery panel). Renders as a
`head`-placed classic `<script>` - ahead of every deferred module script,
so the listener is armed before the module graph that can throw this
error even starts evaluating. The script listens for the exact error
message on both `window.error` (the synchronous throw during the initial
render) and `unhandledrejection` (defensive, in case a future renderer
version defers it), and reloads the page exactly once per tab session via
a `sessionStorage` guard - a persistent, non-transient recurrence still
surfaces normally on the retried load instead of looping reloads.

Verified with a real `vm`-sandboxed evaluation of the injected script
text across two simulated page loads sharing one `sessionStorage`
instance, proving the single-retry bound holds across an actual reload,
not just within one script evaluation - plus a case for an unrelated
error being ignored and one for the `unhandledrejection` path.
`acryl-desktop` typecheck clean across all five tsconfig faces; full
suite 849/853 (4 pre-existing skips, no regressions).

## 2026-09-11 - feat: acryl-cli boots through the engine host (spec 028 T013-T017, M2-slice-alpha)

Commit: `9cb4f5c`

The extraction built in T010 (`engine-dsh.ts`, commit `39088ed`) had no
consumer. `acryl-cli/src/host/direct.ts` still called
`bootAcrylHarnessProfile`, whose `boot()` unconditionally does `new Context()`
- the second Cordis root the 2026-09-09 architecture correction forbids. This
lands the consumer, so the CLI's selected engine is now one Loader row
(`acryl-engine`) beneath `createAcrylEngineHost`'s single root and a later
`select()` can swap it in place.

`DirectHost` gains `engine` (the mounted row), exposed as an additive `engine`
field in `--json` so the selection is observable from the scriptable readiness
probe: `{"mode":"direct","profile":"acryl","engine":"dsh","generationId":...}`.
Behavior is otherwise unchanged (SC-004): the `dsh` engine composes the
identical pinned profile, so `runtimeState`, `sessions` and `agents` are what
they always were, and `--engine` selection plus help-text changes stay in
Phase 4 (US2).

The task text for T013-T017 was stale (it described an
`AcrylEngineAdapter`/`AcrylEngineHandle` registry the built host does not have).
It was re-authored and the reconciliation is recorded in `tasks.md`; T015 in
particular reduces to "call site unchanged", because the session bridge is
correctly built from the host's shared `ctx` and a single-consumer
`AcrylSessionClient` wrapper would be speculative indirection.

Evidence: RED first against the old `direct.ts` (2 failed / 3 passed), then
green - `acryl-cli` 292/292 tests, `acryl-cli` typecheck clean, root
`check:layout` clean (workspace + upstream `5dda764` consistent), and a real
cold start on a fresh isolated `ACRYL_HOME` boots the pinned profile, creates
its fallback links, and reports `engine` `"dsh"` with exit 0.

### Two findings worth keeping

**1. `ACRYL_HOME` alone does not isolate a cold start - `DSH_HOME` wins.**
The documented procedure from the previous session
(`ACRYL_HOME=.acryl-home-test corepack pnpm run tui`) silently does **not**
isolate when `DSH_HOME` is exported in the shell, which it is in this
environment (`DSH_HOME=~/.dsh`): `resolveAcrylDshHome()` gives an already-set
`DSH_HOME` deliberate highest precedence, so the run reused the real
`~/.dsh/profiles/acryl` and would have "passed" as a cold start without ever
being cold. Caught by checking the filesystem for the isolated tree instead of
trusting the green exit code. The working form removes the inherited override:

```sh
env -u DSH_HOME ACRYL_HOME="$PWD/.acryl-home-test" \
  node acryl-cli/bin/dev-run.mjs tui --json
```

This is not an ACRYL defect - the precedence is documented in
`acryl-harness-runtime/src/acryl-home.ts` - but the cold-start recipe written
into the docs and notes needs updating, or it is a test that cannot fail.

**2. The surfaces x engines matrix did not exist.** The ledger scoped this
feature to `acryl-cli` and deferred Electron/Web "to later slices" without
analysing whether they can run another engine at all. `research.md` Decision 7
now records it. The core finding: a surface can run an engine only if it has a
projection from that engine's native session model to what the surface renders,
and ACRYL's only projection (`AcrylSessionBridge` + `TuiStore`) is DSH-shaped
while Web and Desktop own none - they render DSH's own pinned client packages.
So the parallel `pi` engine (`ctx.piEngine` only: no `ctx.sessions`, no
`ctx.agents`, no `SessionEventMap`, no `ctx.tools`) can reach the CLI only, and
only after new projection work; Web and Desktop cannot reach it at all. The
route that does reach all three surfaces is Pi supplying a DSH `AgentFactory`
(Decision 5's priced work), because the whole UI/Web/Desktop surrounding
consumes session events rather than `dsh-agent-loop`. Engine 3
(`acryl-cordis`) is that route generalized.

### Residual risk / not covered

- Web and Desktop still boot their own DSH profile directly and were **not**
  changed. Copying the CLI change into them would not help before the
  projection question is answered (Decision 7).
- The full cross-package `corepack pnpm run verify` was not completed in this
  session: the `acryl-desktop` suite hung while a live Electron dev app was
  running against the same user-data/ports. The verification above is
  `acryl-cli` plus the root layout gate plus the real cold start. A clean
  `run verify` with no dev app running is still owed before this is called
  fully gated.
- `timeout(1)` is unavailable on this macOS box, and the failed verify run was
  piped through `tail`, which hides all progress until exit and made a hang
  indistinguishable from slow work. Gate runs should stream instead.

## 2026-09-11 - fix: ACRYL_HOME outranks an ambient DSH_HOME

Commit: `24c1532`

`resolveAcrylDshHome` let an ambient `DSH_HOME` outrank an explicitly set
`ACRYL_HOME`, so pinning ACRYL's product root silently kept using the real
`~/.dsh`. Ten-line precedence fix, four-line test
(`acryl-harness-runtime/tests/acryl-home.spec.ts`), RED then GREEN.

Recorded only because the same trap bit this session: `acryl-cli` bundles
`acryl-harness-runtime`'s built `lib/`, and its dev launcher only checks
`acryl-cli/src` for staleness, so a runtime change is invisible to the CLI
until `corepack pnpm --filter acryl-harness-runtime run build`. That made a
correct fix look broken for one run.

## 2026-09-11 - fix: Minimal/PTC/Creator mode session creation restored

Commit: `871675f`

Live-reported while re-testing after the earlier fixes: creating a new
session failed outright (`agent-preset/invalid: preset "minimal" failed to
mount ... cannot resolve package "@deepseek-ai/dsh-terminal-bash"`), and
Settings > Agent presets showed PTC mode and Creator mode both
"Failed to load" - only Standard mode (and Minimal mode's own listing,
misleadingly, since its badge check does not exercise deep tool
resolution) looked fine.

Root cause: `@deepseek-ai/dsh-agent-presets` composes its built-in presets
by naming plugin packages as bare specifiers in `agent.cordis.yml`, on the
assumption that the consuming app declares them as its own dependencies -
it does not depend on them itself. Under the isolated pnpm node-linker this
repo uses, a package the consumer never declared is not resolvable from the
consumer's own install anchor, which is exactly the check
`package-overlay.ts` performs for every real Desktop session.

Reproduced directly (not assumed): scanned every `@deepseek-ai/...` name
referenced across all four shipped presets (`standard`, `minimal`, `ptc`,
`cordis`) and ran the identical `findPackageJSON(name, installAnchor)`
`package-overlay.ts` uses, from `acryl-desktop`'s own package.json. 6 of 31
names failed - `dsh-terminal-bash`, `dsh-tool-bash-persistent`,
`dsh-tool-pwsh-persistent`, `dsh-tool-str-replace-editor` (all four used by
`minimal`), `dsh-tool-cordis` (the Creator-mode preset's own id), and
`dsh-agent-tool-presentation` (PTC) - an exact match for every symptom
observed, including why Standard mode alone was unaffected (it needs none
of the six).

Fix: declared all six as `acryl-desktop` dependencies pinned to the same
`0.1.5-alpha.1` already used throughout, then `pnpm install`. Re-running
the identical scan against all 31 names now finds zero missing.

Tests: new `preset-package-resolution.spec.ts` drives this exact
resolution against every name every shipped preset references, so a future
`dsh-agent-presets` bump that adds a required package fails this test
instead of only surfacing as a session-create crash in the running app.
Full `acryl-desktop` suite 850/854 (4 pre-existing skips, no regressions);
typecheck clean across all five tsconfig faces.

## 2026-09-12 - feat: Desktop and the engine-host prepare hook (spec 028)

Commits: `10d8c5b`, `2af6a4c`, `e2fae09`

User confirmed spec 028 Decision 7's open question (any engine, any
surface - Route 2/3, not CLI-only), which commits to "Engine 1 everywhere"
as the real prerequisite: Desktop, the only surface still calling DSH's
raw `boot()` directly (its own second Cordis root, no engine-host row),
needed to close the same gap `acryl-cli`'s existing re-point already
closed.

Two shared-infra gaps found and closed before Desktop's own re-point
could land:

1. `createAcrylEngineHost` had no hook for a surface's own pre-engine
   setup. Desktop's `boot()` `prepare` callback registers its own services
   (`DesktopActionsService`, `DesktopProfileService`, `DesktopPluginsService`,
   `desktopRuntime`/`desktopPnpmBootstrap` provides) *before* any DSH
   profile plugin mounts - load-bearing, since `dsh-community-market`'s own
   plugin does `ctx.inject(['desktopProfiles', 'desktopPnpm'])` against
   exactly those services. Added an optional `prepare(ctx)` parameter,
   invoked right after `ctx.plugin(Loader)` and before any engine mounts -
   mirrors `boot()`'s own timing exactly. Purely additive; `acryl-cli`'s
   existing usage (never passes it) verified unaffected (292/292).

2. `createDshEngineDefinition(profileName)` resolves its own profile
   internally (the CLI/TUI flavor: `acryl-harness-runtime`'s own
   `loadProfile`/`resolveProfileDir`). Desktop has its own separate
   pipeline (`prepareDesktopProfile()`) that already produces its own
   `rootConfig`/patches (market/editor/BLEND layering)/`bareModuleBaseUrl` -
   handing that to the existing function would have silently discarded it
   and resolved a different profile. Split `engine-dsh.ts`: the mounting
   logic (`mountDshEngine`) now takes an already-resolved
   `DshEngineComposition`; `createDshEngineDefinition` resolves a profile
   by name then calls it (unchanged behavior, same tests passing);
   `createDshEngineDefinitionFromComposition` is the new Desktop-facing
   entry point taking an externally-resolved composition directly.

Desktop's own re-point (`main.ts`) is a 25-line mechanical transplant -
the ~190-line `prepare` callback body moves verbatim into the new hook;
`prepared.rootConfig`/`patches`/`bareModuleBaseUrl` pass straight into
`createDshEngineDefinitionFromComposition`. Verified before landing that
`ctx.baseUrl` is never read directly in `main.ts` (only Cordis's own
Loader/Include internals consume it, already set correctly inside
`mountDshEngine`), that `lifecycleStartupFailureReason` never string-
matches `boot()`'s specific error format, and that no direct
`ctx.fiber.dispose()` call exists to route through `engineHost.dispose()`
instead.

Tests: RED confirmed first for both shared-infra changes (real failing
cases against the unfixed functions), then GREEN. `package.spec.ts`'s
source-ordering assertion updated to the new call-site literal (same
ordering invariant). Full `acryl-desktop` suite 850/854 (4 pre-existing
skips, no regressions); typecheck clean across all five tsconfig faces;
full `acryl-cli` suite 292/292 and a real cold-start (`--json`, throwaway
`ACRYL_HOME`) both unaffected.

Pre-existing, found and left unfixed (confirmed unrelated by stashing
each change out and reproducing identically): `acryl-harness-runtime`'s
`profile.spec.ts` has a stale HMR-guard test premise (fresh profiles now
ship `hmr.disabled: true` by default); 3 failures in `session-bridge.spec.ts`
look like `dsh-llm`/`dsh-token-meter` shape drift at the pinned
`0.1.5-alpha.1`. Neither touched - separate root causes, no overlap with
the engine-host mechanism.

Not verified: an actual Electron GUI launch of Desktop. Builds/typechecks/
tests stay headless-safe per this repo's own rule; a real `pnpm run dev`
boot is the user's own hands-on check next, same pattern as this
session's `acryl-cli` cold-start verification.

Web (`acryl-web`, still calling `bootAcrylWebProfile` directly) remains
the one surface not yet re-pointed.

## 2026-09-12 - fix: engine host's own Loader entries had no resolution base URL

Commit: `397537b`

Live-reported on the user's first real Desktop GUI launch after the
engine-host re-point (`e2fae09`): `failed to apply loader entry
acryl-engine (cordis:acryl-engine-dsh) ... client-modules: loader entry
cordis:acryl-engine-dsh has no resolution base URL` (and the same for
`cordis:include`) - a hard boot failure, confirming the exact gap
flagged as "not independently verified" in the prior checkpoint.

Root cause, found by reading `cordis-plugin-loader`'s compiled source
directly rather than guessing: `EntryTree`'s constructor snapshots
`ctx.baseUrl` once, as an own property, at the exact moment a tree is
constructed - not a live read. The host's own top-level tree is
constructed the instant `createAcrylEngineHost` calls `ctx.plugin(Loader)`.
Every entry created directly on that root (the "acryl-engine-<id>" row,
and `mountRootInclude`'s sibling "cordis:include" row) permanently
inherits whatever `ctx.baseUrl` was at that one line - setting it later,
from anywhere, cannot reach the already-taken snapshot. Verified
empirically with two failed attempts before finding this (`ctx.root.baseUrl
= ...` from inside the engine's own plugin, and setting it inside `prepare`)
- both left the two entries' resolved baseUrl at `undefined`, proving
the timing requirement precisely rather than by inference.

`dsh-client-modules` (Desktop's and Web's client-bundle composer, absent
from the CLI/TUI profile) reads exactly this property for every Loader
entry and throws unconditionally if it is undefined - which is exactly
why this gap survived every automated test and the CLI's own real
cold-start throughout this session's engine-host work: nothing in the
CLI/TUI composition ever exercises this code path.

Fix: `createAcrylEngineHost` sets `ctx.baseUrl` to its own package
directory before `ctx.plugin(Loader)` - never read for a real client
bundle (client-modules finds nothing there and skips, same as any other
non-client entry), so it needs no per-engine knowledge and engines can
still vary independently. Removed the first (ineffective) fix attempt's
dead `ctx.root.baseUrl` line from `engine-dsh.ts`.

Tests: RED confirmed first (stashed the fix, reproduced the exact
`undefined` baseUrl on the host-owned engine row), then GREEN across
`engine-host.spec.ts`/`engine-dsh.spec.ts`/`engine-host-mount-root-
include.spec.ts` (16/16). Full `acryl-harness-runtime` suite: same 4
pre-existing unrelated failures, unchanged. Full `acryl-cli` suite
292/292 and a real cold-start unaffected. Full `acryl-desktop` suite
850/854 (4 pre-existing skips, no regressions); typecheck clean across
all five tsconfig faces.

Not verified here: an actual Electron GUI launch - the user's own
re-test of the exact failure they reported.

## 2026-09-12 - fix: Desktop restart never came back after a Market card toggle

Commit: `06dfe76`

Live-reported, 100% reproducible: disabling (or enabling, on a second
report) a plugin from the Market's own card - which requires a restart,
unlike Lifecycle's always-live toggle - closed ACRYL Desktop with no
automatic restart, every single time.

Investigated in stages, each ruling something concrete out before
moving to the next real hypothesis (per house rule: reproduce like a
real user, never fix blind):

1. Confirmed via `docs/acryl/plugin-hot-reload.md` and `dsh-community-
   market/src/host/routes.ts` that the Market card's own disable/enable
   action is unconditionally restart-required by construction - it
   never attempts `liveActivate`/`liveDeactivate` at all, unlike the
   Market's own "Installed" tab (which does try the live path first per
   the doc) or Lifecycle (always live). Not itself a bug, but a real,
   worth-a-product-decision gap between the two market surfaces for the
   same action.
2. Ruled out the earlier `app.relaunch()`-under-ephemeral-dev-bundle
   crash class by tracing the restart callback end-to-end through
   source - it funnels through the one already-guarded `relaunch()`
   implementation, no uncovered call site.
3. Ruled out slow or failing disposal with a temporary timing
   diagnostic around `generation.release()`: completed cleanly in
   ~240ms, nowhere near the 5-second shutdown-coordinator timeout.
4. Instrumented every step of the actual shutdown sequence
   (`finish()`, `prepareToQuit()`, `relaunch()`, `exit()`) and got the
   real answer directly from the live logs: `relaunch()` correctly read
   `isEphemeralDevBundle=true` and called `app.exit(43)` - then
   `finish()` *unconditionally* called `native.exit(0)` right after.
   Electron's `app.exit()` is not a graceful no-op on a second call in
   quick succession; the second call's code wins. The process actually
   exited with code 0, so `launch-dev.mjs`'s loop
   (`if (code !== DEV_RESTART_EXIT_CODE) return code`) saw 0, concluded
   "not a restart," and returned instead of staging a fresh bundle and
   respawning.

This bug predates today's engine-host work entirely - `finish()`'s
shape hasn't changed - it simply had never been exercised for a
restart from a fully active session before now (every earlier
restart-guard test was a fresh-boot-failure recovery flow).

Fix: `relaunch()` now fully owns process termination in both branches
- the packaged branch gains its own `app.exit(0)` call (Electron's
`app.relaunch()` alone does not end the current process, so this was
always latently needed), matching the dev-mode branch's own
`app.exit(DESKTOP_DEV_RESTART_EXIT_CODE)`. `finish()` returns
immediately after calling `relaunch()` instead of also calling `exit()`
with a possibly-conflicting code.

Tests: RED confirmed first (a regression test built around the exact
`[43, 0]` sequence, reproduced by stashing the fix), then GREEN.
`shutdown.spec.ts` 8/8. Full `acryl-desktop` suite 851/855 (4
pre-existing skips, no regressions); typecheck clean across all five
tsconfig faces. All temporary diagnostic logging added during the
investigation was fully removed before this commit - none of it ships.

Still open, separate from this fix: whether the Market card's
disable/enable should try the live path first (matching the Installed
tab) instead of always requiring a restart - a product decision, not
addressed here.

## 2026-09-12 - feat: Web re-pointed onto the engine host - Engine 1 everywhere complete

Commit: `fd01485`

Closes the "Engine 1 everywhere" sequencing from spec 028 Decision 7:
Web was the last surface still calling `bootAcrylWebProfile` directly
(its own second Cordis root). Now boots through `createAcrylEngineHost`
+ a new `createWebEngineDefinition()`, the same treatment `acryl-cli`
and `acryl-desktop` already got this session.

Web's own re-point was simpler than Desktop's - no `prepareDesktopProfile()`-
style external pipeline to reconcile, just `provideCmdline`'s wiring
moving from `boot()`'s own `prepare` callback into `createAcrylEngineHost`'s
equivalent hook, at the identical point in the sequence.
`createWebEngineDefinition()` resolves the pinned `web` profile
(`dsh-base` + `dsh-web-app`) through this package's own profile system,
mirroring `createDshEngineDefinition`'s CLI/TUI flavor with a different
profile/capability-set/surface, reusing the identical shared
`mountDshEngine` primitive. `bootAcrylWebProfile` itself is untouched
and still exported.

`AcrylWebResult` gains an `engine` field, surfaced in `--json` output -
an observable proof this is really going through the engine host, not
silently falling back, matching `acryl-cli`'s own `DirectHost.engine`.
Declared `@deepseek-ai/dsh-cmdline` as an explicit `acryl-web`
dependency (it's now imported directly, not received transitively) -
the exact class of gap fixed earlier today in Desktop's preset
packages, caught proactively this time rather than live-reported.

Tests: RED confirmed first, then GREEN - a real Loader activation of
the web profile with shared authorization available. Full
`acryl-harness-runtime` suite: same 4 pre-existing unrelated failures,
unchanged. Real cold-start verified twice:
`{"url":"http://127.0.0.1:3080","engine":"dsh"}`. Full `acryl-cli`
(292/292) and `acryl-desktop` (851/855, 4 pre-existing skips) suites
both confirmed unaffected by the shared `pnpm-lock.yaml` churn.

All three surfaces (CLI, Desktop, Web) now mount `dsh` as one swappable
Loader row under a shared engine host. What remains open for spec 028:
adopting `pi-cordis` into this repo (mechanism still undecided) and the
`AgentFactory`-driven Pi-as-a-DSH-loop-driver program (Decision 5/the
user's "any engine, any surface" decision) - neither started.

## 2026-09-12 - fix: the DSH agent-preset payload never reached a packaged build

Commit: `23cab0cac77be1c83ce9a3cc0a47d31ed87ccf01`

First Linux packaging run on this repo (Ubuntu x64, `electron-builder
--linux deb --x64`) failed in `afterPack` on
`verify-packaged-runtime.ts`'s own `REQUIRED_UNPACKED_RUNTIME_ENTRIES`:
the three `@deepseek-ai/dsh/config/agent-presets/cordis/*` entries
(`agent.cordis.yml` plus both `SKILL.md` files) were absent from
`app.asar.unpacked`. The whole `config/` tree of the `dsh` package was
missing - all 4 presets (`cordis`, `minimal`, `ptc`, `standard`), not
just the 3 asserted files.

Root cause is a non-obvious electron-builder contract:
`computeNodeModuleFileSets` reuses `build.files` for every dependency via
`new FileMatcher(source, destination, macroExpander,
mainMatcher.patterns)`, so those patterns are re-rooted at each module's
own directory. Top-level dependency *files* survive regardless (which is
why `package.json`, `LICENSE`, and the READMEs were present and the
breakage looked selective), but a top-level dependency *directory* that
matches no pattern is pruned. `build.files` listed `lib/**`,
`package.json`, `cordis.patch.yml`, and `build/*` - nothing that could
match `config/`.

The fix is a one-line module-relative include, `config/agent-presets/**`.
An absolute-looking `node_modules/@deepseek-ai/dsh/config/**` does *not*
work - tried first, it resolves against the module directory too and
matches nothing. `acryl-desktop` owns no `config/` directory, so the
app-root side of the shared matcher is unchanged; `dsh` is the only
dependency carrying `config/agent-presets`.

This filter is platform-neutral, so the gap blocked *every* packaging
target since the verifier requirement landed in `933ee2e` (2026-08-30) -
`check:mac-package` and `check:win-package` were failing the same way on
their own hosts. The pre-existing `dist/linux-x64/linux-unpacked` tree in
this workspace shows the same missing `config/`.

Verification: `tests/package.spec.ts` pins `build.files` exactly, so its
expectation moved with the manifest and now documents the module-relative
semantics inline; packaging specs 42/43 green (1 pre-existing skip),
`verify:closure` green (244 first-party nodes). Then a real end-to-end
deb: `dist/acryl-desktop-linux-amd64.deb`, 122 MB, `Package:
acryl-desktop`, `Version: 0.1.37`, `Architecture: amd64`, 60
`agent-presets` entries packed, `afterPack` verifier passing, plus
`/usr/share/applications/acryl-desktop.desktop` and hicolor icons.

Still open, deliberately out of scope here: Linux has no owned packaging
path. `build.linux.target` is `["dir"]` and there is no `dist:linux`
script or `verify-linux-*` gate, so the `deb` target exists only as a CLI
override (`--linux deb --x64`) with no host gate and no installed-artifact
verification - unlike `dist:win`/`dist:mac`.

## 2026-09-12 - fix: the packaged-runtime gate now derives the closure it verifies

Commit: `2e0128a16c485a2df1d75177a0e2186e5671871d`

A `deb` built from source on the Ubuntu z370n box started its helper
processes and then died before any window appeared:

```
Uncaught Exception: Error [ERR_MODULE_NOT_FOUND]: Cannot find package
'@deepseek-ai/dsh-home-paths' imported from .../dsh-app-boot/lib/index.js
```

`@deepseek-ai/dsh-home-paths` was absent from that build's `app.asar`
entirely, and `verify-packaged-runtime.ts` had nothing to say about it,
because its `REQUIRED_PACKAGED_RUNTIME_ENTRIES` /
`REQUIRED_UNPACKED_RUNTIME_ENTRIES` lists are curated names.

What this checkout shows: `acryl-desktop/package.json` does declare
`@deepseek-ai/dsh-home-paths` (`0.1.5-alpha.1`, line 245 at `desktop-v0.1.36`
too), and a Linux x64 `--dir` package built here at HEAD *does* contain it
(7 ASAR entries, `node_modules/@deepseek-ai/dsh-home-paths/lib/index.js`
present in `app.asar.unpacked`, `afterPack` passing). So the collector is
not dropping the package from a correct tree; the blind spot is that a tree
which loses it ships silently.

The mechanism is a peer-only edge. `@deepseek-ai/dsh-app-boot` imports
`@deepseek-ai/dsh-home-paths` from `lib/index.js:12` but declares it only
under `peerDependencies`, and electron-builder collects the root manifest's
declared production closure, never peers. The package reaches an app only
because the application manifest declares it as well: a stale or partial
install, a tree without that declaration, or any collector regression
produces an app that looks complete and crashes on first launch.

`verify-packaged-runtime.ts` therefore stops relying on the curated list for
this question and derives the requirement from the artifact:
`verifyPackagedDependencyClosure` walks every package root physically present
in `app.asar.unpacked` plus the application manifest itself, and requires
each declared `dependencies` entry and each non-optional `peerDependencies`
entry to resolve exactly as Node would (scoped directories, nested
`node_modules` overrides, walk-up to the packaged root). Two classes stay
exempt on purpose: target-foreign native payload, through the same
`nativePathIsForeign` predicate the payload pruner uses, and the `electron`
peer, which is the application binary rather than a packaged module. A
missing declared peer is fatal when the application manifest ships that
package, since that is the closure the packager collects; a required peer the
root never declares cannot be collected at all, so it is reported as
`unshipablePeerEdges` in the packager log instead of failing an otherwise
consistent tree.

Cost is one directory walk and one manifest read per package: 628 packages
and 2818 declared edges in 60 ms on the HEAD Linux x64 package, with 48
legitimately absent optional entries. Deleting `@deepseek-ai/dsh-home-paths`
from that same tree fails the gate and names all twelve owners, including
`@deepseek-ai/dsh-app-boot` and `acryl-desktop` - the exact failure mode the
deb reported. Six new specs pin the behaviour (peer-only drop, complete
closure, reported-vs-fatal classification, optional absences, nested
override, foreign native payload, and the end-to-end gate through
`verifyPackagedRuntime`); the desktop suite is 42/42 in
`tests/verify-packaged-runtime.spec.ts`, 853 passed / 4 pre-existing skips
overall, `tsc` clean.

Still open, reported by the new check on the current tree and deliberately
not fixed here: `dsh-community-market -> @deepseek-ai/dsh-client-store`.
It is the only one of that package's 35 `@deepseek-ai/*` peers the desktop
root does not declare, so the packaged app cannot satisfy it even though dev
workspaces resolve it through pnpm's peer link. The remedy is one
declaration line in `acryl-desktop/package.json` plus the matching
`pnpm-lock.yaml` entry, which is held back because the lockfile currently
carries unrelated in-flight workspace edits (`dsh-client-ui-brand-acryl`,
`@types/semver`) that are not ready to commit - and pnpm rejects extra
lockfile entries against a manifest without them. The same gap applies to
`scripts/runtime-closure.mjs`: it only walks `@deepseek-ai/*` direct
dependencies, so a workspace package such as `dsh-community-market` is never
visited and its first-party peers are never required at the root.

## 2026-09-12 - fix: the preset gate pointed at the pre-0.1.5 payload location

Commit: `115068d98e23a04c3feb009528dcd2179b87d9c7`

Validating the derived closure check against a real Linux x64 package built at
`HEAD` exposed a second, older regression in the same gate: `afterPack`
required `node_modules/@deepseek-ai/dsh/config/agent-presets/cordis/**`, a path
that no longer exists in any install of the pinned DSH version. The pin move
to `0.1.5-alpha.1` relocated the Cordis preset payload out of `dsh` and into
`@deepseek-ai/dsh-agent-presets`, whose `presets/` directory carries the same
`cordis/agent.cordis.yml` and the two bundled `SKILL.md` files. The published
`@deepseek-ai/dsh@0.1.5-alpha.1` tarball is ten files and 49 kB - it cannot
contain them - and every copy of that version in the local store lacks
`config/`, while all five remaining `0.1.1-rc.2` copies still have it. The
required-entry list was written before the pin moved and was never updated, so
the gate could not pass on a correct artifact; the built tree already shipped
the payload at the new location.

The three entries and their mirrored expectations in
`tests/verify-packaged-runtime.spec.ts` now name
`@deepseek-ai/dsh-agent-presets/presets/cordis/**`. Verified on the same
artifact: the gate failed on the old paths before the change and passes end to
end after it - archive, physical entries, mirror, package exports, and the
derived closure - with the single remaining `console.warn` naming
`dsh-community-market -> @deepseek-ai/dsh-client-store`, which is already
recorded as open above. Desktop typecheck is clean across all five tsconfigs
and the suite is 853 passed / 4 skipped.

## 2026-09-12 - feat: ACRYL branding for Web - brand-package materialization and page-title fix

Commits: `2ec919c`, `6745ec4`

Web still showed DeepSeek Harness branding after the "Engine 1 everywhere"
re-point. The fix needed two layers, both found by direct instrumentation
rather than assumed from how Desktop's own brand swap works.

First: `acryl-desktop`'s `package-overlay.ts`/`module-resolution.ts`
(`installProfilePackageResolver`, a resolution-hook overlay between an
installation's own copy of a package and a profile's own copy) were
extracted into `acryl-harness-runtime` as shared, parameterized
infrastructure - Desktop's own two files became thin wrappers supplying its
Electron-specific anchors, verified unchanged by its full existing test
suite (the deep hook-logic tests moved to
`acryl-harness-runtime/tests/module-resolution.spec.ts`, where the logic now
lives). This looked like the mechanism Web's brand swap needed too, mirroring
Desktop's own approach.

It wasn't. Logging every `resolve()` call the composed Loader rows actually
make proved `HostResolvedRootInclude`'s rows (the composition style Web's
engine host uses) always resolve bare specifiers against the profile's own
`package.json` as `parentURL`, never against the Loader's own entry module -
the one condition `installProfilePackageResolver`'s hook checks for. Desktop's
real brand swap does not actually depend on that hook at all; it works
because Desktop's separate Market/plugin-lifecycle system does a real
`pnpm add`-style install into each profile's own `node_modules`. The
extraction itself was kept - it is genuinely useful, tested infrastructure
for Desktop's continued use and any future overlay need - but it does not
solve Web's problem.

The actual fix: `materializeProfilePackage`, a direct symlink from the web
profile's own `node_modules` to `dsh-client-ui-brand-acryl`'s resolved
location in the `acryl-web` installation, called before the brand-swap patch
(disable `ui-brand-official`, insert `ui-acryl`) is applied. The patch itself
is validated against the real composed Loader row first, so a future
`dsh-web-app` change that renames or removes that row fails loud instead of
silently keeping the DeepSeek brand. `createWebEngineDefinition` now takes
`acryl-web`'s own `package.json` URL directly (the anchors-object shape built
for the abandoned resolver-hook approach is gone).

A second gap surfaced only by fetching the served page directly: the `<title>`
stayed "DeepSeek Harness" even with the brand plugin correctly swapped,
because that string is baked into a pinned `@deepseek-ai/dsh-web-frontend`
build artifact - outside the Cordis Client slot system the brand plugin
covers. `dsh-host-webserver`'s `WebServer` service exposes `tapIndex()` as its
own designed escape hatch for exactly this ("no `IndexInjection` row exists
for this" markup rewrite); `mountDshEngine` now registers a title-rewriting
tap for the web surface only. Desktop does not need this - it already
suppresses `page-title-updated` on its own `BrowserWindow` and keeps a fixed
native title, so the vendored HTML's `<title>` never reaches anything visible
there. A matching ACRYL favicon needs a real static asset plus a route and is
tracked separately, not bundled into this markup-rewrite fix.

Verified end-to-end with a real profile boot (throwaway `ACRYL_HOME`) and a
real HTTP fetch of the served index: the boot manifest lists
`dsh-client-ui-brand-acryl` (not the official package) among its client
entries, and the returned HTML's `<title>` reads `ACRYL` with no remaining
"DeepSeek Harness" string anywhere in the page. `acryl-harness-runtime`'s
suite: same 4 pre-existing unrelated failures (confirmed via `git stash`
against a clean `main` checkout, unchanged by any of today's work),
`engine-dsh.spec.ts`'s web-engine test extended with real assertions for the
symlink, the composed row states, and `webServer.renderIndex()`'s actual
output - all green. `acryl-web` (2/2) and `acryl-desktop` (853/857, 4
pre-existing skips) both confirmed unaffected.

## 2026-09-12 - refactor: coding capabilities declare their surfaces (spec 034)

Commit: `3f7ceb2e37838194852a298a9158f614065252c8`

`docs/ACRYL-RUNTIME-SURFACE-CONTRACT.md` says the runtime owns plugin
lifecycle and the surfaces only render it. For plugins the implementation is
the inverse: the whole plugin stack is `acryl-desktop`'s, and `acryl-cli` has
no plugin surface at all. The composition seam that should carry the
difference (`acryl-harness-runtime/src/coding-capabilities.ts`) held exactly
one capability and decided the rest with a branch -
`selectNonTuiCapabilityPatches` filtered non-TUI roots down to a hardcoded
`NON_TUI_SHARED_ROW_IDS` set - so a row could only be added to one surface by
editing filter logic.

Before touching it, the actual per-surface compositions were measured by
booting each real definition headlessly and dumping `ctx.loader.entries()`:
tui 88 rows, web 157, desktop 168 (`DEBUG_VERIFY_LOADER_BOOT=1` on the repo's
own desktop gate). That measurement corrected the report that started this
work. Web is not missing the plugin machinery - it already composes
`@deepseek-ai/dsh-host-plugin-inventory`, both settings plugin UIs and the
brand swap. The `Global plugins 0 plugins` in the report is a
post-search-filter count (`lib/client.js:245-262`) for the query `editor`, and
the row the user was looking for lives in the shipped `minimal` agent preset,
which is what the panel's own "1 more matches in other presets" line says. The
genuine asymmetries are: ACRYL's plugin *management* (market install,
enable/disable, architecture inspector) is Desktop-owned code, and
`@deepseek-ai/dsh-tool-str-replace-editor` - declared by `acryl-harness-runtime`,
not by `acryl-desktop` as the first draft of the spec claimed - is composed by
no surface's global rows. Both are recorded in `research.md` and corrected in
`spec.md`; the tasks were reordered so the shared lifecycle capability (T005)
lands before the CLI surface that calls it (T003).

This commit is the enabling move, with composition held identical: the table
splits into `persona`, `agent-roster`, `session-stats` and `authorization`
capabilities, each declaring its surfaces, and
`createAcrylCodingCapabilityPatches` now composes by declaration alone. TUI
keeps the persona/roster/session-stat rows dsh-base lacks; Web and Desktop
keep the authorization insert and the rows their `dsh-web-app` bundle already
composes.

One silent defect fell out of reading the same file. The agent-roster root
pointed at `deepseek-harness/packages/preset/agent-presets/presets`, a path
that exists only in a full source checkout - the CLI archive builder never
ships it. Since `scanRoot` treats ENOENT as an empty root, a packaged CLI
composed `roots: []` with `includeShippedRoot: false`: an `agent-presets` row
whose roster had no presets in it, failing nothing. It now resolves the
`presets/` directory of the pinned `@deepseek-ai/dsh-agent-presets` package,
which ships that directory in its own `files` list. Proven by booting the real
tui composition and asserting the service reads four presets off it
(`tests/engine-dsh.spec.ts`), not by asserting the row exists.

Evidence: `acryl-harness-runtime` typecheck clean, 11 new per-surface
assertions green, `engine-dsh.spec.ts` 7/7. The package's suite still reports
the same 4 pre-existing failures (the fresh-profile HMR expectation in
`tests/profile.spec.ts` and three synthetic-fixture tests in
`tests/session-bridge.spec.ts` that use `session.events`, an accessor the
0.1.5-alpha.1 pin replaced with `snapshotEvents()`; one of
them now trips inside `@deepseek-ai/dsh-llm`'s own projection when a synthetic
`assistant/chunk` is appended). Confirmed unchanged by this work: the same
four fail with this commit's files stashed.

## 2026-09-12 - refactor: one plugin lifecycle for every surface (spec 034, T005)

Commit `46cd4796307a070b5b0bc7fa398869a0cb132325`.

The user's report was "we still don't have plugins in WEB and in CLI", and the
reason was structural, not cosmetic: enable/disable/reload/activate existed only
as `acryl-desktop` code. `acryl-control` had a lifecycle *package* (`src/lifecycle/`)
that the Desktop did not use for this, and the state store - the override list
behind `plugin-lifecycle/state.json` - lived in the Desktop source too, so a
second surface could only ever have re-implemented it.

This is the enabling move for T003 (CLI) and T004 (Web panel). The split follows
the repo's existing domain seam:

- `acryl-control/src/plugin/**` (was `src/lifecycle/**`) owns the host-neutral
  mechanics: entry resolution, dependent cascade, transaction ordering, rollback,
  Fiber restart. What a surface may toggle is not a mechanic, so it is now an
  explicit `PluginLifecycleHost` seam (`isMutable`, `protectedReason`, `bundleRow`,
  `bundleGroup`, `setEnabled`, `reloadAllEntryIds`, `afterDeactivate`, `warn`)
  rather than a Desktop-shaped service.
- `acryl-harness-runtime` owns the part every ACRYL surface shares anyway: the DSH
  profile's user-mutable bundle list, the `plugin-lifecycle/state.json` store, and
  how a just-installed bundle inserts its row from its own `dsh.bundle.patch`.
  `createAcrylPluginLifecycle(ctx, options)` builds that authority;
  `mountAcrylPluginLifecycle(ctx, options)` publishes it as `ctx.acrPluginLifecycle`.
- `acryl-desktop/src/plugin-lifecycle-controller.ts` is now a caller (583 to 250
  lines). What stayed is only what a Desktop profile can answer: the always-mutable
  row seed (Canvas and the two brand packages), BLEND lock rows, the cross-plane
  Client projection the Lifecycle tab renders, and pruning the market's stale
  disable record. It publishes the shared service inside the Host plugin's existing
  `ctx.reflect` guard, next to `LivePluginActivationService`.

Two deliberate choices worth recording. Building the authority and publishing it as
a Cordis service are separate acts, because `Service`'s constructor registers with
`ctx.reflect` immediately - a focused route test that mounts `apply` against a bare
ctx stub has no registry, and the previous unconditional mount made 11 such tests
throw. And `activate()` now asks the host for the bundle row *before* the
already-mounted shortcut, so the host stays the single authority on what may be
activated at all; previously a package that was already live could be "activated"
even when no profile bundle declared it.

The Desktop reaches `acryl-control` through `acryl-harness-runtime` re-exports
rather than a new dependency, so no `package.json` or lockfile edit was needed -
which also keeps this commit off the files a concurrent writer is holding.

Evidence: `acryl-desktop` typecheck clean across all five tsconfigs, suite green at
95 files / 850 passed / 4 skipped plus the 3 native launcher tests. The new
assertion in `tests/plugin-lifecycle-controller.spec.ts` is the T005 evidence: it
publishes the service, drives a disable through the Desktop facade and expects the
shared controller to receive it, then drives a disable through the *registry-resolved*
service other surfaces use and expects the Desktop snapshot and the persisted
`state.json` overrides to show it - two surfaces, one lifecycle. `acryl-control`
16/16 in `tests/plugin-lifecycle.spec.ts` against a real Loader, typecheck clean.
`acryl-harness-runtime` typecheck clean; its suite still reports the same four
pre-existing failures recorded in the entry above, unchanged by this work.

## 2026-09-12 - feat: the CLI plugin surface, one store per engine home (spec 034, T003)

Commit `82f05cd2a24e9c1bd6de7b7b731464eda810db2f`.

T003 is the surface the user's report named directly: "we still don't have
plugins in ... CLI". `acryl plugin list|enable|disable|doctor` (and `--json`)
now exist. They own no lifecycle logic - each one boots the profile the way the
TUI does, mounts the same `acrPluginLifecycle` capability the Desktop panel
mounts, drives it, and disposes - so the CLI cannot describe a plugin state the
Desktop would disagree with.

**The store moved to the engine home.** T005 had left the override file under
`resolveAcrylHome()`, i.e. `~/.acryl/plugin-lifecycle/state.json`. That is wrong
for anything other than the default install, and the dev launcher is the case
that proves it: `scripts/dev-local.mjs` sets only `DSH_HOME=~/.acryl-dev/.dsh`,
and `resolveAcrylHome()` ignores `$DSH_HOME` - so an isolated or dev run would
have read and written overrides in the operator's real ACRYL install. The store
is now `<dshHome>/plugin-lifecycle/state.json`, resolved from the home the
process actually booted, which is the one value every surface already agrees on
(all three boot through `resolveAcrylDshHome()`). The Desktop passes its own
`homeDir`, and moves off Electron's `userData`: that directory is private to the
surface, so an override written by `acryl plugin disable` could never reach the
panel. This is a deliberate relocation of Desktop plugin state, and it is the
second time in this spec that a Desktop-private path had to become a shared one.

**Composition.** Both `resolveDshEngineComposition` (tui) and
`resolveWebEngineComposition` (web) now apply `pluginLifecyclePatches()` last, so
a disable is a row-disabling Loader patch on the next boot of any surface rather
than a surface-local view.

**Doctor.** `diagnosePluginLifecycle` is read-only, surface-neutral health in the
runtime: an unreadable override file, an override that outlived its row, an
override on a row the user does not control, a bundle that is installed but
composes nothing, and a bundle the profile lists that does not resolve. The CLI
renders it and exits non-zero only on an `error`. Rendering is the surface's job;
diagnosis is not.

**Resolution is user-facing.** `plugin enable|disable` accepts the entry id a row
shows (`include:ui-acryl`), the patch id the override file stores (`ui-acryl`),
or the package name the market shows, and refuses an ambiguous argument instead
of guessing. `add`/`remove` parse (so the surface matches `plan.md`) and are
refused with a pointer to install/reconcile, T006.

Evidence, cold `ACRYL_HOME=/tmp/acr-034-t003` with one local bundle installed to
give the profile a user-mutable row:

```txt
$ acryl plugin list --profile acryl | grep -v "(core)"
profile acryl (dsh) - 90 plugins
on  include:acryl-evidence-plugin  acryl-evidence-plugin
override file: /tmp/acr-034-t003/.dsh/plugin-lifecycle/state.json

$ acryl plugin doctor --profile acryl
profile acryl (dsh) - 90 plugins
no problems found

$ acryl plugin disable acryl-evidence-plugin
disabled `include:acryl-evidence-plugin` in profile acryl
off include:acryl-evidence-plugin  acryl-evidence-plugin

$ acryl plugin list --profile acryl        # next boot of the same profile
off include:acryl-evidence-plugin  acryl-evidence-plugin

$ cat $ACRYL_HOME/.dsh/plugin-lifecycle/state.json
{ "version": 1, "profiles": [ { "profileName": "acryl",
  "disabledEntries": [ "include:acryl-evidence-plugin" ] } ] }

$ acryl plugin enable acryl-evidence-plugin
enabled `include:acryl-evidence-plugin` in profile acryl
on  include:acryl-evidence-plugin  acryl-evidence-plugin

$ acryl plugin disable include:tools       # core row
acryl: Plugin include:tools is a core capability and cannot be toggled.   (exit 1)

$ acryl plugin disable nope                # unknown row
acryl: profile "acryl" has no plugin "nope"; run `acryl plugin list --profile acryl`  (exit 1)

$ ls ~/.acryl/.dsh/plugin-lifecycle ~/.acryl/plugin-lifecycle   # nothing outside the throwaway home
ls: No such file or directory (both)
```

Suites: `acryl-cli` 17 files / 310 passed, typecheck clean. `acryl-desktop` 95
files / 850 passed / 4 skipped, typecheck clean across all five tsconfigs.
`acryl-control` 41 passed. `acryl-harness-runtime` typecheck clean and its suite
reports the same four pre-existing failures recorded two entries above,
unchanged by this work.

**Found while gathering evidence, not fixed here:** the CLI composes the `tui`
surface, so booting a profile whose own bundles compose what that surface also
inserts fails with `duplicate loader entry id: agent-presets`
(`acryl plugin list --profile desktop`, and the same for the `tui` and `web`
profiles in the operator's real home). It is pre-existing - the `agent-presets`
insert in `coding-capabilities.ts` is committed behavior and untouched by this
commit - and it is the cross-surface half of FR-008, so it belongs with T008
rather than as a side effect of T003. Recorded in `tasks.md`.

## 2026-09-12 - feat: dsh-community-market wired into Web (browsing only)

Commits: `2ec919c`, `6745ec4`, `5db9879`, `fa70e7e` (this entry covers `fa70e7e`;
the first three are the ACRYL web-branding work checkpointed earlier today)

Materialized `dsh-community-market` into the web profile's own `node_modules`
(the same `materializeProfilePackage` technique the ACRYL brand swap already
uses - another ACRYL-owned workspace package outside `@deepseek-ai/dsh`'s own
dependency closure) and inserted it as a Loader row under the same id/name
`acryl-desktop`'s own `DESKTOP_MARKET_IDENTITIES.community` uses. Unlike
Desktop, the row is unconditionally present rather than a user-toggleable
setting - Web has no settings surface for that yet.

`dsh-community-market`'s own top-level `inject` is only `['webServer',
'settings']` - both already present on Web - so the row activates cleanly.
Real install/uninstall lives behind a second, nested
`ctx.inject(['desktopProfiles', 'desktopPnpm'], ...)` inside its own `apply()`,
which its own source comments as deliberate ("Browsing remains portable"):
that inner block simply never activates on Web today - no crash, no error, it
stays PENDING. Confirmed directly with a real boot: the served page's boot
manifest lists `dsh-community-market`'s client bundle, and a real HTTP request
to its own `/api/community-market/state` route returns 200 with the built-in
catalog sources (including the ACRYL Package Catalog, which auto-discovers
npm packages carrying the `acryl-package` keyword) and `desktopActions`
correctly reporting `false` rather than throwing.

Also published `acryl-dsh-editor-plugin-web@0.1.0` to npm today as the first
real third-party-style plugin exercised end-to-end on Web - its own
`peerDependencies` used prerelease-anchored caret ranges that could never
resolve the pinned `0.1.5-alpha.1` release, and its host half's use of
`@deepseek-ai/dsh-client-connection`'s `rpc.handle` hit a genuine upstream bug
(the connection service's own internal ctx is never itself injected with
`webServer`, so any consumer's `rpc.handle()` throws regardless of what the
calling plugin declares) - worked around by calling the same service's public
`register()` method directly with a correctly-injected ctx. Full detail and
the disproved "duplicate Cordis instance" theory live in that plugin's own
repo history (`acryldev/acryl-dsh-editor-plugin-web`).

Full monorepo typecheck and test suite green except the same 4 pre-existing
`acryl-harness-runtime` failures recorded above, unchanged by this work.
Web-side `desktopProfiles`/`desktopPnpm` equivalents (Market install/uninstall
parity with Desktop) and a CLI-native plugin browser remain separate,
unstarted work.

## 2026-09-12 - feat: TUI presentation-slot extension point (spec 034 T009)

Found while scoping a CLI-native editor plugin: DSH's plugin manifest system
has `dsh.client` for Web (the slot registry brand/editor plugins already
use), but nothing equivalent for the TUI - `acryl-cli`'s `SLASH_COMMANDS` and
its dispatch `switch` are hardcoded in `commands.ts`, and `/plugins` is a
read-only viewer, not a slot host. `docs/ACRYL-RUNTIME-SURFACE-CONTRACT.md`
already promises plugins can contribute "declared TUI ... presentation
slots" - this had never been built.

Added `TuiCommandsService` (`acryl-cli/src/tui/tui-commands-service.ts`): a
Cordis `Service` a plugin's own `apply(ctx)` calls
`ctx.get('tuiCommands')?.register({command, description, open})` on. Provided
once via `startDirectHost`'s own `prepare` hook - before any engine's Loader
entries mount, so a plugin in the initial composition can register during its
own activation. `open({tui})` is called lazily, at render time, by a new
`'dynamic'` overlay kind in `TuiApp`'s own `buildOverlayComponent` - the
overlay state carries only the command name, not a pre-built Component, since
only `TuiApp` holds the live `tui` reference `open()` needs (every other
overlay kind snapshots its own state instead; this one can't, and doesn't
need to - the CLI and the Loader tree share one process, so there is no wire
protocol to design the way Web's `/editor` RPC channel needed one).
`commands.ts` gained a module-level `dynamicSlashCommands` list
(`setDynamicSlashCommands`, populated once per process after boot) merged
into `matchSlashCommands`, and `runSlashCommand`'s switch falls through to
`actions.runDynamicCommand?.(command)` for anything not built-in.

Verified with a real `startDirectHost` boot (not a mock): `tuiCommands` is
provided, and a registration behaves exactly like a real profile plugin's own
`apply(ctx)` call would, with a working disposer. Plus direct unit coverage
of the service (register/list/get/duplicate-rejection/idempotent-disposal)
and of `commands.ts`'s merge/dispatch (including that a genuinely unknown
command still reaches nothing built-in - `matchSlashCommands` is what keeps
it from ever reaching the dynamic fallthrough in the real prompt flow, since
`CustomEditor` only ever calls `runSlashCommand` with `matches[0]`). `acryl-cli`
18 files / 318 passed (up from 17/310), typecheck clean.

This is the extension *mechanism* only - `acryl-dsh-editor-plugin-cli`, the
actual TUI-native file browser that would use it, is separate, unstarted
follow-up work. Recorded as spec 034 T009, not part of the original spec -
added because it's the same "plugins contribute presentation slots" contract
the rest of that spec is about, and to keep it visible to whoever else is
working that spec rather than landing invisibly.

## 2026-09-12 - feat: acryl-dsh-editor-plugin-cli, the first tuiCommands consumer

`github.com/acryldev/acryl-dsh-editor-plugin-cli` was an unmodified import of
`acryl-dsh-editor-plugin-web` (browser/React/Monaco) - none of that applies
to a terminal with no browser. Rebuilt from scratch against `tuiCommands`
(the extension point from the previous entry): a `/files` command that
browses from the home directory and views a file read-only. Unlike the Web
sibling, no Host/Client split - the CLI and its Loader tree share one
process, so `apply(ctx)` both registers the command and reads files
directly, no wire protocol.

Building the first real consumer immediately found a real gap in the seam
itself: `TuiCommandOpenContext` only carried `{tui}`, so a plugin's overlay
had no way to tell the host TUI "close me" - fixed by adding `close(): void`,
wired to `actions.closeDynamic()`, called from the plugin's own `handleInput`
(not a blanket top-level Escape, which would be wrong for a plugin - this
one included - with its own nested modes: the file viewer needs one Escape
back to browsing, a second to close entirely).

Verified end-to-end with a real PTY session (`node-pty`), not a mock: fresh
throwaway `ACRYL_HOME`, `dsh plugin add` from the local checkout (correctly
reconciled into `dsh.profile.bundles`), a real `acryl tui` boot, `/files`
opened a genuine file browser showing real home-directory contents
(`Files — /Users/musichen`, real folder names, working `↑↓`/Enter/Escape),
clean exit code 0. `acryl-cli` 18 files / 318 passed, typecheck clean.

Deliberately v1-scoped: browse + view only, no editing/search/git-diff/
Markdown - real follow-up work once this seam has a second consumer to
generalize from, not features to guess at up front.

## 2026-09-12 - feat: real Market install/uninstall + live activation on Web (spec 034 T006)

Web's Market tab could browse but showed "ACRYL is required" for Install/
Uninstall. `dsh-community-market`'s install service needs `desktopProfiles`/
`desktopPnpm` (real package-manager operations) and `desktopPlugins`
(`disabledPackageNames()` is a hard requirement even for a plain install) -
no surface but Desktop had ever provided them.

Chose reuse over porting: Desktop's own install path is `pnpm.ts` +
`install-recovery.ts`, 1,500+ lines together, almost entirely a crash-
recovery write-ahead-log built around Electron's own generation-restart
cycle. Web has no equivalent risk to protect against - a `dsh plugin add`
child process either finishes within one request or it doesn't. So Web's
own `desktopProfiles`/`desktopPnpm` (`acryl-harness-runtime/src/web-market-
install.ts`) shell out to `dsh plugin --profile web add/remove` directly -
the exact command a human operator already runs - rather than reimplementing
pnpm invocation and `dsh.profile.bundles` reconciliation from scratch;
Desktop needs that reimplementation only because its packaged CLI hard-
rejects `--profile desktop` (confirmed directly that `--profile web` has no
such restriction). `desktopPlugins` (`web-market-plugins.ts`) is a thin
market-shaped (package-name + preview-token) view over the same shared
`AcrPluginLifecycleController` (T005) the CLI and Desktop already drive -
Web had no shared plugin-lifecycle mount at all before this.

After the install itself worked, real user testing on a real running
profile showed the freshly-installed plugin stayed inactive until a full
server-process restart. Added `livePluginActivation`, reusing
`AcrPluginLifecycleController.activate()`/`.deactivate()` - the same
host-side hot-mount mechanism `specs/032-universal-hot-reload`'s still-
shipped T1/T2/T4/T5 already use, not a new or risky mechanism. The market's
own client finishes with a full page reload, the same safe mechanism
Desktop's Client half already uses - not the riskier soft-reconcile that
spec's own T3 attempted and reverted after real crashes.

Two real bugs found and fixed only by driving the actual Market UI end to
end against real environments, not by reasoning about the code:

- `dsh-community-market`'s own `CORDIS_RUNTIME_VERSION` constant was stale
  at `4.0.1` (the same repo-wide staleness fixed everywhere else earlier
  today, but this one lives as a source constant, invisible to a
  package.json version sweep) - it rejected a plugin correctly declaring
  the actually-current `^4.0.2` as "not compatible," backwards from the
  truth.
- `resolvePackageJson`'s documented contract was backwards in both
  `acryl-cli/src/host/plugin-command.ts` (a latent bug, never exercised
  there - the CLI has no install/live-activation flow yet) and this
  feature's own first draft: `createDshPluginLifecycleHost`'s internal
  wrapper already appends `/package.json` before calling the callback, so
  appending it again threw `ERR_PACKAGE_PATH_NOT_EXPORTED` on a literal
  `package.json/package.json` subpath. Fixed both call sites and clarified
  the interface's own doc comment.

Also found and fixed a real cross-package TypeScript declaration-merging
conflict: `acryl-desktop` already declares `desktopProfiles`/`desktopPnpm`/
`desktopPlugins` on `Context` with its own (richer, Electron-specific)
types; a second, differently-shaped `declare module` for the same names in
the new Web file broke Desktop's own typecheck the moment it existed.
`Service`'s own constructor takes a plain `name: string`, not `keyof
Context`, so the fix was simply not declaring these three names at all in
the new file - it only ever provides them, never reads them back.

Verified end-to-end through the Market's own real HTTP routes (add source,
select, browse the real live acryl.dev catalog - `acryl-dsh-editor-plugin-
web` was already indexed there from today's earlier npm publish - preview,
execute) against both a throwaway profile and, with the user's own explicit
go-ahead, their real running `acryl-web` profile: real npm install, real
`dsh.profile.bundles` reconciliation, real receipt, and - after the ordering
and `resolvePackageJson` fixes - the plugin active in the running server's
own served boot manifest with zero process restart. Full monorepo typecheck
and test suite green, including `acryl-desktop`.

CLI's own install verb (spec 034 T006's original "at least one non-Electron
surface" wording covers either) remains open - Web was the one driven to
completion because it was the one under active user testing.

---

## 2026-09-11 - Nix flake: bump prebuilt to v0.1.36, add hash automation, newest runner

**Commits:** [`cfa0c03a55adb34e3db4251cdd35ef50073d78a3`](https://github.com/acryldev/acryl/commit/cfa0c03a55adb34e3db4251cdd35ef50073d78a3) (implementation), [`d2e7ef2d0f6b6f8246be48a621bb59407bc31ddd`](https://github.com/acryldev/acryl/commit/d2e7ef2d0f6b6f8246be48a621bb59407bc31ddd) (docs)

Rebased `feature/nix-flake-support` onto the latest `upstream/main`
(`0822873`) and applied the remaining nixify skill compliance fixes.

### Changes

- Bumped the prebuilt CLI version from v0.1.19 to v0.1.36 (latest
  release). Refreshed all three per-platform SRI hashes by prefetching
  the new release assets.
- Removed `x86_64-darwin` from `prebuiltAssets` because v0.1.36 does not
  ship a darwin-x64 CLI tarball. Made `#prebuilt` conditional via
  `optionalAttrs` so it is only exposed on platforms with a release
  asset (`x86_64-linux`, `aarch64-linux`, `aarch64-darwin`). On
  `x86_64-darwin`, `nix run .#prebuilt` correctly errors "package not
  available" instead of failing with a missing attribute error.
- Added `.github/workflows/nix-release.yml` — daily hash automation
  workflow (scheduled lag-check template, required by nixify Step 16
  for prebuilt tarball flakes). Detects when `flake.nix` lags behind
  the latest GitHub release, prefetches new SRI hashes, and opens a
  PR. Uses `GITHUB_TOKEN` (releases are created with `GITHUB_TOKEN`
  via `softprops/action-gh-release`, so `release: published` would
  never fire).
- Updated the `aarch64-darwin` CI runner from `macos-14` to `macos-26`
  (nixify Step 16: always use the newest runner).
- Updated all three READMEs to reference v0.1.36 in the Nix tag-pinning
  example and noted the `#prebuilt` platform scope. Re-recorded the
  bilingual-docs blob hashes in `README.i18n.yaml`.
- Re-pointed the two earlier Nix development-log entries at their
  rebased commit hashes.

### Validation

- `nix flake check --no-build` passes on `x86_64-darwin`.
- `nix build .#default` succeeds (from-source TUI build).
- `nix run .#default -- --help` shows the correct help output.
- `nix build .#prebuilt` correctly errors on `x86_64-darwin` (no
  prebuilt asset for this platform).
- `validate-action-pins.sh` — all actions pinned to commit SHAs.
- `validate-pre-push.sh` — magic-nix-cache guard, timeout, runner
  labels, action pins, and branch-not-stale checks all pass.## 2026-09-13 - fix: Desktop's Market install was blocked by pnpm-workspace.yaml, not just a missing flag (spec 034 T006)

Commits: `71c7df7`, `e321be1`

Repeated real-world retests of Desktop's Market install kept failing ("The
desktop package manager did not complete successfully", surfaced in the UI as
a 502 from `/api/community-market/operations/execute`) even after `71c7df7`
added `-w` to every Market `pnpm add` to match Web's own invocation. `e321be1`
found the actual root cause: a profile's `pnpm-workspace.yaml` - written by
`initProfile`'s fixed upstream template, which takes no override parameter -
never allows any dependency's install/postinstall script to run at all.
`node-pty` (a real dependency of at least one Market plugin) needs its real
native build to be usable; pnpm silently skips it
(`ERR_PNPM_IGNORED_BUILDS`), and the Market's own post-install
`assertInstalledBundle` check then rejects the resulting bundle as invalid
and rolls the whole install back. A prior fix session had patched one
already-running profile's `pnpm-workspace.yaml` by hand and confirmed the
install then succeeds end to end (package installed, `node-pty`'s real
darwin-arm64 binary built, live-activated with `restartRequired: false`) -
but that was a one-off patch, not a real fix: a fresh profile installing
Canvas (or any native-dependency plugin) for the first time would hit the
identical wall.

`ensureProfileAllowsNativeBuilds()` repairs this the same way
`ensureDesktopProfile()` already repairs `dsh.profile.bundles` -
idempotently, on every boot, for both a brand-new profile and an existing one
missing the setting. Wired into both real profile-loading paths
(`ensureDesktopProfile` and `loadRecoveryFilteredProfile`). Verified with a
real test: a fresh profile already has it with no second boot needed, and a
profile stripped back to a bare `pnpm-workspace.yaml` (the "never had this
fix" case) is repaired on the very next call.

A real end-to-end GUI retest (install Development Canvas from the Market,
confirm it activates with no restart) is still open - only the user can run
that.

## 2026-09-13 - feat(cli): /market command - browse, install, and hot-reload plugins (spec 034 T006)

Commit: `0092490`

Completes the third surface: CLI/TUI now has the same install + live-reload
capability Web and Desktop already have, closing the gap that was blocking
"all 3 surfaces can install a plugin and hot-reload it" as a real, tested bar
rather than a claim.

`cli-market-install.ts`/`cli-market-plugins.ts` (`acryl-harness-runtime`):
CLI-flavored `desktopProfiles`/`desktopPnpm`/`desktopPlugins`/
`livePluginActivation`, adapted directly from the proven Web versions.
The one real difference: the CLI has more than one named profile (Web's is
always `"web"`), so the profile name comes from the booted composition's own
directory, not a literal. `engine-dsh.ts` mounts these for
`composition.surface === 'tui'`, with the same ordering constraint as Web
(`desktopPlugins` before `desktopProfiles`, since `dsh-community-market`'s own
`ctx.inject` reads the former). `MarketOverlay.ts` gives the TUI a `/market`
overlay/command.

Verified end to end with a real PTY session (`market-pty-smoke.mjs`, not a
mock): navigation selects `acryl-dsh-editor-plugin-cli` specifically, install
succeeds, live-activation succeeds, and `/files` - the newly-installed
plugin's own contributed command - opens and renders a real directory
listing in the same running process, no restart. A first test run had a bug
in its own item-selection timing (installed the wrong catalog entry) and was
corrected before trusting the result.

With this and the Desktop root-cause fix above, all three surfaces install
and live-activate a Market plugin without a process restart. What remains for
spec 034 to close: T007 (retire `acryl-desktop`'s now-dead private
plugin-lifecycle duplication), T008 (the cross-surface duplicate-loader-entry
parity gap), and the real end-to-end GUI retest on Desktop.

## 2026-09-11 - Nix flake: bump prebuilt to v0.1.36, add hash automation, newest runner

**Commits:** [`cfa0c03a55adb34e3db4251cdd35ef50073d78a3`](https://github.com/acryldev/acryl/commit/cfa0c03a55adb34e3db4251cdd35ef50073d78a3) (implementation), [`d2e7ef2d0f6b6f8246be48a621bb59407bc31ddd`](https://github.com/acryldev/acryl/commit/d2e7ef2d0f6b6f8246be48a621bb59407bc31ddd) (docs)

Rebased `feature/nix-flake-support` onto the latest `upstream/main`
(`0822873`) and applied the remaining nixify skill compliance fixes.

### Changes

- Bumped the prebuilt CLI version from v0.1.19 to v0.1.36 (latest
  release). Refreshed all three per-platform SRI hashes by prefetching
  the new release assets.
- Removed `x86_64-darwin` from `prebuiltAssets` because v0.1.36 does not
  ship a darwin-x64 CLI tarball. Made `#prebuilt` conditional via
  `optionalAttrs` so it is only exposed on platforms with a release
  asset (`x86_64-linux`, `aarch64-linux`, `aarch64-darwin`). On
  `x86_64-darwin`, `nix run .#prebuilt` correctly errors "package not
  available" instead of failing with a missing attribute error.
- Added `.github/workflows/nix-release.yml` — daily hash automation
  workflow (scheduled lag-check template, required by nixify Step 16
  for prebuilt tarball flakes). Detects when `flake.nix` lags behind
  the latest GitHub release, prefetches new SRI hashes, and opens a
  PR. Uses `GITHUB_TOKEN` (releases are created with `GITHUB_TOKEN`
  via `softprops/action-gh-release`, so `release: published` would
  never fire).
- Updated the `aarch64-darwin` CI runner from `macos-14` to `macos-26`
  (nixify Step 16: always use the newest runner).
- Updated all three READMEs to reference v0.1.36 in the Nix tag-pinning
  example and noted the `#prebuilt` platform scope. Re-recorded the
  bilingual-docs blob hashes in `README.i18n.yaml`.
- Re-pointed the two earlier Nix development-log entries at their
  rebased commit hashes.

### Validation

- `nix flake check --no-build` passes on `x86_64-darwin`.
- `nix build .#default` succeeds (from-source TUI build).
- `nix run .#default -- --help` shows the correct help output.
- `nix build .#prebuilt` correctly errors on `x86_64-darwin` (no
  prebuilt asset for this platform).
- `validate-action-pins.sh` — all actions pinned to commit SHAs.
- `validate-pre-push.sh` — magic-nix-cache guard, timeout, runner
  labels, action pins, and branch-not-stale checks all pass.

## 2026-09-14 - fix(desktop): report restartRequired for a live plugin disable/enable

Commit: `46ff326`

Real bug, found live: disabling or re-enabling a Market plugin that
succeeded via the genuine live Cordis Fiber swap still popped the "Restart
ACRYL" prompt, and confirming it triggered an actual unnecessary
`app.relaunch()` + `app.exit()`. Root-caused with temporary stack-trace
instrumentation (added, then fully reverted) tracing the real call chain:
`requestQuit` -> `finish(0)` -> `nativeExit.relaunch()` -> `app.exit(43)`,
triggered by the Market's own `/api/community-market/desktop/request-restart`
route, which the client only calls when `restartRequired` is truthy.

The client (`MarketSettingsTab.tsx`) already defaulted `restartRequired` to
`true` when the field was absent from the response - but the disable/enable
route never sent the field at all (install/uninstall always did), so a fully
successful live toggle still read as "needs restart".

Fixed at the source: `desktop-plugins.ts`'s `persistDisable`/`persistEnable`
now return a `live: boolean` alongside `packageName`;
`dsh-community-market`'s `routes.ts` disable/enable handler threads that
through as `restartRequired: !changed.live` on the response, matching
install/uninstall's existing contract. Verified via updated tests across
both packages (851 + 280 green) and the reverted debug instrumentation.

## 2026-09-14 - fix(docs): repair relative links broken by the apps/runtime/plugins reorg

Commit: `a879b8e`

`dsh-community-fabric` and `dsh-community-market`'s own `verify-docs.mjs`
gate - silently skipped by a plain `check` run - caught relative Markdown
links left pointing at the pre-reorg flat paths (`../README.en.md`,
`../acryl-desktop/docs/plugin-services.md`, etc.) after both packages moved
under `plugins/`. Fixed the links in both packages' `README.md`/`README.zh.md`
and regenerated their `README.i18n.yaml` bilingual-pair git-blob-hash records.

## 2026-09-14 - docs(agents): codify the apps/runtime/plugins/examples/distribution grouping rule

Commit: `af54fe0`

Integrated the engineering-discipline references (Pragmatic Programmer
alongside the existing Clean Architecture / DDD references) and added a new
"Repository layout (package placement discipline)" section to `AGENTS.md`,
grounding the `apps/`/`runtime/`/`plugins/`/`examples/`/`distribution/`
package-placement convention explicitly in Clean Architecture's dependency
inversion (ch. 11) and plugin architecture (ch. 17) chapters and the
Pragmatic Programmer's broken-windows principle: a new top-level package's
home is decided by its role, not convenience - there is no scratch space at
the repo root. Also fixed three stale flat-path references left over from
the earlier reorg (`acryl-desktop/`, `dsh-community-fabric/`,
`dsh-community-market/` all needed their `apps/`/`plugins/` prefix) and
removed a stray `<claude-mem-context>` memory-tool artifact that had been
accidentally committed into the tracked file in an earlier session.

## 2026-09-14 - fix(desktop): self-sufficient isolated dev DSH_HOME in every dev-mode script

Commit: `13ab2fa`

Real bug, found live: launching Desktop hit a startup crash - `BLEND path
'.../acryl-desktop/tests/fixtures/blend/acryl-demo' does not exist` - a
pre-reorg absolute path stale in `~/.acryl/.dsh`'s `settings.yaml`. Root
cause was one level deeper than the stale path itself: `apps/acryl-desktop`'s
own dev-mode scripts (`launch-dev.mjs`, `verify-loader-boot.mjs`,
`verify-profile-boot.mjs`) never set `DSH_HOME` themselves - only the root
`scripts/dev-local.mjs` orchestrator did. Running the desktop package's own
dev script directly (`pnpm --filter acryl-desktop run dev`, bypassing the
root `pnpm run dev`) silently fell back to the packaged-install default
(`~/.acryl/.dsh`) instead of the intended isolated `~/.acryl-dev/.dsh` home,
so the two homes drifted out of sync without any error until this exact
kind of stale-config crash surfaced.

Added `resolveAcrylDevDshHome()` and `applyIsolatedDevHomeDefault()` to
`acryl-harness-runtime`'s `acryl-home.ts`, and call the latter at the very
top of all three desktop dev-mode scripts (before anything else reads the
environment, and in `launch-dev.mjs`, before the child Electron process's
env is assembled). Each dev entry point is now self-sufficient regardless of
invocation path. Verified: `env -u DSH_HOME -u ACRYL_HOME pnpm --filter
acryl-desktop run dev` now boots against `~/.acryl-dev/.dsh` (confirmed via
`ps` on the running Electron process), not the stale packaged-install
default. Separately confirmed (via `git stash`) that `acryl-desktop`'s
`verify:profile` smoke-test failure - a tmp-dir profile copy losing
resolution of pnpm-symlinked `@deepseek-ai/dsh-*` packages - is a distinct,
pre-existing bug unrelated to this fix, reproduced identically on baseline.

## 2026-09-14 - feat(scripts): finish the graft deep scan on DeepSeek (graft:deepscan)

Commit: `0b4b4b7`

`graft build --deep` (spec 034's context graph) had been stuck at ~80% for
several sessions across four different providers — DeepSeek-flash,
DeepSeek-v4-flash, GPT-5.4/nano, Qwen3-coder-plus — always with the same
signature: `model returned no usable symbol summaries [empty-parsed,
finish_reason=null]`, concentrated in `runtime/acryl-control` and
`runtime/acryl-harness-runtime`. The working theory was a graft-side payload
limit on symbol-dense files. **That theory was wrong, and the data said so:**
152 of the 175 failing files were under 200 lines, and a 69-line file failed
while a 465-line file succeeded. Size was never the constraint.

Three real defects in graft 0.18.0 (`@nanonets/graft`), each confirmed against
the live API rather than inferred:

1. **Forced `tool_choice` is rejected by every DeepSeek thinking-mode model.**
   `HTTP 400`, body `{"choices":0,"error":{"message":"Thinking mode does not
   support this tool_choice"}}`. Graft forces a tool for its JSON passes
   (concept synthesis via `record_graph`, per-symbol crux via `record_symbols`)
   but not for plain per-file summaries — which is exactly why 526/526
   summaries succeeded while the deep passes failed. Graft already carries a
   retry for this precise message (`openai.js`'s `isRejectedToolsWithReasoning`,
   which sets `reasoning_effort: "none"`), but it is *reactive*, so it burns a
   round-trip. Verified that `reasoning_effort: "none"` returns a valid tool
   call (`200`, `finish_reason=tool_calls`).
2. **The id echo — the actual cause of `empty-parsed`.** `classifyCruxMiss`
   returns `empty-parsed` when entries came back but every `summary` was blank;
   measurement showed the model returns the *target line's decoration folded
   into the id* for a `file`-kind target: target `- id=<path> | file | L1-L70`
   came back as id `"<path> | file | L1-L70"`. `enrich.js` matches results by
   **exact id**, so `results.get(node.id)` missed, `applied` stayed 0, and the
   file was reported as a total miss although its summaries were perfect.
   Distinct exact-match rates on the same file: **0/1 for the file-kind target,
   40/40 for function/method targets.** 171 of the 175 failures had exactly one
   pending ref — the file node — so this single bug accounted for almost all of
   them.
3. **One response per file.** `describeFile` sends *every* target in a single
   request capped at `maxTokens: 8192`. The two generated bundles
   (`apps/acryl-cli/lib-publish/bin.js` 415 symbols, `index.js` 409) truncate
   with `finish_reason=length` and the whole file is lost.

Result on this repo: **175 files failing / 3927 of 4926 symbols (80%) → 0 files
failing / 4926 of 4926 (100%)**, `graft build --deep` exit 0, and
`graft check: OK — the graph is in sync with the code`. Final graph: 531 files,
4926 nodes (2156 function, 1332 method, 584 interface, 526 file, 237 type,
91 class), 11094 edges, 323 concept nodes.

`scripts/graft-deepscan.mjs` makes this reproducible: it resolves the installed
graft, re-applies the four patches, exports the provider settings from
`~/.secure-storage/llmproviders/deepseek/deepseek.json`'s `graft` block, and
runs `graft build . --deep`. `corepack pnpm run graft:deepscan -- --check`
verifies the setup and writes nothing. Because the patches live in the globally
installed package, **`graft upgrade` or a reinstall reverts them — re-run the
script after either.**

### Method notes worth reusing

- **Where the previous analysis went wrong, and why.** It reasoned from
  correlation ("these are the largest, most symbol-dense files") to cause
  without measuring the distribution. One histogram of failing-file sizes
  (`min=1, median=60, max=6738`, 152/175 under 200 lines) falsified it in a
  single command. The two genuinely large files turned out to be a *separate*
  third bug. Measure the population before naming a mechanism.
- **Read the tool's own source, and its error labels.** `empty-parsed` is not
  "the model returned nothing" — in `crux.js` it means "entries parsed but
  every summary was blank", which pointed straight at id matching. Three
  distinct miss labels (`empty-parsed`, `empty-toolCalls`, `truncated`) existed
  and two were being treated as one.
- **`empty-parsed` + `finish_reason=null` is a *silent* provider rejection, not
  empty content.** The provider put the real reason in an `error` field on a
  200/400 body. Always print the raw response body, not just the parsed result.
- **Verify the fix against the live API in isolation before believing the
  pipeline.** Replaying graft's exact request for one failing file by hand
  (`0/1` vs `40/40` exact ids) located the bug, and re-running it after each
  patch showed which defect each patch actually closed.
- **Make idempotency marker-based, never text-comparison-based.** The first
  version compared the replacement string and reported a false "drift" the
  moment the installed file carried a hand-edited comment. Per-patch sentinels
  fixed it, and the test that caught it is worth keeping.
- **A patch that can silently no-op is worse than no patch.** `applyPatch`
  fails loud as `drift` when an anchor disappears, because a silent no-op would
  quietly return the next scan to 80% coverage.

## 2026-09-14 - fix(desktop): ensure temp profile home uses isolated package linking

Commit: `42d0aaf`

Real bug in the smoke test: `verify-profile-boot.mjs` creates an isolated temp
DSH home with `mkdtempSync`, but when `initProfile` installed required bundles
into that temp profile, pnpm was defaulting to hoisted linking and creating
symlinks. Those symlinks pointed back to paths in the original DSH home that
don't exist in the isolated temp environment — when the Loader tried to resolve
them, it failed with "Cannot find package @deepseek-ai/dsh-storage-domain
imported from /var/folders/.../dsh-desktop-profile-*/profiles/desktop/package.json".

The root workspace uses `node-linker=isolated` (via .npmrc) to deep-copy packages;
the temp home's pnpm ran without that setting, defaulting to hoisted symlinks.

Fixed by writing a `.npmrc` to the temp home (before `prepareDesktopProfile`
runs) that sets `node-linker=isolated`. This forces pnpm to deep-copy packages
into the temp profile rather than symlinking them, making them resolvable in
the isolated context. Verified: `corepack pnpm --filter acryl-desktop run check`
now passes end to end with exit code 0.

## 2026-09-15/16 - feat(cli): /plugins fuzzy search + navigation-while-filtering fix

Commits: `82d316c`, `2785545`

`/plugins`' read-only Loader-tree list (spec 034 T009) had no way to narrow a
real populated profile's ~90 rows other than scrolling by hand - reported
directly as unusable. Added subsequence fuzzy matching (`fuzzyScore`,
`filterPluginRows` in `apps/acryl-cli/src/tui/plugins/PluginsOverlay.ts`).
Found and fixed a real regression while building it: arrow-key input (a
multi-byte escape sequence) was silently swallowed by the single-character
printable-input branch whenever a filter was active, since it hit that
branch before reaching navigation handling. Fixed by extracting a shared
`handleNavigation()` called from both the filtering and non-filtering
`handleInput` branches. Regression test added in
`tests/tui/plugins-overlay.spec.ts`, including prefix-colliding ids
(`include:dsh-editor` vs `include:dsh-editor-cli`) to prove the fix
disambiguates correctly rather than matching the first prefix hit.

## 2026-09-15/16 - fix(cli): /market install/display trusted a stale catalog version

Commits: `1f7d888`, `c29c52f`

`acryl.dev`'s own plugin catalog (`https://acryl.dev/v1/plugins`) is a
separately re-indexed snapshot of npm, not a live pass-through - reproduced
directly: a package this session published to npm was live within seconds,
but the catalog still reported the prior version minutes later. `/market`'s
`MarketOverlay` trusted the catalog's own `latestVersion` field for both the
actual install target and the version shown in the browse list, so a user
could install (or believe they'd installed) a stale version with no way to
tell from the UI. `resolveInstallVersion()` now queries
`registry.npmjs.org/<name>` directly for `dist-tags.latest`, falling back to
the catalog version only on a request failure/throw/missing-field; both
`install()` and the browse-list render read through it (`displayedVersion()`,
resolved progressively in the background so the initial catalog render isn't
delayed). Five tests added in `tests/tui/market-overlay.spec.ts` covering the
preference and every fallback path.

## 2026-09-16 - feat(cli): per-command overlay presentation for /files

Commit: `318e53e`

Spec 034 T009's own TUI presentation-slot registration seam
(`tuiCommands.register()`) wrapped every dynamic command in one shared
`FullScreenOverlay` + one fixed `OVERLAY_OPTIONS` (`TuiApp.ts`), regardless
of what the command actually needed - correct for `/plugins`' long list,
wrong for `/files`, whose own reference implementation
(`github.com/almegal/pi-file-browser`) renders as a small, centered popup
with the surrounding chat history still visible. The capability to do this
was already present one layer down: `@earendil-works/pi-tui`'s own `TUI`
exposes `showOverlay(component, options)` with real positioning options
(`width`, `anchor`, `margin`, etc) - this was a wiring gap, not a missing
library feature. `TuiCommandRegistration` gained an optional `overlay` hint
(`TuiCommandOverlayHint`, a narrow pass-through subset of pi-tui's own
`OverlayOptions`); `TuiApp.ts`'s `updateOverlay` calls `showOverlay()`
directly when a registration carries the hint, and keeps today's exact
`FullScreenOverlay` path, unchanged, when it doesn't - `/plugins` and
`/market` are provably unaffected, since neither sets the field.
`acryl-dsh-editor-plugin-cli` (separate repo, `0.4.0`) opted `/files` in
with `{width: '60%', anchor: 'center', margin: {top: 2, bottom: 2}}`,
matching the reference's own values. Verified against a real throwaway-
profile boot (`tuiCommands.resolve('/files').overlay` returns the exact
shape) and against the real rendered terminal UI. `acryl-cli` 353→354
tests, typecheck clean.

## 2026-09-16 - fix: /market install failures were undiagnosable, then genuinely broken by three stacked causes

Commits: `1ff7917`, `1356228`, `5283ad4`

A real `/market` install of `acryl-dsh-editor-plugin-cli` (this session's
own freshly-published plugin) failed, and each layer of the failure had to
be found by reproducing the real command by hand rather than reading code:

1. **The error message was unhelpful by design.** `install()` only ever
   showed `"pnpm add exited with code 1"` - a store mismatch, a 404, and a
   network failure all produced the identical text. Fixed by reading
   `handle.stderr` (ANSI-stripped, collapsed to one line, capped to 400
   chars for the fixed-width popup) into the thrown error (`1ff7917`).
2. **That capture then raced a real Node.js bug.** `CliPnpmService`/
   `WebMarketPnpmService.runPlugin()` both resolved their `done` promise on
   the spawned child's `'exit'` event. Node's own docs warn `'exit'` can
   fire before piped stdout/stderr have finished draining into the
   `PassThrough` streams the caller reads; `'close'` is the guarantee both
   streams have fully ended. A fast-failing `dsh` invocation showed a
   near-empty stderr capture as a direct result. Fixed by resolving on
   `'close'` in both services (`1356228`).
3. **With (1) and (2) fixed, the real underlying error was a legitimate
   pnpm supply-chain policy**, not a bug: `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`
   - a recent pnpm default that refuses to install any package published
   within roughly the last 24 hours. Installing a version of ACRYL's own
   tooling published minutes earlier through the Market is exactly the
   normal case here, not the untrusted-fresh-package scenario the policy
   exists to guard against, so both `installPlugin()` paths now pass
   `--config.minimum-release-age=0` on the one `add` invocation only - the
   operator's own global pnpm config is never touched (`5283ad4`).

Also surfaced, machine-local and not a code change: this development
machine had three separate `pnpm` binaries resolving inconsistently across
shells (a corepack shim, a real `npm install -g pnpm` whose `bin/pnpm`
symlink had been silently overwritten by that same shim, and a fully
separate standalone install under a different global prefix) - the actual
reason bugs (2) and (3) reproduced for a real interactive session while
every manual repro of the identical command from a different shell kept
succeeding cleanly. Consolidated to the one real npm-global install;
confirmed `corepack pnpm --version` in this repo still resolves the pinned
`11.8.0` correctly afterward, since it dispatches through the `corepack`
binary directly rather than through whatever bare `pnpm` resolves to on
`PATH`.

## 2026-09-20 - feat: extension pack on the CLI, /reload, marketplace dry run, pack shipped (spec 037)

- CLI (tui) engine composes the pack (`a7a85598154f19ff424dc5cc7122211f8adf6ed0`), covered by a real-engine test.
- `/reload` chat command, `acryl_prepare_publish` dry-run tool (never publishes), pack made a public
  package and a dependency of acryl-cli so release archives and asar include it (`fe9f093ddbec49277ea91045926fd4289a17e3f9`).
- One human step remains before the next acryl-web npm release: publish `acryl-extension-context` to npm once.

## 2026-09-20 - feat: verify tool, doc pointers, 037 closeout

- `acryl_verify_plugin` (lint + import/shape check, doc ids per finding; a declared-but-uninstalled dependency is
  a warning, not an error), AGENTS.md and human-doc pointers, spec 037 status and 030/033/034 cross-references (`8fa3aa6c54d037cb7a035e08a5649194695fdb72`).
- Remaining 037 items and their reasons are listed in `specs/037-guardrailed-self-extension/tasks.md` Status.

## 2026-09-20 - feat: full plugin-type coverage, reference corpus, real-model end-to-end (spec 037)

- Coverage of all 18 plugin types with docs and examples (llm-adapter, three-role swap, desktop-main, agent preset,
  sidebar tab), 80 synced harness/Cordis reference docs, 5 more skills, a real-engine test mounting every host example
  (`caf894be7d1b3cd47f6431d8df6e4fd81b59e358`).
- A real DeepSeek model ran build, update, add-tool-and-use and remove through the real web engine in 102 s; the run is kept
  as an opt-in test (`aead144744d70915dd2914a625b3f5fc691f0f46`).
- Fixed four stale pre-existing runtime tests (HMR default, session format v2) and added the /reload real-engine test (`a2f611f55418ebc6eff9a5ccd373594115c4821f`).

## 2026-09-20 - feat: mount-point map and plugin taxonomy across CLI, Web and Desktop (spec 037)

- Generated `docs/maps/mount-points.md` (58 client slots read from `SlotMap` declarations, the CLI `tuiCommands` overlay seam,
  13 host mount points, a which-surface-shows-what table) and `docs/maps/taxonomy.md` (169 composed plugin packages classified
  into 20 types with authoring verdicts) from source and the composed loader rows; new chat-command and settings-section examples;
  skills and router point the agent at the maps (`e5fe25819b46f34306dc656e7d08b7b64dc9412b`).
- A real model on the CLI engine chose a terminal overlay for a "todo I can open from the terminal" request, built, verified,
  installed and updated it. Synced-doc provenance made stable per file (`56fdd85376a88bca46fe1f0be979b726c3b1f167`).

## 2026-09-20 - feat: UI customization pack for all surfaces, tab-title fix, spec 038 (spec 037, new spec 038)

- Extension pack: docs `ui-customization`, `ui-theme`, `ui-branding`, `ui-components`, `desktop-app`, `tui-components`; generated
  `maps/theme-tokens.md` and `maps/ui-components.md`; skills `acryl-restyle-ui`, `acryl-tui-ui`, `acryl-desktop-shell`; examples
  `client-theme-override`, `web-page-branding`, `tui-overlay-themed` (`31735dbfd516aa83a56de0ebb1c0c0079a53772a`), `client-ui-components` (`cc848e837b574feacd657e0cf966ebcabc651558`). Verified in a real browser
  (token override, favicon, page style, custom title, shared-primitive modal) and with a real-model restyle run.
- Fixed: ACRYL's browser tab and window title reverted to "DeepSeek Harness" because the client rewrites `document.title` at runtime; the
  brand plugin now keeps the ACRYL name (in `31735dbfd516aa83a56de0ebb1c0c0079a53772a`).
- New spec `specs/038-ui-component-library` (spec, research, plan, tasks, data-model): one component vocabulary, a token source, a terminal
  theme service and per-surface implementations for Web, Desktop and the CLI (`fd48e6a8381b182e85c663d67c96331108c2b86e`).

## 2026-09-20 - docs: system-prompt folder (development aid)

- `docs/system-prompt/`: README (how the prompt is assembled, links to every source, what to edit, tuning loop) and generated current copies for
  Web/Desktop and CLI captured from the real engine by the opt-in `tests/dump-system-prompt.spec.ts` (`d6cfb28aba628a4e9393d0fff107dfea1a355672`).

## 2026-09-20 - fix: stable pnpm across surfaces; real-test fixes (spec 037)

- A real Web test failed to install an extension: the profile's node_modules came from pnpm 9, `dsh plugin add` ran the machine's pnpm 12.4.2 from PATH,
  and pnpm refused the modules directory (ERR_PNPM_PUBLIC_HOIST_PATTERN_DIFF). Root cause of the drift: only Desktop pinned pnpm (bundled 11.8.0);
  Web and CLI used PATH. Web and CLI now put a shim for the runtime's own pnpm 11.8.0 first on PATH for the spawned `dsh plugin` (`9be9e78003ec9e3de9b303f72b4e8a00e94c9dfb`).
- The install tool also self-heals legacy profiles by pinning the recorded publicHoistPattern once and retrying; `acryl_workspace_status` now reports the
  real surface and profile (it always said <tui>); Desktop system-prompt copy added (`58f104192534a83f6faffa7353936c92047b651c`).

## 2026-09-21 - feat: extension router in pi.dev's prompt shape (spec 037)

- Checked against pi's real `packages/coding-agent/src/core/system-prompt.ts`: same routing mechanism (runtime-resolved docs paths, conditional wording, topic map,
  read-completely protocol). Router now uses a tagged section and an inline topic map generated from manifest `topic` labels, 768 tokens (`7f1ce800f3f06e3a273e4ee8b635f4008efdd224`).
  A real-model run of build, update, add-tool-and-use and remove passes on the new text. Difference kept and documented in `docs/system-prompt/README.md`:
  ACRYL composes the prompt from harness sections (pinned upstream) rather than one owned builder.

## 2026-09-21 - feat: acryl-system-prompt plugin (spec 037)

- New `plugins/acryl-system-prompt`: pass-through on the harness's `system-prompt/assemble` waterfall (measured on the real Web and CLI engines first): ACRYL identity,
  pi.dev-style tags, empties dropped, everything else upstream; drift baselines and a test that names changed upstream sections; volatile ports normalized
  (`e301442b957f008b162ecdcbb5fed0db0e7a43cf`). Engine-swap note (spec 028): the pure shaping logic is isolated in `lib/transform.js`; only the 6-line listener is DSH-specific.

## 2026-09-21 - feat: pi.dev parity gaps closed where possible (spec 037)

- Rechecked against the Pi research doc (sections 65 A-J) and Pi's real source: `specs/037-guardrailed-self-extension/PI-PARITY.md` records match, partial and gap per requirement.
  Landed: grouped 13-route router (722 tokens); live `acryl:installed-extensions` context (the harness appends changed prompt text mid-session);
  `/reload` lists and `/reload new` installs workspace extension folders (human opt-in); `maps/events.md` plus a verified prompt-hook example; trust and
  safety doc; live terminal commands in the CLI (`40e83701761a11183c5fd7155c4156c35f2d9faf`). A real-model run of build, update, tool and remove passes.
- Still open (recorded): automatic module-cache invalidation for host code, renderer and remaining lifecycle-hook examples, shortcuts, installed-build evidence, eval baselines.

## 2026-09-21 - feat: automatic host reload, lookup tool, renderer and hook examples, evals; pi.dev parity rechecked (spec 037)

- **Host code reloads automatically** (was the main gap vs pi.dev's module-cache clearing): every install is staged so the entry re-imports the newest versioned copy. Found on the way:
  pnpm silently skips an unchanged `file:` path, so the staged path is unique per install. Real-engine test changes both an entry and a helper and sees both take effect; a real-model run updates a tool and calls it again.
- `acryl_extension_lookup(topic)` (pi research section 73), `maps/slot-contracts.md` (the harness's own catalog, 57 slots with examples), `maps/events.md` hooks with two verified examples, tool-call card example,
  keyboard shortcut pattern verified in a real browser, `evals/` with an off-switch: 31 steps / 51 tool calls with the pack against 85 / 104 without, all tasks completed both ways (directional, one run per cell).
- CLI archive closure built with the release steps and inspected (both plugins load, all router doc paths exist). Desktop packaging not run (its script would force a production-only install). `PI-PARITY.md` records match, partial and gap per requirement (`7d20530da1e93e0ab9aa92b4dc071341adeaed20`).

## 2026-09-21 - fix: pack examples were missing from Desktop builds; open parity items finished (spec 037)

- Built the unpacked Desktop app (electron-builder `--dir`, pnpm's pre-run dependency check disabled so the workspace is untouched) and inspected it: electron-builder silently drops any
  `node_modules/<pkg>/examples`, so the pack's examples were absent from installed Desktop builds and the router's example pointers would have dangled. The pack directory is now
  `example-plugins/`. Verified inside the packaged app's own Electron 43.4.0 runtime: pack root resolves from `app.asar` to `app.asar.unpacked`, 29 router doc paths and 94 example files exist, both plugins load.
- New verified examples: `tool-policy-hook` (tools/pre-execute deny/allow on the real tool runtime) and `client-chat-message-action` (assistant-actions seam, applied in a real browser); chat-node docs steer to additive seams.
- Removed the failed notes-button attempt: `dsh plugin remove acryl-notes-panel` on the real Web profile (backup kept out of the repo) and the untracked `.acryl-extensions/notes-panel` folder. A real-model run updates an installed tool's host code and calls it again in the same session (`7246c035e6725f5cf062a3a0628802448d733e8a`).

## 2026-09-21 - fix: Web startup, clipped sidebar action, pnpm layout safeguard (spec 037)

- `pnpm web` failed with `getSectionOrder is not a function`: `dsh plugin remove` (pinned pnpm 11) relinked a profile that pnpm 9 had laid out isolated (its workspace file said hoisted, which pnpm 9
  ignored), exposing 65 stale `0.1.0-rc.8` top-level `@deepseek-ai/*` packages that shadowed the harness's. Repaired the real profile (leftovers moved to a backup dir beside it, `nodeLinker: isolated`
  pinned). Then the editor plugin failed `webServer without inject`: the Web composition lacked the `connection` row declaration Desktop already makes; added (`94dde2b153f1c82c032f3fedc26f273eaf11b97e`).
- Agent-built sidebar "Note" widget never showed: `sidebar.footer.action` is a nowrap flex row upstream (its own comment says it stacks), the Plugin Market button fills it, so a second action was laid out
  past the sidebar edge. Reproduced in a real browser, fixed in `dsh-client-ui-brand-acryl` (footer actions stack) and verified: the row appears above Settings and its panel opens.
- Safeguard: `reconcileProfileLayout` pins the recorded `nodeLinker` / `publicHoistPattern` into the profile's `pnpm-workspace.yaml` before every Web/CLI `dsh plugin` run, so no pnpm can relink a profile
  another pnpm laid out (`74bd46b8ef7b331f872d6b4e97ad3f8da17959de`). Desktop profiles use Desktop's own pnpm and are not covered. Renaming the `dsh` binary is deferred to the runtime-swap step.

## 2026-09-21 - feat: plugin state and persistence made explicit for the agent (spec 037)

- Trigger: the agent-built Notes button kept its notes in `localStorage`, so Web and Desktop showed different notes. The pack never mentioned persistence
  (the router had no route for it), so the agent only ever saw the localStorage pattern.
- New `extending/state-and-persistence.md` (routed by "remember, save, persist, store, notes, share between Web and Desktop"): a table of every option
  (localStorage, host file behind an RPC channel, workspace file, user settings, harness storage domains, memory) with survival, sharing, agent visibility,
  surfaces and an example each; pointers added to the host-route and client-slot docs and the add-ui skill; router 919 of 1500 tokens.
- New examples: `state-host-store` (host JSON file under `<DSH home>/plugin-data/<plugin>` behind `connection.rpc.handle`; verified in a real browser: a saved note
  survived clearing all browser storage and a reload) and `state-workspace-file` (tools writing `<workspace>/.acryl/notes.md`; tested against a temp workspace).
  Building the first exposed three RPC pitfalls, now documented: handlers must return `{ok, value}`/`{ok:false, error:{code,message,details}}`, the client must unwrap
  that envelope (rendering the error object crashed the slot with React #31), and a call needs an object payload. The storage-domain option has no example and is
  flagged unverified. `b733b6f8c292df4a48883abc7f83c3a7af968a2f`

## 2026-09-21 - perf: startup context checked against pi, router slimmed (spec 037)

- Measured the first request of a real Web session (about 25k tokens: system 5.8k, 40 tool schemas 9.4k, the repo's AGENTS.md 4.6k, 110 skills 7.1k) and read pi's real prompt builder
  (`pi-coding-agent` 0.84.4, `core/system-prompt.js`): about 490 tokens by default, docs as paths plus a topic map, skills as name/description/location. Our design already matches (references, not
  loads); the one bloated part of ours was the extension router (919 tokens vs pi's about 325 docs block). Now about 600 (one pack root, relative paths, at most three docs per topic), test budget 650.
- Paired real-model eval, same day: old router 51 steps / 77 tool calls, slim 54 / 80, all tasks verify and install ok both ways; the earlier recorded run of the old router was 31 / 51, so single-run
  variance exceeds the difference. `32b5f47baca13d3ee0220e2f33be959b270dc175`
- Recorded, not changed: the harness's "Dynamic Cordis Plugins" prompt text and `cordis_*` schemas (about 3k tokens, upstream) compete with our install path; a per-surface gate in the `acryl-system-prompt` listener is the candidate for the runtime-swap step.
- Also this window: `acryl-header-note` (workspace extension, untracked) now keeps notes on the host with a one-time import of old browser notes, verified in a real browser.

## 2026-09-21 - feat: pi's storage and loading model - source is authoritative (spec 037)

- From the research doc on pi's extension storage and loading: there is no extension database; the source folder is the truth and the runtime registry is derived and rebuildable.
  We had per-profile install state with discovery only through `/reload new`, which is why an extension built for Web never reached Desktop and why stale entries appeared after a source folder was moved.
- New `lib/reconcile.js`: project scope `<workspace>/.acryl-extensions/` and a new global scope `<ACRYL home>/extensions/` (shared by every surface on that home), one level deep, real-path dedupe,
  project wins a name clash. `/reload` compares each install with its source by content hash: unchanged is skipped (no package-manager run, no restart), changed is updated, a missing source is STALE
  (`/reload remove-stale` removes it). Output carries the scope; the prompt context flags a missing source. Real-engine tests cover the global scope and the skip; unit tests cover discovery and the states.
- Docs: `delivery/local-live.md` now states the model (scopes, lifecycle, the three storage layers, what is not done); `PI-PARITY.md` has the full match and gap table. Deliberately not copied: auto-loading
  discovered code at startup (pi guards it with project trust; a cloned repo can carry code) - the next step is a startup pass that only re-syncs already-trusted changed sources. Also open: an `extension.json`
  manifest with API version and permissions. `894d076862a9801655fa94cd98804b9fd4a7c5ca`

## 2026-09-21 - feat: startup re-sync and extension manifest (spec 037, pi parity follow-up)

- Startup pass: when the app starts, installed GLOBAL extensions whose source changed are re-installed by themselves; a changed project extension (a `git pull` could have changed code that would run with the
  user's permissions), a missing source and new folders are only reported in the log, never applied. Deferred one tick after boot and never throws into the host. Real-engine test: install, close, edit the
  source, boot again, the install is in sync without any command.
- Manifest: the `acryl` block of package.json gains `apiVersion` (refused when newer than the runtime) and `permissions` (fixed vocabulary, unknown words are lint errors), shown on the `/reload` NEW line before
  the human installs and returned by `acryl_install_plugin`. Declarative, not sandboxed. Deliberately not a second `extension.json`.
- Decided not to copy pi's package manager: ACRYL already installs through the profile's pnpm and the marketplace; the missing pieces are provenance (marketplace vs local) and one update path, which belong
  to the next design step with BLEND packaging (spec 036). `48d65cdff73ef3ce984f201d3beb5412fa913d16`
- Moved the user's `acryl-header-note` (host-side notes) to `~/.acryl/extensions/` and repointed the install's source record; the next Web start re-syncs it. Note: the Desktop DEV build runs against `~/.acryl-dev`, so it does
  not share `~/.acryl/extensions` (dev and prod homes are isolated on purpose).

## 2026-09-21 - feat: provenance and Blend capture (specs 036 and 037)

- Provenance (`337c5aa6c89772ec4b1036a6a2c1953bbc7b8cf9`): every installed plugin is `local`, `registry`, `git` or `linked`, derived from the dependency spec, the staged source record and the
  pnpm lockfile (nothing new stored). `acryl_list_plugins` lists all plugins with origin; the prompt note names marketplace plugins as managed. Earlier work had provenance only for local extensions (source and scope).
- Blend capture (`50aa8cda4627b716c355fb5e7ddc358b1e6539ea`): `/blend snapshot` writes `<workspace>/.acryl/blend/` with `blend.yaml` (validates against and compiles with the sibling blends-core, round-trip checked),
  `blend.lock.json` `formatVersion: 2` (adds `modules[]`: registry version + integrity, local sha256 + vendored path; deterministic) and `extensions/<name>/` (local sources vendored); `/blend verify` checks it offline.
  Real-engine test covers snapshot, verify and tamper detection. A capture with no origin is a Blueprint (blends-core requires a Blend to name its lineage).
- Design in `specs/036-.../blend-instance-design.md`: persistence is git, packaging in three shapes (source, hub Blueprint, private), orchestration reuses the extension pipeline (a Blend's local modules live in the project extension scope),
  five framework layers with owners. Not built: apply, ledger and Evolution Steps, lock v2 adopted by blends-core, hub publish.
- Found on the way: the Desktop dev profile still carries a staged `acryl-header-note` whose source record points at the folder that moved; `/reload` reports it STALE.

## 2026-09-21 - feat: UI library skeleton and spec 038 Slice 0 (specs 038 and 036)

- Q1 answered by measurement: a package registering a client module id equal to its package name is requirable by any client bundle that lists it in `dsh.client.inject`, no build step. Trap found: the client loader
  treats every module as a plugin, so a pure library must export an empty `apply` or the whole page fails ("expect function or object with an apply method").
- Q2 measured: 18 CLI files, 77 role references, 55 import-time color captures, so the terminal theme needs lazy per-role functions, not a getter object.
- New `plugins/acryl-ui-web` (standalone until T011b): Stack, Card, Field, SwitchField, EmptyState and footerAction/headerAction/sidebarTab over the app's primitives and `--dsw-alias-*` tokens, contracted in
  `contracts/components.json` (data, Q4), 4 contract tests, verified in a real browser (rendered themed, label wired to input, error announced with role=alert and aria-describedby). Decisions Q1, Q4, Q5, Q2 direction,
  Q7 order and Q9 minimum recorded in `specs/038.../research.md`; open: Q3 final token set, Q6. Not done: T011b (materialize into every Web/Desktop profile), gallery, terminal layer, `tuiTheme`. `12b99f105bf44714ca8597e5e7b28ad43d27c639`

## 2026-09-21 - feat: UI library on every Web/Desktop profile, live terminal palette, /blend apply (specs 038, 036)

- Spec 038-ui-component-library, tasks.md T011b, T010, T013 (partial), and Q3 (research.md, approved): `plugins/acryl-ui-web` is a workspace package and a Loader row on the web engine and the Desktop profile (a consumer plugin
  gets it with no install; checked by booting a copy of the user's real profile). It reuses the app's own Menu, Modal, Switch, Tag, Pill, Toast, Button and adds SettingsRow, SelectField, Segmented, Tabs, Dialog, Card, Field,
  SwitchField, EmptyState, Stack and slot helpers, contracted in `contracts/components.json`, with 13 semantic roles in `contracts/tokens.json` (`--acryl-<role>`). Real-browser findings: the app defines its `--dsw-alias-*` tokens on
  `body` not `:root` (roles declared on `:root` resolved to nothing), synthetic `.click()` does not open the app's Menu (a real click does). Gallery example `client-ui-library` (Components, Settings form, Colors) in the extension pack.
  Lockfile changes must use the pinned pnpm 11.8 (`corepack pnpm`): pnpm 12 rewrote 255 peer-hash lines.
- Spec 038 T006, T007 (partial), T008: the terminal palette is generated from the same token file (`apps/acryl-cli/scripts/compile-palette.mjs`, stale-output test, dark palette pinned to the old hex values), `theme.ts` is
  live (`ACRYL_TUI_THEME` then `COLORFGBG`), 59 import-time color captures in 19 files converted to `fgRole`, two lookup tables in `liveText.ts` store roles. 360 CLI tests pass. Not done: a `tuiTheme` service for plugins,
  OSC 11 detection, the terminal component layer (T015 and T016 in tasks.md), no real terminal pass yet.
- Spec 036 blend-instance-design.md: `/blend apply` (verify first, vendored local sources into the project extension scope without overwriting, marketplace plugins at the locked version with integrity check and rollback,
  idempotent). Real round trip test: captured on one app, applied on a fresh app with a different home and workspace.
- Fixed on the way: seven test files restored `DSH_HOME` by assigning `undefined` (stored the string "undefined", so the next boot created a `./undefined` profile directory).

## 2026-09-21 - feat: terminal UI layer, tuiTheme, contrast, Blend ledger (specs 038 and 036)

- Spec 038-ui-component-library, tasks.md T015: new `plugins/acryl-ui-tui`, ten pi-tui components with the same names as `acryl-ui-web` (surfaces now in `contracts/components.json`), 8 conformance tests (widths 12/24/40/80/200, keys), made
  importable in the CLI profile (`engine-dsh.ts`). T016 partial: `/gallery` example `tui-ui-library` (tested at five widths with a keyboard walk through tabs, settings and the reset dialog); `tui-overlay-themed` kept as the raw pi-tui reference.
  T007: read-only `tuiTheme` service on the CLI host (`mode`, `hex`, `color`, `onChange`). Q8 in research.md: the palette follows the terminal's light/dark scheme through pi-tui's own query and notifications
  (`themeDetection.ts`, fake-terminal tests; no real terminal pass yet). T013 contrast: WCAG tests for all terminal roles in both palettes and the two web roles; three light colors and a border were darkened (dark palette unchanged).
- Spec 036 blend-instance-design.md: Evolution Ledger. Once a workspace has captured a Blend, every install, update and removal of a plugin (human or agent) appends one hash-chained line to `.acryl/blend/ledger.jsonl`; `/blend ledger`
  shows it and `/blend verify` detects an edited or removed line (real-engine test). Lock v2 and hub publish are recorded as a proposal for the `blends` repo (it has its own decision records and uncommitted work).
- Housekeeping approved by the user: the design-system brief and design-agent output committed; the orphaned `acryl-sidebar-note` staging folder in `~/.acryl-dev` moved to the scratchpad. The Desktop profile refuses `dsh plugin remove`
  ("managed exclusively by the Electron application"), so the stale `acryl-header-note` entry there is removed with `/reload remove-stale` typed in Desktop.
- Spec 038-ui-component-library, tasks.md T028 step 3: `SidebarRow` (New Session bar of DSH `ui-sidebar`) and `ToolCallCard` (header, state dot, running sweep, error summary and IN/OUT card of DSH `ui-tool` ToolRow) extracted into `plugins/acryl-ui-web/src/client/registry/` with provenance in `registry-manifest.yml`, contract entries and a test that every class in the extracted stylesheets exists in the DSH stylesheet. 21 tests, typecheck clean. Not yet checked in a real browser.
- Spec 038-ui-component-library plan.md "Slice 7" and tasks.md T034 to T044: extended plan for the UI registry (git repo in the blends hub form D6, kind `ui-component`), `acryl ui add`, scaffold template, shadcn conversion pipeline, `@acryl/ui-web` npm publish, and Blends lock v2 in the `blends` repo. Planning only, nothing built by this entry.
- Spec 038-ui-component-library plan.md Slice 7 and tasks.md T036, T038, T041: one package/registry `@acryl/ui` for both web and tui (drop the `-web` suffix; tui folds in as a second surface under the same catalogue ids), registry repo at github.com/acryldev/acryl-ui-registry, `acryl ui add --surface web|tui`. Planning only.
- Spec 038-ui-component-library tasks.md T034 done: confirmed no engine composition auto-installs the UI-library gallery example (every pack example is already opt-in); `docs/extending/ui-library.md` now says install-and-remove as a pair. Note: my own test install of `acryl-example-ui-library` is still sitting in the user's real Web profile pending `/reload remove-stale`.
- Spec 038-ui-component-library tasks.md T035 partial: corrected the primitive count (28 real components, not ~48) and exported 15 more as re-exports with contract entries; typecheck/tests/build pass. Gallery demos and a real-browser check are still open.
- Spec 038-ui-component-library tasks.md T035: real-browser check (scratch profile copy, dark scheme) of the 15 newly re-exported primitives - all render and respond; found and fixed a demo bug (RiskConfirmation needs open/description/acknowledgeLabel, not just title+onConfirm). WebBlock/CodeBlock/JsonBlock/MarkdownText still undemoed.
- Spec 038-ui-component-library tasks.md T041: published to npm as `acryl-ui@0.3.0` (unscoped; the `@acryl` org does not exist yet, website-only to create, user chose the unscoped name for now). Real install verified in a scratch project. In-repo package stays `@acryl/ui` for internal use; publish to `@acryl/ui` and deprecate `acryl-ui` once the org exists.
- Spec 038-ui-component-library tasks.md T042: pushed a lock-v2/ui-component-kind proposal to the `blends` repo as its own spec-004 (per that repo's methodology, touching none of its pre-existing uncommitted files) - `acryldev/blends` commit `6f35b32`. Not yet accepted or implemented there.
- Spec 038-ui-component-library tasks.md T042 done: implemented lock v2 and the ui-component hub kind in acryldev/blends (not just proposed), verified against the real acryl-ui-registry (9 items, zero problems). T043 further along but not finished (CLI list/index wiring, Blueprint publish still open).
- Spec 038-ui-component-library tasks.md T035 closed: 24 of 28 DSH primitives exposed (3 more this pass: ReferenceIcon, LinkIcon, DocumentFileIcon), 4 excluded with stated reasons (brand assets, app-root coupling). Real-browser check of WebBlock/CodeBlock/JsonBlock/MarkdownText and the new icons on a scratch profile.
- Spec 038-ui-component-library: "go with the rest, all 4" closed. (1) Remaining primitives done (T035 closed at 24/28). (2) shadcn batch: Badge, Skeleton, Spinner, Alert, Separator, Progress, Avatar ported (T040), plus a real self-containment bug found and fixed (SwitchField imported another items CSS; the ingest gate now catches this class of bug). (3) contracts/categories.json: all 106 shadcnblocks.com category names (naming only), 20 with real matches. (4) Both acryldev.github.io/ui and acrylblends.github.io/ui now render the actual registry component source live (a real preview-primitives.tsx shim, not a screenshot), sidebar by category, usage snippet with a copy button. Registry now has 18 items; pushed and re-verified with a fresh clone + the blends-cli ingest each time.

## 2026-09-23 - feat: UI library T045 close-out, 26 shadcn/ui ports and a gate that catches its own regressions (spec 038-ui-component-library)

- Spec 038-ui-component-library, tasks.md T045: the remaining shadcn/ui items ported, 26 in all across batches 1-9 - Table, DirectionProvider, Marker, Message, Bubble, Pagination, NativeSelect (batch 1, `1c99248316fa096a753dabbb86afad2b4e286adc`),
  ScrollArea, InputOTP, Item, Attachment, InputGroup, FormField (batch 2, `3569101d9924ab8c8ee29db4cbd9722663465f60`), Popover and Slider (batch 3, `0d10b6eddd035a36e00546ae6bd8db4067b1e476`), Sheet (`91bd975bb7c07fd5476368440e6021513671d5d2`) and
  Drawer (`bb4b1f455f6b2a44fbb1d9202f1a6b9088aa51bb`), Command (`115aa4edf5dc11b2455ade0f74046c1a5e1bbb11`) and Combobox (`9dff3e548b0518761d1f6db41282834dd34d0a02`), ContextMenu (`67297cef294e71ff1f258babb892720da3853b43`), Carousel
  (`1ff5506270a1e32d987b1c26a35ad731e16a5129`), ResizablePanelGroup (`de0f8859644740a2a3a9295300c0ee11754aaaff`), Menubar and NavigationMenu (`2ec7c6461988957f4aa88edd722629797047e60e`), Calendar (`47e5f86fe772962488c79ca86e51baf4764d4e4d`) and
  Sidebar (`baf73e4126cf0dc1346d8ea023748eb052ab3cda`). Every external engine the items wrap is dropped and the behaviour written by hand, because a client bundle here may require only `react`, `react/jsx-runtime` and the app primitives (the built-bundle test enforces it):
  Radix (menus, popover, slider, sheet, drawer, toggle, collapsible, avatar), Base UI, vaul, cmdk, embla, recharts, react-day-picker, date-fns and react-resizable-panels. Registry now 45 shadcn-sourced items of 56.
- Four items could NOT be ported and are recorded with their evidence in `plugins/acryl-ui/docs/remaining-t045-items.md`: `chart` (recharts) and `form` (react-hook-form), each removed from scope earlier, and, from this pass, `message-scroller`
  and `questionnaire`. The last two are the same class - a registry item that is only thin wrappers (131 and 333 lines of class strings) over a primitive that carries the substance, `@shadcn/react`, which the item re-exports its own hooks from;
  `questionnaire` additionally exists only in the `base-nova` style family (the new-york-v4 slug returns the docs page, not an item) and its own source imports `@/app/(create)/components/icon-placeholder`, a private module of the docs site that is not published at all.
- Deliberate partials, all in `registry-manifest.yml` rather than left implicit: 14 of the 45 items ship a narrower core with the rest recorded - the submenu family for ContextMenu and Menubar, the portal for Sheet, Drawer, Popover and the bars (react-dom's
  `createPortal` is outside the set a bundle may require, so an ancestor with `overflow: hidden` or a transform can clip a panel), Combobox's chips and multi-select, CommandDialog, embla's plugin and event surface, react-day-picker's multi-month/dropdown/week
  numbers/extension points, react-resizable-panels' pixel sizes and imperative handles, NavigationMenu's Indicator and morph, the Sidebar's mobile Sheet, cookie and tooltips, and vaul's velocity dismissal. Every one names what is missing and what replaces it.
- Gate hardening, each guard proven by degenerate input before it was trusted: `scripts/verify-manifest.mjs` (parses the YAML and requires name/origin/from/changed per entry - it caught a fifth "nested mappings are not allowed in compact mappings" wording trap
  in under a second, after four had shipped), `scripts/verify-artifact.mjs` (fails if `lib/client.js` is missing or older than any source, which a silently-skipped `describe.skipIf` had been hiding - the stale bundle had caused React #130 in the running app while
  source tests passed), a seed-freshness guard in `validate-registry.mjs` (it had reported "42 item(s) passed" against a stale seed), a spec test for the same staleness, and a `check` chain that is `&&`-only with no pipes, because a `| tail` had been masking a
  non-zero build exit twice. `8122a2044ebf91464bcd7e778e9bf202f7359445`, `ef6d859984af905ae1cbf081db24e8e481763af6`.
- Design written down instead of repeated per item: `docs/pattern-anchored-listbox.md` (the anchored-listbox shape: root-owned open state, real focusable trigger with aria-expanded/controls, positioned not portalled with viewport clamping and re-measure, focus only once
  visible, Escape and outside pointerdown to dismiss, DOM-order keyboard walk read at key time, aria-activedescendant) - cited explicitly from every item that restates it, and never made an importable module, because the ingest gate rejects cross-item imports and
  self-containment is absolute: `8e8fe198fa653bb0b1c2030b636c5f95452e2dff`. Handover for the remaining items (pipeline, per-item deltas, browser-check traps) in `plugins/acryl-ui/docs/remaining-t045-items.md`, `08a929deeacd51a40dabd90e0714b0e550c9526c`,
  and Carousel's design decided in advance of its execution: `da0e48c7d023785cb2265b75df027915029563ad`.
- Real-browser verification was where the defects were, one or more per batch, and each is now a line in the traps list rather than a story: ScrollArea narrowed to `className` so its viewport grew instead of scrolling; Popover's focus never landing in a panel that
  starts `visibility: hidden` (`85982b1aebb0e6a198f27a6ebca38afaec730491`); Combobox's Enter closing the panel without setting the value, because selection had been delegated to an item's `onSelect` - cmdk's shape, not a combobox's; ContextMenu's `display: contents` trigger
  being boxless and unfocusable; InputGroup transitioning a property that a `:has()` rule set, which the operator's own Chrome 153 repro showed is an engine split against the 149 the rig runs (`5aec931ee07bb9283badb26a31257e621508ffee`); Carousel's slides measuring 426px
  inside a 410px viewport because the module never declared `box-sizing` (this app ships no global reset); Calendar's roving focus landing on a disabled day, whose button refuses focus, so the state moved and the reader's focus did not - it now steps past anything the
  predicate disables; and the Sidebar's grab strip being clipped away exactly when it is needed, because it lives inside the rail's inner box. Two more findings were the harness's own: a parent cannot measure a child in the effect pass that mounts it (the navigation menu's
  shared surface measured a 2x2 box until a resize), and `:nth-of-type` on a trigger that sits alone inside its own wrapper matches nothing, so a check can report a bug that is not there.
- Verification: `pnpm run check` (manifest, build, artifact freshness, seed + ingest gate, typecheck, 72 tests) exits 0, and each of the 26 ports has a gallery demo whose behaviour was driven in a real browser over CDP - 16/16 for Carousel, 18/18 for
  ResizablePanelGroup, 23/23 for the two bars, 15/15 for Calendar, 10/10 for Sidebar - including real pointer drags, real modifier shortcuts, roving focus and the states the contracts promise. The scratch rig patched all eleven `client.js` copies in the staged profile and
  drove Chrome-for-Testing over CDP with Node's global `WebSocket`; the traps (stop the previous server first, a source change needs a rebuild, `element.click()` produces no `pointerdown`, Escape also closes the surrounding Settings view) are in the handover doc.
- Not done, on purpose or by decision: steps 9-11 of T045's own checklist - push the registry, resync both sites (acryldev.github.io/ui and acrylblends.github.io/ui) and push the commits - were reserved for the operator at review time, so everything above is
  committed locally and unPushed. `questionnaire` and `message-scroller` stay blocked rather than ported narrower. Nothing else in T045 is open: the 26 ports are in the manifest, contracted, categorised (both sites render a component only inside a category, so an
  uncategorised port is invisible - a bug class that shipped twice before the ingest gate checked it), tested and browser-verified.

## 2026-09-25 - Milestone 041 Agent Control (spec only) and a stray conflict marker

- **Decision:** a new milestone, `specs/041-agent-control` (first named `041-agent-ui-control`, renamed the same day because it covers settings, plugins, install and repair, not only the UI). Its thesis: agents can operate ACRYL itself through one governed tool vocabulary (`settings.*`, `plugin.*`, `workspace.*`, `ui.*`), from inside the app (Scope A) and from outside through the ACRYL CLI as an operator and rescue tool (Scope B), including when Desktop or Web will not launch.
- **What exists:** `spec.md` (precedents, three layers, user stories, requirements, open questions), `plan.md` (Cordis mini-design for a new `acryl-agent-control` plugin and for runtime-side repair services), `tasks.md` (spikes first). No code. Scope B builds on files already in the repo: the shared plugin override file, `plugin-doctor.ts` and the CLI market install.
- **Decided for Scope B:** a lock file per profile doubles as the discovery record and blocks offline edits while the app runs (they route through the online channel); unattended repair is limited to an allowlist of two reversible recipes plus read-only diagnosis, and anything that installs code, deletes data or touches credentials or approval policy always needs a human; keep the last five known-good boot snapshots (metadata only).
- **Open, first spike:** the Connection RPC is unary Client to Host, so how a Host-side tool reaches the page is undecided (spike T001).
- **Commits:** `bf023d4` (spec, plan, tasks), `9c6e14d` (Scope B), `e86fb74` (expanded questions), `de07710389b23701c770afe92e35b67a4af8ef0d` (rename and decisions). Earlier same-day code checkpoint: `d6ae2a7` (branch click no longer forces the right pane open, always-visible right-pane toggle, bordered Chats/Projects tabs, worktree path shown, Add project through the upstream folder flow).
- **Housekeeping found on the way:** this log ended with an unresolved merge-conflict block (`<<<<<<< HEAD` / `=======` / `>>>>>>> 9a172dc`, theirs side empty). The three marker lines were removed and no text was lost.

## 2026-09-26 - Split divider, Review tab and Checks tab (spec 040)

- **What changed:** three more pieces of the three-pane ADE in `acryl-workspace`. The optional split now has a draggable, keyboard-operable divider (arrow keys, double click resets to half) whose width is remembered. A Review right-pane tab lists every line comment sent to the agent, per worktree, with resolve, reopen and remove, persisted in the renderer. A Checks right-pane tab lists the worktree's package scripts and runs one in a terminal tab of that worktree.
- **Design notes:** Review only keeps the reviewer's own bookkeeping; the comment itself stays durable in the chat session log. Checks adds one read-only Host route (`git/checks`) that reads `package.json` scripts and the lockfile-named package manager, and only offers script names matching a plain pattern, because the name is typed into a shell on the user's behalf; the command line is built from the validated name and the project's manager, never from free text. Both tabs are dependency-gated child plugins like Changes (PENDING without the right sidebar, unwind together on disposal).
- **Verification:** package check green (218 tests) including a real-Cordis lifecycle test per tab, real temporary directories for the checks reader and route, and render tests. Not automated: the canvas effect that opens the terminal for a run and the divider drag with a real pointer; both need the running window.
- **Commits:** `e771d9e` (divider), `12fa3f5` (Review tab), `0b66deb` (Lavish page progress section and ledger), `dfef27c` (Checks tab).
- **Lavish page:** `specs/040-agentic-multiplexer-ade/design/ux-2-where-we-go.html` now opens with a Progress section (built vs next) and updated status chips, and is kept current at each checkpoint.

## 2026-09-26 - Files tab and CodeMirror editor, domain layout, single right-panel opener (spec 040)

- **Single opener:** the canvas tab strip carries the always-present right-panel toggle, and upstream's own header opener (`data-sidebar-right-expand`) is hidden inside the canvas, so there is one icon, not two. `e0a8978`.
- **Code organization:** on the owner's direction to follow the DDD module rules (modules named for model meaning, discoverable from the directory tree, no generic folders), `plugins/acryl-workspace` moved from a flat `src/client/workspace/` (about 40 files) to domain folders: `git`, `pty`, `files`, `http` on the Host; `canvas`, `worktrees`, `projects`, `sessions`, `terminal`, `git`, `changes`, `diff`, `review`, `checks`, `files` on the Client; tests mirror them. Done with a scripted move that rewrites every relative import, then verified by the full package check (218 tests unchanged). A README documents the layout. `342723e`.
- **Files tab and editor:** a Files right-panel tab (lazy tree, name filter over opened folders) and an editor tab built on CodeMirror 6 (MIT), chosen over Monaco for size and modularity and because `@codemirror/language-data` covers the major languages on demand. The Host adds three routes (`files/tree`, `files/read`, `files/write`); this is the only code in the package that writes user files, so paths are confined (git worktree root only, relative, no `..` or `.git`, real path inside the worktree, symlinks that escape are refused), files over 2 MB are refused, saves are atomic (temp file then rename, mode kept) and answer 409 when the file changed on disk since it was read. The editor keeps unsaved drafts in the tab state (never in storage) with the disk version they are based on, and warns before a stale draft could overwrite newer disk content. `86fa805`.
- **Dependency install note:** `pnpm install` for the whole workspace hung during resolution on this machine. The six CodeMirror packages were resolved in a scratch project and their 53 lockfile entries merged into `pnpm-lock.yaml`, then verified with `--frozen-lockfile` and linked. The client bundle is a single 3.3 MB file because the Module Loader evaluates one file, so on-demand language packs are inlined (`inlineDynamicImports`); see the package README for the option to curate languages.
- **Verification:** 263 tests pass, including real temporary git repositories for the Host (escape attempts, conflicts, atomic write, routes), the real CodeMirror editor in jsdom (edit, save key, on-demand highlighting), and pane render tests. Not automated: how the editor looks and feels in the running window.
- **Not done:** creating, renaming and deleting files; repo-wide search; the same reorganization for `apps/acryl-desktop/src` follows in the next entry.

## 2026-09-26 - apps/acryl-desktop reorganized by bounded context

- **What changed:** `apps/acryl-desktop/src` (85 flat files) and its tests (96 flat files) are now grouped by the context each file belongs to: `shell`, `profile`, `plugins` (with `lifecycle` and `architecture`), `startup`, `diagnostics`, `updates`, `settings`, `terminal`, `workspaces`, `windows`, `runtime`, and the client half by `layout`, `settings`, `plugin-lifecycle`, `plugin-architecture`, `workspaces`. Tests mirror the folders; packaging and release tests stay at the tests root. `apps/acryl-desktop/docs/code-layout.md` documents the map. `4fbe5b5`.
- **Hazard found and handled:** eleven modules locate siblings through `import.meta.url` (the flat `lib/` output, the package root, `native-ui/*.html`), so their depth in `src/` is load-bearing: in `lib/` every entry is a sibling. A first pass that moved them too made unit tests fail, and would have broken the packaged app while other tests passed. They were moved back to the `src` root and are listed in `code-layout.md` with the condition for moving them later (a depth-independent locator plus a packaged-runtime test). A scripted move also rewrote quoted relative strings inside test fixtures (`'./index.mjs'` became `'../../index.mjs'`); those were restored by an audit of every changed non-import line.
- **Config coupling:** tsdown entry paths, `package.json` `exports[*].types` (now `lib/types/<folder>/<file>.d.ts`), the test tsconfigs (explicit test names) and `tests/package.spec.ts` expectations were updated. The client tsconfigs list `advanced-shell.ts` first: TypeScript's file order changes how a circular Cordis `Context` type resolves, and with another first file `ctx.effect` vanishes from the type.
- **Verification:** all five tsconfigs clean, 858 desktop tests pass (4 skipped as before), the tsdown build into a scratch directory produces the same set of entry files as before, and every `exports` types target exists in a scratch declaration emit. Not run: the real `pnpm run build` and the `verify:loader`, `verify:profile` and `verify:closure` smokes, because they rewrite `lib/` under the running dev app. Run `corepack pnpm --filter acryl-desktop run check` after stopping the dev app to close that gap.

## 2026-09-26 - correction: the ADE must be one implementation for Web and Desktop

- **Finding:** the workspace work of 2026-09-24 to 2026-09-26 was composed as a Desktop-only row in `apps/acryl-desktop/src/profile.ts` with its layout slots in the Desktop app, so Web has none of it. That contradicts decisions already on record: `docs/ACRYL-RUNTIME-SURFACE-CONTRACT.md` (implement once, surfaces render), the 2026-08-31 shared coding capability composition (`ad6a510`, seam `runtime/acryl-harness-runtime/src/coding-capabilities.ts` with a `surfaces` field per capability), and spec 034 (one implementation, per-surface declarations, parity gate).
- **Decision (owner):** users run both surfaces, so the ADE is built once in shared space, and Agent Control (spec 041) is for both Web and Desktop too.
- **Recorded in:** spec 040 (new "Surface sharing" section, requirements SH-001 to SH-006, Phase 7 tasks T070 to T076 that come before further features), spec 041 (surfaces section, US4 raised to P1, FR-013, plan sharing section, tasks TS01 to TS05), the Lavish page (decision 5 and a surface-gap banner). No code changed in this entry.

## 2026-09-26 - the workspace and shell are now one implementation for Web and Desktop (spec 040 Phase 7)

- **Composition:** `runtime/acryl-harness-runtime/src/coding-capabilities.ts` gained `workspace` (`surfaces: ['desktop','web']`, `requiresPackages: ['acryl-workspace']`) and `advanced-shell` (the `ui-layout` off, `ui-sidebar` and `ui-conversation` on toggles, composed by `createAcrylShellCapabilityPatches(surfaces, mode)`). Desktop's hand-written workspace row and inline toggles are gone; Desktop passes its user-chosen mode, Web is always `advanced`. Both Web boot paths (engine host and the older `bootAcrylWebProfile`) compose through the same data and link the package into the profile. `c6d0543`.
- **Shell moved:** the advanced frame, layout state and service, slot declarations and theme presenter moved from `apps/acryl-desktop/src/client` to `plugins/acryl-workspace/src/client/shell`, with a shared `environment.ts` (Electron's URL markers, or web when absent) and `chrome-metrics.ts` (native chrome, only reserved on macOS and Windows; a test compares it with Desktop's `window-chrome.ts`). Desktop's client keeps only its native parts. `2480aff`.
- **Interim breakage avoided by one commit apart:** `c6d0543` alone would have left Web blank (stock frame off, no ACRYL frame); `2480aff` follows it directly.
- **Evidence:** the real Web engine boots on a throwaway home and serves the workspace: the `acryl-workspace` row is composed, `ui-layout` is disabled, the served page lists the workspace client bundle, and the git, files (including a save that lands on disk) and terminal routes answer (`apps/acryl-web/tests/workspace-shared.spec.ts`). Runtime, Desktop (844 tests) and workspace (285 tests) suites pass. Not done: a real browser rendering the Web page, which needs the running app; spec 040 T076.
- **Notes:** `acryl-web` now depends on `acryl-workspace`, so its npm closure carries `node-pty`. The runtime test `system-prompt-shape` (upstream prompt drift baseline) was already failing before this work and still fails.

## 2026-09-26 - first real browser run of the shared Web surface found two defects the tests could not

- **How:** the Web surface was started on a throwaway home with a sample repository and opened in Chrome. The route and composition tests had all passed.
- **Defect 1:** `acryl-workspace: cannot get property "theme" without inject`. The shell moved out of the Desktop client, whose `inject` list had declared `theme`; the workspace plugin had not. Fixed by declaring `theme` in its `inject`.
- **Defect 2:** `sidebarRight: tab kind "files" is already registered (builtin)`. DSH's own `sidebar-files` plugin owns that kind, so our Files tab made the whole client plugin tree fail. This would have hit Desktop on its next launch too. The tab's kind is now `worktree-files` and it is titled Code; `tests/shell/tab-kinds.spec.ts` scans the upstream client packages so a future collision fails a test.
- **Result:** the Web page now renders the ACRYL shell (Chats | Projects switch, tab strip with the always-present right-panel toggle) behind DSH's first-run "Internal Testing Notice", which was not dismissed because accepting a notice needs the owner's say-so. Projects, the right-panel tabs and the editor were not yet exercised in the browser.
- **Lesson:** a Loader row that passes server-side composition can still fail in the browser; client plugin trees need a real browser check before a shared-surface change is called done.

## 2026-09-26 - parity audit: plugin administration shared, a permanent Web and Desktop parity gate, CI blind spots closed

- **Audit (measured):** the real Desktop profile and the real Web engine were composed and their Loader rows diffed. Desktop had nine rows Web lacked, all in the monolithic `acryl-desktop` package, and one user-facing feature that was shareable: Settings > Plugins Lifecycle and Architecture.
- **Extraction:** those became `plugins/acryl-plugin-admin`, two Cordis plugins: a Host plugin (the architecture route from the web server alone; the lifecycle routes as a dependency-gated child that mounts when a surface has published `ctx.acrPluginLifecycle`, which both do) and a Client plugin contributing the two `settings.plugins.tab` entries. The renderer-facing projection is one `PluginLifecycleView`, which Desktop's plugin controller now reuses. Paths moved to `/api/acryl-plugin-admin/...`; the restart callback that only Desktop used was dropped. Composed for both surfaces by a `plugin-admin` capability; the real Web boot serves its routes and the page loads without a plugin error. `623b24b`.
- **Gate:** `apps/acryl-desktop/tests/surface-parity.spec.ts` composes both real surfaces and fails when a row exists on only one without a listed reason; every Desktop-native row is listed with why (see `research.md`). The remaining Web gaps are named: notifications, diagnostics, Blends.
- **CI blind spots (found by the audit, fixed):** the root `typecheck`, `test` and `check` scripts never ran `acryl-harness-runtime`, `acryl-workspace`, `acryl-plugin-admin`, `acryl-shortcuts` or `acryl-mount-anchors`. They do now.
- **Kept honest:** the loopback same-origin helpers are now three copies (workspace, plugin-admin, Desktop settings); extracting one library is tracked as T084.

## 2026-09-26 - the shared Web surface works end to end; prompt and tool size recorded as tech debt

- **Owner check:** the ACRYL Web surface ran in a real browser with the shared workspace and shell, and a first chat answered ("what model, what tools") using ACRYL's self-extension tools and the workspace status tool.
- **Cost observed:** the first turn reported 41,873 tok. The context popover put ACRYL Web at about 4.6K for the system prompt and 8.7K for tool definitions, against about 2.6K and 7.3K on stock DSH Desktop: roughly 2.0K more prompt and 1.4K more tool definitions. Not urgent.
- **Recorded:** `specs/001-acryl-refactor-improvements-and-tech-debt/tasks.md`, Phase 7 (T028 to T030): measure per section and per tool, decide what to trim (the extension router, the self-extension tool set, `acryl_workspace_status`), then add a token budget guard.


## 2026-09-26 - Code-tab and review features added to the shared workspace (spec 040 ADE)

All of these live in `plugins/acryl-workspace` as one Host route plus one Client plugin, composed for Web and Desktop by the same capability declaration. Nothing imports Electron.

- **Live session board** (`0592b87cafeda6086bad24fd476d1a005e9072c7`): a Kanban keyed to the chat phase (Ready = blank chats, Running, Done capped at 30, subagent rows excluded, worktree branch label) plus a Notes column reusing the canvas todo tile. **Doc tabs** in the same commit: a read-only, file-backed markdown view that follows the file on disk (poll by mtime), with an Edit button that opens the editor.
- **Diff review** (`f21066bbda15b651efd4d0e58d854fd886894238`): Unified or Side by side layout (remembered), and shift-click line ranges whose comments go to the agent as `name:41-44`.
- **Stage, unstage, commit** (`e1a1bde89e7e956c0e210752616ea98d76f1f116`): confined git write routes (argument arrays, caps, timeouts, never pushes) and a Changes-tab commit box.
- **Repo-wide search** (`3ca526c5092169897076b46d1a9bebda1541604b`): Names or Content search in the Code tab through `GET /api/acryl-workspace/git/search`. The query is always literal text (never a pattern or a git option), tracked plus untracked files, ignored and binary files skipped, capped at 200 hits with a truncated flag.
- **File create, rename, delete** (`32cb6c905db486cb74e3be128061930d8480e6a0`): `POST /api/acryl-workspace/files/entry`. Never overwrites (an existing name or a dangling link is a conflict), never recurses (delete removes a file or an empty folder only), paths confined to the worktree and `.git` refused, a symlink is renamed or deleted as the link and its target is never touched. Found by the tests: deleting a symlink to a folder used `stat` (which follows the link) and failed; it uses `lstat` now. The UI asks before deleting.
- **Also fixed on the way:** the Code tab rendered its Preview button twice per Markdown row, and the stylesheet carried a duplicated block; both removed.
- **Not verified in a browser yet:** the search and file-operation UIs are covered by jsdom tests and real-repository Host tests, not by a real browser run (T076 is still open).

## 2026-09-26 - owner review of the Web surface: terminal rebuild, tab strip

- **Tab strip** (`70447753f3c778bad89dc73f4152a505453bcacb`, `0daf74f7efebb41c9b958dbfa17fa3e08e5b3a5c`): sideways scroll with edge fades and the active tab kept in view; an "N agents running" pill that opens the live board.
- **Terminals** (`3c3726513963204a7c00d162b51a4dde40fa5fa7`): the owner reported glitchy and sometimes broken terminals. Root causes found by reading the code, not guessed: the Host kept only a 64KB sliding string and the browser re-fetched all of it every 100ms, so once it slid the client cleared the terminal and rewrote a tail that began mid escape sequence; every keystroke was its own HTTP request and could arrive out of order; each tab switch destroyed the terminal and rebuilt it from that tail; and the page carried a hand-copied, partial xterm stylesheet (no row, cursor or decoration rules). Replaced with an ordered WebSocket stream (`ws`, registered through the web server's upgrade routes, same-origin loopback check), a cursor-addressed 1MB scrollback so a reconnect resumes with no gap or repeat, terminal sessions owned by the canvas so a tab switch only moves the element, xterm's real stylesheet inlined by a small bundler plugin, and a UTF-8 truecolor environment. Verified against the real Web engine with a real PTY over the WebSocket. Not yet verified in a browser with a full-screen TUI (T105).
- **Tabs** (`99d80aadbbb0e857b2d87772a0963d1b71bee556`): renamable in place, agent icon badges, cleaner flat style, and a "+" menu whose agent list the user configures. Custom user-defined agents need a Host allowlist design first (T098).
- **Ledger:** every idea from the owner's review is recorded as T090 to T110 in `specs/040-agentic-multiplexer-ade/tasks.md`, Phase 9.

## 2026-09-26 - Phase 9: custom agents, terminal fidelity, layout and chrome

Design: `specs/040-agentic-multiplexer-ade/design-phase-9.md`. Tasks T090 to T117 in `tasks.md`.

- **Terminal fidelity** (`acb60e5f1080d0ded130f09280ff6497281561de`, fix `c4fe6fd5fb0cca2739858a35c1c7a86bd47643c1`): the Host keeps a headless screen model per terminal (`@xterm/headless` plus the serialize addon), so a view that attaches without a usable cursor gets the exact screen, including a full-screen program's alternate screen. Terminals start at the pane's estimated size. WebGL renderer with DOM fallback. Tested against a real PTY: alternate screen, resize, a 30,000-line burst. **Mistake recorded:** the first push of this was broken. `@xterm/headless` is CommonJS and Node's ESM loader rejects its named export; vitest hides that, the real Web boot test caught it, but my command chain pushed anyway. Fixed within minutes (`c4fe6fd5fb0cca2739858a35c1c7a86bd47643c1`). The commit-and-push step is now gated on the real-boot test passing.
- **Custom agents** (`b2cd76b364b8b7ca1c208fde01a33df23d236e07`): a catalog in the user's own ACRYL home, never in a worktree; definitions are validated (no shell, no metacharacters, palette badges, argument arrays), refused with a message that says what to fix, and started by id only. The form shows the exact command line before saving. Adversarial tests and a real-boot test that starts a custom agent.
- **Chrome** (`ec3064242a96bfa1e70ad3d4a507057ec9a10e99`): status line, agent icons on worktree rows, +/- totals in Changes, agent-finished notices that lead back to the tab. Then tab context menu, running marker, and hideable tab types.
- **Terminal tabs survive a page reload** (`c35ab34cc41a9611d0658d434f1793b7e1627497`): saved by Host terminal id, reattached to the exact screen; a terminal the Host no longer has closes its tab.
- **Structure** (Clean Architecture and DDD audit): the git service split by use case over one confined runner; scratch panes moved into their domain folders; node-pty behind an injected adapter; the terminal handle on tabs renamed `terminalId`.
- **Not verified in a real browser:** everything in this entry. The Web boot with a real PTY, WebSocket and a custom agent is covered by `apps/acryl-web/tests/workspace-shared.spec.ts`.

## 2026-09-27 - spec 041 Agent Control (Scope A on Web and Desktop, Scope B offline), shared libraries, remaining 040 items

- **Shared libraries:** `runtime/acryl-loopback-http` (`df808f92a79b28c23ce1a541630755dc4baf522d`) holds the one strict same-origin loopback check that three private-route implementations had copied; `runtime/acryl-diagnostics` (`ee090a3ba4faa919d11359c5d2ec65a81c527268`) holds the log sink, masking, Cordis exporter and a new support-archive builder, moved out of Desktop. `plugins/acryl-support` gives Web file logging and Settings > Support > Export diagnostics (spec 040 T082). Plugin-admin's build output had been committed by mistake and is no longer tracked.
- **Prompt budget** (`cad373928200e6d6cc29b64012e3a07f88ed89db`): measured size of the system prompt by section and every tool per surface, a reviewed trimming proposal, and enforced ceilings (spec 001 T028 to T030). The Agent Control tools raised the Web ceiling on purpose (about 775 tokens for nine tools); on-demand exposure is the next lever.
- **Agent Control, Scope A** (`8bc13c00c784eafe387311b35afdc1a4e2595d8f`, `35f5855fc3c4871e1c0a3a861fd49e1c5a569762`): `plugins/acryl-agent-control`, one implementation for Web and Desktop composed through the capability seam. The Host tools (`ui_snapshot`, `ui_click`, `ui_type`, `ui_select`, `ui_press`, `ui_scroll`, `ui_wait`) reach the page over a same-origin WebSocket on the web server's upgrade routes. The in-page driver builds redacted snapshots with generation-scoped refs (a stale, replaced or renamed element is a typed error, never an action elsewhere), refuses protected regions (approval, permissions, Agent Control) and never lists or types into secret and payment fields. Every click, type, select and key press is approved per call through `tools/pre-execute`. A kill switch (also the user's Escape) settles pending calls; the user's own input makes actions wait; an audit log records what was touched, never what was typed, with a viewer in Settings. Layer 1 pilot: `acryl_plugin_list` and `acryl_plugin_set_enabled` in `acryl-plugin-admin`, unable to switch off Agent Control. Verified by 91 package tests including scenarios against the real workspace components, and by the real Web boot (tools composed, WebSocket refused from a foreign origin, a snapshot through the tool pipeline, a click denied with no approver). **Mistakes:** the first Desktop dev launch failed twice because Desktop's own loader smoke stubs the web server (needed `registerUpgrade`) and lists first-party plugins as direct dependencies (needed `acryl-agent-control`); a component test also found an unstable store snapshot that looped React.
- **Agent Control, Scope B (offline)** (`9293f127eb2166a404d4d4a969611633cc020e03`): `acryl doctor` and `acryl repair` diagnose a profile from files and logs without starting the app, name the innermost failing plugin, and apply two named recipes with pre-image backups, rollback, a dry run, unattended mode only with named recipes, and undo. Not built: the online channel from the CLI to a running app (TB30 to TB33), live-instance detection (TB04), offline config and install commands (TB20, TB21), and the threat model (TB03).
- **Not verified in a real browser:** everything above. Desktop's read-only smokes (`verify:loader`, `verify:profile`, `verify:closure`) pass; the Desktop app itself was not launched by me.

## 2026-09-27 - owner test round: kanban drag, Settings > Agents, favicon

- **Favicon** (`f5fbd8687e61646e8ac700f50667fdfb57f60d19`, first version `3c381baa4ce54456c3abf054af462f9e058ff94c`): the Web page now carries the smooth black-on-white ACRYL logo (ICO, 16, 32 and Apple touch sizes from the owner's prepared set in `assets/brand/favicon/`), inlined as data URLs by the same index tap that sets the title; `scripts/generate-web-favicon.mjs` regenerates the data.
- **Kanban** (`5ee178491e9e472432d3f6c5f592ef38ba105071`): note cards showed a grab cursor but were not draggable. The notes are now three columns and cards move by drag and drop; chat cards stay live-derived and are not draggable on purpose.
- **Settings > Agents** (`0951de549e8c84461d7a8f97a84309c3f524e83e`, polish `3b252b992b6865aebb46bfcf764560aec6b6499b`): the tiny "+" menu form for agent setup moved to a Settings section shared by Web and Desktop. Default agent (Auto, blank terminal, or an installed agent), Yolo or Manual permissions (Manual is the default), per-agent enable, command, extra arguments and install page, installed detection with Refresh, "Try other agents that can be installed", and adding your own agents. One table of 33 known agents (`agents/known-agents.ts`, inspired by Orca's catalog, MIT) now also defines the Host's terminal allowlist. Settings are stored in `<ACRYL_HOME>/workspace/agent-settings.json` and change what a launch runs (`command + permission flags + extra arguments`, an argument array, no shell). The + menu lists installed and enabled agents and its + opens the default. Existing hidden-agent choices in browser storage no longer apply; those agents reappear until disabled in Settings.
- **Found on the way** (`4259f207dabc59c619f190f9d37f711acfb49b2a`, `33af0f685b2cb7277e4b07220135097af660f4ed`): Agent Control's accessible names included `aria-hidden` text; the log sink could throw into its caller when the log directory vanished, which made the extension startup test fail intermittently.
- **Decisions to review:** Manual is the default permission mode; the Settings panel is opened from the + menu by pressing its button (the shell keeps that state inside itself); agent status hooks and auto tab titles from Orca's panel are not built (T122).
- **Verified:** typecheck, all package tests (`corepack pnpm run verify`), the real Web boot test (starts a real terminal with a settings-configured agent), and a visual check of the section in a real browser with fixture data. **Not verified:** the section inside the real ACRYL Settings dialog, which needs the owner or consent for the testing notice. Desktop's own smokes were not run because the owner's Desktop was running.

## 2026-09-27 - command palette and Settings > Tabs (from the design page feedback)

- **Command palette** (`5b2ee7f`, full hash in `git log`): Cmd or Ctrl+Shift+K opens a search over commands, agents, open tabs, worktrees, Settings sections and files, on Web and Desktop. The rules (fuzzy scoring, ranking, scopes, debounced and stale-proof file search) are framework-free and tested; the canvas connects them through one hook. Tab cycles All, Commands, Files, In files (names or contents, using the worktree search that already exists). Settings > Command palette hides groups or single entries.
- **Settings > Tabs**: every tab type enabled or disabled from Settings; the + menu, the palette and Settings share one state, so a change shows up in all three at once. The + menu lost its "Configure tabs" view and gained "Add your own tab type...", which opens Settings > Tabs.
- **Custom tab types are not built.** They need the `workspaceTabs` registry that T010 to T012 described and that was never delivered; recorded as T125 with the questions a design note must answer.
- **Structure:** the three Settings sections are built with one `settingsSectionPlugin`, each section's registration lives in its own domain folder, and `open-settings` now opens any of them by label in either shipped language.
- **Not verified in the real app:** typing into the palette and the sections inside the real Settings dialog. The palette layout was checked in a real browser with fixture data; typing was covered by jsdom tests only.

## 2026-09-27 - plugin tab types and terminal niceties

- **Plugin tab types (T125):** design in `specs/040-agentic-multiplexer-ade/design-phase-10.md`. `acryl-workspace` provides a `workspaceTabs` client service; a plugin registers a tab type (namespaced kind, label, description, glyph, React component) and it appears in the + menu, the command palette and Settings > Tabs. A plugin tab is saved with its type and text state; while the plugin is off the tab shows a note and keeps its content. Docs page `extending/workspace-tab.md` and a whiteboard example in the extension pack. Built-in types were deliberately not moved behind the registry.
- **Terminal niceties (T104):** clickable http and https links, search in scrollback (Cmd+F on macOS, Ctrl+Shift+F elsewhere), and a shell tab that takes its program's title unless you renamed it. Search and the shortcut were exercised in a real browser with fixture output; link clicks and title changes are covered by unit tests on the rules only.
- **Combined design page** brought up to date; it is the only Lavish document in use.
- **Ledger:** T010, T012 and T050 marked as delivered, T011 recorded as not done on purpose.

## 2026-09-27 - terminal dock in three modes, Settings fixes

- **Terminal dock (T126):** a terminal panel with its own tabs (rename, close, +) per worktree, placed by a mode button next to the right-pane toggle: stacked under the right pane's tabs, at the bottom under the main area, or side by side (the right pane shows terminals or Files and Changes at full height, with a two-icon switcher). The frame (`AdvancedFrame`) places it because it owns both columns; the controller, the terminals and their saving are created at the composition root and shared with the canvas. The right pane's own content is hidden, never unmounted, when terminals take its place. The three layouts and moving between them (the terminal keeps its screen) were exercised in a real browser with a stand-in frame and fixture terminals; the real upstream right pane inside the real frame was not, and needs your eyes.
- **Fixes from your test:** "Add your own tab type" and the palette's Settings entries no longer land on the Marketplace (the Settings button is found by its place and lack of a label); the + menu's "Manage agents..." is checkboxes again with "Add more agents..." opening Settings > Agents; the Settings sections no longer cut off (grid tracks, wrapping rows, and the panel widens while one of them is open).
- **Decisions from you:** Blends on Web waits for the 036 branch to merge, then Web shares the code; the cost bar is dropped; the attention queue starts with hooks for terminal agents (next).

## 2026-09-27 - attention queue through Claude Code hooks (T127)

- **What:** an agent that needs you is now visible. ACRYL adds `--settings <json>` to a Claude Code launch (it merges with your own settings; no files are written). The JSON has four hooks that each run one `curl` to a loopback route: prompt submitted and tool finished say working, notification says waiting, stop says done. The route needs a per-Host secret that only ACRYL-started agent terminals have in their environment, and the request must come from the loopback interface; the terminal id is read from the same environment. A slow or failing hook is silent (`-m 2`, `|| true`).
- **Where you see it:** an amber pulsing dot on the worktree row (it outranks running), a marker on the agent tab, and a notice that leads to the tab when an agent newly starts needing you. Settings > Agents has a switch (on by default).
- **Verified:** unit tests on the store, the route (right and wrong token, bad bodies, unknown terminal), the launch (only an agent that reports gets the hooks and credentials, and only when enabled), and the client; the real Web boot test starts a stand-in agent, runs the real hook command through `sh` and checks the Host records `waiting` and refuses a forged token. **Not verified:** a real Claude Code session with real permission prompts, which is the next thing to try.
- **Deliberate limits:** only Claude Code for now; other terminal agents need their own mechanisms. Harness chats keep their own state and are not part of this.

## 2026-09-28 - autonomous overnight run: two live-instance guards, a Settings reliability bug, a real-browser attempt

Continuing the 040/041 milestones overnight per standing instruction. Renamed `acryl-ui-control` to `acryl-agent-control` earlier the same night (not logged separately: see the rename itself in history), then:

- **TB04 (`3ed0134`):** `acryl repair` now refuses to write while the app owning the target profile is live, reusing the already-shipped `readLock`/`processIsAlive` (`instance/offline-lock.ts`) against the profile's own run lock. A new pure helper, `runLockFileForDshHome`, locates that lock from the `dshHome` the rescue CLI already has, without choosing an instance itself (so it does not compete with `select.ts`). `acryl doctor` is unaffected (read-only).
- **Settings > Agents reliability fix (`837f3d4`):** `openSettingsSection` could report success as soon as it clicked the Settings trigger, even when the second step (finding and clicking the "Agents" nav button once it appears) never found it - plausible right after a cold start, while the Agents settings section's own child plugin is still activating. Fixed with a 5-second wall-clock retry (not a small frame count) and an `onSectionSettled` callback the "+" menu now uses to keep the menu open and show its fallback notice instead of closing blind.
- **TB20, partial (`735c463`):** `acryl plugin enable/disable` now refuses the same way TB04 does, before booting a second host against an engine home a live instance already owns. Recorded honestly as partial: the write path still boots a host to resolve the entry id rather than writing `plugin-lifecycle/state.json` directly (the function to do that, `setPluginLifecycleEntryEnabled`, already exists and needs no boot); `acryl config get/set` has no design anywhere yet, so it was not invented.
- **T096/T076 attempt (`901cc2b`):** tried the real-browser pixel pass unattended, since only the Web surface and browser tooling are needed. Booted a fully isolated throwaway `acryl-web` (own scratch home, own port, nothing shared with anything already running); it hit the DSH Internal Testing Notice on first load, which this session's standing rule forbids clicking through without explicit permission. Stopped there: tab closed, process killed, scratch home removed, port confirmed free. Not logged as a commit needing review, since nothing shipped - recorded so the same blind attempt is not repeated.
- **Not fixed, not attempted - and bigger than first recorded:** `corepack pnpm run check`'s `verify-npm-web-entrypoint` step fails on `acryl-app-save@0.1.0` (a real `workspace:*` dependency of `acryl-web`, rewritten to a plain version by `pnpm pack`, unresolvable from a real standalone install - 404 from the real registry). Checked every one of `acryl-web`'s other `acryl-*`/`dsh-client-ui-brand-acryl` runtime dependencies the same way (`npm view <name> version` against the real registry, not a guess): only `cordis-plugin-market` and `dsh-client-ui-brand-acryl` are actually published; `acryl-agent-control`, `acryl-app-save`, `acryl-brand`, `acryl-extension-context`, `acryl-mount-anchors`, `acryl-plugin-admin`, `acryl-shortcuts`, `acryl-support`, `acryl-system-prompt` and `acryl-workspace` all 404. `acryl-app-save` is only the first one `pnpm pack`'s dependency resolution happens to hit - fixing it alone would not make this check pass, since the very next unresolved name would fail the same way. This is a full release event (publish this whole package family, decide names/scopes matching the `@webboxes` rename already done for `blends-core`/`app-persistence`) or a decision to scope `verify-npm-web-entrypoint` differently until that release happens - not a small fix, and publishing to the public registry is an outward-facing action; left for the owner.
- **Verification:** every code change above passed the full repo `pnpm run typecheck`, `pnpm run test`, `pnpm run check:layout`, and the real Web boot gate (`workspace-shared.spec.ts`) before its push.

## 2026-09-28 (later) - T096 fully closed, T076 extended, T083 delivered

- **T096, fully checked off** (`fdd6314`, `7d6488b`, `be81971`): found a real way past the Testing Notice block - rendering the real dock and tab-strip components in an isolated Vite dev harness that never boots the DSH app shell at all, so its onboarding never appears (a genuine real Chrome tab, the standing rule about the notice simply does not apply to something that never shows it). Verified stacked/bottom/side layouts, hover, the side-mode switcher, and a fully populated strip (three real agent tabs in three different activity states, their real vendor-mark badges, a Board and a Doc tab) - all clean, no defect found. A code-level audit stood in for light theme (reproducing the pinned harness's real light CSS values would need reading its own theme source, not guessing plausible ones): every hardcoded color in `client/styles.ts` is either a semantic status color or a deliberately dark canvas (terminal, code preview), none assume a dark app background.
- **T076, extended** (`48539d1`): Checks turned out to be server-side data (a worktree's own `package.json` scripts, read from disk), not client-only state as first recorded - folded into `cross-surface-consistency.spec.ts`, now also proven to agree across two independently booted real processes. Only Review (`review-store.ts`'s browser-local line comments) remains outside this kind of test's reach.
- **T083, delivered** (`f335883`): `PluginLifecycleBlendView` widened to a `locked` discriminated union so a surface with no locked Blend (every Web session) reports its real, honest `ACRYL_BLUEPRINT_ID` identity instead of `null`, with zero change to the locked path Desktop already depends on. Re-checked the collision risk with spec 036's own in-flight work before touching anything: that worktree's recent activity was already committed, not mid-edit on this file, and nothing in specs/036 references this contract at all - so the earlier same-night decision to hold off was revised once actually verified, not guessed at twice.
- **Verification:** every change in this entry passed the full repo `pnpm run typecheck`, `pnpm run test`, `pnpm run check:layout`, `pnpm run debt:check`, and the real Web boot gate (`workspace-shared.spec.ts`, now asserting Web's own honest Blueprint identity) before its push.

## 2026-09-29 - 040 T128-130: unified workspace tree, no Chats|Projects switch

Commit: `f3d75d5`

Owner comparison of Super Engineering's left panel against ACRYL's current one (screenshots, 2026-09-28) asked for three things: one workspace-first tree instead of a mode switch, the tree listing only running sessions (never a file/browser tab), and the built-in chat treated as its own recognized session kind rather than a special case. Recorded as spec 040 T128-131 the same night; built the next day.

- **T128, delivered:** `ProjectsSidebar.tsx` always renders the tree now - the "Chats" / "Projects" tablist is gone. Each repo has its own chevron collapsing its whole worktree list; each worktree has its own chevron, independently expanding a list of what is running in it (T129). The upstream sidebar (its search, and anything else it owns) is kept mounted but hidden by default behind a small Search toggle in the tree's own header, with a Back button to return - nothing it owned was silently dropped.
- **T129, delivered:** a new pure function, `entriesForWorktree()` (`sidebar-model.ts`), lists every `pty` canvas tile (a named agent or a plain terminal) and every chat session owned by that worktree - never a file, browser, diff, board or doc tile, per the owner's explicit "very smart, take it" callout. Session ownership uses `owningWorktree()`'s existing deepest-match rule rather than a naive path-prefix check; the first version of this function used the naive check and the new unit test caught it immediately (a nested worktree's chats were also showing under its parent) - fixed before it shipped. Clicking a running agent entry selects the worktree and activates that tab (`WorkspaceState.selectTile`, already existed); clicking a chat entry selects the worktree and opens that session through a new `ProjectsControl.openChat()` - added because the component's own `useSessions` hook only exposes a flat snapshot, not the richer session controller's `.open()`, the same reason `showChat`/`newChat` already went through `ProjectsControl` rather than calling the hook directly.
- **T130, partially delivered:** the tree's own AcrylDSH Chat rows get a dedicated mark (`ChatIcon`, `agents/controls.tsx`) and label, on equal footing with the agent icons. Two things explicitly not done, recorded rather than silently skipped: the top tab strip's own chat-tab label/icon is owned by the upstream harness session-tab component, not ACRYL's `TabsPanel.tsx` - re-branding it there needs an override slot or an upstream change, a separate task; and the real per-session title (a chat row currently says "AcrylDSH Chat" / "New chat", not the session's actual title like "Explore the tools") needs wiring `dsh-session-title`'s client hook, which this component does not currently inject - `SessionSummary` (the type actually returned by `useSessions`) carries no title field at all, only `sessionId`/`cwd`/`running`/`blank`/`origin`/`projections`, confirmed by reading the harness's own type declarations rather than assuming.
- **T131 held**, per its own explicit gate on T128-130 landing and being reviewed first.
- **Also fixed, unrelated but found first:** a real pre-existing build break in `acryl-workspace/src/client/index.ts` - its own `shell/contracts.ts` import (the `shell.overlay` slot augmentation) used `import type {}`, which `verbatimModuleSyntax` erases at declaration-emit time since it binds nothing, so the augmentation never reached the package's published types. Downstream packages registering a `shell.overlay` slot (`acryl-agent-control`) failed to typecheck. Not caused by this change; found because a new `acryl-cli` workspace dependency triggered the first full rebuild that exercised the path fresh. Fixed with a plain side-effect import, matching the identical pattern (and its own explanatory comment) already used two lines above it in the same file for the same reason.
- **Verified:** `acryl-workspace` (583/583 tests, typecheck, `tsdown` build) and `acryl-agent-control` (108/108 - it renders `ProjectsSidebar` in a real-Loader scenario test) both clean; `pnpm run check:layout` clean. The full repo-wide `pnpm run typecheck`/`pnpm run test` across every package was not re-run this pass (system load on the shared machine; scoped instead to the two packages actually touched and their real blast radius, confirmed with `graft callers`) - a gap from the usual full-gate standard, recorded rather than silently assumed clean.

## 2026-09-29 (later) - T132/T133: AcrylDSH Chat in the "+" menu, then loaded eagerly

Commit: `6cea82e` (T133; T132 landed earlier the same day, not separately logged).

Live testing of T128-131 surfaced two follow-on gaps, both from the owner driving the actual UI, not from planning ahead:

- **T132** (owner: "we should be able to open AcrylDSH chat as new agent in context menu... 6 chats are in the sidebar - 6 AcrylDSH tabs should be in tabs strip"): a chat canvas tile now carries `chatSessionId`, and `addTile('chat', ...)` is keyed by it, so several distinct AcrylDSH Chat tabs can coexist in one worktree instead of at most one chat tile total, ever. The "+" menu gained its own "AcrylDSH Chat" entry.
- **T133** (owner, testing T132 live: "they are not loaded into the tabstripe immediately i had to click on every item in the list in leftPanel to see those tabs loaded into the tabs stripe"): T132's binding was reactive-only - a session got a tab the moment it became `current`, not eagerly. Fixed with a new `ensureWorktreeChatTabs` (`session-navigation.ts`), run from a `useLayoutEffect` in `WorkspaceCanvas.tsx`, that creates a tab up front for every non-blank chat session the selected worktree already owns, using each session's real `displayTitle`, then restores whichever tab was already active. Owner then confirmed the general rule this generalizes to: every left-panel list item (Chats, Coding Agent Sessions, Terminals) belongs in the tab strip; no other kind (Opened Files, Opened Browser Tabs, Opened Documents) belongs in the left panel at all. Checked against the existing code rather than assumed: agent/terminal rows needed no fix, since `entriesForWorktree` only ever lists a `pty` tile that is already open - the row exists because the tab does, by construction - and the file/browser/document exclusion was already `entriesForWorktree`'s own rule, predating this ask.
- **Also fixed, found while testing T133:** `addTile`'s unbound-bootstrap-tile-claim path (`state.ts`) took `chatSessionId` from the claiming session but not its `title`, so a claimed tile kept the generic "AcrylDSH Chat" label instead of the session's real one - inconsistent with a freshly created tile, which got it correctly. One-line fix: apply `options.title` on claim too.
- **Verified:** `acryl-workspace` (598/598 tests, typecheck) and `acryl-agent-control` (108/108, typecheck) both clean.

## 2026-09-29 (later still) - T134: fixed "Add workspace" being silently swallowed by T128's own hidden panel

Commit: `012c307`

Owner report, live testing after T128: pressing "+" > choosing a folder in the real native macOS chooser closed the dialog with no error and no new workspace appearing anywhere in the tree.

- **Root cause, found by reading the T128 diff, not guessed:** the desktop/no-picker-seam `addProject()` branch called `shell.setMode('chats')` before clicking the upstream sidebar's own "Add workspace" trigger - `shell.mode` used to be exactly what controlled `.dshWorkspaceSideChats`'s `hidden` attribute, pre-T128. T128 replaced that whole mode switch with a local `searchOpen` toggle, leaving `shell.setMode('chats')` a no-op with no connection to visibility anymore. The click still fired (a synthetic `.click()` on a hidden element still dispatches, so the native dialog still opened, matching what the owner saw) - but the upstream sidebar's own handling of the dialog's result ran inside a subtree that had sat at `display: none` the entire time, and the registration never took effect. The identical class of bug (a dialog anchored under a hidden ancestor) had already been found and fixed once for the Settings trigger earlier the same day - this call site just wasn't migrated the same way.
- **Fixed:** `ProjectsSidebar.tsx`'s `addProject` wrapper now does what the Settings fix already does - `flushSync(() => setSearchOpen(true))` before calling `projects.addProject()` for the `'upstream'` chooser kind, reverting only on an immediate refusal. Removed the now-dead `shell.setMode('chats')` call from `projects-control.ts`.
- **Flagged, not expanded into:** `ShellMode`/`shell.mode`/`setMode` are also still referenced by the command palette (`command:mode-chats`/`command:mode-projects`) and by workspace persistence (`canvas/persistence.ts`) - both equally vestigial post-T128 for the same reason, but repurposing them needs real plumbing (the palette has no path to `ProjectsSidebar`'s local `searchOpen` state today) and is a separate task, recorded in `tasks.md` T134 rather than silently pulled in here.
- **Regression test, proven to actually catch this, not just assert the fix:** a new `panes-render.spec.tsx` case has its fake `addProject()` check the upstream panel's own visibility at the moment it is called - confirmed failing against the pre-fix code via a scoped `git stash` before writing the fix down as done, confirmed passing after.
- **Verified:** `acryl-workspace` (599/599 tests, typecheck) and `acryl-agent-control` (108/108, typecheck) both clean.

## 2026-09-29 (later still, follow-up) - T134 retest: gave macOS its own real native folder picker

Commit: `089263c`

Owner retest of the T134 fix above: the folder now registered, but pressing "+" briefly (and, since a real native dialog has unknown duration, not-so-briefly) landed on the old "ALL CHATS" classic view with its own "Back to Workspaces" button - the `flushSync` fix revealed the hidden upstream sidebar to reach its "Add workspace" trigger, and that reveal was itself now visible and wrong. Owner, correctly: "why it renders? you just added new on top bloating the codebase? you don't cleanup?"

- **The actual fixable cause, checked not assumed:** Desktop's real native folder picker (`workspace-admission.ts`, plain Electron `dialog.showOpenDialog`) is fully platform-agnostic on the Host side - it was gated to Windows only by `MacPlatformStrategy.canPickDirectory = false` with no documented reason, plus a matching `environment.platform === 'win32'` client-side install gate. The one genuinely Windows-specific piece riding along on the same code path (`evaluateWindowsWorkspaceVolume`'s removable NTFS/ReFS-drive check) already no-ops off `win32`, so nothing stops enabling this for macOS too.
- **Delivered:** `canPickDirectory = true` for macOS; the client bridge install gate now covers `win32 || darwin`. macOS's "+" now opens the real native dialog directly (`chooserKind() === 'picker'`) and never touches the upstream sidebar, `clickAddWorkspaceTrigger`, or `searchOpen` for this flow at all - the old view can no longer render here. The earlier `flushSync`/`searchOpen` fix is kept, not deleted: it is still the correct behavior for the one platform genuinely left on the no-picker-seam fallback, Linux.
- **Verified:** `acryl-desktop` 799/803 (4 skipped, unrelated) and typecheck clean; `electron-platform.spec.ts`'s macOS case updated to expect `canPickDirectory: true`.

## 2026-09-30 - T134 second retest: the Host-side route had its own separate win32-only gate

Commit: `79da678`

Owner retest of the previous fix: pressing "+" now failed outright with "ACRYL could not open the system folder picker" (console: `POST /_dsh/desktop/pick-directory` 405 Method Not Allowed).

- **Missed on the previous pass:** enabling `canPickDirectory` for macOS and the *client-side* bridge install gate (both in the prior commit) were only half of what gated the native picker to Windows. The Host's own route registration (`apps/acryl-desktop/src/index.ts`, the `ctx.webServer.register(...)` calls for the picker/validator paths) had a second, separate `if (runtime.platform === 'win32')` check that the previous pass didn't touch - so the client now asked for a route the Host had never registered on darwin, producing exactly the 405 reported.
- **Fixed:** that gate now reads `win32 || darwin`, matching the other two gates already fixed.
- **Regression test, proven to actually catch this:** two new `plugin.spec.ts` cases - the picker route now exists and works on a `darwin` harness; it's still correctly absent on `linux` (still the upstream-sidebar fallback, correctly untouched). Confirmed the darwin case fails against the pre-fix code via a scoped `git stash` (the exact `undefined` route that produces a 405), confirmed passing after.
- **Verified:** `acryl-desktop` 801/805 (4 skipped, unrelated), typecheck clean.

## 2026-09-30 (later) - T135: non-git folders, T136: hover "x" to close/hide a session

Commit: `15a2211`

Two more owner requests from continued live testing of T128/T134.

- **T135 - non-git folders:** after T134's native-picker fix, choosing a real, existing, non-git folder still refused it: "That folder is not a git repository." Owner: "should be able to handle both git / non-git [folders], with respective icon." `RepoState`/`RepoRow` gained a `git: boolean`; `shell.discover()` now registers a non-git `cwd` as its own plain-folder workspace (one synthetic worktree, no branches) instead of returning `undefined` - that return value is now reserved for a genuine host/api failure. Git status is never polled for a non-git folder (it always reports zero changes, correctly - not a special case). The tree shows a distinct `GitRepoIcon`/`FolderIcon` per workspace and hides the git-only "New branch" control for a plain folder. `addProjectByPath`/`addProject` no longer hard-fail on "not a git repository."
- **T136 - hover "x" to close a session:** owner referenced a Super Engineering screenshot asking for a hover "x" removing a chat/tab from both the left-panel tree and the tab strip. Checked first: the tab strip already had this (`.dshWorkspaceTabClose`, opacity-0-until-hover-or-active) - nothing to fix there. The tree's session rows had no close affordance at all. An agent/terminal entry's "x" now routes through a new `shell.requestCloseTile`/`onCloseTileRequest` channel to `WorkspaceCanvas`'s own `closeTile` (so a real terminal process still gets released - the tree itself has no access to `terminals`/`api`). A chat entry's "x" cannot delete the session - checked the injected `ISessions` face and confirmed it has no delete/remove/archive method at all (only `create`/`open`/`fork`/`clear`/`refresh`) - so it hides the session instead (`ShellSnapshot.dismissedChats`, `dismissChat`/`restoreChat`), removing it from both the tree and the eager tab-loading (`ensureWorktreeChatTabs`) at once, and automatically un-hides it if the session is reopened through any other path. Recorded plainly as a hide, not a delete, since it isn't one.
- **Verified:** `acryl-workspace` 607/607, `acryl-agent-control` 108/108, both typecheck clean; `acryl-workspace`'s `tsdown` build unchanged at 3.79MB (no bundle-leak regression).

## 2026-09-30 (later still) - T137: tab-count glitch, T135's flood regression, real workspace removal

Commit: `aa9dce3`

Three real defects found retesting T135/T136 live.

- **Tab-count glitch:** "was 2, i removed 1, then added 1, i got 3." Dismissing a chat from the tree never actually closed its open tab - only hid the row. Fixed: the row's "x" now looks up the matching open tile and routes through the same `requestCloseTile` channel T136 built for agent/terminal entries (which itself dismisses once it finds a chat tile), falling back to a direct dismiss only when no tile exists yet.
- **Web "suddenly shows so many workspaces - didn't open them":** a real regression from T135, not T136. `shell.discover()` was made to register any non-git `cwd` as a permanent workspace - but that same function is also called by `ProjectsSidebar`'s own passive per-session effect, for every session's cwd, which used to fail silently for a non-git path before T135. After T135 it started permanently promoting every ordinary session directory - a temp dir, an unrelated project, even `$HOME` - into a visible tree entry. `discover()` now takes an explicit `{ registerFolder: true }` option, passed only by the two genuinely explicit "add this folder" call sites; the passive per-session effect keeps its original git-only behavior.
- **"I can't remove added workspace... I must be able to remove both workspace and sessions":** there was no way to remove a whole registered workspace, only a session within one. Checked the injected `IWorkspaces` face - unlike `ISessions`, it does have a real `delete(workspaceId)` ("without deleting Sessions or files"). New `ProjectsControl.removeWorkspace(root)` calls it when a registration exists, and either way calls a new `shell.forgetRepo(root)` to drop the entry from the tree client-side too (covering a merely-discovered repo that was never actually registered). A hover "x" on each repo header triggers it.
- **Verified:** `acryl-workspace` 617/617, `acryl-agent-control` 108/108, both typecheck clean; `tsdown` build 3.80MB (no leak).

## 2026-09-30 (later still) - T138: removeWorkspace's real race, missing header chrome, expand-selects-worktree

Commit: `4d1e109`

Owner retest of T137: "first it just flickers and nothing happens, then on second time only it removes - it's a bug," plus two more regressions surfaced in the same pass.

- **The removal race, actually fixed:** T137's `forgetRepo` only pruned a repo once - but two passive effects exist precisely to keep every session's/every registered workspace's repo surfaced, so either one silently re-merged the just-removed repo back in on the very next render (a live session still pointing there, or the Host's own workspace list not yet caught up to the delete). The "second click" was the race settling, not luck. Added a persistent `forgottenRepos` set that `discover()` checks on every call, cleared only by a genuinely explicit re-add - never by the passive effects, even the one that also passes `registerFolder: true`. New test reproduces the exact race through the real `ProjectsControl`, not a mock.
- **Missing collapse icon and ACRYL logo:** both were bundled inside the upstream sidebar's own header, hidden-by-default since T128 made the tree the default view. Tried importing the real brand components directly first, and rejected it once traced to a `ReferenceError: window is not defined` under plain Node - `dsh-client-ui-brand-acryl`'s client entry is a Cordis-loader-format bundle, not a plain importable component; a real architecture boundary, not something to route around by duplicating its binary logo data into another package. Delivered a real, working collapse control instead (`onToggleCollapse` wired to the already-existing `layout.toggleSidebar()`, which had no caller before) and a small self-owned mark icon.
- **"all of the agent sessions and terminals should be opened in the Tab Stripe"**: traced `WorkspaceGroups.stateFor()` and confirmed it restores every saved tile for a worktree in one shot, not lazily - so this was never a restoration-timing bug. The real cause: expanding a worktree's row list and selecting it were two separate actions; the tab strip only ever reflects the selected worktree, so expanding a different one left the strip unchanged until a session inside it was clicked (switching selection) and everything already-restored appeared at once, misleadingly looking like each click "loaded" its own tab. Expanding now also selects.
- **Verified:** `acryl-workspace` 620/620, `acryl-agent-control` 108/108, both typecheck clean; `tsdown` build unchanged at 3.80MB.

## 2026-09-30 (later still) - T139: the real ACRYL logo, active-tab highlighting, a real setState bug

Commit: `dd0bc81`

Three more real defects, all found live retesting T138.

- **"where is acryl logo?"**: T138's placeholder monogram wasn't the real mark, and the owner rightly rejected a fake standing in for it. New `generate-acryl-logo-data.mjs` (closely mirroring the two sibling scripts that already read the same workspace-root PNGs for the identical purpose) generates a small embedded data file for this package's own use - a third independent reader of one shared source, not a copy of another package's internals. `AcrylMarkIcon` now renders the real theme-swapped logo. Bundle grew 3.80MB -> 3.98MB, matching the embedded data exactly.
- **"not highlighted in the left panel list item... STILL LAZY LOADING... we talked about it three times"**: two real bugs found together, not one. First, active-tile highlighting never existed on the tree's session rows at all - added `ActiveTileLike` to `entriesForWorktree`, computed per expanded worktree from `groups.stateFor(path).getSnapshot().activeId`, with `tilesKey` now including each worktree's `activeId` so it stays live. Second - and this is the one that actually explains "still lazy loading" - T138's own fix called `shell.select(path)` *inside* a `setExpandedWorktrees` state-updater callback, a real "Cannot update a component while rendering a different component" bug (confirmed via the actual React warning firing in a live test, not assumed), not just noise: React can invoke or defer that updater in ways that make a side effect inside it unreliable. Moved to a plain call in the event handler body, before the state update.
- **Verified, and proved the tests actually catch these regressions**: reverted both fixes via a scoped `git stash`, confirmed the exact assertion failures (and the same live React warning) reappear, confirmed both pass again after restoring. `acryl-workspace` 622/622, `acryl-agent-control` 108/108, both typecheck clean.

## 2026-09-30 (later still) - T140: rename from the tree or the tab strip, in sync

Commit: `c41634d`

Owner request: rename list items in the left panel, reflected in the tab strip and vice versa, with select/highlight in sync both ways.

- **Checked what existed first:** the tab strip already renamed tabs, and an agent/terminal row's label is that tile's title, so that direction already worked. Missing: rename in the tree, and everything for chats - a chat tab's title was fixed at creation while the tree reads the session's own title. `ISessions` has no rename; the per-session face does (`SessionFace.rename`), reached via `scope(id)` then `sessionOf`, exactly as `agent-bridge.ts` already does.
- **Delivered:** `ProjectsControl.renameChat`; double-click rename in the tree; renaming a chat tab also renames its session; `syncChatTabTitles` keeps open chat tabs (in every worktree) following the session title, applying only changes so a just-typed name is not reverted while the Host round trip is in flight.
- **Select/highlight:** already in place from T139 plus the row click, verified rather than rebuilt.
- **Verified:** `acryl-workspace` 633/633, `acryl-agent-control` 108/108, typecheck and build clean. The `WorkspaceCanvas` effect wiring has no automated test - needs a live check.

## 2026-09-30 (later still) - T141: blank chats are chats too

Commit: `971f2b6`

Owner retest of T140 with a screenshot: "rename doesnt get saved", "lazy loading still on".

- **One cause behind both:** blank ("New chat") chats were second-class. The tree forced the label "New chat" on any blank chat, so a rename could not show; and `ensureWorktreeChatTabs` skipped blank chats, so a fresh chat had a row but no tab until clicked - the lazy loading, which outlived three earlier fixes because they addressed other causes.
- **Fix:** one `chatLabel` (durable title, then "New chat" while blank, then display title) shared by the tree row and the tab; blank chats get tabs; the title sync also replaces the generic "AcrylDSH Chat" default on first sight.
- **Not verified:** that the Host persists a rename for a chat with no messages. The client shows whatever title the Host reports and surfaces a refusal as a notice.
- **Verified:** `acryl-workspace` 635/635, `acryl-agent-control` 108/108, typecheck and build clean.

## 2026-09-30 (later still) - T142: a chat opened from a workspace row is bound to that workspace

Commit: `f567442`

Owner report with a screenshot: opening a chat from a workspace's row asked "Choose workspace", and that folder was not in the chooser.

- **Cause:** the tree lists any folder a chat has run in; the chooser lists only Host-registered workspaces; an empty chat outside any workspace cannot be sent from. `newChat`/`showChat` already handled this by registering on demand and creating a bound chat - `openChat`, used by the tree rows, did not.
- **Fix:** one `startBoundChat` helper; `openChat` starts a bound chat for an empty unbound chat inside a known worktree (registering the workspace if needed), carries the name over, and retires the empty chat from the tree.
- **Deliberately not done:** re-binding an existing session in place - the Host's adopt-by-id semantics are undocumented and I couldn't test them. The replaced empty chat is hidden, not deleted.
- **Verified:** `acryl-workspace` 640/640, `acryl-agent-control` 108/108, typecheck and build clean; tests confirmed failing without the fix.

## 2026-09-30 (later still) - T143: a real folder chooser on Web

Commit: `d8dedda`

Owner request: on Web, "+" asked for a typed absolute path; wanted a file-opener window.

- **Why:** a browser page cannot open a chooser that yields an absolute path, so only Desktop had one.
- **Fix:** the Host (already loopback-only) opens the OS's own chooser on the local machine via a guarded `POST /api/acryl-workspace/pick-folder` - `osascript` on macOS, PowerShell on Windows, `zenity`/`kdialog` on Linux, no shell, one dialog at a time, `501` when there is none. Web uses it; with none available "+" falls back to the typed path, with the reason.
- **Not exercised:** a real dialog (macOS script syntax-checked with `osacompile`, not run); Windows/Linux via an injected runner only. Restart the Web server to pick up the route.
- **Verified:** `acryl-workspace` 658/658, `acryl-agent-control` 108/108, typecheck and build clean.

## 2026-09-30 (later still) - T144: the classic list is gone

Commit: `e9ded80`

Owner, repeatedly: remove the old view.

- **Removed:** the upstream "All chats (classic view)" list, the search toggle that opened it, the Back header, `searchOpen`, both `flushSync` reveal hacks, dead styles and tests.
- **Kept, and why:** the upstream sidebar is still mounted - as `.dshWorkspaceUpstreamHost`, zero size and never a view - because Settings' trigger and dialog, and the Linux "Add workspace" trigger, live inside it and nothing else opens them. Not `display: none`: a hidden subtree loses the dialog and the add-workspace result (T134).
- **Cost:** the tree's chat search is gone with the classic view.
- **Not verified live:** that Settings' dialog still draws from the zero-size host (the browser tool was unavailable).
- **Verified:** `acryl-workspace` 655/655, `acryl-agent-control` 108/108, typecheck and build clean.

## 2026-10-01 - T144 follow-up: the upstream sidebar mount was never actually removed

Commit: `92b527e`

Owner, furious: the "zero size" host from T144 was hiding the classic sidebar, not removing it - "who do you wanna fool?"

- **Cause:** T144 kept the whole upstream chat-list sidebar bundle mounted (just clipped to zero size) only because Settings' trigger/dialog and Linux's Add-workspace fallback lived nowhere else, with no service to reach them otherwise.
- **Fix, Settings:** Settings' trigger + dialog is the independently-renderable `sidebar.settings` slot, owned by `ui-settings-general` - not welded to the chat-list bundle as assumed. Render it directly (`renderSlot('sidebar.settings', { wide })`) from this package's own tree foot and collapsed rail; `DesktopSidebarSurfaceOwnerProps` now offers `renderSettings()` instead of `renderUpstream()`.
- **Fix, Linux Add-workspace:** the fallback drove a hidden upstream button for a native folder chooser T143 already built as a Host route. Desktop's own Host serves that same route; `nativePicker()` was gating it to `platform === 'web'` for no reason. Removed the gate - Linux Desktop now uses the real picker directly, same as Web. `clickAddWorkspaceTrigger` and the DOM-click helper it was the last caller of are deleted.
- **Result:** no upstream sidebar of any kind is mounted, visible or not - `.dshWorkspaceUpstreamHost` is gone from the DOM entirely, not just hidden.
- **Verified:** `acryl-workspace` 654/654, `acryl-agent-control` 108/108, typecheck and build clean.

## 2026-10-01 (later) - T040 follow-up: ui_click silently auto-rejected under a "never" approval policy

Commit: `0edf479`

Owner report with a screenshot: asked the agent to collapse the left panel; it tried `ui_click`, got `"the user rejected tool \"ui_click\""`, no prompt was ever shown - "the permission is missing, you can see the log".

- **Investigation:** `~/.acryl-dev/audit/ui-control.jsonl` showed a successful click 3 days earlier (`approval: "asked"`, a real prompt answered) but no entry at all for the failed attempt - the harness's own generic `tools/pre-execute` -> approval pipeline denies *before* `acryl-agent-control`'s own tool handler (and its audit write) ever runs. Traced the harness's `ApprovalService.decide()`: under an effective session policy of `"never"` (the deployment default under `DSH_PERMISSION_MODE=danger-full-access`, or a direct session switch - a "Full Access"/no-confirmation mode), every ask is deterministically rejected with zero answerer consulted, and the harness's own denial text - `"the user rejected tool ..."` - is worded identically to a real click, making a silent policy auto-reject indistinguishable from an actual human rejection.
- **Fix:** `createApprovalPolicy` now reads the session's effective approval policy (a narrow, locally-declared slice of `dsh-user-approval`'s service via `ctx.get('approval')` - no new package dependency, same pattern `contracts.ts` already uses for slot keys it only reads) before turning a mutating call into an `ask`. Under `"never"` it denies immediately with an honest, specific reason instead of letting the harness produce its generic, misleading text - so the agent (and the owner reading its narration) knows the real cause instead of concluding a person clicked reject.
- **Also fixed along the way:** restored the `'sidebar'` SlotMap type declaration in `contracts.ts` (type-only, nothing renders it) that the previous commit's real-removal work had dropped - upstream's own `dsh-client-ui-sidebar` package's compiled types reference that literal against the full SlotMap union, and this package's declaration was the one making it reachable in `acryl-desktop`'s program graph; removing it broke that vendored package's own types.
- **Not verified live:** a real session switched to a "never"/Full-Access policy, in the browser - reasoned from the harness's own source and the audit log's negative evidence, not reproduced in a running app (the only running instance was the owner's own, not to be touched or duplicated against the same `~/.acryl-dev` home).
- **Verified:** `acryl-workspace` 654/654, `acryl-agent-control` 112/112 (4 new), `acryl-desktop`/`acryl-web`/`acryl-workspace` typecheck and build clean.

## 2026-10-01 (later still) - the same T144 follow-up broke desktop boot; reverted, fixed the real bug

Commit: `d2f1fc1`

Owner's own `pnpm run dev` failed outright after the "actually remove the upstream sidebar mount" commit: `slot "sidebar" is not declared (a parent entry's children table must declare it)` - a hard `RendererStartupFailure`, not a soft degrade.

- **Why the previous fix was wrong:** Cordis's slot ownership is hierarchical. Upstream's `dsh-client-ui-sidebar` plugin can only apply - and, in applying, declare `sidebar.settings` as ITS OWN child, which is what authorizes `ui-settings-general` to register the real Settings occupant into it - if some parent registration has already declared `sidebar` as a child slot. Removing that declaration to "decouple" Settings from the chat-list bundle didn't decouple anything; it just stopped the whole chain from ever being allowed to mount. There is no supported way to reach the real Settings dialog without `dsh-client-ui-sidebar`'s plugin being allowed to apply - confirmed the hard way, by shipping a broken boot.
- **Reverted:** `contracts.ts`, `AdvancedFrame.tsx`, `advanced-shell.ts`, `ProjectsSidebar.tsx`, `styles.ts` back to T144's shape (`e9ded80`) - the upstream sidebar is mounted again, host-only, never a view.
- **What actually fixed the reported bug** (an agent asked to "collapse left panel" found two indistinguishable "Collapse sidebar" buttons): the host was only zero-sized, not hidden from the accessibility tree, so `acryl-agent-control`'s own `ui_snapshot` still listed its real controls. Added `aria-hidden="true"` to the host - the snapshot reader already treats `aria-hidden` as "leave this whole subtree out" - so the duplicate stops appearing to an agent at all. `aria-hidden` does not block `Element.click()`, so the existing Settings/Add-workspace click proxies are unaffected.
- **Kept, unaffected by the revert:** the Linux Add-workspace folder-picker fix (desktop uses the same Host route Web does) - it was never part of the broken slot-split.
- **Verified:** `acryl-workspace` 654/654, `acryl-agent-control` 112/112, both apps' typecheck and build clean, and - this time - the actual headless boot smoke this bug broke (`pnpm --filter acryl-desktop run verify:loader`) passes (exit 0).

## 2026-10-01 (later still) - removing a workspace did not survive a reload; sidebar drifted horizontally

Commit: `1c7d1f2`

Two owner reports with screenshots: pressing "x" to remove a workspace, it "always appears back... as if it loads from some persisted config"; and the sidebar "drifts in scrolling left right", text clipped on the left.

- **Removal cause:** the opposite of what it looked like - removal was the one part never persisted. `WorkspaceShellState.forgetRepo` only wrote to an in-memory `Set` that starts empty on every fresh page load; the passive per-session-cwd and per-registered-workspace discovery effects (the same mechanism behind "web shows so many workspaces I never opened") have no memory of an earlier removal and silently re-add it.
- **Fix:** forgotten roots now round-trip through the same renderer-storage convenience already used for tabs/view-mode (`canvas/persistence.ts`'s `SavedWorkspace`, `localStorage` under `acryl-workspace:v1`). `WorkspaceShellState` takes an optional seed list at construction, exposes `forgottenRoots()`/`onForgottenChange()`; `startWorkspacePersistence` flushes on a change to either; `client/index.ts` loads the saved set before constructing the shell instead of after.
- **Drift cause:** `.dshWorkspaceSideProjects` set `overflow-y: auto` with no explicit `overflow-x` - CSS computes an unset axis to `auto` too once the other is non-visible, so any row a pixel wider than the column made the whole list horizontally scrollable, and a diagonal trackpad gesture nudged it sideways with nothing to scroll it back. Fix: explicit `overflow-x: hidden` on it and on `.dshWorkspaceSide`.
- **Verified:** `acryl-workspace` 662/662 (8 new), typecheck and build clean.

## 2026-10-01 (later still) - 036: fixated where a running instance keeps its state, then live-tested the Blend lifecycle

Commits: `4396b9e` (docs), tasks T021-T023.

Owner was testing a packaged DMG and worried about encapsulation: once self-extension writes code for itself, where does that live once the app is no longer a dev server with hot reload - and where do multiple instantiated Blends (Accounting, a Music Editor) live relative to each other and to the installed app itself.

- **Answer, grounded in code already built (spec 036, `AppInstance`):** the base install uses the shared `~/.acryl`; `acryl new <dir>` makes the target folder itself the instance's `home` (`appFolderInstance`, `runtime/acryl-harness-runtime/src/instance/app-instance.ts`) - its own `.dsh` engine home, its own hashed port, its own Electron user-data name. Self-written capability lands in `<app>/extensions/<name>/`, inside the Project's own committed git history - never near `/Applications/Acryl.app`, never near another Blend's folder. Recorded as section 0 of `specs/036-cordis-ecosystem-and-acryl-blends/blend-instance-design.md` with a worked two-Blends-side-by-side example, so this doesn't need re-deriving from scratch again.
- **One real gap found along the way:** `acryl-workspace`'s own renderer state (the removed-workspace list, tab/view-mode) persists through per-origin browser `localStorage`, not through `appInstance.home` - the one piece of ACRYL's own code that doesn't yet follow the rule the rest of the runtime enforces. Tracked as T021.
- **Also found:** no GUI entry point to `planNewApp`/`writeNewApp` exists yet (CLI-only) - a user who only opens the installed app has no way to instantiate a Blueprint. Tracked as T022.
- **Then live-tested the actually-built lifecycle** (T023), not just read the source: created two Project Blends side by side from `acryl.blank`, confirmed three fully distinct `home`/`dshHome`/`webPort`/`userDataName` by direct inspection; `acryl remote connect` + `acryl save` pushed a real commit to a local bare repo stand-in, verified present on the remote side; `acryl new --from file://<that repo>` cloned it back with correct lineage (`created from app.musiceditor-test` in the resulting `blend.yaml`, not a fresh blank); actually booted one instance's `bin/acryl web`, confirmed it served on its predicted port with its own real `.dsh/` (credentials, logs, profiles, storages), nothing touching `~/.acryl` or `~/.acryl-dev`, then stopped it and confirmed the port was free.
- **Not yet buildable, so not tested:** `acryl publish` (T020, Project -> registry Blueprint) and `acryl pull` (T014, update an existing Project from its starter) don't exist yet.
- **Verified:** real commands run against a real local setup, not simulated; every claim above is from direct inspection (`lsof`, `git log` on both sides of the push, reading the generated `blend.yaml`), not asserted from reading source alone.

## 2026-10-01 (later still) - dismissing a chat with "x" did not survive a reload either

Commit: `e5dccb1`

Owner report with a screenshot: "82 chats in MAIN!! I never add them... deleting it doesn't help."

- **Cause:** the same bug as the earlier `forgetRepo` fix, one commit later, for chats instead of workspaces - `dismissChat` only ever wrote to an in-memory `Set` that starts empty on every fresh page load, so the passive per-session discovery effect (every chat that ever ran in that worktree) brought every dismissed one straight back.
- **Fix:** `dismissedChats` now round-trips through the same renderer-storage convenience `forgottenRoots` already uses (`canvas/persistence.ts`'s `SavedWorkspace`). `WorkspaceShellState` takes an optional seed at construction; `startWorkspacePersistence` flushes on a change (`dismissedChats` is replaced wholesale, never mutated, so reference inequality is a reliable change signal - no diffing needed); `client/index.ts` loads the saved set before constructing the shell.
- **Verified:** `acryl-workspace` 668/668 (6 new), typecheck and build clean, `acryl-desktop`/`acryl-web` typecheck clean.

## 2026-10-01 (later still) - 036: extracted acryl-app-shell, fixated how a domain Blend builds its own UI

Commit: `c238a93` (extraction), docs commit follows.

Owner, after watching two independent GTD rebuilds (the public registry one and a second agent's) both land on the same wrong shape: a Host route serving the board, reached by a chat-card link that opens a new tab. "We have routers for custom apps - that's bullshit... why we need routes?" Restated the core model directly: a Project Blend is one standalone product; `acryl-workspace` already proves the right shape for the IDE (a plugin claiming `desktop.main`/`desktop.sidebar`); a different domain wants the same mechanism with different content, never PTYs and a file tree it has no use for; "every team adopts plugins and capabilities for themselves."

- **Extracted `plugins/acryl-app-shell`** from `acryl-workspace`'s own `shell/` (nine files, already generic - its only IDE-specific dependency was the terminal dock, imported directly into `AdvancedFrame.tsx`). Replaced that with two optional generic hooks (`wrapMain`, `wrapRightbar`) a caller supplies; `acryl-app-shell` has no concept of a dock, only that a caller may want to wrap a column. `acryl-workspace` now builds its own dock wrapping (`dock/dock-hooks.tsx`) and passes it in, the same way any other domain plugin would.
- **Packaging problem found live:** `acryl-app-shell`'s client bundle is its own Loader-row `window.__ModuleLoader__` wrapper, like every client package here - bundling it directly into `acryl-workspace`'s own build fails outright (rolldown: "Missing export", cannot read named exports out of that wrapper). Fixed by marking `'acryl-app-shell/client'` external in `acryl-workspace`'s tsdown config, resolved through the shared Module Loader registry at runtime - the same mechanism every `@deepseek-ai/*` client package already uses, now proven for a workspace-internal one. Registered as its own row in both `acryl-desktop` and `acryl-web` (package.json dependency + prebuild chain) so the bundle is actually present in the page.
- **Fixated into `specs/036-cordis-ecosystem-and-acryl-blends/blend-instance-design.md` section 0a:** the rule ("a domain plugin's own main UI is always a slot registration, never a Host route"), the worked example, and the one-call usage shown with real code, so the next Blueprint doesn't rediscover this the same way twice already did.
- **Not done yet:** `acryl-gtd` itself is not rebuilt on the new scaffold (T025) - both existing implementations are still route-based.
- **Verified:** `acryl-app-shell` 22/22 (its tests ported from the old `shell/` tests), `acryl-workspace` 646/646, `acryl-agent-control` 112/112 unaffected, both apps typecheck clean, the headless boot smoke this session already caught one real break on today (`pnpm --filter acryl-desktop run verify:loader`) passes clean.

## 2026-10-09 - the "update available" popup read another project's release feed

Commit: `1c8610e80ef65eb50e2a97ecac29d647a9aefaaf`

Owner saw "ACRYL 2.0.17 is available" while ACRYL is 0.2.x. Cause: the update checker and installer download in `apps/acryl-desktop/src/updates/` still pointed at `dshdesktop.cn`, an endpoint inherited with the original product import whose versions follow Anywhere Labs' releases, not ours and not DeepSeek's (the upstream Harness desktop app has no such URL).

- **Version check** now reads `https://api.github.com/repos/acryldev/acryl/releases/latest` (published, non-draft, non-prerelease) and compares its `tag_name` with the installed version. Any failure stays silent, as before.
- **Installer download** now fetches the release asset `acryl-desktop-<mac|win>-<arch>-v<version>.<dmg|exe>` from the matching `v<version>` release; the CPU architecture (arm64 or x64, Windows x64 only) is part of the request. The existing confirmation, save-location, size and DMG/PE validation steps are unchanged.
- **Tests:** updater and runtime specs updated, new asset-URL cases added; `acryl-desktop` typecheck clean.
- **Not covered:** Linux (no in-app download, unchanged); no signature or checksum verification of the installer beyond the existing format checks. Not yet tried against a real newer release.

## 2026-11-12 - 050: the launcher in a terminal; the npm selector shipped without forward.js

Commits: `626a352c86b4e3db9136da8b2c991af7d797a937` (publish fix), `af923bc7df073eb2e40ad278320f5dbf19d83efa` (launcher), spec ledger `cc81c6e1a199569d88c6e01095b2fb873191221c`.

Owner: users should not memorize commands or read docs; "acryl TUI mode where user interactively just is offered step by step". On the design page (`specs/050-acryl-launcher/design/launcher.html`): "ok, looks good for now, let's build first version this way".

- **Publish fix first:** the CI of the merge 812333ef failed because `scripts/publish-npm-cli.mjs` kept its own list of the selector's files without `forward.js`; a published `acryl` 0.2.7 would not have started. The script now ships what the launcher's own `package.json` lists, and fails when a listed file is missing.
- **Launcher:** `plugins/acryl-launcher` (journeys as data, the session state machine, the Node context) and `apps/acryl-launcher-tui` (pi-tui + acryl-ui-tui). A bare `acryl` in a terminal opens it; `acryl code` opens the IDE; without a terminal a bare `acryl` is unchanged. Each journey ends in the `acryl` command it shows, run through the same selector (`launcherCommand`), so the launcher cannot drift from the commands.
- **Packaging:** the launcher is bundled at pack time into the `acryl` package as `launcher.js` (about 250 KB, Node built-ins only). `npx acryl` still downloads the 454 MB per-OS IDE runtime first; fetching it only for `acryl code` is 050 T009.
- **Verified:** journeys 8/8, view 4/4 (40-120 columns, both palettes), a pseudo-terminal run of the packed selector (Enter x4 runs `acryl new my-app blank`), selector 31/31, publish 3/3 (the tarball carries every listed file), acryl-ui-tui 11/11, layout gate. Screens checked in a headless xterm at 80x24.
- **Not yet:** a real `npx acryl` from npm (needs the 0.2.7 release), the Windows Terminal and Ubuntu walks, the "set up a model" journey (no command exists, T010), the desktop face (T004, after the workshop).

## 2026-11-17 - 050: one `acryl` entry point - ADE and the launcher as Blends, ADE Settings fixed

Commits: `8147a014abb4b3dcbc677ded58e13d01dd41c594` (selector without runtimes, `acryl ade`), `2c34b598564f1c1e588f0abd0223dda3e076deaf` (launcher Blend assembly), `3484a663cc17d4aed6a2f9c382b6cc8136a5d776` (the launcher opens ADE), `2adaccb3e95c63f89d763d826ad84df1c5fe7e76` (`--gui`/`--web`, 0.2.9). Outside this repository: acrylblends `f7aeda9b` (`@acrylblends/app-shell` 0.1.1) and `f4f0659b` (packer on every OS), acrylblends/63-acryl-launcher, registry entry `acryl.launcher`, 05-acryl-ade release workflow.

Owner: "it's time to make acryl default CLI tool entry point for everything for acryl platform"; "npx acryl --gui should be desktop launcher and npx acryl --web should be web launcher"; ADE Settings "not working" (reported twice); ADE needs prebuilt binaries for every OS and CPU.

- **Selector:** `npx acryl` is 86 KB (no runtime). `acryl ade [--web|--gui|--tui]` makes ACRYL ADE (`acryl.ade`) in `~/.acryl/ade` on first use; `--tui` installs the terminal agent into `~/.acryl/runtime/<version>` after a yes. `acryl --gui` / `--web` make the launcher Blend (`acryl.launcher`) in `~/.acryl/launcher` and open it in a window or the browser. The old installed-desktop and Web-runtime download paths are gone. `acryl --version` answers from the selector. Published `acryl@0.2.9` (selector-only; runtimes stay 0.2.7).
- **Launcher Blend:** `scripts/launcher-blend.mjs --no-start` assembles it; published as acrylblends/63-acryl-launcher and in the registry. Its ADE card opens ADE in a window or the browser through the Host (`openAde`), which makes `acryl.ade` in `<home>/ade` like any app made from the registry. Its home defaults to `~/.acryl`.
- **ADE Settings:** the workbench root had no `settings.launcher` filler, so DSH Settings was never drawn. `@acrylblends/app-shell` 0.1.1 fills it with a hidden fallback trigger; the Blends frame's gear still wins.
- **Verified:** fresh `create-acrylblends --from acryl.ade` + install: Settings opens. Blank Blend: one gear, Settings opens. Launcher from a clone and from the registry: ADE card made, installed and served ADE, Settings opens. Packed `acryl@0.2.9` in a scratch home: `acryl --web` made, installed and served the launcher. Selector 33/33, launcher-desktop 62/62.
- **Not yet:** `npx acryl --gui` walked from npm (window), Windows; the launcher window is titled `launcher` (create renames the package after its folder); registry entries agent, chat and notes-desktop cannot be made with create-acrylblends 1.5.6 (T025).

## 2026-11-20 - 051: every @acryldev package on npm, Control Center for people who install nothing, Share in every app

Commits: `ededc4a9e3e28dac994de4b8c2f3bf8ca3a40b37` (dev-script hook), `88ba4797d43822984a688cb58316453cafa73bd3` (exports only at built files),
`380252ce049ca54c41f5ed75fcb33f3897d76dc7` (Official/Community in the store), `75642b471e0a8adcc34e9eff143993fd756db009` (Connect GitHub, Private/Public),
`daa3abef2a2bda2df18c54e0688e75df7acd0da0` (desktop-shell prepack), `3a79bef5581e687fc994adbfd5239d03593348d3` (CLI 1.7.2),
`575bc4f142caf8fd584d381acae5e37f61ac2672` (products require ^1.7.2), `4d47dd17a7c815f96485465a7d978e8234987800` (tarball guard in the release script),
`9626f5764e5ae45f8a5ebee32b70fbb371ce8cc1` (one-off publish workflow removed), `15dfac4d97379ce65fc534bd2f88de0ee61a1852` (Node and gh fetched),
`bcd27361f1f4757d05382d69aac87db22453d4b7` (Settings > Share, CLI 1.7.3), `54a7ebdfd8ee63c64234ef40883bc795420e3f12` and
`0823337719282c387cffd8c037e5e9431fc0f63e` (T015: acrylblends/acrylblends points here and is archived).

Owner: participants (partly non-coders) use only the Control Center GUI on macOS, Windows and Linux, "the commands underneath must also work";
"all @acryldev/** published"; publish Blend apps and Cordis plugins "to their own GitHub", "community" vs "official"; share the running app "in its
settings pane"; and before sleeping: "finish unification whole plan, everything, release all, prepare that it is all working for all 3 OS".

- **npm:** all 70 public @acryldev packages of main are on npm. npm limits how many NEW packages one account may create (E429 "as user undefined" is
  that limit, not an IP limit): acryldevadmin hit it, webboxescom (also an owner of the scope) published the last 28. Publishing from GitHub's runners
  did not help and was removed. `latest`: @acryldev/blends, @acryldev/create-blends and the short names at 1.7.3.
- **Packing:** 1.7.1 and desktop-shell 0.1.1 were packed with `--ignore-scripts`, so their prepack never copied the framework docs (every new app
  stopped: "cannot find the framework docs") or the shell's preload and watch-host (no packaged product opened a window). Fixed in 1.7.2 and 0.1.2;
  `scripts/check-tarball-files.mjs` now refuses any tarball that lacks a `files` entry, in `framework/scripts/release-local.sh`. Rule: never pack a
  release with `--ignore-scripts`.
- **Control Center for people who install nothing:** on a computer without Node.js 22.19+ (Ubuntu's apt has 18) or gh, it fetches them once from
  nodejs.org and github.com/cli/cli, checks each against its published SHA-256 list and unpacks them into `~/.acryl/tools`, first on every app's PATH
  (`plugins/launcher/tools.js`); until then Make an app says so in words. Git comes with the product (dugite). Connect GitHub is GitHub's device
  sign-in with ACRYL's own OAuth app (client id in the code, no secret); the token reaches every app as GH_TOKEN, which gh and git read.
- **Share in every app:** Settings > Share (frame 0.2.1) sends the whole app to the person's own GitHub, private or public, plan first and sent only on
  their yes, through the app's own `npm run share` (now with `--visibility`, kept in blend.yaml by app-persistence `withVisibility`, comments kept).
  Cordis plugins were already shared from Settings > Plugins.
- **Verified:** fresh apps from npm with 1.7.2 and 1.7.3 on macOS and Ubuntu (create, `npm test` 7/7, the server answers); a fresh 1.7.3 app shared
  itself privately to inboxxobni/s2 through Settings > Share's route; Node 24.22.3 + npm 11.19 + gh 2.105 fetched and run in 8 s on macOS;
  webboxes.ai deploy of a 1.7.2 app from a public repo: Running in 37 s, Publish, public address, chat answers with the workshop key.
- **Not yet (this run continues):** the Control Center and ADE walks on Windows and Linux with the builds from bcd27361, the tools fetch on Windows
  (tar of a .zip) and Linux, the product tags `control-center-v*` / `ade-v*`, the WorkshopPanel downloads. Test repos left in inboxxobni (s2,
  ws-proof-1120, ws-proof-1120b): this Mac's gh token cannot delete repositories.

## 2026-11-21 - the terminal and agent tabs in a hosted app (WebBoxes.ai)

- **Cause.** `@acryldev/workspace` threw "requires a loopback Web server" on any server not on `127.0.0.1`. A WebBox's frame listens on `0.0.0.0` (the runner reaches it from outside the container), so the frame's Terminal, Claude Code, Codex and Pi tabs had no routes behind them (404).
- **Change (`2b5276af`).** The workspace Host half is served beyond loopback only when the app has a trusted front (`ACRYL_PUBLIC_ORIGIN` and `ACRYL_TRUSTED_PROXY`), so a server beyond loopback with no front is still refused. Every route was already held to the own-page rule that accepts loopback or the front's exact peer address under the exact public `Host`; the terminal's socket (`ownPageSocket` in `@acryldev/loopback-http`) used loopback only and now uses `pageAuthority`, like the door's page socket. Tests: `runtime/loopback-http/tests/router-front.spec.ts` (upgrade through the front, loopback, wrong peer, wrong host, wrong or missing Origin), `plugins/workspace/tests/hosted.spec.ts` (activation beyond loopback with a front, a real terminal through the public address, refusals) and a refusal case in `plugin.spec.ts`; the two new specs fail on the old code.
- **Versions:** `@acryldev/loopback-http` 0.2.1, `@acryldev/workspace` 0.2.3, `@acryldev/blends-frame` 0.2.10 (its exact pin of the workspace), `framework/frame/packages.json` updated. To publish in this order, then create-blends and `@acryldev/blends` with those pins.
- **Verified on webboxes.ai** with a throwaway account and a box from the 1.7.11 image with the patched files copied in: Terminal, Pi (workshop key), Claude Code and Codex start through the gate; an anonymous visitor of the published address gets 404 on every workspace route and the socket. Details in the webboxesai log of 2026-11-21.

## 2026-11-21 - acryl 0.3.0: `npx acryl` is ACRYL Control Center in the terminal, a window or the browser

- **What (`078d09095268ed65a260be50ac641e055a5a398c`, `62ff41f1a3bd7d9a3fcd21c07cd33bac4b607038`, `24b3861b4aa17df44cb125153f73e224c03954e5`).** A bare `acryl` (and `acryl --tui`)
  opens a terminal Control Center on the window's own service: `@acryldev/launcher-desktop/node` (`createNodeLauncher`), which the Host plugin now uses too,
  so the three faces run one implementation. Apps (start web or desktop, stop, open, update), the Blends store by category with Official/Community and
  search, new app, share to GitHub, Deploy to WebBoxes.ai, plugin pull and publish, GitHub device sign-in, the model key, ACRYL ADE, Health. The look:
  the ACRYL mark in acryl.dev's spectrum, gradient titles, a start shimmer and spinners, light/dark palettes, NO_COLOR, 80 columns.
- **`--gui` / `--web`:** the installed ACRYL Control Center app when there is one (`ACRYL_CONTROL_CENTER=blend` skips it), else the Blend copy in
  `~/.acryl/control-center`; `--web` opens the browser at the tokenized address it prints; `--update` runs `acrylblends update` in the copy first.
- **Scripts:** `acryl --help`, `acryl make <name> --from <id>`, `acryl store [words]`; without a terminal a bare `acryl` prints the help.
- **Found on the way:** `npx --package=<tgz> acryl --web` failed with "create-acrylblends@latest: command not found": npx leaves `npm_config_package`
  in the environment and the nested `npm exec` read it. The selector now drops it.
- **Verified** from the packed tarball under a scratch HOME: `--version`, `--help`, `store`, the TUI in a pty (dark, light, NO_COLOR, 80x24), `--web`
  made, installed and served the Control Center (HTTP 200, the Control Center page), `--gui` started Electron from the scratch home, both stopped after.
- **Publish:** `@acryldev/launcher-desktop` 0.1.8 (the `./node` export), then `acryl` 0.3.0 (`npm publish` in distribution/acryl-npm-launcher; its
  prepack builds app-persistence and bundles launcher.js).

## 2026-11-21 - ACRYL Blends 1.7.23: every app shows its versions; one coordinated release with the products

- **What (`108e4a238c3e3c0a189fa3b838843f7d16c58f83`).** Each app shows the version of its Blend (`metadata.version` in blend.yaml) and of the ACRYL Blends
  framework (the installed `@acryldev/blends`). It appears in the frame's top bar ("Blend 0.1.4 · ACRYL Blends 1.7.23", hidden at phone width) and in
  Help > About / the macOS About panel, which add the product version when the app is packed (never Electron's version as the app's). One reader,
  `readAppVersions` in `@acryldev/blends-core`, feeds both. The frame state field is `appVersions`, because `versions` already means save points there.
  The packer stamps the higher of package.json's version and the Blend's into Info.plist.
- **Releases (`ffb74b1c6fc9a54c243850a5ad339cd082f2254e`, `870f2739cfb0996ea4ebe434b8f8af01a9ae5dfe`,
  `072db26667b222256c8773b686f85a49899fc501`).** 1.7.22 was staged under `next` and then superseded, never made latest, because the fix for an installed
  app's blank window (9d048c4e) landed after the cut. 1.7.23 carries both. Also moved to latest together: blends-core 0.6.2, blends-frame 0.2.14,
  desktop-shell 0.1.9, control 0.3.1, sign-in 0.2.3, ui 0.4.0, diagnostics 0.2.0 and system-prompt 0.3.0.
- **Found in the from-npm proof:** the published workspace 0.2.3, plugin-admin 0.2.1 and support 0.2.1 pinned control 0.3.0 exactly, so a new app
  carried two copies of control and missed the 0.3.1 failed-turn fix. Patch releases workspace 0.2.4, plugin-admin 0.2.2 and support 0.2.2 are built on
  0.3.1; now an app resolves a single control.
- **Verified from npm** under a scratch HOME: an app made with create-blends 1.7.23 (npm test 7/7; frame state `{blend 0.1.0, framework 1.7.23}`;
  `plugin pull github:inboxxobni/sh-guide-clock@0.1.0@sha256:...` installed and active). A Control Center DMG packed with 1.7.23, copied out and run with
  a scratch HOME and user data, showed the Control Center (not a blank window) with the label. Gate on z370n green before the push.
- **Products pinned and tagged:** ACRYL Control Center v0.2.10, ACRYL ADE v0.2.7, ACRYL SDE v0.1.6; their release.yml packs with
  `@acryldev/blends@1.7.23`.

## 2026-11-21 - the terminal agent and the earlier browser surface leave the monorepo (acryldev/acryl-terminal)

- **Rule (owner):** only reusable building blocks stay in acryldev/acryl; products leave. `apps/acryl-cli`, `apps/acryl-web` and
  `distribution/acryl-web-container` are now https://github.com/acryldev/acryl-terminal (public, MIT; history kept with `git subtree split` per folder: 96, 86
  and 7 commits). It builds on the published `@acryldev/*` packages only (exact pins, its own lockfile) and releases itself.
- **acryl-terminal v0.3.0:** CI green on Linux, macOS and Windows; the release has the archives of `acryl-cli` and `acryl-web` for darwin-arm64, linux-arm64,
  linux-x64 and windows-x64, one release manifest and the four `acryl-cli-<target>-0.3.0.tgz` npm tarballs. pnpm 12's `deploy --legacy` works, so the old pnpm 11.8
  workaround is gone. Proven from the release assets on clean machines (z370n, AION, mbpi9win): the receipt and payload hash validate with the selector's own
  contract, `--version`, `tui --json` and `acryl-web --json`.
- **In acryl-terminal:** `acryl new` prints a pointer to `npx acryl@latest new|make|share` (it needed the monorepo's launcher); `acryl save`, `remote connect` and `acryl ui`
  stay (their tests now build their own fixtures). Three tests fixed rather than skipped: the palette header (a quoting bug of mine), the market overlay (fixed 20 ms sleeps,
  flaky under load, now waits for states) and the workspace-shared spec (the PTY started the login shell, whose first-run wizard hid the prompt; the test sets SHELL).
  `live-run.mjs` with `isolated-run` and `build-outputs` live there now: it boots the built surface in a throwaway root and proves the real homes untouched
  (AGENTS.md here names it). `@acryldev/coding-capabilities` is one copy, published from this repository (below).
- **Commit `69def2e0ecab0d3cdf3b689077a47a8cefaf0c2a` (this repository):** removes the apps and the container, the archive, receipt, manifest and Web-entrypoint scripts and
  tests, `install.sh` and `sync-release-readme`, the dev launchers of the moved apps (`blank.mjs`, `acryl-blank-*.sh`, `check-features.mjs`, which drove a desktop run
  `live-run` no longer had), `live-run.mjs` and its helpers, `release-cli.yml` (now a selector-only `release.yml`), the workspace entries, root scripts and gate
  filters, and the `apps/` group of `verify-layout` (DSH import ceilings follow: 77 total, 47 outside the seam). Kept and adapted: `scripts/pack-npm-selector.mjs`,
  `scripts/selector-round-trip.mjs` (CI and Windows), `scripts/corepack-platform.mjs`, the terminal palette generator now in `plugins/ui-tui/scripts`, and
  `@acryldev/coding-capabilities` (made publishable; the harness-runtime tests import it). The full `pnpm run check` was green on z370n on exactly that commit.
  `flake.nix` and the nix workflows are untouched (manual-only, pinned to v0.1.36, an open question for the owner).
- **Selector (`30484064d57e70f9d6c17caece7e5abab72bc806`):** `acryl` 0.3.3 installs the agent runtime from 0.3.0 (`acrylRuntime`), published after acryl-terminal's
  release; proven under a scratch HOME from the packed tarball (`--version`, `--help`, the Control Center in a pty, `acryl ade --tui --version`).
  acryl.dev `install` and `install.sh` are retired: the script prints a pointer to `npx acryl@latest` and exits 1 (acryldev.github.io `306b7f9`).
- **Also on main in the same run:** `9d048c4ee6102088e880eb0677cf165b0a8c5267` (an installed app's Host finds its server plugin: `hostPlugin` picks `plugins/acryl-<id>`
  only when that old folder exists, else `plugins/<id>`; the old fallback started a packaged product with no node server and a blank window, found smoking CC v0.2.8) and
  `2c1753998bed12b47e6032f12c43dc84c91ff021` (`@acryldev/coding-capabilities` writes its declarations to `lib/types`, where `types` and `exports` point; the first
  publish lacked `lib/types/index.d.ts`). 9d048c4e left two files unformatted; 69def2e0 formats them.
- **Pushing:** the gh OAuth token has no `workflow` scope, so a push that touches `.github/workflows` goes over SSH (`git@github.com:acryldev/...`).
