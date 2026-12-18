# @acryldev/blends 1.7.45

Released 2026-12-11.

- **A packed desktop app starts in a home reached through a symlink** (macOS's `/tmp` -> `/private/tmp`, a moved home). The app folder, the product's
  storage root and the frame host's working folder are the real path, as Node names modules, so every plugin of the app imports (`@acryldev/instance`
  0.2.1, `@acryldev/desktop-shell` 0.2.1). An app whose stored folder was the symlinked path re-attaches its chats once, with one readable copy.
- **The packer keeps an app's `file:` and `link:` dependencies** in the product, so a local package is really packed.
- **The desktop window retries its first load** and logs when it shows the app.
- Published with it: `@acryldev/instance` 0.2.1, `@acryldev/desktop-shell` 0.2.1.
