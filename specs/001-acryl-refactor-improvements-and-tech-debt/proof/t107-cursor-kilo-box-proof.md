# T107 Cursor and Kilo activation real-box proof

Branch `feat/t107-cursor-kilo-activation` (`8c39b841e`), covering Cursor and Kilo activation in `plugins/workspace/src/agents/activation.ts`.

Sandbox box `t107-ck-act-0041` (id `585c38e9-f47e-469b-8423-48943ee974d9`, organization `dysprosium`, project `Boxes`, standard engine, Blank app). Created for this proof, all PTYs closed (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`), then deleted with `box_delete` (`confirm: true`, `drop_data: true`): the box and its files are gone. No API key or token was printed; the box model key and the MCP token stayed in the Host-launched process environment.

## Box setup

The box template had workspace 0.5.0 without Cursor/Kilo activation and no `@acryldev/agent-control` package. The built current-branch `@acryldev/workspace` `lib/index.js` (plus its new `jsonc-parser` 3.3.1 dependency installed under `/workspace/node_modules/jsonc-parser`), the current `@acryldev/agent-control` package and an `acryl-agent-control` row (`online: true`) in `cordis.patch.yml` were added to the throwaway box, then the box was restarted.

- Host `GET /api/acryl-workspace/agents/install` -> 200, `host: {"canInstall":true}`, `kilo: {"id":"kilo","recipe":"npm","version":null,"latest":"7.10.0","managed":false}`.
- `POST /api/acryl-agent-control/mcp` without authorization -> 403.
- Cursor CLI has no install recipe; its official Linux x64 CLI package (`2026.12.15-99da7c2`) was downloaded from `downloads.cursor.com` and linked into `~/.agents/bin/cursor-agent`; `cursor-agent --version` -> `2026.12.15-99da7c2`.

## Cursor: global mcp.json and per-session approval

A user `~/.cursor/mcp.json` already held another server and a setting. Starting `commandId: "cursor"` through the workspace Host PTY route ran activation alone and produced:

```json
{
  "mcpServers": {
    "other": { "url": "https://example.test/mcp", "headers": { "Authorization": "Bearer mine" } },
    "acryl": {
      "url": "http://127.0.0.1:8000/api/acryl-agent-control/mcp",
      "headers": { "Authorization": "Bearer ${env:ACRYL_MCP_TOKEN}" }
    }
  },
  "keep": true
}
```

- The file is mode `600`, 342 bytes, has no secret literal; the token was passed only as `ACRYL_MCP_TOKEN` in the launch environment.
- The running process command line was `... cursor-agent ... --approve-mcps` (this box run used the pre-fix blanket flag; see the review note below).
- With the launch env token supplied, `cursor-agent mcp list` printed `other: Error: Connection failed` (the unreachable personal server) and `acryl: ready`; `cursor-agent mcp list-tools acryl` printed the four tools: `acryl_plugin_list`, `acryl_plugin_lookup`, `acryl_plugin_set_enabled`, `acryl_workspace_context`. This also confirms this CLI resolves the documented `${env:ACRYL_MCP_TOKEN}` header interpolation.
- Cursor's TUI opened at `Cursor Agent v2026.12.15-99da7c2 - Press any key to log in...`; no Cursor account was signed in, so the real-box check for Cursor covers config merge, launch args and the live MCP connection, not a model chat turn.

Review note after this run: Cursor's only per-session MCP flag is `--approve-mcps`, which approves every configured server; its single-server command `cursor-agent mcp enable <identifier>` writes the persistent local approved list and applies only to project/env-scoped servers, not `~/.cursor/mcp.json`. Activation now passes `--approve-mcps` only when `acryl` is the sole server in `~/.cursor/mcp.json`; when the person has other servers in that file, Cursor receives no blanket approval and Settings > Agents notes `Approve the acryl MCP server in Cursor.`. Both cases are covered by tests in `activation.spec.ts`; this box run seeded another server, so its launch command above predates that fix. The config merge, live MCP connection and tool list are unchanged.

The PTY was closed before starting Kilo.

## Kilo: Settings > Agents install, JSONC merge, box proxy and MCP

Kilo was installed through Settings > Agents in headless Chrome: row went `Kilocode kilo 1 MB Install` -> `Installing...` -> `Kilocode kilo 7.10.0 · up to date Update Remove ...` (`~/.agents/bin/kilo --version` -> `7.10.0`).

A user `~/.config/kilo/kilo.jsonc` already existed with a comment, `theme`, a trailing comma and a disabled `mcp.other` server. Starting `commandId: "kilo"` through the workspace Host PTY route ran activation alone:

- The merged file kept `mcp.other` (type local, command `["true"]`, enabled false) and added:
  - `provider.webbox`: `npm: "@ai-sdk/openai-compatible"`, `env: ["DEEPSEEK_API_KEY"]`, `models.deepseek-flash { name, tool_call: true, limit: { context: 128000, output: 16384 } }`, `options.baseURL: "https://webboxes.ai/api/boxes/model/v1"`.
  - `model: "webbox/deepseek-flash"`.
  - `mcp.acryl`: `type: "remote"`, `url` the ACRYL MCP URL, `headers.Authorization: "Bearer {env:ACRYL_MCP_TOKEN}"`, `oauth: false`, `enabled: true`, `timeout: 30000`.
- Activation's write is mode `600` and contains no secret literal; the token travels only in the launch env. Kilo itself normalized the file on first launch (added `"$schema": "https://app.kilo.ai/config.json"` and `"permission": {"bash": "allow"}`); the next activation write left the final file mode `600`, 952 bytes.
- The Kilo TUI started directly on the box proxy: status showed `Code · DeepSeek Flash webbox` and `1 MCP`.
- Prompted through the PTY: `In your startup project instructions, which file are they from and what is the first heading in it? Reply in one short sentence with the file name and the heading.` Kilo answered: `The startup project instructions come from AGENTS.md, whose first heading is "# acryl".`
- Prompted again: `Without using shell tools, list the names of the ACRYL MCP extension tools you have available.` Kilo answered: `acryl_acryl_plugin_list, acryl_acryl_plugin_lookup, acryl_acryl_plugin_set_enabled, acryl_acryl_workspace_context`.

The Kilo PTY was closed (`terminals: []`) and the box was deleted.
