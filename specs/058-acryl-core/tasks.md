# Tasks: ACRYL CORE (spec 058)

State on 2026-12-28. `[x]` done and proven, `[~]` partly, `[ ]` open.

## A. The CORE app

- [x] T001 A CORE app is made, installed, started and driven by an outside agent over MCP, measured against the full one (spec.md, "Measured").
- [x] T002 The boundary check (spec 049 T033): `pnpm run verify:core-boundary`.
- [~] T003 `create-blends` reads `"edition": "core"`: no frame unless `--desktop`. The code and its test are on `main`; the npm release is open.
  Done when: `npm create @acryldev/blends@latest my-crm -- --from acrylblends.small-crm-core` makes a CORE app without `--bare`.
- [ ] T004 `--bare` with any registry Blend installs with npm: the vendored framework plugins and their pins move to the release that `create-blends` belongs to,
  as the full path's `upgrade` does. Today older entries stop with `ERESOLVE`.
  Done when: every `acrylblends` entry of the registry that has no frame dependency installs and passes its own tests with `--bare`.
- [x] T005 A new CORE app carries only CORE's files: no `frame/`, no `src/frame.ts`, and an `AGENTS.md` that does not speak of the frame.
- [ ] T006 `@acryldev/core` as a package an app depends on in place of copied source. Needs the owner's yes on the boundary.

## B. Driven by the person's own agent

- [x] T010 The door offers `frame`, `window` and `menu` verbs only when something provides them. Done when: a CORE app's `tools/list` has 11 tools.
- [x] T011 The refusal of a plugin with a relative framework import names the package import to use.
- [ ] T012 `brief` answers with the plugin guide an agent needs before it writes one, so an agent that has only MCP and no files can start.
- [ ] T013 The same job as T001 with a second agent (Codex), and the ready setup lines for both in the docs.
- [ ] T014 `look` without a person's browser: a headless page the app opens on request, off by default.

## C. The registry

- [x] T020 The mark: `edition` in `acryl.template.json`, checked by the registry's CI, in `index.json` and `catalog.json`, shown as ACRYL CORE by
  acrylblends.github.io and acryl.dev, with the right command and no start button that would add the frame.
- [x] T021 The first CORE Blend: `acrylblends.small-crm-core`, Small CRM with no agent, chat or frame. 30 of 30 tests, no agent package, 42 MB.
- [ ] T022 A filter "ACRYL CORE" in the stores, once there are more than a few.
- [ ] T023 One Blend, both editions (spec 049 T037).

## D. ACRYL CORE boxes on webboxes.ai

- [x] T030 Until T031, webboxes.ai leaves CORE entries out of its list, so nobody gets a framed app by surprise.
- [ ] T031 A CORE box: its own light image, started and checked as the app alone, labelled ACRYL CORE, with a "connect your agent" page where a full box has its chat.
- [ ] T032 The app's tools through webboxes.ai's MCP server (D3): list and call them with the person's role, every call in the activity log.
- [ ] T033 Proof: an outside agent creates a CORE box, adds a feature, checks it and hands the address to a second person, with no hand on the server.
- [ ] T034 Measure how many CORE boxes one rented server holds against full ones (input for the price).
