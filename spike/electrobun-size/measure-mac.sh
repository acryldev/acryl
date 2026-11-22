#!/bin/sh
# Installed size of a macOS DMG's app, by part, with du -sk (KiB on disk), printed as MB (1,000,000 bytes). An Electrobun app is unpacked the way
# its first start does (its Resources/*.tar.zst), so both sides are measured as they sit on disk after the first start. Starts nothing.
#   measure-mac.sh <dmg> <label>
set -eu
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
M="$E/measure/$2"
rm -rf "$M" && mkdir -p "$M/mnt" "$M/app"
hdiutil attach -nobrowse -readonly -mountpoint "$M/mnt" "$1" >/dev/null
cp -R "$M/mnt/"*.app "$M/app/"
hdiutil detach "$M/mnt" >/dev/null
A=$(ls -d "$M/app/"*.app)
Z=$(ls "$A/Contents/Resources/"*.tar.zst 2>/dev/null | head -1 || true)
if [ -n "$Z" ]; then
  mkdir -p "$M/unpacked" && zstd -dc "$Z" | tar -x -C "$M/unpacked" && A=$(ls -d "$M/unpacked/"*.app)
fi
mb() { echo "$1" | awk '{printf "%.1f", $1*1024/1e6}'; }
k() { [ -e "$1" ] && du -sk "$1" | cut -f1 || echo 0; }
total=$(k "$A")
if [ -d "$A/Contents/Frameworks/Electron Framework.framework" ]; then
  payload=$(k "$A/Contents/Resources/app"); git=$(k "$A/Contents/Resources/git"); node=0
else
  payload=$(k "$A/Contents/Resources/app/payload"); git=$(k "$A/Contents/Resources/app/vcs"); node=$(k "$A/Contents/Resources/app/node")
fi
shell=$((total - payload - git - node))
echo "$2 total $(mb $total) shell $(mb $shell) node $(mb $node) payload $(mb $payload) git $(mb $git) (MB, du -sk)"
rm -rf "$M"
