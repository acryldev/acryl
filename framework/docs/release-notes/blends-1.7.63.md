# @acryldev/blends 1.7.63

Released 2026-12-20.

- **In a shared box, the agent reads who asked.** `@acryldev/blends-frame` 0.12.0 adds the speaker note to the agent's
  context at the step that reads the person's message, as a durable notice `This message was asked by <name>.` The
  person's own message keeps their words, answers still show "Asked by <name>", and the picked element's context works
  the same way through shared pre-step helpers.
- **A crashed page no longer leaves a chat armed.** A named person's page arms its chat while it is there, with a
  30-second heartbeat; an arm expires after 60 seconds. The step waits briefly for a late speaker note hand-off only
  while the chat is armed, so an unnoted turn no longer waits after a page closes without saying goodbye.
- **Who asked survives a Host restart.** Speaker names are stored in the frame's existing state file
  (`branch-chats.json`, up to 500 turns per chat) and loaded when the speaker route is read, so after a Host restart old
  answers keep "Asked by <name>" and new turns get the same speaker context.
- **A shared terminal fits the smallest person's window.** `@acryldev/workspace` 0.9.0 keeps each driving view's size
  and uses the smallest width and height among the people driving the terminal; when a driver leaves it grows back to
  the smallest remaining view, and watchers never constrain it.
- **Packages published with it:** `@acryldev/blends` 1.7.63, `@acryldev/create-blends` 1.7.63,
  `@acryldev/blends-frame` 0.12.0, `@acryldev/workspace` 0.9.0 and `@acryldev/coding-capabilities` 0.5.0 (its packed
  dependency on workspace 0.9.0).
