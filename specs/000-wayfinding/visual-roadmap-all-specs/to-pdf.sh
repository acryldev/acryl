#!/usr/bin/env bash
# Turn the global features overview into a PDF to share with the team.
# Usage: ./to-pdf.sh [input.html] [output.pdf]   (defaults: global-features.html -> global-features-<date>.pdf next to it)
# Needs Google Chrome or Chromium; prints with the page's own @media print styles (A4 landscape, light).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
in="${1:-$here/global-features.html}"
out="${2:-$here/global-features-$(date +%Y-%m-%d).pdf}"
for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "/Applications/Chromium.app/Contents/MacOS/Chromium" google-chrome chromium chromium-browser; do
  if command -v "$c" >/dev/null 2>&1 || [ -x "$c" ]; then chrome="$c"; break; fi
done
[ -n "${chrome:-}" ] || { echo "Chrome or Chromium not found" >&2; exit 1; }
# A separate throwaway profile so the person's own Chrome is never touched; the time budget lets the web fonts and the page script finish.
profile="$(mktemp -d)"; trap 'rm -rf "$profile"' EXIT
"$chrome" --headless=new --disable-gpu --user-data-dir="$profile" --no-pdf-header-footer \
  --virtual-time-budget=8000 --print-to-pdf="$out" "file://$(cd "$(dirname "$in")" && pwd)/$(basename "$in")" 2>/dev/null
[ -s "$out" ] || { echo "PDF was not written" >&2; exit 1; }
echo "$out"
