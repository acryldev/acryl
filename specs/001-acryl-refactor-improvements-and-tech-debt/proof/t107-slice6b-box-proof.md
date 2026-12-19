# T107 slice 6b real-box proof: Kiro, Ante, Devin

Branch `feat/t107-slice6b`, based on `feat/t107-installer-streaming` `edbb63954` (rebase onto `origin/main` after slice 6a and the installer streaming branch merge). Commits:

- `dbabd71ea` - pin binary recipes for Kiro, Ante and Devin
- `aacf7a474` - activate Kiro, Ante and Devin, with Settings notes

## Recipes (pinned from HTTPS manifests)

All three are binary recipes installed through the streaming installer. Versions and sha256 values come from each project's HTTPS manifest:

| Agent | Version | Manifest | Archive member |
| --- | --- | --- | --- |
| Kiro (`kiro-cli`) | 3.13.0 | `https://prod.download.cli.kiro.dev/stable/latest/manifest.json` (URLs under `/stable/3.13.0/`) | `kirocli/bin/kiro-cli` |
| Ante (`ante`) | 0.4.11 | `https://download.ante.run/channels/stable/manifest.json` | `ante` |
| Devin (`devin`) | 3000.17.20 | `https://static.devin.ai/cli/current/manifest.json` | `bin/devin` |

Kiro uses `kirocli-universal-darwin.tar.gz` for both macOS platforms and `kirocli-x86_64-linux.tar.gz` / `kirocli-aarch64-linux.tar.gz` for Linux. Ante uses its `darwin-arm64`, `darwin-x86_64`, `linux-arm64` (musl) and `linux-x86_64` (musl) archives; Devin uses `aarch64-apple-darwin`, `x86_64-apple-darwin`, `aarch64-unknown-linux` and `x86_64-unknown-linux`. `install-recipe.spec.ts` asserts every platform URL, sha256 and member; the recipe validator checks the member names and checksums at load.

The archives were also inspected: Kiro's Linux and macOS archives contain `kirocli/bin/kiro-cli`, Ante's contain `ante`, and Devin's contain `bin/devin` (plus docs and helper files the binary does not need to start).

## Box installation

Sandbox box `t107s6b-0064` (id `39018b92-31a6-4883-b4c2-32e07bc1b7d5`, 1 GiB cgroup, organization `dysprosium`, Blank app) was created, patched with the built branch `@acryldev/workspace` `lib/index.js` and `@acryldev/agent-control` (peer versions patched to the box's `0.2.0-rc.2` slots), plus `yaml@2.9.0`, `jsonc-parser@3.3.1`, `json5@2.2.3`, then restarted. `POST /api/acryl-agent-control/mcp` without authorization returned 403.

All three were installed through **Settings > Agents** in headless Chrome using the real Install buttons:

| Agent | Row before | Row after |
| --- | --- | --- |
| Kiro | `Kiro kiro-cli Install` | `Kiro kiro-cli 3.13.0 · up to date Update Remove ...` |
| Ante | `Ante ante Install` | `Ante ante 0.4.11 · up to date Update Remove ...` |
| Devin | `Devin devin Install` | `Devin devin 3000.17.20 · up to date Update Remove ...` |

Installs took about 10 s (142 MB Kiro archive), 6 s (17 MB Ante archive) and 10 s (96 MB Devin archive). The install view reported `recipe: binary`, `managed: true` and each pinned version; `kiro-cli --version` prints `kiro-cli 3.13.0`, `ante --version` prints `ante 0.4.11`, and `devin --version` prints `devin 3000.17.20`.

## Kiro (sign-in, env-header MCP)

Starting `commandId: "kiro"` wrote:

- `~/.kiro/settings/mcp.json` (0600, folders `~/.kiro` and `~/.kiro/settings` 0700): `mcpServers.acryl` with the loopback ACRYL MCP URL and `headers.Authorization: "Bearer ${ACRYL_MCP_TOKEN}"`; no token literal. `KIRO_HOME` is honored when set.
- No `cli.json` approval edit: the shipped Kiro CLI 3.13.0 rejects `kiroAgent.mcpApprovedEnvVars` as a setting (`error: kiroAgent.mcpApprovedEnvVars is not a valid setting`); CLI documentation mirrors state that CLI expansion has no approval step (the approval list is an IDE control).

The shipped Kiro CLI is account-bound and requires login before chat, `mcp list` and `agent list` (all return `You are not logged in, please log in with kiro-cli login`). The TUI started and showed the sign-in prompt (`You are not logged in. Login now? Yes / No`); no model reply or MCP connection can be reached without a Kiro account, so the Settings note is `Sign in inside the box.` The shipped 3.13.0 binary's own metadata and docs list `AGENTS.md`, `.agents/skills` or `.kiro/skills`, and `~/.kiro/settings/mcp.json` as native inputs; no pointer file or skills symlink is needed. No secret was written to disk.

Memory in the 1 GiB box at the sign-in screen: peak RSS 57,905,152 bytes (55.2 MiB; one process), `memory.events` `oom_kill` delta 0.

## Ante (box proxy, env-header MCP)

Starting `commandId: "ante"` wrote:

- `~/.ante/catalog.json` (0600, folder `~/.ante` 0700): `providers.webbox` with `display_name: "ACRYL box"`, `base_url` box proxy `/v1`, `wire_style: "OpenAiCompatible"`, `credential: "env:DEEPSEEK_API_KEY"` (env reference, no key literal), and `preferred_models` entry `deepseek-flash` (`max_tokens: 16384`, `context_limit: 128000`, `supported_efforts: []`).
- `~/.ante/mcp.json` (0600): `mcpServers.acryl` with the ACRYL MCP URL and `headers.Authorization: "Bearer ${ACRYL_MCP_TOKEN}"`; no token literal.
- Launch args `--provider webbox --model deepseek-flash`; `ANTE_HOME` is honored when set.

Existing catalog providers/OAuth profiles and other MCP servers are preserved; malformed files are left unchanged with a report.

The shipped Ante 0.4.11 CLI reads `.agents/skills` and `AGENTS.md` natively, so no pointer or symlink is needed. In the PTY, after the first-run theme choice the TUI showed `Ante v0.4.11`, `deepseek-flash · webbox`, and answered:

- first heading of `AGENTS.md`: `# acryl`;
- ACRYL MCP tools: `acryl_plugin_list`, `acryl_plugin_lookup`, `acryl_plugin_set_enabled`, `acryl_workspace_context`;
- skills: `acryl-add-ui`, `acryl-app`, `acryl-build-plugin`, `acryl-change-plugin`, `acryl-diagnose-plugin`, `acryl-fix-plugin`, `acryl-remove-plugin`, `acryl-share-plugin`, `cordis-plugin`, plus Ante builtins (`add-provider`, `ante-guide`, `resume-claude`, `resume-codex`, `tmux`).

Headless `ante --provider webbox --model deepseek-flash --yolo -p ...` with the activation config gave the same answer in a clean paragraph.

Memory in the 1 GiB box:

- TUI: peak RSS sum 48,709,632 bytes (46.5 MiB; main Ante process 29,204,480 bytes, ~27.9 MiB, plus a 19.5 MB `gh` child), `oom_kill` delta 0.
- Headless `-p`: peak RSS sum 27,549,696 bytes (26.3 MiB; single process 26,062,848 bytes), `oom_kill` delta 0.

## Devin (sign-in, env-expanded MCP)

Starting `commandId: "devin"` wrote:

- `~/.config/devin/mcp_config.json` (0600, folders `~/.config` and `~/.config/devin` 0700): `mcpServers.acryl` with `url`, `transport: "http"` and `headers.Authorization: "Bearer {env:ACRYL_MCP_TOKEN}"`; no token literal. JSONC merge preserves comments, trailing commas and other servers; `XDG_CONFIG_HOME` and `APPDATA` are honored. Devin also created its own `config.json` (0600) on first run.

The shipped Devin 3000.17.20 CLI reads `AGENTS.md` and `.agents/skills` natively. Verified with the shipped CLI after activation: `devin mcp list` shows `acryl` from `~/.config/devin/mcp_config.json`; `devin mcp get acryl` shows the URL with `Headers Authorization: <redacted>`; `devin skills list` lists nine `/agents:` entries from `./.agents/skills/`; `devin rules list` lists `AGENTS.md` and `CLAUDE.md`.

Devin's public CLI is account-bound: the TUI shows the login choices (`1 Log in with browser`, `2 Paste a token manually`, `3 Log in with Windsurf for Enterprise`); headless runs without login end with `Error: Login canceled`. The OpenAI-compatible environment backend (`ACP_BACKEND=openai`, `OPENAI_API_BASE`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `USE_COMPLETIONS=true`) still stopped at the login screen (`Login canceled`); the shipped docs describe that backend as an approved-partner build feature. The Settings note is therefore `Sign in inside the box.`, and no model reply or MCP tool call can be reached without a Devin account.

Memory in the 1 GiB box at the login screen: peak RSS 68,538,368 bytes (65.4 MiB; one process), `memory.events` `oom_kill` delta 0.

## Tests in the branch

Workspace typecheck green; workspace tests 1014 passed | 1 skipped (111 files); `lint:library` green. Activation tests cover Kiro, Ante and Devin creation, merging existing servers/providers/settings, JSONC comment preservation, malformed-file preservation, env overrides (`KIRO_HOME`, `ANTE_HOME`, `XDG_CONFIG_HOME`), 0600/0700 modes, env-only headers, no secret literals, and the new notes. Recipe tests pin every platform URL, checksum, version and archive member. VERIFY items stay skip-unless-proven; Windows pip/binary limits are unchanged.

The box's PTY list was empty and the box was deleted (`box_delete`, `confirm: true`, `drop_data: true`). No secret was printed.
