# @acryldev/blends 1.7.61

Released 2026-12-19.

- **C1 chat display rows load lazily.** `@acryldev/blends-frame` 0.10.0 keeps the live-event rows (approval and
  user-question cards) in the boot composition and loads the five display rows (tool, attachment, goal, message
  feedback, deliverables) through the frame's ensure route when host state needs them: a running or restored nonblank
  session, active user questions or a goal, or the first attachment input. The frame boot check proves a first-turn
  approval card shows without a click and survives a reload.
- **More coding agents in a box (T107 slices 6b and 6c), plus clearer version rows.** `@acryldev/workspace` 0.8.0
  activates Kiro, Ante, Devin, Antigravity, Autohand and Trae in a box with their documented sign-in or box model proxy
  setups and private configuration files (Trae's multi-member archive is installed from its named member; the Rovo Dev
  catalog entry is corrected); Antigravity keeps ACRYL's checked binary by disabling its auto-update and explains the
  private sign-in. Binary recipes accept SHA-256 or SHA-512, installer downloads stream to private temporary files
  (a 203.8 MB Goose install in a 1 GiB box peaked at 303.7 MB Host RSS with no OOM), and Settings > Agents now says
  plainly when an installed agent is newer than, older than, or differs from ACRYL's checked version.
- **Cloud send checks the box before uploading.** `@acryldev/session-move` 0.6.0 preflights a send: the WebBoxes token
  exists and is accepted, the box exists and is reachable, it runs the durable agent with a model key, and (when the
  platform exposes the route) the box engine's schema and document versions accept the local session. Each failure is
  one plain sentence naming the page or command to fix, and nothing is uploaded.
- **The release checks and publishes every package it owes.** `release-local.sh` now lists every public `@acryldev`
  package on the release commit whose version npm lacks outside its closure, packs and checks them (tarball files, no
  source maps, no `workspace:` ranges, every `@acryldev` dependency available), publishes and tags them
  `pkg/<folder>/v<version>`, and verifies Control Center's and ADE's pins on npm before calling the release done.
- **MCP dependencies fixed.** The workspace overrides `@modelcontextprotocol/server` to `^2.3.0` (2.6.0 installed), and every
  generated or upgraded app overrides both `@modelcontextprotocol/server` and `@modelcontextprotocol/client` to `^2.3.0`, so
  DeepSeek Harness's pinned 2.2.0 server no longer brings its MCP server advisories; the fresh-app npm install check asserts
  every installed server copy is at least 2.3.0.
- **T106 durable harness.** `@acryldev/durable` 0.5.0 adds the 24-turn write-volume harness test used to measure durable
  write amplification.
- **Tar alerts wait upstream.** The 22 npm audit alerts for `tar` remain open because the affected copy comes from
  DeepSeek Harness: ACRYL does not override `tar`, since tar 8 breaks DSH's skill extraction, so the fix waits on an
  upstream DeepSeek Harness change.
- **Packages published with it:** `@acryldev/blends` 1.7.61, `@acryldev/create-blends` 1.7.61,
  `@acryldev/blends-frame` 0.10.0, `@acryldev/workspace` 0.8.0, `@acryldev/session-move` 0.6.0,
  `@acryldev/cloud-sessions` 0.4.0 (its packed dependency on session-move 0.6.0), `@acryldev/durable` 0.5.0 (the T106
  24-turn write-volume harness test) and `@acryldev/harness-runtime` 0.6.0 (a test recording the upstream tar adaptation
  ask).
