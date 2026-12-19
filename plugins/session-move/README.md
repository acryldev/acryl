# @acryldev/session-move

Moving an ACRYL agent session to a box and back (specs/001 T102, decision D1c in
[design-t102-durable-sessions.md](../../specs/001-acryl-refactor-improvements-and-tech-debt/design-t102-durable-sessions.md)).
The DSH chat stays the chat, with its approvals and permission mode; a session takes the box's format only when it moves. Private.

## What is here (slice 1: the converter)

- `parseDshLog(text)`: a DSH session log (format version 4) as events. Reads the shape only; imports nothing from DSH.
- `planMove(log)`: decides what moves. Either the conversation as turns (what the person said, what the model said and called, what each tool
  returned, in order) with a count of what stays in the local log (settings, titles, request headers, approvals), or **every reason it cannot**.
  Nothing is dropped silently. Refused until each case is decided: attachments (image or file blocks), compaction, subagents and their
  workflows, programmatic tool calls, goals and plan mode, commands the person ran, a message sent while the agent was working, a turn that is
  open, a tool call with no result, a turn that stops right after tool results, a turn that ended in an error, and any event type nobody has
  decided about.
- `writeDurableSession(plan, { file, model })`: the plan as a durable session file, written **through `@acryldev/durable`'s own API**: the
  recorded conversation is replayed into a fresh session by a scripted model and by tools that answer with the recorded results, so the engine
  writes every row itself. The file passes the box's own import check (`tests/box-session-move.mjs` is a copy of it) and has exactly the schema of
  any session of this engine. Timestamps in the file are the move's, and usage is zero; the local log keeps both.
- `readDurableTurns(file)`: a durable session file as turns again, read through the engine's API, read only.
- `appendTurnsToDshLog(log, turns, { model })`: the way back. The turns a box added, as lines for the DSH log in the types and keys DSH writes. The
  old lines are returned byte for byte as they were; only lines are added. (Writing them to the log file is the persistence backend's job: the
  next slice.)

Also:

- **Stopped mid-work moves.** A call without a result, or whose result is DSH's abort error (`ABORTED` / `ABORTED_BEFORE_DISPATCH`, which
  closing a live chat writes for the running call), gets the result DSH itself writes when it reopens a session (`OUTCOME_UNKNOWN_TEXT`, or
  `NOT_STARTED_TEXT`), counted in `synthesizedResults`; a log ending in tool results moves as it is; a log cut off inside a turn moves as an
  interrupted turn. Such a turn ends the replay stopped (nothing in the box runs by itself) and the plan suggests `CONTINUE_TEXT`, for the person
  to see and edit before it is sent. (DSH never stores a finished step with a call unanswered, so an unanswered call means the log was cut off.)
- Commands the person ran (`/permission`, ...) stay here, counted by name.
- What DSH injects into every request (`agent-instructions`, `runtime-context`, `skill-catalog`, `time-context`, `tmux-context` user messages) stays here; the box makes its own context.
- `readDshSessionText(folder)`: the highest generation of a DSH session folder, plain or as concatenated Zstandard frames (cut apart by their
  headers, each verified by the decoder). Older generations are refused by name.
- `appendTurnsToDshSession(persistence, id, turns)`: the way back, through DSH's own persistence (DSH's admission checks every row; a session open
  in a window is refused by DSH's single-writer ownership).
- `stripKeys(plan)`: keys never travel. Every text in the copy that is sent is scanned with the box's shapes; each find is named (what, where, never
  the text) and replaced; the local session is not changed.
- `prepareMoveToBox(persistence, id, { workDir, model })`: owns the session through DSH (refused while it is open elsewhere), plans, strips keys,
  writes the durable file and snapshots it with `VACUUM INTO`; returns the file, its size and sha256, the findings and the continue message.
  A snapshot over 50 MB is refused (`A session is at most 50 MB.`) and removed; `sessionWithinLimit(bytes)` and `MAX_SESSION_BYTES` carry that bound.
- `inspectMoveToBox(persistence, id)`: the read-only preflight (open for read, plan, strip keys); takes no writer lock and writes no files.
- `sendWorkspaceForMove(target, { thread, file, project?, cwd? })`: bundles and sends the project folder, returning `none`, `skipped`, `sent` or `failed`,
  so the CLI and the app report the same words.
- `readWebBoxesToken`, `saveWebBoxesToken`, `webBoxesTokenFile`, `readBase`, `redactToken`: the shared token file (`WEBBOXES_TOKEN`, else
  `<home>/.secure-storage/webboxes/token`), owner-only atomic save, server address validation, and redaction; `DEFAULT_BASE`, `TOKEN_URL`,
  `DEFAULT_BOX_MODEL`, `DEFAULT_BACK_MODEL` hold the constants both callers use.
- `keyRemovalText(findings)`, `KEY_REMOVAL_PROMPT`, `threadProblem(id)`, `CONTINUE_TEXT`: the exact wording for the key question, a bad thread name
  and the continue message.
- `checkNewerCopy(target, folder)`, `hasUnmergedRelease`, `mergedCopies`, `rememberMerged`, `sessionMoveFolder`, `newerCopyMessage`: the released-copy
  check both the CLI and the app use, the merged-copy ledger, and the message when the box released a newer copy than this computer has merged.
- `scripts/refusal-report.ts <root>...`: counts only, no content: how many session folders move, and why the rest are refused.

## The command: `acryl cloud`

`acryl-session-move` (`src/cli.ts`, the bin `lib/bin.js`; `acryl cloud ...` runs it through npm) moves a session from a terminal, as a thin layer over the functions above:
`list`, `send <session-id> --box <box-id> [--project <folder>] [--model provider/modelId] [--yes-remove-keys] [--force]`, `message <session-id> "<text>"`, `watch`, `resume`, `back [--file <downloaded.sqlite>]`. `--help` says the rest.

- The sessions folder is `--sessions <dir>`, else `$DSH_HOME/sessions`, else `<ACRYL home>/.dsh/sessions` (the ACRYL home from `@acryldev/instance/home`). The one used is printed.
- The token is `WEBBOXES_TOKEN`, else the file `<home>/.secure-storage/webboxes/token`. It is only the `Authorization: Bearer` header; every printed line is redacted of it. The server is `WEBBOXES_URL` (default `https://webboxes.ai`, https only except for this computer).
- `send` needs a write token and first checks the setup through WebBoxes' existing MCP route (`whoami`, `box_get`, `box_model_key_get`): the token is accepted and may write, the box exists and this token reaches it, the box is on the durable agent, and it has a model key; each refusal is one plain sentence naming the page or command to fix. Only then does it prepare and upload the session, and it says what keys were found and where (never the text); on a terminal it asks, otherwise it needs `--yes-remove-keys`. Before uploading, it also reads the box engine's readable schema and document versions from `{ "engine": { "documents": ..., "schema": ... } }` at `GET /api/webboxes/<box>/sessions/engine` when that route exists: it refuses with one sentence to update the box if any local document kind is newer or the schema differs, and skips silently when the route answers 404, `{ "engine": null }`, or an unreadable body; the import's `newer_session` refusal becomes the same sentence. A later `box_get` field returning the engine's document versions would let the preflight run this check with the other setup reads. The token is never printed. `watch` needs only a read token.
- `message` starts the session's next turn in the box and returns; the same `--message-id` never runs twice. Refused while another turn runs.
- `back` keeps the box's copy in `<ACRYL home>/session-move/<session-id>/<time>/`. `back --file <path>` takes in the copy the box page downloaded instead of asking the box to release it again: it checks the file's sha256 (and size, when the platform reports it) against the lease at `GET /api/webboxes/<box>/sessions/<thread>`, saves it the same way, merges its turns, and remembers the sha256 in `<ACRYL home>/session-move/<session-id>/merged.json`.
- `send` reads that lease first: when the box released a copy (`owner: local`, `releasedSha256`) whose sha256 is not among the merged copies, it refuses and says to run `back --file` first (or send anyway with `--force`).

## The command: `acryl attach`

`acryl attach` runs your own coding agent in your terminal and tells a webboxes.ai box that it is there. The people in the box see a chip such as
"Alex · Claude Code · working" next to your name. The agent stays yours: your login, your subscription, your computer. If you want, you can also
let people with enough access read the session, read-only. When the agent exits, it is detached.

```
acryl attach --box <box-id> [--agent claude|codex|pi|<command>] [--share session [--share-results]] [-- <agent options>]
```

(`acryl attach` is the same as `acryl cloud attach` and `acryl-session-move attach`. The token and server are the ones of `acryl cloud`, see above. For level 1 a token that can read is enough.)

| Flag | What it does |
| --- | --- |
| `--box <box-id>` | Required. The box to attach to (its id from webboxes.ai). |
| `--agent <name>` | The agent to run. `claude` (the default), `codex` or `pi`, or any command. Only Claude Code reports what it is doing; the others show as "attached". |
| `--share session` | Claude Code only. Also show the session to the box, read-only (see "Share levels" below). The only value is `session`. |
| `--share-results` | With `--share session`: also share what each tool printed. Without `--share session` it is refused. |
| `-- <agent options>` | Everything after `--` goes to the agent as it is. |

Examples:

```
acryl attach --box 4f2c9a                              # Claude Code, the box sees that it is attached and its status
acryl attach --box 4f2c9a --share session              # also let people with Prompt access read the session
acryl attach --box 4f2c9a --share session --share-results   # and the output of the tools
acryl attach --box 4f2c9a --agent codex                # another agent: shown as "attached", no status
acryl attach --box 4f2c9a -- --model opus              # options for the agent come after --
```

With `--agent codex` or `pi`, `--share session` is accepted but nothing is shared, because only Claude Code gives the command what it needs.

### How it works

- Every 15 seconds the command asks the box (through webboxes.ai, with your token) to show the agent. The box drops the agent about 40 seconds after
  the last ask, and at once when the agent exits or you press Ctrl+C (Ctrl+C goes to the agent; attach stays until it exits).
- For Claude Code, attach starts it with hooks (`--settings`). They report "working", "waiting for you" and "idle" to a small listener on
  `127.0.0.1` of your computer, which accepts only a random secret made for this run. The secret is in the environment, not in the settings.
- Each ask carries a random tab id, the agent's name and its status. At level 1 that is all the box gets.

### Share levels

| | Level 1 (no `--share`) | Level 2 (`--share session`) |
| --- | --- | --- |
| The box's people see | the chip: your name, the agent, its status | the chip, and **View session** for those who may |
| The session | never leaves your computer | what you ask, what the agent answers, one line per tool call, and its "waiting" notices; tool output only with `--share-results` |

Who sees what at level 2 depends on the access level the other person has in the box:

- **Prompt access or more** (and you): the editor bar shows **View session** beside the agent's chip. It opens a read-only panel next to the editor, refreshed every 3 seconds.
- **Watch access**: there is no button. The bar says "session shared, Prompt access needed". The box refuses the session to them.

Nobody can type into your agent from the box. The panel only reads.

### What is sent, and what never is

At level 2, the hooks hand over these turns, and only these:

- your prompt;
- one line per tool call: the tool name and its first line of work (the command, file, path, pattern, URL or description), for example `Bash: npm test`;
- the agent's last answer at the end of each turn (its text only, never its hidden reasoning);
- the notice the agent shows when it needs you;
- the tool's output, only with `--share-results`.

Each text is cut to 4000 characters. Turns go to the box at most once every 5 seconds, 50 at a time; the last ones are sent just before the agent is detached.

- **Secrets are shown as `[hidden]`.** The box hides secrets in known shapes (keys, tokens) before anyone reads the session. It cannot know
  about anything else: what you paste, such as a password in plain words, is shared. The command prints this warning when you start.
- **Nothing is kept on disk.** The box holds the newest 200 turns of a session (512 KiB at most) in memory, for you and for people with Prompt access
  or more. It drops them when the agent leaves.
- Your token is only the `Authorization` header to webboxes.ai, and the command hides it from every line it prints.
- Never sent: the agent's reasoning, and at level 1 any part of the conversation.

### Messages and refusals

The command prints these lines. The agent keeps running in all of them, except where the line says otherwise.

| Line | What it means |
| --- | --- |
| `attach: <agent> is attached to box <id>. The team sees that it is attached and what it is doing, never its conversation.` | Level 1 works. |
| `attach: <agent> is attached to box <id> and shares its session: ...` | Level 2 works. The line lists what people see and says that secrets in known shapes are hidden. |
| `attach: the box refused <agent>: <sentence>` | The box said no, and the sentence after the colon is the box's own reason, word for word. Read it. For example: the box is not yours, or "This box requires the session of your agent to be shown ... attach with --share session." (the box wants level 2, so add `--share session`). It is printed once; the command keeps asking every 15 seconds. |
| `attach: the box did not take the heartbeat (HTTP <n>); <agent> keeps running, retrying` | A refusal with no sentence (any status). Check the box id and your token. |
| `attach: the box cannot be reached; <agent> keeps running, retrying` | The network or webboxes.ai is down. When it is back: `attach: the box sees <agent> again`. |
| `attach: this box is too old to show a session; it shows only that <agent> is attached` | You asked for `--share session`, but the box's editor is older than sessions. The command falls back to level 1 and shares nothing. |
| `attach: <agent> is detached from box <id>` | The agent exited and the box was told. |

Mistakes on the command line stop it before the agent starts (exit code 2): `--box <box-id> is needed`, `--share takes one value: session`,
`--share-results needs --share session`. With no token, it says where to make one (`WEBBOXES_TOKEN` or the token file). `WEBBOXES_URL` must be https.

## Tests

`pnpm run test`: 51 recorded DSH logs copied from the pinned harness (`tests/fixtures/dsh-v4`): 30 are plain chats and round-trip through a
real durable file and through the box's check; the 21 others are refused with a reason each. Plus hand-written logs for each refusal. `tests/cli.spec.ts` runs the CLI against a local fake box (the box's own import check applied to what it receives).
