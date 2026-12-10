# @acryldev/agent-sessions

ACRYL agent sessions on [`@acryldev/durable`](../durable): a durable chat survives a kill (`kill -9`, a crash, a deploy) and resumes at its last stored
step, and does not repeat a tool that had run. Step 1 of specs/001 T102 (the move to a box and back is step 2). Private, off by default.

## What it does

`enabled: true` mounts `durable` and `durable-models` as child plugins. Files go to `<app home>/durable/<id>.sqlite` (the home comes from the app
instance only); the model key comes from `DEEPSEEK_API_KEY`, read when a request is made and never written to a session file. The routes below
`/api/acryl-agent-sessions` are durable's session server (`POST /sessions/<id>/submit`, `GET /sessions/<id>/watch`, ...) behind the app's own page.

## Tools: reading only, for now

The app's DSH tools reach the session through `dshToolsPort`. A call runs with no agent, so DSH refuses everything its policy would ask a person about.
That is not a limit by itself (a deployment whose default asks nothing would let it write), so the port also offers and runs only `allowTools`
(default `read`, `read_image`, `glob`, `grep`). A writing tool in `allowTools` is the app's explicit decision. A durable chat that can edit files needs the
person's permission mode and an approval prompt carried into it; that design is in
[specs/001 design-t102-durable-sessions.md](../../specs/001-acryl-refactor-improvements-and-tech-debt/design-t102-durable-sessions.md).

## Test

`pnpm run test`: the tool port on DSH's real registry, the route, the Loader activation and disposal, and
`tests/kill-resume.spec.ts`: a Host process with real DSH tools is killed with SIGKILL in the middle of a tool call and a second process resumes
by itself, with each effect once and the model told the tool was interrupted.
