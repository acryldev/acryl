# @acryldev/desktop-shell

Run the app as a desktop app: an Electron window on the app's own server. `npm run desktop`; the app's code never imports electron.

## Install

```sh
npm install @acryldev/desktop-shell
```

It is a Cordis plugin: its peer dependency is `@deepseek-ai/cordis`, and an app registers it as a row of its `blend.yaml`.

Its `electron` peer dependency is installed by the app that opens the window.

## URL protocols

An app that declares `"acrylblends": { "protocols": ["acryl"] }` in its `package.json` (ACRYL Control Center does) gets the scheme in
its installers: `CFBundleURLTypes` in the macOS `Info.plist`, `MimeType=x-scheme-handler/acryl;` in the Linux `.desktop` entries, and
`HKCU\Software\Classes\acryl` from the Windows NSIS installer (removed on uninstall). In a packaged app the shell registers the
declared schemes as default with `app.setAsDefaultProtocolClient` and hands URLs from `open-url`, `second-instance` and a cold
start's `process.argv` to the launcher Host's link route (`POST /api/acryl-launcher/link`), bringing the window forward only when
the Host accepted the link. Development runs register nothing.

## Source and license

Part of [ACRYL](https://github.com/acryldev/acryl): [`plugins/desktop-shell`](https://github.com/acryldev/acryl/tree/main/plugins/desktop-shell). MIT license.
