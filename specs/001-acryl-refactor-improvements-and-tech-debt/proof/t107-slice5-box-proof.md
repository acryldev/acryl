# T107 slice 5 real-box proof: Command Code, Auggie, Cline, Continue, OpenClaw

Branch `feat/t107-slice5-activation`, commits `eba8f9989` (activation), `b9aa29675` (Continue onboarding marker), `536365462` (Cline private settings) after rebasing on DSH 0.3 / door-bundle main (`10b11b842`).

Sandbox box `t107s5-act-0051` (id `eab67eca-883b-4023-9979-f340fb5ccce4`, organization `dysprosium`, project `Boxes`, standard engine, Blank app) was created for this proof. All PTYs were closed (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`) and the box was deleted with `box_delete` (`confirm: true`, `drop_data: true`). No key or token was printed.

## Box setup

The box template ran the older workspace 0.5.0 / DSH 0.2.0-rc.2 stack. The built current-branch `@acryldev/workspace` `lib/index.js` (205,630 bytes), `@acryldev/agent-control` (peer versions patched in the throwaway box to the box's `0.2.0-rc.2` slots so its host MCP route would activate), `yaml`, `jsonc-parser` and `json5` were installed in the box and the box restarted. `POST /api/acryl-agent-control/mcp` without authorization returned 403.

All five agents were installed through **Settings > Agents** in headless Chrome:

| Agent | Row before | Row after |
| --- | --- | --- |
| Command Code | `Command Code command-code 10 MB Install` | `Command Code command-code 1.100.1 · up to date Update Remove ...` |
| Auggie | `Auggie auggie 18 MB Install` | `Auggie auggie 1.3.0 · up to date Update Remove ...` |
| Cline | `Cline cline 2 MB Install` | `Cline cline 3.0.77 · up to date Update Remove ...` |
| Continue | `Continue cn 65 MB Install` | `Continue cn 1.5.47 · up to date Update Remove ...` |
| OpenClaw | `OpenClaw openclaw 365 MB Install` | `OpenClaw openclaw 2026.12.16 · up to date Update Remove ...` |

## Command Code (box proxy, MCP, skills)

Starting `commandId: "command-code"` through the workspace PTY route wrote:

- `~/.commandcode/providers.json` (0600): `provider.webbox` `baseURL` `https://webboxes.ai/api/boxes/model/v1`, `apiKey` `"$DEEPSEEK_API_KEY"` (env reference, no secret in file), model `deepseek-flash`.
- `~/.commandcode/config.json` (0600): `localOnly: true`, `withoutAccount: true`.
- `~/.commandcode/mcp.json` (0600): `mcpServers.acryl` `transport: "http"`, `url` the ACRYL MCP URL, `Authorization: "Bearer ${ACRYL_MCP_TOKEN}"` (env reference).

The TUI accepted the folder trust prompt and showed `# models: webbox/deepseek-flash · webbox (byok)`. Prompted in the PTY, it answered:

- `AGENTS.md, first heading "# acryl".`
- `acryl_plugin_list, acryl_plugin_lookup, acryl_plugin_set_enabled, acryl_workspace_context`

`.commandcode/skills` linked to `.agents/skills`; the model's tool output also showed the app skill through that link.

## Continue (box proxy, MCP, skills)

Starting `commandId: "continue"` wrote `~/.continue/config.yaml` (0600) with `models[0]` `acryl-box` (`provider: openai`, `model: deepseek-flash`, `apiBase` box proxy `/v1`, `apiKey` `${{ secrets.DEEPSEEK_API_KEY }}`, roles `chat`, capabilities `tool_use`) and `mcpServers[0]` `acryl` (`type: streamable-http`, `url`, `apiKey` `${{ secrets.ACRYL_MCP_TOKEN }}`); no secret literal in the file. A second run of the final code (with `.onboarding_complete` removed first) auto-wrote `~/.continue/.onboarding_complete` 0600, and the TUI started directly with `Config: ACRYL`, `Model: acryl-box`, `MCP Servers: - acryl` (no Anthropic key prompt). `.continue/skills` linked to `.agents/skills`.

Prompted in the PTY and approving its shell tool prompt, Continue answered: the startup instructions come from `AGENTS.md` and its first heading is `acryl`; its workspace scan showed `/workspace/.continue/skills/acryl-app/SKILL.md`. Asked for its ACRYL MCP tools without shell tools, it listed the four ACRYL tools (`acryl_plugin_lookup`, `acryl_plugin_list`, `acryl_plugin_set_enabled`, `acryl_workspace_context`, underscores hidden by the terminal's markdown rendering).

## Cline (box proxy, MCP)

In the box run, activation wrote the box provider into `~/.cline/data/settings/providers.json` (0600, literal box key) and the MCP server into `cline_mcp_settings.json`; the workspace PTY launched `cline --provider openai-compatible --model deepseek-flash` and showed the folder trust prompt (then the first-run Cline Desktop promo overlay, which was not driven through the TUI). The same CLI run headless with that config answered through the box proxy: `# acryl` from `AGENTS.md`, and listed `acryl__acryl_plugin_lookup`, `acryl__acryl_plugin_list`, `acryl__acryl_plugin_set_enabled`, `acryl__acryl_workspace_context`.

After the run, the final box file listing showed Cline itself had rewritten `cline_mcp_settings.json` to mode `644` (the provider settings file stayed `600`). Cline's shipped CLI has no environment-variable expansion for MCP headers and no secret store reference for them, so activation was changed (`536365462`) to use the shipped `CLINE_PROVIDER_SETTINGS_PATH` and `CLINE_MCP_SETTINGS_PATH` overrides pointing at private per-run files under `appHome/agent-activation/cline/settings`, leaving the person's `~/.cline` config alone. The shipped Cline CLI was then verified locally to honor `CLINE_PROVIDER_SETTINGS_PATH` against a local mock model endpoint; the MCP path variable is read by the shipped CLI binary. This final private-path form was covered by activation tests and not rerun in a box.

## Auggie (sign-in only, MCP)

Starting `commandId: "aug"` wrote `~/.augment/settings.json` (0600) merging `mcpServers.acryl` as `type: "http"`, the ACRYL MCP URL, and `Authorization: "Bearer ${ACRYL_MCP_TOKEN}"` (Auggie's documented `${VAR}` expansion; no secret in the file). The PTY showed the folder trust prompt and then `Login to continue` (Auggie uses its own Augment account; no model proxy). With the launch env token supplied, `auggie mcp list` showed `✓ acryl http http://127.0.0.1:8000/api/acryl-agent-control/mcp`; `AGENTS.md` and `.agents/skills` are native to Auggie.

## OpenClaw (box proxy, MCP, workspace)

Starting `commandId: "openclaw"` wrote `~/.openclaw/openclaw.json` (0600, JSON5) merging `models.providers.webbox` (`baseUrl` box proxy `/v1`, `apiKey: "${DEEPSEEK_API_KEY}"`, `api: "openai-completions"`, `authHeader: true`, `deepseek-flash` model), `agents.defaults.model.primary: "webbox/deepseek-flash"`, `agents.defaults.workspace: "/workspace"`, and `mcp.servers.acryl` (`url`, `transport: "streamable-http"`, `enabled: true`, `headers.Authorization: "Bearer ${ACRYL_MCP_TOKEN}"`); no secret literal in the file. Because the workspace is the app folder, its `AGENTS.md` and `.agents/skills` are native (the docs' `<workspace>/.agents/skills`).

The OpenClaw TUI started (`starting up ... subscribing to session events`) but was OOM-killed by the 1 GiB box cgroup before drawing its chat screen (`memory.events` `oom_kill 3`). The CLI surface verified the configuration and MCP path: `openclaw config validate` -> `Config valid: ~/.openclaw/openclaw.json`; `openclaw mcp list` -> `acryl`; `openclaw mcp probe acryl` with the launch env token -> `acryl: 4 tools`. Embedded agent run `openclaw agent --local --agent main --message ...` answered `# acryl` through the box proxy, confirming the workspace `AGENTS.md` was loaded.
