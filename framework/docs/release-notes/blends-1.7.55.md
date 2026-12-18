# @acryldev/blends 1.7.55

Released 2026-12-18.

- **Continue in the cloud moves real terminal sessions in every Blend.** `@acryldev/cloud-sessions` 0.1.1 now depends on
  `@acryldev/session-move` 0.3.2. A session recorded by the current terminal agent holds local bookkeeping events
  (`session/title-llm-request`, `session-log-deepseek/delivery-accepted`, `session/end-seed`); 0.3.0 refused to move it because
  those event types were not decided, while 0.3.1 leaves them here and carries the conversation. The Continue in the cloud button
  on a cold chat in the frame (including ACRYL Control Center) can now move a real session to a WebBoxes box, follow it, message
  it and bring it back.
- **What moved, and why:**
  - `@acryldev/cloud-sessions` 0.1.1: repacked on the current packages; its `workspace:*` dependency on
    `@acryldev/session-move` now pins 0.3.2.
  - `@acryldev/session-move` 0.3.2: dependency range only (`@acryldev/instance` `^0.2.2`); no code change from 0.3.1, which
    carries real terminal sessions past their local bookkeeping events.
  - `@acryldev/instance` 0.2.2: adds the additive export `installRequireResolveFallback` and routes `require.resolve` through
    the bundle overlay on Node 22.15-22.x and Node 24.0-24.14, where `registerHooks` does not run it (no existing signature
    changed).
  - `@acryldev/workspace` 0.4.1: runtime dependency `ws` 8.22.0 -> 8.23.0 (the Dependabot bump on main).
  - `@acryldev/blends-frame` 0.6.1: dependency pin on `@acryldev/workspace` 0.4.1 only.
  - `@acryldev/desktop-shell` 0.2.4: dependency pin on `@acryldev/instance` 0.2.2 only.
  - `@acryldev/blends` 1.7.55 and `@acryldev/create-blends` 1.7.55: the framework and creator releases that publish the tree
    above. `@acryldev/session-move` 0.3.2 publishes with them because the framework release packs every stale dependency first.
