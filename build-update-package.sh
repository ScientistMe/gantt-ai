#!/bin/bash
# Gantt AI — build minimal per-platform update packages for the live-update feature
# (see docs/LIVE_UPDATE_PATTERN.md). Run AFTER ./build-package.sh has produced dist/gantt-ai/
# for the version being published. Output: dist/update-packages/gantt-ai-update-<platform>.zip
# — small zips containing ONLY the files an already-installed copy needs replaced in place,
# not the full multi-platform dist/ folder.
set -e
cd "$(dirname "$0")"

DIST="dist/gantt-ai"
OUT="dist/update-packages"

if [ ! -d "$DIST" ]; then
    echo "dist/gantt-ai non trovato — esegui prima ./build-package.sh"
    exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"

# macOS: everything the updater unzips into <App>.app/Contents/Resources in place.
if [ -d "$DIST/Gantt AI.app/Contents/Resources" ]; then
    STAGE=$(mktemp -d)
    cp "$DIST/Gantt AI.app/Contents/Resources/Gantt AI-bin" "$STAGE/"
    cp "$DIST/Gantt AI.app/Contents/Resources/resources.neu" "$STAGE/"
    [ -f "$DIST/Gantt AI.app/Contents/Resources/AppIcon.icns" ] && cp "$DIST/Gantt AI.app/Contents/Resources/AppIcon.icns" "$STAGE/"
    (cd "$STAGE" && zip -rq "$OLDPWD/$OUT/gantt-ai-update-darwin.zip" .)
    rm -rf "$STAGE"
    echo "  darwin: $OUT/gantt-ai-update-darwin.zip"
fi

# Linux: binary + resources.neu, flat (same convention as the .desktop launchers: cd into
# the install dir before exec). UNVERIFIED — no Linux test environment for this project.
if [ -f "$DIST/Gantt AI_linux_x64" ]; then
    STAGE=$(mktemp -d)
    cp "$DIST/Gantt AI_linux_x64" "$STAGE/"
    cp "$DIST/resources.neu" "$STAGE/"
    (cd "$STAGE" && zip -rq "$OLDPWD/$OUT/gantt-ai-update-linux.zip" .)
    rm -rf "$STAGE"
    echo "  linux: $OUT/gantt-ai-update-linux.zip"
fi

# Windows: binary + resources.neu, flat. UNVERIFIED — no Windows test environment.
if [ -f "$DIST/Gantt AI.exe" ]; then
    STAGE=$(mktemp -d)
    cp "$DIST/Gantt AI.exe" "$STAGE/"
    cp "$DIST/resources.neu" "$STAGE/"
    (cd "$STAGE" && zip -rq "$OLDPWD/$OUT/gantt-ai-update-win32.zip" .)
    rm -rf "$STAGE"
    echo "  win32: $OUT/gantt-ai-update-win32.zip"
fi

echo "Update packages pronti in $OUT/"
