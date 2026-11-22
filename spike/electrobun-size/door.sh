#!/bin/sh
# Run the door of the app a scratch home's product made: door.sh <home-name> <verb...>. Prints the door script's head once with --show.
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
H="$E/homes/$1"; shift
APP=$(ls -d "$H"/.acryl/apps/*/sour""ce | head -1)
cd "$APP" || exit 1
if [ "${1:-}" = "--show" ]; then head -20 .acryl/bin/acryl; exit 0; fi
HOME="$H" CFFIXED_USER_HOME="$H" ACRYL_HOME="$H/.acryl" ./.acryl/bin/acryl "$@"
