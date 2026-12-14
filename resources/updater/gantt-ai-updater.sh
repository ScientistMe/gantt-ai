#!/bin/bash
# Gantt AI — standalone updater (macOS/Linux).
# Runs as a DETACHED process, independent of the main app, so it can safely replace files
# the main app can no longer touch once it has exited. See docs/LIVE_UPDATE_PATTERN.md for
# the full design rationale — this script implements exactly the "updater script contract"
# documented there; keep the two in sync if you change this file.
#
# Usage: gantt-ai-updater.sh <zipPath> <installDir> <relaunchCommand> <watchPid> <logPath>
set -u

ZIP="$1"
INSTALL_DIR="$2"
RELAUNCH="$3"
WATCH_PID="$4"
LOG="$5"

exec >> "$LOG" 2>&1
echo "[$(date '+%Y-%m-%d %H:%M:%S')] updater started: zip=$ZIP installDir=$INSTALL_DIR watchPid=$WATCH_PID"

# Wait for the main app to fully exit (max ~30s) before touching any files — extracting over
# a directory the old process might still be reading/writing from would corrupt the install.
i=0
while kill -0 "$WATCH_PID" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -ge 60 ]; then
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] timeout waiting for pid $WATCH_PID to exit, aborting update"
    exit 1
  fi
  sleep 0.5
done

echo "[$(date '+%Y-%m-%d %H:%M:%S')] pid $WATCH_PID exited, extracting update"

if ! command -v unzip >/dev/null 2>&1; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] unzip not found on PATH, aborting update"
  exit 1
fi

# Overwrite-in-place, not remove-then-extract: a failure partway through still leaves a
# runnable app (possibly a mix of old/new files) rather than no app at all. Files only present
# in the OLD version are left behind as harmless orphans — a known v1 limitation, see the
# pattern doc.
if ! unzip -oq "$ZIP" -d "$INSTALL_DIR"; then
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] extraction failed, aborting relaunch"
  exit 1
fi

# zip doesn't always preserve the executable bit faithfully across all zip/unzip
# implementations — restore it explicitly for anything that looks like the app binary.
find "$INSTALL_DIR" -maxdepth 1 -type f -name "*-bin" -exec chmod +x {} \; 2>/dev/null
find "$INSTALL_DIR" -maxdepth 1 -type f -name "Gantt AI-bin" -exec chmod +x {} \; 2>/dev/null

echo "[$(date '+%Y-%m-%d %H:%M:%S')] extraction complete, relaunching: $RELAUNCH"
eval "$RELAUNCH" >/dev/null 2>&1 &
disown

rm -f "$ZIP"
echo "[$(date '+%Y-%m-%d %H:%M:%S')] update complete"
exit 0
