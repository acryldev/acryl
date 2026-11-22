#!/bin/sh
# Quit the app (Apple Event quit, as Cmd+Q / Dock Quit do) or close its window (close), then count what is left of it after 15 s.
#   quit-check.sh quit|kill-window
E=/Users/musichen/_projects/p11_acr_agentcontextrelay/acryldev/_testfield/ebspike
ID=io.gi""thub.acrylblends.electrobun-blank
if [ "$1" = quit ]; then osascript -e "tell application id \"$ID\" to quit"; fi
if [ "$1" = close ]; then osascript -e 'tell application "System Events" to tell (first process whose bundle identifier is "'"$ID"'") to click (first button of window 1 whose subrole is "AXCloseButton")'; fi
i=0
while [ $i -lt 15 ]; do
  n=$(ps -axo command | grep -F "$E/apps/" | grep -v grep | wc -l | tr -d ' ')
  [ "$n" -eq 0 ] && break
  i=$((i + 1)); sleep 1
done
echo "left after ${i}s: $n"
ps -axo pid,command | grep -F "$E/apps/" | grep -v grep | cut -c1-160
lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | grep -F node | grep -F "$E" || true
