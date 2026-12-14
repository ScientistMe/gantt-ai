#!/bin/bash
# Gantt AI — builds the 3 MINIMAL per-platform live-update zips from an already-built
# dist/gantt-ai/ (run build-package.sh first). Per docs/LIVE_UPDATE_PATTERN.md: these are
# NOT the full multi-platform distribution bundle offered on the website — just what the
# updater script needs to overwrite in-place (platform binary + resources.neu, + the .icns
# on macOS). Output: dist/update-packages/gantt-ai-update-<platform>.zip
set -e
cd "$(dirname "$0")/.."

SRC="$(pwd)/dist/gantt-ai"
OUT="$(pwd)/dist/update-packages"
[ -d "$SRC" ] || { echo "dist/gantt-ai non trovato — esegui prima ./build-package.sh"; exit 1; }
rm -rf "$OUT"
mkdir -p "$OUT"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# darwin: binary + icon live inside the .app bundle's own Contents/Resources
mkdir -p "$TMP/darwin"
cp "$SRC/Gantt AI.app/Contents/Resources/Gantt AI-bin" "$TMP/darwin/"
cp "$SRC/Gantt AI.app/Contents/Resources/AppIcon.icns" "$TMP/darwin/"
cp "$SRC/Gantt AI.app/Contents/Resources/resources.neu" "$TMP/darwin/"
(cd "$TMP/darwin" && zip -q -X "$OUT/gantt-ai-update-darwin.zip" *)

# win32 / linux: binary + resources.neu sit flat next to each other in dist/gantt-ai
mkdir -p "$TMP/win32"
cp "$SRC/Gantt AI.exe" "$TMP/win32/"
cp "$SRC/resources.neu" "$TMP/win32/"
(cd "$TMP/win32" && zip -q -X "$OUT/gantt-ai-update-win32.zip" *)

mkdir -p "$TMP/linux"
cp "$SRC/Gantt AI_linux_x64" "$TMP/linux/"
cp "$SRC/resources.neu" "$TMP/linux/"
(cd "$TMP/linux" && zip -q -X "$OUT/gantt-ai-update-linux.zip" *)

echo "Update package pronti in $OUT/:"
ls -la "$OUT"
