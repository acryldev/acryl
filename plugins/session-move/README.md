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

- **Stopped mid-work moves.** A call without a result gets the result DSH itself writes when it reopens a session (`OUTCOME_UNKNOWN_TEXT`, or
  `NOT_STARTED_TEXT`), counted in `synthesizedResults`; a log ending in tool results moves as it is; a log cut off inside a turn moves as an
  interrupted turn. Such a turn ends the replay stopped (nothing in the box runs by itself) and the plan suggests `CONTINUE_TEXT`, for the person
  to see and edit before it is sent. (DSH never stores a finished step with a call unanswered, so an unanswered call means the log was cut off.)
- Commands the person ran (`/permission`, ...) stay here, counted by name.
- `readDshSessionText(folder)`: the highest generation of a DSH session folder, plain or as concatenated Zstandard frames (cut apart by their
  headers, each verified by the decoder). Older generations are refused by name.
- `appendTurnsToDshSession(persistence, id, turns)`: the way back, through DSH's own persistence (DSH's admission checks every row; a session open
  in a window is refused by DSH's single-writer ownership).
- `stripKeys(plan)`: keys never travel. Every text in the copy that is sent is scanned with the box's shapes; each find is named (what, where, never
  the text) and replaced; the local session is not changed.
- `prepareMoveToBox(persistence, id, { workDir, model })`: owns the session through DSH (refused while it is open elsewhere), plans, strips keys,
  writes the durable file and snapshots it with `VACUUM INTO`; returns the file, its size and sha256, the findings and the continue message.
- `scripts/refusal-report.ts <root>...`: counts only, no content: how many session folders move, and why the rest are refused.

## The command: `acryl cloud`

`acryl-session-move` (`src/cli.ts`, the bin `lib/bin.js`; `acryl cloud ...` runs it through npm) moves a session from a terminal, as a thin layer over the functions above:
`list`, `send <session-id> --box <box-id> [--project <folder>] [--model provider/modelId] [--yes-remove-keys]`, `message <session-id> "<text>"`, `watch`, `resume`, `back`. `--help` says the rest.

- The sessions folder is `--sessions <dir>`, else `$DSH_HOME/sessions`, else `<ACRYL home>/.dsh/sessions` (the ACRYL home from `@acryldev/instance/home`). The one used is printed.
- The token is `WEBBOXES_TOKEN`, else the file `<home>/.secure-storage/webboxes/token`. It is only the `Authorization: Bearer` header; every printed line is redacted of it. The server is `WEBBOXES_URL` (default `https://webboxes.ai`, https only except for this computer).
- `send` needs a write token and says what keys were found and where (never the text); on a terminal it asks, otherwise it needs `--yes-remove-keys`. `watch` needs only a read token.
- `message` starts the session's next turn in the box and returns; the same `--message-id` never runs twice. Refused while another turn runs.
- `back` keeps the box's copy in `<ACRYL home>/session-move/<session-id>/<time>/`.

## Tests

`pnpm run test`: 51 recorded DSH logs copied from the pinned harness (`tests/fixtures/dsh-v4`): 30 are plain chats and round-trip through a
real durable file and through the box's check; the 21 others are refused with a reason each. Plus hand-written logs for each refusal. `tests/cli.spec.ts` runs the CLI against a local fake box (the box's own import check applied to what it receives).
