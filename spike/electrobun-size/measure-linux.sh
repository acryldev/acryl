#!/bin/bash
# Installed sizes on Linux (z370n), du -sk printed as MB (1,000,000 bytes), by part: the Electron .deb unpacked (dpkg -x, what dpkg installs under
# /opt) and the Electrobun app folder an installer run left in a scratch home. Starts nothing.
#   ssh ... 'bash -s' < measure-linux.sh     (~/scratch-ebwalk/electron.deb; ~/scratch-ebwalk/home*/.local/share/io.github.acrylblends.electrobun-blank)
S=$HOME/scratch-ebwalk
mb() { awk -v k="$1" 'BEGIN{printf "%.1f", k*1024/1e6}'; }
k() { [ -e "$1" ] && du -sk "$1" | cut -f1 || echo 0; }
rm -rf "$S/deb" && mkdir -p "$S/deb" && dpkg -x "$S/electron.deb" "$S/deb"
A=$(ls -d "$S/deb/opt/"*/ | head -1)
t=$(k "$A"); p=$(k "$A/resources/app")
echo "electron-linux total $(mb $t) shell $(mb $((t - p))) node 0.0 payload $(mb $p) git 0.0"
rm -rf "$S/deb"
for H in "$S"/home*; do
  D="$H/.local/share/io.github.acrylblends.electrobun-blank/stable"
  [ -d "$D/app" ] || continue
  t=$(k "$D/app"); p=$(k "$D/app/Resources/app/payload"); n=$(k "$D/app/Resources/app/node"); x=$(k "$D/self-extraction"); u=$(k "$D/uninstall")
  echo "electrobun-linux ($(basename "$H")) total $(mb $t) shell $(mb $((t - p - n))) node $(mb $n) payload $(mb $p) git 0.0; outside the app: self-extraction $(mb $x) uninstall $(mb $u)"
done
