#!/bin/bash
# Renders the YouTube channel banner (2560 x 1440). Needs Chrome and a network connection (Google Fonts).
set -e
cd "$(dirname "$0")"
SRC="$PWD"; OUT="$(cd .. && pwd)"
for c in "$CHROME" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" "$(command -v google-chrome || true)"; do
  [ -n "$c" ] && [ -x "$c" ] && CHROME="$c" && break
done
[ -x "$CHROME" ] || { echo "Chrome not found; set CHROME=/path/to/chrome" >&2; exit 1; }
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
if command -v cygpath >/dev/null; then BASE="file:///$(cygpath -m "$SRC")"; else BASE="file://$SRC"; fi
"$CHROME" --headless=new --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 \
  --virtual-time-budget=8000 --window-size=2560,1440 --screenshot="$(native "$OUT/banner.png")" "$BASE/banner.html" >/dev/null 2>&1
echo "Done: $OUT/banner.png"
