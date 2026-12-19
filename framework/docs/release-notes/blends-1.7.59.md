# @acryldev/blends 1.7.59

Released 2026-12-19.

- **DeepSeek Harness 0.3.** The engine moves to DSH `0.3.0-rc.4` with the Cordis `4.2.1` family, and the client plugins move
  to React 19. Our client plugins use the new DSH client provider rows (`CLIENT_ROWS`), the framework serves the 0.3 resource
  routes with their `/plugins` combos and chunks compressed and immutable (first-page wire stays about 2.0 MB instead of 9.6 MB), the DSH patches are re-ported to `0.3.0-rc.4` (the Cordis Loader patch to `1.2.1`), and generated apps override
  `@deepseek-ai/cordis` to one copy. `@acryldev/harness-runtime` 0.5.0 follows the 0.3 engine seam; `@acryldev/session-move`
  0.5.0 carries the 0.3 job and workspace bookkeeping left in a box.
- **A lighter first page (T101 continuation).**
  - The frame's client entry now carries only what the first page draws. The plugin graph and cytoscape are in
    `client.GraphView.js` (loaded on Settings > Plugins > Graph); xterm and the terminal runtime are in
    `client.TerminalRuntime.js` (loaded when a Terminal or PTY tab opens); the Settings > Agents section and its styles are in
    `client.AgentsSettings.js` (loaded when Settings opens); the Files, file and Git views and their route clients are in
    `client.ToolViews.js` (loaded when one of those tabs opens). `@acryldev/workspace` 0.6.0 publishes the reusable layers as
    subpaths (`ui/core`, `ui/terminal`, `ui/settings`, `ui/files`, `ui/git`) and keeps the `./ui` barrel.
  - The door's page runtime is one prebuilt, minified, content-addressed immutable module (`lib/page-runtime.js`, 33 KB raw /
    about 12 KB brotli, no source maps) served with brotli or gzip and an ETag instead of 17 source modules compiled per page
    with inline source maps (307 KB wire on the first page). The script tag carries `?rev=<hash>`; existing tags are rewritten
    to the current revision; copied apps and production assistants receive the bundle through `plugin.json`'s `include`.
  - `@acryldev/web-server` 0.3.0 compresses chunked JSON responses over 1 KB (for example the 28.7 KB `settings/describe`
    document) with brotli or gzip; event streams, SSE, NDJSON, WebSocket upgrades, flushed streams, `no-transform` and responses
    that already carry a Content-Encoding pass through untouched. The frame's session banner probe asks the tiny
    `/api/session/list` Remote instead of downloading the full settings document.
  - The door's page channel falls back to the event stream after a 3-second stalled WebSocket handshake, and `@acryldev/node-server`
    0.4.0 waits briefly for a restarting app's configured port.
- **Catalog agents (T107).** `@acryldev/workspace` 0.6.0 activates Claude Code, Codex, Pi, OpenCode and the rest of the catalog
  agents in a box, including Goose, Cursor, Kilo, Command Code, Auggie, Cline, Continue and OpenClaw with their documented
  recipes (private MCP configs, box model proxy, ACRYL tool access), and Settings > Agents lists the installed catalog; the frame's + menu lists every installed enabled catalog agent
  (keeping the Claude Code label). `@acryldev/agent-control` 0.3.0 mounts in the frame, templates carry no `.claude/skills`
  symlink, and `@acryldev/manifest` 0.3.0 accepts `spec.offers.permissions`.
- **Packages published with it (release-local closure, 26 packages plus the two):** `@acryldev/app-persistence` 0.3.0,
  `@acryldev/blends-core` 0.8.0, `@acryldev/plugin-hub-core` 0.4.0, `@acryldev/instance` 0.4.0, `@acryldev/router` 0.3.0,
  `@acryldev/node-server` 0.4.0, `@acryldev/desktop-shell` 0.4.0, `@acryldev/ui` 0.8.0, `@acryldev/brand-client` 0.4.0,
  `@acryldev/app-shell` 0.6.0, `@acryldev/control` 0.5.0, `@acryldev/settings` 0.4.0, `@acryldev/workspace` 0.6.0,
  `@acryldev/sign-in` 0.6.0, `@acryldev/diagnostics` 0.4.0, `@acryldev/plugin-admin` 0.6.0, `@acryldev/agent-control` 0.3.0,
  `@acryldev/support` 0.6.0, `@acryldev/web` 0.5.0, `@acryldev/system-prompt` 0.5.0, `@acryldev/app-context` 0.4.0,
  `@acryldev/versions` 0.4.0, `@acryldev/blends-frame` 0.8.0, `@acryldev/durable` 0.4.0, `@acryldev/session-move` 0.5.0,
  `@acryldev/cloud-sessions` 0.3.0, plus `@acryldev/blends` 1.7.59 and `@acryldev/create-blends` 1.7.59.
- **Changed public packages outside this release (published by their own `pkg/` tags, each a minor version):**
  `@acryldev/agent` 0.3.0, `@acryldev/agent-panel` 0.3.0, `@acryldev/app-settings` 0.3.0, `@acryldev/brand` 0.3.0,
  `@acryldev/builder` 0.3.0, `@acryldev/coding-capabilities` 0.4.0, `@acryldev/command-reply` 0.3.0,
  `@acryldev/cordis-plugin-market` 0.3.0, `@acryldev/db` 0.3.0, `@acryldev/db-pglite` 0.3.0, `@acryldev/db-postgres` 0.3.0,
  `@acryldev/db-sqlite` 0.3.0, `@acryldev/desktop-web` 0.3.0, `@acryldev/door` 0.3.0, `@acryldev/driver-acp` 0.3.0,
  `@acryldev/driver-pty` 0.3.0, `@acryldev/extensions` 0.4.0, `@acryldev/feedback` 0.3.0, `@acryldev/harness-runtime` 0.5.0,
  `@acryldev/home` 0.3.0, `@acryldev/inspect` 0.3.0, `@acryldev/kv` 0.3.0, `@acryldev/kv-db` 0.3.0, `@acryldev/kv-json` 0.3.0,
  `@acryldev/launcher-desktop` 0.4.0, `@acryldev/manifest` 0.3.0, `@acryldev/mount-anchors` 0.3.0, `@acryldev/openai` 0.3.0,
  `@acryldev/page` 0.3.0, `@acryldev/plugin-context` 0.4.0, `@acryldev/plugin-hub` 0.2.0, `@acryldev/plugin-share` 0.3.0,
  `@acryldev/router-http` 0.3.0, `@acryldev/sandbox` 0.3.0, `@acryldev/save` 0.4.0, `@acryldev/shortcuts` 0.3.0,
  `@acryldev/showcase` 0.4.0, `@acryldev/state` 0.3.0, `@acryldev/tasks` 0.3.0, `@acryldev/web-server` 0.3.0.
- **Left alone:** `@acryldev/webboxes-kit` stays 0.2.1 (its 0.2.0 and 0.2.1 changes were released separately with their own prep
  commits), and unchanged public packages (`@acryldev/loopback-http` 0.3.0, `@acryldev/app-save` 0.1.0, `@acryldev/drivers`
  0.2.0, `@acryldev/launcher` 0.3.1, `@acryldev/ui-tui` 0.2.0, `acryl` 0.4.5) keep their versions. The frame release list
  (`framework/frame/packages.json`) pins the new frame versions, and the library plugin pins are `blends-core` 0.8.0,
  `app-persistence` 0.3.0 and `plugin-hub-core` 0.4.0.
