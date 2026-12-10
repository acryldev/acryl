# @acryldev/durable

Durable agent sessions. A conversation, its tool calls, tasks and documents are committed to SQLite before they are shown or
acted on, so a process killed in the middle of a run (a deploy, a crash, `kill -9`) reopens, resumes at the last stored step, and
does not repeat a side effect that had finished. A port of [pi-durable](https://github.com/earendil-works/pi/tree/main/packages/durable)
1.8.0 (MIT); see [NOTICE.md](NOTICE.md) for what came from where and what changed.

It is the engine of webboxesai spec 030 (durable boxes and shared sessions). The package holds the engine, the Cordis plugin shell
and the session server (`@acryldev/durable/plugin`, below). Platform projection and wake plumbing are not here yet.

## Use

```ts
import { createRegistry, defineExtension, defineTool, Harness } from "@acryldev/durable";
import { BACKGROUND_CONTEXT } from "@acryldev/durable/context";
import { createModels, deepseekProvider } from "@acryldev/durable/models";
import { obj, str } from "@acryldev/durable/schema";
import { openNodeSqliteStorage } from "@acryldev/durable/storage/sqlite/node";

const models = createModels();
models.setProvider(deepseekProvider()); // DEEPSEEK_API_KEY; api.deepseek.com/v1, model deepseek-v4-flash
const registry = createRegistry();
registry.install(defineExtension({ name: "notes", tools: [defineTool({ name: "write_note", description: "...", parameters: obj({ text: str() }), execute: async (a) => ({ output: [{ type: "text", text: "ok" }] }) })] }));

const harness = await Harness.open(await openNodeSqliteStorage("session.sqlite"), { models, registry }, BACKGROUND_CONTEXT);
const root = await harness.root(BACKGROUND_CONTEXT, { agent: { model: { provider: "deepseek", modelId: "deepseek-v4-flash" } } });
harness.resume(); // after a restart: continue what was running
const submission = await root.submit({ type: "input", requestId: "job-1", content: "..." }, BACKGROUND_CONTEXT); // same requestId = same input
await submission.wait(BACKGROUND_CONTEXT);
```

A tool that changes something is, by default, not run again after a kill; the model is told it "was interrupted and may have
partially run". Declare `replay: "safe"` for a tool that can be repeated. Tools must honor `exec.signal`.

Any OpenAI-compatible endpoint: `openaiCompatibleProvider({ id, baseUrl, apiKey, models })`. The `faux` provider scripts a model for tests.

## As a Cordis plugin, with a session server

```ts
import { durable, durableModels } from "@acryldev/durable/plugin";

root.plugin(durableModels, { apiKey: process.env.DEEPSEEK_API_KEY }); // provides `durableModels`; replaceable
root.plugin(durable, { dir: "<home>/sessions", server: { port: 7070 } }); // PENDING until `durableModels` exists
```

Tools come from the Cordis service named by the `tools` option (default `tools`), which must offer `list()` and `call()`. A host whose own
`tools` has another shape (DSH's registry has `schemas()` and `execute()`) provides a bridge under another name and sets `tools: "<name>"`; a service
that is not a tool port is refused with a warning and the conversation runs with no tools.

`ctx.durable.sessions` opens one Harness per session id (`<dir>/<id>.sqlite`), bridges the app's `ctx.tools` into the engine (a
tool is not run again after a kill unless listed in `replaySafe`), and closes everything in one disposer. With `server`, it serves
HTTP and server-sent events: `POST /sessions/:id/submit` (`requestId` makes it idempotent; `whenBusy` queue, steer or reject; a
`sender`), `GET /sessions/:id/watch` (committed entries from `?after=` or `Last-Event-ID`, and presence), `GET /sessions/:id/inbox`,
`POST /sessions/:id/abort` (the actor is committed first), `GET /sessions/:id/entries`, `GET /sessions/:id`. One process writes a
session file: a second writer is refused (`WriterLocked`), readers are allowed. Design: [docs/plugin-design.md](docs/plugin-design.md).

## Limits to know

- One process owns a session file. The plugin takes a writer lock (an exclusive SQLite transaction on `<session>.sqlite.lock`,
  released by the operating system when the process ends) and refuses a second writer. A `readOnly` Harness does not see later
  commits: watch through the writer's session server.
- SQLite is WAL with `synchronous = NORMAL`: a process crash loses nothing; a power loss may lose the newest commit.
- Needs Node `^22.19.0 || >=24` (`node:sqlite`).

## Test

`pnpm run test` runs the ported suites twice (the second with `PI_DURABLE_DOCUMENT_RETENTION_MS=0`, as upstream) and
`scripts/kill-resume-proof.mjs`: a scripted model and no network, a real `kill -9` in the middle of a tool call, a second process
that resumes. `pnpm run check` also builds and typechecks.
