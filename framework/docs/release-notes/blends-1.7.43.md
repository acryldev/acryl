# @acryldev/blends 1.7.43

Released 2026-12-04.

- **A Blend declares what it offers to other boxes and what it wants** (`@acryldev/manifest` 0.1.4, `@acryldev/blends-core` 0.6.4). `blend.yaml` accepts
  `spec.offers.operations`, `spec.offers.events`, `spec.wants.events` and `spec.serves.areas`; the manifest check, both schema copies and their tests agree.
  A new app installs these versions, so a box agent no longer has to patch framework files to declare them.
- **blends-core's lock version no longer drifts** from its package version (0.6.4).
- Published with it: `@acryldev/desktop-shell` 0.1.18 and `@acryldev/blends-frame` 0.2.23 (they pin blends-core 0.6.4), `@acryldev/builder` 0.1.6, `@acryldev/extensions` 0.1.6 and `@acryldev/plugin-share` 0.1.10.
