# Gantt AI - Build Pacchetto (PowerShell / Windows)
# Uso: .\build-package.ps1 [-Bump major|minor|patch|none]   (default: patch)
param(
    [ValidateSet('major','minor','patch','none')]
    [string]$Bump = 'patch'
)

function Get-CurrentVersion {
    $content = Get-Content -Raw neutralino.config.json
    $match = [regex]::Match($content, '"version"\s*:\s*"([0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.]+)?)"')
    if (-not $match.Success) {
        throw "Impossibile leggere la versione da neutralino.config.json"
    }
    return $match.Groups[1].Value
}

function Bump-Version([string]$version, [string]$bump) {
    $preRelease = ""
    if ($version -match '^(\d+\.\d+\.\d+)(.*)$') {
        $baseVersion = $matches[1]
        $preRelease = $matches[2]
    } else {
        $baseVersion = $version
    }
    $parts = $baseVersion.Split('.') | ForEach-Object { [int]$_ }
    switch ($bump) {
        'major' { $parts[0]++; $parts[1]=0; $parts[2]=0 }
        'minor' { $parts[1]++; $parts[2]=0 }
        'patch' { $parts[2]++ }
        'none' { }
    }
    return "$($parts[0]).$($parts[1]).$($parts[2])$preRelease"
}

function Update-FileVersion([string]$path, [string]$newVersion) {
    if (-not (Test-Path $path)) { return }
    $content = Get-Content -Raw $path
    $versionPattern = '\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?'
    $content = [regex]::Replace($content, '("version"\s*:\s*")' + $versionPattern + '(")', '${1}' + $newVersion + '${2}')
    $content = [regex]::Replace($content, '("APP_VERSION"\s*:\s*")' + $versionPattern + '(")', '${1}' + $newVersion + '${2}')
    $content = [regex]::Replace($content, 'v' + $versionPattern, 'v' + $newVersion)
    Set-Content -Path $path -Value $content
}

$currentVersion = Get-CurrentVersion
$newVersion = Bump-Version $currentVersion $Bump
$zipName = "Gantt-AI-v$newVersion.zip"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Gantt AI v$newVersion - Build Pacchetto" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Bump: $Bump ($currentVersion -> $newVersion)" -ForegroundColor Yellow

Write-Host "[0/4] Pulizia dist..." -ForegroundColor Yellow
Remove-Item -Recurse -Force "dist\gantt-ai" -ErrorAction SilentlyContinue
Get-ChildItem -Path "dist" -Filter "Gantt-AI-v*.zip" -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue

Update-FileVersion 'neutralino.config.json' $newVersion
Update-FileVersion 'package.json' $newVersion
Update-FileVersion 'build-package.sh' $newVersion

Write-Host "[1/4] Building Neutralino app..." -ForegroundColor Yellow
& npx neu build
if ($LASTEXITCODE -ne 0) {
    Write-Host "ERRORE: Build fallita!" -ForegroundColor Red
    Read-Host "Premi INVIO per uscire"
    exit 1
}

Write-Host "[1.5/4] Rinomina binari..." -ForegroundColor Yellow
$distDir = 'dist\gantt-ai'
$binMap = @{
    'gantt-ai-win_x64.exe' = 'Gantt AI.exe'
    'gantt-ai-linux_x64' = 'Gantt AI_linux_x64'
    'gantt-ai-linux_arm64' = 'Gantt AI_linux_arm64'
    'gantt-ai-linux_armhf' = 'Gantt AI_linux_armhf'
    'gantt-ai-mac_x64' = 'Gantt AI_mac_x64'
    'gantt-ai-mac_arm64' = 'Gantt AI_mac_arm64'
    'gantt-ai-mac_universal' = 'Gantt AI_mac_universal'
}
foreach ($oldName in $binMap.Keys) {
    $oldPath = Join-Path $distDir $oldName
    $newPath = Join-Path $distDir $binMap[$oldName]
    if (Test-Path $oldPath) {
        if (Test-Path $newPath) { Remove-Item -Force $newPath }
        Rename-Item -Force $oldPath $binMap[$oldName]
    }
}

Write-Host "[2/4] Icone per altri OS..." -ForegroundColor Yellow
$iconPng = "resources\icons\appIcon-256.png"
if (Test-Path $iconPng) {
    @('linux_x64','linux_arm64','linux_armhf','mac_x64','mac_arm64','mac_universal') | ForEach-Object {
        if (Test-Path "$distDir\Gantt AI_$_") {
            Copy-Item -Force $iconPng "$distDir\Gantt AI_$_.png"
        }
    }
}

# Desktop entries per Linux
$desktopBase = "[Desktop Entry]`nName=Gantt AI`nType=Application`nTerminal=false`nCategories=Office;ProjectManagement;`n"
@(
    @{ Arch = 'linux_x64' ; Exec = './Gantt AI_linux_x64' ; Icon = 'Gantt AI_linux_x64' },
    @{ Arch = 'linux_arm64' ; Exec = './Gantt AI_linux_arm64' ; Icon = 'Gantt AI_linux_arm64' },
    @{ Arch = 'linux_armhf' ; Exec = './Gantt AI_linux_armhf' ; Icon = 'Gantt AI_linux_armhf' }
) | ForEach-Object {
    $content = $desktopBase + "Exec=$($_.Exec)`nIcon=$($_.Icon)`n"
    Set-Content -Path "$distDir\Gantt AI_$($_.Arch).desktop" -Value $content
}

# macOS launch script (chmod + quarantine removal + auto-detect arch)
$macLauncher = @'
#!/bin/bash
# Gantt AI - macOS Launcher
cd "$(dirname "$0")"
for bin in "Gantt AI_mac_universal" "Gantt AI_mac_arm64" "Gantt AI_mac_x64"; do
    [ -f "$bin" ] && chmod +x "$bin" && xattr -rd com.apple.quarantine "$bin" 2>/dev/null
done
ARCH=$(uname -m)
if [ -f "Gantt AI_mac_universal" ]; then
    exec "./Gantt AI_mac_universal"
elif [ "$ARCH" = "arm64" ] && [ -f "Gantt AI_mac_arm64" ]; then
    exec "./Gantt AI_mac_arm64"
elif [ -f "Gantt AI_mac_x64" ]; then
    exec "./Gantt AI_mac_x64"
else
    echo "Errore: nessun binario macOS trovato nella stessa cartella."
    exit 1
fi
'@
$macLauncher | Set-Content -Path "$distDir\launch-mac.sh" -Encoding utf8 -NoNewline
# CRLF -> LF (obbligatorio per bash su macOS/Linux)
$rawBytes = [System.IO.File]::ReadAllBytes("$distDir\launch-mac.sh")
$lfBytes  = ($rawBytes | Where-Object { $_ -ne 13 })
[System.IO.File]::WriteAllBytes("$distDir\launch-mac.sh", [byte[]]$lfBytes)

Write-Host "[3/4] Applicando icona all'eseguibile Windows..." -ForegroundColor Yellow
$exePath = "$distDir\Gantt AI.exe"
$iconPath = "resources\icons\appIcon.ico"
if (-not (Test-Path $exePath)) {
    Write-Host "ATTENZIONE: Eseguibile non trovato: $exePath" -ForegroundColor Yellow
} elseif (-not (Test-Path $iconPath)) {
    Write-Host "ATTENZIONE: Icona non trovata: $iconPath" -ForegroundColor Yellow
} else {
    Start-Sleep -Milliseconds 500
    Write-Host "  - Impostazione icona..." -ForegroundColor Gray
    $result = & .\rcedit.exe $exePath --set-icon $iconPath 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ATTENZIONE: Errore applicazione icona" -ForegroundColor Yellow
    } else {
        Write-Host "  Icona applicata con successo" -ForegroundColor Green
    }
    Write-Host "  - Impostazione metadati..." -ForegroundColor Gray
    $result = & .\rcedit.exe $exePath --set-version-string "CompanyName" "Gantt AI" --set-version-string "FileDescription" "Gantt AI" --set-version-string "ProductName" "Gantt AI" --set-version-string "LegalCopyright" "(c) 2026 Gantt AI" --set-file-version "$newVersion.0" --set-product-version "$newVersion.0" 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  ATTENZIONE: Errore impostazione metadati" -ForegroundColor Yellow
    } else {
        Write-Host "  Metadati applicati con successo" -ForegroundColor Green
    }
}

Write-Host "[4/4] Creando archivio ZIP..." -ForegroundColor Yellow
Remove-Item -Force "dist\$zipName" -ErrorAction SilentlyContinue
Compress-Archive -Path "$distDir\*" -DestinationPath "dist\$zipName" -Force

# Cartella Latest per test rapidi
$latestDir = "dist\Gantt-AI-Latest"
New-Item -ItemType Directory -Force $latestDir | Out-Null
Get-ChildItem -Path $distDir -Recurse -File | ForEach-Object {
    $relative = $_.FullName.Substring((Resolve-Path $distDir).Path.Length).TrimStart('\','/')
    $target = Join-Path $latestDir $relative
    $targetDir = Split-Path $target -Parent
    if (-not (Test-Path $targetDir)) { New-Item -ItemType Directory -Force $targetDir | Out-Null }
    try { Copy-Item -Path $_.FullName -Destination $target -Force } catch {
        Write-Host "  Impossibile aggiornare $relative (forse in uso)" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  BUILD COMPLETATO!" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Pacchetto disponibile in: $distDir\" -ForegroundColor Green
Write-Host "Eseguibile: $distDir\Gantt AI.exe" -ForegroundColor Green
Write-Host "ZIP: dist\$zipName" -ForegroundColor Green
Write-Host ""
Write-Host "NOTA: al primo avvio configura il PAT Azure DevOps con il bottone ⚙️." -ForegroundColor Yellow
Read-Host "Premi INVIO per chiudere"
