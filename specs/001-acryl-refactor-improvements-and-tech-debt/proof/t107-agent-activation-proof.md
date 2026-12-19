# T107 slice 1 proof: agent activation in a WebBoxes box

Branch `feat/t107-agent-activation` from `origin/main` at `9933299e4`.

- `8a240d953` (formatting follow-up `97a5fc597`; template symlink fix `a7a798d2`): framework change: the frame overlay mounts `@acryldev/agent-control` with `online: true` (row `acryl-agent-control`), generated apps keep `AGENTS.md` as the only guide (`CLAUDE.md` is `@AGENTS.md`), and skills live once under `.agents/skills`; Claude activation links `.claude/skills` to it (templates refuse symbolic links).
- `2a3f5c22e` (menu label fix `6db809743`, verification script label matching `9daf571c3`): activation of Claude Code, Codex, Pi and OpenCode; the Settings > Agents model notes; the frame `+` menu reading installed enabled catalog agents; and the agent-control MCP access port and stricter operator guard.

Sandbox box `t107-proof-0015` (organization `dysprosium`, project `Boxes`, standard engine, Blank app). It was created for this proof and deleted after (`box_delete`, `drop_data`; the box and its files are gone). Because the box image template predates this branch's `FRAME_PACKAGES` change, the throwaway box was patched like T109: built `@acryldev/workspace` (`lib/index.js`, `lib/ui.js`), `@acryldev/agent-control` (package plus `lib/index.js`, `lib/client.js`), and `@acryldev/blends-frame` (`lib/index.js`, `lib/client.js`) were copied into `/workspace/node_modules/@acryldev/`, and the app's `cordis.patch.yml` got the `acryl-agent-control` row with `online: true`. Hashes were compared before restart; the box started cleanly. The template release goes with the next framework release.

## Acceptance 1: update Claude Code from Settings > Agents

The image seeded Claude Code 2.1.353 in `/opt/agents`. To exercise the update path, the box's writable agents folder was set to the previous release first: `npm install -g @anthropic-ai/claude-code@2.1.352` (npm prefix `/workspace/.home/.agents`). Opening Settings > Agents showed:

`Claude  claude  Sign in inside the box.  2.1.352 · 2.1.353 is out  Update  Remove` (`t107-agents-before-update.png`).

Clicked **Update**: the row went through `Updating...` and became `2.1.353 · up to date Update Remove` (`t107-agents-after-update.png`). Restarted the box and reloaded the page: the row still showed `2.1.353 · up to date` (`t107-agents-after-restart.png`). In the box's Terminal tab, `claude --version` printed `2.1.353 (Claude Code)` (`t107-claude-version-terminal.png`); the executable is the managed link `/workspace/.home/.agents/bin/claude -> ../lib/node_modules/@anthropic-ai/claude-code/bin/claude.exe`.

## Acceptance 2: install OpenCode and drive the app

Clicked **Install** on OpenCode in Settings > Agents. It went through `Installing...` and became `OpenCode  opencode  Uses the box model proxy.  1.19.6 · up to date Update Remove` (`t107-agents-before-update.png` / `t107-agents-after-update.png` show all four installed rows: Claude, Codex, OpenCode, Pi).

In the frame `+` menu, OpenCode appeared at once beside Chat, Claude, Codex, Pi, Terminal, Files and Git (`Chat, Claude PTY, Codex PTY, OpenCode PTY, Pi PTY, Terminal shell, Files, Git`). Clicked it; the `OpenCode` PTY tab opened at the normal 1440-wide window. The TUI showed `DeepSeek Flash · WebBoxes model proxy` and `1 MCP` (`/status`), and answered `Reply with READY.` with `READY` (`t107-opencode-answer.png`).

- **Reads the app's AGENTS.md**: asked `Read AGENTS.md and reply with only its first line, exactly.` OpenCode answered with the heading `acryl` from `/workspace/AGENTS.md` (`t107-opencode-agents-md.png`).
- **Lists and calls ACRYL's tools over MCP**: asked it to call `acryl_list_plugins` and list the acryl MCP tools it sees. OpenCode listed `acryl_acryl_plugin_list`, `acryl_acryl_plugin_lookup`, `acryl_acryl_plugin_set_enabled`, `acryl_acryl_workspace_context` (OpenCode prefixes the server name `acryl_`) and called `acryl_acryl_plugin_list`, returning the app and frame plugins (`t107-opencode-mcp-tools.png`). `opencode mcp list` with the launch environment reports `acryl connected` at `http://127.0.0.1:8000/api/acryl-agent-control/mcp`; the server's `tools/list` returns `["acryl_plugin_lookup","acryl_plugin_list","acryl_plugin_set_enabled","acryl_workspace_context"]`.
- **Drives the app through the door**: asked it to run `.acryl/bin/acryl act navigate --path /about` and then `.acryl/bin/acryl look`. OpenCode ran both, the canvas changed from the Blank app root to the **About** page, and it answered `About` (`t107-opencode-door-about.png`).

## Activation artifacts in the box

- **Claude Code**: `/workspace/CLAUDE.md` was the old duplicate of `AGENTS.md`; after the Claude tab started it contains `@AGENTS.md` (the user-edit-preserving rule is tested in `activation.spec.ts`). `data/agent-activation/claude-mcp.json` is mode 0600 and holds the loopback MCP URL with the run's bearer secret; the Claude process ran with `--mcp-config .../claude-mcp.json --allowedTools mcp__acryl` alongside the existing status hooks.
- **Codex**: `~/.codex/acryl-activation.config.toml` is mode 0600, contains `[mcp_servers.acryl] url = "..." bearer_token_env_var = "ACRYL_MCP_TOKEN"` (no secret in the file); Codex ran with `--profile acryl-activation`, and its environment names included `ACRYL_MCP_TOKEN`.
- **Pi**: `~/.pi/agent/mcp.json` is mode 0600 and has `mcpServers.acryl = { url, headers: { Authorization: "Bearer ${ACRYL_MCP_TOKEN}" } }`; Pi ran as a live tab process. (Pi's model proxy file `~/.pi/agent/models.json` from the box entrypoint was left untouched.)
- **OpenCode**: `data/agent-activation/opencode.json` is mode 0600, with `mcp.acryl` as a remote server using `Bearer {env:ACRYL_MCP_TOKEN}` and a `webbox` provider (`@ai-sdk/openai-compatible`, base URL `https://webboxes.ai/api/boxes/model/v1`, key `{env:DEEPSEEK_API_KEY}`, model `webbox/deepseek-flash`). The launch environment sets `OPENCODE_CONFIG` to that file, `ACRYL_MCP_TOKEN` and `TMPDIR`/`BUN_TMPDIR` to an app-home temp folder: a box's `/tmp` is a noexec tmpfs and OpenCode's Bun/OpenTUI native library failed to map there until it was given writable disk.
- **Model notes**: Settings > Agents shows `Sign in inside the box.` for Claude and Codex and `Uses the box model proxy.` for Pi and OpenCode. Codex 0.178/0.179 requires the Responses API, which the WebBoxes model proxy does not serve yet (`/v1/chat/completions`, `/v1/models`, `/anthropic/v1/messages` only); it keeps the sign-in note rather than a broken proxy config.

## Security: MCP endpoint and the public gate

- `/workspace/.home/.acryl/apps/workspace-0e12/data/agent-control-secret` is mode 0600.
- Inside the box to `http://127.0.0.1:8000/api/acryl-agent-control/mcp` (`POST` JSON-RPC `tools/list`): no `Authorization` -> **403** `{"error":"forbidden"}`; wrong bearer -> **403**; loopback Host + real secret -> **200** with the four tools above; real secret with `Host: t107-proof-0015.webboxes.ai` (a gate-style request from a loopback peer with a public Host) -> **403**.
- From the owner's page in the browser (behind WebBoxes' gate session), same-origin `POST /api/acryl-agent-control/mcp` with credentials and no token -> **403**; with a wrong bearer -> **403**.
- From outside with no gate session (`curl` on this Mac to `https://t107-proof-0015.webboxes.ai/api/acryl-agent-control/mcp`, three tries): **404** `{"error":404,"code":"not_found","message":"This app is not published yet."}`; the same 404 is returned for `/` and `/api/acryl-workspace/agents`. The WebBoxes gate does not route the endpoint to visitors.

## Checks

- `@acryldev/control`: build, typecheck, 91 passed | 2 skipped.
- `@acryldev/agent-control`: build, typecheck, 77 tests.
- `@acryldev/workspace`: build, typecheck, 928 passed | 1 skipped.
- `@acryldev/blends-frame`: build, typecheck, 465 tests.
- Framework CLI tests (including the new agent-control row and CLAUDE.md/skills tests): 200 tests.
- Full worktree gate `node scripts/with-build-lock.mjs corepack pnpm run check`: exit 0 (all steps green, including `verify-ide-template`, `verify-packed` and `verify-tarball`).
