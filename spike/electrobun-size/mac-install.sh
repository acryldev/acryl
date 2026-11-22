#!/bin/sh
# Install a DMG's app into the spike's scratch Applications folder (never /Applications) and print its size.
#   mac-install.sh <dmg>
set -eu
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
mkdir -p "$E/apps" "$E/mnt"
hdiutil attach -nobrowse -readonly -mountpoint "$E/mnt" "$1" >/dev/null
rm -rf "$E/apps/"*.app
cp -R "$E/mnt/"*.app "$E/apps/"
hdiutil detach "$E/mnt" >/dev/null
ls "$E/apps"
du -sk "$E/apps/"*.app
