# @acryldev/cloud-sessions

"Continue in the cloud" for a DSH chat in ACRYL Desktop, ADE and Web. The Host half serves the cloud state and preflight under
`/api/acryl-cloud-sessions` and owns the move (`@acryldev/session-move` is the library; this plugin is its UI and Host wiring). The Client half adds:

- a **Continue in the cloud** button to the open chat's header (`conversation.session.header.actions`);
- a small cloud icon button to a cold chat's row in the left list, shown on row hover or keyboard focus like the close button, with the accessible name and tooltip **Continue in the cloud** (`workspace.session.action`, the seat declared by `@acryldev/workspace` on its `desktop.sidebar` tree);
- a dialog that explains why a live chat must be reopened first, and checks a cold chat's preflight.

## Known limits (v1 without `SessionController.close`)

The DSH `SessionController` has no Host API to close a live session's Agent yet; a chat opened in ACRYL holds its session's writer lock. The header button therefore tells the person to close ACRYL and reopen it without opening that chat, then use the action on its row. Once the upstream `SessionController.close` patch lands, the open chat moves directly.

## Tests

`pnpm run check`: Host Loader activation (PENDING without the router, ACTIVE with it, mount/unmount, repeated mount), `/state` and `/inspect` routes with the own-page guard, and jsdom tests of the header and row actions.
