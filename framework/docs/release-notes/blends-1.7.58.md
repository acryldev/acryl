# @acryldev/blends 1.7.58

Released 2026-12-19.

- **A picked element reaches a chat in a WebBoxes box (T109).** In the frame, picking part of the app page for a chat now works
  when that chat runs in a box: the agent's pre-step hook identifies the person's message in the step being decided instead of
  reading the previous turn from history, checks the pick against that message's arrival, and the chip arms the chat briefly
  for a late hand-off. `@acryldev/blends-frame` 0.7.0.
- **A brought-back chat is named by its title, and the saved copy is one click away (T112).** The "Took ... back" dialog names
  the chat by its title (falling back to the session id only when there is none) and moves the box's saved sqlite path behind a
  "Show the box's copy" link, in both the frame's dock and the IDE dialog. `@acryldev/cloud-sessions` 0.2.0.
- **A smaller, faster first page (T101).**
  - Built assets and plugin bundles are sent brotli or gzip when the browser accepts it, content-hashed `/assets/*` files are
    cached as immutable for a year, the document stays `no-store`, and compressed responses keep a weak ETag and revalidate with
    304 instead of a full download. `@acryldev/web-server` 0.2.0, `@acryldev/page` 0.2.0, `@acryldev/node-server` 0.3.0.
  - Browser client bundles are minified at build (keeping the Module Loader's `require`, `module` and `exports` names). On a
    fresh app the first page's plugin bundle went from 7,924,710 to 6,733,421 bytes decoded and from 1,584,225 to 1,414,498 bytes
    brotli; the whole first visit went from 2,014,953 to 1,845,214 bytes wire.
  - Published packages no longer ship source maps, tests or TypeScript sources (except declarations, runtime-needed client
    sources and the frame core packages' source and build files an app owns). Across the public packages the unpacked package
    files went from 45.71 MB to 24.01 MB and source maps from 394 files to none.
- **Less durable write-ahead log per agent step (T106).** `@acryldev/durable` 0.3.0 keeps a latest-only document's base
  snapshot in place instead of deleting and re-inserting its revision rows and indexes; a scripted step writes 185 KB instead
  of 210 KB (-12%), with the same commit count.
- **Concurrent KV updates on Postgres both land (T100).** `@acryldev/kv-db` 0.2.0 locks the key's row with `SELECT ... FOR
  UPDATE` inside `update` on Postgres and PGlite (inserting a missing row first), so two processes updating one key wait for
  each other instead of losing one update; SQLite keeps its single-writer transaction. `@acryldev/kv` 0.2.0 adds the shared
  two-connection conformance suite (`describeKvSharedConformance`), run by `@acryldev/db-postgres` 0.2.0 and
  `@acryldev/db-pglite` 0.2.0.
- **WebBoxes kit verifies signed calls (TD-013).** `@acryldev/webboxes-kit` 0.1.0 (first npm publication) checks every
  `POST /operations/<name>` on the platform provider when the call key is set: derived call key, body hash, signed envelope,
  300-second window, per-box replay window and one generic 401; the platform provider also answers 404 for `/webboxes/agent`
  (a local-provider route only). The local provider is unchanged.
- **Packages published with it (all bumped a minor version for the changes and leaner files above):**
  In this release: `@acryldev/ui` 0.7.0, `@acryldev/brand-client` 0.3.0, `@acryldev/app-shell` 0.5.0, `@acryldev/workspace` 0.5.0,
  `@acryldev/settings` 0.3.0, `@acryldev/sign-in` 0.5.0, `@acryldev/control` 0.4.0, `@acryldev/diagnostics` 0.3.0,
  `@acryldev/plugin-admin` 0.5.0, `@acryldev/support` 0.5.0, `@acryldev/loopback-http` 0.3.0, `@acryldev/web` 0.4.0,
  `@acryldev/system-prompt` 0.4.0, `@acryldev/app-context` 0.3.0, `@acryldev/versions` 0.3.0, `@acryldev/blends-frame` 0.7.0,
  `@acryldev/cloud-sessions` 0.2.0, `@acryldev/app-persistence` 0.2.0, `@acryldev/blends-core` 0.7.0, `@acryldev/desktop-shell` 0.3.0,
  `@acryldev/durable` 0.3.0, `@acryldev/instance` 0.3.0, `@acryldev/node-server` 0.3.0, `@acryldev/plugin-hub-core` 0.3.0,
  `@acryldev/router` 0.2.0, `@acryldev/session-move` 0.4.0, plus `@acryldev/blends` 1.7.58 and `@acryldev/create-blends` 1.7.58.
  Outside this release, published by their own `pkg/` tags: `@acryldev/agent` 0.2.0, `agent-control` 0.2.0, `agent-panel` 0.2.0,
  `app-settings` 0.2.0, `brand` 0.2.0, `builder` 0.2.0, `coding-capabilities` 0.3.0, `command-reply` 0.2.0,
  `cordis-plugin-market` 0.2.0, `db` 0.2.0, `db-pglite` 0.2.0, `db-postgres` 0.2.0, `db-sqlite` 0.2.0, `desktop-web` 0.2.0,
  `door` 0.2.0, `driver-acp` 0.2.0, `driver-pty` 0.2.0, `drivers` 0.2.0, `extensions` 0.3.0, `feedback` 0.2.0,
  `harness-runtime` 0.4.0, `home` 0.2.0, `inspect` 0.2.0, `kv` 0.2.0, `kv-db` 0.2.0, `kv-json` 0.2.0, `launcher-desktop` 0.3.0,
  `manifest` 0.2.0, `mount-anchors` 0.2.0, `openai` 0.2.0, `page` 0.2.0, `plugin-context` 0.3.0, `plugin-share` 0.2.0,
  `router-http` 0.2.0, `sandbox` 0.2.0, `save` 0.3.0, `shortcuts` 0.2.0, `showcase` 0.3.0, `state` 0.2.0, `tasks` 0.2.0,
  `web-server` 0.2.0, and the new `@acryldev/webboxes-kit` 0.1.0.
- **What moved, and why:**
  - `@acryldev/blends-frame` 0.7.0: the selection pre-step matches the step's claimed human message, checks the pick against its
    inbox arrival time, and adds `POST`/`DELETE /api/acryl-blends-frame/selection/arm` so the step waits briefly for a late
    hand-off; the client chip arms and disarms the chat.
  - `@acryldev/cloud-sessions` 0.2.0: records the chat title from the session log's `session/title` event (secrets redacted) on
    the moved record and shows it in `CloudDock`/`CloudDialog`; the box's saved sqlite path sits behind a "Show the box's copy"
    toggle.
  - `@acryldev/web-server` 0.2.0: compresses complete raw responses (brotli quality 4 or gzip level 6, `Vary: Accept-Encoding`),
    turns strong ETags weak and answers matching `If-None-Match` on GET/HEAD with 304, skips `no-transform`, passes streams
    through untouched, and caches compressed immutable responses (bounded 32 MiB). `@acryldev/page` 0.2.0 serves content-hashed
    `/assets` files as `public, max-age=31536000, immutable` and keeps the document `no-store`.
  - `@acryldev/durable` 0.3.0: `PendingWrites` updates a current-only document's stored base row in place (`document_id`, `seq`
    and `kind` unchanged, superseded deltas dropped), one table page per base update instead of three.
  - `@acryldev/kv-db` 0.2.0: `update` probes `SELECT ... FOR UPDATE` inside its first transaction and on Postgres inserts a
    placeholder row with `ON CONFLICT DO NOTHING`, locks it with `FOR UPDATE`, runs the callback and writes the row.
  - `@acryldev/blends` 1.7.58 and `@acryldev/create-blends` 1.7.58: framework and creator releases pinning the new frame package
    versions in `framework/frame/packages.json` and the new `plugin.json` dependency pins (`blends-core` 0.7.0,
    `plugin-hub-core` 0.3.0, `app-persistence` 0.2.0).
