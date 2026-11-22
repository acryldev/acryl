#!/bin/bash
# Installed sizes on Windows (mbpi9win, Git Bash), du -sk printed as MB (1,000,000 bytes), by part: the Electron NSIS build installed silently per
# user into scratch, and every Electrobun install left in a scratch home. Starts no app. Pass 'electron' to (re)install the Electron build first.
nc() { MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL="*" "$@"; }
S=/c/Users/alexa/scratch-ebwalk
mb() { awk -v k="$1" 'BEGIN{printf "%.1f", k*1024/1e6}'; }
k() { [ -e "$1" ] && du -sk "$1" | cut -f1 || echo 0; }
if [ "${1:-}" = electron ]; then
  [ -f "$S/electron.exe" ] || curl -sL -o "$S/electron.exe" https://github.com/acrylblends/63-electrobun-blank/releases/download/v0.2.0/ACRYL-Blends-Electron-win-x64.exe
  rm -rf "$S/electron-app"
  nc "$S/electron.exe" /S /currentuser "/D=$(cygpath -w "$S/electron-app")"
  for i in $(seq 1 120); do [ -d "$S/electron-app/resources/app" ] && [ -f "$S/electron-app/Uninstall"*.exe ] && break; sleep 5; done
  sleep 10
fi
A=$S/electron-app
if [ -d "$A/resources/app" ]; then
  t=$(k "$A"); p=$(k "$A/resources/app")
  echo "electron-win total $(mb $t) shell $(mb $((t - p))) node 0.0 payload $(mb $p) git 0.0"
fi
for H in "$S"/home*; do
  D="$H/AppData/Local/io.github.acrylblends.electrobun-blank/stable"
  [ -d "$D/app" ] || continue
  t=$(k "$D/app"); p=$(k "$D/app/Resources/app/payload"); n=$(k "$D/app/Resources/app/node"); x=$(k "$D/self-extraction"); u=$(k "$D/uninstall.exe")
  echo "electrobun-win ($(basename "$H")) total $(mb $t) shell $(mb $((t - p - n))) node $(mb $n) payload $(mb $p) git 0.0; outside the app: self-extraction $(mb $x) uninstall $(mb $u)"
done
