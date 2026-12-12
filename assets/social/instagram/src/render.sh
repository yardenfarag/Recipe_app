#!/bin/bash
# Renders the six Instagram profile tiles (1080 x 1350, 4:5: Instagram's tallest post) and a preview of how they sit in the grid.
# Files are numbered in upload order: Instagram puts the newest post top-left, so upload-1 is the
# bottom-right tile and upload-6 the top-left one. Needs Chrome and a network connection (Google Fonts).
set -e
cd "$(dirname "$0")"
SRC="$PWD"; OUT="$(cd .. && pwd)"
for c in "$CHROME" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/c/Program Files/Google/Chrome/Application/chrome.exe" "$(command -v google-chrome || true)"; do
  [ -n "$c" ] && [ -x "$c" ] && CHROME="$c" && break
done
[ -x "$CHROME" ] || { echo "Chrome not found; set CHROME=/path/to/chrome" >&2; exit 1; }
if command -v cygpath >/dev/null; then BASE="file:///$(cygpath -m "$SRC")"; else BASE="file://$SRC"; fi
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
shot() { # page#hash w h out
  "$CHROME" --headless=new --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 \
    --virtual-time-budget=8000 --window-size="$2,$3" --screenshot="$(native "$4")" "$BASE/$1" >/dev/null 2>&1
}
for t in 0 1 2 3 4 5; do
  shot "grid.html#tile=$t" 1080 1350 "$OUT/upload-$((6 - t)).png"
done
shot "preview.html" 1080 963 "$SRC/preview.png"
echo "Done: $OUT"
