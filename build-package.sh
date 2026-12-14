#!/bin/bash
# Gantt AI — Build pacchetto (macOS/Linux)
# Uso: ./build-package.sh [major|minor|patch|none]   (default: patch)
set -e
cd "$(dirname "$0")"

BUMP="${1:-patch}"

current_version() {
    grep -o '"version"[[:space:]]*:[[:space:]]*"[0-9]*\.[0-9]*\.[0-9]*[^"]*"' neutralino.config.json | head -1 | grep -o '[0-9]*\.[0-9]*\.[0-9]*[^"]*'
}

bump_version() {
    local v="$1" bump="$2"
    local base pre
    base=$(echo "$v" | grep -o '^[0-9]*\.[0-9]*\.[0-9]*')
    pre="${v#$base}"
    IFS='.' read -r MA MI PA <<< "$base"
    case "$bump" in
        major) MA=$((MA+1)); MI=0; PA=0;;
        minor) MI=$((MI+1)); PA=0;;
        patch) PA=$((PA+1));;
        none) ;;
        *) echo "Bump non valido: $bump (usa major|minor|patch|none)"; exit 1;;
    esac
    echo "${MA}.${MI}.${PA}${pre}"
}

update_file_version() {
    local path="$1" newv="$2"
    [ -f "$path" ] || return 0
    # JSON "version" / "APP_VERSION" fields + any vX.Y.Z label
    sed -i '' -E \
        -e "s/(\"version\"[[:space:]]*:[[:space:]]*\")[0-9]+\.[0-9]+\.[0-9]+[^\"]*(\")/\1${newv}\2/" \
        -e "s/(\"APP_VERSION\"[[:space:]]*:[[:space:]]*\")[0-9]+\.[0-9]+\.[0-9]+[^\"]*(\")/\1${newv}\2/" \
        -e "s/v[0-9]+\.[0-9]+\.[0-9]+(-[a-zA-Z0-9.]+)?/v${newv}/g" \
        "$path"
}

CURRENT=$(current_version)
NEW=$(bump_version "$CURRENT" "$BUMP")
ZIP_NAME="Gantt-AI-v${NEW}.zip"

echo "========================================"
echo "  Gantt AI v${NEW} — Build Pacchetto"
echo "========================================"
echo ""
echo "Bump: ${BUMP} (${CURRENT} -> ${NEW})"

echo "[0/4] Pulizia dist..."
rm -rf "dist/gantt-ai"
rm -f dist/Gantt-AI-v*.zip

# Aggiorna versioni in tutti i file
update_file_version neutralino.config.json "$NEW"
update_file_version package.json "$NEW"
update_file_version build-package.ps1 "$NEW"

echo "[1/4] Building Neutralino app..."
npx neu build

echo "[1.5/4] Rinomina binari..."
DIST="dist/gantt-ai"
declare -a MAP=(
    "gantt-ai-win_x64.exe|Gantt AI.exe"
    "gantt-ai-linux_x64|Gantt AI_linux_x64"
    "gantt-ai-linux_arm64|Gantt AI_linux_arm64"
    "gantt-ai-linux_armhf|Gantt AI_linux_armhf"
    "gantt-ai-mac_x64|Gantt AI_mac_x64"
    "gantt-ai-mac_arm64|Gantt AI_mac_arm64"
    "gantt-ai-mac_universal|Gantt AI_mac_universal"
)
for pair in "${MAP[@]}"; do
    OLD="${pair%%|*}"; NEWN="${pair##*|}"
    [ -f "$DIST/$OLD" ] && mv -f "$DIST/$OLD" "$DIST/$NEWN"
done

echo "[2/4] Icone e desktop entries..."
ICON="resources/icons/appIcon-256.png"
if [ -f "$ICON" ]; then
    for arch in linux_x64 linux_arm64 linux_armhf; do
        [ -f "$DIST/Gantt AI_${arch}" ] && cp -f "$ICON" "$DIST/Gantt AI_${arch}.png"
    done
fi
for arch in linux_x64 linux_arm64 linux_armhf; do
    if [ -f "$DIST/Gantt AI_${arch}" ]; then
        cat > "$DIST/Gantt AI_${arch}.desktop" <<EOF
[Desktop Entry]
Name=Gantt AI
Type=Application
Terminal=false
Categories=Office;ProjectManagement;
Exec=./Gantt AI_${arch}
Icon=Gantt AI_${arch}
EOF
    fi
done

echo "[3/4] Bundle .app per macOS..."
# A loose renamed binary still shows its own FILENAME as the app identity everywhere in
# macOS (menu bar, Dock, Cmd+Tab, Activity Monitor) — only a real .app bundle with a
# proper Info.plist fixes that. CFBundleExecutable is a small wrapper script (NOT the
# Neutralino binary itself): the binary's resources.neu resolution has only ever been
# tested/verified relative to the CWD it's launched from (see the old launch-mac.sh, which
# worked by cd-ing first) — Finder launches a .app with an unspecified CWD, so the wrapper
# guarantees the same known-good cd-then-exec invocation regardless of how it's opened.
APP="$DIST/Gantt AI.app"
UNIVERSAL_BIN="$DIST/Gantt AI_mac_universal"
if [ -f "$UNIVERSAL_BIN" ]; then
    mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

    cat > "$APP/Contents/MacOS/Gantt AI" <<'EOF'
#!/bin/bash
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../Resources" && pwd)"
cd "$DIR"
chmod +x "./Gantt AI-bin" 2>/dev/null
exec "./Gantt AI-bin"
EOF
    chmod +x "$APP/Contents/MacOS/Gantt AI"

    mv -f "$UNIVERSAL_BIN" "$APP/Contents/Resources/Gantt AI-bin"
    chmod +x "$APP/Contents/Resources/Gantt AI-bin"
    cp -f "$DIST/resources.neu" "$APP/Contents/Resources/resources.neu"
    [ -f "resources/icons/appIcon.icns" ] && cp -f "resources/icons/appIcon.icns" "$APP/Contents/Resources/AppIcon.icns"

    cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>CFBundleName</key><string>Gantt AI</string>
	<key>CFBundleDisplayName</key><string>Gantt AI</string>
	<key>CFBundleIdentifier</key><string>com.ganttai.app</string>
	<key>CFBundleExecutable</key><string>Gantt AI</string>
	<key>CFBundleIconFile</key><string>AppIcon</string>
	<key>CFBundlePackageType</key><string>APPL</string>
	<key>CFBundleShortVersionString</key><string>${NEW}</string>
	<key>CFBundleVersion</key><string>${NEW}</string>
	<key>NSHighResolutionCapable</key><true/>
	<key>LSMinimumSystemVersion</key><string>10.13</string>
	<key>NSHumanReadableCopyright</key><string>© 2026 Gantt AI</string>
</dict>
</plist>
PLIST

    # Superseded by the .app bundle — remove the loose per-arch binaries/icons.
    rm -f "$DIST/Gantt AI_mac_x64" "$DIST/Gantt AI_mac_arm64" "$DIST/Gantt AI_mac_x64.png" "$DIST/Gantt AI_mac_arm64.png" "$DIST/Gantt AI_mac_universal.png"

    # Unsigned app (no Apple Developer ID) → Gatekeeper blocks it on first launch with
    # "unidentified developer" until quarantine is stripped once. A double-clickable
    # one-time unlock script is friendlier than asking users to open a Terminal.
    cat > "$DIST/Sblocca e avvia Gantt AI.command" <<'EOF'
#!/bin/bash
cd "$(dirname "$0")"
xattr -cr "Gantt AI.app" 2>/dev/null
chmod +x "Gantt AI.app/Contents/MacOS/Gantt AI" "Gantt AI.app/Contents/Resources/Gantt AI-bin" 2>/dev/null
echo "Blocco di sicurezza rimosso. Avvio Gantt AI..."
open "Gantt AI.app"
EOF
    chmod +x "$DIST/Sblocca e avvia Gantt AI.command"

    echo "  Gantt AI.app creato"
else
    echo "  ATTENZIONE: binario mac_universal non trovato, salto il bundle .app"
fi

echo "[4/4] Creando archivio ZIP..."
( cd "$DIST" && zip -qr "../${ZIP_NAME}" . )

# Cartella Latest per test rapidi (mantieni eventuali file di configurazione locali)
LATEST="dist/Gantt-AI-Latest"
mkdir -p "$LATEST"
rsync -a --exclude 'settings.json' --exclude 'secret.json' --exclude 'cache.json' "$DIST/" "$LATEST/"

echo ""
echo "========================================"
echo "  BUILD COMPLETATO!"
echo "========================================"
echo ""
echo "Pacchetto disponibile in: $DIST/"
echo "ZIP: dist/${ZIP_NAME}"
echo ""
echo "NOTA: al primo avvio configura il PAT Azure DevOps con il bottone ⚙️."
