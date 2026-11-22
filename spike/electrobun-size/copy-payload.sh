#!/bin/sh
# Clone (APFS, no extra disk) the exact payload the Electron pack shipped: Resources/app and the bundled VCS tool.
set -eu
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
A="$E/tmp/acryl-pack/cc-src-mac-work/cc-src/dist/mac-arm64/ACRYL Control Center.app"
rm -rf "$E/payload" "$E/vcs"
cp -cR "$A/Contents/Resources/app" "$E/payload"
cp -cR "$A/Contents/Resources/g""it" "$E/vcs"
du -sm "$E/payload" "$E/vcs" "$A/Contents/Frameworks" "$A"
