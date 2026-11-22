#!/bin/sh
# The core walk on macOS for the scratch-installed app (second start, already unpacked): start it with a scratch HOME, time to the frame address,
# the frame page and the app canvas answer, the door answers, a window screenshot, then close the window and count what is left.
#   walk-mac.sh <home-name> <screenshot.png>
HERE=$(cd "$(dirname "$0")" && pwd)
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
H="$E/homes/$1"
t0=$(perl -MTime::HiRes=time -e 'printf "%.2f", time')
sh "$HERE/mac-launch.sh" "$1" &
url=""
i=0
while [ $i -lt 600 ]; do
  f=$(ls "$H"/.acryl/apps/*/frame-url.json "$H"/.acryl/apps/*/data/frame-url.json 2>/dev/null | head -1)
  if [ -n "$f" ]; then
    url=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['url'])" "$f")
    code=$(curl -s -o /dev/null -w '%{http_code}' -L -c /tmp/ebwalk.cookie -b /tmp/ebwalk.cookie "$url" || true)
    [ "$code" = 200 ] && break
  fi
  i=$((i + 1)); sleep 0.2
done
t1=$(perl -MTime::HiRes=time -e 'printf "%.2f", time')
echo "frame page 200 after $(echo "$t1 - $t0" | bc) s"
base=$(echo "$url" | sed 's/[?].*//')
echo "app canvas /app: $(curl -s -o /dev/null -w '%{http_code}' -b /tmp/ebwalk.cookie "${base%/}/app")"
rm -f /tmp/ebwalk.cookie
sleep 4
sh "$HERE/door.sh" "$1" brief 2>&1 | head -2
sh "$HERE/door.sh" "$1" frame 2>&1 | head -1
sh "$HERE/door.sh" "$1" look 2>&1 | sed -n 2,4p
pid=""
wid=$(for p in $(pgrep -f "$E/apps/.*/MacOS/bun"); do "$E/bin/winid" "$p"; done | grep -F "(Electrobun)" | awk "{print \$1}" | head -1)
[ -n "$wid" ] && screencapture -x -o -l"$wid" "$2" && echo "screenshot $2"
sh "$HERE/quit-check.sh" close
