# T107 slice 6c real-box proof: Antigravity, Autohand, Hermes decision

Branch `feat/t107-slice6c`, stacked on `feat/t107-slice6b` `7ddb4c6cf` (rebase onto `origin/main` after the 6a, streaming, 6b and 6c merges in that order). Commits:

- `9654a3f78` - pin Antigravity and Autohand binaries; binary recipe sha512 support
- `3c6a4fcb9` - activate Antigravity and Autohand privately
- `3acd48d54` - disable Antigravity auto-update and explain private sign-in

## Recipes

- **Antigravity 1.6.1**: binary recipe from the official per-platform manifests at `https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/<platform>.json` (`darwin_amd64`, `darwin_arm64`, `linux_amd64`, `linux_arm64`). Each manifest gives the exact version, storage URL and SHA-512. Binary recipes now accept exactly one published `sha256` or `sha512`; the streaming installer hashes with the same algorithm and checks the digest before unpacking. Archive member `antigravity`, installed as `agy`.
- **Autohand Code 0.9.15**: official standalone release archives `autohand-{macos-arm64,macos-x64,linux-arm64,linux-x64}.tar.gz` from GitHub releases `v0.9.15`, with each asset's published `.sha256` file; member `autohand`. The npm package `autohand-cli@0.9.15` was tried first and fails in the box: its `node-pty@1.1.0` has no Linux x64 prebuild and falls back to `node-gyp rebuild`, which needs Python, and the box has no Python. The standalone binary is self-contained and installed through Settings > Agents in 8 s.
- Hermes: no recipe or activation was added; see the Hermes decision below.

## Box installation

Sandbox box `t107s6c-0066` (id `0c8732f3-178d-4c02-adba-d7f7f5cf3c55`, 1 GiB cgroup, organization `dysprosium`, Blank app) was created, patched with the built branch `@acryldev/workspace` `lib/index.js` and `@acryldev/agent-control` (peer versions patched to the box's `0.2.0-rc.2` slots), plus `yaml@2.9.0`, `jsonc-parser@3.3.1`, `json5@2.2.3`, then restarted. `POST /api/acryl-agent-control/mcp` without authorization returned 403.

Both were installed through **Settings > Agents** in headless Chrome:

| Agent | Row before | Row after |
| --- | --- | --- |
| Antigravity | `Antigravity agy Install` | `Antigravity agy 1.6.1 · up to date Update Remove ...` |
| Autohand Code | `Autohand Code autohand Install` | `Autohand Code autohand 0.9.15 · up to date Update Remove ...` |

The Antigravity archive download is 125 MB; install took about 15 s. `agy --version` prints `1.6.1` and `autohand --version` prints `0.9.15 (c29d92c820be4e79a9eae0b246c221ddb0cacad3)`.

## Antigravity (sign-in, literal MCP token only in private HOME under appHome)

Antigravity CLI 1.6.1 has no env var or flag for a config path (`GEMINI_HOME`, `ANTIGRAVITY_CONFIG_DIR` and `XDG_CONFIG_HOME` did not change `agy mcp list` in the box; only `$HOME/.gemini/config/mcp_config.json` was read). Activation therefore gives the process its own private HOME under appHome:

- `appHome/agent-activation/antigravity/home/.gemini/config/mcp_config.json`, mode 0600 in 0700 folders (`agent-activation`, `antigravity`, `home`, `.gemini`, `config` all 0700). The entry is `mcpServers.acryl` with `serverUrl` and `headers.Authorization: "Bearer <secret>"`; the literal token is allowed only in this private file under appHome. `activate` returns `env: { HOME: <private home> }`.
- The person's own `~/.gemini` was not created or touched (checked `/workspace/.home/.gemini` absent).
- With that private HOME, the shipped CLI `agy mcp list` prints:
  `NAME acryl TYPE http STATUS enabled COMMAND/URL http://127.0.0.1:8000/api/acryl-agent-control/mcp`.
  The CLI also discovered and cached the four ACRYL tools from the server under `.gemini/antigravity-cli/mcp/acryl/` (`acryl_plugin_list`, `acryl_plugin_lookup`, `acryl_plugin_set_enabled`, `acryl_workspace_context`).
- Antigravity reads `AGENTS.md` and `.agents/skills` natively from the workspace; no pointer or symlink is needed.

Antigravity is account-bound (Google sign-in or a Gemini API key; the box model proxy is OpenAI-compatible, not a Gemini endpoint). The TUI shows `Welcome to the Antigravity CLI. You are currently not signed in. Select login method: 1. Continue with Google / 2. Use enterprise SSO`; the Settings note is `Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Antigravity sign-in on this machine is not reused.` Its sign-in lives in ACRYL's private home, so a person's existing Antigravity sign-in on the same machine is not reused. No model reply can be reached without an account; MCP discovery above ran without a model.

Auto-update is turned off with the shipped switch. The Antigravity CLI troubleshooting docs (`https://antigravity.google/docs/cli/troubleshooting/`) ship `AGY_CLI_DISABLE_AUTO_UPDATE=true` (only the exact lowercase `true` disables the native statically linked background self-updater; there is no `settings.json` key or `--no-update` flag). Activation sets `AGY_CLI_DISABLE_AUTO_UPDATE: "true"` with the private `HOME` on every launch, so the checksum-verified pinned `agy` 1.6.1 binary is not replaced behind ACRYL's back. Verified in a second 1 GiB box `t107s6c-0067` (deleted): installed 1.6.1 through Settings > Agents, launched `antigravity` in a PTY under the sampler; only the main `agy` process ran (peak RSS 284,119,040 bytes, 271.0 MiB; one process), no `--bg-updater` child, no `--version` child, and no `updater/` files or `last_check.timestamp` were written; `memory.events` `oom_kill` delta 0.

Does the "up to date" row stay truthful after a self-update? With auto-update disabled the binary stays on pinned 1.6.1, so `1.6.1 · up to date` stays truthful. If it ever updates itself anyway (a manual `agy update`, or an older launch without the env switch) to a version newer than the recipe's pinned `latest` 1.6.1, the row would NOT stay truthful about the pinned recipe: Settings computes `outdated` only with `isNewerVersion(latest, installed)`, so a newer installed version is not marked outdated and the row would read `<newer version> · up to date` (while the hover title still says `Newest release: 1.6.1`); clicking Update would reinstall the pinned 1.6.1. Setting `AGY_CLI_DISABLE_AUTO_UPDATE=true` prevents that.

Memory in the 1 GiB box (measured first, before activation code was written, and again on the activated run before auto-update was disabled): the earlier activated TUI run peaked at 685,772,800 bytes RSS sum across its three processes (654.0 MiB: main `agy` 281,272,320 bytes, `agy --bg-updater` 209,567,744 bytes, `agy --version` 194,932,736 bytes; peak single 285,376,512 bytes), `memory.events` `oom_kill` delta 0. With auto-update disabled the same TUI peaked at 284,119,040 bytes (271.0 MiB; one process).

## Autohand (sign-in required, private config under appHome)

Activation writes the literal provider key and MCP token only into a private file under appHome:

- `appHome/agent-activation/autohand/config.json`, mode 0600 in a 0700 folder. In a box it contains `provider: "custom:webbox"`, `model: "deepseek-flash"`, `customProviders.webbox` (`apiFormat: "openai-compatible"`, box `baseUrl` `/v1`, literal `apiKey` from the launch env, `apiKeyRequired: true`, `model: "deepseek-flash"`, `contextWindow: 128000`, model picker entry) and `mcp.servers` entry `acryl` (`transport: "http"`, URL, literal `Authorization: Bearer <secret>`, `autoConnect: true`). Outside a box only the MCP entry is written.
- `activate` returns `env: { AUTOHAND_CONFIG: <private file> }`; the person's `~/.autohand/config.json` is never read or written (checked `/workspace/.home/.autohand` absent).
- `.autohand/skills` is linked to `../.agents/skills`; Autohand reads `<workspace>/AGENTS.md` and `.autohand/skills` natively.
- The shipped CLI reads the private config: `autohand mcp list` with `AUTOHAND_CONFIG=<private file>` prints `Configured MCP Servers (1, user config): acryl → http:http://127.0.0.1:8000/api/acryl-agent-control/mcp [auto-connect]`.

Autohand 0.9.15 has a mandatory account authentication gate before any provider (custom providers included): its startup `ensureAuthenticated` path prompts `Sign in to continue. 1. Login / 2. Exit` unless an account token exists. The Settings note is `Sign in inside the box. Uses the box model proxy.` so the per-run config is ready after sign-in, but no model reply or MCP tool call can be reached without an Autohand account. There is also a workspace safety guard: in this box `/workspace` is a parent of `HOME` (`/workspace/.home`), so the guard refuses `/workspace` with `Unsafe Workspace Directory`; the sign-in screen was therefore measured by starting the PTY in the safe subfolder `/workspace/app`. In a normal app folder under the user's home (not above it) the guard allows the workspace.

Memory in the 1 GiB box at the Autohand sign-in screen: peak RSS 202,395,648 bytes (193.0 MiB; one process), `memory.events` `oom_kill` delta 0. (An earlier sampler window that also included a separate `autohand mcp list` check peaked at 280.5 MB sum; the sign-in process alone is the 193.0 MiB figure.)

## Hermes decision: skipped (cannot be hash-pinned)

Hermes is not activated and has no install recipe in this slice, as the slice limits allowed.

- PyPI's shipped `hermes-agent` is 0.19.0 (`hermes_agent-0.19.0-py3-none-any.whl`, sha256 `bd0bac012aee38a60894781f4597dc29ee7bedb3448540249921f10d3bef327f`). Its core `Requires-Dist` list has 30 packages: 25 are exact pins, but 5 are ranges (`urllib3<3,>=2.7.0`, `fastapi<1,>=0.104.0`, `uvicorn[standard]<1,>=0.24.0`, `python-multipart<1,>=0.0.9`, `ptyprocess<1,>=0.7.0`) and their transitive dependencies (for example `openai==2.24.0`'s dependencies) are unpinned.
- A `pip install --require-hashes -r` requirements file with `hermes-agent==0.19.0 --hash=sha256:<wheel>` fails: `Hashes are required in --require-hashes mode, but they are missing from some requirements ... openai==2.24.0 --hash=...`. A complete platform hash lock for the full transitive dependency tree is not published, and there is no equivalent bundled artifact. The existing pip recipe installs unpinned dependencies, so using it would not satisfy the pin-with-hash rule.
- The box image has no `python3`, so even a pip recipe would not install in the box without adding a Python runtime, which is out of scope; no new script-install kind and no curl-pipe-bash were added.
- Memory was still measured first in the throwaway box with a temporary standalone Python 3.13.18 and an unpinned `pip install hermes-agent==0.19.0` (not shipped): `hermes --help` peaked at 41,906,176 bytes RSS sum (40,493,056 bytes single); one-shot `hermes -z` with a box-proxy config peaked at 193,867,776 bytes RSS sum (184.9 MiB: main Hermes 100,675,584 bytes plus a runtime `python -m pip install edge-tts==7.2.7` child 93,192,192 bytes), `oom_kill` delta 0. It read the `# acryl` AGENTS heading through the box proxy and reported no MCP tools without the optional `mcp` extra; it also launched an unpinned pip install at runtime, which is a further reason not to ship it under the pinning rule.

## Tests in the branch

Workspace typecheck green; workspace tests 1023 passed | 1 skipped (111 files); `lint:library` green. Tests cover binary recipe sha256/sha512 validation and streaming verification, Antigravity/Autohand pinned catalog recipes, Antigravity private HOME and 0600/0700 modes, Autohand private config with literal secrets only under appHome, preservation of existing private entries, malformed-file reports, MCP-only outside a box, the new notes and the `.autohand/skills` link.

The box's PTY list was empty and the box was deleted (`box_delete`, `confirm: true`, `drop_data: true`). No secret was printed.
