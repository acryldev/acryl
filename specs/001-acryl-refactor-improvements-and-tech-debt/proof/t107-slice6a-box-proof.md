# T107 slice 6a real-box proof: Kimi Code, OMP, MiMo Code

Branch `feat/t107-slice6a`, based on `origin/main` `3a9f27528` (slice 5 merged at `1fa59d88c`):

- `aa8620828` - activate Kimi Code, OMP and MiMo Code (install recipe version pinning and pinned runtime packages, activation config merges, skills links, tests).
- `50c77c683` - mark Codebuff deprecated in the catalog with the note `Service shut down on 2026-12-01.` (Settings row and + menu label show it; no Freebuff entry added).
- `4b49313b0` - skip OMP onboarding when ACRYL configures its box model (`OMP_SKIP_SETUP=1` in the box launch env only).

Sandbox box `t107s6a-act-0062` (id `7cbfdb4f-de87-43d5-97dc-6d1e8c6ee425`, organization `dysprosium`, project `Boxes`, Blank app) was created for this proof. It was a 1 GiB box (`/sys/fs/cgroup/memory.max` = 1073741824, Node 24.24.0, npm 11.21.3, no Bun and no uv preinstalled). All PTYs were closed (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`) and the box was deleted with `box_delete` (`confirm: true`, `drop_data: true`). No model key or MCP token was printed.

## Box setup and installation

The built current-branch `@acryldev/workspace` `lib/index.js`, `@acryldev/agent-control` (peer versions patched in the throwaway box to the box's `0.2.0-rc.2` slots so its host MCP route would activate), and `yaml@2.9.0`, `jsonc-parser@3.3.1`, `json5@2.2.3` were installed in the box and the box restarted. `POST /api/acryl-agent-control/mcp` without authorization returned 403.

All three agents were installed through **Settings > Agents** in headless Chrome, using the real Install buttons:

| Agent | Row before | Row after |
| --- | --- | --- |
| Kimi | `Kimi kimi Install` | `Kimi kimi 2.10.1 · up to date Update Remove ...` |
| OMP | `OMP omp Install` | `OMP omp 19.8.4 · up to date Update Remove ...` |
| MiMo Code | `MiMo Code mimo Install` | `MiMo Code mimo 0.1.18 · up to date Update Remove ...` |

The npm recipes pin exact versions (`@moonshot-ai/kimi-code@2.10.1`, `@mimo-ai/cli@0.1.18`), and an npm recipe can name pinned runtime packages. OMP's npm package is `@oh-my-pi/pi-coding-agent@19.8.4`, whose entry script requires Bun >= 1.4.4; the box has no Bun, so the OMP recipe installs `bun@1.5.0` alongside it (`npm install -g @oh-my-pi/pi-coding-agent@19.8.4 bun@1.5.0`). Removing OMP uninstalls both. `describeInstall` and the installer tests cover both forms. MiMo's npm postinstall downloads its native binary (`vendor/mimo`). All three rows reported managed installs.

## Kimi Code (box proxy, env bearer MCP, skills)

Starting `commandId: "kimi"` wrote, with no secret literal in either file:

- `~/.kimi-code/config.toml` (0600, folder 0700): marked block `[providers.webbox]` `type = "openai"`, `base_url` box proxy `/v1`, `api_key_env = "DEEPSEEK_API_KEY"`, `[models."webbox/deepseek-flash"]` with `provider`, `model`, `max_context_size = 128000`, `capabilities = ["tool_use"]`; launch args `-m webbox/deepseek-flash`.
- `~/.kimi-code/mcp.json` (0600): `mcpServers.acryl` `transport: "http"`, URL, `bearerTokenEnvVar: "ACRYL_MCP_TOKEN"`.
- `.kimi-code/skills` symlink -> `../.agents/skills`.

The shipped Kimi CLI (`@moonshot-ai/kimi-code@2.10.1`) TUI showed the project trust screen checking `AGENTS.md · .agents/skills/`; after trusting it showed `MCP server "acryl" connected · 4 tools (http)`. Prompted in the PTY, it answered: first heading of `AGENTS.md` is `# acryl`; ACRYL MCP tools `acryl_plugin_list`, `acryl_plugin_lookup`, `acryl_plugin_set_enabled`, `acryl_workspace_context`; available skills `acryl-add-ui`, `acryl-app`, `acryl-build-plugin`, `acryl-change-plugin`, `acryl-diagnose-plugin`, `acryl-fix-plugin`, `acryl-remove-plugin`, `acryl-share-plugin`, `cordis-plugin` (plus Kimi's own builtins). The shipped bundle was also checked directly: project skills path `.kimi-code/skills`, project instructions `AGENTS.md`.

Measured under the 1 GiB cgroup with a 150 ms `/proc` process-tree sampler during a TUI session and a prompt: peak RSS sum 436,736,000 bytes (416.5 MiB; peak single 416,276,480 bytes; main `kimi-code` process; one short-lived `gh pr view` child included), `memory.events` `oom_kill` delta 0.

## OMP (box proxy, `${VAR}` MCP header, skills)

Starting `commandId: "omp"` wrote:

- `~/.omp/agent/models.yml` (0600, folders 0700): `providers.webbox` with `api: openai-completions`, `baseUrl` box proxy `/v1`, `apiKey: DEEPSEEK_API_KEY` (env variable name resolved by the shipped CLI, not a literal), `authHeader: true`, model `deepseek-flash` (`contextWindow: 128000`, `maxTokens: 16384`, `supportsTools: true`); launch args `--model webbox/deepseek-flash`; box launch env `OMP_SKIP_SETUP=1` (commit `4b49313b0`) so the sign-in onboarding wizard does not replace the ACRYL-configured model. Outside a box the env var is not set.
- `~/.omp/agent/mcp.json` (0600): `mcpServers.acryl` `type: "http"`, URL, `headers.Authorization: "Bearer ${ACRYL_MCP_TOKEN}"`.
- `.omp/skills` symlink -> `../.agents/skills`.

The shipped CLI was checked in source and by running it:

- Headless `omp --model webbox/deepseek-flash --auto-approve --no-session -p ...` answered: first heading `acryl`; ACRYL MCP tools `acryl_plugin_list`, `acryl_plugin_lookup`, `acryl_plugin_set_enabled`, `acryl_workspace_context`; skills `acryl-add-ui`, `acryl-app`, `acryl-build-plugin`, `acryl-change-plugin`, `acryl-diagnose-plugin`, `acryl-fix-plugin`, `acryl-remove-plugin`, `acryl-share-plugin`, `cordis-plugin`. Peak RSS sum 764,227,584 bytes (728.8 MiB; peak single 336,044,032), `oom_kill` delta 0.
- TUI through the PTY with activation (`OMP_SKIP_SETUP=1`) skipped the wizard and showed `Connected to MCP server: acryl.`; prompted in the TUI it answered `# acryl`, the same four MCP tools and the same nine `.agents/skills` names. Peak RSS sum 1,030,782,976 bytes (983.0 MiB; peak single 516,325,376; five processes: main plus worker daemons), `oom_kill` delta 0 in that run. A final activation launch peaked at 1,036,713,984 bytes (988.7 MiB) with `oom_kill` delta 0.

Without `OMP_SKIP_SETUP` (the first TUI attempt), OMP opened its sign-in setup wizard and was OOM-killed: peak RSS sum 951,910,400 bytes (907.8 MiB; main plus four daemons), `memory.events` `oom_kill` delta 1, PTY exit signal 9. The TUI with the skip env fits, but sits near the 1 GiB ceiling; headless `-p` is the safer surface (729 MiB) and is the surface used for the AGENTS/MCP answer above in addition to the TUI reply.

## MiMo Code (box proxy, `{env:}` expansion, skills)

Starting `commandId: "mimo-code"` wrote:

- `~/.config/mimocode/mimocode.jsonc` (0600, folder 0700): OpenCode-style `provider.webbox` (`npm: "@ai-sdk/openai-compatible"`, `options.baseURL` box proxy `/v1`, `options.apiKey: "{env:DEEPSEEK_API_KEY}"`, model `deepseek-flash` with `tool_call: true` and `limit`), `mcp.acryl` (`type: "remote"`, URL, `headers.Authorization: "Bearer {env:ACRYL_MCP_TOKEN}"`, `oauth: false`, `enabled: true`); launch args `--model webbox/deepseek-flash`. No secret literal in the file; JSONC merge preserves user comments and other settings.
- `.mimocode/skills` symlink -> `../.agents/skills`.

The shipped MiMo CLI (`@mimo-ai/cli@0.1.18`, native `vendor/mimo`) accepted the trust prompt, showed `Build · DeepSeek Flash webbox` in the TUI, and headless `mimo run --model webbox/deepseek-flash --yolo ...` answered: first heading of `AGENTS.md` is `# acryl`; ACRYL MCP tools `acryl_acryl_plugin_lookup`, `acryl_acryl_plugin_list`, `acryl_acryl_plugin_set_enabled`, `acryl_acryl_workspace_context`; available skills included all nine `.agents/skills` names (`acryl-add-ui` through `cordis-plugin`) plus MiMo's builtin skills. The connection and answer prove the shipped CLI expanded `{env:DEEPSEEK_API_KEY}` and `{env:ACRYL_MCP_TOKEN}` and discovered the linked skills.

Measured in the 1 GiB box:

- Headless `mimo run`: peak RSS sum 726,798,336 bytes (693.1 MiB; peak single 725,442,560), `oom_kill` delta 0. This is the surface used for the AGENTS/MCP/skills answer.
- TUI: started directly after trust, rendered the chat, and measured peak RSS sum 1,005,674,496 bytes (959.1 MiB; peak single 896,008,192; five processes) with `oom_kill` delta 0 during the 19 s sampler window. It sits at the 1 GiB ceiling: in an earlier trust-acceptance run the box Host restarted, and closing the later TUI PTY raised `memory.events` `oom_kill` to 1. The interactive TUI is not reliable in a 1 GiB box; headless is (693 MiB). No configuration change was needed for headless.

## Codebuff deprecation

Commit `50c77c683` adds an optional `deprecated` note to the catalog entry (`Service shut down on 2026-12-01.`), carries it through `AgentSettingsEntry` (`deprecated: string | null`, parsed and tested), shows it on the Settings > Agents row (`data-agent-deprecated`), and labels the + menu entry `Codebuff (deprecated)`. No Freebuff entry was added.

## Memory method and limits

`memory.peak` is read-only in the box and could not be reset (it was already 1,073,745,920 bytes after the installs). Per-agent peak RSS is therefore the sampled sum of `VmRSS` over the agent process tree (matched process plus descendants, 150 ms interval), and `memory.events` `oom_kill` was read before and after each run. `oom_kill` deltas are reported above.

## Tests in the branch

Workspace typecheck green; workspace tests 1001 passed | 1 skipped (111 files); `lint:library` green. Activation tests cover Kimi, OMP and MiMo config creation, merging existing user settings and comments, malformed-file preservation, outside-box MCP-only behavior, `KIMI_CODE_HOME` / `PI_CODING_AGENT_DIR` / `XDG_CONFIG_HOME` / `MIMOCODE_HOME` overrides, 0600 files in 0700 folders, env references only (no secret literal), skills links, OMP onboarding skip env, and the pinned npm/binary recipes and runtime package installs. Codebuff deprecation is covered in the catalog/settings/contract tests. These VERIFY items remain skip-unless-proven as before; Windows pip/binary limits are unchanged.
