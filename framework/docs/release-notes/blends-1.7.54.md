# @acryldev/blends 1.7.54

Released 2026-12-16.

- **Continue in the cloud on the frame's chats (T102).** New `@acryldev/cloud-sessions` 0.1.0: move a cold chat to a WebBoxes box, follow the run
  and message the box there, then bring the chat back with its new turns. The frame installs and mounts it (`@acryldev/cloud-sessions`, row id equal
  to the package name), and the UI library's client half (`@acryldev/ui` 0.6.0, row `@acryl/ui`) provides `acrylChat` (now with
  `acrylChat.block`) and its theme tokens for plugins in the frame.
- **Chat-row actions in the frame.** `@acryldev/blends-frame` 0.6.0 declares and renders the `workspace.session.action` seat on its chat rows (the left
  panel and the right panel's History), the same seat the IDE's workspace tree renders, passing the row's session id. The cloud plugin fills it with
  the cloud icon on cold chats; the chat header button and cloud dock use DSH's conversation slots in the frame's chat as they do in the IDE's.
  `@acryldev/workspace` 0.4.0 declares the seat.
- **Published with it:** `@acryldev/ui` 0.6.0; `@acryldev/app-shell` 0.4.0, `@acryldev/workspace` 0.4.0, `@acryldev/sign-in` 0.4.0,
  `@acryldev/plugin-admin` 0.4.0 and `@acryldev/support` 0.4.0 (carrying the new UI library); `@acryldev/blends-frame` 0.6.0; `@acryldev/durable`
  0.2.0 (pi-durable 1.10.0; `pi.live` version 4, reading versions 1 to 3); `@acryldev/session-move` 0.3.0 (the app-facing move helpers and the
  released-copy check, on durable 0.2.0); `@acryldev/cloud-sessions` 0.1.0. Released separately after this one: `@acryldev/coding-capabilities`
  0.2.0 (the `cloud-sessions` capability) and `@acryldev/harness-runtime` 0.3.0 (its Blueprint vocabulary).
