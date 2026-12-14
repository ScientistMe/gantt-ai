# Gantt AI — standalone updater (Windows). UNVERIFIED: this project's dev/test environment is
# macOS only, this script has never been run on a real Windows machine. It's a best-effort
# mirror of gantt-ai-updater.sh's logic (same contract, see docs/LIVE_UPDATE_PATTERN.md) —
# treat any real-world discrepancy as a bug in THIS file, not in the pattern, and update the
# pattern doc once verified.
#
# Usage: powershell -ExecutionPolicy Bypass -File gantt-ai-updater.ps1 <zipPath> <installDir> <relaunchCommand> <watchPid> <logPath>
param(
  [Parameter(Mandatory=$true)][string]$ZipPath,
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$RelaunchCommand,
  [Parameter(Mandatory=$true)][int]$WatchPid,
  [Parameter(Mandatory=$true)][string]$LogPath
)

function Write-Log($msg) {
  $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Add-Content -Path $LogPath -Value "[$ts] $msg"
}

# Logged BEFORE anything else runs — if a future change to how this script is invoked ever
# breaks parameter binding again (see TODO 32: a doubled-quotes bug in the JS caller made
# -RelaunchCommand malformed, and PowerShell mandatory-parameter binding failures happen
# before the script body executes at all, so nothing below this line would ever have run,
# and nothing would have been logged either — this line is the only thing that could have
# caught that class of failure from inside the script itself).
Write-Log "updater started: zip=$ZipPath installDir=$InstallDir watchPid=$WatchPid relaunch=$RelaunchCommand"

# Everything else wrapped in try/catch as a safety net — an uncaught exception anywhere below
# (Get-Process, Start-Process, Remove-Item, ...) would otherwise terminate the script silently
# with nothing in the log explaining why, same diagnosability gap as an unbound parameter.
try {
  # Wait for the main app to fully exit (max ~30s) before touching any files.
  $waited = 0
  while ($true) {
    $proc = Get-Process -Id $WatchPid -ErrorAction SilentlyContinue
    if (-not $proc) { break }
    if ($waited -ge 30) {
      Write-Log "timeout waiting for pid $WatchPid to exit, aborting update"
      exit 1
    }
    Start-Sleep -Milliseconds 500
    $waited += 0.5
  }

  Write-Log "pid $WatchPid exited, extracting update"

  # Overwrite-in-place, same rationale as the shell version: a failed mid-extraction still
  # leaves a runnable app rather than none.
  Expand-Archive -Path $ZipPath -DestinationPath $InstallDir -Force

  # Files extracted from a zip that was itself downloaded over the network carry Windows'
  # Mark-of-the-Web (a hidden Zone.Identifier stream marking them "from the internet").
  # Launching such a file normally triggers a SmartScreen consent prompt — but this script
  # runs with no visible desktop, so that prompt can never be shown, and CreateProcess fails
  # with plain "Access is denied" instead (this is exactly the error a real run produced here,
  # right after this same extraction step). Unblock-File strips that marker so the relaunch
  # below doesn't hit it. Recurse because DLLs/resources next to the .exe can be checked too.
  Get-ChildItem -Path $InstallDir -Recurse -File -ErrorAction SilentlyContinue |
    Unblock-File -ErrorAction SilentlyContinue

  Write-Log "extraction complete, relaunching via explorer.exe: $RelaunchCommand"
  # Route the relaunch through explorer.exe instead of calling Start-Process -FilePath
  # directly on the .exe. Real data (v1.17.20, 3 identical retries, 2s apart, all "Access is
  # denied") ruled out both earlier theories: Unblock-File already strips Mark-of-the-Web, and
  # a transient AV lock would not fail identically 3 times in a row with pauses between. What's
  # left standing: launching a fresh/unrecognized .exe from an automated background script is
  # treated differently by Windows than a real interactive double-click, even when it's the
  # exact same file the user CAN launch by hand — some reputation/execution-policy checks only
  # allow their interactive "run anyway" override when the launch is Explorer-initiated, and
  # otherwise just deny it outright instead of prompting. explorer.exe is the real shell
  # launcher a double-click goes through, so handing it the path reproduces that same trusted
  # path instead of CreateProcess-ing the target directly from this headless script.
  # A quoted single string (not an -ArgumentList array): explorer.exe takes one path argument,
  # and the install path always has a space ("Gantt AI.exe") — same array-doesn't-auto-quote
  # trap already hit once before (TODO 32/§63), avoided here by building one pre-quoted string.
  $explorerArgs = '"' + $RelaunchCommand + '"'
  $lastError = $null
  $started = $false
  for ($attempt = 1; $attempt -le 3; $attempt++) {
    try {
      Start-Process -FilePath "explorer.exe" -ArgumentList $explorerArgs -ErrorAction Stop
      $started = $true
      break
    } catch {
      $lastError = $_
      Write-Log "relaunch attempt $attempt failed: $_"
      Start-Sleep -Seconds 2
    }
  }
  if (-not $started) { throw $lastError }
  Write-Log "relaunch process started (via explorer.exe)"

  Remove-Item -Path $ZipPath -Force -ErrorAction SilentlyContinue
  Write-Log "update complete"
  exit 0
} catch {
  Write-Log "FATAL: $_"
  exit 1
}
