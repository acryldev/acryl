# The durable plugin and its session server: Cordis mini-design

Spec: webboxesai 030 (durable boxes and shared sessions), "Port as concrete pieces" 6 and 7. Entry: `@acryldev/durable/plugin`.
Code: `src/plugin/` (`config.ts`, `lock.ts`, `tools.ts`, `sessions.ts`, `server.ts`, `index.ts`). Tests: `test/plugin/`.

## Where it lives (layering)

An entry of the same package, not a sibling package. The shell needs no workspace package (Cordis is a type-only import,
optional peer), so `@acryldev/durable` still depends on no other workspace package and `scripts/dependency-direction.mjs` has
nothing new to judge. The engine's other entries (`.`, `/models`, `/storage/sqlite/node`, ...) do not import `plugin/`, so a
consumer of the engine alone never loads Cordis or node:http. A sibling package would only add a lockfile importer, a
`plugins/` folder and a name for no boundary the graph needs.

## 1. Capability and plugin boundary

One capability: "durable agent sessions of this app, and a way for several clients to drive them". It has its own lifecycle (it
owns files, writer locks and a listener), its own configuration (folder, model, server) and needs to be replaceable on its own.
Two plugins, because the model layer is independently replaceable:

| Plugin | Row id | Provides | Requires |
|---|---|---|---|
| `durable` | `@acryldev/durable` (the package name) | `durable` | `durableModels` (hard) |
| `durableModels` | `durable-models` | `durableModels` | nothing |

`durable-models` is the one named exception to "row id = package name": it names a capability slot, not a package, because any
package may fill it (DeepSeek here; an OpenAI-compatible or a vault-backed provider later) and `durable` reactivates on the
replacement. Function (object) plugins, no `Service` subclass: `durable` provides one plain object, `{ sessions, fetch, address }`.
`sessions` is `Durable` (a Cordis-free class, unit-testable), so the engine logic is not tied to a fiber.

## 2. Provides and consumes

- Provides `ctx.durable`: `sessions` (`open`, `submit`, `abort`, `entries`, `inbox`, `status`, `presence`, `watch`, `close`), `fetch(Request)`
  (the session server as a Web handler, for a host that serves it itself: a router mount, an in-process test), `address`.
- Hard `inject: ['durableModels']`: the engine's `Models`. Missing: the fiber is PENDING and nothing is opened or listening.
- Optional, read at each submit with `ctx.get(config.tools)` (default `tools`; a service without `list()` and `call()` is refused with a warning): the app's tool registry (`list()`, `call(name, input, { signal })`). An
  app with no registry still holds conversations; a tool registered later is offered to the next input without reopening
  anything (the bridge republishes its one engine extension, `app-tools`, which every open Harness reads at each use).
- Events: none emitted. Durable facts: everything the engine commits (inputs, entries, tool calls and results, tasks), plus two entry
  kinds ours: `chat.mention` (an input, `data.author`/`name`/`kind`/`text` name the sender) and `app.stopped` (`data.by`).
  Presence is not durable.

## 3. Effects and disposal

One `ctx.effect()` owns every resource, so the order is ours (the guide: ordered teardown stays in one disposer):

1. stop listening and end every connection (a closed connection aborts its request signal; each SSE stream unsubscribes and clears its keep-alive timer);
2. `Durable.close()`: end every watcher, stop each session's watch, `harness.close()` (waits out its commits), release the writer lock.

Resources by owner: the listener (`listen`), per-session `Harness` + storage + lock + watch (`Durable`), per-stream timer
(`watch` in `server.ts`, cleared by `finish`). A provider swap disposes the fiber through this same disposer, then reactivates it.
Cancellation: the tool's `context.abortSignal` is passed to the app's tool as `signal`; `abort` waits for the run to settle, so a
tool that ignores the signal delays it (spike: 1.35-1.53 s). Quiescence: after the disposer there is no timer, socket or open
SQLite handle (tested).

## 4. Configuration and composition

Validated by a Standard Schema `Config` written over plain types (no schema library): `dir` (required), `tools` (service name, default `tools`), `model` (default
`{ provider: 'deepseek', modelId: 'deepseek-v4-flash' }`), `instructions`, `replaySafe` (tool names), `maxRetries` (default 3, spec FR-002),
`server` (`host` default `127.0.0.1`, `port` 0 = free, `token`, `keepAliveMs`). `durable-models`: `apiKey`, `baseUrl`; the key falls back to
`DEEPSEEK_API_KEY`, read at request time, and is never written to a session file (tested: the key reaches the endpoint, no
session file contains it). Scopes: one `durable` per `dir`; the same folder in two processes is refused by the writer lock.

Replay safety: a bridged tool is NOT replay-safe by default. It is replay-safe when its name is in `replaySafe` or when its
`list()` entry says `replay: 'safe'`. Interrupted and not replay-safe: not run again, the model is told it "was interrupted and
may have partially run".

## 5. Events and durability

The session server needs no new event system. Dispatch is the engine's `root.watch()`: each commit calls the listener; the
listener wakes a per-subscriber pump, which reads committed entries past that subscriber's cursor from storage and sends them.
The pump is serialized per subscriber and folds commits that land while it reads (a flag, not a queue), so a slow client
never blocks a commit and never misses an entry. Entries are sent only after they are committed. The cursor is the entry id
(SSE `id:` / `Last-Event-ID` / `?after=`), so a reconnecting client resumes exactly.

Idempotency is the engine's: `requestId` is the submission's identity (same id, same submission, in any process lifetime).
Abort records the actor first (`app.stopped`, a passive write that lands at once even mid-run), then `root.abort()`.

### One writer

pi-durable has no cross-process lock. The lock is an exclusive SQLite transaction held open on `<session>.sqlite.lock`, so the
operating system owns it: it goes away with the process (exit, crash, `kill -9`), so there is no stale lock file to judge, and a
second opener in another process or in this one gets `WriterLocked` (HTTP 409 `writer_locked`, with the holder's pid from a note
beside the lock). Readers never take it: a `readOnly` Harness over the session file opens beside the writer.

### HTTP and SSE

`POST /sessions/:id/submit`, `GET /sessions/:id/watch`, `GET /sessions/:id/inbox`, `POST /sessions/:id/abort`,
`GET /sessions/:id/entries`, `GET /sessions/:id`. Plain `node:http` plus a Web `(Request) => Response` handler. The router
(`ctx.router.route`) is the repo's seam for plugin-owned routes, but it needs an `Acryl` app and this server is the box's own
agent port, not an app route, so it is not mounted there; `ctx.durable.fetch` is what a router mount would wrap. Identity
(`sender`, `actor`, `?viewer=`) is asserted by the caller: the box's gateway authenticates people and agents, `token` only
keeps anything else off the port.

## 6. Verification

`test/plugin/loader.test.ts`: real Loader activation (PENDING without `durableModels`, ACTIVE when it appears), provider
replacement (unload, reactivate, session survives, no second listener), disposal (listener refused, locks free, no leaked timer or
socket), repeated mount and unmount, invalid config, tool bridge incl. a tool added later, the key never in a session file.
`test/plugin/server.test.ts`: idempotent submit, queue order with senders and inbox, `reject`, watch from a cursor within 1 s
with presence and `Last-Event-ID`, abort with actor, token and bad requests, the writer lock (same process, other process,
readers allowed, 409 over HTTP, a killed holder frees it). `test/plugin/kill-resume.test.ts`: two real box processes through
the server, `kill -9` in the middle of a tool call, the second resumes by itself.

## Known limits (for the next pieces)

- `resumeAll` opens every session file at start (a marked shortcut); open only sessions with live work when a box holds hundreds.
- Presence and watch fan-out are in the one writer process, as the spike concluded; a second process can only poll `entries`.
- The `wake` value is reported by `GET /sessions/:id` for piece 9 (`onWake`, `wake_at`, `busy`); nothing arms a timer on it yet.
- The platform projection (piece 8) can attach with `harness.observeConversation` through `ctx.durable.sessions` later; not built.
