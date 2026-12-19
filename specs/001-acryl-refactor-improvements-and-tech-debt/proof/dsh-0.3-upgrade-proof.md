# DeepSeek Harness 0.3.0-rc.4 upgrade: headless source boot, stored-key DeepSeek turn, client boot test and T102 live move proof

Date: 2026-12-19. Branch: `feat/dsh-0.3`. Code head before this proof commit: `d64e8033f` (the upgrade commits are
`1b4a9e43d` through `d64e8033f`; see the development log entry for the ordered list).

All GUI proof ran off the owner's screen: a headless Chrome (Chrome 160.0.8195.44) driving the source Control Center frame host
(`scripts/ide-host.mjs`) in a throwaway HOME under `_testfield/dsh-0.3`; no Electron window was opened. The scratch app was scaffolded
with the checkout's built local packages as `file:` specs, with the workspace patches applied to its npm-installed DSH packages (the same
patches the generated apps carry through `pnpm patchedDependencies`), and the workspace was isolated under the scratch HOME. The sandbox
WebBoxes token came from the sandbox account (`Dysprosium Developer`) into `<scratch HOME>/.secure-storage/webboxes/token`; the DeepSeek key
came from local secure storage into the source `acryl model set deepseek` command. The boxes were deleted, the copied token and scratch
folder were removed, and the real `~/.acryl` was never read or touched.

## 1. Headless source boot and the PENDING client boot test

- Source Control Center frame host started with `scripts/ide-host.mjs`; headless Chrome navigated to its token URL and exchanged the
  cookie. The frame shell rendered (`ACRYL`, blend `0.1.0`, `ACRYL Blends 1.7.58`, right Chat panel with `DeepSeek`), with no
  `Failed to load plugins` or `web boot: ... pending` banner. Screenshot: `dsh-0.3-headless-boot.png`.
- Why the first render failed: DSH 0.3 adds client rows `ui-responsive`, `ui-context-menu`, `ui-session-status` and `ui-file-drag`
  (providing `uiResponsive`, `contextMenus`, `uiSession.sessionStatus`, `fileDrag` and, through `ui-sidebar-right`, `sidebarRightTabs`),
  requires a native or PTC tool registry row (`tool-registry-native`), renders index-injection rows as classic scripts and script preloads,
  and serves client-module bundles from a Fetch `resource` route. The fixes are in `4d7d9ed8c` (`CLIENT_ROWS`/`DRIVER_ROWS`, persona
  `personaPrefix` with no `{{cwd}}` variable, web-server row renderer and resource route, tests).
- `framework/scripts/verify-ide-host.mjs` now also boots the generated host and page in headless Chrome and fails on any pending required
  client entry (`89de3b8f3`, formatting `d64e8033f`). It passed in a full local `verify-ide-host` run: every host row active (140 rows),
  PENDING/active/two reloads clean, app tests and typecheck pass, and the client page boots with no required client entry pending.

## 2. Stored-key path and real DeepSeek tool call with streaming (headless)

- `distribution/acryl-npm-launcher/tui/bundle.mjs` built the source `launcher.js`; the source CLI
  (`distribution/acryl-npm-launcher/bin.js model set deepseek`) read the key from stdin and wrote `<scratch HOME>/.acryl/model.json`
  (0600). The frame host was started with `DEEPSEEK_API_KEY` supplied only by the source `plugins/launcher/model-key.js` `modelEnv`
  reading that `model.json`; the launch environment had no model key variables.
- In a new chat, the real DeepSeek model received:
  `Use the bash tool once to run: printf 'HEADLESS_TOOL_OK\n' > headless-tool-proof.txt && cat headless-tool-proof.txt . Then reply exactly: DONE: HEADLESS_TOOL_OK`
  - streamed thinking appeared at t=885 ms (`Think`), full reasoning and `Preparing tool call` at t=1134 ms;
  - `Running / Bash / Write and display proof file` at t=1260 ms, tool result at t=1386 ms;
  - streaming assistant answer `DONE: HEADLESS_TOOL_OK` at t=3322 ms, `Completed in 3s` at t=3447 ms; usage 23.1K tok;
  - `headless-tool-proof.txt` contained `HEADLESS_TOOL_OK\n` in the project folder.
  Screenshot of the completed turn: `dsh-0.3-headless-tool-call.png`.

## 3. T102 live mid-task move with the re-ported DSH 0.3 close patch

The workspace `patches/@deepseek-ai__dsh-api-session-controller@0.3.0-rc.4.patch` was applied to the scratch app's installed
`@deepseek-ai/dsh-api-session-controller` (`async close(sessionId)` present). Two headless runs used sandbox boxes in the Dysprosium
organization (project Boxes), both engine `durable`:

1. First run, box `dsh03-live-0643` (deleted): a new chat asked for `echo started >> progress.txt; sleep 180`; while the Bash call was
   `Running`, `Continue in the cloud` opened the box picker, showed `Connected as Dysprosium Developer. Token level: full.`, selected the
   box and moved the session. The local session log (`session-b54a7566-2057-4fec-a962-572fd8279176`) ended with:
   `seq 17 job/registered`, `seq 18 job/settled status killed`, `seq 19 tool/result Error: tool call aborted` (`ABORTED`),
   `seq 20 step/end`, `seq 21 turn/end reason {kind: aborted, reason: {kind: disposed}}`.
   The cloud record for the box was `following`, and its replay entries included the synthetic outcome-unknown result
   (`The tool call was interrupted after it was recorded ... Its outcome is unknown ...`) and no repeated bash call. This run was stopped
   before the box finished (the box was stuck exploring the filesystem for `progress.txt` after the synthetic result) and the box was
   deleted.
2. Second run, box `dsh03-live2-0701` (deleted), with a prompt telling the box not to search when it sees the synthetic result: the same
   live mid-task move succeeded (session `session-eaa60fe6-70e1-4bff-9b78-9d8cf6ddf76e`, box record `following`). The continue message
   was placed; the box wrote `done.txt` (9 characters: `TASK_DONE`) with `write_file`, replied `TASK_DONE`, and made no repeated bash
   call. `Bring it back` returned `{ok: true, newTurns: 1, appended: 11}`; the local session log gained turn 2 (`seq 22` `turn/start`
   through `seq 32` `turn/end` completed, `seq 33` `session/end-seed`), the cloud record cleared and the session became live locally
   again. Screenshot while the task was running before the move: `dsh-0.3-headless-live-running.png`.

The client boot, DeepSeek turn and live move proofs all ran with the frame host and Chrome stopped at the end; no test servers or boxes
remain.
