# T107 slice 2 real-box proof

Branch `proof/t107-slice2-activation` from `origin/main` (`192059d5f`), covering slice 2's merged code (`47d136c22`).

Sandbox box `t107s2-proof-0019` (id `6767a164-921e-4b94-afcf-cb75a720367e`, organization `dysprosium`, project `Boxes`, standard engine, Blank app). It was created for this proof, all PTY sessions were closed, and it was deleted with `box_delete` (`confirm: true`, `drop_data: true`): the box and its files are gone. No API key or MCP secret was printed: every credential-bearing value below was read and reported only as `<redacted>` or `<present>`.

## Box setup

The box template predates the merged slice 1 and slice 2 packages, so the throwaway box was patched like the slice 1 proof: built current-main files were uploaded and copied into the box's `node_modules/@acryldev/` (`@acryldev/workspace` `lib/index.js` with the slice 2 activation, `@acryldev/agent-control` 0.2.0 with its package.json and `lib/index.js`/`lib/client.js`, `@acryldev/control` `lib/index.js`, `@acryldev/loopback-http` `lib/index.js`/`lib/router.js`), and `/workspace/cordis.patch.yml` gained the `acryl-agent-control` row with `config: { online: true }` after `acryl-plugin-admin`. The box was restarted. Checks after restart:

- `GET /api/acryl-workspace/pty/list` (loopback, own-page Origin) -> `200 {"terminals":[]}`.
- `POST /api/acryl-agent-control/mcp` without a secret -> `403 {"error":"forbidden"}`; `agent-control-secret` existed mode `600`.

The three agents were installed into the box's writable agents folder as the box user (npm prefix `/workspace/.home/.agents`, no root): Qwen Code `0.30.6` (`@qwen-code/qwen-code`), Droid `1.37.0` (`@factory/cli`), Gemini CLI `0.74.1` (`@google/gemini-cli`). They were started through the workspace Host's PTY route (`POST /api/acryl-workspace/pty` with `commandId`, `cwd: /workspace`), so `AgentActivation` ran before each spawn.

## Qwen Code on the box DeepSeek proxy: a real answer that edits a file

Starting the `qwen` PTY created:

- `/workspace/QWEN.md` = `"@AGENTS.md\n"`.
- `/workspace/.qwen/skills` symlink -> `../.agents/skills`.
- `data/agent-activation/qwen-mcp.json` mode `600`, `mcpServers.acryl.httpUrl = http://127.0.0.1:8000/api/acryl-agent-control/mcp`, header `Authorization: Bearer <redacted>`.

The live Qwen process was inspected through `/proc/<pid>/cmdline` and `/proc/<pid>/environ` (no secret printed):

```
node /workspace/.home/.agents/bin/qwen --mcp-config /workspace/.home/.acryl/apps/workspace-23de/data/agent-activation/qwen-mcp.json --auth-type openai
{"OPENAI_BASE_URL":"https://webboxes.ai/api/boxes/model/v1","OPENAI_MODEL":"deepseek-flash","OPENAI_API_KEY":"<present>"}
```

The Qwen TUI showed `Qwen Code (v0.30.6)`, `API Key | deepseek-flash (/model to change)`, `/workspace`, and `Read context files: QWEN.md, AGENTS.md, .home/.qwen/output-language.md`. A prompt was written to its PTY:

`Create a file named qwen-proof.txt in this workspace containing exactly the line QWEN_PROXY_OK. Reply with DONE when the file is written.`

The TUI answered through the box proxy and wrote the file:

```
∴ Thought briefly
✓ WriteFile Writing to qwen-proof.txt
  1 QWEN_PROXY_OK
› Read qwen-proof.txt · Thought for 330ms
◆ DONE
```

`/workspace/qwen-proof.txt` contained exactly `QWEN_PROXY_OK`.

## Droid listing ACRYL's tools over MCP

Starting the `droid` PTY merged ACRYL into `/workspace/.home/.factory/mcp.json` (mode `600`):

```
url=http://127.0.0.1:8000/api/acryl-agent-control/mcp type=http disabled=false auth=Bearer <redacted>
```

Then `HOME=/workspace/.home /workspace/.home/.agents/bin/droid exec --list-tools` listed the four ACRYL tools from the MCP gateway (Droid connects to it from the same box configuration):

```
MCP
  • acryl__acryl_plugin_list ([MCP] acryl:acryl_plugin_list) - status: allowed
  • acryl__acryl_plugin_lookup ([MCP] acryl:acryl_plugin_lookup) - status: allowed
  • acryl__acryl_plugin_set_enabled ([MCP] acryl:acryl_plugin_set_enabled) - status: allowed
  • acryl__acryl_workspace_context ([MCP] acryl:acryl_workspace_context) - status: allowed
```

## A user-edited GEMINI.md survives a second activation

First Gemini activation (starting the `gemini` PTY):

- `/workspace/GEMINI.md` = `"@AGENTS.md\n"`.
- `/workspace/.gemini/skills` symlink -> `../.agents/skills`.
- `/workspace/.home/.gemini/settings.json` mode `600`, `mcpServers.acryl` with `url=http://127.0.0.1:8000/api/acryl-agent-control/mcp`, `type=http`, `Authorization: Bearer <redacted>`.

`/workspace/GEMINI.md` was then edited by hand to:

```
# My own Gemini instructions
KEEP_MY_GEMINI_EDIT
```

Starting the `gemini` PTY a second time (Gemini showed its folder-trust prompt; activation had already run) left `/workspace/GEMINI.md` exactly as edited, `"# My own Gemini instructions\nKEEP_MY_GEMINI_EDIT\n"`, while `.gemini/skills` and the mode `600` `settings.json` MCP entry stayed intact.

All PTY sessions were closed afterwards (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`) before the box was deleted.
