# T102 new-user proof: terminal session, Continue in the cloud, and back

Date: 2026-12-18 (night run). Host: z370n (Linux x64), Node v24.19.0, npm 11.17.0. Isolated HOME
`/home/z370n/_testfield/t102-new-user/home`; never `/home/z370n/.acryl`.

Result at a glance:

- **Works as shipped, once the session-move blocker below is bypassed with the fixed tarball**: fresh
  npm install of `acryl` 0.4.3; a real DeepSeek turn in the terminal agent (`acryl ade --tui`); a
  durable sandbox box (dysprosium, org DeepSeek key); `acryl cloud send`, `message`, `watch` and
  `back`; the box answers from the moved session's history; `back` merges the box turn into the
  local session; a new local turn after `back` answers from the merged history.
- **Failed as shipped**: (1) `acryl model set deepseek` never reached the terminal agent
  (`MISSING_CREDENTIAL`); (2) `acryl cloud list` refused every real terminal session because current
  DSH bookkeeping events were undecided; (3) restarting the brought-back session with
  `acryl ade --tui --resume <id>` showed a blank transcript (`0 events`), although the model still
  had the context; (4) after `back`, `acryl cloud list` refused the session again because of
  `session/end-seed`.
- **Fixed on branches with tests**: bugs 1-4 (branches and commits below). The proof flow itself used
  the fixed session-move tarball (`ACRYL_CLOUD=file:...`) because the npm-published
  `@acryldev/session-move@0.3.0` still has bug 2.
- **Not tested**: `brew install acryl`. z370n has no brew (`brew: not-found`).
- **Cleanup done**: sandbox box `t102-night-0505` deleted and confirmed gone; t102 testfield removed
  (including the copied DeepSeek key and WebBoxes token); logs verified free of both secret values;
  no test processes left running.

## Isolation and accounts

- HOME and app homes: `HOME=/home/z370n/_testfield/t102-new-user/home`; ACRYL root
  `$HOME/.acryl`; engine home `$HOME/.acryl/.dsh`; sessions
  `$HOME/.acryl/.dsh/sessions`. Work folder: `/home/z370n/_testfield/t102-new-user/work`.
- WebBoxes: SANDBOX account only (dysprosium, organization id `c4ad5724-2821-4164-8689-ecbf49c386c7`,
  project Boxes id `cec00eca-ab14-403b-b8ae-4ad4aa68e255`). Token came through the documented path
  `<home>/.secure-storage/webboxes/token` (mode 600), piped from the sandbox token in local secure
  storage without printing it. Box creation/engine/key/delete used the WebBoxes MCP endpoint with
  that same sandbox token.
- DeepSeek: key read from local secure storage into a shell variable and piped to
  `acryl model set deepseek`; for the terminal agent proof a copy of the DeepSeek key JSON was put
  at `<home>/.secure-storage/llmproviders/deepseek/deepseek.json` (mode 600) and `start-tui.sh`
  exported `DEEPSEEK_API_KEY` from it, as the tests do. Both copied files were deleted with the
  testfield at the end; a grep over all saved logs confirmed neither the token nor the key appears.

Common preamble for the commands below (bash on z370n; provider keys and `ACRYL_HOME`/`DSH_HOME`
unset, `DEEPSEEK_API_KEY` intentionally absent unless noted):

```bash
export HOME=/home/z370n/_testfield/t102-new-user/home
export PATH=/home/z370n/_testfield/t102-new-user/npm-global/bin:/home/z370n/_projects/acryl-gates/node-v24.19.0-linux-x64/bin:/usr/bin:/bin
unset DEEPSEEK_API_KEY OPENROUTER_API_KEY ANTHROPIC_API_KEY GOOGLE_API_KEY GEMINI_API_KEY \
      KIMI_API_KEY MISTRAL_API_KEY MINIMAX_API_KEY OPENAI_API_KEY GROQ_API_KEY GLM_API_KEY \
      XAI_API_KEY HF_TOKEN SSH_AUTH_SOCK ACRYL_HOME DSH_HOME
cd /home/z370n/_testfield/t102-new-user/work
```

## 0. Box (sandbox, throwaway)

```text
box_create: name t102-night-0505, organization dysprosium, project Boxes, blend/blank
  id 05eca800-a738-4ae2-bdb7-24c342b0010b
  created_at 2026-12-18T04:05:41.680967+00:00, started_at 04:06:01.533+00:00, phase ready
box_engine_set: confirm true -> engine durable
box_model_key_get:
  in_use: organization
  organization_key: id aadd62cc-d63c-4be1-adfe-048440b95103, provider deepseek,
                    model deepseek-flash, hint 55d4, isDefault true
  url https://webboxes.ai/dashboard/webboxes/t102-night-0505
```

Box confirmation before deletion (saved as `mcp-box-get-before-delete.json`): `state: running`,
`phase: ready`, `ready: true`, `engine: durable`.

## 1. Fresh install

```text
$ node --version && npm --version && command -v brew || true
node v24.19.0, npm 11.17.0, brew: not-found

$ npm install --global --prefix /home/z370n/_testfield/t102-new-user/npm-global acryl@latest
added 1 package in 700ms

$ acryl --version
0.4.3

$ acryl --help | head -20
ACRYL: everything is a plugin. Build agentic apps.

ACRYL Control Center
  acryl                       in this terminal (same as acryl --tui)
  acryl --tui                 in this terminal: your apps, the Blends store, sharing, GitHub, the model key
  acryl --gui [--no-update]   in its own window (the installed app, else the Blend in ~/.acryl/control-center, brought to its newest release first)
  acryl --web [--no-update]   in your browser (the same Blend; the browser opens at its address)
  acryl --gui --update        update ACRYL Control Center: bring its copy in ~/.acryl/control-center to the newest release, then open it

Apps
  acryl apps                  list the apps on this computer
  acryl apps add <folder>     put an app folder in the list
```

`brew install acryl` could not be run on z370n because brew is not installed. It remains untested
by this proof.

## 2. Storing the model key, and bug 1

```text
$ printf '%s' "$DEEPSEEK_KEY" | acryl model set deepseek
Saved (sk-...c15d). Every app that acryl starts now gets it as DEEPSEEK_API_KEY.
DeepSeek key: set (sk-...c15d). Every app that acryl starts gets it.
OrcaRouter key: not set. Set it with: acryl model set orcarouter
Get an OrcaRouter key at https://www.orcarouter.ai/ref/ref_2bfa348e557d434a67c1 (a referral link: ACRYL earns a share of what you spend there, you pay nothing extra).
```

`$HOME/.acryl/model.json` was written mode 600. Starting the terminal agent in a tmux pseudo-terminal
(`tmux -L t102proof new-session -d -s tui -x 160 -y 45 .../bin/start-tui.sh`, where `start-tui.sh`
runs `exec acryl ade --tui` with the isolated HOME and no `DEEPSEEK_API_KEY`) showed:

```text
The ACRYL terminal agent 0.3.0 is a one-time download of about 450 MB into
/home/z370n/_testfield/t102-new-user/home/.acryl/runtime. Continue? [y/N]
```

Answered `y`:

```text
downloading the ACRYL terminal agent 0.3.0 (once, about 450 MB)
```

The TUI started with session `acryl-session-67117241-c257-403e-bf59-8ca4d12f7ff8`, model
`deepseek-official/deepseek-flash`. Sending `Remember the codeword LIGHTHOUSE. Reply with exactly: LIGHTHOUSE`
failed with:

```text
✖ MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"; store DEEPSEEK_API_KEY through the credentials service (the web Models page writes it), or export DEEPSEEK_API_KEY in the launching environment
```

So `acryl model set deepseek` reported success, but `acryl ade --tui` did not get the key. This is
bug 1 (launcher: the terminal agent was started without `appEnvironment()`).

## 3. Real terminal session with DeepSeek (tests' env-key path)

`start-tui.sh` was changed to export `DEEPSEEK_API_KEY` from a copy of the DeepSeek JSON in the
isolated home (mode 600), then `acryl ade --tui` was started again:

```text
TUI start, new session:
acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16
deepseek-official/deepseek-flash
/home/z370n/_testfield/t102-new-user/work
```

Prompt and reply in the TUI (see `t102-new-user-tui-turn1.png`):

```text
› Remember the codeword LIGHTHOUSE. Reply with exactly: LIGHTHOUSE
  LIGHTHOUSE
session acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16 · deepseek-official/deepseek-flash · idle · 18 events
```

Exited with `/exit`.

## 4. Bug 2: published session-move refuses real terminal sessions

With npm `acryl` 0.4.3 (which runs published `@acryldev/session-move@0.3.0`):

```text
$ acryl cloud list
sessions: /home/z370n/_testfield/t102-new-user/home/.acryl/.dsh/sessions
acryl-session-67117241-c257-403e-bf59-8ca4d12f7ff8  12.4 KB  "Remember the codeword LIGHTHOUSE. Reply"  cannot move: 1 x the event type "session/title-llm-request" has not been decided; 1 x the event type "assistant/attempt" has not been decided; 1 x the turn ended in error; only completed and stopped turns are carried
acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16  13.0 KB  "Codeword LIGHTHOUSE recall request"  cannot move: 1 x the event type "session/title-llm-request" has not been decided; 2 x the event type "session-log-deepseek/delivery-accepted" has not been decided
```

The failed first session was expected to be refused for its error turn, but the successful session
was also refused, making `acryl cloud send` impossible for a fresh terminal session.

Decoding the concatenated-zstd `session.v4.jsonl.zstd` showed the new event payloads:

- `session/title-llm-request` (seq 14): title-generation request (`titleProvider: session-title-first-prompt-llm`, route, system, messages)
- `session-log-deepseek/delivery-accepted` (seq 15, 16): `{sessionId, sessionFormatVersion: 4, throughSeq: 14}`
- `assistant/attempt` (failed session seq 15): failed model attempt stream (`finish.reason.kind: error`)

These are local bookkeeping, not model input, so they stay here like `session/title` and
`request/header`. Fix branch `fix/session-move-session-events` (commit `226145640`) adds them and
`session/end-seed` (bug 4 below) to `LEFT_HERE`, with a test covering all four. Package tests pass
(283 tests); typecheck passes.

To run the proof with the fix, the package was built and packed to
`/home/z370n/_testfield/t102-new-user/packs/acryldev-session-move-0.3.0.tgz` and pinned with the
documented override:

```bash
export ACRYL_CLOUD=file:/home/z370n/_testfield/t102-new-user/packs/acryldev-session-move-0.3.0.tgz
```

Note: the bare path `ACRYL_CLOUD=/.../file.tgz` failed with `sh: 1: .../file.tgz: Permission denied`;
`file:/.../file.tgz` works (rough edge 5). With the fixed tarball:

```text
$ acryl cloud list
sessions: /home/z370n/_testfield/t102-new-user/home/.acryl/.dsh/sessions
acryl-session-67117241-c257-403e-bf59-8ca4d12f7ff8  12.4 KB  "Remember the codeword LIGHTHOUSE. Reply"  cannot move: 1 x the turn ended in error; only completed and stopped turns are carried
acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16  13.0 KB  "Codeword LIGHTHOUSE recall request"  can move
```

## 5. Send the session to the box

The work folder was made a one-commit git repository so the project bundle path was exercised too:

```bash
cd /home/z370n/_testfield/t102-new-user/work
printf '# T102 new-user proof workspace\n\nCreated for the Continue in the cloud proof.\n' > README.md
git init -q
git config user.name "T102 Proof"
git config user.email "t102-proof@example.invalid"
git add README.md && git commit -qm "first commit"   # head 0449e1c

SESSION=acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16
BOX=05eca800-a738-4ae2-bdb7-24c342b0010b
acryl cloud send "$SESSION" --box "$BOX"
```

```text
sessions: /home/z370n/_testfield/t102-new-user/home/.acryl/.dsh/sessions
Moved session acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16 to box 05eca800-a738-4ae2-bdb7-24c342b0010b: 116.0 KB, imported yes, resumed no, tool calls not repeated 0.
Sent the project folder /home/z370n/_testfield/t102-new-user/work: commit 0449e1cbf213 on import/acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16.
Open it: https://webboxes.ai/dashboard/webboxes (box 05eca800-a738-4ae2-bdb7-24c342b0010b)
```

## 6. Message the box

```bash
acryl cloud message "$SESSION" "What was the codeword I asked you to remember? Reply with just the codeword." --box "$BOX"
```

```text
The box has the message (placed). Follow it: acryl cloud watch acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16 --box 05eca800-a738-4ae2-bdb7-24c342b0010b
```

## 7. Watch the box answer

```bash
timeout -s INT 60 acryl cloud watch "$SESSION" --box "$BOX"
```

```text
Watching acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16 in the box. Ctrl+C stops watching; the box keeps running.
presence [{"viewer":"anonymous-ccb36688","since":"2026-12-18T04:11:26.682Z","connections":1}]
entry #7 {"model":[{"role":"user","content":"Remember the codeword LIGHTHOUSE. Reply with exactly: LIGHTHOUSE","timestamp":1797567066695}],"kind":"pi.user","id":7,"conversationId":1}
entry #10 {"model":[{"role":"assistant","content":[{"type":"thinking","thinking":""},{"type":"text","text":"LIGHTHOUSE"}],"api":"faux:1797567066666:q0cv7st7ui","provider":"faux","model":"faux-1","usage":{"input":0,"output":3,"cacheRead":0,"cacheWrite":18,"totalTokens":21,"cost":{"input":0,"output":0,"cacheRead":0,"cacheWrite":0,"total":0}},"stopReason":"stop","timestamp":1797567066694,"thinkingLevel":"off"}... (64 more characters)
entry #11 {"kind":"chat.mention","data":{"author":"acryl","name":"ACRYL","kind":"person","text":"What was the codeword I asked you to remember? Reply with just the codeword."},"model":[{"role":"user","content":"ACRYL: What was the codeword I asked you to remember? Reply with just the codeword.","timestamp":1797567075656}],"id":11,"conversationId":1}
entry #14 {"model":[{"role":"system","content":"","toolsAdded":[{"name":"list_files","description":"List files and folders in the box’s workspace (the app’s own code and files, including folders such as notes/ or docs/), under a folder (default: the root). Skips .git and caches. Use this for “what files do you have”; the organization file area (file_list) is a different place.","parameters":{"type":"object"... (6959 more characters)
entry #15 {"model":[{"role":"assistant","content":[{"type":"text","text":"LIGHTHOUSE"}],"api":"openai-completions","provider":"deepseek","model":"deepseek-flash","usage":{"input":226,"output":5,"cacheRead":2048,"cacheWrite":0,"totalTokens":2279,"cost":{"input":0.0000678,"output":0.000006,"cacheRead":0.000012288,"cacheWrite":0,"total":0.00008608799999999999}},"stopReason":"stop","timestamp":1797567075680,"re... (177 more characters)
Stopped watching.
```

The box's new turn used the real DeepSeek org key (`provider: deepseek`, `model: deepseek-flash`)
and answered `LIGHTHOUSE`; the moved local turn replayed as `faux/faux-1` (converter replay marker)
and the chat input arrived as `chat.mention` `ACRYL: ...`. Screenshot:
`t102-new-user-cloud-watch.png`. The watch stayed open until the 60 s `timeout -s INT` sent SIGINT
and printed `Stopped watching.`.

## 8. Bring it back

```bash
acryl cloud back "$SESSION" --box "$BOX"
```

```text
sessions: /home/z370n/_testfield/t102-new-user/home/.acryl/.dsh/sessions
Took acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16 back: 1 new turn from the box added here (6 log lines).
The box's copy is saved at /home/z370n/_testfield/t102-new-user/home/.acryl/session-move/acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16/2026-12-18T04-12-31-202Z/acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16.released.sqlite
```

The local session file now has 29 lines / 9 zstd frames and 2 turns: seq 23 user
`ACRYL: What was the codeword I asked you to remember? Reply with just the codeword.`, seq 24
assistant `LIGHTHOUSE` (`provider: deepseek-official`, `model: deepseek-v4-flash`). It also gained
a `session/end-seed` event from DSH.

## 9. Continue locally, and bugs 3 and 4

```bash
# in tmux -L t102proof, start-tui.sh --resume acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16
```

The header showed the right session id and model, but the transcript was blank and the event count
was `0 events` (screenshot `t102-new-user-tui-resume-blank.png`). Sending a new prompt
`In one word, what is the codeword?` still produced `LIGHTHOUSE`, and the header changed to
`10 events` (screenshot `t102-new-user-tui-resumed-turn.png`): the context included the moved and
box turns, but the TUI did not replay the durable log on resume. This is bug 3.

Also, `acryl cloud list` after `back` refused the session again:

```text
acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16  21.5 KB  "Codeword LIGHTHOUSE recall request"  cannot move: 1 x the event type "session/end-seed" has not been decided
```

This is bug 4; adding `session/end-seed` to `LEFT_HERE` on the same session-move branch fixes it.
With the final packed tarball (`acryldev-session-move-0.3.0.tgz`, containing all four event types):

```text
acryl-session-67117241-c257-403e-bf59-8ca4d12f7ff8  12.4 KB  "Remember the codeword LIGHTHOUSE. Reply"  cannot move: 1 x the turn ended in error; only completed and stopped turns are carried
acryl-session-de6e2adc-c025-4e59-8ea2-2d4db4dd0f16  21.5 KB  "Codeword LIGHTHOUSE recall request"  can move
```

## 10. Cleanup

```text
box_delete: confirm true
{"deleted":"05eca800-a738-4ae2-bdb7-24c342b0010b","name":"t102-night-0505","next":"The box and its files are gone. boxes_list shows what is left."}

box_get after delete:
{"error":true,"data":"There is no such box within this token’s reach."}
```

On z370n: tmux server `-L t102proof` killed; no test processes matched
`t102-new-user|t102proof|acryl-session-move|acryl ade`; before deletion the secret files under the
testfield were the isolated `$HOME/.acryl/model.json`, the copied DeepSeek JSON and the WebBoxes
token file; `rm -rf /home/z370n/_testfield/t102-new-user` (all testfile contents) removed them;
`/home/z370n/_testfield` is empty; no matching processes after. Logs were copied to the local proof
workspace first and checked to contain neither's secret value.

## Bugs and rough edges

1. **Launcher never passed the stored model key to the terminal agent** (blocker for a new user).
   `acryl model set deepseek` saved `~/.acryl/model.json`, and `acryl new`/apps got
   `DEEPSEEK_API_KEY`, but `openTerminalAgent()` spawned the terminal runtime with inherited
   `process.env` only, so `acryl ade --tui` (and a bare `acryl <words>`) failed with
   `MISSING_CREDENTIAL`. Fixed on branch `fix/terminal-agent-model-key`, commit `adefec7ba`:
   `run()` takes an env and `openTerminalAgent()` passes `await appEnvironment()`; new test
   `distribution/acryl-npm-launcher/tests/terminal-env.test.mjs` uses a stand-in runtime and checks
   both `ade --tui` and bare words; all 70 launcher tests pass.
2. **Published `@acryldev/session-move@0.3.0` refused every real current terminal session.**
   `session/title-llm-request`, `session-log-deepseek/delivery-accepted` and `assistant/attempt`
   were undecided, so `acryl cloud list` said `cannot move` and `send` could not be used. Fixed on
   branch `fix/session-move-session-events`, commit `226145640`: they stay here and are counted;
   `plan.spec.ts` covers a real log containing all of them; 283 package tests and typecheck pass.
   Not published to npm yet, so this proof ran the packed tarball through `ACRYL_CLOUD=file:...`.
3. **`acryl ade --tui --resume <id>` showed a blank transcript (`0 events`)** after a durable
   session existed, including after `back`; the model still had the full context and a new turn
   worked. Fixed in `acryldev/acryl-terminal` branch `fix/tui-resume-replay`, commit `d00c61c`:
   `attachSession` seeds `TuiStore` from `bridge.events(id)` when resuming (fresh sessions stay
   empty); test `tests/tui/resume-replay.spec.ts`; full `acryl-cli` tests (422) and typecheck pass.
   The installed runtime 0.3.0 used in this proof still has the old behavior.
4. **After `acryl cloud back`, the session could not move again**: DSH added `session/end-seed`, and
   `acryl cloud list` refused it (`the event type "session/end-seed" has not been decided`). Fixed
   on `fix/session-move-session-events` (added to `LEFT_HERE`, same test); re-listed the session as
   `can move`.
5. **Rough edge, not fixed**: `ACRYL_CLOUD` documented/described as accepting a tarball fails when
   given a bare path (`sh: 1: /.../file.tgz: Permission denied`); `file:/.../file.tgz` works. The
   selector's forward test already uses the `file:` form.
6. **Observation, not fixed**: `acryl cloud send` prints
   `Open it: https://webboxes.ai/dashboard/webboxes (box <id>)` (the boxes page), not a per-box link;
   the box record's own `url` is `https://webboxes.ai/dashboard/webboxes/t102-night-0505`. Also the
   replayed first turn appears in `watch` as `provider: faux, model: faux-1`, while the new box turn
   shows the real `deepseek/deepseek-flash`; expected from the converter's replay model, noted as a
   watcher readability rough edge.
7. **Environment**: `brew` is not installed on z370n, so `brew install acryl` was not exercised.

## Screenshots

- `t102-new-user-tui-turn1.png` - first real terminal-agent turn (DeepSeek reply `LIGHTHOUSE`, 18 events)
- `t102-new-user-tui-resume-blank.png` - resumed session after `back`: correct id, blank transcript, `0 events`
- `t102-new-user-tui-resumed-turn.png` - new local prompt after `back` answers `LIGHTHOUSE`, `10 events`
- `t102-new-user-cloud-watch.png` - `acryl cloud watch` output with box answer `LIGHTHOUSE`
