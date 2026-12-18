# @acryldev/blends 1.7.48

Released 2026-12-14. The first release published from GitHub Actions with npm trusted publishing: no npm token, each package with provenance.

- **Builds are the same in any folder (T104).** `@acryldev/ui` named its CSS modules by their absolute path on the builder's disk, so class names and
  the published files depended on where the release was built (and carried that path). They are named by their path in the package now. The class
  names change once with this release.
- Published with it, because they carry the new `@acryldev/ui`: `@acryldev/ui` 0.5.0, `@acryldev/app-shell` 0.3.0, `@acryldev/workspace` 0.3.0,
  `@acryldev/sign-in` 0.3.0, `@acryldev/plugin-admin` 0.3.0, `@acryldev/support` 0.3.0, `@acryldev/blends-frame` 0.3.0. No behavior changes.
