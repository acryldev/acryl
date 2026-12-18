# @acryldev/cloud-sessions

"Continue in the cloud" for a DSH chat in ACRYL Desktop, ADE and Web. The Host half serves the cloud state under
`/api/acryl-cloud-sessions` and owns the move (`@acryldev/session-move` is the library; this plugin is its UI and Host wiring). The Client half adds:

- **Continue in the cloud** in the open chat's header (`conversation.session.header.actions`);
- a small cloud icon button on a cold chat's row in the chat list (the IDE's left tree, and the frame's left panel and History), shown on row hover or keyboard focus like the close button, with the accessible name and tooltip **Continue in the cloud** (`workspace.session.action`, the seat declared by `@acryldev/workspace` on its `desktop.sidebar` tree and declared by `@acryldev/blends-frame` on its root);
- a **Connect WebBoxes** token step (the shared `<person home>/.secure-storage/webboxes/token`, also used by `acryl cloud`), a box picker with existing boxes and a new box from the session's Blend (full token only), the key-removal question, the preflight refusal list, and the exact 409/live messages;
- a cloud session panel that opens after the move and from the row's in-cloud icon (the same component registered in `conversation.input.dock`): it shows the header, box link, watch status and entries, workspace note, message box with idempotent Send again, and **Bring it back** with the saved-copy/retry-merge path.

## Host routes

All under `/api/acryl-cloud-sessions`, private to the app's own page:

- `GET /state`, `GET /events` (SSE view);
- `POST /token` (`{ token }`; validates with WebBoxes MCP `whoami`, then saves 0600); `GET /boxes?sessionId=` (MCP `boxes_list`, `organizations_list` and the Blend descriptor resolved from the session's cwd); `POST /boxes` (`{ sessionId, name, organizationId }`; MCP `box_create`); `GET /boxes/:boxId` (MCP `box_get`);
- `POST /inspect?sessionId=` and `/sessions/:sessionId/inspect` (read-only preflight; for a live session it flushes the Session first and inspects when the Host exposes `sessionController.close`, otherwise answers `{ live: true }` and refuses);
- `POST /sessions/:sessionId/prepare` (`{ boxId }`; when the Host exposes `sessionController.close`, closes the live chat before `prepareMoveToBox` and keeps the prepared snapshot in memory; reopens the local chat through `resolveAgent` on cancel or failure);
- `POST /sessions/:sessionId/send` (`{ boxId, keyRemovalConfirmed }`; lease/newer-copy check, `sendSessionToBox`, `sendWorkspaceForMove`, record, watch);
- `POST /sessions/:sessionId/cancel`, `/message`, `/bring-back`, `/retry-merge`.

Cloud records live under `<appInstance.home>/cloud-sessions/<sessionId>.json`; prepared snapshots and workspace bundles under `<appInstance.home>/cloud-sessions/<sessionId>/` are transient and removed on send/cancel/activation. The token is never in a response, a record, a log, or a prepared snapshot.

## Live chats and the `SessionController.close` patch

The pinned DSH `SessionController` did not retain the Agent handles it resumed or created, so no Host API could close a live chat: it held its session's writer lock and the header action showed the close-ACRYL sentence. The prepared upstream change now lands as a pnpm patch
(`patches/@deepseek-ai__dsh-api-session-controller@0.2.0-rc.2.patch`, plus the tool-cordis API catalog patch): `SessionController.close(sessionId)` waits for an in-flight activation, disposes the owned handle (aborting a running turn with `turn/end` reason `aborted`), releases the writer lock, and is idempotent; the client clears `removed` on `api-session/added`. The move flow now flushes the live Session for the read-only preflight, closes it on prepare, and reopens it if nothing is sent. On a Host whose `sessionController` has no `close`, the old refusal and `{ live: true }` preflight stay exact.

Only ACRYL's own monorepo builds and ACRYL Control Center 0.2.40 (which applies the same patch to the npm package in its own install, a stopgap tracked as T114) carry `SessionController.close` today. Other Blends that use `cloud-sessions` install `@deepseek-ai/dsh-*` from npm without the patch, so on their Host the live move refuses with the exact sentence above (`LIVE_CHAT_MESSAGE`) and the cold-chat move works as before, until DeepSeek Harness ships `SessionController.close` upstream.

The CLI `acryl cloud send` still refuses a session a live process holds (no cross-process protocol); in the terminal agent the live move is task T113 (a `/cloud` command inside the TUI process).

After a cold chat moves, use its row's in-cloud icon to open the cloud session panel: watch entries, messages and **Bring it back** work there while the local chat stays closed. Opening the local chat first makes its DSH session live; **Bring it back** then keeps the released copy on disk (`not-merged`) and offers **Try adding the turns again** after ACRYL is reopened without opening that chat.

## Tests

`pnpm run check`: Host Loader activation (PENDING without the router, ACTIVE with it, mount/unmount, repeated mount), `/state` and `/inspect` routes with the own-page guard, Host flow tests with a fake WebBoxes MCP and box server (token/boxes, preparation, key confirmation, import/workspace, watch entries, message, newer-copy refusal, cancel, 409, damaged copy), and jsdom tests of the header button, row action, token/box/key dialog, dock, composer block and cleanup.
