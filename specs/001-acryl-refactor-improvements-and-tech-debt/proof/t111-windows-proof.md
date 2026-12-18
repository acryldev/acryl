# T111 Windows live proof: Open in Control Center (acryl:// link)

Date: 2026-12-18. Host: `mbpi9win` (Windows 10 Pro 19045, x64, user `alexa`, console session 1 active).
Release under test: `acrylblends/63-acryl-control-center` `v0.2.41`, asset
`ACRYL-Control-Center-win-x64.exe` (178,893,686 bytes).

Result: **PASS** for install, protocol registration, link confirmation, unknown-link refusal, single-instance
focus on a second link, Make it creating and starting the app, and clean uninstall.

## Isolation and driving

- Scratch root: `C:\Users\alexa\scratch-acryl\t111-proof` (created for this run; removed at the end).
- App launches used this environment:
  `ACRYL_HOME=...\home\acryl`, `ACRYLBLENDS_HOME=...\home\blends`, `DSH_HOME=...\home\dsh`,
  `APPDATA=...\home\AppData\Roaming`, `LOCALAPPDATA=...\home\AppData\Local`,
  `USERPROFILE=...\home`, `HOMEDRIVE=C:`, `HOMEPATH=\Users\alexa\scratch-acryl\t111-proof\home`,
  `HOME=...\home`, `TEMP` and `TMP=...\home\Temp`.
- GUI launches and protocol links ran in the console session through scheduled tasks (`/IT`):
  `run-cc.cmd` started `ACRYL Control Center.exe --remote-debugging-port=9444 --remote-debugging-address=127.0.0.1`;
  `link-valid.cmd` / `link-unknown.cmd` ran `start "" "acryl://..."` with the same environment.
- CDP was reached through `ssh -f -N -L 9444:127.0.0.1:9444 ...`; screenshots were taken only through CDP
  (`Page.captureScreenshot`), never a screen capture.

## Steps

### 1. Install per user into scratch - PASS

```text
curl.exe -L --fail -o C:\Users\alexa\scratch-acryl\t111-proof\ACRYL-Control-Center-win-x64.exe <v0.2.41 win-x64 asset>
  -> 178,893,686 bytes
ACRYL-Control-Center-win-x64.exe /S /currentuser /D=C:\Users\alexa\scratch-acryl\t111-proof\app
  -> exit 0
```

Installed: `...\app\ACRYL Control Center.exe`, `...\app\Uninstall ACRYL Control Center.exe`, `resources\app\`,
Electron runtime files.

### 2. Installer registered acryl:// - PASS

```text
reg query "HKCU\Software\Classes\acryl" /s
HKEY_CURRENT_USER\Software\Classes\acryl
    (Default)    REG_SZ    URL:acryl Protocol
    URL Protocol    REG_SZ
HKEY_CURRENT_USER\Software\Classes\acryl\shell\open\command
    (Default)    REG_SZ    "C:\Users\alexa\scratch-acryl\t111-proof\app\ACRYL Control Center.exe" "%1"
```

The command points at the installed exe. (The default value says `URL:acryl Protocol`; the design's
illustrative text had `URL:ACRYL Protocol`, case only.)

### 3. Start in the console session with the throwaway home and CDP - PASS

Scheduled task `t111-cc-proof-run` ran `run-cc.cmd` with the scratch environment above. Console log:

```text
desktop: starting ACRYL Control Center 0.2.41 (pid 5560, win32 x64, electron 44.9.3)
product: making the app "ACRYL Control Center" from the bundled app (first start, one time)
DevTools listening on ws://127.0.0.1:9444/devtools/browser/f34ecd23-6380-427e-8ae5-a2792e4b7628
acrylblends host: http://127.0.0.1:3836/?token=<redacted>
desktop: the frame host serves http://127.0.0.1:3836; closing the window stops it
desktop: the window shows /
```

CDP page target: `http://127.0.0.1:3836/` with the app in its `/app` iframe. The ACRYL screen showed
`MY APPS 0`, `No apps of your own yet.` Storage under the throwaway home was created at
`home\acryl\apps\acryl-control-center-19c0\`, `home\ACRYL\`, and `home\acryl\electron\`. Screenshot:
`t111-windows-01-initial.png`.

### 4. Valid link: acryl://blend/acrylblends.notes-desktop - PASS

Task `t111-cc-proof-link-valid` ran `start "" "acryl://blend/acrylblends.notes-desktop"` in the same
console session and scratch environment. The running Control Center received it as a second start
(console log: `desktop: a second start brought a link; handing it to the running app`). CDP read of the
screen:

```text
‹ ALL BLENDS   Application › Productivity
Notes, in a window
acrylblends.notes-desktop
OFFICIAL   APPLICATION › PRODUCTIVITY   0.1.4
A multi-user notes app (sign-up, log-in, search, SQLite with migrations) ...
New app from Notes, in a window
Opened from a link: nothing has been installed yet. Check this Blend, then press Make it to install it.
Folder C:\Users\alexa\scratch-acryl\t111-proof\home\ACRYL/notes-desktop
MAKE IT   CANCEL
```

Before Make it: launcher state `apps: []`, `job: null`; `home\ACRYL\notes-desktop` did not exist. Screenshot:
`t111-windows-02-confirm.png`.

### 5. Unknown link refused - PASS

Task `t111-cc-proof-link-unknown` ran `start "" "acryl://blend/acrylblends.unknown-t111"`. The screen showed
(role=alert):

```text
That link names a Blend that is not in the registry: acrylblends.unknown-t111. Nothing was installed.
```

Launcher state still `apps: []`, `job: null`; no folder created. Screenshot:
`t111-windows-03-unknown-refused.png`.

### 6. Second link while running focuses the same window, no second instance - PASS

- Process check before/after: 6 `ACRYL Control Center.exe` processes (one Electron instance: pid 5560 main
  plus its renderer/gpu/utility/host children); no new instance processes remained.
- CDP page target id stayed `825E8C780C01D1170CE876EC1DBA0EB1` before and after a second valid link, and
  the confirm screen was shown again. This was checked again after the Notes app was running: same target
  id, same 6 Control Center processes, `notes-desktop` still running.
- Console log recorded four `desktop: a second start brought a link; handing it to the running app` lines
  across the link runs.

### 7. Make it creates and starts the app - PASS

Make it clicked through CDP in the app iframe. Progress on the real screen and launcher state:

```text
Step 1 of 3: getting notes-desktop (@acryldev/create-blends@latest) ...
Step 2 of 3: installing its dependencies (npm install, about a minute) ...
Made. Starting notes-desktop now: its progress shows on its card below.
```

Took about 5 minutes from click to running (npm fetch of create-blends, dependency install, start).
Final state:

```text
notes-desktop  running  http://127.0.0.1:3332/  surface web  blend acrylblends.notes-desktop 0.1.4
home\ACRYL\notes-desktop exists with blend.yaml, node_modules, source files
GET http://127.0.0.1:3332/?token=... -> 303 (app answers; redirects to its cookie-authenticated page)
```

The ACRYL screen showed `MY APPS 1`, `RUNNING 1`, `notes-desktop is made`, and the app card `running ·
http://127.0.0.1:3332/`. Screenshot: `t111-windows-04-made-running.png`.

### 8. Cleanup - PASS

- STOP in the app card: state became `stopped`; no node process with `notes-desktop` or `t111-proof` remained.
- `taskkill /PID 5560 /T /F`: Control Center and its host stopped; CDP port 9444 closed.
- Scheduled tasks `t111-cc-proof-run`, `t111-cc-proof-link-valid`, `t111-cc-proof-link-unknown` deleted;
  pre-existing tasks were not touched.
- Uninstall via the registry's QuietUninstallString:
  `"C:\Users\alexa\scratch-acryl\t111-proof\app\Uninstall ACRYL Control Center.exe" /currentuser /S`
  -> exit 0. `app\` was removed; the HKCU uninstall entry was removed.
- `HKCU\Software\Classes\acryl` was removed by the uninstaller: query after uninstall returned
  `ERROR: The system was unable to find the specified registry key or value.` No leftover protocol key bug.
- `C:\Users\alexa\scratch-acryl\t111-proof` removed; other pre-existing entries in `scratch-acryl` stayed.
  `C:\Users\alexa\AppData\Roaming\ACRYL` was never created. Local SSH tunnel closed. No Control Center
  processes, tasks, or scratch files remained.

## Isolation incident (reported)

The first valid-link attempt ran `link-valid.cmd` without the scratch environment variables. Windows'
protocol handler therefore launched a second Control Center instance with the normal user profile
environment, using the machine's pre-existing `C:\Users\alexa\.acryl` data (`apps\acryl-control-center-0af0`
and `electron\ACRYL Control Center`, both present from 2026-11-20). That stray instance was killed
immediately. It updated that pre-existing app's `lastOpened` in `apps.json` and files in its source/data and
Electron cache; nothing pre-existing was deleted, and those pre-existing directories were left in place.
Every proof step above uses the scratch environment after the link scripts were given the same scratch
variables; no further run used the real profile.
