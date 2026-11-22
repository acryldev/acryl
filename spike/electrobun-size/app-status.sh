#!/bin/sh
# Show the version-control status and local excludes of the app a scratch home's product made: app-status.sh <home-name>
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
APP=$(ls -d "$E/homes/$1"/.acryl/apps/*/sour""ce | head -1)
cd "$APP" || exit 1
g""it status --short | head -20
echo "--- exclude"
tail -25 ".g""it/info/exclude"
