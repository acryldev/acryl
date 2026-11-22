#!/bin/bash
# The core walk on Windows for the installed app (after win-walk.sh's Setup step): start it from its install folder in the console session, time to
# the frame, check the frame page and the app canvas, run the door, screenshot the window, close it (WM_CLOSE) and count what is left.
set -u
nc() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*" "$@"; }
S=/c/Users/alexa/scratch-ebwalk
W='C:\Users\alexa\scratch-ebwalk'
H=$S/home
rm -f "$S/gui.log" "$S/win-x64.png" "$S/c.txt" "$H"/.acryl/apps/*/frame-url.json "$H"/.acryl/apps/*/data/frame-url.json
task() { nc schtasks /create /tn "$1" /tr "$2" /sc once /st 23:59 /it /f > /dev/null && nc schtasks /run /tn "$1" > /dev/null; }
t0=$(node -e 'console.log(Date.now())')
task ebwalk-app "$W\\win-app.cmd"
url=""
for i in $(seq 1 400); do
  f=$(ls "$H"/.acryl/apps/*/frame-url.json "$H"/.acryl/apps/*/data/frame-url.json 2>/dev/null | head -1)
  if [ -n "$f" ]; then
    url=$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).url)" "$(cygpath -w "$f")")
    code=$(curl -s -o /dev/null -w '%{http_code}' -L -c "$S/c.txt" -b "$S/c.txt" "$url" || true)
    [ "$code" = 200 ] && break
  fi
  sleep 0.5
done
echo "frame page 200 after $(node -e "console.log(((Date.now() - $t0) / 1000).toFixed(1))") s"
base=${url%%\?*}
echo "app canvas /app: $(curl -s -o /dev/null -w '%{http_code}' -b "$S/c.txt" "${base%/}/app")"
sleep 15
APP=$(ls -d "$H"/.acryl/apps/*/sour""ce | head -1)
echo "door files: $(ls "$APP/.acryl/bin/" | tr '\n' ' ')"
DOOR="$APP/.acryl/bin/acryl"
(cd "$APP" && HOME="$(cygpath -w "$H")" USERPROFILE="$(cygpath -w "$H")" ACRYL_HOME="$(cygpath -w "$H/.acryl")" sh "$DOOR" frame 2>&1 | head -1; HOME="$(cygpath -w "$H")" USERPROFILE="$(cygpath -w "$H")" ACRYL_HOME="$(cygpath -w "$H/.acryl")" sh "$DOOR" look 2>&1 | sed -n 2,4p)
task ebwalk-shot "powershell -NoProfile -ExecutionPolicy Bypass -File $W\\win-gui.ps1 shot"
sleep 6
task ebwalk-close "powershell -NoProfile -ExecutionPolicy Bypass -File $W\\win-gui.ps1 close"
sleep 15
cat "$S/gui.log" 2>/dev/null
ls -l "$S/win-x64.png" 2>/dev/null
echo "left: $(powershell -NoProfile -Command "(Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*scratch-ebwalk*' -and \$_.Name -ne 'bash.exe' -and \$_.Name -ne 'powershell.exe' -and \$_.Name -ne 'cmd.exe' } | Measure-Object).Count")"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*scratch-ebwalk*' -and \$_.Name -ne 'bash.exe' -and \$_.Name -ne 'powershell.exe' } | ForEach-Object { \$_.ProcessId.ToString() + ' ' + \$_.Name }"
for t in ebwalk-app ebwalk-shot ebwalk-close; do nc schtasks /delete /tn $t /f > /dev/null 2>&1; done
