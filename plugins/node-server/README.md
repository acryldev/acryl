# @acryldev/node-server

The framework's standalone HTTP adapter (spec 046, ported in spec 047), the standalone counterpart of the Host adapter. One `node:http`
server, built by the adapter in `src/adapter/`, that hands every request to `ctx.router.fetch`, with the socket's peer address and local
port as connection facts. Use it in an app that runs
without the ACRYL Host. Inside the Host, `@acryldev/router-http` mounts prefixes on the Host's own web server instead: one adapter per runtime.

```ts
import * as router from '@acryldev/router'
import { Acryl } from '@acryldev/router'
import * as nodeServer from '@acryldev/node-server'

const root = new Context()
root.plugin(router)
root.plugin(nodeServer, { port: 3000, hostname: '127.0.0.1', scan: 20 })
// a plugin mounts an Acryl: ctx.router.route('/', new Acryl().get('/hello', c => c.text('hello')))
// root.nodeServer.url is where it is served
```

- Config: `hostname` (default `127.0.0.1`, loopback), `port` (default 0, the system chooses), `scan` (default 20: when `port` is taken the next free port is tried, up to `scan` times).
- Service `ctx.nodeServer`: `url`, `port`, `hostname`. The plugin finishes loading once it listens, so dependents can rely on `url`; a bind failure fails the plugin.
- A plugin that asks `ctx.inject(['routerHttp'], ...)` for a mount simply never gets that callback here, because this adapter serves the whole router.
- Disposal ends open streams, closes every connection and returns once the port is free.
- `serveStatic({ root })` serves files from disk (ranges, precompressed `.br`/`.zst`/`.gz` variants, `onFound`/`onNotFound`); use it as
  middleware in a mounted `Acryl`. A client that goes away aborts `c.req.raw.signal`.
- The platform's global `Request` and `Response` are left alone.

## Who is attached, and the watch level (WebBoxes spec 039)

Behind a gate that says who people are (a box hosted by WebBoxes), every request and WebSocket upgrade arrives with `x-webbox-person` (an account id), `x-webbox-name`
(base64url) and `x-webbox-level` (1 watch, 2 prompt, 3 deploy, 4 admin); the gate drops any such header the client sent. The server reads them once, before any gate,
raw route or the router: `currentPerson()` (from `@acryldev/node-server`) is the person of the request being served, in a route, a tool or a stream.

- **Watch (level 1) changes nothing.** A request that is not a GET, HEAD or OPTIONS is refused with a 403 `watch_only` and a message, unless the last path segment is a read verb of the
  Host's remote calls (`/api/session/list`, ...: `READ_VERBS` in `src/person.ts`); a call the list has not met fails closed. A few GETs act and are refused too (`GET_THAT_ACTS`:
  `git/remote?fetch=1` runs `git fetch`, `*.open`, `*.host`, `token/new`, `snapshot/capture`); every other GET reads. The page driver's channel is refused whatever the method.
- **Sockets fail closed at the watch level.** Only `/api/remote.mux` (the gateway's live feeds) and `/api/state/ws` (key subscriptions) may be opened, by exact path. The terminal's socket
  (`/api/acryl-workspace/pty/stream`, keystrokes up), the agent panel's `run/ws` (it starts a run), the door's channel and any socket an app of its own opens are refused with a 403.
- **No `x-webbox-level` means no gate**: a laptop or a server of its own. Nothing is limited and `currentPerson()` is undefined, as before.
- `GET /__webbox/levels` answers 204 with `x-webbox-levels: 1`, so a gate can tell that this Host enforces levels before it lets a watcher in.

Row id and package name: `@acryldev/node-server`.
