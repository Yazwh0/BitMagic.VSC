#!/usr/bin/env bash
# Makes a BitMagic extension icon: the butterfly with a label along the bottom, 128x128.
#
#   ./make-icon.sh <label> <output.png>
#   ./make-icon.sh Docs ../../../../BitMagic.X16Documentation/icon.png
#
# See ICONS.md for the look and the labels in use. Needs Edge or Chrome (run headless to draw it).

set -euo pipefail

label="${1:?usage: make-icon.sh <label> <output.png>}"
out="${2:?usage: make-icon.sh <label> <output.png>}"
here="$(cd "$(dirname "$0")" && pwd)"

browser=""
for b in "${BROWSER_EXE:-}" \
    "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
    "/c/Program Files/Microsoft/Edge/Application/msedge.exe" \
    "/c/Program Files/Google/Chrome/Application/chrome.exe" \
    "$(command -v microsoft-edge 2>/dev/null || true)" \
    "$(command -v google-chrome 2>/dev/null || true)" \
    "$(command -v chromium 2>/dev/null || true)"; do
    if [ -n "$b" ] && [ -x "$b" ]; then browser="$b"; break; fi
done
[ -n "$browser" ] || { echo "Edge or Chrome is needed (or set BROWSER_EXE)" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# the butterfly goes in as a data URL, so the canvas can be read back
butterfly="$(base64 -w0 "$here/butterfly.png")"
label_js="$(printf '%s' "$label" | sed 's/\\/\\\\/g; s/"/\\"/g')"

sed -e "s|@@BUTTERFLY@@|$butterfly|" -e "s|@@LABEL@@|$label_js|" "$here/make-icon.html" > "$work/icon.html"

page="$work/icon.html"
if command -v cygpath >/dev/null; then page="$(cygpath -m "$page")"; fi

result="$("$browser" --headless=new --disable-gpu --virtual-time-budget=3000 --dump-dom "file:///$page" 2>/dev/null)"

problem="$(printf '%s' "$result" | grep -o '<pre id="out">error: [^<]*' | sed 's#<pre id="out">##' || true)"
if [ -n "$problem" ]; then echo "$problem" >&2; exit 1; fi

printf '%s' "$result" \
    | grep -o 'data:image/png;base64,[A-Za-z0-9+/=]*' \
    | sed 's#data:image/png;base64,##' \
    | base64 -d > "$out"

[ -s "$out" ] || { echo "the browser didn't draw the icon" >&2; exit 1; }
echo "Made $out ($label)"
