# @acryldev/blends 1.7.57

Released 2026-12-18.

- **Open in Control Center from the Blends store (spec 001 T111).** A Blend card or page on the store links to
  `acryl://blend/<registry id>`. The link reaches Control Center's launcher service, which accepts only that exact shape, checks the
  id against the registry catalog, keeps one pending request (at most 5 links per rolling 10 s), and the screen shows the Blend for
  confirmation: nothing is installed until the person presses **Make it**, and a Community Blend also needs the **I trust this
  source** tick. A malformed or unknown link becomes a shown refusal, never an install. The store button is added on the Blends site
  and on acryl.dev in their own branches.
- **What moved, and why:**
  - `@acryldev/blends` 1.7.57 packer: an app that declares `"acrylblends": { "protocols": ["acryl"] }` in its `package.json`
    gets the scheme in its installers: `CFBundleURLTypes` in the macOS `Info.plist` and `MimeType=x-scheme-handler/<scheme>;`
    in the Linux `.deb` `.desktop` (with `%U`) through electron-builder's `protocols`; the same `MimeType` in the portable Linux
    tarball's `.desktop`; and a generated Windows NSIS include that writes and removes `HKCU\Software\Classes\<scheme>`
    (`URL Protocol`, `shell\open\command`). New `framework/scripts/lib/protocols.mjs`, shipped by `scripts-pack.mjs`.
  - `@acryldev/desktop-shell` 0.2.5: reads the manifest's declared schemes, registers them with
    `app.setAsDefaultProtocolClient` in packaged apps only, takes links from `open-url` (macOS), `second-instance` argv and a
    cold start's `process.argv`, and hands the raw URL to the launcher Host (`/app/api/acryl-launcher/link` under the frame's app
    mount, bare path when that is 404) as a same-origin POST. The window comes forward only when the Host accepts the link (200),
    and on macOS `app.focus({ steal: true })` activates the app so the browser that opened the link blurs and its fallback does not
    run.
  - `@acryldev/launcher-desktop` 0.2.12: `src/link.ts` strict `acryl://blend/<registry id>` parse; `LauncherService.openLink`
    validates against its registry catalog, stores one pending `IncomingLink` (a Blend or a refusal), enforces 5 links per 10 s
    (429, pending unchanged), `ackIncoming(nonce)`, `state().incoming`; routes `POST /api/acryl-launcher/link` and `/link/ack`
    (own-page guarded); the screen reopens on a link (also while closed), shows the Blend page with the New app form and the
    "Opened from a link" note or the refusal alert. Community Blends say plainly that their code is not reviewed by ACRYL and
    keep Make it disabled until the "I trust this source" tick; official Blends need none.
  - `@acryldev/launcher` 0.3.1: `timing.mjs` is listed in `files`. It is imported by `app-install.js` and `app-install-cli.mjs`;
    0.3.0's tarball omitted it, so a packed or published launcher failed to import with `ERR_MODULE_NOT_FOUND`. A new test packs
    the package, unpacks the tarball and imports `app-install.js` from it, so a missing `files` entry fails CI.
  - `@acryldev/create-blends` 1.7.57: released with the framework above.
