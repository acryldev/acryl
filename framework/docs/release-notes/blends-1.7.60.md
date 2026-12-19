# @acryldev/blends 1.7.60

Released 2026-12-19.

- **New apps install again with npm.** `skill-mcp-manager` is pinned at 1.3.4, whose `react` peer accepts React 19
  (`^18.2.0 || ^19.0.0`), so a fresh app's `npm install` (for example `npm create @acryldev/blends my-app -- --template
  blank`) resolves cleanly beside DSH 0.3's React 19.3.1 instead of failing with ERESOLVE. `@acryldev/blends` and
  `@acryldev/create-blends` are 1.7.60.
- **Every release is checked with npm before it ships.** `framework/scripts/verify-npm-install.mjs` scaffolds a fresh
  blank frame app from the packed `create-blends`, points every `@acryldev` dependency at this checkout's packed tarballs
  (external packages such as DSH and `skill-mcp-manager` still resolve from npm), and runs `npm install` in a scratch
  HOME. `release-local.sh` runs it before any publish (including `--pack-out`), and the framework gate runs it.
- **Landing with it since 1.7.59:** `@acryldev/blends-frame` 0.9.0 and `@acryldev/web-server` 0.4.0 load the DSH 0.3
  Settings panes and viewers on first use (lazy client rows; they reset only when no page connection is live; the web server
  counts live upgraded sockets per path and answers 500 when immutable plugin resource buffering fails);
  `@acryldev/workspace` 0.7.0 activates Kimi Code, OMP and MiMo Code, marks Codebuff deprecated and skips OMP onboarding when
  ACRYL configures its box model; `@acryldev/save` 0.5.0 validates `blend.yaml` before staging or committing and depends on
  `@acryldev/manifest`.
