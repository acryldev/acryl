# Tasks: ACRYL Technical Debt, Refactoring & Stability

**Feature**: `specs/001-acryl-refactor-improvements-and-tech-debt/` | **Type**: standing debt ledger
**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [proof/architecture-guardrails.mjs](./proof/architecture-guardrails.mjs), [acceptance/README.md](./acceptance/README.md)

**Conventions**
- `[P]` = parallelizable (disjoint files, no incomplete-task dependency).
- `[G#]` = the guardrail in `proof/architecture-guardrails.mjs` this task turns green.
- Work directly on `main`, focused green commits, `corepack pnpm` only, explicit `git add` paths. After each implementation commit add a `docs/DEVELOPMENT-LOG.md` checkpoint in a separate docs commit.
- **The acceptance criterion of every task is the test it points to.** Look up the exact test file + run command in [acceptance/README.md](./acceptance/README.md). Run it; when it passes, the task is done. Every architecture task is also covered by:
  `node specs/001-acryl-refactor-improvements-and-tech-debt/proof/architecture-guardrails.mjs`

- **2026-12-18 audit:** every open task below was checked against `origin/main` and the sibling repositories it moved to (`acryl-terminal`, the `acrylblends` app/framework repositories). A task closed as `[x]` carries a `Status (2026-12-18)` line naming its proof, its supersession or its new home; a task still `[ ]` carries the next step found. The history above each status line is unchanged.

---

## Phase 0 — Hygiene & stability (Track A) [blocks every architecture move]

**Purpose:** the workspace and gate must be trustworthy before logic moves.

- [x] T001 Run a workspace install so the plain headless gate works without `CI=true`.
  - Why: `corepack pnpm --filter acryl-cli run typecheck` currently exits 1 at a pnpm deps-status pre-check (`pnpm install --production`); it only passes with `CI=true` (R11).
  - Depends on: none.
  - RED/GREEN proof: `corepack pnpm --filter acryl-cli run typecheck` (no `CI=true`) → RED now (exit 1) → GREEN after install (exit 0).
  - Acceptance test: `corepack pnpm run verify` → `Acceptance/README.md` T001. Green when the plain (no `CI=true`) gate passes.

- [x] T002 [P] Commit the uncommitted test with the behavior it covers.
  - Why: `acryl-cli/tests/tui/login-preview.spec.ts` is untracked (never committed) (R12).
  - Depends on: none.
  - RED/GREEN proof: `git status --short acryl-cli/tests/tui/login-preview.spec.ts` → shows `??` (RED) → then tracked (GREEN).
  - Acceptance test: `corepack pnpm --filter acryl-cli run test` → `Acceptance/README.md` T002. Green when the test is tracked and passes.

- [x] T003 Reconcile the DeepSeek Harness submodule pointer so `gitlink == upstream.json == checkout`.
  - Why: `git submodule status` shows `+b4c7f9a…` differing from the recorded gitlink (`cd5ef81`) and `upstream.json.commit` (`c389f96`) (R13a).
  - Depends on: none.
  - RED/GREEN proof: `node specs/001-.../proof/architecture-guardrails.mjs` → G10 FAIL (RED) → G10 PASS (GREEN).
  - Acceptance test: guardrail `G10` + `corepack pnpm run check:layout` → `Acceptance/README.md` T003. Green when `G10 PASS` and layout gate passes.

- [x] T004 [P] Extend the `runtimePackageVersion` family check to every manifest declaring `dsh-*` deps.
  - Why: the family check covers only `acryl-desktop` today; `acryl-cli`/`acryl-web`/`acryl-harness-runtime` are convention-only (R14a).
  - Depends on: none. Touches `scripts/verify-layout.mjs`.
  - RED/GREEN proof: `corepack pnpm run check:layout` passes; a deliberately off-family `acryl-cli` `dsh-*` pin fails the gate.
  - Acceptance test: `corepack pnpm run check:layout` → `Acceptance/README.md` T004. Green when every manifest `dsh-*` dep is gate-enforced.

- [x] T005 [P] Make the shipped-presets submodule read a loud, gate-checked dependency.
  - Why: `deepseek-harness/packages/preset/agent-presets/presets` is a soft `existsSync` read; a missing submodule silently shrinks `/presets` (R14b).
  - Depends on: none. Touches `scripts/verify-layout.mjs` + CI config.
  - RED/GREEN proof: `corepack pnpm run check:layout` passes with the submodule initialized; surfaces a loud warning/failure when the preset dir is absent.
  - Acceptance test: `corepack pnpm run check:layout` → `Acceptance/README.md` T005. Green when a missing preset source cannot silently degrade `/presets`.

- [x] T006 [P] Move `scripts/web-run.mjs` → `acryl-web/bin/dev-run.mjs` for launcher symmetry.
  - Why: each surface owns its launcher (the TUI moved to `acryl-cli/bin/dev-run.mjs`) (R14c).
  - Depends on: none. Touches `acryl-web/` + root `package.json`.
  - RED/GREEN proof: `corepack pnpm run web` boots through the new launcher; `acryl-web` typecheck/build pass.
  - Acceptance test: `corepack pnpm --filter acryl-web run build` + `corepack pnpm run web` → `Acceptance/README.md` T006. Green when web boots via `acryl-web/bin/dev-run.mjs`.

- [x] T007 Reconcile the `specs/024-acryl-cli-login` ledger with the shipped two-step design.
  - Why: the spec still describes the single-list `/login [provider]` model; the shipped product is a two-step auth-type chooser + fuzzy search + `ctrl+p` custom-provider jump (R10).
  - Depends on: none. Touches `specs/024-acryl-cli-login/{spec,plan,tasks}.md`.
  - RED/GREEN proof: `node specs/001-.../proof/architecture-guardrails.mjs` → G9 FAIL (RED) → G9 PASS (GREEN).
  - Acceptance test: guardrail `G9` → `Acceptance/README.md` T007. Green when `G9 PASS`.

- [x] T008 Close Phase 0: run the full gate, update this ledger's checklists, add a dev-log checkpoint.
  - Why: confirms the workspace is trustworthy before Track B.
  - Depends on: T001–T007.
  - RED/GREEN proof: `corepack pnpm run check` and `corepack pnpm run check:layout` pass; guardrail script shows only Track B items RED.
  - Acceptance test: `corepack pnpm run check` + guardrail script → `Acceptance/README.md` T008. Green when Track A fully green and only Track B items are RED.

**Checkpoint:** workspace install clean, gate green, submodule consistent, spec reconciled, no uncommitted test.

---

## Phase 1 — The boundary move (R1/R2/R3/R4)

**Purpose:** move the credential/authorization domain logic out of the terminal surface. **Default `dsh`/`acryl` behavior must not change** (regression gate: existing `acryl-cli` and `acryl-web` tests stay green).

**Target acceptance tests (write these in `acryl-control/tests/`; see [`acceptance/README.md`](./acceptance/README.md) for the exact assertions):**
- `credential-projection.spec.ts` (T009/T010/T012)
- `authorization-service.spec.ts` (T011)

- [x] T009 [P] Define `AuthMethod` (`'oauth' | 'api-key'`) and the typed `CredentialProjection` read-model type in `acryl-control`.
  - Why: the concept is duplicated 4× and the seam uses `string` (R5); the projection needs a shared shape (R3).
  - Depends on: none. Touches `acryl-control/src/contracts/session.ts` (or a new `credentials.ts`).
  - RED/GREEN proof: `corepack pnpm --filter acryl-control run typecheck` passes.
  - Acceptance test: `corepack pnpm --filter acryl-control run test -- credential-projection` → `Acceptance/README.md` T009. Green when `AuthMethod` is exported and `CredentialProjection` has one field set (`hasCredential`, `hasSettingsProfile`, `isLive`, `authMethod`).

- [x] T010 Implement the `CredentialProjection` service (read-model) in `acryl-control`.
  - Why: `/login` and `/model` each re-join `ctx.llm` + `ctx.settings` + `ctx.credentials` independently today (R1/R3).
  - Depends on: T009.
  - RED/GREEN proof: `corepack pnpm --filter acryl-control run test -- credential-projection` (stub llm/settings/credentials; assert the joined row).
  - Acceptance test: `corepack pnpm --filter acryl-control run test -- credential-projection` → `Acceptance/README.md` T010. Green when the projection returns the joined row with `authMethod`/`isLive` and `configured` appears once per row.

- [x] T011 Implement `AuthorizationService.begin()` in `acryl-control`.
  - Why: the surface currently runs the whole interaction and persists display names (R1/R2).
  - Depends on: T009.
  - RED/GREEN proof: `corepack pnpm --filter acryl-control run test -- authorization-service` (stub `authorization`; assert forwards + event).
  - Acceptance test: `corepack pnpm --filter acryl-control run test -- authorization-service` → `Acceptance/README.md` T011. Green when `begin` forwards `{key, method, interaction}` and emits `credential.changed`.

- [x] T012 Emit and subscribe to `credential.changed` instead of `refreshCredentialState()`.
  - Why: the shotgun re-fetch of both overlays (R4).
  - Depends on: T010/T011.
  - RED/GREEN proof: guardrail `G8` green; add a test that a `credential.changed` event invalidates only the affected consumer.
  - Acceptance test: guardrail `G8` + `corepack pnpm --filter acryl-control run test -- credential-projection` → `Acceptance/README.md` T012. Green when `G8 PASS` and no dual reload loop.

- [x] T013 Migrate `/login` and `/model` read paths to consume `CredentialProjection` (delete the surface's own join logic).
  - Why: remove `computeProviderRows`/`loadAuthorizationFlows` duplicate joins from `session.ts` (R1).
  - Depends on: T010.
  - RED/GREEN proof: `corepack pnpm --filter acryl-cli run typecheck` + guardrail `G1` (FAIL while `session.ts` defines the functions → PASS after removal).
  - Acceptance test: guardrail `G1` + `corepack pnpm --filter acryl-cli run typecheck` → `Acceptance/README.md` T013. Green when `G1 PASS` (session.ts no longer defines the joins).

- [x] T014 Route `beginAuthorization` through `AuthorizationService`; delete the `-oauth` display-name rewrite and the retroactive repair loop; render `authMethod` as a badge.
  - Why: the suffix encodes internal state into the visible name and drives a repair loop (R2).
  - Depends on: T011.
  - RED/GREEN proof: guardrail `G2` FAIL (7 `-oauth`) → PASS (0); `corepack pnpm --filter acryl-cli run typecheck` green.
  - Acceptance test: guardrail `G2` + `corepack pnpm --filter acryl-cli run test` → `Acceptance/README.md` T014. Green when `G2 PASS` (0 `-oauth`) and `authMethod` renders as a badge.

- [x] T015 Remove the surface's duplicated `ensureProviderActivated` copy once the service owns activation.
  - Why: it is a second implementation of provider activation in the surface (R1).
  - Depends on: T014.
  - RED/GREEN proof: guardrail `G1` stays GREEN; `corepack pnpm --filter acryl-cli run test` green.
  - Acceptance test: guardrail `G1` + `corepack pnpm --filter acryl-cli run test` → `Acceptance/README.md` T015. Green when one activation path exists.

**Checkpoint:** guardrails G1, G2, G8 green; surface is a pure presenter of credential/auth state.

---

## Phase 2 — Type the domain concepts (R5/R9)

- [x] T016 [P] Use the exported `AuthMethod` at the action seam and delete the local `AuthType` + duplicated unions.
  - Why: 4 `'oauth' | 'api-key'` declarations + `method?: string` (R5).
  - Depends on: T009.
  - RED/GREEN proof: guardrail `G4` FAIL → PASS (`authMethod` declarations ≤ 1, seam typed).
  - Acceptance test: guardrail `G4` + `corepack pnpm --filter acryl-cli run typecheck` → `Acceptance/README.md` T016. Green when `G4 PASS` and `beginAuthorization(key, method: AuthMethod)`.

- [x] T017 [P] Remove `: any` on every runtime service handle in `acryl-cli/src`; use typed `ctx.get(...)` or a typed port.
  - Why: 19 `: any` defeat the typed contract (R9).
  - Depends on: Phase 1.
  - RED/GREEN proof: `corepack pnpm --filter acryl-cli run typecheck` green + `grep -c ': any' acryl-cli/src/tui-app/session.ts` → 19 (RED) → 0 (GREEN).
  - Acceptance test: guardrail `G3` + `corepack pnpm --filter acryl-cli run typecheck` → `Acceptance/README.md` T017. Green when `G3 PASS` (0 `: any`).

**Checkpoint:** guardrails G3, G4 green.

---

## Phase 3 — UI/state hygiene (R6/R7/R8)

- [x] T018 Make `render()` pure: compute the step/auto-skip decision during the data transition, not inside `render`.
  - Why: `render()` mutates component state; the `autoSkipChecked` latch prevents re-evaluation (R6).
  - Depends on: Phase 1.
  - RED/GREEN proof: guardrail `G6` FAIL → PASS; `corepack pnpm --filter acryl-cli run test` green.
  - Acceptance test: guardrail `G6` + `corepack pnpm --filter acryl-cli run test` → `Acceptance/README.md` T018. Green when `G6 PASS` (render is pure).

- [x] T019 Extract `listWindow`/`visibleRange` into one narrow, owned helper used by both overlays.
  - Why: duplicated container-slicing algorithm (R7).
  - Depends on: none (parallel with T018).
  - RED/GREEN proof: guardrail `G5` FAIL (2+2 defs) → PASS (≤1 each).
  - Acceptance test: guardrail `G5` + `corepack pnpm --filter acryl-cli run typecheck` → `Acceptance/README.md` T019. Green when `G5 PASS` (one definition of each).

- [x] T020 Refactor `LoginOverlay` view state into a discriminated union (`{kind:'authType'} | {kind:'list'} | {kind:'prompt'}`).
  - Why: the 9-field loose cluster can drift inconsistent (R8).
  - Depends on: T018.
  - RED/GREEN proof: guardrail `G7` FAIL → PASS; overlay tests green.
  - Acceptance test: guardrail `G7` + `corepack pnpm --filter acryl-cli run test` → `Acceptance/README.md` T020. Green when `G7 PASS` (discriminated-union view state).

**Checkpoint:** guardrails G5, G6, G7 green.

---

## Phase 4 — Cross-surface / optional maintenance

- [x] T021 [P] Align `runtimePackageVersion === sourceVersion` at each `upstream:update`.
  - Why: presets read from a newer source than the runtime consumes (R13b). Optional consistency upgrade.
  - Depends on: T003/T004.
  - RED/GREEN proof: `corepack pnpm run check:layout` passes; `upstream.json` versions equal.
  - Acceptance test: `corepack pnpm run check:layout` → `Acceptance/README.md` T021. Green when versions equal and gate passes.

- [x] T022 [P] Start the `acryl-desktop` → `acryl-harness-runtime` composition drain (M3 scoped note).
  - Why: Desktop composes the harness itself (own boot, 131 direct `dsh-*` deps) instead of through the shared factory (R14d/M3).
  - Depends on: `specs/028-harness-engine-swap` M2-slice-alpha + a scoped M3 ledger. **Not started in this ledger**; record scope and dependency here.
  - RED/GREEN proof: n/a (blocked) — mark PENDING with dependency note.
  - Acceptance test: none (PENDING) — `Acceptance/README.md` T022 records the M3 dependency; no parallel runtime introduced.
  - **Status (2026-12-18): Superseded.** `apps/acryl-desktop` left this repository in `e74ae84be` for `acryldev/acryl-desktop`, and the current desktop products live in `acrylblends/63-acryl-control-center`, `05-acryl-ade` and `05-acryl-sde` on the shared framework and `@acryldev/desktop-shell`; there is no `acryl-desktop` composition here to drain.

---

## Phase 5 — Proof & ledger close

- [x] T023 Wire the guardrail script into the test gate so the architectural move can't regress.
  - Why: proofs must be durable, not one-off (Laws: mechanism carries the guarantee).
  - Depends on: Phase 1–3 green.
  - RED/GREEN proof: add `node .../proof/architecture-guardrails.mjs` to `scripts/`/CI; guardrails stay GREEN on every run.
  - Acceptance test: guardrail script wired to CI → `Acceptance/README.md` T023. Green when guardrails run green on every CI run.

- [x] T024 Close the ledger: run all guardrails to green, record evidence, mark tasks done, add the dev-log checkpoint.
  - Why: the ledger is the source of truth and must not appear active when closed.
  - Depends on: all.
  - RED/GREEN proof: guardrail script exits 0; `corepack pnpm run check` green; `git status` clean for the moved code.
  - Acceptance test: guardrail script (exit 0) + `corepack pnpm run check` → `Acceptance/README.md` T024. Green when `SC-001..SC-012` met and evidence linked.

---

## Dependencies

```text
Phase 0 (T001-T008)                          [BLOCKS all architecture moves]
   └─> Phase 1 / boundary (T009-T015)        [G1,G2,G8]
          ├─> Phase 2 / typing (T016-T017)   [G3,G4]
          └─> Phase 3 / state (T018-T020)    [G5,G6,G7]
   └─> Phase 4 / optional (T021-T022)        (T021 after T003/T004; T022 blocked by M3 ledger)
Phase 5 (T023-T024)                          (after the phases it evidences)
```

- Within Phase 0: T002/T004/T005/T006 parallel; T003/T007 independent; T001 first.
- Within Phase 1: T009 → T010 → T011 → T012; T013, T014, T015 after T010/T011.
- Phase 2 and Phase 3 are independent of each other once Phase 1 lands.

## Parallel opportunities

- Phase 0: T002, T004, T005, T006 in parallel.
- Phase 1: T009 first; then T010/T011 partly parallel.
- Phase 2 vs Phase 3: independent.

## Implementation strategy

**MVP = Phase 0 + Phase 1.** That removes the highest-risk boundary violations
(the surface owning credential state and the `-oauth` hack) with zero behavior
regression. Phase 2/3 (typing + UI hygiene) harden it; Phase 4/5 are optional /
close-out. Each phase is its own checkpoint commit, and each commit keeps the
headless gate green. The acceptance criterion for every task is the test it
points to in [`acceptance/README.md`](./acceptance/README.md).

---

## Phase 6 — Upstream-latest migrations (DSH + pi-tui) [PENDING user decision]

**Purpose:** advance ACRYL onto the latest published harness/TUI family. Both are
feasible but **both break version-pinned local patches**, so each is a controlled
migration, not a bump. **Blocked on the user's call**: patch strategy
(upstream / keep-as-pnpm-patch / maintain-fork) and sequencing (now vs after M9).
See `research.md` finding R15.

- [x] T025 [P] Resolve the patch strategy for the four failing DSH patches
  (`dsh-llm-deepseek`, `dsh-client-ui-directory-picker-browse`,
  `dsh-client-ui-trajectory`, `dsh-sandbox-windows-acl`) — upstream vs re-gen vs fork.
  - Why: every future bump re-hits them (R15).
  - Depends on: none (decision).
  - RED/GREEN proof: patch-strategy recorded; the `patch --dry-run` probe per package.
  - Acceptance: a recorded decision that makes future bumps deterministic.
  - **Status (2026-12-18): Superseded.** The four patches for the 0.1.x family are gone. The current 0.2.0-rc.2 patch set is managed as pnpm `patchedDependencies` (`pnpm-workspace.yaml:89-100`, `patches/`, re-ported in `95ff28909`).

- [x] T026 [P] Bump the runtime family `@deepseek-ai/dsh-*` → `0.1.5-alpha.1` and re-port
  the failing patches; update `upstream.json.runtimePackageVersion` + manifests + lockfile.
  - Why: make the surfaces run the latest harness (R15). Do NOT change the submodule pin alone.
  - Depends on: T025 (patch strategy) + M9 sequencing decision.
  - RED/GREEN proof: `corepack pnpm install` + `corepack pnpm run check` (full gate) + `pnpm run debt:check` stays green.
  - Acceptance: every `dsh-*` dep == `0.1.5-alpha.1`, all patches apply, gate green.
  - **Status (2026-12-18): Superseded.** 0.1.5-alpha.1 was overtaken: `upstream.json` and the manifests pin `0.2.0-rc.2` (`639ed015397290b3745d163aafe02ffee4aa3f84`), with the matching patches in `patches/`.

- [x] T027 [P] Bump `@earendil-works/pi-tui` → `0.85.1` and re-port the `tui-alt-screen` patch;
  keep it an npm dependency (add a read-only reference submodule only if visibility is wanted).
  - Why: latest TUI renderer (R15). Do NOT wire submodule source into the build.
  - Depends on: T025 (patch strategy).
  - RED/GREEN proof: `corepack pnpm --filter acryl-cli run typecheck` + TUI PTY smoke.
  - Acceptance: pi-tui == `0.85.1`, patch applies, TUI boots and passes PTY smoke.

**Checkpoint (Phase 6):** DSH family and pi-tui both on latest, patches re-ported, gate green.
  - **Status (2026-12-18): Superseded.** pi-tui 0.85.1 was overtaken: `plugins/ui-tui/package.json` is on `1.1.0` and `patches/@earendil-works__pi-tui@1.1.0.patch` is re-ported (`8c1326dc6`).

## Phase 7 - Prompt and tool-definition size [REMINDER, not scheduled]

Recorded 2026-09-26 from the owner's first real chat on ACRYL Web (screenshots of the turn-usage and context-usage popovers).
Fine for now; review later and see whether it can be trimmed.

**What was measured** (same model, `deepseek-flash`, 1M context):

| | System prompt | Tool definitions | Notes |
|---|---|---|---|
| Stock DSH Desktop (default DeepSeek Harness) | about 2.6K tok | about 7.3K tok | reference |
| ACRYL Web (first turn) | about 4.6K tok | about 8.7K tok | about 2.0K more system prompt, about 1.4K more tool definitions |

The very first turn of "what model are you and what tools do you have" reported 41,873 tok of usage (18,693 uncached input, 22,400 cached
input, 780 output of which 200 reasoning; cache hit 54.5%). The context popover on the same session showed about 18.9K of 1M in use
(system prompt 4.6K, tools 8.7K, messages 6.7K). The cost is paid on every turn until the provider cache warms, so it matters most on
short sessions and on cheaper or smaller-context models.

**Suspected sources (from the composition, to be confirmed by measuring):**
- ACRYL's own system prompt shaping (`acryl-system-prompt`: the tagged, pi.dev-style layout and identity) on top of the harness sections.
- The extension router section (`acryl:extension-router`) that points the agent at ACRYL's routed docs and examples.
- The self-extension tool definitions: `acryl_extension_lookup`, `acryl_verify_plugin`, `acryl_install_plugin`, `acryl_list_plugins`,
  `acryl_remove_plugin`, `acryl_prepare_publish`, and `acryl_workspace_status`.

- [x] T028 Measure, do not guess: dump per-section token counts of the system prompt and per-tool definition token counts for the Web, **Done 2026-09-26: `docs/system-prompt/budget.md` (per section, per tool, Web and CLI; Desktop shares the Web engine), regenerated by the existing dump command.**
  Desktop and CLI compositions (the existing `dump:system-prompt` script and `captureSystemPrompt` already produce the raw text under
  `docs/system-prompt/current`), and record the table next to the stock DSH numbers above.
  - Acceptance: a checked-in table of tokens per section and per tool, for each surface, reproducible by one command.
- [x] T029 Decide what can shrink, keeping behavior: candidates are shorter router text, tighter tool descriptions and parameter docs, **Done 2026-09-26 as a proposal, not applied: `prompt-size-proposal.md` (five changes with savings and risk; the first four save about 1,250 tokens).**
  merging `acryl_workspace_status` into the prompt or dropping it, and exposing the self-extension tools only when the user is
  extending ACRYL (a lazy or on-demand tool set) instead of on every turn.
  - Acceptance: a reviewed proposal with the expected savings per change and the behavior risk of each.
- [x] T030 Add a budget guard once trimmed: extend the existing prompt-shape drift test with a token ceiling for the system prompt and the **Done 2026-09-26: ceilings in `plugins/acryl-system-prompt/drift/budget.json`, enforced by `system-prompt-shape.spec.ts`; unit tests prove it fails when either total grows.**
  tool definitions, so growth is a deliberate decision, not an accident.
  - Acceptance: the test fails when either total grows past the agreed ceiling without updating it.

## Phase 8 — Marketing and documentation presentation [cosmetic, requested 2026-09-28]

**Purpose:** the public-facing surfaces undersell the product as it actually stands today; no code changes, copy and
presentation only.

- [x] T031 Rewrite the four public-facing surfaces to reflect ACRYL's current, actual best ideas with catchy, simple,
      marketing-effective explanations that make someone want to try the product on first read:
  - `README.md` at the root of `github.com/acryldev/acryl`
  - the `acryldev.github.io` marketing site
  - the `acrylblends.github.io` marketing site (Blends)
  - the `cordisplugins.github.io` marketing site (the plugin ecosystem)
  - Why: owner request — these are cosmetic/copy only, not new functionality, but they are the first thing a
    prospective user or contributor sees, and currently undersell what the product already does.
  - Depends on: none. Purely additive copy/presentation work; touches no application code.
  - Acceptance: each of the four surfaces reviewed and approved by the owner (no automated test — this is editorial,
    not behavioral).
  - Delivered 2026-09-29, all four pushed: README rewrite (acryl@a176d18, agent-continuity hero, canvas tiles,
    33-agent roster, Agent Control, Blends; README.en.md synced, bilingual gate green), acryldev.github.io@0d411e9
    (hero flip, Agent Control section, diff/kanban tiles; typecheck + 42 tests pass), acrylblends.github.io@f216d16
    (hero ecosystem hook; build passes), cordisplugins.github.io@2f3f205 (hero lede names what plugins become;
    build passes). Owner approval recorded by the push request itself.


## Phase 9 - Upstream Desktop adoption assessment and harness update [requested 2026-10-02]

**Purpose:** decide what to adapt from upstream DeepSeek Harness's own Desktop (research R16) and move ACRYL to the latest harness in an isolated branch, without touching `main`'s running state.

**Standing invariants for every Phase 9/10 task (owner direction, R20/R22, 2026-10-02):**
- **One shared runtime, three surfaces.** There is exactly one DSH-based agent runtime (`runtime/acryl-harness-runtime`), reused by all three surfaces (CLI/TUI, Desktop, Web) through the `createAcrylEngineHost` seam. Re-attachment must not fork engine, composition, or profile logic per surface; surface code stays a thin presenter over the shared runtime (the T022 composition drain is the same rule for Desktop).
- **Three-surface parity is recorded, not assumed.** Every Phase 9/10 task states its answer for each of the three surfaces - web, desktop, CLI TUI - in its R-note: full parity, a surface-native equivalent (e.g. a pi-tui worker view instead of a canvas tab), or an explicit N/A with the reason (e.g. graphical-only). "It should work there" is not an answer; each claimed surface gets one real check.
- **No new direct `@deepseek-ai/dsh-*` reference outside the engine seam** (`runtime/acryl-harness-runtime`). Every re-attach task reports the direct-reference count before/after; a rise needs a recorded reason in `research.md` (T039 turns this into a CI guard).
- **Prefer an ACRYL plugin/row over patching an upstream package** (R22 rule 3); prefer adopting an upstream package over rebuilding a capability ACRYL already has, after a recorded decision (T042).
- **DSH chat is one agent, not the app.** Nothing re-attached may make the DSH engine load-bearing for the other agents or surfaces (T043 proves it).

- [x] T032 Create a separate worktree and branch for the harness update (not `main`), with its own isolated ACRYL home.
  - Delivered 2026-10-02: branch `harness-latest-2026-10`, worktree `../acryl.worktrees/harness-latest-2026-10`, created from `main` at `9813939`. No ACRYL process has been run from it, so no home is touched yet.
  - Why: the update touches the submodule pin, lockfile and patches; `main` has another session working and a running dev app.
  - Depends on: none.
  - Acceptance: a branch and worktree exist; no file under `main`'s checkout or `~/.acryl*` homes is changed by running it.
- [x] T033 On that branch, advance the `deepseek-harness` submodule to the latest upstream and record what no longer applies: per-package `patch --dry-run` result, typecheck result, and the list of API changes ACRYL touches.
  - Why: R15 found about half of ACRYL's version-pinned patches fail across a bump; the pin is now 4,381 commits behind upstream `master`.
  - Depends on: T032, T025 (patch strategy decision; a dry-run report can be produced before it).
  - Acceptance: a written report in this spec's `research.md`; no merge to `main`.
  - Partly delivered 2026-10-02 (report in `research.md` R17): submodule checked out at upstream `dsh-v0.2.0-rc.2` in the worktree (uncommitted), patch dry-run done, npm availability of all 213 pinned packages checked. Typecheck and API-change list not done: six pinned packages no longer exist upstream (R17), which needs a decision first.
  - **Status (2026-12-18): Done.** Report in `research.md` R17, R18 and R24-R26; the migration landed in `95ff28909` and `upstream.json` now pins the 0.2.0-rc.2 commit `639ed015397290b3745d163aafe02ffee4aa3f84` with its re-ported `patches/`.
- [x] T034 Decide the patch strategy (T025) using the T033 report.
  - Depends on: T033. Acceptance: decision recorded.
  - **Status (2026-12-18): Done.** Decision recorded in `research.md` R22 rule 3 (prefer an ACRYL plugin; keep local upstream patches to a minimum) and implemented as the pnpm patches in `pnpm-workspace.yaml:89-100`.
- [x] T035a Rename the four likely-renamed packages (R18: sidebar-textpreview, workflow-worker-thread, code-runtime and code-runtime-worker-thread, agent-presets), re-port the one failing patch, bump the runtime family on the branch (completes T026 for the new target), then run the full gate.
  - Depends on: T034. Acceptance: `corepack pnpm run check` green on the branch.
  - **Status (2026-12-18): Done.** `95ff28909` moved the pins, renames and patches to 0.2.0-rc.2; the current manifests and `pnpm-lock.yaml` carry `0.2.0-rc.2` and the renamed packages (`dsh-agent-preset-registry`, `dsh-ptc-runtime`, `dsh-ptc-runtime-node`, `dsh-workflow-ptc`, `dsh-client-ui-sidebar-documentpreview`).
- [x] T035b (delivered 2026-10-02, R21 and R25: `plugins/acryl-settings`) Decide and implement ACRYL's non-secret settings home now that upstream removed `dsh-settings-file` (R18): adopt profile-owned live configuration, or keep a local file-backed provider. Covers `apps/acryl-desktop/src/profile.ts`, the market settings tests and existing `~/.acryl*/.dsh/settings.yaml` files (migration).
  - Depends on: T033. Decide before T035a bumps manifests. Acceptance: a recorded decision, then a boot on the branch that reads and writes settings with an existing home copy.
- [x] T036 Stage A (delivered 2026-10-02, evidence in research.md R20): run stock, unmodified DSH `0.2.0-rc.2` (published `@deepseek-ai/dsh`, web and its own Desktop) in an isolated home and port, and record that it boots, shows its own default sidebar, and starts a chat (R19).
  - Why: the owner direction is to take the 0.2 runtime first and re-attach ACRYL's results afterwards.
  - Depends on: none. Acceptance: boot evidence recorded in `research.md`; process stopped and port confirmed free.
- [x] T036b Stage B, first step: on the branch, add a DSH `0.2.0-rc.2` engine definition behind the existing `createAcrylEngineHost` seam, then re-attach one ACRYL surface piece (the workspace shell with the Tab Stripe) and one WebSocket route (the terminal stream) to it in an isolated home, and list what breaks (R20).
  - Depends on: T035b (settings home), R18 package mappings. Acceptance: pass, or a recorded list of blockers (row names, slots, origin checks); `main` unchanged.
  - **Status (2026-12-18): Done.** `runtime/harness-runtime/src/engine-dsh.ts` builds the DSH 0.2 engine definition behind `createAcrylEngineHost` (`engine-host.ts`); the boot and re-attach results are recorded in `research.md` R25-R27.
- [ ] T037 Decide per idea in R16 ("worth adapting") which to take: staged install with rollback, single signed update unit and feed, state lock, no exposed port. Write each as a task or reject it with a reason.
  - Depends on: T035, T036. Acceptance: decision recorded in `research.md`.
  - **Status (2026-12-18): Open.** Next: record the adopt/reject decision for each R16 idea in `research.md` (no decision is recorded there yet; the current shell already has an updater with SHA-256 digests in `plugins/desktop-shell/updater.ts`, a single-instance lock in `plugins/desktop-shell/main.ts:201`, and staged Program updates in `plugins/desktop-shell/prepare.ts`).
- [x] T038 Add the missing platform native packages (`@deepseek-ai/node-addon-system-darwin-arm64`, `-darwin-x64`, and the Linux ones) to `apps/acryl-desktop/package.json` and the lockfile; fix the stale `node-pty` path in `apps/acryl-desktop/scripts/mac-universal.ts`; add a packaged-app check that every `optionalDependencies` platform package of an unpacked native addon is present.
  - Why: found 2026-10-01; the packaged app could not resume sessions.
  - Depends on: none (can go to `main` independently). Acceptance: a built DMG resumes a session, and the new check fails when a platform package is dropped.
  - **Status (2026-12-18): Superseded.** `apps/acryl-desktop` left the repository in `e74ae84be`; `mac-universal.ts` is gone, the root lock/workspace now carry the `@deepseek-ai/node-addon-system-*` platform packages (`pnpm-workspace.yaml:342-345`), and `framework/scripts/pack-blank-engine.mjs:100-115` picks each target's optional platform siblings when packing a product.

- [ ] T039 Decouple ACRYL from `@deepseek-ai/dsh-*` package names (R22): list every ACRYL source file and manifest that names a DSH package or row id outside the engine seam, move each behind the seam or a Cordis contract, and add a guard that fails when a new such reference appears outside the seam.
  - Why: upstream changes a lot (R17 to R19); the durable asset is the Cordis plugin system, and the DSH chat is one agent among others (R22).
  - Depends on: T036b (so the seam is exercised first). Acceptance: a count of direct references before and after, an allowlist in the guard, and the guard in the CI gate.
  - **Status (2026-12-18): Open.** Next: lower the remaining 48 direct DSH import lines outside the seam (the guard and ratchet are in `scripts/verify-layout.mjs:253-302`, ceiling `{ total: 78, outsideSeam: 48 }`).

- [x] T040 Fix the lockfile tooling (R23): pnpm 11.11.0 never finishes resolving `electron-builder`; either move the pinned `packageManager` (and the CI and docs that name 11.11.0) to a version that resolves it, or report the hang to pnpm, and document the relock workaround until then.
  - Repro (2026-10-03): `corepack pnpm install --no-frozen-lockfile` in the repo root stalls after `Progress: resolved 1367, reused 1258, downloaded 0, added 0` for 10+ minutes (killed at 580 s), exit 124, no error. Same tree relocks in about 10 s with `node ~/.cache/node/corepack/v1/pnpm/11.8.0/bin/pnpm.cjs install --lockfile-only --no-frozen-lockfile --ignore-scripts --config.manage-package-manager-versions=false`; the resulting lockfile has an unchanged header and a frozen install under 11.11.0 reads it (`b34dc54`). Also seen: a corrupt metadata cache entry (`ERR_PNPM_CACHE_MISSING_AFTER_304`) that `--cache-dir <scratch>` avoids. Risk until fixed: a developer running a plain install may hang; CI uses frozen installs and is unaffected.
  - Depends on: none. Acceptance: `pnpm install --lockfile-only --no-frozen-lockfile` finishes and writes the lockfile with the pinned version on a clean checkout.
  - **Status (2026-12-18): Done.** The root uses `pnpm@12.14.0` (`package.json:7`, commit `eb96faea0`); the 11.11.0 relock hang is no longer the pinned toolchain.

- [x] T041 Re-attachment ledger (owner direction 2026-10-02: detach first, boot 0.2 minimal, re-attach one feature at a time): one row per ACRYL feature, each with an explicit **attach decision** (ACRYL-owned row | adopt upstream package, per T042 | DSH slot), a depends-on, and an acceptance (its pre-0.2 test green on the branch). Re-attach one row per commit, gate green per commit; the shared-runtime and no-new-dsh-reference invariants above apply to every row.
  - Why: without the per-feature decision recorded up front, re-attach silently re-couples to DSH internals (R22 rule 2).
  - Depends on: T036b (first re-attach proves the path), T042 (overlap decisions feed the decision column). Acceptance: every row has a recorded decision and its acceptance test passes on the branch.
  - **The ledger** (execution order; detached pieces named as in the branch's DETACHED notes; statuses from R25/R26, 2026-10-02):

    | # | Feature (detached piece) | Attach decision | Depends on | Acceptance on branch | Status (R26) |
    |---|---|---|---|---|---|
    | 1 | `acryl-shortcuts` + `acryl-mount-anchors` | **decide in T042 first**: 0.2 ships its own shortcuts service that collides with `acryl-shortcuts` - adopt upstream's service and keep ACRYL's only for its additions, or keep ACRYL's row and disable upstream's. Recorded in research.md before any code | T042 | `plugins/acryl-shortcuts` and `plugins/acryl-mount-anchors` tests green; only one shortcuts service active in the composed profile | DONE (R28): both plugins mount on upstream's `ctx.shortcuts` service (palette Cmd/Ctrl+Shift+P, mount-anchor inspector); only one shortcuts service active; suites green |
    | 2a | Session-store adapter for `acryl-workspace` (R24 break 2: `SessionListState.current`/`ISessions.open` removed; upstream's contract is view-owner `retain()` reference counting). ACRYL's tab strip already is a view owner: it tracks its own current tab and calls `retain` | ACRYL-owned row (adapter inside `acryl-workspace`, no new dsh-* refs outside the seam) | none after T036b | `acryl-workspace` builds with 0 TS errors; session navigation unit tests green | DONE (R26: `sessions/main-session.ts`, `retain(target, {source:'mainView'})`, current from `retainedBy`; 646/646) |
    | 2b | Tab Stripe + multi-chat "Chats of AcrylDSH" + workspace left panel | ACRYL-owned row (replaces upstream's default left panel per R20) | 2a | the workspace/projects/sessions client specs green; a booted surface shows the tab strip and chats panel driving real sessions | DONE (R26: full frame on Web - browser-verified - and Desktop; layout implements 0.2's whole `ILayout`, renders upstream's keyed `main` panels) |
    | 2c | Development Canvas | ACRYL-owned row | 2b | canvas specs green; canvas mounts live session tiles in a booted surface | DONE (R27 live, web): a chat tile mounts with upstream's composer |
    | 2d | PTYs / terminal tabs | ACRYL-owned row | 2b | terminal-tab specs green; a PTY opens and streams in a booted surface | DONE (R27 live, web): terminal tab opens and streams; `echo ACRYL-PTY-$((6*7))` returned `ACRYL-PTY-42` |
    | 3 | Desktop settings page + `acryl-workspace`'s own palette command for settings | ACRYL-owned UI on the already-working `acryl-settings` service (T035b revised decision); not upstream's settings UI | acryl-settings (done, T035b) | Desktop settings page renders and persists a preference across restart in an isolated home | DONE (R27): settings page over `acryl-settings`; palette command via the shortcuts service (R28) |
    | 4 | Windows ACL pwsh sandbox | ACRYL-owned row (Windows-only; independent) | none | sandbox specs green on Windows CI or recorded as untestable-here with a manual check | BLOCKED-EXTERNAL: helpers split into `windows-acl-adaptation.ts` (type-correct); the executor re-port needs a Windows machine |
    | 5 | TUI preset roster | map to upstream `agent-preset-registry` (renamed in R18); ACRYL keeps its roster composition, upstream owns the registry | none | `/presets` in the TUI lists the full roster again; preset specs green | DONE (R26 defect 4: TUI composition layers the four `presets/*.patch.yml` files from `dsh-web-app`) |
    | 6 | Agent Control (specs 040/041: in-page `ui_*` tools, `acryl control` CLI, agent toolset) | ACRYL-owned rows (it is the M3 surface, T044) | 2a (sessions), 3 (settings) | spec 041's acceptance commands pass against the 0.2 engine on web and CLI | TESTS GREEN (agent-control suite passes); spec 041 live acceptance pending |
    | 7 | Blends + market on the 0.2 engine | ACRYL-owned rows (Cordis-native by design, specs 033/036) | 2b | blend snapshot/apply round-trip and market install specs green on the branch | TESTS GREEN (market suite passes); blend round-trip live acceptance pending |

  - Rows 1, 4, 5 are independent of the 2a-2d chain and can go in parallel. Rows 6-7 close the surface; T044 then proves parity across agents.
  - Not re-attached without a recorded owner decision: nothing. Every detached piece lands in a row above or gets an explicit "dropped, reason" line in research.md.
  - **Status (2026-12-18): Superseded.** The ledger rows were recorded in R26-R28 and the branch work was superseded by the landed 0.2.0-rc.2 engine and the monorepo split; the one still-open row (Windows ACL pwsh sandbox) is tracked by T061, and the features now live in `plugins/` and `framework/`.

- [x] T042 (plugin manager reachable in the ACRYL frame since `db2c496`, R39; the other packages still need a per-package check by opening the page, not by reading the decision) Upstream overlap decisions (R24 tail): read upstream 0.2's new `shortcuts`/`ui-shortcuts`, `ui-dockkit`, `ui-sidebar-*`, `config-editor`, `plugin-manager` packages and record adopt-vs-keep per package against ACRYL's own (`acryl-shortcuts`, the workspace shell, the market) **before** re-building anything ACRYL already has.
  - Why: porting `acryl-shortcuts` while upstream ships an equivalent would be unrecorded duplication; the reverse (dropping an ACRYL differentiator by accident) is equally possible.
  - Depends on: none (reading only). Acceptance: a decision per package in `research.md`, each naming what ACRYL keeps as its own and why.
  - **Status (2026-12-18): Done.** Decisions recorded in `research.md` R25 (overlap table), R27 (Models/Settings and `config-editor` adopted) and R39/R40 (Plugins page reachable since `db2c496`); the installed-app test in the 2026-10-16 development log installed quick-notes 0.3.0 through DSH's Plugins page.

- [x] T045 Re-claim the two documented R26 skips: (a) the `acryl-ui` `fields.tsx` provenance check, skipped because upstream moved and renamed the file - re-extract it against 0.2's layout; (b) the DeepSeek tool-call delta guard, now an `it.todo` because 0.2 uses a Messages transport the old chat-completions mock cannot reach - re-point the guard at the Messages transport or record a live-key check.
  - Why: skips and todos are where coverage quietly dies; both guard real regressions ACRYL has shipped before.
  - Depends on: none. Acceptance: both checks active again (or a recorded reason each why the guard moved, in research.md).

**Checkpoint (Phase 9):** branch on the latest harness with a recorded patch report; adoption decisions written down.

---

## Phase 10 - Cordis-first target architecture (M2/M3) [owner direction 2026-10-02]

**Purpose:** land where R20/R22 point: ACRYL is a Cordis-based framework owning its surfaces; the DSH chat is one agent/driver among others; agents can extend ACRYL itself. Phase 9 gets the 0.2 engine running; this phase proves the engine is a guest, not the foundation.

- [x] T043 (chat scope done, platform seam open: see R29, T046-T049) DSH-is-optional proof (M2): boot the app on the branch with the DSH engine definition absent or disabled and a non-DSH agent (Claude Code, Codex, or Pi, via the 040/041 agent-control surface) driving a session; then re-attach the DSH chat as a tab type beside the other agents, not as load-bearing infrastructure.
  - Why: R22 - "AcrylDSH chat is one agent, one of the builders"; a user can rely entirely on their own agents and never open the DSH chat. If the app cannot boot or other agents cannot work without the DSH engine, the seam is not real yet.
  - Depends on: T041 (surfaces re-attached), spec 028 M-slices as needed. Acceptance: a recorded boot in `research.md`: engine off, other agent works, surfaces alive; then engine on as one tab type.

- [ ] T044 (cell 4 of R30 closed, R33; remaining key cells listed there) Agent self-hosting parity (M3): on the 0.2 engine, an agent can install, author, and hot-reload an ACRYL plugin through the same surface that existed on 0.1.5alpha (`acryl-plugin-context` + `livePluginActivation` + the plugin-lifecycle store + Agent Control), on all three surfaces sharing the one runtime.
  - Why: owner direction - every agent (not just the built-in chat) should eventually write and hot-reload its own ACRYL plugins and self-update ACRYL's own plugins; this parity was achieved on 0.1.5alpha and must survive the engine swap.
  - Depends on: T041 (Agent Control and Blends re-attached). Acceptance: a parity matrix in `research.md` (Claude Code, Codex, Pi x CLI, Desktop, Web) showing plugin install/author/hot-reload working through the agent surface on the 0.2 engine.

**Checkpoint (Phase 10):** the DSH engine demonstrably optional, the DSH chat one tab type, agents extending ACRYL on the 0.2 runtime at 0.1.5alpha parity.
  - **Status (2026-12-18): Open.** Next: finish the parity matrix in `research.md` (R30/R33 filled the Web and Desktop no-model rows and Claude Code live through the gateway; Codex, Pi, Desktop GUI and TUI rows are unrun). Current proof: `runtime/harness-runtime/tests/agent-self-hosting.spec.ts` and `plugins/agent-control/src/host/tools-gateway/`.

- [x] T046 Platform seam (S1 done, S2 done in `8d6d649` (R35), S3 done in `83cbbef` (R36), S4 own-host spec next; S1 had been partly done in `f7f4302`, `bf30978`, `4f72b5e`: ratchet in place, file primitives and the `acrylWeb` port; remaining S1: the tools port T055 and the home-path uses T056; then S2, S3; R34; R29; mini-design posted as R31, awaiting owner decisions 1-4 there before any code; proposed split T046a S1 host ports, T046b S2 projects owned by ACRYL, T046c S3 client facade, T046d S4 own host spec): the web server, session store, typert gateway and client frame still come from the DSH profile, so a boot with no DSH engine at all has no frame. Decide the ACRYL-owned host for the frame (the Blends framework host) and move it behind `createAcrylEngineHost`; the progress metric is the count of direct `@deepseek-ai/dsh*` import lines in non-test source (180 on 2026-10-03; T043 added none).
  - **Status (2026-12-18): Done.** The own-host inversion landed in the framework (`framework/docs/plans/ide-host-inversion.md`, `framework/scripts/verify-ide-host.mjs`: no DSH web row mounted) and M7/M8 were recorded 2026-10-28; the DSH import ratchet is enforced in `scripts/verify-layout.mjs:253-302` at 78 total / 48 outside the seam.
- [x] T047 With the chat off, hide the "AcrylDSH Chat" tab and its composer (R29 finding 1): the client keeps offering a composer whose backend is parked. Needs a capability signal the client can read, not a DOM workaround. Done in `f6c7ab9` (R30): the host reports `{ chat }` from the live composition (`/api/acryl-workspace/capabilities`, reading the `agents` service per request), the canvas starts on a terminal, the chat entries and new-chat buttons are hidden, and adding a project no longer tries to open a chat. Proven live both ways.
- [x] T048 (Claude Code stream-json transport done in `83c11e1`, R31; Codex and ACP not written; mounting and driving it from a surface is T052) Non-DSH agent transports (R29 finding 2): the `claude`, `codex` and `acp` providers in `acryl-control` register with no transport (`transport-unavailable`), so the only bring-your-own-agent path today is a terminal tab. Wire at least one real structured transport (Claude Code stream-json or ACP) and drive a session through agent-control.
- [x] T049 Agent Control against xterm (R29 finding 3): `ui_type` into the terminal's helper textarea set a value xterm never reads, so an outside agent could open a terminal tab but not type into it. Fixed in `0c11c24`: text is delivered as a paste, named keys carry their legacy `keyCode`. Proven live (outside agent typed `echo AGENT-TYPED-$((6*7)); claude --version` into a PTY tab with the chat off; both ran) and by a driver test.

- [x] T050 A failed update should restore the version that was running (R34): done in `826479c` and `1e73894`. `acryl_install_plugin` remembers the staged copy that is installed (only a copy under its own stage folder is ever reinstalled), and on any failure after the old version was taken down (add, activate, required packages) reinstalls and reactivates it and drops the failed copy; the answer says `restoredPrevious` true or false. Proven with fake services (three branches) and on the real engine (a refused update leaves `probe v2` answering).
- [x] T051 (done in `7ebe1d2`..`d484f20`, R33; the TUI profile has no gateway, see T054) Extension tools for non-DSH agents (R30): `acryl_verify_plugin`, `acryl_install_plugin`, `acryl_list_plugins` and `acryl_remove_plugin` are DSH tools, so Claude Code, Codex or Pi in a terminal tab cannot call them. Expose the same operations through the loopback online channel (or an MCP server) with the same policy, so the T044 matrix's non-DSH rows can run.

- [x] T052 (done in `8df8c95`, `218cde3`, R33; the TUI has no worker surface, see T053) Mount and drive `acrAgentControl` (R31): the service and the Claude transport exist and are proven, but no engine mounts them and no route, tool, CLI or UI drives a worker. Mount the service and the `claude` provider in the shared runtime, expose attach, send, cancel and stop through the loopback online channel (so `acryl control` and an outside agent can use them) and show a worker as a tab beside terminals; Codex and ACP transports follow the Claude shape.

- [x] T053 TUI worker surface (R33): the terminal client has no way to attach, watch or message a Claude worker; `acryl-agent-control` is not mounted on the `tui` surface (it needs a page). Mount `acrAgentControl` and the `claude` provider in the TUI profile and render workers in pi-tui from the same contract (`attach`, `dispatch`, `snapshot`), with no second copy of worker logic; the Web and Desktop tab and `acryl control worker` already use that contract through the Host route.
  - **Status (2026-12-18): Moved.** TUI surface moved to `acryldev/acryl-terminal` (`apps/acryl-cli`) in `69def2e0e`; no worker view is built there yet (`apps/acryl-cli/src/tui` has no worker overlay and the TUI host does not mount `@acryldev/agent-control`) - next step belongs in acryl-terminal.
- [x] T054 Tool gateway for the TUI profile (R33): the terminal engine has no `webServer`, so a shell agent working with a TUI-only app cannot reach the gateway. Needs a loopback listener with no page: build it as the node:http provider of the `acrylWeb` port (T046 S1, reusing `acryl-loopback-http`'s token auth) and mount the gateway routes on it, then verify from a shell agent. Do not add a second HTTP stack for this.
  - **Status (2026-12-18): Moved.** TUI surface moved to `acryldev/acryl-terminal` (`69def2e0e`); its TUI host (`apps/acryl-cli/src/host/direct.ts`) mounts no page-less gateway, while the gateway itself lives here in `plugins/agent-control/src/host/tools-gateway/` and `plugins/agent-control/src/host/http.ts` - next step belongs in acryl-terminal.

- [x] T055 T046 S1, the tools port (R35): done in `0bf56b7`. `acryl-control` declares `AcrylTools` (register, get, execute through the registry's whole pipeline, policy) and `defineAcrylTool` (arguments inferred from the parameter specs; result types stated explicitly, because DSH's schema-to-type inference is not re-implemented); one adapter in the seam (`engine-tools.ts`) provides it; Agent Control and Plugin Admin switched; the real-engine policy proof still holds through the port. 169 -> 165 total, 154 -> 149 outside the seam. One DSH-chat-only tool module remains outside the seam by design: `plugin-acryl-workspace-status.ts` (a tool for the DSH agent whose sole purpose is the chat) - recorded as a finding, not moved.
- [x] T056 T046 S1, home paths under the bulkhead (R34): done in `7ebafbe`: the session log exporter and Desktop's `prepareDesktopProfile` / `ensureDesktopProfile` now take the app instance's home explicitly (no caller relied on the ambient default); 171 -> 169 total, 156 -> 154 outside the seam.

- [x] T057 (CI side done in `a41e089`..`e3d5429`, 2026-10-05; see the note at the end of this line for what remains) A hermetic root `build` and `check` (R35, found by the clean-checkout gate on main): on `origin/main` as pushed, neither `corepack pnpm run build` nor `corepack pnpm run check` passes from a clean checkout. Causes, in order: (1) root `build` never builds `acryl-settings` (the owner's uncommitted edit adds it) nor `acryl-agent-control` (the CLI's types need it); (2) `acryl-control` and `acryl-harness-runtime` were a dependency cycle (the core devDepended on the runtime it never imported), so they built concurrently and the core's clean step deleted `lib/types` under the runtime's `tsc`; (3) `acryl-plugin-admin` and the runtime were a second cycle; (4) the runtime's real-engine tests mount the built plugin libraries, which `check` built only afterwards. Fixed on the branch: `7810bdf` (both cycles), `bc98eae` (the runtime's `check` builds its workspace dependencies first), `0476581` (a load-sensitive 5 s timeout in the session-bridge specs). Verified: a fresh worktree of `origin/main` with the branch merged, nothing pre-built, `corepack pnpm run check` exits 0. Still the owner's: the root `build` script. A recipe that builds from a fully wiped tree (exit 0, 77 packages): `pnpm --filter "acryl-cli..." --filter "acryl-web..." --filter "acryl-desktop..." --filter cordis-plugin-market --filter dsh-client-ui-brand-acryl run build`. CI itself runs `check:layout`, `debt:check`, `typecheck`, `test`, `build`, not `check`; decide whether it should. **CI now runs the project's own gate**: `ci.yml` runs `corepack pnpm run check` (layout and architecture guardrails, then every package's typecheck, tests and build in dependency order) instead of a hand-listed build order. Running it on the real Linux runner found what no macOS run could: a test that needed `codex` installed on the machine, a surface-parity test that only passed on macOS (per-platform directory pickers), a packed-web smoke that relied on an unpinned pnpm 12 and `pnpm.overrides` that pnpm 11 ignores, a CI-contract test that pinned the old steps, and a CLI smoke that depended on how upstream routes `plugin --help` under the reserved desktop profile; each fixed. The root `package.json` `build` script (the owner's uncommitted `acryl-settings` edit) is separate and still the owner's to apply.

## Phase 11 - Real-case tests and CI proofs [requested 2026-10-05]

Unit and gate tests were green while real use found defects: a gate that booted the owner's real home, a Desktop launch that wrote into the installed app's data, and an agent-built extension that broke every tool call after a restart. A real-case test is a run a user could do: real model, real browser or window, real restart, real save and derive. Each one below says how to run it and what it proved. Live runs use `scripts/live-run.mjs` (isolation by construction, T058); the opt-in real-model specs live next to the runtime tests.

- [x] T058 Isolation fails closed (R37, R38): done in `3f98766`. `selectInstance` refuses an unpinned home or one inside a real ACRYL/DSH home when `ACRYL_REQUIRE_ISOLATED_HOME` is set; `createAcrylEngineHost` selects its instance before anything mounts, so the refusal stops every surface; `scripts/lib/isolated-run.mjs` builds the child environment (own HOME, homes, Electron user data) and snapshots the real homes; `verify-layout` fails any `verify-*` script that can boot an app without it; the packed-web smoke also requires the launch token in its URL. `scripts/live-run.mjs web|desktop|tui` runs a surface with a real model and fails if a real home changed or its port stays in use. Rule: never test anything that boots an app with a command that can fall back to the real home; move `HOME` too.
- [x] T059 Real-case: the app survives a restart, and the blend round trip (R38): done in `50b6189` and `5d4eded`. Found by the first live restart of an app with an agent-built extension: the verified examples listed `@deepseek-ai/dsh-tools` under `dependencies`, the install put a second copy of the framework into the profile, and every tool call failed after the next boot. Verify and install now refuse host packages under `dependencies` and name the fix; the 14 example manifests use `peerDependencies`; `tests/e2e-restart-real-model.spec.ts` (opt-in) boots one pinned app home once per prompt and requires every turn to complete and the last turn's tool results to contain the expected text. Live proof: the model authored a plugin in app F, `acryl save` committed it, `acryl new --from F` created G, G booted cold and its tool returned the plugin's text. Also fixed: a derived app's `blend.yaml` header named the source app.
- [ ] T060 Real-case matrix, remainder (post-merge): each cell is a repeatable run, not a one-off. Open: Agent Control on Desktop (drive the window, approval prompt, audit trail) and in the TUI; Codex (needs the owner's Codex login); Pi through `acryl control tool`; a real key save through the settings UI (the owner types the key; never an agent); the Desktop window with a real chat turn. Done and recorded in R37/R38: Web authoring, live update, Agent Control approve/reject/audit, TUI turn, Desktop boot, blend round trip, restart.
  - **Status (2026-12-18): Open.** Next: run the remaining real-model cells with `framework/scripts/verify-real-model.mjs`, `runtime/harness-runtime/tests/e2e-real-model.spec.ts` and `e2e-restart-real-model.spec.ts` (Agent Control Desktop/TUI, Codex with the owner's login, Pi via `acryl control tool`, real key save through Settings, Desktop real chat turn).
- [ ] T061 Windows CI (step 1 done in `526dd40`..`052d82a`, green on `windows-latest`; the sandbox re-port is still open): `windows.yml` (manual, and on pushes or PRs touching `apps/acryl-desktop`, `runtime/` or the upstream pin) runs two native jobs. **Desktop Windows specs**: `tests/windows`, `package-win`, `verify-win-installer`, `verify-win-portable` (5 files, 31 tests, today also run on Linux with Windows path rules) pass natively. **ACL sandbox (upstream package)**: the required step runs every upstream spec except two and passes, including the end-to-end probe (a confined child writes into the granted folders, is DENIED everywhere else, fails closed, clears provisional state) and the ACL grant tests, which are skipped on every other OS: that is the first real evidence that the sandbox primitive confines writes. **Ten upstream tests fail on the hosted runner** and run as a visible, non-blocking step until each is understood: `runner.spec` (a FullControl open inside a granted root is not reported DENIED; the hosted runner is an elevated administrator, so this may be the environment) and nine in `diagnose-script.spec` (the diagnostic script's report lacks the expected verdict lines). Next: classify those ten (environment or sandbox), then re-port the Desktop executor onto the 0.2 process-start point (`WINDOWS_PWSH_SANDBOX_REATTACHED`, `apps/acryl-desktop/src/windows-pwsh-sandbox.ts`) and add a CI test that runs a command through the ACRYL adapter (the trampoline) and asserts the same confinement; turn the flag on only when that is green. What CI cannot prove (interactive session, UAC, AppLocker or corporate policy, the Desktop window) is one short manual checklist on the owner's Windows machine, run once before the flag ships. Until then Windows users run DSH's stock PowerShell executor, not ACRYL's ACL-confined one: a security difference, not only a missing feature.
  - **Status (2026-12-18): Open.** Next: classify the ten hosted-runner failures in `.github/workflows/windows.yml:80-90` (`runner.spec.ts`, `diagnose-script.spec.ts`), then decide and test the ACL-confined PowerShell executor in the current desktop shell/Control Center repositories; no `WINDOWS_PWSH_SANDBOX_REATTACHED` or `windows-pwsh-sandbox` code remains in this repository.
- [ ] T062 Real-model CI (post-merge): a manual-dispatch workflow on `ubuntu-latest` that runs the opt-in real-model specs (`e2e-real-model`, `e2e-restart-real-model`) and a TUI turn in tmux, with the model key as a repository secret (never on forks or pull requests, never printed), so the real-case tests run on demand and before releases without a person at the keyboard. Cost is tokens; keep prompts short.
  - **Status (2026-12-18): Open.** Next: add a manual-dispatch workflow (none exists in `.github/workflows`) that runs the opt-in `runtime/harness-runtime/tests/e2e-real-model.spec.ts`, `e2e-restart-real-model.spec.ts` and `framework/scripts/verify-real-model.mjs` with the model key from a repository secret, never on forks or pull requests.
- [x] T063 (done in `952dfb7e3f2eb431067c1225079f3aeb9957b589`: the producers fixed - the system-prompt capture, which also left a durable chat per run in whatever home it ran against, and 16 test files (two opt-in real-model specs keep theirs on purpose and say so); `verify-layout` fails a test file that creates a temporary directory without removing it in a teardown, unless it says why; 10,552 leftover folders removed) Test hygiene: the temp folder holds thousands of leftover `acryl-*` directories (3,101 counted on 2026-10-05, mostly `acryl-desktop-blueprint-*`) that the test suites create and never remove. Every test that makes a temp directory removes it; `verify-layout` or a test guard counts leaks.

## Phase 12 - Workspace client: one source of truth, no state sync by effects [requested 2026-10-12, R42]

The owner, after two frozen windows: "If there is something identified as smelly, we must do the technical debt to improve it ... follow and abide strictly ... the best human engineering principles." Each task below is one finding of R42, in the order that makes the next one easier; each lands as small verified steps with the behavior unchanged (Refactoring), and starts with the safety net of T064.

- [x] T064 (done in `0bb39f26`; the logic moved out of React first, so the harness drives `ChatSelection` with real tab sets and a real shell state against a fake of DSH's navigation that holds the next session before releasing the previous one: both freezing sequences, 300 random actions, and a reaction budget - with the old reaction put back it fails as "a reaction loop" in 5 ms) Characterization harness first (R42 finding 6): a test that mounts `WorkspaceCanvas` with `ProjectsSidebar`, `TabStrip` and fakes of DSH's `uiWorkspace` and `sessions` that behave like the real ones (a switch holds the new session before releasing the old). Replay both freezing sequences of 2026-10-12 and assert a bounded number of opens; the harness must fail on `9afe9955` and pass on `92c50d9a`. Every later task in this phase runs it.
- [x] T065 (done in `0bb39f26`: DSH's main view is the source of truth and `ChatSelection` the one owner of the relation; the current chat is read once the session list has settled, so the overlap of two holds during a switch is never seen; tabs and the worktree are derived from it, never written back) One owner for the shown chat (finding 1): ACRYL reads the current chat from DSH's selection (one place) instead of deriving it from retain counts in four files (`currentSessionId`); the selected chat tab becomes derived from it. Remove the overlap ambiguity, not work around it.
- [x] T066 (done in `0bb39f26` as `ChatSelection`: `open`, `selectTab`, `showWorktree`; the projects actions open chats through its port; `session-navigator.ts` is gone; the no-navigation fallback stays inside `openMainSession`, used only by it) One `ChatNavigation` module (finding 3): open a chat (its worktree and its tab together), show a worktree's chat, start a new chat, and the fallback when DSH's navigation is absent, behind one interface. The six `openMainSession` call sites state intent through it; `main-session.ts`'s second mechanism moves inside it or goes.
- [x] T067 (done in `0bb39f26`, enforced by `ChatSelection`, the only writer of chat tab placement, rather than by `WorkspaceGroups`; the harness asserts it after every action. It also moves the shown chat's tab when its worktree is discovered after the tab was placed - the stray "AcrylDSH Chat" tabs) The tab-set invariant in the model (finding 4): `WorkspaceGroups` places a chat tab in its owning worktree's set (moving `chatGroupFor` into it) and refuses a chat tab elsewhere; the "claim an unbound chat tile" rule is made explicit or removed.
- [x] T068 (done in `0bb39f26` and `2788b472`: the canvas went from 10 effects to 2, both subscriptions with cleanup; the tree lost its discovery-and-follow effect. The lint rule is not written: a review rule for now) No store writes in effects (finding 2): each of the 10 effects in `WorkspaceCanvas.tsx` is either a subscription with cleanup, a derived value (computed, not copied), or moved into the user action or owning service that causes it. Add a lint or review rule: a React effect may not call a store's mutating method.
- [x] T069 (done in `2788b472`: `RepoSection.tsx` holds the tree's rows, `shell-requests.ts` the shell's request routing, tested; `ProjectsSidebar.tsx` 632 -> 363 lines, `WorkspaceCanvas.tsx` 477 -> 376. `shell-state.ts` and `canvas/state.ts` are cohesive stores and stay whole) Split the god components by responsibility (finding 5): `ProjectsSidebar.tsx`, `WorkspaceCanvas.tsx`, `shell-state.ts`, `canvas/state.ts`, after T066/T067 have moved the domain rules out.
- [x] T070 (done in `0bb39f26`: expanding a worktree and picking its name both call `showWorktree`) One meaning per gesture (finding 8): expanding a worktree and clicking its name agree on whether its chat is shown.
- [x] T071 (done in `ad0e6e39`, 60 comments in the workspace client) Comments state contracts (finding 7): replace the 48 history-narrating comments in the workspace client with the rule they stand for, file by file as each is touched; the history stays in the development log.
- [x] T072 (done in `db9e0b9a`: only `acryl-app-shell` committed generated output; the other three have no build step and keep hand-written sources in `lib/`. `verify-layout` fails any package that builds `lib/` while files there are tracked) Generated output in git (finding 9): for each package with tracked `lib/` (`acryl-app-shell`, `acryl-extension-context`, `acryl-brand`, `acryl-system-prompt`) record why, and stop tracking where no consumer needs it; where one does, a gate fails when `lib/` is stale.
- [x] T073 (done in `5db81dd0`; also fixed: an isolated Desktop run took the dev app's port 43120, and stopping a run left its Electron app running) Versioned GUI reproduction (finding 10): `scripts/live-run.mjs desktop --copy-home <dir>` (credentials removed, isolated user data, inspector port, cleans up and frees its ports) and a committed inspector driver (click, read state, read `__acrylHealth`), documented next to `live-run`.
- [x] T074 (done 2026-10-12 on the owner's request, in the owner's dev home, backed up first: both packages removed from `~/.acryl-dev/.dsh/profiles/desktop` (backup `desktop-backup-2026-10-12`), the profile pruned offline (6 packages); the six chats whose `acryl-prompt-ws-*` folders were gone moved to `~/.acryl-dev/.dsh-cleanup-backup-2026-10-12`) Retire the owner's two incompatible plugins from the dev profile with the owner (finding "smaller"): update or remove `acryl-development-canvas` 0.1.3 and `acryl-dsh-editor-plugin` 0.2.6 (row id `dsh-editor`), and the stale `desktop-development-canvas` patch entry.

- [ ] T075 DSH 0.2's heavy optional parts as on-demand downloads (owner idea, 2026-10-12): the `dsh-web-app` bundle brings `@deepseek-ai/libreoffice-kit` (148 MB per CPU architecture, 157 MB for x64) for `office-to-pdf` and the document preview, and `sherpa-onnx` (33-36 MB) for speech to text; `sharp`'s libvips adds 17 MB. Measured: LibreOffice is loaded lazily (a converter starts on the first conversion), so it costs install and package size, not startup or runtime speed, and it did not cause the 2026-10-12 freezes. Plan: leave `office-to-pdf`, `skill-office`, the document preview and speech to text out of the shipped Desktop and Web profiles, and offer each as an installable plugin the app downloads the first time the user turns on document or voice work (Plugins page, or an agent asking for it), with the model told the capability is available to install. Measure the packaged size before and after against the 600 MB budget.
  - **Status (2026-12-18): Open.** Next: record the remaining decisions against current framework apps: the LibreOffice engine and `office-to-pdf` row are already omitted (`framework/frame/packages.json` `omit`, release notes `framework/docs/release-notes/acrylblends-1.5.17.md`, with `office-preview` pulled on demand), and the `dsh-base`/`dsh-web-app` snapshots no longer include `libreoffice-kit`, `voice-input-bundle`, `skill-office` or `sherpa-onnx` (checked in `pnpm-lock.yaml`; they remain only under the `@deepseek-ai/dsh` meta package used by `runtime/harness-runtime`), but the document preview is still shipped (`measurement-app-weight.md` recommends keeping its 13.9 MB) and speech-to-text is not offered as an installable plugin; decide those and measure the packaged size.

- [x] T076 (done 2026-10-13: each ACRYL shortcut's registration is one tested function with its keys and regions pinned; check-features finds every pre-0.2 command in Settings > Shortcuts) Regression tests for the keyboard commands and the element inspector (found 2026-10-12): the inspector's shortcut worked only while the page itself had focus, not in the chat composer where the user explains a change to the agent (fixed in `917dfc0f016fb3eb912003eed426c3e71320498f`: regions `page`, `editable`, `terminal`, like the palette). `acryl-mount-anchors` has no tests at all; add a client test setup and pin each ACRYL shortcut's regions and binding, and a parity check that every keyboard command ACRYL had before the DSH 0.2 move still exists (`acryl-shortcuts`' Shortcuts page and Cmd+, were replaced by DSH's own editor and `settings.open`).

- [x] T077 (done in `d061c6bc02f50deda6db44793d4719c3ad0d2b86` for the right panel's icons and the Changes path; the Settings navigation's gear is DSH's: `ui-settings-general` picks nav icons from a fixed list of its own section ids and gives every other section the gear, so an ACRYL section cannot set one without an upstream `icon` option - to propose upstream) Cosmetic leftovers of the 0.2 move (R43): ACRYL's entries in the right panel's Start page (Code, Changes, Review) and in Settings' navigation show generic icons, not their own; the Changes tab's worktree path loses its leading "/".
- [ ] T078 (Web and TUI done 2026-10-12: Web passed every check Desktop did (Settings sections, palette, inspector from the composer); the TUI showed 'running' forever after each turn and failed to load its presets' subagent tools, both fixed in `6d575670`. Still open: Market install, `acryl save` and Blends, a Claude worker tab, Cmd+, on a real keyboard, and the script) Finish the R43 check where it stopped: the Web and TUI surfaces, Market install, `acryl save` and Blends, a Claude worker tab, and Cmd+, on a real keyboard; then make the check a script (`live-run` plus `inspect-page`) run after every DSH upgrade.

**Checkpoint (Phase 12):** T064 green; one owner of the shown chat; no React effect writes a store in the workspace client; both freezing sequences pass in the harness and live.
  - **Status (2026-12-18): Open.** Next: rebuild the R43 check as a script in `acryl-terminal` around its `live-run.mjs` and this repository's `scripts/inspect-page.mjs`, then run the remaining cells. `check-features.mjs` was removed in `69def2e0e`; Market (`plugins/cordis-plugin-market`), save (`plugins/app-save`), the Claude worker tab (`plugins/agent-control/src/client/worker-tab/WorkerTab.tsx`) and the Settings menu item (`plugins/desktop-shell/menu.ts`) now exist in code.

## Phase 13 - Files, shortcuts and stability [requested 2026-10-13]

- [x] T079 White window after a night of running (owner report 2026-10-13: `renderSlot('root') before any 'root' registration`). Reproduced on an isolated Desktop by hot-reloading `acryl-workspace` through the page's entry controller: the plugin that owns 'root' drops it during a reload, DSH's `RootOutlet` throws and nothing catches it. The recovery reloaded once per window session, so the second occurrence stayed white. Fixed in `897d2773`: it reloads unless it already did in the last minute. Upstream follow-up: `RootOutlet` could render nothing for a moment instead of throwing when 'root' was registered before (an HMR swap), to propose to DSH. Process rule: never build in the checkout the running dev app uses; verify in a separate worktree (`.worktrees/verify`).
- [x] T080 Opening a file, markdown preview or diff split the canvas beside the chat by default (owner: "dont enforce default"). Fixed in `8ba124c4`: it opens as the current tab; splitting stays explicit (the tab's split button or its menu).
- [x] T081 File tree like T3 Code (owner request; T3 Code is MIT, `/Users/musichen/src/codingagents/_IDE_for_codingagents/t3code`; it renders with `@pierre/trees`, Apache-2.0 beta on a Preact beta, not adopted): the tree scrolls (the Files pane had no layout CSS, so a long tree could not scroll), only the rows in view are drawn, chevrons and file icons, git-ignored entries dimmed, one search field, Rename/Delete/Preview/Copy path in a context menu and a hover button instead of buttons on every row, collapse all, keyboard navigation (arrows, Enter).
  - **Status (2026-12-18): Done.** Landed in `ca3fb2a4ec9df60ced5dc2478e6b08425bfe3bac` and `cde70f6f96633b2f24ea7f8ffa00651c73b5ec3b` (development log 2026-10-13); code in `plugins/workspace/src/client/files/FileTree.tsx` and `FilesBody.tsx`, with `plugins/workspace/src/git/ignored.ts`; `docs-coverage.md` row 4.1 marks it built.
- [ ] T082 Every keyboard shortcut works and is set up in Settings > Shortcuts (owner request): Cmd+, opens Settings, the element picker copies the element for the agent, the palette, and every other ACRYL command. Found 2026-10-13 (check-features): ACRYL's Electron shell runs DSH's shortcuts as **Web**, because DSH's `detectEnvironment` needs `<html data-platform>` and `window.dshDesktop.keyboard`, which DSH's own Desktop sets (`deepseek-harness/apps/desktop/src/preload-platform.ts`, `preload-app.ts`, `keyboard.ts`, `ipc.ts`, about 500 lines plus menu and editing-key wiring in `main.ts`) and ACRYL's shell does not. So every DSH command has its Web key in ACRYL Desktop: Settings is Option+Cmd+, not Cmd+,; the right sidebar Shift+Cmd+B not Option+Cmd+B; New Session Option+Cmd+N. Fix: port DSH's Desktop keyboard bridge into `apps/acryl-desktop` (consistent with the electron-deepseek-shell direction of taking DSH's mechanisms), then check-features' "Settings opens with Cmd/Ctrl+," passes. Also found: one refused default (the palette's Web-on-Linux Ctrl+Shift+P) makes DSH refuse the whole registration; fixed before it shipped, and the pinned defaults now leave Web on Linux unbound.
  - **Status (2026-12-18): Open.** Next: port DSH's desktop keyboard environment (`<html data-platform>`, `window.dshDesktop.keyboard`, or the frame equivalent) into the current desktop shell/Control Center and verify Settings opens with Cmd/Ctrl+, and every command appears under Settings > Shortcuts. Main currently registers only the palette (`plugins/shortcuts/src/client/index.ts`) and the element picker (`plugins/mount-anchors/src/client/index.ts`); no `data-platform`/`dshDesktop` bridge was found in main or the sibling repos.
- [x] T083 Extensions persistence and registries: see `specs/044-extension-persistence-and-registries/spec.md` (owner request 2026-10-13; `.acryl-extensions/acryl-quick-notes` is the first case). Spec accepted 2026-10-13: listing by GitHub topics and npm keywords (`acryl-package`, `cordis-plugin`, `dsh-plugin`), no pull request; users' own repositories; first test push to `inboxxobni/acryl-quick-notes` verified. Open: build steps 1-4.
  - **Status (2026-12-18): Done.** Spec 044 build order steps 0-6 completed 2026-10-16 (`specs/044-extension-persistence-and-registries/lifecycle.md`): core `runtime/plugin-hub` (`77899373`), `pluginHub` service (`161f5bdc`), share (`c213ed5c`), rename to plugin (`d85c6a9b`), catalogs and npm (`d72ff2d9`); current code in `plugins/extensions`, `plugins/plugin-share`, `plugins/plugin-hub` and `runtime/plugin-hub`.
- [x] T084 Share runs the secret check by itself (owner's review 2026-10-14, a condition for spec 044 step 2): every `push` scans exactly the files about to leave the machine (the packed tarball's file list and the commit) and refuses on a hit, with the file and line; no Share button or `acryl ext push` without it. The first push (`inboxxobni/acryl-quick-notes`) was checked by hand. Test: a fixture with a fake key is refused, a clean one passes.
  - **Status (2026-12-18): Done.** `plugins/plugin-share/index.ts` runs the secret check over exactly the packed tarball files for both GitHub and npm plans and refuses before sending (`plugins/plugin-share/test/plugin-share.test.ts:516`); `plugins/plugin-hub` reports the found file and line (`plugins/plugin-hub/index.js:100-113`), and `plugins/app-save` uses the same scan through `@acryldev/app-persistence` (commit `c213ed5c`).
- [x] T085 (done 2026-10-17 in `b1c136a0695dbc5569da8d7508676f37cef04eac`: Electron 44.0.0, not 43.x, because DSH's `node-addon-require-builtin` accepts only exact Electron builds and 43.7.7 booted installed apps into Recovery; a package test guards the list; sharp 0.35.5, adm-zip 0.6.1 (ACRYL only writes zips), vitest 4.1.11; proven in installed Windows and macOS apps) Dependabot alerts on `main` (24 on 2026-10-14: 12 high, 12 moderate), by package:
  - `adm-zip` (7 alerts, 4 high: SUID bits, decompression bomb, DoS; one symlink overwrite with no fix yet) in `runtime/acryl-diagnostics`: bump to 0.6.1; check whether diagnostics ever extracts a zip it did not write (if it only writes, the extraction alerts do not reach users, but bump anyway).
  - `electron` (4 high: webview Node integration in workers, cross-origin reads by file/http handlers, sandbox not inherited by opened windows, preload code cache) in `apps/acryl-desktop`: bump to 43.5.0 or later; re-run the packaged boot and the engine-inside-Electron spawn check, since Electron bumps touch both.
  - `sharp` (4 high: librsvg CVE-2026-96889) in four manifests: 0.35.5, likely through DSH; a root `pnpm.overrides` if the DSH pin allows, else note it for the DSH bump.
  - `vitest` (9 moderate, dev only: mocker path traversal) in nine plugins: bump to 4.1.11.
- [x] T086 (done in `35bdf722d5c04f75c6b55fed703fd149aa819167`: in the advanced shell ACRYL's tree registers DSH's `files` kind at the `extension` band, which DSH's tab registry lets shadow its `builtin` Files; verified live: the Files tab already open showed ACRYL's tree, and a file opened from it became a canvas tab with the breadcrumbs `acryl › package.json` and the comment '+'. Still open: a file opened from a chat link goes to DSH's preview, which claims file addresses at the `fallback` band; an ACRYL type at a higher band could open them in the editor) The Files tab in the right sidebar is DSH's (`ui-sidebar-files`), not ACRYL's tree (owner report 2026-10-14 with a screenshot): its path is a plain label, so the breadcrumbs "do not work", and a file opened there goes to DSH's text preview, which has no line comments, so commenting a line to the agent's terminal "is still not here", although both exist in ACRYL's file editor (`165bb928`). Fix: in advanced mode, the Files a user meets opens files in ACRYL's editor and has a path whose folders navigate.

- [x] T087 (done in `40c67cdb38286bd15420958cca4e70ec045bb01b`) 97 "open" chats on `main` in the Web app (owner report 2026-10-14): the worktree list showed every session that ever ran in the folder, and every CLI or TUI start leaves one (about 50 of the 97 had no message: launches that were never used, many in bursts on 2026-09-15/16, which look like automated runs against the real `~/.acryl`). The list now shows open chats (a tab there, running, selected) and the rest behind "N earlier chats"; the row counts the open ones. Not done: the recent empty CLI sessions still get automatic tabs (DSH's session list does not say whether a session ever had a prompt; `lastPromptAt` stays inside the session controller), and removing the empty sessions from `~/.acryl` waits for the owner.
- [ ] T088 The Extension Context Pack's generated corpus (`plugins/acryl-plugin-context/docs/reference/`, `docs/maps/`) is behind the pinned Harness (found 2026-10-15 while moving `providedServices` into `lib/contract.js`): `node scripts/sync-corpus.mjs` rewrites about 80 docs, adds 11 subsystems the pack does not have (boot, browser-use, computer-use, deliverables, mcp, office-to-pdf, otel, product-telemetry, ptc-runtime, ssh, voice-input) and drops `code-runtime`. The agent writes plugins from this corpus, so a stale one teaches old seams. Fix: run the sync, review the diff (the maps' service counts change too), check `build-manifest --check` and the router budget, commit it as one corpus refresh; then make the gate fail when the corpus is older than the pin.
  - **Status (2026-12-18): Open.** Next: add the gate that fails when the corpus is older than the upstream pin (no `sourceCommit`/`sync-corpus` check exists in `scripts/` or `verify-layout.mjs`). The corpus refresh itself landed in `c9403aff8b8d7c8df5d504ed0947d95a8139f2c3`: `docs/docs.json` now records `sourceCommit: 639ed01539` matching the pin, with 64 subsystem docs.
- [x] T089 (spec 044 `lifecycle.md`, "D6 result") One enable/disable store: ACRYL's `plugin-lifecycle/state.json` overrides are pushed after the profile patch DSH's Plugins page writes, so the two pages contradict each other; make ACRYL-composed rows addressable to DSH's `pluginManager` (or route DSH's `unaddressable` rows through ACRYL's lifecycle), move existing `state.json` entries once, and prove it by toggling one plugin from both pages with a restart in between, on installed builds. Built `0d92b8f5de83c165abdb5b79eca85fde0daa5c19` (one store per row, DSH's page through ACRYL's lifecycle, old page disables cleared on enable), proven on a real Web engine across six restarts (`runtime/acryl-harness-runtime/tests/plugin-enablement-one-store.spec.ts`); done 2026-10-16 in the installed DMG, EXE and DEB too (built from `d9b6566a`): each app's own runtime and DSH's installer, the same six restarts, both pages, the old page's disable cleared.
- [x] T090 (done 2026-10-17 in `edefa40a092cd356b102b85118f0b183c79a3f00`: the real leftover was the 225 MB installer copy in `%LOCALAPPDATA%\acryl-desktop-updater\`, now removed on uninstall and kept on update; `Uninstall ACRYL.exe` stays only with the `_?=` test flag (NSIS design), and the endless silent install was updating an old machine-wide install, which needs elevation; on a clean machine `/S /D=<dir>` installs per user without `/currentuser`. Proven on mbpi9win: install, start, uninstall the Windows way, nothing left) (found by spec 044 S7 on mbpi9win, 2026-10-16) The Windows installer: a silent per-user install started over ssh (`/S /D=<dir>`) waits forever on a dialog nobody sees unless `/currentuser` is passed; and `Uninstall ACRYL.exe /S _?=<dir>` leaves the Desktop and Start Menu shortcuts (pointing at the removed `ACRYL.exe`) and about 268 KB in the install folder. Reproduce on mbpi9win, fix the NSIS configuration or script, prove a clean install and uninstall leave nothing behind. Seen again 2026-10-16 (`d9b6566a`): with `/currentuser` the silent install and uninstall ran without a dialog, no shortcut was left, and `Uninstall ACRYL.exe` stayed in the install folder.
- [ ] T091 [owner, 2026-10-18] acryl.dev documents what ACRYL does today, with screenshots: "features https://acryl.dev/ that we have so far with screenshots etc. we must add to docs https://acryl.dev/docs ... i need to see what we have, users need to see it, we abandonded updating it, we must keep it up to date". The docs page (`acryldev/acryldev.github.io` `src/pages/DocsPage.tsx`) is 29 lines from 2026-08-26 (install, publish, contract, layers). Done when every built feature has a section with a screenshot taken from an isolated Desktop (`scripts/live-run.mjs`, `scripts/inspect-page.mjs shot`), and when keeping it current is part of finishing a user-visible feature. The list of every feature and whether the site covers it: `docs-coverage.md` in this folder
  - **Status (2026-12-18): Open.** Next: update `acryldev/acryldev.github.io` docs with current features and isolated screenshots and keep `docs-coverage.md` current. Checked live origin/main at `e86edfc`: `src/pages/DocsPage.tsx` is still 31 lines with five sections and no screenshots; `docs-coverage.md` totals 101 features, 1 screenshot.
- [ ] T092 [found 2026-10-19, rehearsing the Vienna demo] The agent does not know today's date: the system prompt carries none, so "tomorrow" or "due in 14 days" can resolve to a wrong date (a GTD capture guessed one and corrected itself; the accounting tool computes dates on the server, so it was right). Give the agent the current date (and time zone) each turn, in the per-turn context rather than the system prompt so the committed prompt snapshots (`docs/system-prompt/current/`, `system-prompt-shape.spec.ts`) and prompt caching stay stable. Gate: in a live run, "remind me tomorrow" resolves to the right date without the user giving it.

**Checkpoint (Phase 13):** no white window after a rebuild under a running app; files open as tabs; T081 and T082 verified live in the verify worktree; T083 has an accepted spec.
  - **Status (2026-12-18): Open.** Next: mount `@deepseek-ai/dsh-time-context` (present in `pnpm-lock.yaml`, but no ACRYL profile mounts it; `plugins/plugin-context/docs/reference/subsystems/schedule.md:121` says the shipped Web composition carries no `time-context` row) or add date/timezone to the per-turn runtime context; prove 'remind me tomorrow' live. `docs/system-prompt/current/*.md` still carries no date.

- [ ] T093 The npm launcher (`distribution/acryl-npm-launcher`) refuses to run under an x64 Node on an Apple Silicon Mac ("unsupported ACRYL target: darwin/x64"), common after migrating from an Intel Mac; it should pick `darwin-arm64` when the process is translated (Rosetta). Intel Macs have no target at all. Found on aion 2026-10-19 (spec 036 clean-machine test)
  - **Status (2026-12-18): Open.** Next: in `distribution/acryl-npm-launcher` detect an x64 Node translated on Apple Silicon (for example `sysctl.proc_translated`) and select `darwin-arm64`, and decide whether to add an Intel target. `release-contract.js:14-22` still has only `darwin-arm64` for macOS and throws `unsupported ACRYL target: darwin/x64`.
- [x] T094 [found 2026-10-25, Electron 44.9.3 bump] PNPM 11.11.0 (the root `packageManager`, through Corepack) does not relock after a pin
  change: `corepack pnpm install --lockfile-only --no-frozen-lockfile --ignore-scripts` exits 0, prints no `Done` line, and leaves
  `pnpm-lock.yaml` untouched while `apps/acryl-desktop/package.json` pins `electron` 44.9.3 and the lock still says 44.0.0. Reproduced three
  times, the last with `--reporter=append-only --loglevel=debug`, whose whole output was:
  ```
  Scope: all 40 workspace projects
  undefined
  undefined
  ✓ Lockfile passes supply-chain policies (verified 5h ago)
  Progress: resolved 1, reused 0, downloaded 0, added 0
  Progress: resolved 341, reused 0, downloaded 0, added 0
  Progress: resolved 486, reused 0, downloaded 0, added 0
  Progress: resolved 1399, reused 0, downloaded 0, added 0
  Progress: resolved 1404, reused 0, downloaded 0, added 0
  ```
  (the two `undefined` lines are printed by PNPM itself). PNPM 11.8.0 (`node ~/.cache/node/corepack/v1/pnpm/11.8.0/bin/pnpm.cjs install
  --lockfile-only --no-frozen-lockfile --ignore-scripts --config.manage-package-manager-versions=false`) writes the lock in 11 s, and 11.11.0
  then accepts it with `--frozen-lockfile` ("Lockfile is up to date") and its own `--lockfile-only` leaves no diff, which is how the bump
  landed. Find why 11.11 stops after resolving (a swallowed rejection is the likely shape, given the `undefined` lines), report it upstream
  with a minimal workspace, and drop the 11.8 workaround once a fixed release is pinned.
  - **Status (2026-12-18): Done.** Fixed by moving the developer toolchain to `pnpm@12.14.0` (`eb96faea0`; `package.json:7`); the 11.11.0 no-op relock is no longer the pinned behaviour.
- [x] T098 [found 2026-10-26, spec 049 slice 3, Blends; the same bug as T094, seen on a new workspace package] Adding three packages to
  `pnpm-workspace.yaml` (plugins/acryl-kv, acryl-kv-json, acryl-kv-db, each with devDependencies) and running
  `pnpm install --no-frozen-lockfile` (with or without `--lockfile-only` and `--filter`) writes nothing: no lockfile change, no `node_modules`,
  exit 0, output ends at "Progress: resolved 1404". `pnpm install --frozen-lockfile` on the same tree prints the true reason (the
  lockfile's specifiers do not match: "5 dependencies were added"), so the relock is skipped, not impossible.
  Versions seen: 11.11.0 and 12.4.2 (what `corepack pnpm` ran here) do nothing; 11.28.5 does nothing quickly ("Done in 596ms"); 12.14.0 relocks, but
  also rewrites about 180 unrelated lines (peer suffixes such as `(supports-color@7.2.0)` and the peer hashes). Also seen: with `corepack pnpm run <script>`
  a pending relock triggers an automatic `install` that hangs for minutes (set `--config.verify-deps-before-run=false`, or call the pinned
  binary `~/.cache/node/corepack/v1/pnpm/11.11.0/bin/pnpm.mjs`).
  Workaround used for kv: relock with 12.14.0 in a scratch copy, copy only the new `importers` blocks into the committed lockfile, and prove it with
  the pinned 11.11.0 `install --frozen-lockfile --lockfile-only` (passes, 80 lines added). Fix: find why `--no-frozen-lockfile` stops before writing
  on 11.11.0 (T094), then drop the hand merge. Gate: adding a workspace package relocks with the pinned pnpm and the diff holds only that package.
  - **Status (2026-12-18): Done.** Same fix as T094: the repository now pins `pnpm@12.14.0` (`eb96faea0`, `package.json:7`), which relocks new workspace packages; the hand-merged lock entries are no longer needed.
- [ ] T095 [found 2026-10-26, the acryl-node-server Windows flake] Fixed-time waits in plugin tests: a test that mounts a plugin and then sleeps (`setTimeout(resolve, N)`) races the load, and a fiber whose injected service is not provided yet is PENDING, so even `await fiber` returns before it starts (docs/cordis/cordis_system_guide_for_coding_agents.md section 125). Fixed with that commit: acryl-node-server, acryl-workspace `tests/plugin.spec.ts`. Still to convert to awaited dependency fibers, then the consumer's, then a state assertion (most at risk first, from `git grep -nE "setTimeout\((resolve|r), *[0-9]+\)"` over the test folders): `runtime/acryl-harness-runtime/tests/extension-examples.spec.ts` (15 mounts, none awaited), `plugins/acryl-router/tests/{service,live-install,shadow-state,jsx,docs-examples}.spec.ts` and `plugins/acryl-inspect/tests/service.spec.ts` (a 0 ms `settle` after mounts), `plugins/acryl-settings/tests/service.spec.ts`, `plugins/acryl-workspace/tests/changes/changes-tab.spec.ts` (10 ms), `plugins/acryl-workspace/tests/projects/{registry,workspace-tools}.spec.ts`, `plugins/cordis-plugin-market/tests/{market-install,market-settings-persistence}.spec.ts`, `apps/acryl-desktop/tests/startup/app-plugins-settled.spec.ts` (20 ms), `apps/acryl-cli/tests/tui/market-overlay.spec.ts` (20 ms for load and install), `plugins/acryl-agent-control/tests/host/{tools-gateway,workers-integration,online-integration}.spec.ts` (10 to 1500 ms), `runtime/acryl-control/tests/claude-stream-transport.spec.ts` (100 to 4000 ms) and `apps/acryl-web/tests/workspace-shared.spec.ts` (100 to 200 ms). The bounded polling loops (`for (...) { if (check()) return; await sleep }`) and the PTY suites, which wait on a real process's output, are a lesser case: keep them only where no signal exists.
  - **Status (2026-12-18): Open.** Next: convert the remaining fixed-time waits to awaited dependency fibers then state assertions. Still present in main: `plugins/router/tests/{service,live-install,shadow-state,docs-examples,jsx.spec.tsx}`, `plugins/inspect/tests/service.spec.ts`, `plugins/workspace/tests/changes/changes-tab.spec.ts` and `runtime/harness-runtime/tests/extension-examples.spec.ts`; in acryl-terminal `apps/acryl-web/tests/workspace-shared.spec.ts` still has 100 ms waits (and `apps/acryl-cli/tests/tui/market-overlay.spec.ts` a timer).
- [ ] T096 [found 2026-10-26, Windows run 40270610820 on main 790f9238] `runtime/acryl-harness-runtime/tests/app-lifecycle.spec.ts` failed on Windows: the app's own plugin (`acryl-organizer`) was not installed by `acryl-plugin-context`'s startup pass within 90 s, where the test takes about 10 s on every other Windows run. Not a short-wait race; the pass's reason went only to `ctx.logger`, which the test output does not show. `pluginContext.startupSettled` now resolves with the pass's report (`{ status, lines }`) and the test waits on it and fails with it, so the next failure names its cause. Find the cause: reproduce on mbpi9win (ask first) or from the next failed run's report. A concurrent pnpm install hitting a Windows file lock (EPERM/EBUSY) in the shared store while other suites install is the first suspect. Then decide whether the startup pass should retry a failed app-plugin install, since an app whose own plugin fails at start is broken until `/reload`. Reproduction attempt 2026-10-26 on mbpi9win (Windows 10, Node 24.18): the Windows whole-suite job's install and build, then `acryl-harness-runtime`'s suite three times with its files in parallel: 483 passed every round, `app-lifecycle` took 13 s each time, no EBUSY/EPERM/EACCES. Not reproduced; stopped there (time-boxed). Decided and done: the startup pass tries an install once more when it failed at a stage the machine can cause (`install`, `activate`, or a throw), never one that failed its check, services or requirements; a plugin that works on the second try is reported with its first error (`retried`), and a failure now carries the tail of pnpm's own output, where before it said only the exit code. Still open: the cause, which the next failing run's report names.
  - **Status (2026-12-18): Open.** Next: reproduce on Windows or use the next failing Windows run's `startupSettled` report to name the cause; none was found after 2026-10-26. The diagnostic report and one retry are in place (`592736f2`, `97bbe635`) and `runtime/harness-runtime/tests/app-lifecycle.spec.ts` waits on the report.
- [x] T097 [found 2026-10-26, with T096; done 2026-10-26] Only Desktop waited on `pluginContext.startupSettled` before serving its client (`apps/acryl-desktop/src/startup/app-plugins-settled.ts`). Reproduced on Web on real engines: when the surface prints its URL the served index's client graph has no entry for the app's own client plugin (0 mentions), and after the pass settles it has it (4). Fixed in `acryl-plugin-context`, the owner of the pass, so every surface that serves the Web index gets it. Mini-design: (1) boundary: the pass and its readiness are this plugin's; the index and the client boot are DSH's, used only through documented seams. (2) Provides `STARTUP_PATH` (`/api/acryl-plugin-context/startup-settled`, an exact `webServer` route, admitted like the Host API through the optional `connection.admit`) and one `webserver/index-inject` head row while the pass runs; consumes `webServer` (inject) and `connection` (optional, `ctx.get`). (3) Effects: the route registration and the event listener, both owned by the `webServer` inject scope; a held request ends on settle, on `STARTUP_HOLD_LIMIT_MS` (60 s, Desktop's limit) or when the client leaves, and its timer is cleared. (4) No config; no Loader row change. (5) No durable state. (6) Verified: `runtime/acryl-harness-runtime/tests/web-startup-hold.spec.ts` (real engines: the early index holds and lacks the plugin, 401 unauthenticated, 403 cross-site, 204 after settle, the later index has the plugin and no hold) and the hold script's unit test in `scripts/plugin.test.mjs` (reload on 204, boot as served on 503 or a network error, the served tail's resolve is inert); a live isolated Web run of an app with the plugin boots normally with the plugin in its graph. The page's script holds the client's boot (`__DSH_BOOT_READY__`) and reloads after the pass, so no page composes from a stale graph. The CLI is not affected: its terminal UI reads tools and commands live at each prompt assembly, and its `openBrowser` is the account sign-in, not the Web UI.
- [ ] T098 [found 2026-10-27, building spec 049 slice 9] tsdown 0.22 deprecates the `external` and `noExternal` options (`deps.neverBundle` and `deps.alwaysBundle` replace them), and every build of the ten configs that use them prints a warning: `apps/acryl-desktop`, `apps/acryl-web`, `plugins/acryl-agent-control`, `acryl-app-shell`, `acryl-mount-anchors`, `acryl-plugin-admin`, `acryl-shortcuts`, `acryl-sign-in`, `acryl-support`, `acryl-workspace` (`git grep -ln noExternal -- '*tsdown.config.ts'`). Move them all in one commit. Gate: no deprecation line in a full `check` log, and each client bundle's inlined and external modules unchanged (compare the `require(` lines of each `lib/client.js` before and after).
  - **Status (2026-12-18): Open.** Next: migrate the remaining tsdown configs from `external`/`noExternal` to `deps.neverBundle`/`deps.alwaysBundle` and compare the client bundles. `git grep` still finds `external`/`noExternal` in `plugins/agent-control`, `app-shell`, `blends-frame`, `cloud-sessions`, `command-reply`, `launcher-desktop`, `mount-anchors`, `plugin-admin`, `shortcuts`, `sign-in`, `support`, `versions`, `workspace` and others, on tsdown `0.22.2`/`0.23.0`; `plugins/ui/tsdown.config.ts` and `framework/packages/framework/tsdown.config.ts` already use `neverBundle`.
- [ ] T099 [found 2026-10-27, the slice 9 live check in an isolated Desktop] With the "Add an API key to get started" dialog open, Desktop covers the sidebar with a light grey wash while the main area stays dark, so the sidebar reads as disabled and brighter than the page; Web dims both evenly. Screenshot taken from `scripts/live-run.mjs desktop --no-key`. Likely the macOS sidebar vibrancy (a transparent sidebar over the window material) under the modal's backdrop. Gate: the same dialog in Desktop and Web dims sidebar and main area alike, compared side by side.
  - **Status (2026-12-18): Open.** Next: reproduce the dialog on the current Control Center/desktop-shell in an isolated home and fix or close it. Checked current main: `plugins/desktop-shell/window.ts` has no `vibrancy` option and `plugins/app-shell/src/client/styles.ts:15` keeps the sidebar transparent; no `vibrancy` match was found in the sibling repos, and the old `apps/acryl-desktop` and `live-run desktop` left the monorepo, so the original screenshot cannot be rerun here.
- [ ] T100 [found 2026-12-09, booking box on WebBoxes, by Fork5] `@acryldev/kv-db`'s `update` reads with a plain `SELECT` inside `db.transaction`, and `@acryldev/db-postgres` adds no `FOR UPDATE`, although plugins/kv-db/README.md says the Postgres provider brings it. Safe in one process (SQLite serializes); on Postgres two processes (an edit box and its published copy on one database) can lose an update. Fix in kv-db: lock the row (`SELECT ... FOR UPDATE`, or an advisory lock on the key) when the provider is Postgres; add a conformance test with two connections racing one key. The booking app covers it meanwhile with a transaction advisory lock.
  - **Status (2026-12-18): Done on branch `fix/t100-kv-db-update-lock`, awaiting review.** `kvOnDb`'s `update` detects `SELECT ... FOR UPDATE` once inside the first update's transaction (Postgres: `@acryldev/db-postgres` and `@acryldev/db-pglite`; SQLite rejects its syntax and stays on the plain single-writer transaction). On Postgres it inserts a placeholder for a missing key with `ON CONFLICT DO NOTHING`, locks the row with `SELECT ... FOR UPDATE`, runs the callback and updates it, so a concurrent update (or set) of the key waits at the lock until the transaction commits. New `describeKvSharedConformance` in `plugins/kv/src/conformance.ts` (two connections: 20 racing updates on an existing key, and two on a missing key) runs from `plugins/db-postgres/tests/kv-shared.spec.ts`; on real Postgres 16 before the fix the counter ended at 10 and the missing key at 1, after it both are 20 and 2. `plugins/db-pglite/tests/kv.spec.ts` covers `kvOnDb` through the PGlite provider. `plugins/kv-db/README.md` and `plugins/kv/README.md` describe the lock and the shared suite. Checks: `@acryldev/kv`, `@acryldev/kv-db` (27 tests), `@acryldev/db-postgres` (36 tests on the PGlite socket server and on real Postgres 16), `@acryldev/db-pglite` (46 tests) all pass. Real Postgres was a throwaway `postgres:16-alpine` container on z370n behind an SSH tunnel, stopped after.
- [ ] T101 [owner 2026-12-10, found by the WebBoxes export bug] Lighter apps and boxes: find and remove what every Blend app and WebBox carries without needing it, so boxes start faster, load faster and weigh less. ACRYL desktop Blends already reuse one Electron and ship only their diff (plugins, capabilities, features); apply the same rule everywhere. Measure first, per Blend app and per box: install size and file count (node_modules, lib/ build output, `.acryl` door state, `.home`), cold start and first-paint time, memory. Then list candidates with numbers, each with a keep/remove decision: deepseek-harness packages and features the Cordis-first ACRYL no longer uses (owner: "maybe there is a lot from deepseek-harness that we don't need anymore"); duplicate copies of the same package across Blends (shared store, hoisting, one copy of the frame); build output and tests shipped inside a Blend; door/runtime files rewritten on every start. Each removal: its own commit, a real-boot proof (live-run), and the before/after numbers in docs/DEVELOPMENT-LOG.md. The WebBoxes twin is webboxesai specs/001 TD-007. Measurement (2026-12-10): `measurement-acryl-new.md` (the acryl new flow); phase 1 app weight, start and memory with the ranked candidates: `measurement-app-weight.md`. Measurement (2026-12-18): `measurement-box-and-app-2026-12-18.md` (one fresh app and one WebBoxes sandbox box: install size, cold start, first page, memory, unread packages).
  - **Status (2026-12-19): Open.** Landed in main: first-page brotli/gzip compression and immutable hashed assets (`a63933ee4`), weak ETag/304 on compressed responses (`e3576a997`), and stopping publication of source maps, tests and TypeScript sources from `@acryldev` packages (`22216ec7d`..`b9338df69`; frame core packages keep their `src/**` and build files for `acrylblends own`, spec 052 D18/T068). Minifying the `@acryldev` browser client bundles is on `feat/t101-minify-client-bundles`. The plugin graph and cytoscape are a lazy package-local chunk on `feat/t101-lazy-graph` (`5d04a5fc`): `lib/client.GraphView.js` (462,847 B, `require.async`) loads only when Settings > Plugins > Graph opens, the entry dropped 1,153,755 -> 691,291 B (691,976 B after T107), the first-page combo 6,733,421 -> 6,271,642 B decoded / 1,414,496 -> 1,267,154 B brotli, total first-page wire 2,247,196 -> 2,105,486 B, the Graph tab fetched the chunk once (br 144,984 B wire, immutable, 208 fibers / 403 relations) and a missing chunk (404) showed the fallback alert; npm tarball, verify-frame-publish staging and an app's own `acrylblends own blends-frame` build all carry and serve it (`proof/t101-lazy-graph-proof.md`). Full z370n gate green on `e3c41f4f`. Remaining: the upstream DSH request below; box-image items go to the WebBoxes worker. Phase 1 measurement is done (`measurement-acryl-new.md`, `measurement-app-weight.md`), phase 2 in `measurement-box-and-app-2026-12-18.md`; Electron on-demand landed in `9e29cd4a0`, `42c11f853`, `b2c2a7d59`.
  - **Upstream request (2026-12-19): minify the DSH client bundles.** The first page's `/plugins/??...&rev=` combo is 7,920,147 B of 57 unminified plugin bundles: 9 `@acryldev` bundles 2.72 MB (34.5%) and 47 `@deepseek-ai` bundles 5.13 MB (65.0%), plus `skill-mcp-manager` 40,892 B. ACRYL minifies its 9 bundles at build (`feat/t101-minify-client-bundles`): real boot on a fresh tarball-installed app took the combo from 7,924,710 to 6,733,421 B decoded (-1,191,289 B, -15.0%) and from 1,584,225 to 1,414,498 B brotli (-169,727 B, -10.7%); first-visit wire 2,014,953 to 1,845,214 B (-8.4%). Minifying the whole combo with rolldown/oxc measures 7,920,147 B to about 4.10 MB (-48%) and brotli q4 1,583,379 to 1,036,488 B (-34.5%, -547 KB). Ask upstream DSH to enable minification in its client bundle build (keeping the loader's `require`/`module`/`exports` names, as tsdown `minify: { mangle: { reserved: ['require', 'module', 'exports'] } }` does here); the biggest of those bundles are `dsh-client-ui-conversation` 716,146 B, `ui-chat` 565,328 B, `api-remotes` 512,686 B, `ui-trajectory` 421,616 B, `ui-sidebar-right` 331,059 B, `ui-sidebar-documentpreview` 269,081 B and `ui-workspace` 200,012 B. No ACRYL-side runtime minifier: shipping one would add its weight to every app and box (against T101) and cost about 233 ms per combo on first request.
  - **Upstream request (2026-12-19): coalesce `agentPresets/list` across ui-agent-preset stores.** A fresh blank app calls `agentPresets/list` 4 times (three independent `ui-agent-preset` stores plus the first `connection/reset` refresh; 165 B decoded / 339 B wire each) and `settings/describe` twice (eager settings mirror plus first-reset rerun, deliberate per DSH `startup-rpc-budget.e2e.ts`). ACRYL is not patching DSH: the calls start after first paint (FCP median 78 ms vs RPC starts 162-301 ms), an optimistic frame-side cache simulation (4->1 and 2->1) moved frame-ready 302.9 -> 288.5 ms (within run noise) and saved ~7.3 KB of 1,680,232 B wire (0.4%), and a safe generation-aware cache only reaches 4->2 (678 B); measured in the design note `design-dsh-0.3-client-lazy-rows.md`. Ask upstream DSH for one shared roster read (or client single-flight) across the agent-preset stores; keep `settings/describe` at 2.
  - **Upstream request (2026-12-19): bump `@modelcontextprotocol/server` to 2.3.0+ in `@deepseek-ai/dsh-cua-mcp`.** `@deepseek-ai/dsh-cua-mcp@0.3.0-rc.4` pins `@modelcontextprotocol/server` 2.2.0 exactly (Dependabot #197, #198, #199; fixed 2.3.0). ACRYL carries `@modelcontextprotocol/client ^2.3.0` and `@modelcontextprotocol/server ^2.3.0` as root `pnpm-workspace.yaml` overrides, as npm `overrides` in every generated/upgraded app's `package.json` (and app `pnpm-workspace.yaml` via the same `frameOverrides()`), and `framework/scripts/verify-npm-install.mjs` checks the generated app manifest carries both overrides and every installed copy is >=2.3.0 (the blank app installs client but does not install `dsh-cua-mcp`'s server copy today); DSH should widen its pins so DSH's own profiles do too. Control Center and ADE pin their own trees and need the same override (worker 3).
  - **Upstream request (2026-12-19): adapt `@deepseek-ai/dsh-upstream-skills@0.3.0-rc.4` to tar 8 so `tar` can move off 7.5.24 to 8.0.2+.** Dependabot #200-#213, #214-#221 (21 high + 1 medium) are fixed only in tar 8.0.0/8.0.2; no 7.x fix exists. Exact failure with `tar@8.1.10` (and 8.0.2 has the same API): `@deepseek-ai/dsh-upstream-skills` `src/archive.ts` does `const { t: list } = await import('tar')`, `const parser = list({ strict: true, onReadEntry })`, `await pipeline(archive, parser)`; tar 8's `list`/`t` is `(options, files?) => Promise<void>`, requires `file` or `fs` (or `input`), and no longer returns a stream parser, so it throws `TypeError: The "streams" argument must be specified` (`ERR_MISSING_ARGS`) in `pipeline` and rejects `TypeError: list needs input, or file and fs`. Root cause: tar 8 changed `list()` from a streaming parser to a Promise-based reader. ACRYL does not override `tar` until this is fixed.
    Ready suggestion for `src/archive.ts` using tar 8's streaming `Parser` class (present in 8.1.10; `strict: true` maps to `ParserOptions.strict`, and old `onReadEntry` is replaced by `Parser.next()` events `entry` / `body` / `entryEnd` / `end`; `Parser` does not decompress, so pair it with `createGunzip()`). Tested locally on the real pinned Tencent Meeting archive (`TencentCloud/tencentmeeting-cli@fae35f62615d2b9edf2fa3683957bbaab872e00b`): extracted 12 kept files / 190,307 bytes with SHA-256 `67226c613c4e0ac4013b2dec9b5c1d11d445d0e067f8cee787de7bff95745caf`, matching the pinned set:
    ```ts
    import { compose, type Readable } from 'node:stream'
    import { createGunzip } from 'node:zlib'
    import { Parser, type ParseEvent } from 'tar'
    // Keep FILE_TYPES, isKept and UpstreamSkillSelection from this file.
    export async function readArchive(archive: Readable, selection: UpstreamSkillSelection, maxBytes: number): Promise<Map<string, Buffer>> {
      const files = new Map<string, Buffer>()
      const seen = new Set<string>()
      let root: string | undefined
      let bytes = 0
      let current: { path: string; chunks: Buffer[] } | undefined
      const parser = new Parser({ strict: true })
      const onEvent = (event: ParseEvent): void => {
        if (event.type === 'entry') {
          const entry = event.entry
          const segments = entry.path.replace(/\/$/u, '').split('/')
          if (segments.some(segment => segment === '' || segment === '.' || segment === '..' || segment.includes('\\'))) {
            throw new Error(`the archive holds the unsafe path ${entry.path}`)
          }
          const [top, ...rest] = segments
          root ??= top
          if (top !== root) {
            throw new Error(`the archive holds ${entry.path} outside its top-level directory ${String(root)}`)
          }
          const path = rest.join('/')
          if (rest.length === 0 || !isKept(selection, path) || entry.type === 'Directory') {
            entry.ignore = true
            return
          }
          if (!FILE_TYPES.has(entry.type)) {
            throw new Error(`the archive holds ${path} as a ${entry.type}, not a regular file`)
          }
          if (seen.has(path)) throw new Error(`the archive holds ${path} twice`)
          seen.add(path)
          bytes += entry.size
          if (bytes > maxBytes) {
            throw new Error(`the kept files of the archive exceed ${String(maxBytes)} bytes`)
          }
          current = { path, chunks: [] }
        } else if (event.type === 'body') {
          if (current !== undefined) current.chunks.push(Buffer.from(event.data))
        } else if (event.type === 'entryEnd' && current !== undefined) {
          files.set(current.path, Buffer.concat(current.chunks))
          current = undefined
        }
      }
      const input = compose(archive, createGunzip())
      try {
        for await (const chunk of input) {
          parser.push(chunk)
          let event: ParseEvent | undefined
          while ((event = parser.next()) !== undefined) onEvent(event)
        }
        parser.end()
        let event: ParseEvent | undefined
        while ((event = parser.next()) !== undefined) onEvent(event)
      } finally {
        archive.destroy()
        input.destroy()
      }
      if (!files.has(selection.license)) throw new Error(`the archive holds no ${selection.license}`)
      return files
    }
    ```
- [x] T101 follow-up [found 2026-12-10 on AION during the measurement] The dev server does not stop while a request is still open: SIGINT (Ctrl+C) leaves the process running indefinitely, so `npm run dev` cannot be stopped. The stop's grace path must abort in-flight requests and their handlers after `STOP_GRACE_MS`, and a test must prove a hung request cannot hold the stop. Found while profiling the dev entry; the profile needed a timer to exit.
  - **Status (2026-12-18): Done.** Fixed by `89272a9dc` (in main): `plugins/node-server/src/index.ts:110` defines `STOP_GRACE_MS = 2_000` and `stop()` aborts/closes what outlives the grace, while `plugins/router/src/service.ts:274-300` aborts in-flight flights and settles them; tests prove a hung or open request cannot hold the stop (`plugins/router/tests/service.spec.ts` 'gives up on a request that ignores the abort after the grace period'; `plugins/node-server/tests/server.spec.ts` 'on dispose ends open event streams and frees the port'). The dev host's SIGINT path is bounded by the 5 s exit in `framework/packages/cli/src/ide-profile.ts`.
- [ ] T102 [owner 2026-12-10] "Continue in the cloud" and back, the ACRYL side of WebBoxes spec 030 FR-021 to FR-024: ACRYL Desktop, ADE and the CLI run their agent session on `@acryldev/durable` (plugins/durable), then a "Continue in the cloud" action uploads the session log and a git bundle of the workspace (with uncommitted changes) to a WebBoxes box over the platform's API, and "Continue here" pulls them back; one side owns the run at a time (a lease in the log). Model keys never travel. Proof: a run started in Desktop on a throwaway project moves to a sandbox box mid-task, finishes there without repeating a step, comes back and continues locally. Depends on WebBoxes 030 FR-001 to FR-004 (durable in the box).
  - **Status (2026-12-18): Open until merge (work complete on `feat/t102-live-move`).** Live Host mid-task move landed: DSH `SessionController.close` pnpm patch (`07af479eb`), `cloud-sessions` live preflight/close (`f674deb34`), converter handling of DSH context injections and aborted tool results (`a250ec113`); proved in the real Control Center window on AION in a throwaway HOME against sandbox `t102-live-final-174814` (deleted after): local bash task running, Host preflight ok, Continue in the cloud closed it and moved it, the box got the synthesized outcome-unknown result and finished `done.txt`/`TASK_DONE` without repeating the cut-off call, Bring it back merged 1 turn and a local follow-up answered `LOCAL_BACK_OK` (`proof/t102-live-move-proof.txt`, `proof/t102-live-move-*.png`). Full gate on z370n green (`GATE_EXIT=0`, `ca0549f71`). The 2026-12-15 development log and `specs/001-.../proof/t102-c-*` prove the cold-chat path (`plugins/cloud-sessions`, `plugins/session-move` 0.2.2, commit `40f77fbe4`). Terminal agent live move is T113.
- [x] T103 [found 2026-12-10 by WebBoxesAI_agent1, WebBoxes 030 FR-004] `@acryldev/durable`'s app tools do not know which submission they run for: `plugins/durable/src/plugin/tools.ts` toolsExtension calls `port.call(name, args, { signal })` only, so a host cannot refuse a late tool call from a run it gave up on (WebBoxes counts it to the next task). Fix: carry the submission's `requestId` (harness/types.ts:82, stored by harness/submissions.ts) to the tool's execute context (the harness tool runtime, harness/tool.ts `run()` -> `tool.execute(args, attempt.api, context)`), and pass it as `port.call(name, args, { signal, requestId })`; extend `ToolsPort.call`'s options type. Test: a tool registered through toolsExtension sees the requestId of the submission whose run called it, also after a kill and resume. No change to other tools.
- [x] T104 [fixed 2026-12-14: the virtual module id is the path in the package, plugins/ui/build/css-modules-plugin.ts; two folders build an identical lib/] [found 2026-12-11 during the blends 1.7.44 release] Builds are not reproducible across folders: the CSS-module plugin (`\0dsh-css:` regions in `plugins/ui/lib/client.js`) hashes class names from the absolute source path, so the same source built in another checkout gives other class names and other bytes, and the published tarball carries the builder's absolute path (`/Users/<name>/_projects/...`). The release check then calls an unchanged package stale and a bump cascades to every package that pins it (28 for `@acryldev/ui`). 1.7.44 was released from a worktree named `release-170` to match 0.4.0's bytes. Fix: hash from the path relative to the package root (or the package name plus that path), strip absolute paths from region comments, and add a check that two builds in two different folders give identical `lib/`.
- [x] T105 [found 2026-12-11 on mbpi9win by DS2_Fork3, fixed 44bc795917876e6f8a4f2b8d88e8ce11b5308fdf] Durable's faux stream waited one timer per 16-byte chunk, and Windows rounds a sub-15.6 ms timer up to 15.6 ms, so a 120 KB answer took minutes and the 30 s wait was never reached (the first hypothesis was right: the pacing, not the assertion). It is paced against an absolute schedule now, late timers caught up without a debt; the frame floor is 200, still enough that 200 x 120 KB exceeds the 20 MB bound a copy-per-commit regression would break. Proved on mbpi9win under Node 24.23 (test 4.3 s, suite 2193 passed, 9 skipped, twice, kill-resume proof PASS) and on macOS 24.19 (2202 passed, 4 skipped, twice). The C:\\Users\\alexa\\scratch-durable-win checkout is removed.
- [ ] T106 [found 2026-12-12 by WebBoxesAI_agent1, measured on z370n, webboxesai spec 030 section 8] The durable engine writes about 0.32 MB of disk per agent step (59 MB for 24 turns, against 4.1 MB for the loop engine), while the session file is only 0.9 MB after 183 steps: write amplification inside plugins/durable (engine pin 4a1ded9d). First hypothesis to test: the agent document checkpoints on every operation (`checkpointWhen: () => true` in plugins/durable/src/harness/agent.ts), so each step rewrites the whole agent state, and the WAL carries every page of it. Measure bytes written per step with a local harness first, then fix the cause (checkpoint policy, WAL checkpointing), keeping replay and fork-as-of correct. Memory (+50 MB idle) and step time (faster than the loop) were measured too and are not part of this ticket.
  - **Follow-up 2026-12-12 (WebBoxesAI_agent1, branch `fix/t106-durable-writes`).** Cause measured, not the checkpoint policy: the write-ahead log appends whole 4 KiB pages per commit, a step of a run is 8 commits, and the task upsert named all five indexed columns in `DO UPDATE SET`, so SQLite rewrote every index for a record-only change (7 pages; a bare table shows 7 frames against 1). `AgentDoc` is not the cost (`document_revisions` is 0.8 KB a step). Fixed in `commit.ts`: the task is written by exactly one of three upserts (record only; status and record; all columns). Log bytes per step, a 40-step run in `test/plugin/write-volume.test.ts`: 318,476 before, 210,017 after; one task write costs 2 pages for a record-only change, 3 for a status change (before: 7). Left as is, on purpose (2026-12-12): about 50 pages a step remain, and the two ways to cut them are engine design decisions: (1) a schema migration of the low-selectivity task indexes (`tasks_by_kind`, `tasks_by_abort_requested`, `tasks_by_background`: each new task row writes the table and five indexes, two new task rows a step), which touches the schema moved sessions must share; (2) batching the task transitions of a step (a generation task and a tool task each commit pending, running, running, terminal: 8 commits a step) in the scheduler. Smaller pages (1 KiB: 66,000 bytes a step in the same test) were tried and dropped: fewer log bytes are not fewer device writes, and they make new and moved session files differ. T106 stays open for these two.
  - **Follow-up 2026-12-18 (accepted direction).** Dropping the three low-selectivity task indexes (`tasks_by_kind`, `tasks_by_abort_requested`, `tasks_by_background`, about 25 KB a step) is wanted, but only together with the box side, never alone: schema 4 adds a migration that drops them, and session-move accepts schema 3 and 4 during the switch (the box's `checkSession` / `schemaOf` accepts both schemas and versions instead of requiring the file to equal the box's own engine schema). Ask the coordinator before building it. Batching a step's task transitions in the scheduler was considered and parked: crash semantics matter more than the roughly 25 KB a step it would save.
  - **Status (2026-12-18): Merged as 9b8a264f1.** Measured on main with the fixed 40-step scripted session in `plugins/durable/test/plugin/write-volume.test.ts`: 210,017 bytes of log a step (324 commits, 8.1 a step; 51 pages of 4 KiB a step). Where the pages went: task rows and indexes 23.7 (tasks table 9.5, tasks_by_status 6.1, tasks_by_conversation 2.0 and the three low-selectivity indexes 6.1), durable_metadata 8.1 (one page every commit), document revisions 9.2, entries + entries_by_conversation + record_ids 8.3, sqlite_schema header 1.5, submissions and the rest 0.2. Biggest reducible cause: latest-only documents (`pi.live`, `pi.usage`) had each base snapshot deleted and re-inserted, rewriting the revision table and both indexes (3 pages a snapshot, in 3 commits of a step: 37.7 KB a step). `PendingWrites` now updates the stored base row in place for current-only documents (document_id, seq and kind stay, so neither index changes) and drops superseded deltas; a latest-only base update now costs 1 table page instead of 3 (plus the commit counter, 2 pages with it). Re-measured: 184,885 bytes a step (-12.0%; 44.9 pages), commits unchanged. `write-volume.test.ts` now pins 200,000 bytes a step and adds the base-update page check. Not done here, left for a decision: the schema migration dropping `tasks_by_kind`, `tasks_by_abort_requested` and `tasks_by_background` (about 25 KB a step more, but the box's session-move check compares `sqlite_master` and `durable_schema.version` exactly, so sessions written by this engine would be refused on boxes still on schema 3 until the box image updates), and batching a step's task transitions in the scheduler (changes crash-transition semantics). Checks: `pnpm --filter @acryldev/durable run check` passes (build, typecheck, both suites 2,206 passed | 4 skipped each, and the kill-resume proof). Open: the schema 4 follow-up above only.
- [ ] T107 [owner 2026-12-12] Coding agents: install, update and activate every catalog agent (`plugins/workspace/src/agents/known-agents.ts`) so each can drive the app. The requirements and acceptance live in one place, webboxesai `specs/001-refactor-improvements-and-tech-debt/spec.md` TD-009 (the owner's rule: improvements and tech debt go there); this task is only ACRYL's code share of it (AG-02, AG-05, AG-07). Slice 1 built the typed `install` recipe (npm, pip with its entry script, pinned-checksum release binary with `.tar.gz` member; slices 5-6c added exact npm versions, pinned runtime packages and manifest-pinned binaries with sha256/sha512; 28 of 33 agents have one), the Host `agents/install` routes (view, install/update by id, remove; `install_not_possible` where the global prefix is not writable without root), and Install / Update / Remove on Settings > Agents; slices 2-6c built activation for 29 of 33 agents (see Closeout below). Open: activation for the 4 remaining catalog agents (Hermes skipped: PyPI package cannot be hash-pinned), install recipes for those 4 (Cursor also has no recipe), Windows pip/binary recipes (`install_not_possible` there), and final real-box acceptance for the remaining set.
  - **Closeout (2026-12-19).** 33 catalog agents in `known-agents.ts`; 28 have install recipes (`npm`, including exact versions and pinned runtime packages, `pip`, pinned binary including manifest-sourced Kiro/Ante/Devin/Antigravity/Autohand with sha256 or sha512) and 29 have activation in `plugins/workspace/src/agents/activation.ts`.
    - **Done, box model proxy (18):** Pi (`pi`), OpenCode (`opencode`), Qwen Code (`qwen`), Aider (`aider`), Grok (`grok`), Mistral Vibe (`mistral-vibe`), Crush (`crush`), Goose (`goose`), Kilo (`kilo`), Command Code (`command-code`), Cline (`cline`), Continue (`continue`), OpenClaw (`openclaw`), Kimi Code (`kimi`), OMP (`omp`), MiMo Code (`mimo-code`), Ante (`ante`), Autohand Code (`autohand`; account sign-in required with every provider, private provider/MCP config under appHome).
    - **Done, sign-in model (11):** Claude (`claude`), Codex (`codex`), GitHub Copilot (`copilot`), Gemini (`gemini`), Amp (`amp`), Droid (`droid`), Auggie (`aug`), Cursor (`cursor`; `--approve-mcps` is passed only when `acryl` is the only server in `~/.cursor/mcp.json`, otherwise no blanket approval and the Settings note says `Approve the acryl MCP server in Cursor.`), Kiro (`kiro`; sign-in required before chat/mcp/agent commands; MCP in `~/.kiro/settings/mcp.json` with env header), Devin (`devin`; sign-in; MCP in `~/.config/devin/mcp_config.json` with `${env:ACRYL_MCP_TOKEN}`), Antigravity (`antigravity`; sign-in; private HOME under appHome with literal-token `.gemini/config/mcp_config.json` 0600 in 0700 folders; `AGY_CLI_DISABLE_AUTO_UPDATE=true` turns off its background self-updater; the private-home sign-in is not a person's existing sign-in).
    - **Not activated yet (4), no install recipe:** Hermes (`hermes`; skipped in slice 6c: PyPI `hermes-agent` 0.19.0 cannot be pinned with `pip --require-hashes` because 5 of its 30 core dependencies are ranges and transitive hashes are missing; the box also has no Python runtime; an unpinned throwaway measurement ran at 184.9 MiB RSS sum and spawned a runtime `pip install edge-tts`), Trae (`traecli`), Codebuff (`codebuff`; deprecated in the catalog: service shut down 2026-12-01, no Freebuff entry yet), Rovo Dev (`rovo`).
    - **Not possible yet:** none proven impossible; public docs for every remaining agent show instructions/MCP conventions or open source, though exact config paths still need verification for some (Continue's docs URL returned 404; Kimi, Hermes, Rovo Dev and Devin paths to pin). Windows remains the existing limit for pip and binary install recipes (`install_not_possible`). Cursor's per-session MCP approval is all-or-nothing (`--approve-mcps`), so a file with third-party servers leaves approval to the person by design.
    - **Evidence:** slices 1-4 merged (`2a3f5c22e`, `46f8783b3`, `ba8a4bc7a`/`ffa3943ac`, `d17c349f1`, `ba88d4ee6`, `36e1f4e62`); slice 5 merged on main (`1fa59d88c`) (`eba8f9989`, `b9aa29675`, `536365462`, rebased on DSH 0.3 main `10b11b842`): activation for Command Code, Auggie, Cline, Continue and OpenClaw; slice 6a on `feat/t107-slice6a` (`aa8620828`, `50c77c683`, `4b49313b0`): activation for Kimi Code 2.10.1, OMP 19.8.4 (with pinned Bun runtime 1.5.0) and MiMo Code 0.1.18, Codebuff marked deprecated with the 2026-12-01 shutdown note (no Freebuff yet), workspace typecheck green, 1001 passed | 1 skipped, `lint:library` green; slice 6b on `feat/t107-slice6b` (`dbabd71ea`, `aacf7a474`, based on `feat/t107-installer-streaming`): pinned binary recipes and activation for Kiro 3.13.0, Ante 0.4.11 and Devin 3000.17.20, workspace typecheck green, 1014 passed | 1 skipped, `lint:library` green; slice 6c on `feat/t107-slice6c` (`9654a3f78`, `3c6a4fcb9`, `3acd48d54`, stacked on `feat/t107-slice6b`): sha512 binary recipe support, Antigravity 1.6.1 and Autohand 0.9.15 pinned binaries and private literal-token configs under appHome, Hermes skipped for unhashable PyPI dependencies, workspace typecheck green, 1023 passed | 1 skipped, `lint:library` green; real-box proofs `proof/t107-agent-activation-proof.md`, `proof/t107-slice2-box-proof.md`, `proof/t107-goose-activation-box-proof.md`, `proof/t107-cursor-kilo-box-proof.md`, `proof/t107-slice5-box-proof.md`, `proof/t107-slice6a-box-proof.md`, `proof/t107-slice6b-box-proof.md`, `proof/t107-slice6c-box-proof.md`.
    - **Next step:** stop after slice 6c and wait for the merges (6a, streaming, 6b, 6c in that order). Slice 6d then covers the remaining non-deprecated agents that have a supported install path (`trae`, `rovo`); Hermes stays skipped unless its shipped PyPI package can be hash-pinned, Codebuff stays deprecated with no Freebuff entry yet, VERIFY items stay skip-unless-proven, and Windows pip/binary recipes remain open.
    - **Follow-up branch (`feat/t107-installer-streaming`, based on slice 6a `d6debb2da`; rebase onto main when slice 6a merges):** `2c2bc9afa` adds Settings > Agents notes that the OMP and MiMo Code full-screen TUIs are near the 1 GiB box limit and headless mode is the reliable way; `bb7ac15cc` streams installer binary downloads to a 0600 temp file in a 0700 folder, hashes while streaming, verifies the checksum before unpacking, streams tar.gz extraction from the file with the regular-files-only rule, creates a fresh box's agents prefix before the temp folder, and adds a 32 MB archive memory test. Workspace typecheck green; workspace tests 1006 passed | 1 skipped; `lint:library` green; real 1 GiB box proof `proof/t107-installer-stream-proof.md` (box deleted): Goose 1.64.0 installed through Settings > Agents, Host process peak RSS 302.4 MB, `oom_kill` delta 0.
  - **History (2026-12-19, before closeout): Slice 2 merged; slice 3 (Goose binary recipe) done on branch `feat/t107-slice3-goose`, awaiting review; Windows open.** Slice 2 (`46f8783b3`) adds activation, where each agent's own docs define the format, for nine more catalog agents: Gemini CLI (GEMINI.md -> @AGENTS.md, .gemini/skills link, ~/.gemini/settings.json MCP entry), Qwen Code (QWEN.md, .qwen/skills, private --mcp-config, OpenAI-compatible box proxy env + --auth-type openai), GitHub Copilot CLI (.github/copilot-instructions.md pointer, .github/skills, private --additional-mcp-config @file), Amp (private --mcp-config), Aider (CONVENTIONS.md pointer, --read AGENTS.md, AIDER_OPENAI_API_BASE/KEY and --model), Grok (.grok/config.toml marked block with env-referenced MCP headers + custom model, --model acryl-box), Mistral Vibe (.vibe/config.toml marked block with env-referenced MCP auth/provider/model, VIBE_ACTIVE_MODEL), Crush (crushrc marked block with env-expanded provider/MCP commands and large/small models), Droid (~/.factory/mcp.json merge). User edits and existing settings stay; private files with literal secrets are 0600. Remaining catalog agents are not in this pass: Goose waits for slice 3's binary recipe; Cursor's MCP needs per-session approval; Kilo's JSONC config merge was not done; the rest were not implemented here. Checks: workspace build, typecheck, 942 passed (1 skipped), activation 26 tests; lint:library green. Slice 1 is in `2a3f5c22e` (proof in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-agent-activation-proof.md`). Real-box proof on sandbox box `t107s2-proof-0019` (deleted): Qwen Code on the box DeepSeek proxy wrote `qwen-proof.txt` (`QWEN_PROXY_OK`) through the activation env/args, Droid listed all four ACRYL MCP tools, and a user-edited GEMINI.md survived a second Gemini activation; evidence in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-slice2-box-proof.md`. Slice 3 (`9ce963970`) gives Goose a pinned binary recipe for darwin-arm64, darwin-x64, linux-arm64 and linux-x64 from goose v1.64.0 with the release's published sha256 checksums; binary recipes can now name a `.tar.gz` archive member, and installation checks the archive checksum before unpacking only that member with a built-in tar reader and writing it executable into `bin`. Tests cover recipe validation, archive extraction, checksum and missing-member refusals, removal and the missing-agent hint; the real darwin-arm64 archive was verified to unpack to the 182 MB goose executable with matching sha256. **Checks:** workspace build, typecheck, 951 passed (1 skipped); `lint:library` green. Real-box proof on sandbox box `t107s3-proof-0026` (deleted): Goose installed through Settings > Agents as the Linux x64 binary (1.64.0, managed), started in a `goose` workspace PTY, and the Goose TUI answered that its startup project hints come from `AGENTS.md` with first heading `acryl`; evidence in `specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-slice3-goose-box-proof.md` and `t107-goose-settings-installed.png`. Goose activation (`25b1b217e`, branch `feat/t107-goose-activation`) merges Goose's provider/model/box-proxy and ACRYL MCP extension into `~/.config/goose/config.yaml` while preserving personal config; real-box proof on deleted sandbox box `t107-goose-act-0031` installed Goose through Settings > Agents, started it in a PTY with no hand-written config, and Goose read `AGENTS.md` and listed the ACRYL MCP tools (`specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-goose-activation-box-proof.md`). Cursor and Kilo activation (`8c39b841e`, branch `feat/t107-cursor-kilo-activation`) adds Cursor's `~/.cursor/mcp.json` merge with `--approve-mcps` per-session approval and Kilo's JSONC merge of box provider/model plus ACRYL MCP server; real-box proof on deleted sandbox box `t107-ck-act-0041` showed Cursor's merged config/approval flag and live MCP tools, and Kilo on the box proxy reading AGENTS.md and listing ACRYL MCP tools (`specs/001-acryl-refactor-improvements-and-tech-debt/proof/t107-cursor-kilo-box-proof.md`).
- [ ] T108 [owner 2026-12-13] The shared box, ACRYL's share of webboxesai `specs/039-shared-box-hosted-anywhere/spec.md` (requirements and acceptance live there): several people attached to one box's frame Host. Done and merged 2026-12-14 (cce883e47, development log): who is attached and the watch level in `plugins/node-server/src/person.ts`, watchers refused secret files, presence in the frame bar, shared terminals with a watcher's output-only stream, an open file tab that follows the disk, "Asked by <name>" under each answer; proven on a real box (spec 039 step2.md, step3-proof.md). Open: the agent reading who asked (T109 measured that the frame's `agent/pre-step` hook is reached for a box's chat, but the speaker note still goes to `turn/start`); one agent per box (spec 039 FR-006c: the box page's chat and MCP become clients of the Host's sessions); several people resizing one terminal (the last resize wins); a watcher can read a tracked `.env` through a git diff; names of who asked are in memory only (lost on a Host restart); a template release so boxes get it without patching.
  - **Status (2026-12-18): Open.** Next: close the remaining spec 039 items: the agent reading who asked (move the speaker note onto the pre-step context now that T109 shows the hook is reached), one agent per box (FR-006c; no implementation found in `plugins/blends-frame` or `plugins/node-server`), several people resizing one terminal, a watcher reading a tracked `.env` through a git diff (`person.ts` checks only `FILE_READS`), persisting who asked (`plugins/blends-frame/src/speaker.ts` keeps turns in memory), and a template release on the WebBoxes side. Base shared-box work merged in `f80903b63`, `39b116f22`, `da7017644`, `4597ee7f7`, `35cf1ea84`; development log `cce883e47`.
- [ ] T109 [found 2026-12-14 on room-proof, spec 039 step 3] The frame's `agent/pre-step` listener, registered from `plugins/blends-frame` on the Host context, never ran for a chat in a WebBoxes box (trace: the note arrived, no pre-step line). `plugins/blends-frame/src/selection-context.ts` (the picked element as context) uses the same hook, so it likely never reaches the agent in a box either. Reproduce in a box (or the same composition locally): pick an element, send, and look for the "Selected:" row; then find where that chat's steps are dispatched and register the hooks where they run.
  - **Status (2026-12-18): Done on branch `fix/t109-box-pre-step`, awaiting review.** Measured on sandbox box `t109-proof-2115` (deleted after): the frame's `agent/pre-step` hook is reached for a box chat, but DSH logs the step's `user/message` after the pre-step decision, so `lastHumanMessageAt(session)` returned the previous turn and `SelectionInbox.take` refused the pick; the send's HTTP hand-off can also arrive after the step started. `installSelectionContext` now identifies the person's message from `decision.messages`, checks the pick against that message's inbox arrival (`agent/inbox/spliced`), and the chip arms/disarms the chat (`POST`/`DELETE /api/acryl-blends-frame/selection/arm`) so the pre-step waits up to 1 s for a late hand-off. Tests in `selection-context.spec.ts`, `selection.spec.ts`, `SelectionChip.spec.tsx`; proof with screenshots and session evidence in `proof/t109-box-pre-step-proof.md`. Implementation `6933338dac0fe83c83e21dbf899e1e72b83986f7`; `speaker.ts` comment corrected, its "Asked by" row still reads `turn/start`.
- [ ] T110 [owner 2026-12-14, parked by the owner: "i'll come back to this new ux later"] One side panel instead of two in the Blends frame (owner: two panels eat the app's canvas; one panel like Lovable and Base44, movable left or right, optional). Click-and-feel mockup with today's layout, width math and options A (chat first: branch and version switchers in the panel header, Restore under each answer, tools as tabs, dock left/right, Cmd+\\ hides), B (icon rail) and C (floating, draggable panel): `specs/001-acryl-refactor-improvements-and-tech-debt/acryl-ux-refactor-improvements-usability-experiments/single-panel.html`. Open questions for the owner: A, B or C (or A with C's floating mode); docking default; keep two panels as an option. Next once decided: build the chosen layout behind a frame setting reusing today's LeftPanel/RightPanel parts, try it with two people on the shared demo box.
  - **Status (2026-12-18): Open.** Next: owner chooses A, B or C (and the docking default / whether two panels stay an option) from `specs/001-acryl-refactor-improvements-and-tech-debt/acryl-ux-refactor-improvements-usability-experiments/single-panel.html`; implementation waits on that decision.

## Open in Control Center from the Blends store: acryl:// link

Follow-up requested 2026-12-16 while adding the store view to acrylblends.github.io. The store already has "Run on WebBoxes.ai"; an "Open in Control Center" action can ship once Control Center handles `acryl://` links. Control Center registers no `acryl://` protocol handler today, so the button is not built yet.

- [ ] T111 Open in Control Center from the Blends store.
  - **Protocol registration**: register `acryl://` on macOS (`CFBundleURLTypes` in the desktop app's Info.plist), Windows (`HKCU\Software\Classes\acryl` URL protocol with its launch command), and Linux (`x-scheme-handler/acryl` MIME association and `.desktop` entry). The installer registers it and uninstall removes it cleanly.
  - **Handler**: when Control Center receives `acryl://new?blend=<id>` (or the final agreed URL form), open its New app flow with the Blend id preselected and validated against the registry; refuse an unknown id and do not leave a blank window when a URL arrives.
  - **Store button**: once the handler exists and the URL contract is stable, add the "Open in Control Center" action to the acrylblends.github.io `/blends` store cards and Blend detail page, next to "Run on WebBoxes.ai" and the copy command, hiding it for entries the app cannot start.
  - **Acceptance**: on macOS, Windows and Linux, the button on the live store opens Control Center's New app with the same Blend selected; an unknown id falls back cleanly; uninstalling removes the protocol registration.
  - **Status (2026-12-18): Done on branches, awaiting review.** Landed on acryldev/acryl `feat/t111-open-in-control-center` (desktop-shell protocol declaration/registration and link delivery, launcher openLink/state/ack/route with 5 per 10 s limit, Community trust tick, packer protocol registration for macOS Info.plist, Windows NSIS and Linux .desktop; launcher `timing.mjs` added to its files list), acrylblends/63-acryl-control-center `feat/t111-open-in-control-center` (`acrylblends.protocols: ["acryl"]`), and both store sites `feat/t111-open-in-control-center` (button on cards and Blend page, 3 s fallback to the Control Center store page). Proof on AION and the Linux .desktop inspection on z370n are in the coordinator report; releases stay with the coordinator.

## Continue in the cloud: title the chat in the brought-back dialog

Follow-up requested 2026-12-16 after the Control Center 0.2.38 isolated-home proof. The "Took ... back" dialog shows the internal session id (`t102-cc-0238-history-mxqnb7a4`) and the full saved sqlite path.

- [ ] T112 The cloud "Took ... back" dialog names the chat by its title, not its session id, and hides the saved-copy path behind a small "Show the box's copy" link.
  - **Title**: use the chat's title for the moved session, e.g. `Took "CC 0.2.38 old chat" back: 1 new turn from the box added.` Fall back to the session id only when no title is available; keep the same wording in the frame's dock and the IDE dialog.
  - **Saved copy**: move the "The box's copy is saved at ..." sqlite path out of the dialog body behind a "Show the box's copy" link that reveals or opens it; the main message stays short.
  - **Capture**: `proof/t102-release-cc-0238-history-brought-back.png` (the 0.2.38 proof dialog showing the session id and path).
  - **Tests**: update the cloud dock/dialog tests for the title wording and the revealed saved-copy path.
  - **Status (2026-12-18): Done on branch `fix/t112-back-dialog-title`, awaiting review.** The brought-back message names the chat by its title in quotes (`Took "CC old chat" back: ...`), falling back to the session id only when no title is available. Cold chats have no title in the DSH sessions list, so the Host records the chat's title on the cloud record when the session moves (`CloudRecordView.title`, read from the session log's `session/title` event with key-shaped text removed); the dock and dialog use it when `useSessions` has no title. The saved-copy sqlite path is hidden behind a small "Show the box's copy" button (`aria-expanded`, becomes "Hide the box's copy") that reveals it; the not-merged/released-unmerged notes use the same link. Tests updated and added in `plugins/cloud-sessions/tests/client/actions.spec.tsx` and `tests/host.spec.ts`; `pnpm --filter @acryldev/cloud-sessions run check` passes (49 tests). Proof in `proof/t112-back-dialog-proof.txt` and `proof/t112-back-dialog-{before,after}-{dark,light}.png`, `proof/t112-back-dialog-after-revealed-{dark,light}.png`: Control Center 0.2.41 from a throwaway HOME with sandbox box `t112-proof-2105` (deleted after), before on released cloud-sessions 0.1.2 and after on this branch's build.

## Live mid-task move in the terminal agent (`/cloud`)

Follow-up requested 2026-12-18 during the T102 live mid-task move. The terminal agent (`acryl ade --tui`) opens
its DSH session through `runtime/harness-runtime`'s `createAcrylSessionBridge` in its own process. That bridge
holds the `AgentHandle` and therefore the DSH write lock (`SessionAlreadyOwnedError` for any other writer); the
TUI serves no Host port and mounts no `SessionController` or `cloud-sessions` row. Running `acryl cloud send`
from another terminal mid-task cannot close the live TUI session (it would need a cross-process protocol, or
killing the TUI process and leaving an open turn). The Host chat path is covered by the `SessionController.close`
pnpm patch and `plugins/cloud-sessions`; the terminal needs an in-process command instead.

- [x] T113 Live mid-task move in the terminal agent: a `/cloud` command inside the TUI process.
  - **Finding**: `createAcrylSessionBridge` (`runtime/harness-runtime/src/session-bridge.ts`) creates or resumes
    the Agent through `ctx.agents.create`/`resume` and keeps the handle in its `handles` map; a separate
    `acryl cloud send` process gets `SessionAlreadyOwnedError` (`plugins/session-move/src/prepare.ts:51-57`,
    `plugins/session-move/src/cli.ts:91-94`). The TUI profile composes `dsh-base` only
    (`runtime/harness-runtime/src/engine-dsh.ts`, `DEFAULT_PROFILE_BUNDLES`), so no `SessionController` row or
    `cloud-sessions` Host routes exist there; the TUI announces itself with no port (`apps/acryl-cli` in
    acryl-terminal).
  - **Design**: the move starts inside the TUI process, so no second process fights for ownership and no
    cross-process protocol is needed. Add a `/cloud` command registered through `ctx.get('tuiCommands')`
    (the existing in-process plugin command surface, `apps/acryl-cli/src/tui/tui-commands-service.ts`) with a
    small TUI overlay or prompt flow: it closes the bridge's own active session handle immediately (abort the
    running turn, write the aborted `turn/end`, flush and release the writer lock, without waiting for the turn
    to finish as `dispose()` does), runs the same move library functions as `acryl cloud` (`prepareMoveToBox`,
    `sendSessionToBox`, `sendWorkspaceForMove`, `watchBox`, `messageInBox`, `takeBackFromBox`,
    `readWebBoxesToken`, key confirmation), shows the continue text, and re-attaches/resumes the local session
    on cancel or bring-back. The token path and box pairing stay the shared ones in
    `<person home>/.secure-storage/webboxes/token`; keys are stripped from the snapshot as before.
  - **Tests**: bridge close aborts a running turn and releases the writer lock (a second persistence write
    open succeeds); command registration/unregistration through `tuiCommands`; prepared keys question and
    refusal messages match `plugins/session-move`; a busy/no-op close and a failed prepare re-attach the
    session. Real proof on z370n with a throwaway HOME and sandbox box, using the built terminal runtime
    against this checkout.
  - **Status (2026-12-18): Done.** `AcrylSessionBridge.close(sessionId)` in `@acryldev/harness-runtime` 0.3.1
    (ce528dc80; `session-bridge-close.spec.ts`: running turn aborted with cause disposed, writer lock released,
    reopen works; uses DSH's core `AgentHandle.dispose`, no SessionController patch) and `/cloud` in
    acryl-terminal main (`a3d424d`, on harness-runtime 0.3.1 and session-move 0.3.3; `a934332` warns before
    sending when the project folder is not a git repository, so only the conversation moves). Proved on z370n
    with `scripts/live-run.mjs tui` in a throwaway root against sandbox box `t113-tui-233020` (deleted): a
    running `sleep 180` bash task moved mid-task, the box got the synthetic outcome-unknown result and wrote
    `done.txt` TASK_DONE without repeating the cut-off call, bring-back merged 1 turn, local follow-up answered
    LOCAL_BACK_OK (`proof/t113-tui-proof.txt`, `proof/t113-tui-final-pane.txt`). Terminal release 0.3.2 was
    prepared on acryl-terminal branch `release/v0.3.2`.

## Remove the Control Center stopgap patch after upstream

- [ ] T114 Remove the Control Center `postinstall` patch once DeepSeek Harness ships `SessionController.close`.
  - **Finding**: released Control Center 0.2.40 applies the DSH `SessionController.close` patch at npm install through its own `postinstall` (`scripts/patch-dependencies.mjs`, `patches/@deepseek-ai__dsh-api-session-controller@0.2.0-rc.2.patch`), because the monorepo pnpm patch cannot reach an app that installs DSH from npm. The guard checks the exact package version 0.2.0-rc.2 and file hashes before and after; on any mismatch it changes nothing and prints one clear line, and `cloud-sessions` falls back to the exact refusal sentence. Stopgap only; other Blends keep that refusal until upstream ships `close()`.
  - **Remove when upstream ships `close()`**: the ready PR text is `pr-dsh-session-controller-close.md`; once a DSH release carries `SessionController.close`, bump `framework/frame/packages.json` and Control Center to it, delete the CC patch file, `scripts/patch-dependencies.mjs`, its test and the `postinstall` script, and update `plugins/cloud-sessions/README.md`.
  - **Status (2026-12-18): Open.**
