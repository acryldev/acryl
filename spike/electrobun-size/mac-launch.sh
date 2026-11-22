#!/bin/sh
# Start the scratch-installed app's launcher with a scratch HOME (through scratch.sh) and log its output.
#   mac-launch.sh <home-name>
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
HERE=$(dirname "$0")
APP=$(ls -d "$E/apps/"*.app | head -1)
exec sh "$HERE/scratch.sh" "$1" "$APP/Contents/MacOS/launcher" > "$E/launch-$1.log" 2>&1
