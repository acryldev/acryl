# @acryldev/blends 1.7.44

Released 2026-12-11.

- **A new app is faster to make** (specs/001 T101). Electron is an optional peer of `@acryldev/desktop-shell` 0.2.0: a web-only app never installs it, and a
  desktop app installs it into the Program once, at its first desktop launch, shared by every later app (`PREPARING_DESKTOP`, offline:
  `DESKTOP_DOWNLOAD_FAILED`). With the npm cache warm, a first app took about 13 s instead of 29.6 s; a second desktop app 0.17 s to prepare.
- **The Program's state has one owner**, `@acryldev/instance` 0.2.0 (`program-state`): file stats plus the lockfile hash, sha256 only when they differ.
- **`ACRYL_TIMING=1`** prints one line per phase (scaffold, install, host listening, first page) from `@acryldev/node-server` 0.2.0.
- Published with it: `@acryldev/instance` 0.2.0, `@acryldev/node-server` 0.2.0, `@acryldev/desktop-shell` 0.2.0, `@acryldev/ui` 0.5.0.
