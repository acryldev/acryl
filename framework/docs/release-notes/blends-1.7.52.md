# @acryldev/blends 1.7.52

Released 2026-12-15.

- **An upgrade keeps the app's DSH profile.** `acrylblends upgrade` read the profile name from the app's package name, so an app whose package was
  renamed after it was made (every WebBoxes box made before 2026-12-15) would have had its launcher (`scripts/ide-host.mjs`) moved to a new profile,
  and its chats and sessions would have disappeared from view. The upgrade now keeps the profile the launcher already runs on.
