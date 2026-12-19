# T107 slice 3 real-box proof: Goose installed through Settings > Agents

Branch `proof/t107-slice3-goose` from `origin/main` (`ffa3943ac`), covering the Goose binary recipe from slice 3 (`9ce963970`).

Sandbox box `t107s3-proof-0026` (id `4289191f-d978-4874-9766-1b8af5b6e4e5`, organization `dysprosium`, project `Boxes`, standard engine, Blank app). It was created for this proof, its PTY was closed (`/api/acryl-workspace/pty/list` -> `{"terminals":[]}`), and it was deleted with `box_delete` (`confirm: true`, `drop_data: true`): the box and its files are gone. No API key or secret was printed; the box model key was read from the box's own file into Goose's 0600 `secrets.yaml` inside the throwaway box and was never written to any output or proof file.

## Box setup

The box template predated the Goose recipe in its workspace package (workspace 0.5.0 without Goose's install recipe). The built current-main `@acryldev/workspace` `lib/index.js` (185,885 bytes, containing the slice 2 activation and slice 3 Goose recipe and tar.gz unpacking) was uploaded over `/workspace/node_modules/@acryldev/workspace/lib/index.js`, and the box was restarted. The Host's install view then reported:

```
GET /api/acryl-workspace/agents/install -> 200
host: {"canInstall":true}
goose: {"id":"goose","recipe":"binary","version":null,"latest":"1.64.0","sizeBytes":null,"managed":false}
count: 20 recipe agents
```

## Installed through Settings > Agents (Linux binary)

The box page was opened in headless Chrome and Settings > Agents was used:

- Before: `Goose goose Install`.
- Clicked **Install Goose**; the row showed `Goose goose Installing...` for a few seconds.
- After: `Goose goose 1.64.0 · up to date Update Remove Enabled Disabled Set default` (screenshot `t107-goose-settings-installed.png`; the default-agent chips also gained Goose).
- Host view: `{"id":"goose","recipe":"binary","version":"1.64.0","latest":"1.64.0","sizeBytes":null,"managed":true}`.
- On disk: `/workspace/.home/.agents/bin/goose`, executable, 213,690,672 bytes; `/workspace/.home/.agents/bin/goose --version` -> `1.64.0` (the Linux x64 release `goose-x86_64-unknown-linux-gnu.tar.gz` was downloaded, its published sha256 checked, and its `goose` member unpacked by `installBinary`).

## Started in a PTY; reads AGENTS.md

Goose was started through the workspace Host's PTY route:

`POST /api/acryl-workspace/pty {"commandId":"goose","cwd":"/workspace","cols":120,"rows":40}` -> `pty_e1edc7d0-f01c-4d29-83d4-94ab4b705590`, status `running`, `commandId: "goose"`.

The first start showed Goose's first-run welcome and provider setup. After writing Goose's `config.yaml` in the box for the box's OpenAI-compatible model proxy (`active_provider: openai`, `providers.openai.model: deepseek-flash`, `OPENAI_HOST: https://webboxes.ai/api/boxes/model`, `OPENAI_BASE_PATH: v1/chat/completions`) and its 0600 `secrets.yaml` with the box model key, the Goose PTY started its session:

```
    __( O)>  ● new session · openai deepseek-flash
   \____)    20261219_4 · /workspace
     L L     goose is ready
  ⏳ loading extensions in background...
  ✓ extensions ready
```

The following prompt was written into the PTY (`POST /api/acryl-workspace/pty/input`):

`In your startup project hints, which file are they from and what is the first heading in it? Reply in one short sentence with the file name and the heading.`

Goose answered in the PTY:

```
They come from AGENTS.md, and the first heading in it is "acryl".
```

A non-interactive check in the same workspace also answered `# acryl` with `goose run --no-session --no-profile` (no tools loaded), confirming Goose's built-in project-hints loader reads `/workspace/AGENTS.md`; no Goose-specific activation configuration was added.
