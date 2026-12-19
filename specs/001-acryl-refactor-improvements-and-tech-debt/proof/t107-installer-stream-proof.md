# T107 installer streaming and Settings notes proof

Branch `feat/t107-installer-streaming`, based on `feat/t107-slice6a` `d6debb2da` (to rebase onto `origin/main` when slice 6a merges):

- `2c2bc9afa` - note OMP and MiMo TUI limits in Settings > Agents
- `bb7ac15cc` - stream installer downloads to private temp files

## Why

`install-node-ports.ts` read a binary download whole with `arrayBuffer()` and `install-service.ts` held it plus a `gunzipSync` copy. Trying the 331 MB OMP release binary in the slice 6a 1 GiB box drove Host RSS to about 594 MB and restarted the box while installing. That path is ours, not OMP's. The OMP npm+Bun recipe avoids it for OMP, but any large pinned binary could still hit it.

## What changed

- `InstallPorts.getBytes` is replaced by `openDownload(url, signal): Promise<AsyncIterable<Uint8Array>>`. The real port returns `Readable.fromWeb(response.body)`, so Node's fetch stream backpressures instead of buffering the response.
- Binary installs create the agents prefix if it is missing (fresh boxes have no `~/.home/.agents` yet), make a random `.install-XXXXXX` folder inside the prefix with mode 0700, and stream the download into a `download` file created with mode 0600 (opened before the first chunk is read). The service updates SHA-256 per chunk as it streams.
- The checksum is verified after the stream ends and before anything is unpacked or written to `bin`. A mismatch throws `install_failed` and the temp folder is removed.
- `.tar.gz` archives are unpacked from the verified temp file through `createReadStream` -> `createGunzip` -> a streaming tar parser in `install-archive.ts`; only the named regular file (type `0` or NUL) is written, to a 0600 file in the same 0700 temp folder. Links, directories and other non-regular entries are skipped, so a symlink or directory named like the member does not satisfy the archive; GNU long names and ustar prefixes still work. The extracted member is renamed into `bin` as `.part` (0700 folder created if needed), chmod 0755, and renamed to its final name.
- Raw binaries are moved from the 0600 temp file into `.part`, chmod 0755, and renamed. The temp folder is removed in `finally` on success and failure.

## Tests

Workspace typecheck green; workspace tests 1006 passed | 1 skipped (111 files); `lint:library` green.

`install-service.spec.ts` now covers:

- the temp folder is 0700 and the temp file is 0600 while the stream is being consumed, and no `.install-*` folder remains after the install;
- a fresh box where the agents prefix does not exist yet still installs a binary and creates it;
- symlink and directory entries named like the member are refused (regular files only);
- a wrong archive checksum stops before unpacking and leaves no temp folder;
- a 32 MB tar.gz archive with a large skipped member and a small `goose` member is streamed from disk and installed; the test asserts peak `arrayBuffers` growth stays below one 32 MB archive body (the old path held the whole download plus a gunzip copy).
- existing small raw/archive install, removal, missing-member and checksum tests keep passing.

## Real-box Goose install

Sandbox box `t107stream-0063` (id `9aee2a81-e261-40c9-88b5-81ea53e2a9ef`, 1 GiB cgroup, organization `dysprosium`, Blank app) was created and the built branch `@acryldev/workspace` `lib/index.js` was uploaded with `@acryldev/agent-control` (peer versions patched to the box's `0.2.0-rc.2` slots), `yaml`, `jsonc-parser` and `json5`, then the box restarted. The box had no `.home/.agents` folder before the install.

Goose 1.64.0 was installed through **Settings > Agents** in headless Chrome:

| Row before | Row after |
| --- | --- |
| `Goose goose Install` | `Goose goose 1.64.0 · up to date Update Remove ...` |

- `/workspace/.home/.agents/bin/goose` is 213,690,672 bytes, executable, and `goose --version` prints `1.64.0`; the install view reports `recipe: binary`, `version: 1.64.0`, `managed: true`.
- No `.install-*` temp folder remains under `.home/.agents`.
- Host memory sampled every 150 ms during the install: Host process peak RSS 302,436,352 bytes (288.4 MiB); combined Host process tree peak 414,126,080 bytes (394.9 MiB, including a `pi` child); `memory.events` `oom_kill` delta 0.
- An earlier attempt on the same fresh box found a real fresh-box bug: `mkdtemp` under the not-yet-created agents prefix failed with ENOENT and the route reported the generic "the agent could not be changed". The fix (`mkdir(prefix, { recursive: true })` before `mkdtemp`) and its fresh-box test were added; the successful install above is the final code.

The box's PTY list was empty, and the box was deleted with `box_delete` (`confirm: true`, `drop_data: true`). No secret was printed.

## Settings > Agents notes

`activationNote` in `plugins/workspace/src/agents/activation.ts` now appends one plain sentence for OMP and MiMo Code (the existing notes mechanism rendered on the Settings > Agents row):

- OMP: `The OMP full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.`
- MiMo Code: `The MiMo Code full-screen TUI is near the 1 GiB box limit; headless mode is the reliable way.`

The sentence follows both the box-proxy and own-model notes, so it is visible in and outside a box. `activation.spec.ts` asserts the exact box and outside strings and the Settings view entries.
