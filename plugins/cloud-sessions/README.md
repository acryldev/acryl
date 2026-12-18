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
- `POST /inspect?sessionId=` and `/sessions/:sessionId/inspect` (read-only preflight);
- `POST /sessions/:sessionId/prepare` (`{ boxId }`; close if the Host exposes `sessionController.close`, then `prepareMoveToBox` and keep the prepared snapshot in memory);
- `POST /sessions/:sessionId/send` (`{ boxId, keyRemovalConfirmed }`; lease/newer-copy check, `sendSessionToBox`, `sendWorkspaceForMove`, record, watch);
- `POST /sessions/:sessionId/cancel`, `/message`, `/bring-back`, `/retry-merge`.

Cloud records live under `<appInstance.home>/cloud-sessions/<sessionId>.json`; prepared snapshots and workspace bundles under `<appInstance.home>/cloud-sessions/<sessionId>/` are transient and removed on send/cancel/activation. The token is never in a response, a record, a log, or a prepared snapshot.

## Known limits (v1 without `SessionController.close`)

The DSH `SessionController` has no Host API to close a live session's Agent yet; a chat open in ACRYL holds its session's writer lock. The header button tells the person to close ACRYL and reopen it without opening that chat, then use the action on its row. Once the upstream `SessionController.close` patch lands, the open chat moves directly.

After a cold chat moves, use its row's in-cloud icon to open the cloud session panel: watch entries, messages and **Bring it back** work there while the local chat stays closed. Opening the local chat first makes its DSH session live; **Bring it back** then keeps the released copy on disk (`not-merged`) and offers **Try adding the turns again** after ACRYL is reopened without opening that chat.

## Tests

`pnpm run check`: Host Loader activation (PENDING without the router, ACTIVE with it, mount/unmount, repeated mount), `/state` and `/inspect` routes with the own-page guard, Host flow tests with a fake WebBoxes MCP and box server (token/boxes, preparation, key confirmation, import/workspace, watch entries, message, newer-copy refusal, cancel, 409, damaged copy), and jsdom tests of the header button, row action, token/box/key dialog, dock, composer block and cleanup.
