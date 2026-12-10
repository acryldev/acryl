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

## Tests

`pnpm run test`: 51 recorded DSH logs copied from the pinned harness (`tests/fixtures/dsh-v4`): 30 are plain chats and round-trip through a
real durable file and through the box's check; the 21 others are refused with a reason each. Plus hand-written logs for each refusal.
