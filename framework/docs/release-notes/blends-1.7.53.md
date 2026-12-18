# @acryldev/blends 1.7.53

Released 2026-12-15.

- **A desktop app no longer reports a false "download failed" (desktop-shell 0.2.3).** When the shared copy of an app's packages came from an older
  launcher (it carries only a `sha256.json` content baseline), the desktop launch judged it changed, fell back to the app's own copy, found no Electron
  there (Electron is installed on demand) and printed that the Electron download failed, though nothing was downloaded. The launch now verifies such a
  shared copy against its baseline once and uses it; an app with no Electron of its own gets one installed; and each failure says its real reason
  (download failed, no Electron version named, another launch preparing).
- **The ACRYL screen works on an app's own server (launcher-desktop 0.2.8).** The launcher plugin needed the frame host's web server and stayed
  waiting without it, so `npm start` of the Control Center Blend showed an empty page. It now mounts its API prefix on the frame host when there is one,
  and answers at the root otherwise.
