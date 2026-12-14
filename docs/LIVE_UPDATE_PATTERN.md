# Live-update pattern: version manifest + separate updater process

Reusable design for a desktop app that can check for updates, show localized release notes,
download a new version, and install it over the running installation — WITHOUT needing an
app store, a code-signing certificate, or a package manager. Written to be read and re-applied
by an AI coding agent working on a *different* application, not just Gantt AI, so it spells
out the *why* behind each decision, not just the *what*.

Reference implementation: this repository.
- Main-app logic: `resources/js/app.js` (functions prefixed `checkForUpdates`/`performUpdate`/
  `showUpdateModal`) — see `.github/agents/gantt-ai-expert.agent.md` §48.
- Updater script: `resources/updater/gantt-ai-updater.sh` (macOS/Linux, verified working live),
  `resources/updater/gantt-ai-updater.ps1` (Windows — **verified working live end-to-end as of
  v1.17.21**, after five real bugs found and fixed across multiple release cycles, each
  diagnosed from an actual `updater.log` collected from a real Windows machine — see the
  section right below for all five, condensed).
- Manifest example + local test server: `docs/live-update-test-server/`.

## Windows: implement it right the first time — five real bugs already paid for

**Read this section before writing a single line of Windows-specific code.** Everything in it
was discovered the hard way, on a real Windows machine, across roughly a dozen release cycles
of "looks fixed → user tries it → still broken, here's a new log → actually THIS was the bug."
If you implement the design below as described from the start, you skip all of them. If you
improvise anything about the Windows path instead of following this section literally, you
will very likely rediscover a subset of these bugs one at a time, live, against another human
being's real machine — that is genuinely the hardest way to debug this class of problem
(no Windows dev environment is assumed to exist wherever this pattern gets re-applied; treat
that as the normal case, not a limitation to complain about).

The five bugs, in the order they were found (later ones surfaced only once earlier ones were
already fixed and a real update attempt could get further than before):

1. **POSIX shell syntax doesn't work on `cmd.exe`.** Both PID detection (`echo $PPID`) and
   install-directory detection (`pwd`) are bash/sh syntax. Run via Neutralino's
   `os.execCommand()` (or any similar "shell out" API) on Windows, `cmd.exe` doesn't
   recognize either — and the command hangs forever with no error surfaced, not a clean
   failure. Never assume a POSIX shell exists on Windows; every shell-out needs an explicit
   Windows branch, checked for syntax validity in `cmd.exe`/PowerShell specifically, not
   copy-pasted from the POSIX branch.
2. **Don't build a pre-quoted string and then quote it again at the call site.** If a value
   destined for a script argument is built with its own embedded quotes
   (`` `"${installDir}\\App.exe"` ``) and then ALSO wrapped in quotes where it's interpolated
   into the spawn command (`` `-RelaunchCommand "${relaunch}"` ``), the result
   (`""C:\...\App.exe""`) is parsed inconsistently by `cmd.exe`. Worse: PowerShell validates
   **mandatory parameters** (`[Parameter(Mandatory=$true)]`) *before* the script body runs at
   all — a malformed value here means the script executes ZERO lines, including its own first
   logging statement, so a bug here is invisible even with logging added everywhere else in
   the script. Fix: pick exactly one layer that owns quoting for each value, document which,
   and never quote twice. In the reference implementation, Windows values are built WITHOUT
   self-quoting and handed to `Start-Process -FilePath` (a single string, which handles its
   own quoting) — only the POSIX branch self-quotes, because *that* script `eval`s the value
   as raw shell syntax and needs it pre-quoted to survive that.
3. **A PowerShell host started with no window cannot safely start ANOTHER process with no
   window.** If the main app spawns the updater script itself hidden (needed — see point 5),
   and then the SCRIPT calls `Start-Process -WindowStyle Hidden` again for its own relaunch
   step, that nested "no window inside no window" combination is a known PowerShell trap that
   can abort the call in a way ordinary `try/catch` does not reliably intercept — the failure
   happens at the Win32 interop layer, not as a normal .NET exception. Symptom: the log stops
   dead right after the "about to relaunch" line, with no error and no completion — total
   silence, the hardest failure mode to diagnose blind. Fix: only the OUTERMOST spawn (main
   app → updater script) should ever specify a hidden window style. Any process the SCRIPT
   itself starts (i.e. the relaunch) must NOT also request a hidden window.
4. **A freshly-extracted, unsigned `.exe` gets extra scrutiny — and denied outright, not
   prompted, when launched non-interactively.** Files extracted from a zip that was downloaded
   over the network carry Windows' Mark-of-the-Web (a hidden `Zone.Identifier` NTFS stream).
   Launching a MOTW-tagged unsigned executable normally shows a SmartScreen "Windows protected
   your PC" consent prompt — but a background script has no desktop to show that prompt on, so
   Windows just denies the launch (`ERROR_ACCESS_DENIED`) instead of asking. Separately (and
   this is the part that persisted even after stripping MOTW): some Windows configurations
   still deny launching the SAME exact file when done from an automated/background process,
   while the identical file launches fine from a real user double-click — certain reputation/
   execution-policy checks apparently only offer their interactive override when the launch is
   Explorer-initiated. Fix, both parts: (a) immediately after extraction, recursively
   `Unblock-File` every extracted file to strip MOTW; (b) relaunch the app by handing its path
   to **`explorer.exe`** (`Start-Process -FilePath explorer.exe -ArgumentList '"<path>"'`) —
   the same process a real double-click goes through — instead of calling `Start-Process
   -FilePath <path-to-app>` directly on the target executable. Add a short retry loop (2–3
   attempts, few seconds apart) around this call too, as cheap insurance against a real-time
   antivirus scan transiently locking the just-written file (same error text, different cause,
   free to cover both with one retry loop).
5. **Never trust the running process's *working directory* to equal its *install directory* on
   Windows — read the executable's actual path from the OS instead.** This one is subtle and
   DANGEROUS: it looks like a reasonable assumption (and IS reasonably true when the app was
   launched by a real double-click, where Explorer sets a new process's cwd to the file's own
   folder) — but it silently breaks the moment point 4's fix (relaunching via `explorer.exe`)
   is in place, because launching a GUI app that way does NOT set the child's working directory
   to the target's own folder. In the reference implementation this was caught on a REAL
   production run: `getInstallDir()` resolved to `C:\Windows\System32`, and the update actually
   attempted to extract the app's files there — saved from real damage only by Windows' own
   permission system denying the write, not by anything the app itself checked. **Do not use
   `cd`/`pwd`/any "print current working directory" command to find the install directory on
   Windows, ever.** Instead: reuse the same PowerShell process-tree walk needed for PID
   detection (point 6 below) and additionally read that found process's
   `(Get-CimInstance Win32_Process -Filter "ProcessId=$pid").ExecutablePath` — this is the
   OS's own record of where the running binary actually lives, populated by Windows itself,
   completely independent of how the process was launched. Strip the filename to get the
   install directory. **Also add a defense-in-depth guard**, independent of getting the
   detection right: before spawning the updater, if the resolved install directory matches a
   Windows system-folder pattern (e.g. `^[a-zA-Z]:\\windows(\\|$)` case-insensitive), abort
   loudly instead of proceeding — a second, cheap, independent safety net in case some future
   change reintroduces a wrong-directory bug through a path this specific fix didn't
   anticipate. A loud safe abort beats a silent write attempt into a system folder, permissions
   or not.

**The meta-lesson, arguably more valuable than any single bug above**: every fix attempted
*without* a real log from a real Windows run was either wrong or incomplete — including some
that looked completely reasonable on paper. Every fix made *after* reading an actual
`updater.log` was correct on the first try. If you're re-implementing this pattern for another
app and something doesn't work on the first real attempt, **get a real log before writing a
second fix** — don't stack speculative fix on speculative fix. Make sure logging (point below,
"Updater script contract") is solid enough from day one that a real log is always obtainable
after just one failed attempt.

## Why a separate updater process at all

A running executable cannot safely overwrite its own binary on most platforms — the OS either
locks the file (Windows) or the running process keeps using the old inode/pages even after the
path is replaced (POSIX allows it, but a partially-written binary crashing mid-overwrite would
corrupt the install for both the old and the new process). The standard fix is to hand off to a
**second, independent process** that:
1. Is not the thing being replaced.
2. Waits for the main app to fully exit.
3. Copies the new files into place.
4. Relaunches the app.
5. Exits.

This second process only needs to exist for the few seconds an update takes — it does not need
to be a compiled binary. A plain shell/PowerShell script, spawned as a detached background
process, satisfies every requirement above and is dramatically simpler to build, audit, and
port to another application than a second compiled program. That is the design used here: the
"separate updater executable" is a **script**, not a second app bundle.

## Manifest schema

A single JSON document, served at a URL the app owner controls (see "Where the manifest lives"
below). Example:

```json
{
  "app": {
    "version": "1.17.0",
    "notesUrl": "https://example.com/updates/release-notes/[LANG]/v1.17.0.md",
    "packages": {
      "darwin": "https://example.com/updates/myapp-update-darwin.zip",
      "win32":  "https://example.com/updates/myapp-update-win32.zip",
      "linux":  "https://example.com/updates/myapp-update-linux.zip"
    },
    "isUpdaterPackage": false
  },
  "updater": {
    "version": "1.0.0",
    "scripts": {
      "darwin": "https://example.com/updates/myapp-updater.sh",
      "linux":  "https://example.com/updates/myapp-updater.sh",
      "win32":  "https://example.com/updates/myapp-updater.ps1"
    },
    "isUpdaterPackage": true
  }
}
```

- `app.version` — semver string. Compared against the running app's own version; a strictly
  greater manifest version means an update is available.
- `app.notesUrl` — contains the literal placeholder `[LANG]`, which the app substitutes with
  its own current UI language code (`it`, `en`, ...) before fetching. Lets release notes be
  authored once per language as static files, with no per-language logic in the manifest
  itself. The fetched content can be Markdown or HTML — reuse whatever
  markdown-to-HTML/sanitizer the app already has for user content (Gantt AI reuses
  `markdownToHtml()`/`sanitizeHtml()`, originally built for ADO work item descriptions).
  **One file per version, not one growing file per language**: `notesUrl` should point at the
  notes for the SPECIFIC version being offered (e.g. `.../release-notes/[LANG]/v1.18.0.md`),
  not at the entire changelog history — a user being offered v1.18.0 only needs to know what
  v1.18.0 changed, not re-read the full project history every time the modal opens. This is
  also why the manifest itself doesn't need a `[VERSION]` placeholder to go alongside
  `[LANG]`: the manifest is regenerated per release anyway (its own `app.version` field
  already changes every time), so the publisher just writes that release's exact notes URL
  into the manifest at publish time — no extra templating needed. In this repo the
  per-language, per-version files already exist and are hosting-ready:
  `docs/release-notes/<lang>/vX.Y.Z.md` (one folder per app language, one file per released
  version inside it, alongside the rolling changelogs `docs/RELEASE_NOTES.md` (English) and
  `docs/it/RELEASE_NOTES.md` (Italian) — the per-language per-version files are translations
  of its individual sections, not a separate document). The per-file structure also makes it
  practical to build a "past releases" browsing view later (list the files in a language
  folder, newest first) without having to parse one big file — not built yet, but the file
  layout doesn't block it. **These translated files do not update themselves** — every new
  release must add ONE new file per language (translating just that release's section, not
  retranslating anything old) as part of the release checklist (see the Build & Release
  workflow doc/section of the app being updated), or the per-language folders silently fall
  behind the Italian original.
- `app.packages` — one download URL per platform key. Platform keys are the three values
  `Neutralino.computer.getOSInfo().name` (or Node's `process.platform`, or an equivalent OS
  probe in a non-Neutralino app) maps to: `darwin`, `win32`, `linux`. Each URL points to a
  **minimal** zip containing only the files that must be replaced in the install directory —
  NOT a full multi-platform distribution bundle. For a Neutralino app that's just the
  platform binary + `resources.neu` (+ the `.icns`/`.ico` if it changed).
- `app.isUpdaterPackage` — always `false` for the `app` entry; documents, self-descriptively,
  that this package replaces the main application. Present so that a manifest with a flatter
  structure (e.g. a single array of packages instead of two fixed keys) can still tell package
  entries apart by inspecting this one field rather than by their position/key.
- `updater.version` / `updater.scripts` / `updater.isUpdaterPackage` — same idea, but for the
  updater script itself. `scripts` (not `packages`) because a script is small plain text: no
  zip is needed, the app just fetches the text and writes it to disk. See "Self-updating the
  updater" below for why this is safe to do unprompted, unlike the main app's own update.

### Where the manifest lives

The URL is a **user-editable setting**, not a hardcoded constant — this matters for two
independent reasons: (1) it lets the app owner point at a staging/test server before wiring up
real hosting (`python3 -m http.server`, see the test server referenced above, works fine as a
manifest host during development), and (2) it means self-hosters / forks / enterprise
deployments can point at their own update feed without a code change. Default value: empty,
meaning the feature is inert until configured — never assume a hosting location exists.

**Once real hosting exists, it's reasonable to change the code-level DEFAULT** (the fallback
passed to `getSetting('updateCheckUrl', <default>)`) from empty to your real manifest URL, so
the feature is on out of the box instead of a silent opt-in nobody discovers — the setting is
still user-editable/clearable, this only changes what an untouched install falls back to.
Gantt AI itself did exactly this in v1.17.2, once `https://gantt-ai.fly.dev/updates/
manifest.json` went live (see the app's own agent doc, §49) — a useful worked example of the
END state this section describes, including a gotcha worth knowing before you do the same: a
persistence layer that stores "key absent → use fallback" (this project's `storage.js` does)
means any install that EVER explicitly saved an empty value for this setting (even just by
opening Settings and blurring an empty field, before the real default existed) will keep
using that stored empty value forever, not the new default — the fallback only ever applies
to installs where the key was never written at all. Not a bug to fix, just something to
expect: a genuinely fresh install picks up the new default; an install with prior history of
touching that field does not, silently.

## Main-app responsibilities

1. On boot (after everything else has initialized, on a delay, non-blocking) and on-demand
   (a "check now" affordance in settings): if the manifest URL is configured, `fetch` it.
2. Compare `manifest.app.version` against the running version using ordinary numeric semver
   comparison (`major.minor.patch`, compared component-wise as integers — do not compare the
   strings lexicographically, `"1.9.0" < "1.10.0"` is false as strings but must be true as
   versions).
3. If newer: fetch the notes (URL with `[LANG]` substituted), show a modal with the new
   version number, the rendered notes, and two actions — "Update now" and "Later". "Later"
   just closes the modal; there is no need to persist a per-version dismissal, since the check
   re-runs (and re-shows the modal) on every subsequent boot until the user either updates or
   the manifest itself changes — being asked again is the intended, low-friction behavior for
   software that isn't distributed through an app store with its own update UI.
4. Independently of the main-app version check, compare `manifest.updater.version` against a
   **locally stored** value (a plain setting, e.g. `updaterInstalledVersion`, default `0.0.0`).
   If newer, silently fetch the script text and overwrite the on-disk copy (see next section) —
   no modal, no user interaction. This can safely happen on every boot where a manifest fetch
   succeeds, updater or not.
5. "Update now" triggers the actual update (next section).

## Self-updating the updater — and why it doesn't have the same problem

The main app updating the *updater script* looks like the same "can't overwrite a running
executable" problem the whole pattern exists to solve — but it isn't one, because **the
updater script is not a persistent process**. It only runs for the few seconds needed to
perform one update, then exits. The rest of the time, its file on disk is just an inert text
file like any other — the main app can read, overwrite, or delete it at any moment with no
conflict, the exact same way it manages any other file in its own data directory. This is why
the updater is fetched as plain `scripts` text (fetch → write → chmod) rather than through the
zip+separate-process dance used for the main app. If a future version of this pattern used a
*compiled* updater binary instead of a script, that binary would have the same "possibly still
running" concern as the main app while an update is actually in flight, but never at rest — the
practical fix there is simply to never update the updater from *within* the updater itself, but
only from the idle main app.

## Update flow (main app → updater handoff)

1. Resolve the platform key from an OS probe (`darwin`/`win32`/`linux`).
2. Ensure the updater script exists on **real disk**, not inside the app's own bundled
   resources archive (`resources.neu` in Neutralino, an ASAR/zip in most other frameworks) —
   bundled resources typically aren't directly executable as standalone OS processes. Ship a
   default copy of the script as a normal bundled asset, and on first use copy its text out to
   a location in the app's writable data directory (e.g.
   `~/Library/Application Support/<App>/updater/<app>-updater.sh` on macOS), then mark it
   executable (`chmod +x`, POSIX only). This on-disk copy is the one both the first-run
   default AND any later self-update (previous section) write to — there is only ever one
   canonical copy to keep straight.
3. Download `manifest.app.packages[platform]` to a staging file inside the data directory
   (e.g. `<dataDir>/update-staging/update.zip`) — plain `fetch` + `writeBinaryFile`, no
   streaming/progress UI needed for a first version; an indeterminate spinner is enough.
4. Determine the **install directory** — the folder the running app's files actually live in,
   which the updater must unzip the new package into. Do not hardcode this; discover it at
   runtime, since a build's install layout may change between platforms or app versions.
   - **macOS**: the process's own working directory equals `<App>.app/Contents/Resources`
     (verified empirically for this project — see agent doc §48) — obtainable via
     `os.execCommand('pwd')`, trimmed.
   - **Linux**: same `pwd` approach, on the same convention (the launcher `cd`s into the
     install dir before exec'ing the binary — this project's own `.desktop` entries follow it).
   - **Windows: do NOT use `cd`/`pwd`/any cwd-based approach — see bug #5 above.** Use the
     `Win32_Process.ExecutablePath` approach instead, combined with PID detection into one
     PowerShell call (see point 6). This is not a minor stylistic preference: the cwd-based
     approach silently resolved to `C:\Windows\System32` on a real production run once the app
     started relaunching via `explorer.exe` (point 7/bug #4-5), and only Windows' own file
     permissions prevented actual damage.
5. Determine the **relaunch command**, and get its quoting right per bug #2 above:
   - **macOS**: `open "<install dir>/../.."` (two levels up from `Contents/Resources` is the
     `.app` bundle itself) — self-quoted, because the POSIX updater script `eval`s this value.
   - **Linux**: the platform binary's own path, self-quoted (`"<install dir>/App_linux_x64"`)
     for the same `eval`-based reason, and because the path can contain spaces.
   - **Windows**: the platform binary's own path, **NOT** self-quoted
     (`<install dir>\App.exe`, no surrounding quotes) — the Windows updater script hands this
     straight to `Start-Process -FilePath`, a cmdlet parameter that takes one string and quotes
     it correctly on its own; adding quotes here would double up with the quoting the JS spawn
     command below already adds when interpolating this value into `-RelaunchCommand "..."`.
6. Determine the **PID to watch**, and on Windows, the install directory too (point 4), in a
   single step:
   - **POSIX**: `os.execCommand('echo $PPID')` reliably returns the app's own PID — verify this
     for whatever native shell-out mechanism your framework uses: `execCommand` here spawns a
     shell as a direct child of the app's own native process, so that shell's `$PPID` **is**
     the app's PID (confirmed empirically against `ps aux` output — do not assume without
     checking; the exact indirection depends on how the framework shells out).
   - **Windows**: `cmd.exe` has no `$PPID` equivalent, and the process-tree depth between the
     app and a spawned script varies depending on exactly how `execCommand` shells out — so
     walk UP the process tree by name instead of assuming a fixed depth. Write a temp `.ps1`
     that does (pseudocode, see bug #5 for why `ExecutablePath` is captured in the same pass):
     ```powershell
     $p = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
     while ($p -and $p.Name -notlike 'YourApp*') {
       $parentId = $p.ParentProcessId
       if (-not $parentId) { $p = $null; break }
       $p = Get-CimInstance Win32_Process -Filter "ProcessId=$parentId"
     }
     if ($p) { Write-Output $p.ProcessId; Write-Output $p.ExecutablePath }
     ```
     Run it via `powershell -NoProfile -ExecutionPolicy Bypass -File "<tempScriptPath>"` (a
     `-File` invocation, not inline `-Command`, to avoid a separate class of quoting issues),
     parse stdout as two lines (PID, then the exe's full path), derive the install directory by
     stripping the filename off the second line. Delete the temp script afterward.
7. Spawn the updater script as a **detached** background process:
   - **POSIX**: `nohup <script> ... & disown` so it outlives the main app's own process tree,
     not just the JS event loop.
   - **Windows**: `start "" powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File
     "<script>" -Arg1 "..." ...`. The leading `start ""` (cmd.exe's own builtin) is what
     actually achieves real detachment on Windows — there is no POSIX-style "background +
     disown" here, and relying on the shell-out API's own `{background: true}`-style option
     alone was NOT confirmed sufficient in the reference implementation's own debugging
     history. The empty `""` is `start`'s title parameter, supplied to dodge a separate,
     well-known `start` quoting ambiguity. `-WindowStyle Hidden` HERE (the outer invocation) is
     correct and desired — this is the ONE place a hidden window style belongs (see bug #3 for
     why it must NOT also appear on the script's own internal relaunch call).
   - Pass the staged zip path, the install dir, the relaunch command, the watched PID, and a
     log file path as positional/named arguments either way.
8. Exit the main app.

## Updater script contract

```
<updater-script> <zipPath> <installDir> <relaunchCommand> <watchPid> <logPath>
```

1. **Log a "started, here's what I was given" line as the literal first executable statement,
   before anything else — this matters more on Windows than it sounds.** PowerShell validates
   `[Parameter(Mandatory=$true)]`-declared parameters BEFORE the script body runs at all; if
   the caller passes a malformed value (bug #2 above), the entire script executes zero lines,
   INCLUDING this logging line, and nothing at all appears in the log — that specific class of
   silent failure is the one thing this line can catch, and only if it's truly first.
2. **Wrap the entire rest of the script body in one `try { ... } catch { log "FATAL: $_"; exit
   1 }` (PowerShell) / equivalent trap (POSIX).** An uncaught exception ANYWHERE below (a
   failed `Get-Process`, `Expand-Archive`, `Start-Process`, ...) would otherwise terminate the
   script silently with nothing in the log explaining why — the exact same diagnosability gap
   as point 1, just for a different failure class. This one change is what turned an early
   silent Windows failure in the reference implementation into an actual readable
   `FATAL: Access is denied` line the next time it happened — treat it as load-bearing, not
   optional hygiene.
3. Redirect/append all of its own logging to `<logPath>` throughout — it runs with no visible
   window and no other way to report progress or failure.
4. Poll (e.g. every 0.5s, capped at a total ~30s timeout) until `<watchPid>` no longer exists.
   If the timeout is hit, log it and abort without touching any files — DO NOT proceed to
   extract over a directory the old process might still be reading from mid-write.
5. Extract `<zipPath>` **over** `<installDir>` in place (`unzip -oq`/`Expand-Archive -Force`),
   overwriting existing files. This is a conservative "merge/overwrite", not a
   remove-then-extract — a failure partway through extraction still leaves a runnable app
   (possibly a mix of old and new files, but never a missing app); files that only existed in
   the OLD version and were removed in the new one are left behind as harmless orphans. This
   is a deliberate v1 tradeoff — document it as a known limitation if a future version needs
   exact-mirror semantics (that would require a manifest of expected files to safely prune).
6. Re-apply the executable bit to the platform binary if the zip lost it (`chmod +x`,
   POSIX only — zip does not always preserve Unix permission bits faithfully across all
   zip/unzip implementations).
7. **Windows only: immediately after extraction, strip Mark-of-the-Web from every extracted
   file** (bug #4): `Get-ChildItem -Path $InstallDir -Recurse -File | Unblock-File
   -ErrorAction SilentlyContinue`. Do this BEFORE the relaunch step below — it's specifically
   what makes the relaunch not get silently denied.
8. Launch `<relaunchCommand>` detached, so it survives the updater script's own exit:
   - **POSIX**: `eval "$RELAUNCH_COMMAND" &` (or equivalent) — fine as-is, this platform never
     hit an equivalent to bugs #3–#5.
   - **Windows**: do NOT call `Start-Process -FilePath <relaunchCommand>` directly (bug #4's
     second half) and do NOT add `-WindowStyle Hidden` to this call (bug #3). Instead route
     through Explorer, with a retry loop for resilience against a transient antivirus lock on
     the just-written file (same error text as the MOTW case, different cause, one retry loop
     covers both):
     ```powershell
     $explorerArgs = '"' + $RelaunchCommand + '"'   # single pre-quoted string, not an array —
                                                      # -ArgumentList given an array does NOT
                                                      # auto-quote each element (bug #2's cousin)
     for ($attempt = 1; $attempt -le 3; $attempt++) {
       try { Start-Process -FilePath "explorer.exe" -ArgumentList $explorerArgs -ErrorAction Stop; break }
       catch { Write-Log "relaunch attempt $attempt failed: $_"; Start-Sleep -Seconds 2 }
     }
     ```
9. Delete the staged zip.
10. Log a final "update complete" line, then exit 0. **This exact line is the reliable signal,
    on the NEXT real attempt's log, that everything above actually completed** — if a future
    run's log stops before this line, whatever's directly above the last logged line is where
    to look first.

## Main-app-side defense in depth (Windows)

Independent of getting every step above right, add ONE more guard in the main app itself,
right before it spawns the updater (bug #5's belt-and-suspenders): if the detected install
directory matches a Windows system-folder pattern
(`/^[a-zA-Z]:\\windows(\\|$)/i` against the resolved path), throw and abort BEFORE spawning
anything — no files have been touched yet at that point, so aborting is always safe. This
guard should still be there even if steps 4/6 above are implemented perfectly; it's insurance
against a *future* change reintroducing a wrong-directory bug through a path this exact fix
didn't anticipate, not a substitute for getting the detection itself right.

## Gotcha found and fixed live: the manifest server must send CORS headers

`fetch()` from inside the app's webview is subject to the exact same CORS rules as a fetch
from any ordinary web page, because it *is* one (a Neutralino app's UI is a local page served
over HTTP to an embedded webview) — the manifest URL is a **different origin** from the page
itself (different port at minimum), so the browser blocks the response unless the server
sends `Access-Control-Allow-Origin`. This is easy to miss during development because a bare
`python3 -m http.server` (or most static file servers) does **not** send that header by
default, and the resulting fetch failure is a generic, unhelpful `TypeError: Load failed` in
WebKit (or `TypeError: Failed to fetch` in Chromium) with no indication that CORS is the
cause — it looks identical to "the server is unreachable." Confirmed by testing: the exact
same request succeeded via `curl` (no CORS enforcement outside a browser context) while
`fetch()` from the app failed, which is the tell that it's a CORS issue and not a
connectivity one. Any real deployment must serve the manifest, the notes, and the package
zips with `Access-Control-Allow-Origin: *` (or an origin covering the app) — this repo's own
local test server (`docs/live-update-test-server/`) does this via a small custom handler,
since Python's built-in `http.server` needed it added explicitly.

## Security notes

- Serve the manifest and all package/script URLs over HTTPS in any real deployment — this
  document's own local-test setup uses plain HTTP only because it targets `localhost`.
- The updater script is fetched and executed with the same trust level as the main app's own
  auto-update package — anyone who can serve content at the configured manifest URL can run
  arbitrary code on the user's machine, exactly as with any other auto-updater. The mitigation
  is the same as everywhere else: control who can write to that URL, don't let it default to
  anything the app owner doesn't control, and consider adding a checksum/signature field to
  the manifest before using this pattern for a public, non-development deployment (deliberately
  out of scope for this first version, since the only currently-configured target is
  developer-controlled).

## Adapting this to a non-Neutralino app

Everything above assumes a Neutralino app only in three places, each independently
substitutable: (1) how the app discovers its own version (any framework has *some* equivalent
of reading its own package/build metadata), (2) how it shells out to spawn a subprocess (any
framework can invoke one), and (3) where its writable data directory is (every desktop
framework exposes one). The manifest schema, the updater script contract, the
overwrite-in-place extraction strategy, and the self-update-the-updater reasoning are all
framework-agnostic and apply unchanged.

The five Windows bugs above are **not** Neutralino-specific either — they're properties of
Windows itself (PowerShell parameter binding, `Start-Process` window-style nesting, MOTW/
SmartScreen, `explorer.exe`-vs-automated launch trust, and `ExecutablePath` vs. working
directory) and apply identically regardless of which framework's shell-out API is used to run
the PowerShell commands involved. Only the specific PowerShell invocations need adapting for
a different framework's process-spawning API — the reasoning behind each one carries over
completely unchanged.
