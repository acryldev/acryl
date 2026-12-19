# T107 Goose activation real-box proof: no hand-written config

Branch `feat/t107-goose-activation` (`25b1b217e`), covering Goose activation in `plugins/workspace/src/agents/activation.ts`.

Sandbox box `t107-goose-act-0031` (id `c660311c-0e6e-4808-8663-72a1d20a614c`, organization `dysprosium`, project `Boxes`, standard engine, Blank app). Created for this proof, PTY closed (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`), then deleted with `box_delete` (`confirm: true`, `drop_data: true`): the box and its files are gone. No API key or token was printed; the box model key and the MCP token stayed in the Host-launched process environment.

## Box setup

The box template had workspace 0.5.0 without Goose activation and no `@acryldev/agent-control` package. The built current-branch `@acryldev/workspace` `lib/index.js` (189,372 bytes), the current `@acryldev/agent-control` package (`lib/index.js`, `lib/client.js`, `package.json`) and an `acryl-agent-control` row (`online: true`) in `cordis.patch.yml` were added to the throwaway box, then the box was restarted. Host views after restart:

- `GET /api/acryl-workspace/agents/install` -> 200, `host: {"canInstall":true}`, `goose: {"id":"goose","recipe":"binary","version":null,"latest":"1.64.0","managed":false}`.
- `POST /api/acryl-agent-control/mcp` without authorization -> 403; the gateway's secret file is 0600.

## Installed through Settings > Agents

Headless Chrome opened the box page and Settings > Agents:

- Before: `Goose goose Install`.
- Clicked **Install Goose**: `Goose goose Installing...`.
- After: `Goose goose 1.64.0 · up to date Update Remove Enabled Disabled Set default`.
- Host view: `{"id":"goose","recipe":"binary","version":"1.64.0","latest":"1.64.0","sizeBytes":null,"managed":true}`.
- `/workspace/.home/.agents/bin/goose --version` -> `1.64.0`.

## Started in a PTY with activation alone

Goose was started through the workspace Host PTY route with no config file written by hand:

`POST /api/acryl-workspace/pty {"commandId":"goose","cwd":"/workspace","cols":120,"rows":40}` -> `pty_e0c67800-3420-4bce-99fc-730ecc10325e`, status `running`, `commandId: "goose"`.

Activation created `/workspace/.home/.config/goose/config.yaml` (mode `600`, 483 bytes, no secret in the file) and passed the secrets only in the launch environment. File content with the header value redacted:

```yaml
active_provider: openai
providers:
  openai:
    enabled: true
    model: deepseek-flash
    configured: true
OPENAI_HOST: https://webboxes.ai/api/boxes/model
OPENAI_BASE_PATH: v1/chat/completions
GOOSE_TELEMETRY_ENABLED: false
extensions:
  acryl:
    type: streamable_http
    name: acryl
    enabled: true
    uri: http://127.0.0.1:8000/api/acryl-agent-control/mcp
    headers:
      Authorization: Bearer <redacted>
    env_keys:
      - ACRYL_MCP_TOKEN
    timeout: 300
```

The Goose process environment carried `GOOSE_PROVIDER=openai`, `GOOSE_MODEL=deepseek-flash`, `OPENAI_HOST=https://webboxes.ai/api/boxes/model`, `OPENAI_BASE_PATH=v1/chat/completions`, and `OPENAI_API_KEY` and `ACRYL_MCP_TOKEN` present. Goose skipped first-run onboarding and the PTY showed:

```
    __( O)>  ● new session · openai deepseek-flash
   \____)    20261219_1 · /workspace
     L L     goose is ready
  ⏳ loading extensions in background...
  ✓ extensions ready
```

## Goose reads AGENTS.md and loads the ACRYL MCP extension

Prompted through the PTY:

`In your startup project hints, which file are they from and what is the first heading in it? Reply in one short sentence with the file name and the heading.`

Goose answered (after showing `/workspace/AGENTS.md` content opening with `# acryl`):

`It comes from AGENTS.md (also CLAUDE.md), and its first heading is # acryl.`

Prompted again:

`Without using shell tools, list the names of the ACRYL MCP extension tools you have available. If none are available, reply exactly: NONE. Keep it to one short line.`

Goose answered:

`acryl__acryl_plugin_list, acryl__acryl_plugin_lookup, acryl__acryl_plugin_set_enabled, acryl__acryl_workspace_context`

This confirms the `extensions.acryl` streamable_http entry connected with its `env_keys`/header substitution (`Authorization: Bearer ${ACRYL_MCP_TOKEN}` from the launch env, with no token in `config.yaml`).
