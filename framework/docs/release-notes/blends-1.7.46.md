# @acryldev/blends 1.7.46

Released 2026-12-14.

- **A shared box (WebBoxes.ai spec 039): several people in one app's frame at once.** The frame's Host knows who each request is from when a gate in front
  of it says so (`x-webbox-person`, `-name`, `-level`; `@acryldev/node-server` 0.2.1, `@acryldev/node-server/person`), and refuses every change from a
  person at the watch level in one place, with a readable message. Without such a gate (a laptop) nothing changes.
- **Who is here:** the frame's bar shows the people with the frame open and "Watching" for a watcher; a watcher is not offered Save point, a new chat or a
  terminal, and does not read secret files (`.env`, keys).
- **Shared terminals:** a shell someone opens shows as a tab on every page, with the same output; a watcher follows it read-only (`@acryldev/workspace` 0.2.8).
- **"Asked by <name>"** under each answer of a shared chat, and an open file tab follows the file on disk (`@acryldev/blends-frame` 0.2.24).
- Published with it: `@acryldev/node-server` 0.2.1, `@acryldev/workspace` 0.2.8, `@acryldev/blends-frame` 0.2.24, and `@acryldev/desktop-shell` 0.2.2 (it pins node-server 0.2.1).
