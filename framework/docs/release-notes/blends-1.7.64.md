# @acryldev/blends 1.7.64

Released 2026-12-31.

- **Share a running app from Control Center.** `@acryldev/share-live` 0.1.0 is new and `@acryldev/launcher-desktop`
  0.5.0 has a Share button: it shows what will be shared, a person approves once at webboxes.ai, and the app gets a
  public address until Stop sharing. While an app is shared its Host opens a second loopback listener for visitors that
  serves only the app's own routes and pages, never the agent, the terminal or the settings. The same works for any
  local port with `npx @acryldev/share <port>`.
- **Apps are safe by default: update soon.** An app now answers only its own address on this computer. Requests from
  other websites, other host names and other machines are refused in plain words. A link another site opens in a tab and
  a sign-in that returns to the app still work.
- **What you may have to set.** An app reached through a published Docker port, an SSH tunnel or a private network name
  needs that exact name and port in `ACRYL_ALLOWED_HOSTS` (for example `mybox.local:3100`); wildcards are not accepted.
  Boxes on webboxes.ai need nothing. See [Network access](../framework/guides/network-access.md).
- **For plugin authors.** A route meant for other websites (a webhook) says so where it is registered, with a reason:
  `open: [{ method, path, reason }]` on `router.route`, or `open: true, reason` on a raw route. A GET route must not
  change anything; the four of ours that did are POST now.
- **ACRYL CORE.** `create` can start an app without the built-in agent and frame; a new CORE app carries only CORE's
  files, and the app's door offers only the tools that app has. A plugin that imports the framework by a relative path
  is refused with the package import to use instead.
- **Fixes.** Framed apps no longer log a WebSocket 404; `acryl --help` says where new apps go; tool lists work with
  DeepSeek Harness 0.3.
- **Packages published with it:** the frame packages `@acryldev/agent-control` 0.4.0, `@acryldev/blends-frame` 0.13.0
  and `@acryldev/system-prompt` 0.6.0, `@acryldev/router` 0.4.0, `@acryldev/router-http` 0.4.0,
  `@acryldev/node-server` 0.6.0, `@acryldev/web-server` 0.6.0, `@acryldev/door` 0.4.0, `@acryldev/desktop-shell` 0.6.0,
  and the library packages that depend on them.
