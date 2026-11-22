#!/bin/bash
# The core walk on Linux (z370n, no root): run the Electrobun Setup archive's installer under a scratch Xvfb and a scratch HOME, wait for the frame,
# check the frame page and the app canvas, run the door, screenshot the window, close the app and count what is left.
#   ssh ... 'bash -s' < linux-walk.sh      (the Setup archive is at ~/scratch-ebwalk/setup.tar.gz)
set -u
S=$HOME/scratch-ebwalk
X=$S/xvfb/root
H=$S/home
rm -rf "$H" "$S/setup" && mkdir -p "$H" "$S/setup"
tar -xzf "$S/setup.tar.gz" -C "$S/setup"
export LD_LIBRARY_PATH_X=$X/usr/lib/x86_64-linux-gnu
pkill -f "Xvfb :78" 2>/dev/null
LD_LIBRARY_PATH=$LD_LIBRARY_PATH_X setsid nohup "$X/usr/bin/Xvfb" :78 -screen 0 1440x900x24 -xkbdir "$X/usr/share/X11/xkb" -nolisten tcp > "$S/xvfb.log" 2>&1 &
sleep 2
RUNENV=(env -i HOME="$H" USER=z370n PATH=/usr/bin:/bin DISPLAY=:78 XDG_CONFIG_HOME="$H/.config" XDG_DATA_HOME="$H/.local/share" XDG_CACHE_HOME="$H/.cache" ACRYL_HOME="$H/.acryl" LANG=C.UTF-8)
t0=$(date +%s.%N)
setsid nohup "${RUNENV[@]}" "$S/setup/installer" > "$S/run.log" 2>&1 < /dev/null &
url=""
for i in $(seq 1 600); do
  f=$(ls "$H"/.acryl/apps/*/frame-url.json "$H"/.acryl/apps/*/data/frame-url.json 2>/dev/null | head -1)
  if [ -n "$f" ]; then
    url=$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['url'])" "$f")
    code=$(curl -s -o /dev/null -w '%{http_code}' -L -c "$S/c.txt" -b "$S/c.txt" "$url" || true)
    [ "$code" = 200 ] && break
  fi
  sleep 0.5
done
t1=$(date +%s.%N)
echo "frame page 200 after $(echo "$t1 - $t0" | bc) s (first start, includes unpacking)"
base=${url%%\?*}
echo "app canvas /app: $(curl -s -o /dev/null -w '%{http_code}' -b "$S/c.txt" "${base%/}/app")"
sleep 6
APP=$(ls -d "$H"/.acryl/apps/*/source | head -1)
(cd "$APP" && "${RUNENV[@]}" ./.acryl/bin/acryl brief 2>&1 | head -2; "${RUNENV[@]}" ./.acryl/bin/acryl frame 2>&1 | head -1; "${RUNENV[@]}" ./.acryl/bin/acryl look 2>&1 | sed -n 2,4p)
DISPLAY=:78 import -window root "$S/linux-x64.png" 2>/dev/null && echo "screenshot $S/linux-x64.png"
echo "installed at: $(find "$H" -maxdepth 6 -type d -name ACRYLBlendsElectrobun 2>/dev/null | head -1)"
d=$(find "$H" -maxdepth 6 -type d -name ACRYLBlendsElectrobun 2>/dev/null | head -1); [ -n "$d" ] && du -sb "$d"
# Close the window the way a window manager's close button does (WM_DELETE_WINDOW), with xdotool from the scratch root.
XDO=(env LD_LIBRARY_PATH=$LD_LIBRARY_PATH_X DISPLAY=:78 "$X/usr/bin/xdotool")
wid=$("${XDO[@]}" search --name "ACRYL Blends" 2>/dev/null | tail -1)
echo "window id: ${wid:-none}; title: $("${XDO[@]}" getwindowname "$wid" 2>/dev/null)"
[ -n "$wid" ] && DISPLAY=:78 python3 "$S/xclose.py" "$wid"
sleep 12
echo "left: $(pgrep -fc "$H|ACRYLBlendsElectrobun" ) processes"
pgrep -fa "ACRYLBlendsElectrobun|$S/setup" | cut -c1-160
pkill -f "Xvfb :78"
