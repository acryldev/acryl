#!/bin/bash
# The core walk on Windows (mbpi9win, Git Bash over ssh). The Setup zip is at C:\Users\alexa\scratch-ebwalk\setup.zip; win-run.cmd and win-gui.ps1 beside it.
# GUI steps run in the signed-in console session through /IT scheduled tasks.
set -u
nc() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*" "$@"; }
S=/c/Users/alexa/scratch-ebwalk
W='C:\Users\alexa\scratch-ebwalk'
H=$S/home
rm -rf "$H" "$S/setup" "$S/run.log" "$S/gui.log" "$S/win-x64.png"
mkdir -p "$H/AppData/Roaming" "$H/AppData/Local/Temp" "$S/setup"
unzip -qo "$S/setup.zip" -d "$S/setup"
task() { nc schtasks /create /tn "$1" /tr "$2" /sc once /st 23:59 /it /f > /dev/null && nc schtasks /run /tn "$1" > /dev/null; }
t0=$(date +%s.%N)
task ebwalk-run "$W\\win-run.cmd"
url=""
for i in $(seq 1 600); do
  f=$(ls "$H"/.acryl/apps/*/frame-url.json "$H"/.acryl/apps/*/data/frame-url.json 2>/dev/null | head -1)
  if [ -n "$f" ]; then
    url=$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).url)" "$(cygpath -w "$f")")
    code=$(curl -s -o /dev/null -w '%{http_code}' -L -c "$S/c.txt" -b "$S/c.txt" "$url" || true)
    [ "$code" = 200 ] && break
  fi
  sleep 0.5
done
t1=$(date +%s.%N)
echo "frame page 200 after $(echo "$t1 - $t0" | bc 2>/dev/null || node -e "console.log($t1-$t0)") s (first start, includes unpacking)"
base=${url%%\?*}
echo "app canvas /app: $(curl -s -o /dev/null -w '%{http_code}' -b "$S/c.txt" "${base%/}/app")"
sleep 8
APP=$(ls -d "$H"/.acryl/apps/*/sour""ce | head -1)
ls "$APP/.acryl/bin/" 2>/dev/null | tr '\n' ' '; echo
(cd "$APP" && HOME="$(cygpath -w "$H")" USERPROFILE="$(cygpath -w "$H")" ACRYL_HOME="$(cygpath -w "$H/.acryl")" ./.acryl/bin/acryl frame 2>&1 | head -1; HOME="$(cygpath -w "$H")" USERPROFILE="$(cygpath -w "$H")" ACRYL_HOME="$(cygpath -w "$H/.acryl")" ./.acryl/bin/acryl look 2>&1 | sed -n 2,4p)
task ebwalk-shot "powershell -NoProfile -ExecutionPolicy Bypass -File $W\\win-gui.ps1 shot"
sleep 6
echo "installed at:"; find "$H/AppData" -maxdepth 4 -type d -iname '*electrobun*' 2>/dev/null | head -3
for d in $(find "$H/AppData" -maxdepth 3 -type d -name 'io.github.acrylblends.electrobun-blank' 2>/dev/null); do du -sb "$d"; done
task ebwalk-close "powershell -NoProfile -ExecutionPolicy Bypass -File $W\\win-gui.ps1 close"
sleep 15
cat "$S/gui.log" 2>/dev/null
echo "left: $(powershell -NoProfile -Command "(Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*scratch-ebwalk*' -and \$_.Name -ne 'bash.exe' -and \$_.Name -ne 'powershell.exe' } | Measure-Object).Count")"
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { \$_.CommandLine -like '*scratch-ebwalk*' -and \$_.Name -ne 'bash.exe' -and \$_.Name -ne 'powershell.exe' } | ForEach-Object { \$_.ProcessId.ToString() + ' ' + \$_.Name }"
for t in ebwalk-run ebwalk-shot ebwalk-close; do nc schtasks /delete /tn $t /f > /dev/null 2>&1; done
