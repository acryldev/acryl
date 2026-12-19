# T107 slice 6d real-box proof: Trae installed and activated; Rovo Dev skipped

Branch `feat/t107-slice6d`, based on `origin/main` `2dffaa1c2`. Commits:

- `440791309` - install Trae from a multi-member archive and activate it privately; restore the Rovo Dev catalog entry and note; add Settings notes and tests
- docs commit on this branch - this proof and the updated ledger

## Recipes and decision

- **Trae 0.225.0**: binary recipe pinned from the official manifest `https://lf-cdn.trae.com.cn/obj/trae-com-cn/trae-cli/v2/public/stable/latest.json` for all four platforms, using each artifact's published SHA-256:

  | Platform | Artifact | SHA-256 |
  | --- | --- | --- |
  | darwin-arm64 | `traex-macos-aarch64.tar.gz` | `227c265a2cb6d2ac137615a1e4cb3de92f253c479037ddeae0aa8ba6d9e53758` |
  | darwin-x64 | `traex-macos-x86_64.tar.gz` | `d8c8db6e55e79883dc0aab7469611875a94d51ff90db2dc5fd26bcad8a07d270` |
  | linux-arm64 | `traex-linux-aarch64.tar.gz` | `3a987d34c2c77ab2116600744231d97f325df7d52229cdbe471fce7c1498c6ce` |
  | linux-x64 | `traex-linux-x86_64.tar.gz` | `8741eededb8f17406eeb54c1f8573012d1561c1da00c04f0348ea1156594adcd` |

  Binary recipes now have a multi-member archive mode (`archive: { format: 'tar.gz', members, executables, entry, files? }`). The streaming tar reader extracts only the recipe-listed regular files into the command's own folder under `<prefix>/lib/<command>`; unlisted members are ignored; link members and any path that leaves the target folder are refused; only the listed executables receive 0755 and all other members are written 0644; the checksum is verified before unpacking; extra recipe-supplied text files are written 0644. Trae's Linux set is `traex`, `traex-code-mode-host`, `dependencies/rg`, `dependencies/bwrap`, `bdms/ld-musl.so.1`, `bdms/libmetasecml.so`, `bdms/traex-bdms-host` (executables: everything except `bdms/libmetasecml.so`); the macOS set is `traex`, `traex-code-mode-host`, `dependencies/rg`, `bdms/libMetaSecML.dylib` (executables: the first three). `bin/traecli` is a relative symlink to `lib/traecli/traex`. The archive's `NOTICE` is unlisted and ignored.
- **Auto-update off**: the shipped switch is `trae-installation.json` beside the executable (`{"channel":"public","release_channel":"stable","auto_update":false}`; the official installer's `--no-auto-update` writes the same policy). It is written by the recipe as an extra file into `lib/traecli/`; the binary reads runtime policy beside itself, not from `traecli.toml` or an env var (tested on the macOS binary and in the box). With it, `traecli update` refuses with `Error: Updates are disabled for this installation. Contact your administrator for a new package.`
- **Rovo Dev skipped**: no recipe or activation. The shipped `acli` 1.3.43-stable (17,477,794 bytes; sha256 `4a7245fe7eb60f0b5c41a38c728772bce03d275d29ba57898620fb87b16f5011`; downloaded from `https://acli.atlassian.com/linux/latest/acli_linux_amd64/acli`; versioned paths return 403) refuses every `acli rovodev` subcommand, including `--help` and `mcp --help`, with `unauthorized: use 'acli rovodev auth login' to authenticate`, and downloads the Rovo Dev component only after an Atlassian email + scoped API token login. Atlassian's MCP guide says `~/.rovodev/mcp.json` while its settings page says `~/.rovodev/mcp_config.json`; neither could be verified without an account, and the component is not covered by the acli hash. The catalog entry was corrected from `rovo` to `acli` with fixed subcommand `rovodev` (preview `acli rovodev`) and carries the generic note `needs an Atlassian account; ACRYL does not set it up`, shown on Settings > Agents; it remains without a recipe.

## Box installation

Sandbox box `t107s6d-0069` (id `3644eb3e-f5eb-453f-aa82-1a06ceea7256`, 1 GiB cgroup, organization `dysprosium`, Blank app, Node 24.24.0, npm 11.21.3) was created, patched with the branch's built `@acryldev/workspace` `lib/*.js` and `@acryldev/blends-frame` `lib/client.js` / `lib/client.AgentsSettings.js`, restarted, and used for the proof. It was deleted afterwards (`box_delete`, `confirm: true`); the PTY list was empty before deletion and no secret was printed.

Trae was installed through **Settings > Agents** in headless Chrome:

| Step | Row text |
| --- | --- |
| Before | `Trae | traecli | Install` |
| After about 32 s | `Trae | traecli | Sign in inside the box. Its sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused. The install is about 590 MiB on disk. | 0.225.0 · up to date | Update | Remove | Enabled | Disabled | Set default` |

The Settings disk note says about 590 MiB because that is the installed set on Linux: `du -sb /workspace/.home/.agents/lib/traecli` = 618,604,900 bytes (590.0 MiB; the main `traex` binary alone is 540,239,816 bytes, 515.2 MiB). The macOS set is smaller. Installed layout and modes:

- `bin/traecli -> ../lib/traecli/traex`; `traex` 0755 540,239,816; `traex-code-mode-host` 0755 65,743,584; `dependencies/rg` 0755 5,445,512; `dependencies/bwrap` 0755 419,112; `bdms/ld-musl.so.1` 0755 670,312; `bdms/traex-bdms-host` 0755 1,331,304; `bdms/libmetasecml.so` 0644 4,742,904; `trae-installation.json` 0644 68 bytes with `auto_update: false`.
- `traecli --version` prints `traecli 0.225.0` / `installation: public`; `traecli update` (with the private TRAE_HOME set) prints `Error: Updates are disabled for this installation. Contact your administrator for a new package.`
- The Rovo Dev available row shows `Rovo Dev | acli | needs an Atlassian account; ACRYL does not set it up | Needs a system install.`; the Codebuff row shows its deprecation note in the same hint slot.
- Settings > Agents > Remove removed `bin/traecli` and `lib/traecli`; the row returned to `Trae | traecli | Install`.

## Activation

Starting commandId `trae` in a workspace PTY (cwd `/workspace`) runs activation and writes only under the app's home:

- `appHome/agent-activation/trae/home` mode 0700, with `traecli.toml` 0600 and `.env` 0600. `traecli.toml` contains `[mcp_servers.acryl]`, the agent-control URL `http://127.0.0.1:8000/api/acryl-agent-control/mcp` and `bearer_token_env_var = "ACRYL_MCP_TOKEN"`; no token appears in the TOML. `.env` holds only `ACRYL_MCP_TOKEN=<secret>`. Activation returns `env: { TRAE_HOME: <private home> }`; it does not put the token in the launch environment.
- `.trae/skills` is linked to `../.agents/skills`. The shipped CLI reads `.trae/skills`; `.agents/skills` alone is not discovered.
- The person's `/workspace/.home/.trae` stayed absent after Settings views, activation, the TUI run and Remove. The installer's version check uses a temporary `TRAE_HOME` for Trae (`versionEnv: TRAE_HOME`) because an unset-`TRAE_HOME` `traecli --version` creates `~/.trae/cli/tmp/arg0-linux`; the temporary directory is removed after the check. (An exploratory shell version call without `TRAE_HOME` created it once during verification and it was removed before the final checks.)
- With the private `TRAE_HOME`, `traecli mcp list --json` reports `acryl`, `streamable_http`, the agent-control URL, `bearer_token_env_var: ACRYL_MCP_TOKEN`, `auth_status: bearer_token`; `traecli doctor --no-network` shows the private `TRAE_HOME` and `TRAECLI_HOME`, 1 MCP server enabled, and no `~/.trae`.
- The private `.env` token works against the Host MCP route: `POST /api/acryl-agent-control/mcp` initialize without authorization returns 403 `{"error":"forbidden"}`; with the token from the private `.env` it returns 200 with the `acryl` MCP server info.
- `traecli debug prompt-input` with the private `TRAE_HOME` and a temporary model-provider override (box proxy, no account) includes the app's `AGENTS.md` (`# acryl`), the nine `.agents/skills` via the `.trae/skills` link, and the deferred ACRYL MCP tools (`mcp__acryl__`, `acryl_plugin_list`, `acryl_workspace_context`), with `/workspace/.home/.trae` still absent.
- Sign-in is still required: the TUI shows `Welcome to TRAE CLI - your intelligent coding companion`, `Sign in to use TRAECLI`, and the `1. Enterprise User / 2. Personal User` choice. The Settings note says sign-in lives in ACRYL's private home, so an existing Trae sign-in on this machine is not reused.
- Memory in the 1 GiB box at the sign-in TUI: peak RSS 108,134,400 bytes (103.1 MiB; one process, `/workspace/.home/.agents/bin/traecli`), `memory.events` `oom_kill` delta 0, and no updater child process. The earlier VERIFY (pre-activation) measured 118-120 MiB for `debug prompt-input` and 128-133 MiB for the TUI; both are well under 1 GiB.

The VERIFY findings remain as recorded in the slice 6d report: current config is `~/.trae/traecli.toml` (and `$TRAE_HOME`); `trae_cli.yaml` is ignored and `traecli.yaml` is migration-only; the `.env` `bearer_token_env_var` header mapping works; `AGENTS.md` is auto-inlined; `.trae/rules/*.md` is inlined with `alwaysApply: true` and listed as on-demand otherwise; `CLAUDE.md` is ignored.

## Tests in the branch

Workspace typecheck green; workspace tests 1045 passed | 1 skipped (111 files); `lint:library` green. New tests cover multi-member archive recipe validation (duplicates, executables not members, entry not executable, extra-file paths), streaming multi-member install into `lib/<command>`, exact executable bits, unlisted member ignored, symlink/hardlink and traversal refusals, missing member and checksum-first failures, replacement on update, removal of the folder and link, the temporary `TRAE_HOME` version check, Trae's pinned per-platform recipe and auto-update policy, Trae private-home activation and `.env` token-only rule, the `.trae/skills` link, Rovo's corrected `acli rovodev` entry and note, Settings rendering of the note, and the Trae note.
