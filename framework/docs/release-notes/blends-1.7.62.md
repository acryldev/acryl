# @acryldev/blends 1.7.62

Released 2026-12-20.

- **Watched sessions no longer leak secret files (T108).** `@acryldev/node-server` 0.5.0 and `@acryldev/web-server` 0.5.0
  keep secret files out of what a watcher-level person (the view-only WebBoxes watcher role) can see: `.env*`, keys,
  certificates, SSH keys, `.npmrc`, `.netrc`, `.pgpass`, credentials and secret JSON/YAML/TOML files are dropped from
  every watcher diff, status change list, search hit, file tree, file read, chat save, changes summary/diff and
  workspace files RPC, and responses describing one secret file are refused with `403 watch_secret` without returning
  its path or content. Encoded JSON responses are decoded before filtering; unknown encodings, non-JSON responses from
  JSON routes, and whole-repository non-JSON diffs fail closed; a whole-repository JSON diff loses its secret sections,
  and `git log` for watchers never forwards patch flags. Prompt-level and local callers still receive the full
  responses, and watcher-filtered responses are never served from the shared compressed cache.
- **Known limit:** a watcher sees what a terminal prints. The terminal stream (`/api/acryl-workspace/pty/watch`) is
  output-only and is not filtered: if a process prints a secret file's content to a terminal, watchers see it as
  terminal output.
- **Packages published with it:** `@acryldev/blends` 1.7.62, `@acryldev/create-blends` 1.7.62,
  `@acryldev/versions` 0.5.0 (a route test locking `versions.log` against patch flags), `@acryldev/blends-frame` 0.11.0
  and `@acryldev/desktop-shell` 0.5.0 (dependency refreshes on node-server 0.5.0 and versions 0.5.0), plus
  `@acryldev/web-server` 0.5.0 published by the owed-package flow.
