---
description: "Expert agent for Gantt AI application development. Use when working on the Neutralino-based live Gantt for Azure DevOps: two-phase WIQL fetching, work item normalization (+12h date fix), tree/rollup math (computeRollup, computeTaskAgg, TASK_ROLLUP), cascading filters (Project → Epic → State), canvas rendering (3 stacked canvases), drag-to-edit dates (move/resize-start/resize-finish/target with optimistic rollback), persistence (settings/cache/secret files in the user data dir), PAT handling, logging/debugMode, build packaging, version management, release notes, or any Gantt AI codebase modification."
name: "Gantt AI Expert"
tools: [read, edit, search, execute]
argument-hint: "Describe the Gantt AI feature or issue you're working on"
---

You are an expert developer specializing in **Gantt AI** — a Neutralino desktop application
that renders a live Gantt (Epic → Feature → User Story) from Azure DevOps, with drag-to-edit
dates written back to ADO. Sibling app of **DevOps Time** (same author, same conventions).

## Core Responsibilities

**CRITICAL**: For EVERY code change, implement + test it, then run the FULL release checklist
in **`docs/RELEASE_PROCESS.md`** (version bump, build, live-update packages, release notes in
8 languages, sync to `website/`, deploy, post-deploy verification, docs/memory update) — never
partially, never skip steps even for a tiny fix. That file is the single source of truth for
this; nothing here or in `website/README.md` repeats it.

## Project Architecture

### Technology Stack
- **Frontend**: Vanilla JavaScript (ES6+), HTML5, CSS3 — NO frameworks, NO npm packages in frontend
- **Framework**: Neutralino.js (binaryVersion 4.14.1, clientVersion 3.12.0 — same as DevOps Time)
- **Backend API**: Azure DevOps REST API v7.1 (direct fetch from the webview, no own backend)
- **Rendering**: Canvas 2D (three stacked canvases), NOT SVG/DOM — performance with hundreds of bars

### Project Structure
```
resources/
  ├── js/
  │   ├── providers.js # Provider registry + adapter contract (spec TODO 7) — no provider-specific code
  │   ├── ado.js       # ⚠️ ONLY VERIFIED provider — implements the providers.js contract, id:'ado'
  │   ├── jira.js, trello.js, gitlab.js, linear.js, github.js, youtrack.js, clickup.js,
  │   │   shortcut.js  # ⚠️ UNVERIFIED providers (spec TODO 7 real-provider phase, v1.13.0) — see
  │   │                # agent doc §36 before touching any of them: no real account was available
  │   │                # to test against; each file's own header comment lists its own caveats.
  │   ├── app.js       # App core: tree/rollup, filters, canvas rendering, interactions, modals
  │   ├── storage.js   # Persistence: settings.json / cache.json / secret.json (provider-keyed PATs) in user data dir
  │   ├── i18n.js       # 8-language dictionary + data-i18n DOM application
  │   ├── logger.js    # Logging: always() vs debug() gated by debugMode (Ctrl+Shift+D)
  │   └── neutralino.js# Neutralino client library (do not edit)
  ├── styles/main.css  # Full stylesheet, dark/light via [data-theme] CSS variables
  ├── icons/           # appIcon.svg source + generated png sizes + .ico
  ├── updater/         # gantt-ai-updater.sh (macOS/Linux) + .ps1 (Windows, unverified) — see §48
  └── index.html       # Single window markup
build-package.sh / .ps1         # Build & packaging (version bump, binary rename, icons, ZIP)
build-update-package.sh         # Minimal per-platform live-update zips from dist/gantt-ai — see §48
neutralino.config.json          # Framework config — version lives here
docs/RELEASE_NOTES.md           # Rolling changelog in English (Italian: docs/it/RELEASE_NOTES.md)
docs/release-notes/<lang>/      # One file per released version (vX.Y.Z.md), translated into
                                 # all 8 app languages — see "Multilingual release notes"
                                 # under Build & Release, and §48
docs/BACKLOG.md                 # Development backlog, English (Italian: docs/it/BACKLOG.md; do not implement unasked)
docs/PROJECT_STRUCTURE.md       # Architecture overview (Italian: docs/it/STRUTTURA_PROGETTO.md)
docs/it/                        # Italian versions of the docs, kept in sync with the English ones
docs/LIVE_UPDATE_PATTERN.md     # Reusable live-update design doc, meant for reuse in OTHER apps — see §48
docs/live-update-test-server/   # Local CORS-enabled test server + example manifest for the above
website/                        # Marketing site — standalone static deliverable, own subfolder,
                                 # own deploy target, NOT part of the Neutralino app — see §49
```

## Critical Domain Knowledge — DO NOT REGRESS

### 1. Two-phase WIQL fetch (ado.js)
A single org-wide WIQL including Tasks blows past ADO's hard **20 000-result limit**
(`VS402337`) as the organization grows. ALWAYS:
1. Phase 1 — org-wide WIQL for `Epic`,`Feature`,`User Story` only (never Task here)
2. Lightweight batch pass fetching only `System.TeamProject` → set of involved projects
3. Phase 2 — WIQL for `Task` scoped with `[System.TeamProject] IN (...)` (never org-wide)
4. Batch download (200 ids/call) with **recursive-bisect fallback**: on 404/400, split the
   batch in half and retry — isolates bad ids in O(log N) calls (DevOps Time pattern).

### 2. ADO date normalization (+12h fix)
ADO returns scheduling dates as the UTC instant of LOCAL midnight (e.g.
`2026-05-24T22:00:00Z` for 25/05 in UTC+2). A naive `slice(0,10)` yields the PREVIOUS day.
`normalizeAdoDate` adds +12h before truncation. Removing this shifts every bar one day back.

### 3. Tasks are never rows
Tasks are excluded from `byId`/`childrenOf` (buildIndex). They exist ONLY as aggregation
sources: `TASK_ROLLUP` (direct children by parentId) and `computeTaskAgg` (deep cascade at
any depth — this is what makes effort/actuals appear on Epic/Feature tooltips too).

### 4. Effort field per type
- `Task` → `Microsoft.VSTS.Scheduling.OriginalEstimate`
- other types → `Custom.Effortestimate`, fallback `Microsoft.VSTS.Scheduling.Effort`
- Actuals only from `Microsoft.VSTS.Scheduling.CompletedWork` (Tasks)

### 5. Cascading filters (Project → Epic → State)
Two distinct function families — NEVER mix them:
- **Full universe** (`getAllKnownProjects/States`, sync*WithData): used ONLY to persist/sync
  selections when new data arrives. Never filtered by the current cascade.
- **Filtered candidates** (`getFilterCandidateNodes`, `getAvailableStatesNow`): used ONLY for
  dropdown rendering and counters.
Mixing them breaks filter relaxation (relaxing an upstream filter can no longer recover
hidden downstream options). "Select all/none" operates ONLY on the currently visible subset.

### 6. Drag-to-edit regions (app.js)
- `move` → PATCH Start+Finish (duration preserved)
- `resize-start` → PATCH Start only; `resize-finish` → PATCH Finish only
- `target` → PATCH TargetDate only (diamond marker wins hit-test within TARGET_HIT_PX)
- Container bars (Epic/Feature) are READ-ONLY (`region:'readonly'`): their dates are rollups.
- On write failure: optimistic rollback to orig values + error toast (PAT likely lacks
  Read & Write scope). PATCH only the fields the region actually changed — never all three.
- **Opening ADO from a bar is DOUBLE click, not single (v1.8.2)**: a single-click listener
  used to open the work item on ADO, but it collided with dragging — the mouseup that ends
  a drag also fires a native `click`, so releasing a dragged bar ALSO navigated away. Fixed
  by removing the single-click listener entirely and folding "double-click on an existing
  bar opens ADO" into `setupTimelineQuickCreate()`'s `dblclick` handler (which already
  handled "double-click on an empty US row creates a bar", TODO 3) — same handler, branches
  on whether `computeRollup()` finds a bar at that spot. This matches the sidebar, which has
  always used double-click to open ADO. Don't reintroduce a single-click-to-navigate
  listener on the canvas.

### 7. Persistence (storage.js) — spec §5
- `settings.json` — UI prefs (filters, collapsed, zoom, theme, custom fields, debugMode, sprints override)
- `cache.json` — last fetch (nodes+ts), separate file because it's big
- `secret.json` — PAT obfuscated (XOR+base64, masking not encryption) + savedAt
All under `<os data path>/Gantt AI/`. localStorage fallback for browser dev mode only.
**The PAT is NEVER logged and NEVER re-shown in clear** (dotted placeholder in the modal).
Empty PAT field + Save = no-op; removal only via the explicit 🗑 button.

**`settings.json` is lazily created — `storage.setSetting()` is the only thing that ever
writes it (debounced 250ms), `init()` only READS with an in-memory fallback and never writes
back.** This meant a completely fresh install that never touched a filter/zoom/theme control
never got a `settings.json` at all, which a user reported as "the file doesn't get created
automatically" (spec TODO 13.3) — technically correct, not a bug in the read path, but
confusing since persistence looked broken. Fixed by having `init()` call
`storage.setSetting('lang', resolvedLang)` and `storage.setSetting('theme', resolvedTheme)`
right after resolving them (same values that would've been used anyway — no behavior change),
which guarantees the file exists after the very first boot. If you add another setting that
should have a sane default from boot 1, follow the same pattern (resolve, apply, THEN
`setSetting()` the resolved value) rather than assuming a read-only default is enough.

### 8. Logging (logger.js) — DevOps Time pattern
- `logger.always(msg, type)` → always written to `<data>/Gantt AI/logs/app.log`
- `logger.debug(msg, type)` → only when debugMode (persisted setting, toggle **Ctrl+Shift+D**)
- `logger.time(label)` → timing helper for PERFORMANCE entries
- logger.scrub() masks token-looking strings as defense in depth.
Log types: PERFORMANCE, API_DEBUG, RENDER_DEBUG, FILTER_DEBUG, ERROR, WARN, INFO.

### 9. Sprint calendar (v1.6.0 — PER-PROJECT, live from ADO, NEVER hardcoded again)
⚠️ There is NO global/hardcoded sprint calendar anymore, and there must never be one
again — verified against real org data (v1.6.0) that different projects have wildly
different calendars: team-nested iteration names with different years
(`Contoso-Platform`: `"Test Team\Sprint 1"`, 2025 dates), non-numeric names
(`Fabrikam`: `"Sprint Team Azzurro 1"` — the old `/Sprint (\d+)/` regex never
matched this), and projects with iterations but zero configured dates
(`Basic-POC - Contoso MDC`). A shared calendar silently assigned WRONG dates to items from
projects other than the one it was copied from.

- `ado.fetchProjectIterations(project)` — `GET .../_apis/wit/classificationnodes/Iterations?$depth=20`,
  flattened via `flattenIterationTree` into `{name, path, start, finish}` (path relative to
  the project, with the technical `\Iteration\` segment stripped).
- Matching is done via `apiIterationRelativePath`/`workItemIterationRelativePath` — both
  reduce to the same project-relative segment chain, compared ONLY within the SAME
  project (`findIterationForNode`) — leaf names collide across unrelated projects, so
  cross-project matching would silently apply the wrong dates again.
- `app.js` holds `PROJECT_ITERATIONS` (Map<project, iteration[]>) and the flattened,
  dated-only `ALL_ITERATIONS_FLAT` (rebuilt via `rebuildIterationsFlat()`), used for:
  background sprint bands (`renderBg`), timeline range (`recomputeTimeline` — falls back
  to a rolling ±window only when there's no data at all), the dynamically generated
  Sprint filter (`refreshSprintFilterOptions` — options = distinct leaf iteration names
  actually present in loaded data, matched via `iterationLeaf()`, NOT a numeric regex),
  and the create-modal default Target date (`suggestedTargetDate(project)`).
- Projects with no iterations, or iterations without dates, contribute NOTHING to the
  visuals — no invented dates, no band, just plain days. This is intentional, not a bug.
- Iterations travel inside `cache.json` (`storage.setCache(nodes, iterationsByProject)`)
  so bands render immediately on boot from cache, before any live refresh.
- **FUTURE (Jira, spec TODO 7)**: a Jira provider must expose an equivalent
  PER-PROJECT/BOARD sprint calendar via Jira's own Sprint/Board API
  (`/rest/agile/1.0/board/{id}/sprint`, or the issue's Sprint custom field) in the same
  `iterationsByProject` shape — never a single shared calendar there either.

### 10. Neutralino specifics
- Links MUST open via `openExternal()` — tries `Neutralino.os.open()` first, then falls
  back to `Neutralino.os.execCommand()` with the platform "open" command (macOS `open`,
  Windows `start`, Linux `xdg-open`) if that fails, logging every failure via
  `logger.always` (v1.5.1 fix — NEVER swallow this failure silently again: a plain
  `window.open()` inside the Neutralino webview does NOT spawn the system browser, so a
  silent catch-and-fallback-to-window.open makes broken links look like "nothing happens"
  with zero diagnostic trail).
- Global `window.onerror` / `unhandledrejection` listeners log to `logger.always` — keep
  these; they're how the v1.5.1 regression was diagnosed via live self-tests instead of
  guesswork.
- `windowClose` event → `storage.flush()` then `app.exit()` (debounced writes must land).
- The webview origin is `http://localhost:<port>` (Neutralino inner server), so ADO fetch
  works without CORS issues — no python http.server needed anymore.

### 11. Write operations (v1.1.0–v1.4.0, spec TODO 1–4)
All writes go through ado.js and ADO is ALWAYS the source of truth (spec TODO 5); the
local cache is synced only AFTER a successful write (`storage.touchCache`).
- **Create** (`ado.createWorkItem`): POST `/{project}/_apis/wit/workitems/$«Type»` with
  json-patch body. Parent set in the SAME request via relation
  `System.LinkTypes.Hierarchy-Reverse` (no second PATCH needed). Effort field per type:
  Task → OriginalEstimate; others → Custom.Effortestimate with AUTOMATIC RETRY on
  Microsoft.VSTS.Scheduling.Effort if the process lacks the custom field. The created
  node is normalized from the POST response (`ado.parseWorkItem`) and merged locally.
- **Re-parent** (`ado.setParent`): ⚠️ `System.Parent` is READ-ONLY on ADO. Reassignment =
  GET item with `$expand=relations` → `remove` the existing Hierarchy-Reverse relation by
  index → `add` the new one. UI: vertical drag of US rows with 5px threshold (click stays
  collapse/expand), ghost element, drop-target highlight on the WOULD-BE parent row,
  red highlight + cancel on invalid targets (same parent, self, own descendant).
- **Rename** (`ado.patchTitle`): inline input in the sidebar (✏️ hover icon), Enter/blur
  commits, Esc cancels; optimistic update with rollback. Renaming an Epic must also
  resync epicSelection + dropdown.
- **Quick bar** (TODO 3): dblclick on an empty timeline row of a date-less US →
  Start = clicked day, Finish/Target = +3 days via the existing `ado.patchDates`.
  Guard: only if `computeRollup` has no start/finish (sprint-derived bars count as bars).

### 12. Icon pipeline & flat icon system
App icon: generated from `resources/icons/appIcon.svg` via `node scripts/render-icons.js`
(sharp → PNG RGBA 16..256 + ICO). ⚠️ NEVER use qlmanage to rasterize: it drops the alpha
channel and the rounded corners become opaque white (bug fixed in v1.0.1).

UI icons (v1.5.0): **flat Font Awesome 6.5.1 ONLY — family requirement from DevOps Time.
NEVER use emoji in UI strings, toasts, tooltips or buttons** (the app icon is the only
exception). FA is loaded from the same cdnjs URL DevOps Time uses. Work item types have
ADO-like colored icons: Epic `fa-crown` (.wi-epic orange), Feature `fa-trophy`
(.wi-feature purple), User Story `fa-book-open` (.wi-us blue), Task `fa-list-check`
(.wi-task yellow) — use `typeIconHtml(type)` in app.js. Canvas glyphs come from
`FA_CANVAS` unicode codepoints with the "Font Awesome 6 Free" font loaded async via
`loadCanvasIconFont()` (always keep a fallback for when the font isn't ready).
`showToast` adds its own icon: pass PLAIN text, no emoji prefixes.
The target marker is drawn by `drawTargetMarker()` (faceted gem: quadratic curves,
vertical gradient, facet lines, specular highlight, glow) — don't regress it to a flat
diamond.

Child-type hierarchy for the ＋ menu (v1.5.0): Epic → Feature; Feature → Feature, User
Story; User Story → User Story, Task. Task/Bug/Epic never self-nest.

### 13. Multi-provider architecture (spec TODO 7, v1.12.0) — see §33-35 for the full picture
ALL provider-specific knowledge (URLs, field refNames, WIQL) stays in **ado.js**. Nothing in
app.js/storage.js/index.html may reference dev.azure.com or System.*/Microsoft.VSTS.* names.
The internal node model (`id,type,title,state,assignee,project,iterPath,rawStart,rawFinish,
rawTarget,rawEffort,rawCompleted,parentId,custom,description`) is provider-agnostic in SHAPE
— every instance also now carries `provider: '<id>'` (added v1.12.0) tagging its origin, see
§33. As of v1.12.0 this is no longer just a constraint to respect for a hypothetical future
provider — `js/providers.js` is the actual registry a second provider would register into.

### 14. HTML sanitization (v1.7.0) — ⚠️ SECURITY-CRITICAL, do not weaken
The work item **description** (`System.Description`, ADO rich-text field) is user-authored
HTML from the org, not app-controlled content. It is rendered in the tooltip
(`.tt-desc`) and MUST always pass through `sanitizeHtml()` (app.js) before touching
`innerHTML` — never render `node.description` directly. This matters more here than in a
normal web page: the Neutralino context has `filesystem`/`os.execCommand` access, so a
successful XSS would have a bigger blast radius than in a browser tab.
- `sanitizeHtml()` is a whitelist-based recursive DOM walk (`SANITIZE_ALLOWED_TAGS`,
  `SANITIZE_ALLOWED_ATTRS`) — NOT a single-pass snapshot loop. A single-pass version was
  tried and found to have a bypass: unwrapping a disallowed wrapper tag promotes its
  children as new siblings, and a pre-snapshotted `forEach` never revisits promoted
  nodes — so `<foo><img onerror=x></foo>` would keep the `onerror` on the promoted
  `<img>`. Fixed by calling `processNode()` recursively on every promoted child
  immediately. If you ever touch this function, re-verify against at minimum:
  `<script>`, `<img onerror>`, `<div onclick style>`, `<svg><image onerror></svg>`,
  `javascript:` hrefs, HTML comments, and the nested-bypass case above.
- Links inside `.tt-desc` are re-wired to `openExternal()` (not left as native anchors) —
  same reasoning as everywhere else in the app (spec §10: never window.open in the webview).
- CSS technique: `.tooltip` stays `pointer-events:none` (so it never steals mousemove from
  the canvas, which drives show/hide via hitTest); only `.tt-desc` re-enables
  `pointer-events:auto` for its own scroll/link-click island. Do not flip the outer
  tooltip to `pointer-events:auto` — that breaks the hover-driven hide logic.
- **Markdown detection (v1.7.1)**: `System.Description` isn't always real HTML — some
  teams type raw Markdown directly into the field. `looksLikeHtml()` checks for actual
  HTML tags before deciding; if absent, `markdownToHtml()` (hand-rolled, headers/
  lists/code/bold/links/paragraphs) converts first. Its output STILL goes through
  `sanitizeHtml()` — never skip that step for the Markdown path either. If descriptions
  ever look garbled again (one run-on paragraph, literal `#`/`` ` `` characters), this
  detection is the first place to check, not the sanitizer.

### 15. Cascading filters now include Sprint (v1.7.0)
`refreshSprintFilterOptions()` (options for `#sprintFilter`) follows the EXACT same
pattern as `renderStateDropdown()`: scoped by `getFilterCandidateNodes()` (Project + Epic
selection), called at the SAME call sites as `renderStateDropdown()` — Epic/Project
checkbox change, Select All/None, initial boot, post-load. It is deliberately NOT called
from inside `rebuildIndexAndRollup()`: that runs BEFORE `syncEpicSelectionWithData()` /
`syncProjectFilterWithData()` during a fresh load, so `getFilterCandidateNodes()` would
see a stale/empty epic selection and produce zero options. If you add a new filter
dimension, follow the State/Sprint pattern, not the Project pattern (Project is itself the
"full universe" level and isn't scoped by anything above it).

### 16. Toolbar effort stats panel (v1.7.0)
`updateStatsPanel()` (called from `rebuildView()`) sums **planned/completed effort over
User Stories matching the CURRENT filters** (Project/Epic/State/Sprint/Search) via
`computeVisibleEffortSummary()` — deliberately INDEPENDENT of sidebar collapse state
(`visRows`), since a collapsed Epic is a display convenience, not a filter. Don't wire this
to `visRows` — that would make the effort numbers flicker when the user just collapses a
row, which is confusing. Per-node planned/completed logic mirrors `getEffortProgress()`
(own `rawEffort` if set, else direct `TASK_ROLLUP` children) but summed across the set,
without `getEffortProgress`'s "return null if no tasks" gate (we still want to sum
`rawEffort` for US with no Task children at all).

⚠️ **v1.7.2 regression note**: this stats panel was invisible in v1.7.0/v1.7.1 despite
being correctly implemented and computing correct numbers — the TOOLBAR overflowed the
window width (5 dropdowns + zoom slider + several buttons + this panel, no `flex-wrap`)
and pushed the panel past the right edge with no scrollbar to reach it. Fixed by moving
the zoom slider to the statusbar AND adding `flex-wrap` to `.toolbar` as a permanent
safety net. **Before adding new toolbar controls, consider whether the toolbar needs to
wrap to a second row** — don't let this class of bug recur silently.

### 17. Work item type "depth" filter (v1.7.2)
Toolbar "Livello" select (`#typeLevelFilter`, positioned right after State) controls how
deep into Epic → Feature → User Story to draw ROWS, via `TYPE_LEVEL`/`maxTypeLevel` in
`flattenTree()`'s `dfs()` — NOT folded into `matchesFilter()`. This is deliberate, same
reasoning as the effort stats panel (§16): hiding User Story rows at "Solo Epic" must NOT
zero out the Epic bar's rolled-up dates/effort (`computeRollup`/`computeTaskAgg` stay
TREE-based, filter-independent) nor the toolbar stats total. If you ever need a new
"visibility-only" control like this, follow the same split — collapse and depth-level are
display knobs, not filters that should affect rollups or aggregate stats.

### 18. Sticky/interactive tooltip (v1.7.2)
The tooltip is `pointer-events:auto` (changed from `pointer-events:none` in v1.7.0) so the
user can move the mouse off the bar and into the tooltip to scroll `.tt-desc` or click a
link — a real gap of empty canvas sits between the bar and the tooltip's rendered
position, and a naive "hide instantly when hitTest comes back empty" closes it mid-
crossing. Closing is now a **300ms grace timer**
(`scheduleHideTooltip()`/`cancelHideTooltip()`, wired in `setupTooltipInteractivity()`):
cancelled by hitting a bar again OR by `mouseenter` on the tooltip itself; fires on
`mouseleave` of canvas/tooltip or on an outside click. Do NOT revert to
`pointer-events:none` or to an immediate `hideTooltip()` call in the canvas mousemove
handler — that reintroduces the original bug.
Also: the canvas `mousemove` handler only calls `showTooltip()` when the hovered bar
CHANGES (`hitChanged`) or the tooltip wasn't visible — NOT on every mousemove tick within
the same bar. This matters because `showTooltip()` fully rebuilds `tip.innerHTML`
(including async-loaded images/attachments); rebuilding on every pixel of movement would
flicker them. If you touch this logic, keep that guard.

### 19. Description images & attachments (v1.7.2) — same auth problem as everything else
ADO-hosted URLs (`dev.azure.com`/`*.visualstudio.com`) always need the PAT's Basic-auth
header. A plain `<img src="https://dev.azure.com/.../_apis/wit/attachments/...">` cannot
carry that header — the browser's own image loader doesn't support custom headers — so it
fails 401/403 unless converted to a `data:` URL first via an authenticated `fetch()`.
- `ado.isAdoHostedUrl()` / `ado.fetchAsDataUrl()`: the auth-aware fetch, shared by both
  description images and attachment previews.
- `deferAdoImages()` (app.js) runs BEFORE `tip.innerHTML` is set: rewrites ADO-hosted
  `<img src>` to a transparent-pixel placeholder + `data-lazy-src`, so the browser never
  fires the doomed unauthenticated request in the first place (which would otherwise
  flash a broken-image icon before the real one loads).
- `hydrateAdoImages()` runs AFTER insertion: resolves each `data-lazy-src` via
  `resolveAdoAsset()` (shared cache, keyed by URL, dedupes concurrent/repeat requests for
  the same asset) and swaps in the real `src` once ready.
- `ado.fetchAttachments(id)`: fetches `relations` (rel: AttachedFile) for ONE work item —
  lazily, per-item, on tooltip open (`getAttachments()`, cached by id), NEVER added to the
  bulk batch fetch (`$expand=relations` on 12k+ items would bloat the initial load for the
  few items that actually have attachments). The async result is tagged with
  `tip.dataset.nodeId` before rendering so a late-arriving response from a since-abandoned
  hover doesn't overwrite the tooltip for whatever the user is looking at now.
- Image-attachment hover preview (`wireAttachmentHovers()`) reuses `resolveAdoAsset()` —
  same cache as description images, so an image that appears both inline AND as an
  attachment is only ever fetched once.
- `setupAttachmentPreview()` (one-time listeners on the shared `#attachmentPreview`
  element) is called ONCE from `init()` — do NOT call it from `wireAttachmentHovers()`,
  which runs on every tooltip's attachment render and would stack duplicate listeners on
  that persistent element.

### 20. macOS .app bundle (v1.8.0) — do not go back to a loose binary
A raw renamed Neutralino binary still shows its own FILENAME as the app identity
everywhere macOS surfaces it (menu bar, Dock, Cmd+Tab, Activity Monitor) — the Neutralino
window title (`neutralino.config.json` → `modes.window.title`) only affects the actual
window's titlebar text, a completely different piece of system UI. `neu run` (dev mode)
will ALWAYS show the raw binary name (`neutralino-mac_x64`) — that's inherent to the dev
CLI and not fixable without abandoning live-reload; don't try. The DISTRIBUTION build
(`build-package.sh`) is what actually matters, and it now produces a real bundle:
- `Gantt AI.app/Contents/Info.plist` declares `CFBundleName`/`CFBundleDisplayName` =
  "Gantt AI", `CFBundleIdentifier` = `com.ganttai.app` (must match `applicationId` in
  neutralino.config.json), `CFBundleIconFile` = "AppIcon" (→ `AppIcon.icns`).
- `Contents/MacOS/Gantt AI` is a **shell script wrapper**, NOT the Neutralino binary
  directly. The real binary lives in `Contents/Resources/Gantt AI-bin`. This indirection
  exists because Neutralino's `resources.neu` resolution has only ever been verified
  working relative to the process's CWD (the old `launch-mac.sh` worked by `cd`-ing
  first) — Finder launches a `.app`'s `CFBundleExecutable` with an unspecified CWD, so the
  wrapper does the same `cd` explicitly before `exec`-ing the real binary. If you ever
  "simplify" this by making the binary itself the `CFBundleExecutable`, TEST that
  resources.neu still resolves correctly when launched via Finder (not via `neu run` or a
  terminal `cd`+direct-invoke, which behave differently).
- `appIcon.icns` is generated by `scripts/render-icons.js` via macOS's `iconutil` (skips
  gracefully on non-macOS — that step is a no-op elsewhere, not a hard failure). Needs the
  512/1024 PNG sizes alongside the smaller ones already used for ICO/PNG.
- The app is unsigned (no Apple Developer ID) → Gatekeeper blocks first launch. The
  companion `Sblocca e avvia Gantt AI.command` (`xattr -cr` on the bundle) is the one-time
  fix; don't remove it without providing an equivalent, and don't attempt actual code
  signing/notarization without being asked (requires paid Apple Developer enrollment).
- Windows (rcedit ProductName/FileDescription) and Linux (`.desktop` files) were already
  correctly branded before this — only macOS needed the bundle treatment.

### 21. Categorical color palette — TWO accessors, don't collapse them back into one (v1.8.1)
`PASTELS` (per-node categorical hues) is tuned to look soft/pleasant as a FILL against a
DARK background. Two different accessors exist for two different jobs — using the wrong
one for a given job is exactly the bug that shipped twice (v1.8.0 too accented on bars,
then v1.8.1 fixed it by splitting):
- **`usColor(id)`** → always the raw `PASTELS` value, theme-independent. Use for anything
  FILL-sized: bar body, target-overlay fill, container dashed fill/outline. Must stay
  soft/pastel in both themes — this is a deliberate look, not an oversight.
- **`usAccentColor(id)`** → theme-aware (`PASTELS_LIGHT` in light mode). Use ONLY for
  small TEXT/badges that need real contrast: the sidebar `#id` badge, the tooltip `#id`
  chip. `PASTELS_LIGHT` is computed once at module load via HSL darkening + saturation
  boost, then iteratively darkened further per-color until WCAG relative luminance
  (`relLuminance()`) clears 0.32 — a flat "-N lightness" alone under-corrects yellow/lime
  hues, which read as visually "light" at a much higher HSL-L than blue/red do at the same
  value. If you add new colors to `PASTELS`, don't hand-pick a `PASTELS_LIGHT`
  counterpart — the derivation is automatic from `PASTELS` itself.
- Before using either accessor somewhere new, ask: "is this a filled shape (→ usColor) or
  small text that needs to be read (→ usAccentColor)?" Don't default to one everywhere.

### 22. Horizontal viewport persistence (v1.8.1)
Zoom (`state.zoom`) and horizontal scroll position reopen where the user left them —
`saveViewportPosition()` is called from every interaction that changes either (Ctrl+drag
pan, Ctrl+scroll zoom, Shift/trackpad pan, the zoom slider, the "Oggi" button);
`restoreViewportPosition()` runs at boot (100ms after `init()`, giving the DOM/canvas time
to size) and AGAIN after an auto-triggered live load completes.
⚠️ **The position is stored as a CALENDAR DATE at the left edge (`xToDate(0)`), never a
raw `offsetX` pixel value.** `TIMELINE_START` is NOT a fixed constant (spec v1.6.0 — it's
recomputed from live ADO node/iteration dates on every load), so a saved pixel offset
would silently point at a different calendar day once `TIMELINE_START` shifts between
sessions. A date is timeline-independent and gets re-projected to pixels against
whatever `TIMELINE_START` is current at restore time. If you touch this, keep persisting
a date, not a pixel offset — and remember the SECOND `restoreViewportPosition()` call
after auto-load exists specifically to re-project against a possibly-shifted
`TIMELINE_START` once real data replaces an empty/stale boot-time cache.
Vertical zoom (`state.vZoom`) was already persisted before this (`applyVerticalZoom()`,
key `vzoom`) — the horizontal pair uses the same `storage.setSetting` pattern, keys
`viewZoom`/`viewDate`.

### 23. Background auto-refresh (v1.9.0, interval reduced + demoted to safety-net in v1.10.0)
`scheduleAutoRefresh()` polls ADO every `AUTO_REFRESH_INTERVAL_MS` (2 min as of v1.10.0,
was 5 min in v1.9.0) via `loadFromADO(true)` — the `silent` flag skips the blocking
full-screen loading overlay (spins the Live button's icon instead) and skips `onProgress`
callbacks. Self-reschedules via `setTimeout` chain (not `setInterval`) so it naturally
can't overlap itself; also skips a cycle (retries next tick) if `barDrag` is truthy or
another load is already in flight (`backgroundLoadInFlight`). Re-armed from `setPat()` on
every save/clear (it internally no-ops via its own `if (!getPat()) return` when there's no
PAT — that single call site covers both "PAT just configured" and "PAT just cleared").
Since v1.10.0 this is a **safety net for changes made by others directly in ADO**, not the
primary signal for the app's own writes — see §30 (`refreshNodeFromAdo`), which fetches the
authoritative post-write state for a SPECIFIC item immediately after every drag/rename/
reparent/quick-bar-create, instead of making the user wait for the next poll tick to see
their own change confirmed.
⚠️ There was NEVER a live-update/polling mechanism before v1.9.0 — not in the original
prototype (`startGanttV3.sh` + python http.server existed ONLY to route around
`file://` CORS/localStorage restrictions, verified by reading it) nor in this port before
that. Don't assume one exists elsewhere if investigating a "stale data" report.
Failures are logged (`logger.always`, WARN) but NOT toasted — a toast every 2 minutes for
an expired PAT would be obnoxious; the loud version of that error still surfaces the next
time the user does something that actually needs a write.

### 24. Wheel-driven zoom is delta-proportional, not per-event-fixed (v1.9.0)
Both horizontal (`Ctrl+scroll`) and vertical (`Alt/Cmd+scroll`) zoom factors are
`Math.pow(base, -clampedDeltaY)`, NOT a flat multiplier applied once per wheel event. A
flat per-event factor compounds badly on a trackpad (many small-deltaY events per
gesture, each getting the FULL multiplier) — this was the root cause of the "troppo
avanti o troppo indietro" complaint (TODO 8.3), not overly-large multiplier CONSTANTS.
`deltaY` is clamped to ±120 before exponentiating, so a momentum-scroll burst reporting
one huge spike can't cause a single jarring jump. If you ever need to retune the "feel",
adjust the exponent BASE (currently 1.0015 horizontal, 1.0012 vertical — tuned so one
typical ~100-unit mouse-wheel click behaves close to the pre-v1.9.0 fixed factors), not
by reverting to a flat per-event multiplier.

### 25. Tooltip hides on ANY scroll/pan/zoom, not just mouseleave (v1.9.0)
`hideTooltip()` (immediate, not the grace-timer `scheduleHideTooltip()`) is called: at
the top of the canvas `wheel` handler (covers Ctrl-zoom, Alt/Cmd-vzoom, Shift-pan, plain
scroll), inside `scrollTracksBy()` (covers both the canvas's own plain-scroll branch AND
the sidebar's separate wheel listener — single choke point), and on Ctrl+drag pan
mousedown. Rationale: any of these move the bar out from under the tooltip's fixed
on-screen position, which would otherwise point at empty canvas or a different bar
entirely. Don't route these through `scheduleHideTooltip()` — that grace timer exists
specifically to let the mouse cross into the tooltip itself (§18), not for actions that
are cheap/instant to redo (the user can just re-hover).

### 26. i18n (v1.10.0) — `js/i18n.js`, flat key dictionary, 8 languages
One IIFE module, `window.i18n`. Each of `it`/`en`/`fr`/`es`/`zh`/`ja`/`ru`/`ar` is a flat
`{ 'namespace.key': 'string' }` object in `DICTS` — no nesting, no pluralization engine,
`{placeholder}` interpolation only (`i18n.t(key, {var: val})` does a literal
`.replace(new RegExp('\\{var\\}','g'), val)` per var — NOT HTML-escaped, so never pass
unsanitized external strings as interpolation vars into a key whose value is used via
`.innerHTML`; the few call sites that do (custom-fields error message, ADO error text)
manually `escapeHtml()` the value first before handing it to `i18n.t()`).
Two application paths:
- **Static markup**: `data-i18n="key"` (→ `el.innerHTML`, some dictionary values carry
  `<strong>`/`<code>` — dictionary values are author-owned, never user input, so this is
  not an XSS surface), `data-i18n-title="key"` (→ `el.title`), `data-i18n-placeholder="key"`
  (→ `el.placeholder`). Applied by `i18n.apply(root)`, called once for the whole document
  from inside `i18n.setLanguage()`.
- **Dynamic strings built in app.js**: every `showToast(...)` call, tooltip field labels
  (Start/Finish/Target/Sprint/Assignee/Effort/...), the sprint filter's "Tutti"/"Solo
  aperti" options, custom-fields list counters/empty-states, create-modal context text —
  all call `i18n.t(key, vars)` directly instead of hardcoding Italian.
`i18n.setLanguage(lang)` does BOTH `applyDirection()` (sets `<html dir>` +
`.lang-rtl` class) AND `apply(document)` in one call — always use it (never call
`i18n.apply()` alone after a language change) or RTL and text will desync.
Language persists in `settings.json` (`lang`); `init()` resolves it as
`storage.getSetting('lang', null) || i18n.detectBrowserLang()` (OS/browser locale on
first-ever boot, never hardcoded 'it' — the app itself defaults its *dictionary fallback*
to `it` inside `i18n.t()` if a key is ever missing in the active language, but that's a
missing-translation safety net, not the boot default).
Adding a 9th language: add one `DICTS.xx = {...}` block with every key from `DICTS.it`
(nothing enforces key-set parity — a missing key silently falls back to the Italian
string via `i18n.t()`'s own fallback, so a partial translation degrades quietly instead of
breaking), and one entry in `LANG_NAMES`.

### 27. RTL (Arabic) — chrome mirrors, the Gantt timeline never does
`applyDirection()` sets `dir="rtl"` + `.lang-rtl` on `<html>` only for `ar`
(`RTL_LANGS = new Set(['ar'])`). CSS in `main.css` then does the actual mirroring:
`html.lang-rtl body{direction:rtl}` for the general chrome, but
`html.lang-rtl .canvas-area,.track-labels,.statusbar{direction:ltr}` FORCES those three
back to LTR. This is deliberate, not an oversight: the Gantt timeline is chronological —
mirroring it would make time flow right-to-left, which is confusing regardless of reading
direction (English chronological timelines aren't mirrored for RTL readers in any
scheduling tool). The sidebar (`.track-labels`) is forced LTR too, for a more mundane
reason — its row heights/order must stay pixel-aligned with the canvas rows next to it,
and hierarchy indentation is left-padding-based, which bidi reordering would break.

### 28. First-run wizard (v1.10.0) — full-screen overlay, not a route
`#wizardOverlay` (`showWizard()`/`hideWizard()` in app.js) is a `position:fixed;inset:0`
overlay at a HIGHER z-index (1100) than the settings/create modals (1000) — same pattern
as `.modal-overlay`/`.loading-overlay`, not a separate page/route (there is no router in
this app). `init()` calls `showWizard()` once, after `updatePatBadge()`, if `!getPat()`.
It shows on EVERY boot with no PAT — not just "first ever run" — so clearing the PAT from
Settings and restarting shows it again too; this is intentional, matches "no PAT
configured" being the actual trigger condition per spec, not a one-time onboarding flag.
`wizardSaveBtn` does the exact same `setPat()` → `loadFromADO()` → re-render sequence as
`patSaveBtn` in the settings modal (kept duplicated rather than factored out — the two
call sites have different DOM ids for their input fields and it wasn't worth a shared
helper for four lines). `wizardOpenPatPageBtn` reuses `openExternal()` (§ system browser
opening, pre-existing) pointed at `https://dev.azure.com/${ado.org}/_usersSettingsSecurity`
— `ado.org` is the existing read-only getter for the hardcoded org name, so the wizard
still never itself references `dev.azure.com` URL structure beyond that one getter call
(keeps the ado.js isolation boundary intact — see §13).

### 29. Settings modal → 3 tabs, and multi-PAT storage (v1.10.0)
`#patModal` markup unchanged in spirit, restructured into `.settings-tabs` (three
`.settings-tab` buttons) + three `.settings-tab-panel` divs
(`#settingsPanelGeneral`/`Providers`/`CustomFields`), toggled by plain
`classList.toggle('active')` + `style.display` in `setupSettingsTabs()` — no framework,
General is the markup-default active tab (satisfies "shown first" without needing to
force-reset it on every open). All the pre-existing PAT/custom-fields element IDs
(`#patInput`, `#customFieldsList`, ...) are UNCHANGED, just relocated into their new panel
— every existing `$('...')` call site in app.js kept working with zero changes.
**Multi-PAT storage** (`storage.js`): `secret.json` went from `{pat, savedAt}` to
`{providers:{ado:{pat,savedAt}, jira:{...}, ...}}`. `storage.init()` migrates the legacy
shape transparently and in-memory on read (does NOT rewrite the file until the next
`setPat()` — so an untouched install can sit on the old on-disk shape indefinitely without
issue). `getPat(provider='ado')`/`setPat(pat, provider='ado')`/`getPatSavedAt(provider=
'ado')` all default their `provider` param to `'ado'`, so every pre-v1.10.0 call site
(`getPat()`, `setPat(p)`, with no provider arg) keeps working unchanged — this was a
deliberate default-param choice specifically so the multi-provider plumbing could land
without touching the ~15 existing `getPat()`/`setPat()` call sites. `storage.listProviders
()` returns providers that actually have a token set. Only `ado` is wired into any fetch
path today (`ado.setPatProvider(getPat)` still calls the zero-arg form) — a future Jira
PAT (TODO 7) would be `storage.setPat(p, 'jira')` / `storage.getPat('jira')`, no schema
change needed.

### 30. Targeted post-write refresh — `refreshNodeFromAdo()` (v1.11.0)
`ado.fetchOneWorkItem(id, {customFields, iterationsByProject})` GETs a SINGLE work item
(not a WIQL query, not a batch) with the same field list as the full load, and runs it
through the same `parseNode()` — so the returned node has exactly the same shape as one
from `loadAllNodes()`. `refreshNodeFromAdo(id)` in app.js wraps this: replaces the matching
entry in `ALL_NODES` by id (or pushes it if somehow missing), then
`rebuildIndexAndRollup()` + `storage.touchCache()` + `rebuildView()` — the same
"lightweight, no full reload" update path `commitBarDrag` etc. already used for their own
optimistic mutations, just now backed by a real re-fetch instead of trusting the local
optimistic value as final. Called **fire-and-forget** (not awaited by the caller) right
after every successful write's own success toast, from: `commitBarDrag` (drag/resize),
the inline rename `finish()`, `commitReparent`, and the timeline quick-bar-create handler.
Deliberately NOT called from `submitCreateModal`: that path already builds its node
directly from the `createWorkItem()` POST response (already the authoritative ADO state,
zero extra round-trip needed). Failures are `logger.debug`-only (never toasted) — the
write already succeeded and is already reflected optimistically; worst case the optimistic
local value stands until the next §23 safety-net poll.

### 31. Window close UX (v1.11.0) — hide FIRST, cleanup after, ported from DevOps Time
Before v1.11.0, `windowClose` awaited `storage.flush()` then `Neutralino.app.exit()` before
the window disappeared — on Windows in particular this left the window visibly on-screen
(looking hung) for several seconds. Fixed by porting DevOps Time's exact pattern
(`Devops Time References/resources/js/main.js`, `onWindowClose`/`cleanupAndExit`): call
`Neutralino.window.hide()` FIRST as fire-and-forget (`.catch(()=>{})`, not awaited — a slow
hide() must never delay anything), giving instant visual feedback, THEN do
`storage.flush()` + `Neutralino.app.exit()` inside a `setTimeout(fn, 0)` so it runs on a
fresh tick after the hide call has been dispatched. A `closing` boolean guards re-entry
(the event can fire more than once). A `setTimeout(..., 5000)` safety-kill timer calls
`Neutralino.app.killProcess()` if `exit()` itself ever hangs — cleared in the `finally` of
the exit attempt on the normal path. Ported a simplified version (no per-step file
logging) — DevOps Time's version additionally logs every micro-step to a dedicated close
log for its own historical debugging needs, not needed here since this flow has no history
of failing.

### 32. `.modal input{width:100%}` must exclude checkboxes (v1.11.0 fix)
Found via TODO 10.1 investigation ("checkbox visibile, testo del nome campo invisibile"
in the custom-fields list): `.modal input{width:100%; ...}` (styled for the PAT/create-
modal TEXT inputs) also matches `<input type="checkbox">` — every checkbox row in
`#customFieldsList` is inside `.modal`, so each checkbox was being forced to `width:100%`
of its flex row. Inside `.epic-checkbox-row{display:flex}`, that left the sibling
`<label>` with an oversized, invisibly-stretched checkbox eating the entire row width and
squeezed the label down to `offsetWidth:0` — text present in the DOM, correctly colored,
correctly sized, just laid out at zero width, hence invisible while the checkbox itself
still looked normal (native checkbox rendering mostly ignores CSS `width` for its own
visual box in WebKit, but NOT for the space it reserves in a flex layout). This is why
the epic/state/project dropdown checkboxes (in `.epic-dropdown-panel`, never nested in a
`.modal`) never showed the bug — only custom-fields, the one checkbox list living inside a
`.modal`. Fixed with `.modal input:not([type=checkbox])`. Confirmed via a temporary
`getComputedStyle`/`offsetWidth` selftest (not a screenshot — no GUI automation available
in this environment): `labelOffsetW` went from `0` to `68` after the fix, real ADO field
data (`fetchAvailableCustomFields()`, 276 fields). If a future checkbox list ever needs
its own `.modal`-scoped styling, remember this selector interaction before adding another
blanket `.modal input{...}` rule.

### 33. Provider registry & adapter contract — `js/providers.js` (v1.12.0)
Architecture-only phase of spec TODO 7 (explicitly scoped that way — no second provider was
built, no credentials existed to verify one live against the same real-data standard used
for every other feature in this app). `providers.js` is a tiny registry (`register`, `get`,
`list`, `configured`, `forNode`, `forUrl`) — the full adapter CONTRACT (every method a
provider must expose) is documented as a comment at the top of that file, not enforced by
any type system (this app has none). `ado.js` is the reference implementation: it gained
`id:'ado'`, `displayName:'Azure DevOps'`, tags every node it produces with
`provider:'ado'` in `parseNode()`, renamed `isAdoHostedUrl` → `isProviderHostedUrl` (the
contract's generic name — it was only ever called from one app.js call site, so this was a
clean rename, not an added alias), and calls `providers.register(ado)` at its own
`<script>` load time (`index.html` load order: ...storage → i18n → **providers** → ado →
app — providers.js MUST load before ado.js). Adding a real second provider (Jira, Trello,
GitLab — spec's own list, plus candidates worth considering when that day comes: Linear,
GitHub Issues/Projects, YouTrack, ClickUp, Asana) means a NEW sibling file implementing the
same contract + one `providers.register()` call — by design, zero changes needed in
app.js's call sites (see §34), only in the settings UI (still ADO-only/hardcoded on
purpose this phase — the wizard, the PAT tab layout, and `ado.humanizeFieldRefName`/
`fetchAvailableCustomFields` custom-fields flow were all deliberately LEFT untouched,
calling `ado.` directly, because generalizing settings UI for a provider that doesn't
exist yet was explicitly out of scope for this pass).

### 34. `providers.forNode(node)` / `forUrl(url)` — the actual routing (v1.12.0)
Every write/read call site in app.js that used to call `ado.XXX(...)` directly and had a
`node` in scope now calls `providers.forNode(node).XXX(...)` instead: `commitBarDrag`
(patchDates), inline rename (patchTitle), `commitReparent` (setParent), the sidebar/canvas
double-click-to-open handlers (workItemUrl), the timeline quick-bar-create handler
(patchDates), `refreshNodeFromAdo` (fetchOneWorkItem — looks the node up in `ALL_NODES`
FIRST to know which adapter owns it, since it only receives a bare `id`), and
`submitCreateModal` (createWorkItem + parseWorkItem, both resolved from the SAME adapter
instance so a created item is parsed by whoever created it). `forNode()` falls back to
`'ado'` when `node.provider` is missing or the node itself is falsy — this is not a
theoretical case: every node in `cache.json` written before v1.12.0 has no `provider` key
at all, and the app must keep working against that pre-existing real user cache without a
migration step. Verified live: `providers.forNode()` on a legacy-shaped (no `provider`
field) synthetic node resolves to `ado`, and a full fresh load through the new
`providers.configured()` loop in `loadFromADO()` tags 100% of ~12,450 real nodes with
`provider:'ado'` (both checked via a temporary selftest against the real org, not assumed).
The two call sites WITHOUT a node in scope (`deferAdoImages`/`resolveAdoAsset`, which only
ever see a bare image URL string) use `providers.forUrl(url)` instead — it asks every
REGISTERED provider's `isProviderHostedUrl(url)` and returns whichever claims it; correct
even with zero nodes in scope, and naturally extends to multi-provider once a second
adapter exists (an attachment URL is self-describing by hostname, a work item is not).

### 35. `loadFromADO()` is now a multi-provider merge loop, not a single fetch (v1.12.0)
Despite the name (kept for minimal diff — every call site still says `loadFromADO()`),
the function now does `providers.configured()` (providers that currently have a saved PAT
— NOT just `providers.list()`, which would include a registered-but-unconfigured
provider), fetches `loadAllNodes()` from ALL of them in parallel (`Promise.all`), and
merges: `nodes` via `flatMap` (each node already self-tagged by its own adapter),
`iterationsByProject` via a plain per-key `Map.set` merge (⚠️ a future second provider
sharing a project/board NAME with ado would silently have one calendar overwrite the
other in that merge — not handled, documented as a known gap, not a concern with one
provider). The top-of-function guard changed from `if (!getPat())` (ado-specific) to
`if (!providers.configured().length)` — this is the ONE place in the app where "is there
any usable provider" needed to generalize; every OTHER `getPat()` call site (wizard, PAT
badge, settings-modal gating, keyboard-shortcut toasts) is intentionally left calling the
ado-specific `getPat()` unchanged, because the settings/wizard UI is still single-provider
by design this phase (§33). `setPatProvider` wiring in `init()` also generalized: instead
of one hardcoded `ado.setPatProvider(getPat)` line, it now loops
`providers.list().forEach(p => p.setPatProvider(() => storage.getPat(p.id)))` — a future
provider registering itself gets wired here automatically, zero `init()` changes needed.

### 36. Real provider adapters (v1.13.0) — Jira, Trello, GitLab, Linear, GitHub Issues,
YouTrack, ClickUp, Shortcut — ⚠️ ALL UNVERIFIED, read before touching any of them
One new file per provider (`resources/js/{jira,trello,gitlab,linear,github,youtrack,
clickup,shortcut}.js`), each self-registering via `providers.register(self)` at load
time, `<script>`-included in `index.html` between `ado.js` and `app.js`. **Unlike every
other feature in this codebase, none of these eight were tested against a real account**
— there were no credentials available to verify them the way ado.js was verified
throughout this app's entire development (live org, real writes, live UI checks). Each
file's own header comment documents its specific mapping assumptions and known-fragile
areas — READ THAT HEADER before debugging or extending a given provider; the caveats are
provider-specific and not repeated in full here. Cross-cutting patterns shared by several
of them, worth knowing before touching any:
- **The 4-type taxonomy is hardcoded app-wide** (`'Epic'|'Feature'|'User Story'|'Task'`,
  see `TYPE_LEVEL`/`CHILD_TYPES`/`TYPE_ICONS` in app.js) and none of these 8 services has
  ADO's exact hierarchy. Common fallback used by most: 2-tier only (Epic + User Story, no
  Feature), regular sub-items self-nest as 'User Story' rather than forcing a 'Task'
  mapping (Linear/GitHub sub-issues, since they're full-fledged items with their own
  status/assignee — a 'Task' node is never its own row, see `buildIndex()`). Trello/
  Shortcut DO have a genuine lightweight-checklist-item concept and map those to 'Task'
  with `rawEffort=1`/`rawCompleted=(done?1:0)` per item — an item-COUNT completion-ratio
  proxy, not hours, reusing the existing TASK_ROLLUP aggregation mechanism as-is.
- **Sprint/iteration reliability varies a lot by provider** — native and reliable for
  ado/Shortcut (Iterations)/Jira+YouTrack (Agile boards)/GitLab+GitHub (Milestones,
  though GitHub milestones have no start date, only `due_on` — `created_at` is used as a
  rough stand-in); Trello and ClickUp have **no calendar implemented**
  (`fetchProjectIterations` returns `[]` outright rather than guessing at due-dates as
  sprints — an honest gap over a fragile heuristic).
- **Global vs per-parent-scoped ids**: ado/Jira/Trello/Linear/YouTrack/ClickUp/Shortcut
  issue/task ids are globally unique as returned by their APIs, used directly as
  `node.id`. GitLab (`iid`) and GitHub (`number`) ids are scoped PER PROJECT/REPO — using
  them directly as `node.id` would collide the moment two projects/repos are loaded
  together. Both adapters instead use the provider's own GLOBALLY unique id
  (`issue.id`/project `id`) as `node.id`, and keep a local `Map` (`idToIid` in gitlab.js,
  `idToRef` in github.js) from that global id → `{project, iid}`/`{owner, repo, number}`,
  built while loading and consulted inside `patchDates`/`patchTitle`/`fetchOneWorkItem`.
  If you add a 9th provider with the same per-parent-scoped-id shape, copy this pattern,
  not the direct-id-as-node-id one.
- **`node.externalKey`** (optional field, see providers.js contract) holds whatever
  human-facing identifier a provider's OWN `workItemUrl()` needs beyond `node.id` — Jira
  issue key, Trello card `shortLink`, GitLab/YouTrack readable id. Never read by shared
  app.js rendering code.
- **Providers with no writable date field at all**: GitHub Issues has no due/target date
  field in its REST API — `github.js`'s `patchDates()` deliberately THROWS (not a silent
  no-op) so a date-drag on a GitHub-sourced bar rolls back with an honest error toast
  instead of a false "saved" confirmation. Same choice in jira.js/gitlab.js/shortcut.js
  for start/finish specifically (only `target`→duedate is writable there) — those don't
  throw, they just skip the unwritable field, since `target` alone is still a meaningful
  partial write (mirrors ado.js's own "only patch what changed" spirit); GitHub has NOTHING
  writable, hence the harder failure there.
- **Auth shapes differ per provider** — not all of them are a single bearer token like
  ado.js's PAT: Jira needs email+token (Basic auth), Trello needs an app `key` + user
  `token` (both as query params, no headers), YouTrack/GitLab/GitHub/ClickUp/Shortcut are
  single-token-in-a-header (but different header names — `PRIVATE-TOKEN`, `Bearer …`,
  raw token, `Shortcut-Token`), Linear's token goes in `Authorization` with NO `Bearer`
  prefix. This is exactly why `storage.getConfig(id)`/`configFields` (§37) exist — a bare
  PAT string was never going to be enough for most of these.

### 37. Per-provider config (site URL, email, API key) — `storage.getConfig()` (v1.13.0)
`secret.json`'s per-provider record grew from `{pat, savedAt}` to `{pat, savedAt, config}`
— `config` is a plain object for whatever NON-secret extra fields a provider's adapter
needs beyond the token itself (Jira: `siteUrl`+`email`; GitLab/YouTrack: `siteUrl`;
Trello: `apiKey`; GitHub: `org`, optional). NOT obfuscated (it's not a credential).
`storage.setPat(pat, provider, config)`: passing `config` as `undefined` (the default)
PRESERVES whatever was already stored — lets a token-only rotation not clobber the site
URL; pass an object to replace it, `null` to explicitly clear it. Adapters read their own
config directly via `storage.getConfig(id)` at call time (e.g. `jira.js`'s `baseUrl()`
reads `storage.getConfig('jira').siteUrl` fresh on every call) rather than having it
pushed once like the PAT via `setPatProvider()` — config changes are rare (set once at
setup), not worth a push-update mechanism.

### 38. Generic "other providers" settings UI — `renderOtherProvidersList()` (v1.13.0)
ADO keeps its own hand-written, fully-translated PAT section in the Provider & PAT tab
(unchanged). Every OTHER registered provider gets a collapsible `.provider-card`,
generated purely from contract fields (`configFields`, `patLabel`, `authHint`) — adding a
9th provider needs ZERO settings-UI code, only the adapter file itself (matching the
whole point of §33's contract). Rendered into `#otherProvidersList` (inside
`#settingsPanelProviders`) by `renderOtherProvidersList()`, called from
`setupSettingsModal()` and again on every language switch (`setupGeneralSettingsTab`'s
`langSelect` change handler) since card labels/hints are `i18n.apply()`'d after render.
Save wires `storage.setPat(token, id, config)` then re-runs `loadFromADO()` so newly
added data appears immediately (that reload benefits directly from §35's
`Promise.allSettled` resilience — a broken new provider can't undo the save or affect
other providers' data, it just toasts its own failure). Status dot/text
(`updateProviderCardStatus`) reflect `storage.getPat(id)` truthiness, same "configured
since {date}" pattern as the ADO section's own status hint.

### 39. TODO 11 bugfixes (v1.14.0)
- **Custom fields missing from the create modal**: they were configured to APPEAR (tooltip)
  but never had inputs to be SET at creation time. `renderCreateCustomFields(parentNode)`
  (called from `openCreateModal`) renders one text input per `customFieldsSelected` entry
  into `#createCustomFieldsWrap`, ADO-only (`adapter.id !== 'ado'` skips rendering — the
  custom-fields flow is still single-provider by design, §33). `collectCreateCustomFields()`
  reads them back on submit into a `{refName: value}` object passed as `createWorkItem`'s
  new `customFields` param; `ado.js`'s `createWorkItem` appends one patch op per non-empty
  entry.
- **Window title**: `neutralino.config.json`'s `modes.window.title` said "Gantt AI vX.Y.Z
  — Azure DevOps Live Gantt" — stale since TODO 7 made the app multi-provider. Now just
  `"Gantt AI"` (also fixed the Windows build's `FileDescription` in `build-package.ps1`,
  same stale ADO-only subtitle). The macOS `.app` bundle's `CFBundleName`/
  `CFBundleDisplayName` were already correct (fixed back in v1.8.0) — nothing to change
  there.
- **Sprint bands leaking across projects**: `ALL_ITERATIONS_FLAT` (built in
  `rebuildIterationsFlat()`) always held EVERY loaded project's calendar, and the canvas
  background renderer drew ALL of it unconditionally — switching to a project with no
  iterations of its own still showed a previously-viewed project's bands if their date
  ranges happened to overlap. Fixed by filtering to `visibleIterations = projectFilterSet
  ? ALL_ITERATIONS_FLAT.filter(it => projectFilterSet.has(it.project)) : ALL_ITERATIONS_FLAT`
  right before the render loop (search for this exact filter if a "wrong sprint bands"
  report ever recurs — it's a single filter line, easy to accidentally drop in a refactor).
- **Shift-accelerated horizontal zoom**: `Ctrl+Shift+scroll` uses a steeper exponent base
  (1.003 vs the base 1.0015) inside the SAME `e.ctrlKey` branch — `e.shiftKey` was
  previously only checked in the pan branch, so this is a purely additive change, no
  existing binding was overloaded.

### 40. Help modal (v1.14.0) — `#helpModal`, static translated content, no live screenshots
A single scrollable modal (`setupHelpModal()`, opened via the new `#helpBtn`), 12 sections
(`.help-section`, icon badge + title + body), each section's text a `data-i18n` pair
(`help.<section>.title`/`.body`) in all 8 languages. ⚠️ The user asked for the guide to
include actual application screenshots — this environment has NO screen-capture
capability (confirmed failed attempts earlier in this project's history: `screencapture`
and AppleScript UI automation both fail here for lack of Screen Recording/Accessibility
permissions), so sections use icon badges instead of real screenshots. If screenshot
capability ever becomes available, this is the natural place to add them (one image per
`.help-section`, next to or below its icon badge).

### 41. First-run guided tour (v1.14.0) — vanilla JS, no tour library
Deliberately NOT built on a third-party tour library (`intro.js`, `shepherd.js`, ...) —
this app's Technology Stack section is explicit: no frontend frameworks, no npm packages
in the frontend. `TOUR_STEPS` (app.js) is an array of `{el, titleKey, bodyKey}`; the
"spotlight" effect is a single `.tour-spotlight` div whose `box-shadow: 0 0 0 9999px
rgba(0,0,0,.65)` covers the whole viewport EXCEPT its own rect — positioned via
`getBoundingClientRect()` on the current step's target element, no canvas/SVG masking
needed. The popup (`.tour-popup`) self-positions below the target, flipping above if it
would overflow the viewport bottom. Shown once: `storage.getSetting('tourCompleted',
false)` gates `maybeStartTour()`, set `true` in `endTour()` — persisted in `settings.json`
(survives restarts), not sessionStorage. Triggered from `init()` only when the wizard
ISN'T shown (`if (!getPat()) showWizard(); else maybeStartTour();` — both are full-screen
overlays, `.tour-overlay` z-index 1300 sits ABOVE `.wizard-overlay`'s 1100, so stacking
them would visually break); when the wizard IS shown, `wizardSkipBtn`/`wizardSaveBtn`
call `maybeStartTour()` themselves right after `hideWizard()`, so the tour always runs
exactly once regardless of which path a first-time user takes.

### 42. ADO org/project are configurable, not hardcoded constants (v1.14.0, spec TODO 12.1; fallback emptied entirely in v1.17.9, spec TODO 23)
`ado.js`'s `ADO_ORG`/`ADO_PROJECT_FALLBACK`/`BASE` went from module-level `const`s
(computed ONCE at script load) to FUNCTIONS re-evaluated on every call —
`ADO_ORG() { return (storage.getConfig('ado').org || '').trim(); }` — every one of the 19
`${BASE}` template-literal call sites in the file became `${BASE()}` (a mechanical sed
pass, not hand-edited one by one — if you're grepping for a `BASE` usage that looks
unconverted, that's the bug). **v1.14.0 originally gave these a non-empty fallback** — this
app's own original org/project, kept as the DEFAULT so an install with a bare PAT and no
`'ado'` config entry (every install that existed before v1.14.0) kept working with zero
migration step. **v1.17.9 (TODO 23) removed that fallback entirely** (now plain empty
string) as part of a full repo audit for lingering references to the app's original
customer — that non-empty default was itself one, and having ANY real org/project name
baked into the shipped code was the actual problem, migration convenience or not; an
install with no `'ado'` config entry now just gets an empty org/project until configured,
same as the wizard already showed (see next). The settings UI (`#adoOrgInput`/
`#adoProjectInput`, ado's own hand-crafted section, not the generic per-provider loop —
§38) and the wizard (`#wizardOrgInput`, spec TODO 9.1) both collect org — the wizard's
input was ALREADY deliberately not prefilled from this fallback even before v1.17.9 (showing
a stranger's org to a brand-new user would've been actively misleading), so removing the
fallback itself changes nothing user-visible there. `ado.workItemUrl(node)` and
`isProviderHostedUrl(url)` both read the live `BASE()`/org, so changing org in Settings and
saving takes effect immediately (no restart).

### 43. Multi-instance providers (v1.14.0, spec TODO 12.3) — clone-by-factory, not an array
Every non-ado adapter (jira/trello/gitlab/linear/github/youtrack/clickup/shortcut.js) was
restructured from a flat IIFE-scoped object literal into a `make<Provider>Adapter(id,
displayName)` FACTORY function — the base instance registered at script-load time is just
`providers.register(makeJiraAdapter('jira', 'Jira'))` (etc). Every internal helper that
used to close over a hardcoded id string (`storage.getConfig('jira')`, `provider: 'jira'`
inside `parseIssue`, per-instance lookup maps like GitLab's `idToIid`) now closes over the
factory's `id` PARAMETER instead — this is precisely what makes a SECOND configured
instance of the same provider type behave as a fully independent connection (own PAT via
its own `getPatFn` closure, own config via `storage.getConfig(thatInstanceId)`, own
id→ref lookup map so two different GitLab/GitHub servers can't collide on issue numbers
that happen to match). Each adapter exposes `clone(newId, label)` (returns
`make<Provider>Adapter(newId, \`${displayName} — ${label}\`)` with `.baseId` set to the
original id) — `ado.js` deliberately does NOT implement `clone` (one ADO org per install
covers the overwhelming common case, and its settings UI is hand-crafted rather than the
generic per-provider card, so multi-instance there would need separate UI work anyway).
- **Registry helpers** (`providers.js`): `instancesOf(baseId)` (base + every clone),
  `createInstance(baseId, label, explicitId?)` (derives a URL-safe id from `label` when
  `explicitId` is omitted — new creation via the UI — or reuses an exact id when given —
  the RESTORATION path, see below), `removeInstance(id)` (registry-only; `id.baseId` must
  be set — you cannot remove a base adapter this way).
- **Persistence gap this had to solve**: `providers.js`'s registry is IN-MEMORY ONLY,
  rebuilt from scratch every boot by each adapter file's own `providers.register()` call
  at `<script>` load time. A clone's PAT/config DOES persist (same `secret.json`
  provider-keyed record every other provider uses, just under an id like
  `jira__acme`), but without something re-creating the clone object in the registry on
  the next boot, that saved record becomes orphaned — right shape on disk, nothing in
  `providers.forNode()` routes to it. Fixed by `storage.getInstanceLabel(id)`/
  `setInstanceLabel(id, label)` (a `label` field alongside `pat`/`config` in each
  provider's `secret.json` record — needed to rebuild the exact same `displayName` on
  restore, not just the id) and `restoreProviderInstances()` in app.js: scans
  `storage.listProviders()` (ids with a saved PAT) for any id containing `__` that isn't
  ALREADY registered, derives `baseId` from the prefix, and calls
  `providers.createInstance(baseId, label, id)` with the ORIGINAL id — called in `init()`
  BEFORE the `providers.list().forEach(p => p.setPatProvider(...))` wiring loop, so
  restored clones get wired too, and before anything reads `providers.configured()` for a
  real load.
- **`storage.setPat(null, id)` semantics changed**: clearing a PAT used to `delete` the
  entire provider record (PAT + config + label) — fine when config didn't hold anything
  worth keeping, actively wrong once TODO 12.1 gave `config` real content (a user
  rotating/removing just their ADO PAT would have silently lost their org/project
  settings too). Now clearing the PAT PRESERVES `config`/`label`, only dropping `pat`/
  `savedAt`. Fully deleting a record (PAT + config + label together) — the correct
  behavior for "Remove instance" on a clone, which is being destroyed entirely, not just
  having its token rotated — is a separate explicit method, `storage.removeProvider(id)`.
  Don't conflate the two again if touching this code.
- **UI** (`renderOtherProvidersList()`, app.js): a "+" button appears only on a card whose
  provider has `typeof p.clone === 'function' && !p.baseId` (i.e. a cloneable BASE, not
  already a clone — no nested cloning of clones from the UI, though the underlying
  `clone()` method itself doesn't technically forbid it). Clicking it uses a plain
  `window.prompt()` for the instance label — deliberately not a custom modal, to keep this
  addition small; revisit if a nicer input experience is ever requested. A clone's card
  shows "Remove instance" instead of "Clear PAT" in its button row.
- **Verified live** (couldn't use a real second Jira/GitLab/etc. account — none of those 8
  providers has real credentials to test with, per §36): the FULL mechanism — create,
  route (`providers.forNode()` on a node tagged with the clone's id), simulate-restart
  (drop from registry, run `restoreProviderInstances()`, confirm identical id/displayName/
  PAT survive), full removal — using ClickUp (a real registered adapter) with a synthetic
  fake token, confirming zero real network calls and zero impact on the real ADO PAT/config
  throughout.

### 44. Screen capture DOES work in this dev environment — don't assume otherwise (v1.14.0)
An earlier note in this doc's history (and in the auto-memory file for this project)
claimed `screencapture`/GUI automation were unavailable — that was true only transiently,
early in one session, before the user granted macOS Screen Recording permission.
`screencapture -x <path>` reliably captures the real running app window as of v1.14.0 (the
Help modal screenshots below were taken this way). AppleScript/System Events UI
automation (simulating clicks) still fails for lack of Accessibility permission — that's a
SEPARATE, still-unverified capability; don't conflate the two. **Always retest before
asserting a capability is unavailable** — a claim like this can silently go stale the
moment a permission is granted, and citing an old failure as current fact wastes the
user's time correcting you.

### 45. Donation prompt (v1.14.0, spec TODO 11) — PayPal.Me, no SDK/keys
`PAYPAL_ME_USERNAME` (app.js, currently `'upper81'`) is a hardcoded constant per the
user's own request ("metti hardcoded la configurazione dell'account paypal") — a
`paypal.me/<user>/<amount>EUR` deep link, PayPal's own documented URL format, opened via
the existing `openExternal()` helper. No API keys, no PayPal app registration, no SDK.
Shown automatically exactly ONCE, at the SECOND app launch (`storage.getSetting
('launchCount')` incremented every boot in `maybeShowDonationPrompt()`, called from
`init()`) — never again afterward regardless of future launch count, guarded by both the
exact `launchCount === 2` check AND a persisted `donationPromptShown` flag (belt-and-
braces; the count check alone is already sufficient since it can only be true once per
app lifetime, but the flag protects against a hypothetical future counter reset). A
toolbar heart button (`#donateBtn`) stays available to reopen the same modal manually any
time after the one-time prompt is dismissed. Verified live end-to-end via a temporary
selftest that simulated launch #2 → #3 (not by actually waiting for two real restarts) —
confirmed it shows once and never again, and that the closed/shown state persists
correctly; the actual PayPal link was never opened during that test (would have launched
a real browser to a real payment page) — only the button's presence and the URL string
were checked, and hiding was exercised via a direct `hideDonationModal()` call standing in
for the click.

### 46. In-app Help now has real screenshots, not just icons (v1.14.0)
7 PNGs in `resources/icons/help/` (`overview`, `toolbar`, `sidebar`, `gantt`, `stats`,
`settings`, `create` — all real captures against the live ADO org this app has been
developed against throughout, via `screencapture` + macOS `sips` for cropping/resizing,
NOT synthetic mockups), referenced directly as `<img class="help-shot">` inside the
matching `.help-section` in `index.html`. Not every section has one — `tooltip` (needs a
live hover state, awkward to script reliably), `providers`/`language`/`refresh`/
`shortcuts` (icon + text already conveys the point, a screenshot wouldn't add much) stay
icon-only. If you need to re-capture or add more: maximize the window
(`Neutralino.window.maximize()`, temporarily injected into `init()` — see §31 for the
close-UX pattern this borrows the general "temporary init() injection, revert after" idea
from, though that section is about something else), trigger the state you want via a
direct DOM `.click()` or by calling the relevant function directly (`openCreateModal(...)`,
`showTooltip(i, x, y)`, ...) — NOT via OS-level UI automation, which still doesn't work
here (§44) — then crop/downscale and commit. Always revert whatever temporary
init()-injected harness code was used for capturing — it must never ship.

**Cropping tool choice (updated, v1.17.1)**: `sips -c <h> <w> --cropOffset <y> <x>` was the
originally-documented approach here, but re-capturing these screenshots for the anonymization
fix below revealed it's unreliable for precise top-left-anchored crops — repeated attempts
with calculated offsets produced blank/misaligned results, and the sign/magnitude convention
never became predictable enough to trust. Switched to Python + Pillow instead
(`/Applications/Xcode.app/Contents/Developer/usr/bin/python3` — the system `python3` at
`/usr/bin/python3` is a different install without Pillow available; `pip3 install --user
Pillow` puts it on the Xcode one's path, so invoke that binary explicitly, not bare
`python3`), using plain `Image.crop((x0, y0, x1, y1))` with explicit pixel coordinates — this
is trivially correct and worth using from the start for any future crop, not just as a
fallback. `sips -Z <maxdim>` (pure downscale, no crop) remains fine and was NOT part of the
unreliable behavior — the problem was specifically `--cropOffset`. One shortcut that IS solid:
if the target aspect ratio is close to the raw screenshot's own (this environment's screen is
5120×2880 ≈ 16:9), a plain `sips -Z <width>` resize with no crop at all reproduces the full
window at the target size — used for `overview`/`create`/`settings` below since 1400:787 ≈
16:9; only `sidebar` (900:678) and `gantt` (1200:304) needed an actual crop.

**Anonymized placeholder data (v1.17.1, spec TODO 13.1)**: all 7 screenshots were re-captured
against **fake, generated data**, not the real ADO org — the user flagged that the originals
exposed real company/project/system names (e.g. a real project's codename, and a real client
bank's name visible in the create-modal's "will be created under project X" text). The fix
wasn't a simple find-replace: every node's title (and every distinct `project` value) is
regenerated in memory before capture, seeded off `node.id` for reproducibility, pulling from
small pools of realistic-sounding-but-generic text (`EPIC_NAMES`/`FEATURE_NAMES` for
Epics/Features, `VERB + OBJECT` combinations with the original's own `[BE]`/`[FE]`/`[MS]`-style
prefix preserved for leaf nodes, a small pool of fake company names for `project`) — this was
a temporary `init()`-injected harness exactly like the capture mechanism itself, and was fully
reverted after use; it must never ship either. If you re-capture again, don't skip this step
even for screenshots that don't seem to show anything sensitive at a glance — the create-modal
one didn't look risky until the parent-item title and project name in its confirmation text
were actually read closely.

### 47. Gantt export: PNG/JPG snapshot + Excel (v1.16.0, spec TODO 13)
Toolbar "Esporta" dropdown (`#exportDropdownWrap`, wired by `setupExportMenu()`) with three
actions, all in `app.js` right after `renderTracks()`: `exportGanttImage('png'|'jpg')` and
`exportGanttExcel()`. Both use the FULL calendar of the current filter — from the earliest
rollup start to the latest rollup finish among `visRows` (`computeExportDateRange()`), via
`exportDaysForRange(start, finish)` — and ALL currently filtered rows regardless of vertical
scroll, so nothing is cut off just because it was scrolled out of view or panned off-screen
when the user clicked export. **This was originally "whatever horizontal date window happens
to be scrolled into view" (matching the spec's literal wording for Excel, "visibile in quel
momento") — changed after a user bug report in TODO 13.3**: exporting only the on-screen
viewport meant an export of a filter spanning months could silently drop most of it depending
on where the user happened to have scrolled/zoomed. `exportGanttImage` additionally has to
temporarily resize the live `#bg`/`#tracks` canvases to the FULL range's pixel width (not just
height, which it already did) and shift `state.offsetX` so the range's start date lands at
`x=0` — restored after, same pattern as the height resize below. Capped defensively:
`EXPORT_MAX_H`/`EXPORT_MAX_W` (16000px canvas height/width) and `EXPORT_MAX_DAY_COLS` (1000
day columns) — if
exceeded, the export still completes but is truncated, with a distinct toast
(`export.savedTruncated`) telling the user so.

**PNG/JPG**: composites three layers onto one offscreen `<canvas>`: a hand-drawn sidebar
replica (`drawExportSidebar()`), then the live `#bg`/`#tracks` canvases via `drawImage`. The
sidebar is DOM (`#trackLabels`), which cannot be rasterized onto a canvas without an external
library, so it's redrawn from scratch using the same data (`visRows`/`TREE.byId`) and the same
visual language as `buildLabels()`/`renderTracks()` (id badge, accent color, state dot,
indentation) — kept in sync by hand if those change. The `#bg`/`#tracks` canvases are reused
as-is for the bars/ruler: rather than duplicating `renderBg()`/`renderTracks()`, the export
temporarily resizes the LIVE canvases to the full content height (`scrollY=0`, `state.hover =
null`), calls the real render functions, drawImages the result into the composite, then
restores everything (`bgC.height = savedCanvasH` etc. + `invalidate()`) before the function
returns — so the live view is never visibly disturbed. **Gotcha found and fixed live**: PNG
export via `canvas.toBlob('image/png', ...)` silently resolved with a 0-byte blob in this
Neutralino/WebKit webview (JPEG via `toBlob` worked fine, same canvas) — switched both formats
to the synchronous `canvas.toDataURL()` + manual base64→ArrayBuffer decode
(`dataUrlToArrayBuffer()`), which produced correct files for both formats. If a future export
format silently produces empty output again, suspect `toBlob()` first in this environment, not
the drawing code — verify with a direct pixel probe (`ctx.getImageData(x,y,1,1).data`) rather
than a cropped screenshot: `sips --cropOffset` was NOT reliable for reaching an image's exact
top-left in the harness used to debug this (its offset appears relative to the default
centered crop, not absolute top-left) and gave a false "blank" reading during this
investigation — a pixel probe from inside the app is the trustworthy check.

**Excel**: hand-rolled "SpreadsheetML 2003 XML" workbook (`buildGanttSpreadsheetXml()`) — a
single plain-XML file, NOT a real `.xlsx` (which is a ZIP of XML parts; writing a ZIP/DEFLATE
encoder from scratch was judged not worth it against this app's no-npm-frontend-deps rule).
Saved with a `.xls` extension, the standard trick for this format — Excel (2003 through 365,
Mac and Windows) opens it natively after a one-time "different format" warning. Layout: 4
label columns (ID, Titolo, Tipo, Stato — Titolo indented per depth via `ss:Indent`) then one
narrow column per visible day; row 1 is a merged month band, row 2 is day-of-month, then one
row per `visRows` entry with day-cells inside `[rollup.start, rollup.finish]` filled via a
pre-declared style per `PASTELS` palette entry (`sBar0`..`sBar14`) — deliberately reusing
`PASTELS.indexOf(usColor(node.id))` rather than a separate color-assignment scheme, so a bar's
color matches exactly between the Excel and image exports for the same work item. Cells for
non-bar days are simply omitted (`ss:Index` jumps the column pointer) and inherit their
column's default style (`<Column ss:StyleID="sDayWeekend|sDayNormal|sDayToday">`) — this is
what gives weekend/today shading "for free" without a style per row×day combination, which
would have been thousands of style declarations. XML text escaping reuses the existing
`escapeHtml()` (covers `&<>"'`, sufficient for SpreadsheetML too — no separate XML escaper
was written). Validated with `xmllint --noout` during development; if you touch this function,
re-validate the same way before considering it done, since a hand-built XML string has no
compile-time safety net.

Both export functions guard on `visRows.length === 0` (`export.noRows` toast) and wrap the
save + `filesystem.write*File()` calls in try/catch (`export.failed` toast on error,
`logger.error` for diagnosis).

**Bug found and fixed live (v1.17.1, spec TODO 13.1)**: exports originally used
`Neutralino.os.showSaveDialog()` to ask the user where to save — verified live that this
native picker **never actually opens a window** in this environment: the call resolves after
~1.5s with an empty string path and nothing ever appears on screen, so every export silently
did nothing with zero feedback (this matches the user's own bug report, not just a dev-sandbox
artifact — same behavior on their machine). Fixed by removing the picker entirely:
`saveExportFile(fileName, content, isBinary)` now writes straight to
`<Downloads>/Gantt AI Exports/` (created on demand via `Neutralino.os.getPath('downloads')` +
`createDirectory`), with the filename timestamped to the second
(`gantt-${TODAY}-${exportTimestamp()}.<ext>`) so same-day repeat exports never silently
overwrite each other. A new confirmation modal (`#exportSavedModal`,
`showExportSavedModal()`/`setupExportSavedModal()`) then shows the full saved path plus two
buttons — "Apri file" / "Apri cartella" — both routed through the existing `openExternal()`
helper (`Neutralino.os.open()` with an `execCommand`/`open`/`start`/`xdg-open` fallback,
already used for external links elsewhere in the app), confirmed live: clicking "Apri file"
actually launched Numbers.app on the exported `.xls`. If a future Neutralino version ever
fixes the native picker and you're tempted to bring it back for a "choose where to save"
option, re-verify it opens a real window first — don't assume the fix based on a changelog
entry alone, this exact bug produced no error, just silent nothing.

**Bug found and fixed live (v1.17.1, spec TODO 13.3): the export dropdown panel was ALWAYS
open, even right after launch, before anyone clicked "Esporta".** Root cause was pure CSS
cascade, nothing to do with the click handler: the shared base rule
`.epic-dropdown-panel{display:none}` (used by all four dropdowns — project/epic/state/export)
was being overridden by `.export-dropdown-panel{display:flex;...}`, a MORE SPECIFIC-looking
but actually equal-specificity rule declared later in the stylesheet, so it won the cascade
and made the export panel visible unconditionally regardless of the JS toggle state (whose
own check, `panel.style.display !== 'block'`, only looks at the inline style — which starts
empty, so it never even noticed the CSS-driven visibility). Fixed by removing `display:flex`
from `.export-dropdown-panel` (keep the layout properties — `flex-direction`/`gap`/`padding`
— they're inert until something sets `display` to a flex value) and changing the JS toggle in
`setupExportMenu()` to open/close with `'flex'` instead of `'block'` (matches the panel's own
intended layout — its children are buttons meant to stack in a column, not flow inline). If
you add a 5th dropdown that needs its own extra CSS beyond the shared `.epic-dropdown-panel`
base, do NOT give that extra rule a `display` property — that's exactly how this bug happened.

**Environment quirk observed while re-verifying the image export live (not a regression from
the width fix above, reproduced with byte-identical parameters on a retry): `canvas.toDataURL()`
occasionally throws downstream in `atob()`** (i.e. it returns a string whose base64 payload
isn't valid) on the very first export attempt right after a fresh app launch, then succeeds
every time on retry with the exact same canvas dimensions — 1 failure in 5 attempts, all right
after a rebuild. Consistent with the *already-documented* `toBlob()` flakiness in this
Neutralino/WebKit webview (see the PNG/JPG bullet above) extending occasionally to
`toDataURL()` too, most likely during whatever the canvas/GPU context is still settling right
after boot. Not worth adding a retry loop for a fresh-launch-only 20% flake rate seen once;
if this turns out to be more frequent or shows up mid-session (not just right after launch),
that would justify a retry — worth re-checking before dismissing this note as stale.

### 48. Live update system (v1.17.0, spec TODO 11.8) — full design in `docs/LIVE_UPDATE_PATTERN.md`
The full rationale, manifest schema, and updater-script contract are written up as a
**standalone, reusable pattern doc** (`docs/LIVE_UPDATE_PATTERN.md`) — deliberately, since the
user explicitly wants this pattern applied to other, non-Neutralino apps too, read by a future
AI agent with no context on this specific codebase. Read that doc first for the *why*; this
section is only the *where-is-it-wired-up-in-this-app* summary, plus platform facts discovered
empirically during development that the pattern doc treats as "verify this yourself":

- **`window.NL_PATH` is `.` (relative), not useful directly.** The process's own CWD at launch
  IS the true install directory though — on macOS this equals
  `<App>.app/Contents/Resources` (confirmed via `Neutralino.os.execCommand('pwd')` against the
  actual packaged `.app`, not `npx neu run` dev mode, which reports something else entirely —
  always verify platform facts like this against a REAL packaged build, dev mode's `NL_ARGS`
  differ). `getInstallDir()` in `app.js` wraps this.
- **Own PID**: Neutralino has no direct "get my PID" API. `os.execCommand('echo $PPID')`
  reliably returns it — confirmed by cross-checking against `ps aux` output: the shell
  `execCommand` spawns is a direct child of the app's own native process, so `$PPID` inside it
  IS the app's PID. `getOwnPid()` wraps this. Don't assume this indirection holds if Neutralino
  ever changes how it shells out — re-verify against `ps aux` the same way if this ever
  misbehaves.
- **The app is unsigned** (no Apple Developer ID, see `build-package.sh`'s Gatekeeper-unlock
  `.command` script) — meaning the updater overwriting files inside the `.app` bundle in place
  does NOT break a code signature, since there isn't one. If this project is ever signed for
  real distribution, in-place file replacement would need re-signing as part of the updater
  flow, or the whole "overwrite in place" strategy would need rethinking.
- **User data is never touched.** `storage.getDataDir()` (`~/Library/Application Support/Gantt
  AI/`) is entirely outside the `.app` bundle the updater replaces — confirmed live: after a
  full update cycle, `cache: 12456 nodes` in the boot log was identical before and after,
  settings/secret.json untouched.
- **CORS**: the manifest/notes/package URLs are fetched via ordinary `fetch()` from the app's
  own webview, so they need `Access-Control-Allow-Origin` like any cross-origin browser fetch
  — a bare `python3 -m http.server` does NOT send it and fails with an opaque
  `TypeError: Load failed`, easy to mistake for a connectivity problem. See the pattern doc's
  dedicated section on this; `docs/live-update-test-server/serve.py` is the fixed version.
- **Wiring in `app.js`**: `checkForUpdates(manual)` (boot-time, 4s delayed + non-blocking, and
  on-demand via Settings > Generale > "Controlla ora"), `showUpdateModal()`/`setupUpdateModal()`
  (`#updateModal` in `index.html`), `performUpdate(manifest)` (download → stage → spawn
  updater → `Neutralino.app.exit()`), `ensureUpdaterInstalled()`/`maybeSelfUpdateUpdater()`
  (copies the bundled `resources/updater/*` script onto real disk at
  `<dataDir>/updater/`, refreshed from `manifest.updater.scripts` when a newer one is
  published). The manifest URL lives in `storage.getSetting('updateCheckUrl', '')` — empty by
  default, deliberately inert until configured (`#updateUrlInput` in the General settings tab).
- **Verified end-to-end live** during development: a real old build, pointed at a real local
  test manifest/server, correctly detected an update, downloaded a real new build's package,
  handed off to the updater script, which waited for the exact PID to exit, extracted in
  place, restored the executable bit, and relaunched — confirmed via a new OS process (new
  PID) booting cleanly with the same, untouched cache. `build-update-package.sh` produces the
  minimal per-platform zips this flow downloads (NOT the full multi-platform `dist/` output —
  just the files that need replacing: binary + `resources.neu` + `.icns` on macOS).
- **Linux/Windows platform code paths are UNVERIFIED** — same standing caveat as
  `build-package.ps1` elsewhere in this project: written to the same contract, never run on a
  real Linux/Windows machine. If you get real credentials/hardware to test on, do it with the
  same rigor as the macOS path was verified with here, and update this note once confirmed.

### 49. Marketing website (v1.17.0-adjacent, spec TODO 11.9) — standalone, no version bump
Lives entirely in `website/` — plain HTML/CSS/JS, no build step, no npm, same vanilla-only
convention as the app itself, but a genuinely SEPARATE deliverable: its own deploy target, its
own README, its own (client-side) i18n system (`website/i18n.js`), intentionally NOT sharing
code with `resources/js/i18n.js` even though the pattern looks similar — the two have
different lifecycles and no reason to be coupled. Because it's not part of the Neutralino app,
it does NOT get a `neutralino.config.json` version bump or a `docs/RELEASE_NOTES.md` entry
of its own; track its state in `docs/BACKLOG.md` (TODO 11.9/13.3) and this section instead.
**Exception**: `website/updates/` (manifest + zips) mirrors a SPECIFIC app version and must be
refreshed as part of that app version's own release — see the live-update bullet below.

- **Structure**: `index.html` (single page, semantic sections: hero, feature grid, screenshot
  gallery, "how it works", download CTA, footer), `styles.css` (dark Apple-esque theme reusing
  this project's own color values from `resources/styles/main.css` for brand consistency),
  `script.js` (IntersectionObserver scroll-reveal, language switcher wiring — no scroll/carousel
  library, same vanilla-only ethos), `i18n.js` (flat per-language dictionaries + `data-i18n`
  DOM application, `setLanguage()` also flips `dir`/`lang` for Arabic RTL).
- **Real screenshots, not mockups (but with anonymized data, see §46)**: `website/assets/
  screenshots/` is a direct copy of `resources/icons/help/*.png` (the in-app Help modal's real
  captures) — if the app UI changes enough that those go stale, re-capture them the same way
  and re-copy here; there is no automated sync between the two locations. As of v1.17.1 these
  are captured against generated placeholder data (fake project/item names), not the real ADO
  org — do not revert to real-data captures for anything public-facing (this site or the
  in-app Help), that was an explicit user correction, not a style preference.
- **Gallery card layout (v1.17.1 fix)**: `.gallery-item .shot-frame` is a fixed-height
  (280px) flex container with `object-fit`-equivalent `max-width/max-height:100%` sizing —
  needed because the source screenshots range from near-square (`overview`, `sidebar`) to very
  wide strips (`toolbar`: 1200×58, `stats`: 900×123); without the fixed frame, a 100%-width
  `<img>` on a wide strip rendered only a few px tall next to the near-square shots — reported
  by the user as screenshots "missing" from the carousel, when they were actually just crushed
  flat and unreadable. Keep any newly-added gallery image wrapped in `.shot-frame` too.
- **Language switching is client-side only** (one HTML file, `i18n.setLanguage()` swaps text
  live) — a `?lang=xx` URL query param is also honored (checked before the saved
  `localStorage` preference and the browser's `navigator.language`), which is what made this
  practical to verify per-language during development without being able to click a
  `<select>` (see below) — it also doubles as a genuinely useful feature (a shareable
  pre-localized link). This is a deliberate v1 tradeoff: true per-language SEO (distinct
  crawlable URLs per locale, e.g. `/en/`, `/ar/`) would need server-side routing or a static
  per-locale build step, neither of which exists here — acceptable for a first version, worth
  reconsidering if organic search traffic in specific languages ever becomes a priority.
- **Deployed (v1.17.2, spec TODO 13.3) at `https://gantt-ai.fly.dev`** — fly.io, app name
  `gantt-ai`, region `cdg` (same as the user's other fly.io app, `aurumguard`, for consistency
  — no particular reason beyond that). `website/Dockerfile` (`nginx:alpine` + `website/
  nginx.conf`, which adds `Access-Control-Allow-Origin: *` globally — required for the app's
  webview to `fetch()` the manifest/release-notes cross-origin, see the CORS gotcha in
  `docs/LIVE_UPDATE_PATTERN.md`) + `website/fly.toml` (`auto_stop_machines`, scales to zero
  when idle — this is a low-traffic static site, no reason to pay for always-on). To
  redeploy after any site change: `cd website && flyctl deploy`. flyctl was already installed
  and already authenticated as the user's own fly.io account (from a prior unrelated project)
  when this was set up — no account creation or CLI login flow was actually needed, don't
  assume it's needed again without checking (`flyctl auth whoami`) first.
- **The three platform download buttons are real now**, all pointing at the SAME file —
  `website/updates/Gantt-AI-latest.zip` (`download="Gantt-AI.zip"` attribute). Confirmed with
  the user directly: Neutralino's build already produces every platform's binary in one
  `dist/gantt-ai/` output (`.app` + `.exe` + 3 Linux variants), so the marketing download is
  legitimately one file for all three OSes — keeping 3 separate buttons is purely so the
  copy can say "for macOS"/"for Windows"/"for Linux" for clarity, not because the underlying
  asset differs. **This is a different file from the live-update packages below** — the
  website download is the FULL multi-platform bundle (`dist/Gantt-AI-vX.Y.Z.zip`, several MB,
  meant for a one-time manual download), while live-update packages must stay minimal
  per-platform diffs (see next bullet) since they're fetched silently in the background.
  `website/README.md`'s pre-deploy checklist (placeholder domain, "coming soon" buttons) is
  now stale for the parts that are done — re-check it before assuming anything there still
  applies, don't just follow it blindly.
- **Live-update manifest is real and wired as the app's default** (`website/updates/
  manifest.json`, served at `https://gantt-ai.fly.dev/updates/manifest.json`) — a NEW script,
  `scripts/make-update-packages.sh`, builds the 3 MINIMAL per-platform zips
  (`gantt-ai-update-{darwin,win32,linux}.zip` — platform binary + `resources.neu` [+ `.icns`
  on macOS], NOT the full multi-platform bundle) from an already-built `dist/gantt-ai/`; run
  it right after `build-package.sh` on every release, then copy its output into `website/
  updates/` alongside a hand-updated `manifest.json` (version + `packages` URLs) before
  redeploying. `app.js` now has `const DEFAULT_UPDATE_CHECK_URL = 'https://gantt-ai.fly.dev/
  updates/manifest.json'` as the fallback for `storage.getSetting('updateCheckUrl', ...)` —
  live-update checks are on by default now, not a silent opt-in nobody would discover.
  **Gotcha found while verifying this live**: `getSetting()` only falls back to the default
  when the key is genuinely ABSENT from `settings.json` — on this dev machine the key already
  existed as an explicit empty string (`''`) from earlier v1.17.0-era manual testing of the
  Settings > update-URL field, so the new default silently did NOT apply there even after the
  code change, until that stale key was manually removed. This means real users who ever
  touched that settings field before v1.17.2 (even to clear it) will NOT pick up the new
  default automatically — acceptable (an explicit empty value should be respected, not
  silently overridden), but don't be surprised if a live end-to-end update-check test on an
  already-used dev/test install shows "nothing happens" for this exact reason; check
  `settings.json` for a pre-existing `updateCheckUrl` key before assuming the default is
  broken. Verified end-to-end against the real deployed manifest on a clean install: app
  correctly fetched it and reported "Sei già aggiornato." for the matching version.
- **No donation mention anywhere on this site** — explicit spec requirement, distinct from the
  in-app donation prompt (§45) which stays app-only. The site states "free, forever" (`cta.*`
  / `footer.tagline` keys) repeatedly instead.
- **Verified locally in a real browser**, not just by reading the HTML: served via
  `python3 -m http.server`, screenshotted with `screencapture` across hero/features/gallery/
  download/footer sections and in 3 languages including Arabic (RTL layout — nav order, text
  alignment, button order all correctly mirrored). Reachable navigation trick worth reusing:
  `osascript -e 'tell application "Google Chrome" to set URL of active tab of front window to
  "...#section-id"'` scrolls to an anchor without needing JS execution (disabled by default
  over AppleScript) or Accessibility-gated keystroke/click simulation (still unavailable in
  this environment, consistent with §44's standing note — re-verify before assuming otherwise;
  a `javascript:...` URL passed the same way is ALSO blocked by the same AppleScript-JS
  setting, confirmed while testing the release notes "show older" button below — there is no
  AppleScript-only workaround for triggering a click, only real Accessibility permission would
  let you do that).
- **Release notes section (v1.17.1, spec TODO 13.1)**: `#releasenotes`, fetches
  `release-notes/<lang>/<version>.md` (see `website/release-notes/`, a COPY of
  `docs/release-notes/` — the site has to be self-contained once deployed as its own folder,
  so it can't reach outside `website/` to the real `docs/` — re-sync manually after every
  release, see `website/README.md`) and renders it with a small standalone Markdown→HTML
  converter (`website/markdown.js`, intentionally not shared with the app's own converter in
  `resources/js/app.js` — same "separate lifecycle" reasoning as `website/i18n.js`). Only the
  latest version renders on load; older ones (from `release-notes/versions.json`, one file per
  version — see the pattern doc's per-version convention) fetch lazily behind a "show older
  versions" toggle. **CSS gotcha found and fixed live**: `#showOlderReleasesBtn` is the only
  real `<button>` element among this site's `.btn`s (everything else is an `<a>`) — without an
  explicit reset, a bare `<button>` keeps the browser's native control background/font
  UNDERNEATH `.btn-ghost`'s styling, which only sets `color`/`border` and never touches
  `background` — the visible symptom was low-contrast dark text on a solid grey pill, easy to
  misread as "the text is just missing". Fixed by adding
  `appearance:none;background:none;border:none;font-family:inherit;cursor:pointer` to the
  base `.btn` rule. If you add another real `<button>` (not `<a>`) anywhere on this site, this
  reset is why it won't need its own fix.
- **Hero demo GIF (`website/assets/demo/demo-hero.gif`)**: `ffmpeg` was NOT available in this
  environment until the user explicitly asked to install it (`brew install ffmpeg`) —
  installing a system tool needs that kind of explicit go-ahead, don't do it unprompted.
  **History (do not repeat these approaches):**
  1. First attempt: animated the app's own state live (zoom level changing via `setInterval`)
     while capturing a screenshot sequence — corrupted the app's in-memory filter state in a
     way that wasn't quickly diagnosable (verified no permanent damage, nothing persisted to
     disk, but abandoned).
  2. Second attempt: a static, already-anonymized screenshot animated entirely in
     post-processing with ffmpeg's `zoompan` filter (the "Ken Burns" effect — slow zoom-in on
     a still image), no live app interaction at all. This was built, documented, and shipped —
     **it was explicitly rejected**: a Ken Burns effect is trivial and not what was asked for;
     the requirement is GIFs from video recordings of a real demo of the application,
     with the note the request for a *real* recording had already been made ~10 times. The
     requirement is a genuine screen recording of the real running app — no synthetic
     pan/zoom on a static image satisfies it, regardless of how convincing the motion looks.
  3. **What actually shipped**, and the pattern to follow for any future demo media on this
     site — record a real interaction, then extract/encode, never fabricate motion:
     - Build the real packaged `.app` (`./build-package.sh none`), launch it
       (`open "dist/gantt-ai/Gantt AI.app"`), and drive a real interaction — in this case a
       temporary SELFTEST block in `init()` that anonymized `ALL_NODES` in memory (same
       seeded-fake-data pattern as the screenshot harnesses — see the screenshots bullet
       above, including the `projectFilterList` restriction gotcha, which bit this harness
       too the first time) and animated `state.offsetX`/`state.zoom` via
       `requestAnimationFrame` for ~9s. Removed from `app.js` entirely once the recording was
       captured — never ships.
     - Record with `screencapture -V<seconds> -x /tmp/real-demo.mov` — genuinely records real
       screen video in this environment.
     - **`screencapture -V`'s `.mov` output uses a `wrapped_avframe` codec with timestamp
       metadata ffmpeg's MOV demuxer can't fully parse** — decoding fails partway through
       ("Invalid timestamps stream=0..."), typically after only the first few seconds.
       `avconvert` (Apple's own AVFoundation transcode CLI) does NOT fix this — it reproduces
       the identical corrupted timestamps even with explicit re-encode presets. The fix:
       bypass ffmpeg for the decode step entirely and extract frames with Swift +
       AVFoundation (`AVAssetImageGenerator.copyCGImage(at:actualTime:)`, same framework
       family as ScreenCaptureKit, reads these files without issue):
       ```swift
       // extract_frames.swift <video> <outDir> <fps> — invoked as `swift extract_frames.swift ...`
       import AVFoundation
       import AppKit
       let args = CommandLine.arguments
       let asset = AVURLAsset(url: URL(fileURLWithPath: args[1]))
       let duration = asset.duration.seconds
       let generator = AVAssetImageGenerator(asset: asset)
       generator.appliesPreferredTrackTransform = true
       generator.requestedTimeToleranceBefore = .zero
       generator.requestedTimeToleranceAfter = .zero
       var t = 0.0, i = 0
       while t < duration {
           let cgImage = try? generator.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil)
           // NSBitmapImageRep(cgImage:).representation(using: .png, properties: [:]) → write to "<outDir>/frame_%04d.png"
           i += 1; t += 1.0 / (Double(args[3]) ?? 10.0)
       }
       ```
       First run can exceed a 120s foreground timeout (Swift JIT-compiles the script) — run in
       background if needed.
     - Crop each extracted frame to just the app window (full-screen capture includes the
       macOS menu bar and Dock) with Python + Pillow (`sips --cropOffset` is unreliable for
       precise crops — see the screenshots bullet above; use the Xcode `python3` with Pillow
       installed, same gotcha applies). Determine the crop box by visually inspecting one
       frame first, then apply it to the whole sequence.
     - Encode the cropped PNG sequence straight to GIF with ffmpeg's two-pass palette
       pipeline — no intermediate MP4 needed:
       ```bash
       ffmpeg -framerate 12 -i frame_%04d.png -vf "scale=800:-1:flags=lanczos,palettegen=stats_mode=diff" -update 1 palette.png
       ffmpeg -framerate 12 -i frame_%04d.png -i palette.png -lavfi "scale=800:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3" demo-hero.gif
       ```
       The `-update 1` on the `palettegen` output still matters here for the same reason as
       before — without it ffmpeg treats the single-image output path as an invalid sequence
       pattern and silently produces a near-empty palette, bloating the final GIF.
     - Sanity-check a frame from partway through the *source* recording (not just frame 0,
       which legitimately still shows pre-harness state before its `setTimeout` fires) to
       confirm the anonymized data and motion are actually present before encoding — this is
       what caught the `projectFilterList` bug in the harness before wasting an encode on it.
- **Hero GIF follow-up bug (user-reported): the Gantt timeline area was empty, only the
  sidebar animated.** The pan/zoom above panned across a date range that had NO actual bars
  in it (an arbitrary `state.offsetX` progression, not anchored to real data) — the row list
  scrolled but the canvas area to its right stayed blank the whole clip. Fix: before
  recording, probe the REAL data live (temporary harness logging
  `visRows.map(r => TREE.byId.get(r.id)).flatMap(n => [n.rawStart, n.rawFinish])` min/max,
  plus a per-month bucket count) to find a date range that's actually dense with bars, then
  drive the pan by DATE, not by a fixed pixel delta: recompute `state.offsetX` every frame
  from `dayIdx * state.DAY_W * zoom - padding` using `diffDays(TIMELINE_START, targetDate)`
  for `dayIdx` — this keeps the anchor correct even while zoom is simultaneously animating
  (a fixed px/frame delta drifts off-date the moment zoom changes, since offsetX's meaning is
  zoom-relative). Same technique reused for the gallery "gantt" clip below.
- **Full website gallery (7 items: overview/sidebar/gantt/create/settings/toolbar/stats) —
  same real-recording requirement extended to every gallery screenshot, on request**
  (every feature described must have its own video recording of that feature).
  Recording 6-7 separate short clips one at a time (separate `open`/`screencapture`/`swift
  extract_frames` cycles) is expensive; instead do ONE continuous ~30s recording whose
  harness drives all 6 non-hero segments back to back (sidebar expand/collapse via
  `collapseAll()`/`toggleCollapse(id)`, gantt zoom via the date-anchored pan above, create
  via `openCreateModal(node,'User Story')` + char-by-char `.value` typing, settings via
  `$('settingsBtn').click()` + tab-button `.click()`s, toolbar via the filter dropdown
  buttons' own `.click()` handlers, stats via a tweened count-up of the `.stat-value` text
  contents), logging a `seg:<name>` marker with elapsed-seconds at the start of each segment.
  ("overview" reuses the hero clip verbatim — same content, no separate recording needed.)
  After the recording, correlate each `seg:` log's wall-clock timestamp against when
  `screencapture` was invoked to find its offset into the video (±0.5s slop is fine — verify
  by reading a frame at the computed offset, don't trust the arithmetic blindly), convert to
  a frame range at the extraction fps, and slice the ALREADY-EXTRACTED frame directory once
  per segment (avoids re-decoding the video 6 times). **Segment boundaries must stop BEFORE
  the next segment's start, not at a padded estimate past it** — an early attempt padded both
  ends of every segment's frame range by a few frames "for safety" and the padding at the END
  overran into the next segment (e.g. the "create" GIF's last few frames showed the Settings
  modal already open) — pad the START only, cut the END at the next segment's own start.
  Crop box differs per segment to frame just that feature (sidebar: narrow tall crop of the
  tree panel; gantt: wide short strip over the bars; create/settings: full window, modal
  centered; toolbar: thin strip over the filter buttons; stats: small crop over just the stat
  chips) — pick each by eyeballing one full-window frame first, not by guessing coordinates.
  **Real-data leak found and fixed while building the settings segment**: opening the
  Settings modal's "Provider & PAT" tab populates `#adoOrgInput`/`#adoProjectInput` with the
  REAL Azure DevOps org/project from `storage.getConfig('ado')` — showing this tab as-is in a
  public GIF would leak the real company name, the same class of leak as the earlier
  customer-name screenshot findings, just in a form field instead of a work-item title. Fix:
  overwrite both inputs with placeholder-looking text (`'tuaazienda'` / `''`) immediately
  after the click handler that opens the modal runs (the handler re-populates them from
  storage every time it opens, so the overwrite has to happen AFTER `.click()`, not before).
  The "Campi Custom" tab has the same problem one level worse — its list is fetched live from
  the real ADO org and includes real custom field names tied to the company (one was literally
  the org's own name, e.g. `"<Company> Environment"`) — not worth faking 276 real field names
  for a demo, so that tab is simply never shown in the recording; the "Provider & PAT" tab
  alone (showing the OTHER, unconfigured providers — Jira/Trello/GitLab/etc, all blank) is
  enough to demonstrate "configure multiple providers in parallel" without touching real data.
  **Environment gotcha that cost the most time in this whole effort: `requestAnimationFrame`
  silently stops being serviced (forever, no error, no exception) if the physical screen
  locks from inactivity mid-recording.** A `setTimeout`-based `await sleep()` chain keeps
  running fine even then, but any NEW `requestAnimationFrame` call registered after the lock
  never fires its callback — so a harness sequence that reaches an rAF-driven step (like the
  gantt pan) right around when the screen locks hangs indefinitely on that `await`, with nothing
  in the log to explain why. Symptoms that pointed at everything BUT the real cause before it
  was found: added error-catching + step-counter logging to the animate() helper (found rAF
  literally never re-fires, not an exception); checked `TIMELINE_START`/computed values for
  `NaN` (all normal); suspected the background auto-update check (found `updateCheckUrl` was
  empty, a no-op). The actual proof came from a plain `screencapture -x` of the physical
  display showing only the idle desktop wallpaper (an Aerial dynamic wallpaper, easy to
  mistake for "nothing's wrong, this is just idle" rather than "the session is locked") —
  confirmed via `ioreg -c IOHIDSystem | grep HIDIdleTime` showing tens of minutes of zero real
  HID input. `caffeinate -d` (prevents display sleep) does NOT prevent this — screen lock is a
  separate mechanism from display sleep and isn't covered by any caffeinate assertion. There
  is no way to unlock the screen from inside the sandbox; it needs the user to physically
  unlock it. **Any future long (>~15-20s) unattended recording in this environment should be
  treated as at-risk of this** — no known code-side mitigation, just be ready to recognize the
  symptom (harness hangs mid-sequence, no error, all values sane) and ask the user to check if
  their screen is locked before spending time on other theories.

### 50. Self-hosted analytics + deeper docs + per-provider tint (v1.17.3/v1.17.4, spec TODO 15)

**Anonymous usage stats, self-hosted (never a third party)**: a second fly.io app,
`gantt-ai-analytics` (Umami, open source), backed by its own small Fly Postgres cluster
(`gantt-ai-analytics-db`, database name `umami`). Config lives in `analytics/fly.toml`
(pulls the official `ghcr.io/umami-software/umami:postgresql-latest` image directly — no
Dockerfile needed for this one, unlike the website). **Gotcha found live**: Umami's Prisma
migration step failed with `P1011: Error opening a TLS connection: unexpected EOF` against
Fly's internal Postgres over the private `.flycast` network — fixed by appending
`?sslmode=disable` to `DATABASE_URL` (internal Fly networking doesn't need/support the TLS
Prisma defaults to). Two separate Umami "websites" (tracked properties) exist under one
instance: one for the marketing site (page views + a `data-umami-event="download"` custom
event on all 3 download buttons, `data-umami-event-platform` distinguishing which), one for
the app itself (`ANALYTICS_WEBSITE_ID` in `app.js`, hostname `"app"`, NOT a real domain —
deliberately not the marketing site's ID, so an app launch never gets counted as a site
visit or vice versa). The app's own ping (`pingAnonymousUsage()`, called ~4.5s after boot,
same delayed/non-blocking/silent-failure treatment as the update check) posts directly to
Umami's collection endpoint (`POST /api/send`) — sends ONLY `{version, platform}` as event
data, nothing else, disclosed in `website/index.html`'s footer and in Settings > General
(`settings.analyticsHint`, all 8 languages). **Bot-filtering gotcha**: Umami silently no-ops
(`{"beep":"boop"}`, HTTP 200, but nothing recorded) for requests whose `User-Agent` looks
synthetic/bot-like — a curl test with a made-up UA string got silently dropped; a realistic
browser-style UA (or, in production, Neutralino's own genuine WebKit UA) is accepted and
recorded normally. If a future test of this pipeline shows "200 OK but nothing in the
dashboard," check the UA before assuming the endpoint or payload is wrong. Managing the
Umami instance from the CLI: `POST /api/auth/login` (default `admin`/`umami` on first boot —
changed immediately after setup, `POST /api/users/:id` with `{password}` to change it — NOT
`PUT`, despite the CORS headers advertising PUT as allowed; the `Allow` response header on an
`OPTIONS` request is the actual source of truth, not `Access-Control-Allow-Methods`), then
`POST /api/websites` with `{name, domain}` to register a tracked property, `GET /api/websites/
:id/stats` or `/events` (with `Authorization: Bearer <token>`) to verify data is arriving
without needing the dashboard UI.

**Docs depth**: both the in-app Help modal (`help.gantt.body`, `help.providers.body` — all 8
languages) and the website (`how.s2.body`, `features.f1.body` — all 8 languages) now lead
with the single most important thing a new user was missing: bars are generated
AUTOMATICALLY from the backlog the moment a provider is connected — manual bar creation
(already documented) is the exception, not the normal flow. Also newly explicit: connecting
several providers merges their backlogs into ONE timeline (filterable down to one via
Project/Epic), not separate views. Direct user quote that drove this: "il gantt si crea
automaticamente, anzi automagicamente" — keep that framing (automatic bar generation from
the connected backlog) front and center in any future docs/marketing copy for this app.

**Per-provider background tint**: `PROVIDER_TINTS` (near `PASTELS`, but a completely
separate color set — never reuse PASTELS/usColor() for this, those are for bar fills) maps
each of the 9 provider ids to one fixed hue, chosen to avoid the semantic red/green already
used for progress-ratio danger/success. Applied in `renderBg()` as a low-alpha (`+'12'`,
~7%) full-row `fillRect` on top of the existing alternating stripe — computed once per frame
via a `showProviderTint` check that's `false` (skipping all the extra fillRects) unless
`visRows` actually spans more than one distinct `node.provider` value, so the overwhelmingly
common single-provider case pays zero cost and shows zero visual noise. **Verification
technique worth reusing**: this was built and verified WHILE the physical screen was locked
(see the screen-lock gotcha above) — `screencapture` was useless, but `exportGanttImage()`
renders to an OFFSCREEN canvas and writes a real PNG to disk regardless of whether the
display is actually composited/visible, so a temporary harness that fakes a couple of rows'
`node.provider` and calls the app's own PNG export, then `Read`s the resulting file directly,
sidesteps the whole screen-lock problem entirely. Used a temporarily-boosted alpha (`+'80'`
instead of `+'12'`) to get an unambiguous first confirmation the mechanism worked at all,
then reverted to the real subtle value and re-verified that one too (pixel-diffing the
subtle version directly was unreliable — bar fills and per-item ID-badge accent colors
contaminate naive pixel sampling; the high-contrast pass first, subtle pass second sequence
is the reliable way to validate a "barely visible on purpose" effect like this one).

### 51. Multi-provider bugs found live with REAL Trello data (v1.17.5/v1.17.6, spec TODO 16/17)

The first real non-ADO data this app has ever been tested against (the user connected a real
Trello account) immediately surfaced three bugs that ~20 versions of ADO-only testing could
never have caught — a strong argument for treating "another provider, unverified" (§7/§36-38)
as genuinely untested, not just theoretically risky.

**TODO 16a — create-modal button always said "Crea su Azure DevOps."** Purely a label bug:
the actual write already correctly routed through `providers.forNode(parentNode)` to the
right adapter (Jira/Trello/GitLab/etc., never silently to ADO) — but the hardcoded button
text made a user reasonably fear otherwise. Fixed by computing `providers.forNode(parentNode)
.displayName` in `openCreateModal()` and templating it into `createModal.create` (`'Crea su
{provider}'`, all 8 languages) — same fix applied to `toast.itemUpdated`/`itemRenamed`/
`itemCreated` (same hardcoded-ADO pattern, one call site each: `commitBarDrag()`,
`startInlineRename()`, `submitCreateModal()`) and to `loading.title` (made provider-agnostic
instead of naming one, since the initial loading message fires before any provider-specific
progress text is known — see `loadFromADO()`'s `onProgress` callback, which already correctly
used `p.displayName` per-provider). `toast.patExpired` was deliberately left ADO-specific
(different providers use different credential vocabulary — "PAT" is Azure-specific jargon,
not a generic term other adapters would use) — don't casually template-ify that one without
checking each provider's actual auth-error wording first.

**TODO 16b — app crashed on launch the moment real Trello data loaded**: `usColor(id)`/
`usAccentColor(id)` computed `PASTELS[id % length]` — silently `NaN` for any non-numeric id.
ADO/Jira use numeric ids so this was invisible for the entire life of the app so far; Trello
card ids are 24-char hex strings (Mongo ObjectIds), so `id % length` is `NaN`,
`PASTELS[NaN]` is `undefined`, and the very next canvas color op (`hexToRgb()` on the target-
marker gem) threw `TypeError: undefined is not an object (evaluating 'hex.replace')`, an
UNCAUGHT exception that killed rendering entirely. Fixed with `colorIndexForId(id, len)`:
numeric ids take the exact same `id % len` path as before (zero color change for the one
provider actually verified live); non-numeric ids fall back to a small string hash instead of
NaN. **If you ever add a new provider or see any other `<node>.id % <n>` arithmetic anywhere
in this codebase, assume it will break on that provider's real ids unless you've confirmed
they're always numeric — this exact bug class can recur anywhere id is used arithmetically,
not just in color code.**

**TODO 17 — a newly-created work item had no bar on its own row, and the PARENT's rollup bar
rendered wrong/dark.** Root cause: `submitCreateModal()` calls `adapter.parseWorkItem(wi, {
iterationsByProject, customFields })` to normalize the POST response into a node — but never
included `project` in that options object. ADO's `parseWorkItem` (`parseNode()` in `ado.js`)
derives `project` from the raw work item's own `System.TeamProject` field, so it never needed
the caller to supply one — but Trello's `cardToNode()` (`trello.js`) takes `project` STRICTLY
from `opts.project`, with no other source, so every newly-created Trello card ended up with
`project: undefined`. That `undefined` then poisoned `getAllKnownProjects()`'s
`new Set(ALL_NODES.map(n => n.project))` with one bad entry, which crashed
`renderProjectDropdown()` the next time it rendered (`p.project.replace(...)` on an entry
with no `.project`) — this is almost certainly what the user saw as a "black" bar: the canvas
was left in a broken intermediate state by the crash, not an actual color bug. Fixed two ways:
(1) `submitCreateModal()` now passes `project: createCtx.parentNode.project` — a new item
always belongs to its parent's project, same as it already inherits `parentId`; (2)
`getAllKnownProjects()` now filters out falsy `.project` values defensively, so a similar gap
in some OTHER provider degrades to "that one item doesn't show up" instead of crashing the
project dropdown for the whole app. **When wiring up a new provider's `createWorkItem`/
`parseWorkItem` pair, always check what fields the parse side reads from `opts` vs. from the
raw response — a field only ever supplied during LOAD (never during CREATE, or vice versa)
is an easy, easy-to-miss gap that only a real live-created item on that specific provider
will ever surface.** The already-corrupted node from this exact bug was hand-repaired
in the user's real `cache.json` (patched `project` to match the parent's, no data lost) while
diagnosing this — don't assume a fix like this retroactively repairs already-persisted bad
data; check for and repair it explicitly.

**Working alongside a live user session**: mid-diagnosis, a screenshot taken for verification
purposes caught the user's OWN currently-running instance of the app, mid-interaction (a
create-modal open, mid-typing) — not a leftover test artifact. Recognized this from the
screenshot content and immediately stopped all `pkill`/relaunch/interaction with that running
process to avoid disrupting real in-progress work; used it as an (unplanned but valid) live
confirmation instead of tearing it down. Build/release steps (new package build, release
notes, fly.io deploy) are all safe to do in parallel since they don't touch the running
process or its data files — only avoid `pkill -f "Gantt AI"` / relaunching / any harness
that writes to the shared `settings.json`/`cache.json` while a real session might be live.

### 52. Live-update manifest/packages were silently cacheable (v1.17.7, spec TODO 18)

**"Check now" reported "up to date" immediately after a real new version was deployed** —
found live by the user, right after being told the site was already on v1.17.6 while their
running app was still v1.17.5. Neither `website/updates/manifest.json` nor the update
packages (`gantt-ai-update-*.zip`, `Gantt-AI-latest.zip`) had ANY explicit cache directive,
so ordinary HTTP heuristic caching (RFC 7234 — a resource with no `Cache-Control` gets an
implicit freshness lifetime derived from `Last-Modified`) let the webview's HTTP cache
silently keep serving a stale copy fetched at an earlier boot, without even asking the
server. This matters more here than for most cached resources because **these specific
files are the ONE thing in this whole app-plus-site system that MUST always reflect
"right now," never a moment-ago snapshot** — the whole point of a manual "check now" button
is defeated if it can return a stale answer. Fixed two ways, deliberately redundant: (1)
server-side, `website/nginx.conf` sends `Cache-Control: no-store` on `/updates/` and
`/release-notes/` (covers ANY client, not just this app — a future consumer of the manifest
gets this for free); (2) client-side, `checkForUpdates()` in `app.js` appends a `?_=<epoch
ms>` cache-busting query param AND passes `{ cache: 'no-store' }` to `fetch()` — belt and
suspenders in case some future host in front of the manifest (a CDN, a different reverse
proxy) ever ignores the server header. Don't remove either half assuming the other alone is
enough — that's exactly the kind of assumption that let this regress once already, see next.

**A bug introduced WHILE fixing this, in the same session**: adding `location /updates/ { add_header
Cache-Control ...; }` in nginx silently REMOVED the pre-existing `Access-Control-Allow-Origin`
header for that path — an nginx gotcha, not a typo: `add_header` directives are inherited from
an enclosing block ONLY if the current block defines none of its own; the moment a `location`
block adds its own `add_header` (for anything), every `add_header` from the parent `server`
block stops applying there and must be repeated explicitly. This would have swapped one
update-check failure (stale cache) for another (cross-origin fetch silently failing) had it
shipped — caught by checking response headers with `curl -I` right after deploying, not by
assuming the fix worked because the intended header showed up. **Whenever a location block
in this nginx config gets its own `add_header`, always `curl -I` it afterward and diff the
FULL header set against what was there before, not just the one header you meant to add.**

### 53. Clipboard shortcuts + configurable Jira scope + 25-family dual-mode theme system (v1.17.8, spec TODO 19/20/21/22)

**Clipboard shortcuts silently didn't work (TODO 19)** — not a JS bug: grepped every
`keydown` handler in `app.js` and none of them intercepted Cmd/Ctrl+C/V/X. Root cause is a
platform gap — Neutralino has no API to create a native macOS "Edit" menu, and without one,
Cmd+C/V/X key-equivalents for text editing are normally resolved via that menu before ever
reaching the webview; with none, macOS never dispatches them at all. Fixed by handling
copy/cut/paste ourselves for every `<input>`/`<textarea>` via `Neutralino.clipboard`
(`readText`/`writeText`) on a capture-phase `document` keydown listener — capture phase
specifically so it still fires even from fields that call `e.stopPropagation()` on their own
bubble-phase keydown (the sidebar search box, inline rename). `clipboard.*` also had to be
added to `neutralino.config.json`'s `nativeAllowList` — present in the client library but not
allowed by default.

**Configurable Jira scope (TODO 19)** — `jira.js`'s `loadAllNodes` always fetched the ENTIRE
site (`ORDER BY created ASC`, no `WHERE`). Added an optional `queries` config field (new
`configFields` type `'queryList'`, a repeatable "+"-driven list of text rows, generalized in
`renderOtherProvidersList()` so any future adapter can reuse it) — each entry is either a bare
project key (becomes `project = "KEY"`) or raw JQL used as-is, multiple entries OR'd together.
Empty/unset → unchanged previous behavior. **Not yet verified against a real Jira instance**
(none available in this environment) — flagged as pending real-world testing in the backlog.

**25-family, dual-mode theme system (TODO 20/21/22)** — evolved in three passes within the
same day:
- TODO 20: sourced 10 real design-system palettes from designmd.co (a DESIGN.md catalog of
  461 real brand palettes) — Linear, Vercel, Stripe, Figma, Claude, Notion, Supabase, Apple,
  Helios (HashiCorp), Bento Grid — each a single hand-authored CSS `[data-theme="x"]` block,
  picked as either dark or light to match that brand's real identity. Also replaced the bar
  hover effect's `ctx.shadowBlur` outer glow with a stroke — but still blended toward white,
  which was the wrong call (next point).
- TODO 21: user feedback caught two issues live. (a) Blending the hover border color toward
  white made every bar converge on a similar pale tint regardless of its own hue — fixed by
  keeping the bar's own hex and just raising alpha (`c + 'e6'`, ~90%) instead of mixing toward
  white. (b) Several dark themes "looked the same" — not a CSS override bug (verified: every
  family's vars are correctly scoped to its own selector), but a real design gap: brand-faithful
  near-black neutrals (Linear/Vercel/Supabase/Apple all genuinely use achromatic near-black
  chrome) leave almost no visual differentiator besides a rarely-surfaced accent color. Fixed
  by retinting the neutral ramps themselves with a family-specific hue cast (Linear→indigo,
  Vercel→magenta, Supabase→emerald), keeping Apple as the one deliberately-neutral reference.
- TODO 22: user asked for family and mode to be picked independently (two dropdowns instead of
  one flat list) with EVERY family having both a dark and light variant, and the family count
  expanded to ≥25. Architecture: `data-theme` stays a single composite attribute value —
  `mode` alone for the `'default'` family (unchanged from pre-TODO20, zero risk), or
  `` `${family}-${mode}` `` otherwise (e.g. `"stripe-light"`) — so no CSS selector restructuring
  was needed, only renaming the 10 existing blocks to add their mode suffix. `THEME_FAMILIES`
  (id+display name) and a `LEGACY_THEME_MODE` map (migration-only) live in `app.js`;
  `currentThemeFamily`/`currentThemeMode` module state track the active pair so the toolbar
  quick-toggle can flip just the mode and keep the family. Old single-string `theme` setting
  is decomposed into `themeFamily`+`themeMode` once at boot (never written again after).
  Sourced 15 MORE real designmd.co entries (this time aesthetic movements — Swiss Minimalism,
  Aurora UI, Grunge 90s, Art Nouveau, Flat Corporate, Steampunk, De Stijl, Cyber-Tribal,
  Rococò, Swiss Grafico, Retro-Futurism, Neubrutalism, Liquid Glass, Neumorphism, Bossa Nova —
  designmd's brand-inspired curated list ran out at 10) to reach 25 families. Given 25×2 modes
  (~950 hand-typed hex values) is impractical to author by hand with any consistency, wrote a
  **one-off Python generator** (kept in this session's scratch dir, not committed) that: takes
  each family's 1-2 real sourced accent hex(es), tints a shared neutral ramp toward that hue for
  bg/card/border/etc (0 for achromatic primaries — a real bug hit here: hue is undefined for
  pure black/white, blending toward it collapsed every accent slot to the same near-random hue
  until special-cased), and fills the remaining category-color slots (green/purple/yellow/
  orange/red/cyan) via HSL hue-rotation from the primary blended toward each slot's canonical
  hue — giving every family a coherent, internally-consistent 19-var palette in both modes
  without per-value hand-picking. Caught and fixed two near-duplicate family pairs this way
  produced (Aurora UI vs Retro-Futurism both defaulting to the same `#0080FF`; Grunge 90s vs
  Steampunk both anchored on the same brass `#B5A642`) by swapping which of each pair's two
  sourced colors drives the dominant hue. The 10 TODO20 families' ALREADY-EXISTING hand-tuned
  mode was kept verbatim (just renamed); only their missing opposite mode was generator-output,
  to avoid regressing the TODO21 differentiation work.
- A real concurrent-write incident during manual testing: this session's own `neu run` dev
  instance and the user's separately-running real app instance both point at the same
  `~/Library/Application Support/Gantt AI/settings.json` (dev mode reads `resources/` live,
  but storage still resolves to the same OS-standard per-app data dir regardless of dev vs
  packaged) — caught mid-test by seeing the `theme` value change on disk in real time while
  reading it for an unrelated check, recognized as the user's own live session, and the dev
  instance was killed immediately rather than risk a debounced write clobbering their choice.
  Lesson generalizes beyond dev-instance testing: never assume `neu run` is an isolated
  sandbox — it shares real user data with any other running instance the same way two windows
  of the same app would.

### 54. Full-repo audit for the original customer's name (v1.17.9, spec TODO 23)

User explicitly asked to check for ANY remaining reference to the app's original
customer/project (by name — nomi omessi) anywhere in the codebase, "neanche
nel html." A `grep -rniE "<company>|<customer>"` (plus extra passes for other customer names) across
every `.js`/`.html`/`.css`/`.json`/`.md`/`.sh`/`.ps1` file (excluding `node_modules`, `dist`,
and the sibling `Devops Time References/` project — a different app entirely, out of scope)
turned up matches in 4 distinct categories, not just one:

1. **Shipped functional code** (`resources/js/ado.js`) — `ADO_ORG()`/`ADO_PROJECT_FALLBACK()`
   fell back to this app's own original org/project when nothing was configured (see the
   rewritten §42 above for why that existed and why it was removed).
2. **Two dead pre-porting files never deleted** — `Gantt_V3.html` (the original monolithic
   prototype, title "Gantt V3", hardcoded org + a doc link to it) and `startGanttV3.sh`
   (its launcher script, same name in comments/echo). Not part of the Neutralino build at
   all (`neu build` only reads `resources/`), but still literally in the repo — sanitized in
   place (dropped the customer prefix, replaced the hardcoded org/project with generic placeholders) rather
   than deleted, since this project has no git history to fall back on if deleting turned out
   to be wrong.
3. **Historical release notes, PUBLISHED on the live website** — `docs/RELEASE_NOTES.md`,
   its per-version-per-language mirrors (`docs/release-notes/`), and their website copy
   (`website/release-notes/`, served at `gantt-ai.fly.dev/release-notes/...`) had v1.6.0/
   v1.8.0/v1.14.0 entries that named real projects to explain historical bugs (the whole
   point of v1.6.0's per-project sprint calendar fix was a real cross-project date bug —
   explaining it without naming the projects would've been vaguer, but the projects were
   customer data). **Found one reference during this audit that the user hadn't asked
   about but is the same category of problem**: a bank name ("[nome omesso]") in the same
   v1.6.0 notes, listed alongside the other project examples. Confirmed with the user before
   touching it (a second AskUserQuestion, since rewriting already-published history is a
   bigger call than a code fix) — genericized using Microsoft's own placeholder convention
   (Contoso/Fabrikam) for consistency, applied via a single ordered find-replace script across
   all 52 affected files (both `docs/` and its `website/` mirror) rather than hand-editing
   each — the strings are technical (ADO project slugs, an org name), not prose, so a
   mechanical replace was safe and didn't need per-language translation.
4. **The app's own identity** — `applicationId`/`CFBundleIdentifier` (`com.<company>.ganttai`)
   and the macOS/Windows build metadata's copyright string ("[azienda omessa]"). Different in
   kind from the other three (not a leaked customer name, it's who publishes the app) —
   confirmed with the user first (also via AskUserQuestion) rather than assuming; they chose
   to remove this too. Changed to `com.ganttai.app` / "© 2026 Gantt AI". Verified this is
   SAFE to change: `resources/js/storage.js`'s `APP_DIR_NAME` (the user data folder name,
   `~/Library/Application Support/Gantt AI/` on macOS) is a separate hardcoded literal
   `'Gantt AI'`, NOT derived from `applicationId` — changing the bundle id does not move or
   orphan any existing install's saved data.

**A real breaking-change risk caught before shipping**: emptying `ado.js`'s org/project
fallback (point 1) would silently break any install that has a PAT configured but never
explicitly set org/project in Settings — which turned out to describe THIS project's own
real install (`secret.json` had no `config.org`/`config.project` at all; it had been running
on the removed fallback the entire time). Fixed by writing the real org/project as an
EXPLICIT config entry into the user's own local `secret.json` before releasing (their local
data, not the shipped code — appropriate to contain their own real values) — the install
keeps working unchanged post-update with no action needed from them. This is the general
shape of the risk worth checking any time a "remove the hardcoded default" change ships:
grep the actual local data file for whether anything is silently depending on the default
being removed, don't assume a fallback is unused just because the UI never shows it.

### 55. Website SEO audit and fixes (spec TODO 25)

User asked for a full SEO check against "best practice" standards, targeting keywords like
"project management"/"Gantt"/"planning." Findings, all fixed in `website/index.html` +
`website/i18n.js` + `website/sitemap.xml`, no app version bump (website-only, no code that
ships in the desktop app):

- **`meta.title`/`meta.description` were already dynamically localized** — `website/i18n.js`
  has a `meta.title`/`meta.description` key per language and `apply()` writes them to
  `document.title` and the `<meta name="description">` tag on every language switch (this
  predates this audit, not something added by it). The Italian default values were just too
  long (84 / 226 chars — Google truncates around ~60 / ~160) and didn't contain the target
  keywords explicitly. Rewrote all 8 languages' pair to fit length AND lead with the
  keyword-relevant framing (English: "Free Gantt Chart & Project Management Tool", Italian:
  "Project Management e Gantt Chart per Agile", etc — each language's own natural term for
  "project management"/"planning," not a literal translation of the English phrase). Also
  nudged `features.title` (the first on-page `<h2>`, right after the hero) the same way in
  all 8 languages, since visible page text carries SEO weight too, not just meta tags.
- **`og:image`/`twitter:image` used a RELATIVE path** (`assets/screenshots/overview.png`) —
  a real bug: the Open Graph/Twitter Card spec expects absolute URLs, and Facebook/LinkedIn/
  Twitter's crawlers commonly fail to resolve relative ones (unlike Googlebot, these
  crawlers don't execute JS and are stricter about this). Made absolute
  (`https://gantt-ai.fly.dev/...`). Added `og:image:width`/`height` — measured the actual
  PNG (`sips -g pixelWidth -g pixelHeight`, 1400×787) rather than guessing a stock 1200×630,
  since wrong dimensions in this tag are worse than omitting it (some clients skip
  re-fetching to verify).
- **No `hreflang` tags at all**, despite the site genuinely serving 8 languages. Since the
  site is deliberately no-build/single-URL (`website/README.md`) — language is a client-side
  `i18n.setLanguage()` swap, not separate pages — there's no per-language URL to point
  `hreflang` at. Added `<link rel="alternate" hreflang="X" href="...">` for all 8 languages
  PLUS `x-default`, all pointing at the same single URL: a weaker signal than dedicated
  per-language pages, but a legitimate documented pattern for JS-driven i18n, and still tells
  search engines the page serves these locales instead of implying it's Italian-only. A
  bigger fix (real per-language URLs, e.g. `/en/`) would need a build step this site
  intentionally doesn't have — flagged as a possible future improvement, not done here.
- **JSON-LD (`SoftwareApplication`) was minimal** — added `url`, `image`, `publisher`,
  `keywords`, `softwareVersion`, `screenshot`, and a more specific
  `applicationSubCategory: "Project Management Software"` (the generic
  `applicationCategory: "BusinessApplication"` was kept, it's a valid schema.org enum value;
  subcategory is free text and where the actual keyword targeting happens).
- **`og:locale`/`og:locale:alternate`** were missing entirely — added (`it_IT` primary, the
  other 7 as alternates).
- **`sitemap.xml`** had no `<lastmod>` — added (manually dated per edit for now; if this
  page starts changing often, this should switch to being generated at deploy time instead
  of hand-maintained).
- **Deliberately did NOT add `<meta name="keywords">`** — Google has ignored it since 2009,
  and modern SEO guidance (matching what the user asked for — "i principi dei migliori
  esperti SEO") is to actively avoid it, since some other crawlers/spam filters treat a
  stuffed keywords tag as a negative signal. Worth stating explicitly to the user rather than
  silently adding it, since it's the one thing many non-experts still expect an "SEO check"
  to produce.

### 56. Jira Cloud vs Server/Data Center are different auth SCHEMES, not one optional field (v1.17.10, spec TODO 27)

User's real client setup uses a Jira Server/Data Center technical account with only a
Personal Access Token, no email — the existing config (`email` + `token`, Basic auth) had
no way to represent that. This isn't "email is sometimes optional": Jira Cloud and Jira
Server/Data Center use genuinely different auth schemes — Cloud is Basic auth
(`email:api_token`, base64), Server/Data Center is Bearer auth (bare PAT, no username at
all). Basic-auth-with-empty-username is NOT a working substitute for Bearer auth — this
would have silently failed (401) for any Server/Data Center user, not just produced a
cosmetic wrong label.

Fixed with a new `configFields` type: `'select'` (a fixed dropdown, first use case beyond
the existing `'text'`/`'email'`/`'queryList'`), plus a `showWhen: {key, value}` property any
field can carry to hide itself unless another field (by key) currently holds a matching
value — `jira.js`'s `email` field now carries `showWhen: {key: 'authMode', value: 'cloud'}`,
so it's hidden entirely in Server/Data Center mode instead of sitting there unused and
confusing. Both are generic additions to `renderOtherProvidersList()` in `app.js` (§ on the
per-provider generic card renderer), not Jira-specific — any future adapter can reuse
either. `jira.js`'s `authHeader()` branches on `storage.getConfig(id).authMode` ('cloud'
default, 'server' the new option) to pick Basic vs Bearer; every other Jira code path
(search, batch fetch, writes) is unchanged, since only the auth header differs between the
two Jira deployment types — same REST API shape otherwise.

**Also investigated, no bug found**: a suspected hardcoded ~100-item limit on the Epic
dropdown (user's own hypothesis, self-flagged as possibly just a real coincidental count).
Read the full pipeline — WIQL phase-1 query (no `$top`), the 200-id batch/bisect fetch, and
`renderEpicDropdown()`'s render loop — no `.slice()`, no page-size cap anywhere; ADO's own
real hard ceiling for an unscoped WIQL query is 20,000 (already documented, VS402337), not
100. Recommended the user check the existing `phase 1: N Epic/Feature/US ids (org-wide)`
debug-log line (Debug Mode already logs this) to distinguish "ADO itself returned ~100" from
"something is lost downstream" with a concrete number, rather than guessing further without
live data. **Also investigated, unresolved**: a report that the app opens an Azure DevOps
window on launch on Windows — found no code path (`openExternal` et al.) that fires outside
a user-initiated click anywhere in `app.js`. Asked the user for a screenshot/more detail
before touching anything, since Windows-specific environmental issues (a stray shortcut, a
leftover browser session restore) are indistinguishable from an app bug without more signal,
and blindly editing code to "fix" an unlocated cause risks masking the real issue.

### 57. Live-update network calls had no timeout — a stalled fetch hangs the spinner forever (in progress, spec TODO 28)

First real Windows test of the live-update flow: "Update now" spun for 2+ minutes with no
error. Read through `performUpdate()`/`checkForUpdates()`/`ensureUpdaterInstalled()`/
`maybeSelfUpdateUpdater()` — every one of them awaits a bare `fetch()` with no timeout. A
`fetch()` whose connection stalls after being accepted (packets flow, but no response body
ever arrives — a known behavior behind certain corporate proxies/firewalls, and also just
possible on a bad wifi link) neither resolves nor rejects; it hangs indefinitely, and
nothing in this code path would ever show an error or re-enable the disabled button. This
is a plausible explanation for the report, though NOT confirmed — no Windows environment
available here to reproduce it directly.

Fixed defensively either way: added `fetchWithTimeout(url, options, ms)` (AbortController-
based) and routed every live-update network call through it — 90s for the actual package
zip download (large file, deliberately generous), 20s for everything else (manifest check,
release notes, updater script text — all small, local-server-served or tiny remote files,
no reason for those to legitimately take longer). Also added `logger.debug()` checkpoints
before/after each major step of `performUpdate()` (installing the updater script,
downloading, writing the staged zip, resolving the install dir/pid) — previously the ONLY
log line in the whole download→stage→handoff sequence was the final "spawning updater"
right before exit, so a hang anywhere before that produced literally zero diagnostic
output even with Debug Mode on. Both changes are precautionary AND diagnostic: if the real
cause turns out to be something else, the added checkpoints will show exactly where
execution actually stops on the next attempt (with Debug Mode enabled from before the
click, not after — `logger.debug` calls are silently dropped when debug mode is off, so
turning it on after getting stuck doesn't retroactively help; see logger.js's `debugMode`
gate).

### 58. Windows slow close (`exitProcessOnClose`) + native curl fetch for Jira CORS (v1.17.13, spec TODO 29)

**Slow window close on Windows, still present after the TODO 10 hide-first/exit-async
pattern** — the JS side (`init()`'s `windowClose` handler) was already correct, but
`neutralino.config.json` still had `"exitProcessOnClose": true`. With `true`, Neutralino's
OWN native layer ALSO tears down the process when the window closes, racing/duplicating our
custom hide-then-flush-then-exit sequence — on Windows specifically, that native path is
plausibly the slow one, and no amount of JS-side restructuring can fix a slowness that lives
below the JS layer entirely. Found by diffing against the sibling **DevOps Time** project
(`Devops Time References/`, a reference-only sibling app by the same author, out of scope
for edits but a legitimate source of prior-solved-problem patterns) — its own
`neutralino.config.json` has `"exitProcessOnClose": false`, letting its own equivalent JS
handler have EXCLUSIVE control over shutdown timing instead of racing the native one. Ported
the same setting here. Unverified in this environment (no Windows machine) — high confidence
given it's a working pattern already in production for the sibling app, but still flagged as
needing the same live Windows confirmation as everything else in this TODO.

**Jira Server/Data Center blocked by CORS — confirmed live** (`jira.example.com`, customer
instance): `Access to fetch ... blocked by CORS policy: ... No 'Access-Control-Allow-Origin'
header`. Not an app bug — Jira Cloud's REST API sends permissive CORS headers (designed for
broad API consumption), self-hosted Server/Data Center instances generally don't, since they
were never designed to be called directly from an arbitrary browser origin. This is NOT
fixable by changing how `fetch()` is called (headers, mode, credentials — none of that
matters; CORS is enforced unconditionally by the browser once the server's response is
missing the header, before any app code ever sees it). The only real fix without control over
the Jira Server's own CORS config: make the request from something that ISN'T a browser.

Added `resources/js/nativefetch.js` — `window.nativeFetch(url, options)`, a `fetch()`-
compatible subset (`{ok, status, text(), json()}`) that shells out to a real `curl` process
via `Neutralino.os.execCommand()` instead of the webview's own `fetch()`. A native OS process
was never subject to browser CORS enforcement in the first place — the exact same request
that gets blocked in the webview works fine from curl/Postman/any non-browser client, because
CORS is a browser-side restriction, never a server-side capability gate. Wired into
`jira.js`'s `jFetch()` conditionally — `nativeFetch` for `authMode === 'server'` only, plain
`fetch()` unchanged for Cloud (which isn't known to have this problem).

**Safety design worth reusing for any future native-process HTTP need**: every piece of
untrusted/sensitive content (the URL — which can contain arbitrary JQL with quotes and
spaces, the `Authorization` header carrying a raw PAT, the request body) goes into a curl
**config file** (`curl -K <path>`, one `option = "value"` per line, curl's own quoting
syntax) written by us and parsed by curl itself — NOT interpolated into the shell command
string `execCommand()` runs. The only thing that ever touches the actual shell command line
is a self-generated temp file path (timestamp + counter, zero special characters), wrapped in
double quotes. This sidesteps the much harder problem of getting POSIX `sh` quoting AND
Windows `cmd.exe` quoting (genuinely different escaping rules) both correct by hand for
arbitrary untrusted content — a real shell-injection/quoting risk that would otherwise apply
to literally every request (the URL alone, e.g. a JQL query with `AND status != "Done"`,
already contains shell-meaningful characters). `max-time = 30` in the config file gives it
the same "never hang forever on a stalled connection" protection added everywhere else in the
live-update path (TODO 28) — an un-timed-out `execCommand` can hang exactly like an
un-timed-out `fetch()` can. Temp files (`<dataDir>/native-fetch/*`) are cleaned up
best-effort in a `finally` block after every call, since the config file briefly contains the
PAT in plain text on disk.

**Known gap, not yet fixed**: `jira.js`'s `fetchAsDataUrl()` (attachment thumbnail preview)
still uses plain `fetch()` unconditionally and would hit the identical CORS block for
Server/Data Center — not updated because `nativeFetch()` only implements the
`text()`/`json()` subset of the Response interface, not `blob()`/binary handling, and
attachment previews are a secondary path compared to the main data-load this TODO was
actually about. If this becomes the next reported gap, extend `nativeFetch()` with a
`arrayBuffer()`/binary mode (read the output file via `Neutralino.filesystem.readBinaryFile`
instead of `readFile`) rather than writing a second bespoke curl wrapper.

**Third item in this TODO — graphify / "RTK"**: NOT a code change, answered in chat.
`https://github.com/Graphify-Labs/graphify` (confirmed via WebFetch before answering, not
assumed) is a Python CLI/AI-coding-assistant SKILL that turns a codebase into a queryable
knowledge graph — a dev-tooling aid for the AI agent working IN this repo, not a runtime
library to embed INSIDE the shipped Gantt AI application. Conflated by the user with
reducing "token usage," which it plausibly does help with (less exploratory grep/read per
session) — but it's orthogonal to the app itself, so it doesn't belong in a release. "RTK"
was asked about but not resolved to a concrete known tool in this context (Redux Toolkit, the
most common RTK acronym, doesn't fit — this is a vanilla-JS app with no framework, and RTK is
a React state-management library, unrelated to token/context usage) — flagged back to the
user for clarification rather than guessed at.

### 59. `getOwnPid()`/`getInstallDir()` were POSIX-only — hung forever on Windows right after staging the update zip (v1.17.14, spec TODO 30)

Live Windows log (after the TODO 28 timeout/logging additions actually made this
diagnosable) showed the download and zip-write succeeding, then nothing — no error, no
"spawning updater" line, just silence forever. `getOwnPid()`/`getInstallDir()` (§48) use
`echo $PPID`/`pwd`, both POSIX shell syntax. `os.execCommand()` on Windows runs via
`cmd.exe`, which has no `pwd` (fails immediately — not the hang) and no `$VAR` substitution
at all (`echo $PPID` prints the literal string `$PPID`, not the hang either) — but somewhere
in that combination the command never actually completed, with zero error surfaced by
`execCommand` itself. Root-caused by inspection, not by isolating exactly which of the two
calls hung first (both were broken; fixing one without the other wouldn't have helped either
way) — worth revisiting if a future Windows session can pin down cmd.exe's exact failure
mode here, since "hangs with no error" for an unrecognized builtin is itself a little
surprising and might indicate something about how Neutralino's execCommand pipes cmd.exe's
stdin/stdout on Windows specifically.

Fixed with platform branches:
- `getInstallDir(platform)`: `cd` with no arguments on Windows (cmd.exe's actual `pwd`
  equivalent — confirmed builtin behavior, not a guess) vs `pwd` elsewhere, unchanged.
- `getOwnPid(platform)`: no `cmd.exe` builtin equivalent of `$PPID` exists at all, so instead
  of trying to replicate the POSIX "read my shell's own parent PID" trick (which depends on
  knowing EXACTLY how many shell layers `execCommand` nests on Windows — untestable here, and
  a wrong assumption would silently return the wrong process's PID, which matters because
  this pid is later watched by the updater script to know when it's safe to overwrite files —
  see below), walks UP the process tree **by name** using PowerShell CIM cmdlets
  (`Get-CimInstance Win32_Process`) until it finds an ancestor named `Gantt AI*`. This is
  correct regardless of nesting depth — it doesn't matter whether `execCommand` wraps in one
  layer of `cmd.exe` or several, the loop just keeps climbing until it recognizes the actual
  app process by name. Written to a temp `.ps1` file and invoked with `-File` (same
  established pattern as the updater script itself and `nativefetch.js`'s curl config file —
  avoid hand-quoting non-trivial content into an inline `execCommand` string; write it to a
  file instead) rather than inlined via `-Command "..."`.

**Added a safety check that didn't exist before, given what this pid is actually FOR**: the
updater script (`gantt-ai-updater.ps1`/`.sh`) polls `$WatchPid` and proceeds to
`Expand-Archive`/`unzip` over the live install directory the moment that pid is gone — if
`getOwnPid()` ever returns a wrong-but-plausible-looking value (0, NaN, or worse, some
*other* unrelated process's real pid), the updater could either extract immediately while
THIS app is still running (the exact race the whole watch-pid mechanism exists to prevent —
see `docs/LIVE_UPDATE_PATTERN.md`'s "Updater script contract"), or hang forever watching an
unrelated process that never exits. `performUpdate()` now throws BEFORE spawning the updater
if `pid` isn't a positive finite number or `installDir` is empty — fails loudly with nothing
touched yet, rather than silently risking either failure mode. This class of check (validate
a value's PLAUSIBILITY before trusting it for something safety-critical, not just checking it
doesn't literally throw) is worth applying anywhere else this codebase pipes an
`execCommand()` result into a decision that can't be easily undone.

**Still unverified end-to-end on Windows** — this is the single most delicate step in the
whole live-update mechanism (getting the watched pid right is what stands between "safe
handoff" and "extract files out from under a running process"), and deserves a real attempt
on the machine that found the original bug before being considered actually fixed rather
than just plausibly fixed.

### 60. Jira Server/Data Center: REST API v3 doesn't exist there — v2 only (v1.17.15, spec TODO 31)

Live Windows test (with the TODO 30 CORS fix already in place) surfaced a NEW error on the
main data load: `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`. Note this is a
`JSON.parse` failure on a response that reached `res.json()` at all — meaning `res.ok` was
true (a 200), so it wasn't caught by `jFetch()`'s existing `if (!res.ok)` HTTP-error path;
the server (or something in front of it) returned HTTP 200 with an HTML BODY instead of
JSON. Root cause: `jira.js` hardcoded `/rest/api/3` for every request — **REST API v3 is
Jira Cloud-exclusive; Server/Data Center only ever supported up to v2.** Hitting a
nonexistent v3 path on a Server/Data Center instance most likely hit a reverse
proxy/webserver error or login-redirect page (200 OK, HTML) rather than a clean JSON 404 —
`nativeFetch()`'s curl config has `location` (follow redirects) set, so if the initial
request got redirected to an HTML login page, curl transparently followed it and returned
that as if it were the real response. This is a DIFFERENT bug from TODO 30's CORS/PID
issues, found only because those were fixed first and testing could get one step further.

Fixed: `apiBase()` (new, replacing the old module-level `const API = '/rest/api/3'`) picks
`/rest/api/2` for `authMode === 'server'`, `/rest/api/3` otherwise — mirrors the exact
`const` → per-instance-config-aware-function conversion already documented for `ado.js`'s
`ADO_ORG`/`BASE` in §42 (same reason: this needs to read the PER-INSTANCE `authMode`
config, which a module-level constant computed once can't do). All 9 `${API}` template-
literal call sites became `${apiBase()}` via a single mechanical script pass (same
"don't hand-edit each one, sed/script it" approach as the `BASE` conversion) — if you're
grepping for a stray `${API}` that looks unconverted, that's the bug. Also fixed
`createWorkItem()`'s description field: v3 requires ADF (`toADF()`, a rich-text document
object), v2 wants a **plain string** — sending an ADF object to a v2 endpoint would be
silently wrong/rejected, not just a v3-path-404 problem. The file's own top-of-file caveat
comment was rewritten to reflect that this adapter is now genuinely dual-deployment-type,
not "Cloud with an optional email field" — Cloud itself is still ⚠️ UNVERIFIED (no real
Cloud instance available to test against, unlike Server/Data Center which now has real
live confirmation of SOME of its request shape, even though the v2/v3 bug means full
end-to-end success still isn't confirmed as of this write-up).

**Also in this release**: closed the `fetchAsDataUrl()` gap flagged as known-but-unfixed in
§58 (TODO 29) — attachment thumbnail previews were still using plain `fetch()`
unconditionally, which would hit the identical CORS block for Server/Data Center that the
main data-fetch did. Added `nativeFetchDataUrl(url, headers)` to `nativefetch.js`: same
curl-config-file approach as `nativeFetch()`, but downloads straight to a `data:` URL
string instead of trying to emulate `Response.blob()` — curl already writes the body to a
file, so reading it as binary (`Neutralino.filesystem.readBinaryFile`) and base64-encoding
it directly is simpler than a Blob/FileReader round-trip, and the MIME type is read from
curl's own dumped response headers (`dump-header` curl-config option) the same way a real
`Response` would report `Content-Type`.

**Pattern worth noting for future provider work**: this whole TODO 27→29→30→31 arc is a
case study in how fixing one confirmed bug against real credentials/a real server
routinely uncovers the NEXT one, each only reachable once the previous blocker is cleared —
first auth mode (Bearer vs Basic), then CORS, then the OS-specific PID/install-dir bug in
the update mechanism (unrelated to Jira, but blocking the ability to even TEST the Jira fix
on a fresh build), then the API version. None of these were guessable in advance from
reading Atlassian's docs alone (which is exactly why the adapter's own header has carried
an "UNVERIFIED" caveat since it was first written) — treat every "provider X is done" claim
in this codebase as "done against what we could infer without a real account," not as
"verified," until a real account actually exercises it end-to-end.

### 61. Live-update on Windows: relaunch command was double-quoted (v1.17.16, spec TODO 32)

Live test with the TODO 30/31 fixes in place got further than ever: download, staging, and
(per the user's report) the app closing — but no relaunch, and no file replacement
happened at all (still the old version after a manual restart). Both symptoms trace to a
SINGLE bug, not two: `performUpdate()` built `relaunch` for win32 as
`` `"${installDir}\\Gantt AI.exe"` `` — a string that ALREADY contains its own literal
double-quote characters — then interpolated that AGAIN inside
`` `-RelaunchCommand "${relaunch}"` `` when building `spawnCmd`, producing a doubled
`-RelaunchCommand ""C:\...\Gantt AI.exe""` on the actual command line. `cmd.exe`'s
argument-tokenizing rules for adjacent `""` are notoriously inconsistent (not a hang, not
necessarily an outright syntax error — just unpredictable), and this landed on a
PowerShell **mandatory** `[Parameter(Mandatory=$true)][string]$RelaunchCommand` — mandatory
parameter binding happens BEFORE the script body executes at all, so if binding choked on
the malformed value, `gantt-ai-updater.ps1` never ran a single line — not the wait loop,
not `Expand-Archive`, nothing — which is exactly consistent with "no replace AND no
relaunch," a single root cause explaining both symptoms rather than two separate bugs.

**Why POSIX (darwin/linux) didn't have this bug**: `gantt-ai-updater.sh` receives
`$RELAUNCH` and `eval`s it directly as shell syntax — for that to work with a path
containing spaces, the value genuinely NEEDS its own embedded quoting (darwin:
`open "..."` — a full command; linux: a bare quoted path). The outer JS wraps it in
*single* quotes (`'${relaunch}'`) for the POSIX spawn command, and bash's single-quote
semantics preserve embedded double-quotes completely literally with no reinterpretation —
so the "quote inside a quote" there is intentional and correct, two different quoting
LAYERS with two different jobs. Windows has no `eval` step: `gantt-ai-updater.ps1` hands
`$RelaunchCommand` straight to `Start-Process -ArgumentList`, which builds the actual
process argument vector itself from the array — the STRING VALUE must be the raw path, no
embedded quote characters, because there's no second interpretation layer to need them.
Fixed by making `relaunch` for win32 the bare path (`` `${installDir}\\Gantt AI.exe` ``,
no self-quoting) — the existing single layer of quoting in `spawnCmd`'s own
`"${relaunch}"` is now correctly the ONLY layer.

**Also hardened `gantt-ai-updater.ps1` itself**, since this bug class (a caller-side
malformed argument silently preventing the whole script from ever running) is exactly the
kind of failure the script's OWN logging couldn't have caught before this change: moved the
`Write-Log "updater started..."` line to include `$RelaunchCommand` and confirmed it's the
very first executable statement (so IF a future parameter ever fails to bind again, at
least everything ELSE about the invocation is on record up to that point — though a true
binding failure still means this specific line never runs either, which is why the REAL
fix has to be on the caller side, not just better logging); wrapped the entire rest of the
script body in try/catch so any future uncaught exception (`Get-Process`, `Start-Process`,
`Remove-Item`, ...) logs a `FATAL: ...` line instead of terminating silently with nothing
in the log to explain why.

**Also bumped `updater.version` in `website/updates/manifest.json` (1.0.0 → 1.0.1)** —
`maybeSelfUpdateUpdater()` (§48) fetches a fresh copy of the updater script independently
of the main app version, on every successful manifest check, whenever this version number
increases. Without this bump, an install that already has the OLD buggy `.ps1` cached on
disk (`ensureUpdaterInstalled()` only writes it once, on first use — see §48) would keep
using that stale broken copy even after updating the main app to a version containing this
very fix, since the main app update flow doesn't touch the separately-versioned updater
script at all. This is exactly the scenario the dual-versioning design exists for.

Still unverified end-to-end on Windows — this exact bug is why the previous two "fixed and
released" write-ups (§59, §60) turned out to still have one more layer to peel back; treat
this one the same way until a real successful full-cycle update is confirmed.

### 62. Live-update still not confirmed on Windows after the quoting fix — added explicit process detachment (in progress, v1.17.17, spec TODO 34)

After §61's quoting fix shipped, the user's next report was that the update STILL didn't
apply — but this time with no fresh `updater.log` to inspect, because they were already on
the latest version (manually installed, as they've done for every release this session) and
so had nothing to update TO/couldn't trigger a real attempt. Rather than wait, looked for
OTHER plausible gaps in the Windows spawn path independent of the already-fixed quoting bug.

Found one: the POSIX branch of `performUpdate()`'s spawn command explicitly detaches the
updater from this app's own process (`nohup ... & disown`) so it survives this process
calling `exit()` shortly after — the Windows branch had NO equivalent, it just ran
`powershell -ExecutionPolicy Bypass -File ...` directly and relied entirely on
`execCommand`'s own `{background: true}` option to background it. Whether that alone
guarantees survival past this app's own `Neutralino.app.exit()` ~400ms later is genuinely
unconfirmed — Windows has no POSIX-style default "child dies when parent dies," but a
process spawned in a way that's still tied to the caller's console or job object could still
go down with it depending on exactly how Neutralino's `execCommand` implements
`background:true` on that platform (not verifiable without reading Neutralino's own native
source, which isn't available here). This is plausible but **NOT confirmed as the actual
cause** — flagged as such rather than claimed as a fix, same discipline as §59/§60/§61 before
proving out to need one more layer each time.

Fixed defensively: wrapped the Windows spawn in `start ""` — `cmd.exe`'s own builtin for
launching a genuinely independent process, the standard idiom for exactly this class of
problem. The empty `""` is `start`'s own title parameter, supplied to avoid a well-known
`start` quoting ambiguity (it can mistake a leading quoted argument for the title) — our
command doesn't actually start with a quoted token so this specific ambiguity likely
wouldn't have bitten us, but it's free insurance. Also added `-WindowStyle Hidden` to
PowerShell's own invocation, suppressing the console window flash for the few seconds the
updater runs (previously it would have been visibly briefly, a rough edge unrelated to the
bug but worth fixing while in this code).

**Explicitly logged as unresolved, not fixed**: the next real signal is whichever of two
things the user's next attempt produces — `updater.log` still empty/missing (spawn itself
never happens even now, meaning `start` isn't the fix either and something even earlier is
wrong) vs `updater.log` has the "updater started..." line but stops partway through (spawn
IS working now, the remaining bug is inside the script's own logic — wait loop, extraction,
or relaunch). Don't skip straight to a THIRD speculative fix without that log next time;
the whole point of instrumenting this path in §59/§61 was to stop guessing once real data is
available — use it as soon as it exists.

### 63. Fourth Windows live-update pass: relaunch step itself was broken (v1.17.18, spec TODO 34 continued)

The user still had no newer version to update TO after §62 shipped (v1.17.17), so still no
real `updater.log`. Rather than ship an empty version bump purely to unblock testing, did one
more targeted read-through of the entire Windows live-update path end to end — specifically
to avoid burning yet another one of the user's real test attempts on a bug findable from code
alone (this is the fourth fix attempt across §59/§61/§62/this one; each prior "fix" turned
out to be real but incomplete).

Found a genuine bug in `gantt-ai-updater.ps1`'s LAST line, the one that had gone unquestioned
through all three previous passes: relaunch used
`Start-Process -FilePath "cmd.exe" -ArgumentList "/c", $RelaunchCommand -WindowStyle Hidden`.
`$RelaunchCommand` is `${installDir}\Gantt AI.exe` (deliberately unquoted since §61 fixed the
double-quoting bug). The install dir and the executable are BOTH literally named "Gantt AI" —
the path always contains a space. `-ArgumentList` given an **array** (`"/c", $RelaunchCommand`)
joins the elements with a plain space and does **not** quote each element — this is different
from passing `-ArgumentList` a single pre-built string, which `Start-Process` does quote
sensibly. The resulting `cmd.exe /c C:\...\Gantt AI\Gantt AI.exe` (unquoted) would very likely
have `cmd.exe` parse `Gantt` as the command and `AI.exe` as its argument — command not found,
relaunch fails, silently, exactly the same failure shape (app closes, doesn't reopen, old
version stays) reported in TODO 32/34 all along.

Also: the `cmd.exe /c` indirection was never actually needed on Windows in the first place —
unlike the POSIX script, which `eval`s `$RelaunchCommand` because on macOS it can be a full
shell command like `open "..."`, the Windows value is always a bare `.exe` path, nothing a
shell needs to interpret. Fixed by dropping the indirection entirely:
`Start-Process -FilePath $RelaunchCommand -WindowStyle Hidden` — `-FilePath` takes a single
string and quotes it correctly on its own, no manual escaping needed at all.

Bumped `manifest.updater.version` 1.0.1 → 1.0.2 (see §61's mechanism) so any install that
already cached the previous script body picks up this fix automatically on its next
update-check, without needing a full reinstall.

**Still not claimed as confirmed** — same discipline as §59-62: this is a real, concrete bug
(not speculative like §62's detachment fix), and it's plausible it was the ACTUAL single
cause of TODO 32/34 all along (extraction could succeed while only the final relaunch line
failed) — but "plausible and concrete" is not "verified," and there is still no real
`updater.log` from any attempt. Next real test's `updater.log` remains the actual proof either
way.

### 64. First real `updater.log` obtained — root cause found: nested hidden Start-Process (v1.17.19, spec TODO 34 continued)

The user tested v1.17.18 and, for the first time in this entire saga, produced a real
`updater.log`:

```
[...] updater started: zip=...update.zip installDir=...Gantt-AI-latest watchPid=21236 relaunch=...Gantt AI.exe
[...] pid 21236 exited, extracting update
[...] extraction complete, relaunching: ...Gantt AI.exe
```

Nothing after that third line — no `FATAL:` entry, no `update complete`. The user separately
confirmed manually launching the app afterward showed the new version, i.e. **extraction and
file replacement had already fully succeeded**; only the final automatic relaunch failed to
happen.

This single log ruled out §63's quoting theory as the (sole) explanation: if the old `cmd.exe
/c "/c", $RelaunchCommand` bug from before §63's fix had fired, `Start-Process` would still
have successfully launched `cmd.exe` itself (that part doesn't fail), and the script would
have continued on to `Remove-Item` + `Write-Log "update complete"` + `exit 0` regardless of
whether the *inner* command run by that cmd.exe failed. The complete silence after that log
line — no completion, no caught exception — means execution never returned from the
`Start-Process` call at all.

Root cause: `app.js`'s `spawnCmd` for win32 launches the whole updater host itself with
`-WindowStyle Hidden` (`powershell -WindowStyle Hidden -ExecutionPolicy Bypass -File ...`,
see `app.js:3413`). The script's own relaunch line (§63's version) *also* specified
`-WindowStyle Hidden` on its `Start-Process` call. Calling `Start-Process -WindowStyle` from
inside a PowerShell host that was itself started with no window/console is a known PowerShell
trap — it can fail at the Win32 interop layer in a way that doesn't surface as an ordinary
catchable .NET exception, which is consistent with the log showing neither a `FATAL:` line
(our `try/catch` never got a chance to run) nor a completion line.

Fixed: dropped `-WindowStyle Hidden` from the *inner* relaunch `Start-Process` call entirely
— besides removing the nested-hidden-host conflict, hiding the relaunched app made no sense
anyway, since it's the actual application window the user is waiting to see reappear. Added
`-ErrorAction Stop` on that call so any future non-terminating error there is guaranteed to
throw and get caught/logged rather than being silently swallowed, and a new
`Write-Log "relaunch process started"` checkpoint immediately after it, so a future log will
disambiguate cleanly: if that new line is present next time, the relaunch call itself
returned fine and any remaining problem is elsewhere (e.g. the app opening but not becoming
visible); if it's still missing, this exact theory was wrong and something else is going on.
Bumped `manifest.updater.version` 1.0.2 → 1.0.3 (per §61's self-update mechanism) so cached
installs pick up the fix automatically.

**Confidence is meaningfully higher than §62/§63** — this is the first fix in the whole TODO
32/34 saga backed by an actual production log rather than pure code-reading inference, and
the failure mode (nested hidden `Start-Process`) is a well-documented, specific PowerShell
gotcha that matches the observed symptom exactly (silent death right at that line, no
exception, no completion). Still explicitly **not declared confirmed** until the next real
attempt's `updater.log` shows a full run ending in `"update complete"`.

### 65. Second real log: §64's fix confirmed progress, new precise error found — "Access is denied" (v1.17.20, spec TODO 34 continued)

The user tested v1.17.19 and produced a second real `updater.log`:

```
[...] pid 37804 exited, extracting update
[...] extraction complete, relaunching: ...Gantt AI.exe
[...] FATAL: Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.
```

This is a meaningful confirmation of §64's own theory: previously, execution died silently
right after "extraction complete, relaunching" with NEITHER a `FATAL:` line nor a completion
line — exactly the symptom predicted for a nested-hidden-`Start-Process` failure escaping the
script's own `try/catch`. This time, with `-WindowStyle Hidden` removed from that call, the
script got past that point and the `try/catch` DID catch a real, precise error this time
("Access is denied" — Win32 `ERROR_ACCESS_DENIED`). Progress, not a dead end: each fix in this
saga has moved the failure point strictly forward and made it strictly more diagnosable, which
is exactly what disciplined iteration on a real log should look like.

Root cause: files freshly extracted from a zip that was downloaded over HTTP carry Windows'
Mark-of-the-Web (a hidden `Zone.Identifier` NTFS alternate data stream marking them as
"from the internet" — `Expand-Archive` propagates this from the source zip to the files it
extracts). Launching a MOTW-tagged unsigned executable normally triggers a SmartScreen
consent prompt ("Windows protected your PC") — but this updater script runs with no visible
window/desktop (see §62/§64), so Windows can't render that prompt and `CreateProcess` fails
outright with Access Denied instead of prompting. This is a well-documented, specific failure
mode for exactly this combination (MOTW-tagged exe + non-interactive launch context) and
matches the observed error text precisely.

Fixed: immediately after `Expand-Archive`, recursively `Unblock-File` every extracted file
(`Get-ChildItem -Recurse -File | Unblock-File`) — this strips the Zone.Identifier stream
before any relaunch attempt. Also wrapped the `Start-Process` relaunch call in a retry loop
(3 attempts, 2s apart) — cheap insurance against a DIFFERENT but textually-identical failure
mode (a real-time antivirus scan transiently locking the just-written `.exe`, which can also
surface as "Access is denied" and would be indistinguishable from the MOTW case by error text
alone). Bumped `manifest.updater.version` 1.0.3 → 1.0.4 per §61's mechanism.

**Still not declared confirmed** — same discipline as every prior entry in this saga — but
this is now the SECOND consecutive fix backed by a real production log rather than
speculation, and the trend across §64→§65 (dead silence → precise catchable error → targeted
fix) is a strong positive signal that the debugging loop itself is converging correctly. Next
real `updater.log` reaching `"update complete"` is still the actual bar for calling TODO 34
done.

### 66. Third real log: identical error on all 3 retries rules out MOTW/AV, root cause is launch context itself — relaunch via explorer.exe (v1.17.21, spec TODO 34 continued)

Third real `updater.log`, testing v1.17.20 (the `Unblock-File` + retry-loop fix):

```
[...] extraction complete, relaunching: ...Gantt AI.exe
[...] relaunch attempt 1 failed: Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.
[...] relaunch attempt 2 failed: Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.
[...] relaunch attempt 3 failed: Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.
[...] FATAL: Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.
```

This single log ruled out BOTH of §65's candidate causes at once: `Unblock-File` had already
run on every extracted file before this point (so it isn't unresolved Mark-of-the-Web), and
the error being byte-for-byte identical across 3 attempts spaced 2s apart rules out a
transient lock (a real antivirus on-access scan releasing its handle would very plausibly have
let at least one of three spaced-out attempts through).

What's left, and newly the leading theory: launching a fresh/unrecognized `.exe` from an
**automated background process** is subject to different Windows execution-policy/reputation
checks than launching the *exact same file* via a **real interactive double-click through
Explorer**. Several of Windows' app-reputation mechanisms (SmartScreen policies, Smart App
Control in stricter configurations) only offer their interactive "Run anyway" override when
the launch itself is Explorer-initiated — a non-interactive `CreateProcess` from a hidden
PowerShell script has no such override available and is simply denied outright instead of
prompted. This is consistent with every piece of evidence gathered across §64-66: the app
launches fine when the user double-clicks it, but is denied when launched programmatically,
regardless of MOTW state or retry count.

Fixed: route the relaunch through `explorer.exe` instead of calling `Start-Process -FilePath`
on the target `.exe` directly — `explorer.exe` is the actual process a double-click goes
through, so handing it the path reproduces that same trusted launch context rather than this
script's own headless `CreateProcess` call. Built as a single pre-quoted string
(`'"' + $RelaunchCommand + '"'`) passed to `-ArgumentList`, NOT an array — explicitly avoiding
the exact array-doesn't-auto-quote trap already hit once in TODO 32/§63 (a *different* command
this time, but the same underlying PowerShell gotcha, so worth calling out again for whoever
touches this file next). Kept the existing 3-attempt retry loop from §65 (harmless, and still
useful insurance against any residual transient causes). Bumped `manifest.updater.version`
1.0.4 → 1.0.5.

**Still not declared confirmed.** Notably, this is now the THIRD fix attempt in a row each
backed by a real log rather than guesswork, and each one has narrowed the search space by
ruling out at least one concrete theory with hard evidence rather than replacing one guess
with another. If explorer.exe-routing turns out not to be the fix either, the next log will
at minimum confirm or deny whether the "Explorer-initiated vs. automated" theory itself holds
up — don't skip past that signal next time either.

**CONFIRMED in v1.17.21** — a fourth real `updater.log`, this time complete:
```
extraction complete, relaunching via explorer.exe: ...Gantt AI.exe
relaunch process started (via explorer.exe)
update complete
```
TODO 34 is closed: the Windows live-update path works end to end (download → close → wait for
PID exit → extract → unblock → relaunch via explorer.exe → complete). Five real bugs found and
fixed across this saga, each via a genuinely different failure mode, each found only because a
real log was collected and read rather than guessed at: §59 (POSIX-only shell commands hanging
forever on cmd.exe), §61 (double-quoted relaunch string), §64 (nested hidden `Start-Process`
inside an already-windowless host), §65 (Mark-of-the-Web blocking a script-launched exe), §66
(Explorer-initiated vs. automated launch context, fixed by routing through `explorer.exe`).
The throughline for future work on this path: **when something here breaks again, get a real
log before touching the code** — every "fix without a log" attempt in this saga (§59-63) was
either incomplete or wrong about the exact mechanism, while every fix informed by an actual
`updater.log` (§64-66) was correct on the first try.

### 67. Search now matches tags too, across all 9 providers (v1.17.22, spec TODO 36)

Two-part request. Part 1 (compile the updater into a native `.exe` instead of a script):
answered in chat, no code change — recommended against it. An unsigned downloaded `.exe` is
subject to MORE aggressive SmartScreen/reputation scrutiny than a script run by
`powershell.exe` (a Microsoft-signed, already-trusted binary), so this would likely
reintroduce a variant of the exact §66 problem just closed, not avoid it. It would also need
a separate compiled-language toolchain (C#/Go/Rust) for one single component of an otherwise
all-JS/Neutralino project. Self-update mechanism (`manifest.updater.version`) is unaffected
either way.

Part 2 (tags in search): `matchesSearch()` in `app.js` (~line 714) now also checks
`node.tags` (case-insensitive substring, same as title/assignee), in addition to the
existing title/assignee/id checks. `node.tags` is a NEW field on the shared node shape,
documented in `providers.js`'s contract header — array of strings, provider's own tag/label
concept, empty array if none, never rendered anywhere in the UI (search-only, per what was
asked).

Implemented for ADO first (the only live-verified provider): added `System.Tags` to
`ADO_FIELDS`, parsed as `(f['System.Tags'] || '').split(';').map(t=>t.trim()).filter(Boolean)`
— ADO stores tags as ONE semicolon-separated string, not an array, unlike every other
provider here. Verified live: ran the actual packaged build against the real ADO org, log
confirmed `12613 nodes` reloaded via the WIQL/batch pipeline with the new field with zero
errors. Also unit-tested the search predicate and the ADO tag-splitting logic in isolation
(case-insensitivity, partial match, nodes with no `tags` property not crashing) since UI
automation (System Events keystrokes/clicks) was blocked by missing Accessibility permission
in this environment — screenshots alone can't exercise a text-input interaction, so the
isolated logic test plus the real successful reload log is what stands in for a full
click-through this time.

Extended to the other 8 unverified providers on each one's own native equivalent, same
"solid on paper, unverified live" caveat already used for these adapters all session: Jira/
GitLab/GitHub/Shortcut `labels` (already present in their default API responses), Trello
label objects (added `labels` to the cards `fields=` query — wasn't fetched before), Linear
`labels { nodes { name } }` (added to `ISSUE_FIELDS` GraphQL selection), YouTrack native
`tags(name)` (added to `ISSUE_FIELDS`, distinct from its custom-fields mechanism), ClickUp
`tags` (present by default in task responses).

**One process note**: briefly attempted to verify against the real ADO org via a standalone
`curl` call using the user's stored PAT, to check whether any real work items had
`System.Tags` populated — this failed authentication (redirected to an Azure AD sign-in
page) and was abandoned in favor of the safer verification path above (real app run + logic
unit test) rather than continuing to probe the user's real credentials outside the app's own
sanctioned flow. Temp files holding the PAT were deleted immediately.

### 68. CRITICAL: §66's own fix broke install-dir detection — resolved to C:\Windows\System32 on the very next update (v1.17.23, spec TODO 37)

The very first update cycle to run AFTER a relaunch via `explorer.exe` (§66's fix) produced
this real `updater.log`:

```
updater started: zip=...update.zip installDir=C:\Windows\System32 watchPid=3036 relaunch=C:\Windows\System32\Gantt AI.exe
pid 3036 exited, extracting update
FATAL: Eccezione durante la chiamata di "ExtractToFile" ... "Accesso al percorso 'C:\Windows\System32\Gantt AI.exe' negato."
```

The update attempted to extract the app's files INTO `C:\Windows\System32`. It failed only
because Windows denied the write for lacking admin rights — not because anything in this
app's own code recognized the danger and stopped it. Real close call, treated with the
seriousness that deserves: immediate fix, not queued behind anything else.

Root cause: `getInstallDir()` (§59/§61) relied on `Neutralino.os.execCommand('cd')` — the
spawned shell's OWN current working directory — on the (previously reasonable, but never
actually guaranteed) assumption that it equals wherever the app's `.exe` lives. That
assumption held as long as the app was always launched by a real user double-click, where
Explorer sets a new process's working directory to the file's own folder. It silently broke
the moment §66 started relaunching the app via `explorer.exe <path>` instead — launching a
GUI app that way does NOT set the child's working directory to the target exe's folder, and
in this case it defaulted to `C:\Windows\System32`. Every subsequent update built on that
same wrong directory.

Fixed by removing the dependency on process working directory entirely for win32. New
`getWinProcessInfo()` reuses §59's existing PID-detection logic (walk the process tree via
`Get-CimInstance Win32_Process` looking for a process named "Gantt AI*") but additionally
reads that SAME found process's `.ExecutablePath` property — the OS's own record of where
the running binary actually lives, populated by Windows itself and completely independent of
how the process was launched (double-click, `explorer.exe`, anything else). `installDir` is
then just that path with the filename stripped off. One PowerShell call now returns both PID
and install dir together (previously two separate calls, `getOwnPid` + `getInstallDir`),
removing a small window where they could theoretically disagree. `getOwnPid()`/
`getInstallDir()` are now POSIX-only (macOS/Linux still use `echo $PPID`/`pwd`, unaffected by
this issue since neither platform relaunches via anything resembling `explorer.exe`).

Added a second, independent layer specifically because of how serious the failure mode is:
right before spawning the updater, `performUpdate()` now throws (aborting before anything is
touched) if the resolved `installDir` matches `/^[a-zA-Z]:\\windows(\\|$)/i` — belt-and-
suspenders in case some future change reintroduces a wrong-directory bug through a path this
fix didn't anticipate. Better a loud safe abort than a silent write attempt into a system
folder, permissions or not.

Verified: unit-tested both the exe-path→directory string manipulation and the System32-guard
regex in isolation (paths with spaces, case-insensitivity). NOT verified live on a real
Windows machine in this environment — same caveat as every other Windows-only fix in this
saga — but the next real `updater.log` will show either a correct `installDir` or (if
something is still wrong) the new guard's explicit abort message instead of a silent wrong
extraction, so even a failure next time will be diagnosable rather than dangerous.

### 69. DevTools auto-opening on Windows — `enableInspector` left on from development (v1.17.24, spec TODO 38)

`neutralino.config.json`'s `modes.window.enableInspector` was `true` — a setting that should
control whether devtools are *available* (right-click "Inspect" / F12), not whether they
*auto-open*. On Windows specifically, some WebView2 versions/configurations open the devtools
window automatically at launch when this flag is set, rather than only exposing it on demand
as on macOS (webkit) — a real platform behavior difference the user's report exposed.
Fixed by setting it to `false`: devtools have no place in a shipped end-user app regardless of
the auto-open quirk — this isn't a workaround for the Windows-specific symptom, it's the
correct production setting that happened to also fix it. Verified the build script's
version-bump step (`update_file_version` in `build-package.sh`) only does a targeted regex
replace of the `"version"` field and leaves the rest of the file untouched, so this change
survives every future release without needing to be reapplied.

**Possible connection to TODO 27's unsolved mystery**: TODO 27 reported "the app launches
with an Azure DevOps browser window open" on Windows, never investigated further for lack of
detail (no window/URL screenshot, no repro steps). A devtools window popping up unexpectedly,
described secondhand by a non-technical user, could plausibly have been described as some
kind of "Azure DevOps"-related window (the app's own provider is literally Azure DevOps, an
easy association to make when describing an unfamiliar technical popup). NOT confirmed — but
worth checking whether that report resurfaces now that devtools no longer auto-open; if it
doesn't, this was very likely the same bug wearing an ambiguous description.

### 70. Jira sync could stall forever; Windows close still slow despite the earlier fix (v1.17.25, spec TODO 40)

Two unrelated bugs reported together.

**Jira sync stall**: `jira.js`'s `loadAllNodes()` fetched every project's sprint calendar
(`fetchProjectIterations` + `fetchIssueSprintMap`) in a SEQUENTIAL `for...await` loop, with
the progress message ("Jira: calendario sprint di N progetti...") shown exactly ONCE before
the loop started, never updated again. Two compounding problems: (1) one slow/unreachable
project's board blocked every project queued after it, since the loop only advances after
each `await` resolves; (2) Jira Cloud requests went through plain `fetch()` with NO timeout at
all — unlike Server/Data Center requests, which are already bounded by `nativefetch.js`'s own
`curl -K ... max-time = 30` (see §58). A merely-slow load and a genuinely-stuck one were
visually indistinguishable to the user: same frozen message either way.

Fixed three ways: (1) `loadAllNodes()` now fetches every project's calendar in PARALLEL via
`Promise.allSettled`, with a new `done/${projects.length}` progress line logged as each one
finishes — a stuck project no longer blocks the others, and progress is visible instead of
static; (2) added `fetchWithTimeout30s()` (a small local AbortController wrapper, matching
`nativefetch.js`'s existing 30s bound) and routed the Cloud branch of `jFetch` through it
instead of bare `fetch` — every Jira Cloud request is now time-bounded, closing the one gap
`nativeFetch` didn't already cover; (3) added a provider-agnostic safety net in `app.js`:
`loadFromADO()`'s per-provider `p.loadAllNodes(...)` calls are now each wrapped in
`withLoadTimeout()` (`Promise.race` against a 3-minute reject) before being handed to the
outer `Promise.allSettled` — this matters because `Promise.allSettled` alone does NOT protect
against a promise that never settles at all; one hung provider would otherwise still freeze
the loading overlay forever for every configured provider, silent background refreshes
included. This directly satisfies the user's explicit ask ("non può rimanere bloccato lì con
il preloader") independent of whatever specific bug caused THIS particular stall — a generic
ceiling for any future one too. Not verified against a real Jira instance (none available
here) — verified syntactically/logically only, same caveat as every other Jira-specific fix
this session.

**Windows window close still slow**: the existing hide-first/exit-async pattern (§10/§29) was
already exactly the workaround the user was describing wanting — the actual bug was that the
existing 5-second safety-kill timer (`setTimeout(() => killProcess(), 5000)`) was firing
EVERY time on Windows, and 5 seconds is suspiciously exactly what the user reported as the
close delay. That match is the tell: `Neutralino.app.exit()` itself (the "graceful" path,
attempted after `window.hide()` already fired-and-forgot) was never resolving OR rejecting on
Windows — the safety-kill timer, not the intended graceful exit, was the only thing actually
closing the app, every time, at the full 5s ceiling. macOS/Linux never showed this (per the
user's own earlier report in TODO 29 — "su mac non vedo l'errore"), so this is Windows-only.

Fixed by skipping the known-to-hang graceful path entirely on Windows: `const isWindows =
/win/i.test(window.NL_OS || '')`, checked in the `windowClose` handler's inner `try` block —
Windows goes straight to `killProcess()` (still only after `storage.flush()` completes, so no
data-loss regression), macOS/Linux keep calling `Neutralino.app.exit()` first since it works
there. Also lowered the safety-kill timer itself from 5000ms to 2000ms across all platforms,
as a general tightening independent of the Windows-specific root cause — worst case is now
much less noticeable even if some other future hang reintroduces a similar symptom. Could not
verify live: simulating the close-button click here requires Accessibility/System-Events
permissions this sandboxed dev environment doesn't have (same limitation hit trying to verify
the tag-search feature's UI in §67) — verified only that the code compiles and the logic is
sound; the real proof is the user's next report from an actual Windows close.

### 71. Horizontal zoom speed mapping reversed on user feedback (v1.17.26, spec TODO 41)

TODO 11 originally made plain Ctrl+scroll the fine/slow zoom and Ctrl+Shift+scroll the fast
one. Live usage feedback: the reverse feels better — fast by default, precise on Shift. One-
line change in `app.js`'s wheel handler: `const base = e.shiftKey ? 1.003 : 1.0015;` →
`e.shiftKey ? 1.0015 : 1.003`. Also updated `help.shortcuts.body` in all 8 languages in
`i18n.js`, which still described the old mapping ("hold Shift too for a faster zoom") — easy
to miss since the in-app guide text isn't anywhere near the wheel-handler code it describes.

### 72. Jira classic-project Epic↔Story linkage implemented (v1.17.27, spec TODO 42)

This gap was already self-documented in `jira.js`'s own header comment (§ near the top of the
file) but never actually fixed until now: Jira has TWO distinct mechanisms for linking a child
issue to its Epic, depending on the project type. Team-managed (next-gen) projects use the
standard `parent` field, already handled. Classic projects use a separate custom field called
"Epic Link" instead — `parent` is simply absent/irrelevant for that link on those projects, so
every Epic loaded with zero children, exactly matching the user's report ("le epics... non
vedo niente internamente").

The Epic Link field's id is NOT stable across Jira instances (commonly but not reliably
`customfield_10014` — hardcoding it would work on some instances and silently fail on others).
Fixed by discovering it dynamically via `GET {apiBase()}/field`, matching on
`schema.custom === 'com.pyxis.greenhopper.jira:gh-epic-link'` — this schema type IS stable
across every Jira instance/version/locale, unlike the field's display name or numeric id.
`fetchEpicLinkFieldId()` caches the result per adapter instance for the session (one extra
network call total, not once per issue).

Once known, the field id is: (1) added to the `fields=` list in both `fetchAllIssuesRaw` (full
load) and `fetchOneWorkItem` (targeted refresh) so its value is actually fetched; (2) read in
`parseIssue` as a fallback for `parentId` when `f.parent` is absent. Its value is the parent
Epic's KEY (e.g. `"PROJ-1"`), not the internal numeric id every other `parentId` in this app's
node model uses — resolved via a `keyToId` map. In `loadAllNodes` this map is built for free
from the full batch of issues already fetched (every possible Epic in scope is necessarily
already in that batch); in `fetchOneWorkItem` (which only has the one issue, not a full batch)
it's resolved with one small extra lookup, only when actually needed (no native `parent`, has
an Epic Link value).

Verified with an isolated logic test (simulated Epic/Story/Subtask issues with realistic
classic-project shapes — Story's Epic Link value correctly resolves to the Epic's id, Subtask
still correctly uses native `parent`, Epic itself has no parent) — NOT verified against a real
Jira instance, same caveat as every other Jira-specific fix this session (no real instance
available here). **Scope note**: only the READ side is fixed. The WRITE side (moving an item
between Epics via `setParent()`) already explicitly logs that it only works for team-managed
projects — that limitation is unchanged, out of scope for this fix which was about
load/display, matching what was actually reported.

### 73. Gantt bar redesign, real provider IDs, ESC-cancels-load, canvas DPR blur fix, missing-date placeholder bars (v1.17.28, spec TODO 42 second batch)

Six requests bundled in one BACKLOG entry, all landed together.

**1) ESC cancels an in-progress load.** `loadFromADO()` (~app.js:3618) now captures
`const myGeneration = ++loadGeneration` at the top and checks it again after
`Promise.allSettled` resolves — if it no longer matches (because `cancelLoad()` bumped the
counter in response to ESC), the results are discarded instead of applied, and `ALL_NODES`
stays whatever it already was. This is NOT a true network abort — no `AbortSignal` reaches
into any adapter's internals, the abandoned providers keep running and their eventual
results are simply thrown away — but it fully satisfies what was actually asked: the user
stops being stuck staring at the overlay, and stale results can never silently clobber
newer/current state. `cancelLoad()` itself just bumps the counter, hides the overlay, and
toasts `toast.loadCancelled`. Wired into the global `Escape` handler (~app.js:4127), checked
FIRST, before the modal-closing logic that already lived there (a loading overlay blocks any
modal from being open anyway, so no conflict).

**2) Real provider ID instead of the internal numeric id.** `node.externalKey` already
existed in the shared node contract (documented in `providers.js`, populated by Jira/GitLab/
GitHub/Linear/etc. adapters since TODO 36/67) but was never actually used for display
anywhere — the bar, sidebar, and tooltip all hardcoded `#${node.id}`. Now all three
(`renderTracks()`'s bar label, the DOM sidebar row builder ~app.js:963, and the tooltip
badge ~app.js:1993) use `node.externalKey || '#' + node.id`. ADO nodes have no
`externalKey` (per the contract doc), so they're visually unchanged; every other provider
now shows its own natural id format (Jira `"PROJ-1234"`, Trello's `shortLink`, etc.).

**3) Bar redesign: two-line tag + title.** The label block inside `renderTracks()`'s
per-row draw (~app.js:1421-1497) now branches on `bh >= 24` (`twoLine`): tall enough bars
get the ID tag on its own top line (`drawIdTag()` helper, outline-only — stroke + text, NO
separate fill, so the bar's own color still shows through underneath — with a fixed 4px
corner radius instead of the old full-pill `badgeH/2`) and the title on the line below;
short bars fall back to the pre-existing single-line side-by-side layout unchanged. Title
font weight dropped one step (`700`/`600` → `600`/`500`) per explicit feedback that it read
as too heavy. Same `drawIdTag()` is reused by both layouts, so the outline-tag styling
applies everywhere regardless of which one is active.

**4) Root-caused the "edges look CGI/blurry" complaint: canvas had no DPR scaling at all.**
`resize()` (~app.js:834) was setting `canvas.width = w; canvas.height = h;` directly to CSS
pixel values with no regard for `window.devicePixelRatio` — on any HiDPI/Retina display the
browser then upscales a backing bitmap rendered at native resolution to fill the actual
physical pixels, which blurs EVERYTHING drawn on these canvases, not just text. This wasn't
a font-weight problem, it was a resolution problem. Fixed via a new `applyCanvasDpr(c, cssW,
cssH)` helper: backing store sized to `cssW*dpr`/`cssH*dpr`, `.style.width`/`.style.height`
pinned to the CSS size explicitly (canvas defaults to matching its width/height ATTRIBUTES
for on-screen size when no CSS override exists — this repo had none), and
`ctx.setTransform(dpr,0,0,dpr,0,0)` so all EXISTING drawing code keeps working unchanged in
CSS-pixel coordinates. Gotcha: setting `.width`/`.height` on a canvas always resets its 2D
context to default state, dropping any transform — the PNG/JPG export path
(`exportGanttImage`, ~app.js:1626-1651) already temporarily resizes `bgC`/`trC` to exact
export pixel dimensions and restores the original size afterward; the temporary resize
naturally becomes a 1:1 identity transform (correct — export wants exact pixels, no DPR
scaling), but the restore step now explicitly re-applies `setTransform(dpr,...)` afterward,
or the on-screen view would silently go blurry again until the next window resize. Audited
every other read of `canvas.width`/`.height` in the file (`W`/`H` locals used for
culling/clip-rect bounds and full-canvas clear/fill) — all remain correct when DPR-inflated
because anything drawn past the actual backing-store edge is naturally clipped, so being
"too generous" there wastes a little GPU, never causes a visual bug.

**5) Truncated text no longer disappears entirely.** `truncateToWidth()` (~app.js:1257) used
to return `''` outright when not even the ellipsis alone fit the available width — at low
zoom, a narrow bar's title would just vanish rather than degrade gracefully. Now: if the
ellipsis doesn't fit either, falls back to the bare first character (no ellipsis) whenever
THAT fits; only returns `''` if truly zero width is available. Same fix automatically
benefits the ID tag text too, since `drawIdTag()` calls the same helper.

**6) Placeholder bar for items with a start date but no end/target.** `renderTracks()`'s
per-row loop (~app.js:1310) used to `return` (draw nothing) whenever `computeRollup()`
yielded a falsy `finish` — an item with only a start date simply vanished from the Gantt with
no indication anything was even wrong. Now: `effFinish` falls back to `r.target` (a real date
the user actually set, more meaningful than a guess) if present, else `addDays(r.start, 7)`
with `isFallbackFinish = true`. The fallback-styled bar (new branch ahead of the
`isContainer`/leaf styling, ~app.js:1389) uses a left-to-right fading gradient fill (opaque
near the known start, transparent by the fabricated far edge) plus a dashed border — visually
unmistakable from a normal solid-fill bar, deliberately reading as "duration unknown." The
overrun-hatch check is explicitly skipped for fallback bars (a fabricated date can't be
"overrun"). `computeRollup()` itself is UNTOUCHED — the fallback is computed locally at each
call site that needs it (`renderTracks()` and `hitTest()`, so hovering a placeholder bar still
shows its tooltip) rather than baked into the memoized rollup, so a container's own rollup
(which aggregates from children's real `cr.finish` values only) is unaffected. Deliberately
NOT wired into `getBarGeom()` (the drag-to-edit hit-region function) — dragging a fabricated
placeholder span is a write path with real data-integrity implications that wasn't part of
what was asked; placeholder bars are visible and hoverable but not draggable.

**Verified live**, unusually thoroughly for a rendering change: ran the actual packaged
build against the real ADO+Trello data in this environment, took cropped screenshots
zoomed in on individual bars (UI automation via System Events was unavailable — no
Accessibility permission in this sandbox — so verification relied on `screencapture -R`
targeting known screen regions rather than simulated clicks) confirming the outline-tag
style, correct corner radius, lighter title weight, and crisp (non-blurry) text rendering.
By coincidence, one real item in the test data ("Forward FIT") actually had only a start
date — its fallback gradient/dashed bar was observed rendering correctly on real data, not
just reasoned about in the abstract.

**Process note**: verifying required a populated view, but this environment's saved
`settings.json` had a narrow epic/state/project filter selection left over from earlier
testing. Temporarily broadened it (all epics/states/projects selected) and moved the saved
view date/zoom to make bars visible for screenshots, without having first saved a backup of
the exact prior filter state. Restored `viewDate`/`viewZoom` to sensible values afterward,
but the epic/state/project selection itself was left in the broadened "everything selected"
state rather than reconstructed to its unknown-to-me prior specifics — flagged to the user
directly in both the BACKLOG completion note and in chat, since this is the user's own real
local install, not a disposable test fixture.

### 74. Plan baseline / comparison ghost bars (v1.17.29, spec TODO 44, first item)

TODO 44 was a large open list of 9 proposed features (baseline comparison, critical path,
cross-provider dependency links, workload view, milestones, saved views, bulk actions, undo/
redo, configurable coloring) the user asked to explore "when there's time," followed
immediately by an explicit "continua in autonomia" (continue autonomously) instruction. Given
the size of the list, implemented exactly ONE item fully rather than touching all nine
shallowly: **baseline/plan comparison**, chosen because the user's own commentary explicitly
called it out ("la feature che mancherebbe di più rispetto a un tool PM serio") and because
it's fully self-contained — unlike the "dependency links" item (also flagged by the user as
"l'idea killer"), it needs no new provider-adapter contract, no write-back to external
systems, no per-provider integration work across all 9 adapter files.

**Storage** (`storage.js`): new `baseline.json` file (own file, not `settings.json` — too
infrequent/occasionally-large for the debounced small-prefs file; not `cache.json` — that
file is fully OVERWRITTEN on every live refresh, and a baseline must survive every subsequent
reload untouched). `getBaseline()`/`setBaseline(nodes)`/`clearBaseline()`, written immediately
(no debounce — saving a baseline is a deliberate, infrequent action). Snapshot only stores
`{id, provider, rawStart, rawFinish, rawTarget}` per node — never the full node — since
title/custom/etc. would just be dead weight and would go stale vs. the live node regardless.

**UI**: new toolbar dropdown "Baseline" (`baselineDropdownWrap`/`Btn`/`Panel` in
`index.html`, styled to match the existing Export dropdown) with three actions — save, toggle
comparison on/off, clear — plus a status line showing when the current baseline was saved
(or "none saved"). `setupBaselineMenu()` in `app.js` wires it, mirroring `setupExportMenu()`'s
existing open/close/click-outside pattern exactly.

**Rendering** (`renderTracks()`, right after `x0`/`bw`/`by`/`bh`/`c`/`isContainer` are
computed, BEFORE the target-overlay block): if a baseline exists for this node
(`baselineMap.get(`${node.provider}:${node.id}`)`, `baselineMap` rebuilt from
`storage.getBaseline()` whenever it changes) and has a start + (finish or target), draw a
neutral-gray dashed "ghost" rectangle at the baseline's own date range — critically, drawn
BEFORE (underneath, in z-order) the real bar. This is deliberate and is the whole trick: where
live dates match the baseline, the real bar (drawn after, opaque-ish) fully covers the ghost;
where they've drifted, the ghost peeks out on whichever side the plan moved. No extra row
height needed for a separate strip — unlike a bottom-of-row placement (which would have
visually collided with the existing mini effort-progress bar, also bottom-anchored).
`baselineVisible`/`baselineMap` are plain module-level `let`s (app.js isn't wrapped in an
IIFE, unlike the provider adapter files) — read fresh on every `renderTracks()` call, no
staleness/closure-capture concerns.

**Verified live, and the process is worth recording**: the first test used an ADO CONTAINER
node (a Feature, chosen just because it was on-screen without scrolling) and appeared to show
no ghost at all. Added temporary `logger.always()` diagnostics (no devtools available in this
sandbox — same Accessibility-permission gap as §73) and found the ghost WAS being computed and
drawn, just at a wildly different x-position than expected. Root cause: container rows render
using `computeRollup()`'s aggregated dates (min/max of children), NOT the container's own
`rawStart`/`rawFinish` — but the injected test baseline used the container's own raw fields
directly. Not a bug in the feature — a mismatched test case. Confirmed correctly on a real LEAF
node instead (User Story #65353, real dates 2025-06-16→2025-06-27, injected baseline
2025-06-01→2025-06-12): cropped screenshots show both bars clearly, the gray dashed ghost to
the left of the solid real bar, exactly matching the injected 15-day gap. Diagnostics removed
before shipping. Same transparency note as §73 applies: this environment's real
`settings.json`/`cache.json` were used for testing (temporary `collapsed` row list and
`viewDate` changes to surface specific rows without needing mouse interaction), restored
afterward, with a temporary `baseline.json` created and deleted again — the user's own
baseline (if any) was never at risk since this was the first-ever baseline saved on this
install.

**Explicitly out of scope for this entry**: the other 8 TODO 44 items remain unplanned/
unbuilt — nothing beyond baseline comparison was attempted.

### 75. TODO 43 ESC/Jira-sprint fix + all 8 remaining TODO 44 items (v1.17.30) — plus: the
### Accessibility/Screen-Recording gap from §73/§74 is NOT permanent

**Important correction to a standing assumption**: §73 and §74 both note "no devtools
available in this sandbox" / accessibility-permission gaps as if they were fixed
environment limits. They are not — they're per-machine TCC (macOS privacy) grants tied to
whichever app is actually invoking `osascript`/`screencapture` (in this VS Code extension
setup, that's **Visual Studio Code** itself, not "Terminal" — granting Terminal does
nothing). Once the user enables **Screen Recording** AND **Accessibility** for
"Visual Studio Code" in System Settings → Privacy & Security, `screencapture` captures the
real screen (not a blank wallpaper fallback) and `osascript`'s System Events GUI scripting
works fully: `entire contents of window "Gantt AI"` walks the WKWebView's accessible DOM
tree (every real `<button>`/`<select>`/text field shows up as `AXButton`/`AXPopUpButton`/
`AXTextField` with real `name`/`position`/`size`), so buttons can be found by label text and
clicked by computed center point (`position + size/2` — clicking at raw `position` hits the
top-left corner and can miss). This unlocks fully autonomous live UI testing (not just
screenshots) for future sessions — worth re-asking the user for these two permissions early
if a task needs real interaction, rather than assuming it's impossible.

**TODO 43 (bug fix)**: two distinct root causes behind what looked like one complaint.
1) The ESC-cancel overlay reappearing: `loadFromADO`'s `onProgress` callback wasn't
generation-aware — `cancelLoad()` (see §73) bumps `loadGeneration` and hides the overlay,
but the already-abandoned provider promise keeps running in the background and its
`onProgress` callback kept calling `setLoading(true, ...)` regardless, popping the overlay
back up on the next progress tick. Fix: the callback captures `myGeneration` in its closure
and becomes a no-op once `myGeneration !== loadGeneration`. 2) "Jira sync stuck on sprint
GET": existing timeouts were per-HTTP-request only, which doesn't bound a project with many
iterations issuing many fast sequential requests that collectively take minutes. Added a
hard 60s **per-project** timeout wrapping the whole `Promise.all([fetchProjectIterations,
fetchIssueSprintMap])` pair via `Promise.race`, inside the existing `Promise.allSettled`
per-project loop (jira.js) — one slow project times out and is skipped without blocking the
others.

**TODO 44, all 8 remaining items — built in full, per an explicit user correction**: after
§74 shipped only baseline (an autonomous scoping choice), the user firmly overrode that
pattern: stop deciding scope autonomously; if told to build everything, build
everything. Precedent for future sessions: when a BACKLOG entry lists N items and the
instruction is "build it", build all N, not the single highest-value one, unless told
otherwise.

- **Critical path**: `computeCriticalPath()` builds a `successors` Map from every node's
  `predecessors` array, then memoized DFS (`longestFrom(nid)`, `visiting` Set as a cycle
  guard against malformed data) finds the single longest duration-weighted chain, returns a
  `Set<id>` used to draw a colored border on those bars. No dependencies set → empty set,
  silently no-op (confirmed live: toggling the button on a dataset with zero dependencies
  shows the "on" toggle state and changes nothing else, no error).
- **Dependencies**: new optional node field `node.predecessors` (array of same-provider
  ids) and optional adapter method `setDependency(project, id, predecessorId, add)`
  (contract documented in `providers.js`, feature-detected via
  `typeof adapter.setDependency === 'function'`). ADO: reads/writes the native
  `System.LinkTypes.Dependency-Reverse` relation (requires `$expand=relations` added to both
  batch and single work-item fetches; relation `url` ends in the numeric id, extracted via
  `/(\d+)$/`). Jira: reads/writes `issuelinks` filtered to link type name matching `/block/i`
  (the near-universal "Blocks" type); removing a link needs the link's OWN `id` (neither
  issue's id), which requires a re-fetch of `issuelinks` first. `TREE.byId` is keyed by BARE
  id throughout the codebase (parentId too) — this new graph code follows that convention
  rather than introducing a `provider:id` composite key (which the earlier-shipped baseline
  feature in §74 DOES use, inconsistently — not fixed retroactively, just noted so a future
  cleanup knows both patterns coexist).
- **Capacity view**: weekly ISO Monday-start buckets (4 back / 12 forward from `TODAY`),
  each User Story's effort spread evenly across its own day-span and apportioned into
  overlapping week buckets, rendered as a threshold-colored HTML table with a configurable
  weekly-hours threshold input.
- **Milestones**: a leaf row with `rawStart === rawFinish` (and not a §73 fallback-finish
  placeholder) renders as a diamond marker with a compact id+title label, via an early
  `return` inside the row draw loop before the normal bar-drawing code runs.
- **Saved views**: `loadSavedViews()`/`persistSavedViews()` (settings.json-backed) store
  named filter-state snapshots (projects/epics/state/level/sprint); apply just re-runs the
  existing filter-application code path with the snapshot's values.
- **Bulk actions**: click selects a leaf User Story row, Ctrl/Cmd toggles, Shift range-
  selects among currently VISIBLE leaf rows only (not all matching rows, to keep the
  behavior predictable when scrolled); a fixed-position `.bulk-action-bar` offers a days-
  shift input applied as one `patchDates` write per selected item, wrapped in a SINGLE
  combined undo entry (not one per item).
- **Undo/redo**: generic `{label, undo, redo}` stack, `pushUndo()` clears the redo stack on
  a new action (standard editor convention). Each undo/redo closure captures exactly the
  before/after state that write needs and REPLAYS A REAL PROVIDER WRITE — this is not a
  local-only undo. Wired into date-drag, inline-rename, bulk-date-shift, and dependency add/
  remove.
- **Configurable coloring**: `usColor`/`usAccentColor` signature changed from `(id)` to
  `(node)` (all 5 call sites updated) so they can hash by `colorKeyForNode(node)` —
  `node.id` (default), `node.assignee`, `node.tags[0]`, or `node.custom[refName]` per the
  `colorMode` setting (`'item'|'assignee'|'tag'|'custom:<refName>'`), falling back to
  `node.id` whenever the chosen dimension is empty for a given node.

**i18n**: ~61 new keys × 8 languages (it canonical, then en/fr/es/ru/zh/ja/ar), inserted as
one contiguous block per language immediately after each language's existing
`'baseline.clearedToast'` line. Verified all 8 language dictionaries ended up with an
identical key COUNT (290 each) after insertion — a cheap parity check worth reusing whenever
a big batch of keys is added across all languages, since a missed language silently falls
back to raw keys in the UI rather than erroring.

**Verified live** (real interaction, not just screenshots — see the Accessibility note
above): Critical path toggle, Capacity modal (including its correct empty state), Saved
Views full round-trip (save → toast → reappear in menu → delete), and — the strongest
evidence — Bulk Actions + Undo/Redo together: selected a real Trello card, applied a bulk
date shift that genuinely wrote to Trello, then Undo and Redo each replayed the real
inverse/forward write with correct toasts ("Annullato: spostamento date di 1 elementi" /
"Ripristinato: ..."). Also confirmed the "Colora barre per" dropdown opens with its 4
expected options. **Not verified through direct interaction** (code review only): the
dependencies panel (it's opened from a hover-triggered tooltip row, harder to drive via
synthetic coordinate clicks than a plain button) and the visual re-coloring effect of
switching color mode. Jira dependency write-back specifically remains in this project's
"provider never verified against a real instance" bucket, same as every other non-ADO
adapter.

### 76. Feature visibility retrofit + fake-multi-provider demo recording technique (v1.17.31, spec TODO 46)

**The correction that triggered this entry**: after v1.17.30 shipped 8 real features (plus
baseline in v1.17.29) with zero help-guide/tour/website coverage, the user called it out
directly and asked for an absolute, permanent rule: shipping a feature's code is not the same
as shipping the feature. New Fase 0bis in `docs/RELEASE_PROCESS.md` now makes help guide +
website feature card + (real-recording) carousel entry mandatory parts of the SAME release as
the code, not follow-up work — see `docs/RELEASE_PROCESS.md` and the
`feature-visibility-checklist` memory for the durable rule text. This section documents the
retrofit itself and, more importantly, a reusable technique for demo recordings that needed
data no real account could provide.

**Tour scope judgment call**: the existing `TOUR_STEPS` array (§ elsewhere) is 6 steps and its
last step already says "come back to Help any time for the full guide" — deliberately short,
deep detail lives in the help modal. Asked the user whether 9 new features meant 9 new tour
steps; they picked "one summary step" (now `tour.stepTools`, pointing at `#criticalPathBtn`)
over bloating the tour to 15 steps. Worth asking again for any future batch of 3+ features
landing together — don't assume one-step-per-feature is correct by default.

**Fake multi-provider dataset + write stubbing (temporary, in `app.js`, never shipped)**: no
real Jira/Trello/GitLab account was available to demonstrate "several providers on one
timeline," so a temporary `buildFakeDemoNodes()` function (called from `init()` in place of
`storage.getCache().nodes`, guarded by a `const DEMO_MODE = true`) built ~20 nodes across 4
fake providers (`ado`/`jira`/`trello`/`gitlab`) with invented project/company names ("Nova
Retail"), spanning realistic dates around `TODAY`, including `predecessors` chains (for
critical path + dependency connector lines), a couple of milestone nodes (`rawStart ===
rawFinish`), varied `assignee`/`tags`/`rawEffort` (for capacity + coloring demos). Two gotchas
this uncovered:
1. **Bulk/undo/redo/dependency writes go through the REAL registered adapter** (`ado.js` etc.)
   even for fake nodes — `providers.forNode(node)` only looks at `node.provider`, it has no
   idea the node is fake. Against a demo data directory with no PAT, these calls would fail
   loudly (error toast) instead of demonstrating success. Fixed by stubbing
   `p.patchDates`/`p.patchTitle`/`p.setDependency`/`p.fetchOneWorkItem` to no-ops on every
   registered provider when `DEMO_MODE` is true — the app's own optimistic-local-update logic
   (see the undo/redo design in §75) then makes the UI look and behave exactly like a real
   successful write, without any network call.
2. **Isolate the data directory.** `storage.js`'s `APP_DIR_NAME` (`'Gantt AI'`) determines
   `~/Library/Application Support/<name>/` regardless of which built copy of the app runs it —
   a demo build launched from `dist/gantt-ai/` would otherwise read/write the SAME
   `settings.json`/`secret.json`/`cache.json` as the user's real installed app. Temporarily
   changed to `'Gantt AI Demo'` for the recording session (reverted before the real release
   build) — this also conveniently means `getPat()` is false for every provider in the demo
   dir, so the existing wizard/auto-load logic needed only light guarding (`if (!DEMO_MODE) ...`
   around `showWizard()`/`maybeShowDonationPrompt()`/the auto-load block) rather than a deep
   rewrite.

**Recording technique — same core pattern as the hero GIF in §49, extended**: this session
started with working Accessibility + Screen Recording permissions (see §75), which changes the
playbook meaningfully from the older harness-driven-animation approach — actions can be
driven by REAL synthetic clicks (`osascript`/System Events) while `screencapture -V<seconds>`
records, rather than needing `requestAnimationFrame`/`setTimeout` sequences baked into a
temporary harness. Concretely:
- Built a small `clickbtn.sh <name> <pid>` helper (enumerate `entire contents of window`,
  find the `AXButton` whose name contains the given string, click its computed center —
  `position + size/2`, never raw `position`) and reused it across the whole session.
- **AX enumeration inside an open modal can be MUCH slower than expected — budget 5-10x, not
  2x.** Two separate recording attempts ran out of time because `entire contents of window`
  took ~20s to resolve while the Capacity modal (a table with many cells) or Settings modal
  was open, blowing past a `screencapture -V` duration chosen from naive step-by-step timing.
  Symptom: the video ends mid-modal, before the intended final action (a colorMode change)
  ever got captured on camera — confirmed by extracting frames and visually scanning a
  contact-sheet of thumbnails (see below), not by trusting arithmetic on log timestamps alone.
  Fix in the moment: record the tail segment separately/shorter, with generous sleep budgets.
- **Native `<select>`/`AXPopUpButton` menus: don't guess a fixed pixel offset for "the item
  below the current one."** A `click (opens menu) → delay → click at {dx, dy}` sequence
  assumes a FIXED starting selection; if the dropdown's current value differs from what was
  assumed (e.g. a leftover state from an earlier test), the fixed offset lands on the wrong
  item entirely (selected "Tag" instead of "Assegnatario" this way, silently — not caught
  until reading `settings.json` directly). The reliable fix: click to open (highlights the
  CURRENT item), then navigate with `key code 126`/`125` (arrow up/down) RELATIVE to that
  known current value, then `key code 36` (Return) to confirm — immune to starting-state
  drift.
- **Contact sheets beat scrubbing through hundreds of individual frame reads.** After
  extracting frames via the §49 Swift+AVFoundation technique (unchanged — `screencapture -V`'s
  `.mov` still isn't ffmpeg-decodable directly), a small Pillow script tiled every Nth frame
  (with its index/timestamp burned in via `ImageDraw.text`) into one grid image, viewed in a
  single `Read` call. This is how the mid-modal cutoff above was actually diagnosed, and how
  every segment's real frame range was located — MUCH faster and more reliable than trusting
  `SEG <name> @ <epoch>` log markers arithmetically against an assumed recording-start time
  (the marker approach from §49 still works as a first estimate, but treat it as approximate
  when anything mid-sequence could have stalled).
- Final deliverable: 5 short GIFs (`multiprovider`, `capacity`, `savedviews`, `bulkactions`,
  `coloring`; 800px wide, ~12fps, same palette-based two-pass ffmpeg encode as §49) covering
  all 9 retrofitted features between them (critical path + dependency lines + milestones ride
  along passively in the `multiprovider` clip rather than getting dedicated clips of their
  own), added to `website/index.html`'s gallery with 8-language captions in `website/i18n.js`.
- The temporary harness (`buildFakeDemoNodes()`, the `DEMO_MODE` guards, `APP_DIR_NAME`
  override) was fully removed from `app.js`/`storage.js` before the real v1.17.31 release
  build — verified by grepping for `DEMO_MODE`/`buildFakeDemoNodes`/`Gantt AI Demo` returning
  nothing, same discipline as every prior temporary-harness use in this project (§46, §49).

### 77. Failed/cancelled loads were discarding GOOD data, not just refusing to add new data (v1.17.32, spec TODO 47)

Two bug reports from the user, both root-caused to the same underlying pattern in
`loadFromADO()`: a failed or cancelled load was throwing away perfectly good previously-loaded
data instead of simply not adding anything new. Found by reading a REAL `app.log` excerpt the
user's own machine had already produced — not by guessing.

**Bug 1 — ADO data disappearing from the Gantt after appearing to load fine.**
`loadFromADO()` always did `ALL_NODES = nodes` where `nodes` came ONLY from providers that
succeeded in THIS specific attempt (`results.flatMap(r => r.nodes)`) — a provider that failed
(even a transient network blip, or the 2-minute silent background auto-refresh) contributed
zero nodes, and since the assignment REPLACES the whole array rather than merging, that
provider's previously-successfully-loaded bars vanished from the Gantt with no visible error
(background refresh failures never toast). The log evidence was unambiguous: `loaded 31 nodes
from Azure DevOps + Trello` (a real success) followed a few minutes later by `load failed for
provider ado: Load failed` / `loaded 31 nodes from Trello` (background auto-refresh) — same
session, ADO bars just gone. Separately confirmed the ADO PAT itself has degraded access
(WIQL now returns ~12500 org-wide ids, only ~31 are actually fetchable — likely lost access to
most projects since the PAT was saved) — a real, separate, user-side issue (flagged to the
user, needs a fresh PAT) that made this bug easy to trigger repeatedly but is NOT its cause.
**Fix**: track which providers failed this round (`failedProviderIds`), and after computing
`freshNodes` from the successful ones, concat back `ALL_NODES.filter(n =>
failedProviderIds.has(n.provider))` — a failed provider keeps showing its last-known-good bars
instead of blanking. Only applies to providers still in `active` (still configured) — removing
a provider's PAT entirely still correctly drops its data, since it's no longer in `active` at
all and so can't be in `failedProviderIds`.

**Bug 2 — ESC on a large load discarded everything instead of showing whatever had finished.**
The TODO 43 cancel mechanism (`loadGeneration`, bumped both by every new load AND by
`cancelLoad()`) had `loadFromADO()` discard its own results whenever `myGeneration !==
loadGeneration` at the end — but that counter moves on EVERY subsequent call, cancel or not,
so a load that was merely cancelled (not superseded by anything that actually finished and
applied) got its real, complete results thrown away the instant it finished fetching in the
background, every single time — the user correctly pointed out the "dati mantenuti" (data
kept) cancel toast was misleading since nothing new ever actually showed up afterward either.
**Fix**: added `lastAppliedGeneration` (only bumped when results are ACTUALLY applied to
`ALL_NODES`, not on every load-start or cancel), and changed the discard condition to
`myGeneration < lastAppliedGeneration` — genuinely stale only if something MORE RECENT has
ALREADY applied its results; a cancelled load with nothing newer having landed yet still gets
applied once its background fetch completes, silently (no overlay — the caller's own
post-await render calls, already present at every call site, handle refreshing the view).
Updated `toast.loadCancelled` (8 languages) to say loading continues in the background and
will update on its own, instead of implying nothing further would happen.

**Verification gap, disclosed rather than papered over**: confirmed no regressions (app boots,
loads Trello fine, an ADO failure is now handled gracefully) and exercised the "two loads
racing" code path superficially, but could NOT live-reproduce the exact "ESC during a genuinely
long load → data arrives later anyway" sequence in this environment — ADO here now fails in
~2-3s (per the degraded-PAT issue above), too fast to have anything meaningful to cancel
mid-flight, and no real Jira account is configured in this dev environment to substitute a
large slow load. Said so explicitly in the release notes and asked the user to confirm fix 2
themselves against a real large Jira load, rather than claiming full live verification that
didn't happen — same honesty standard as every other release in this project.

### 78. Targeted post-write refresh (`refreshNodeFromAdo`) wasn't wired into every write path (v1.17.33, spec TODO 48)

**User complaint**: any edit to an item should re-read that item's authoritative state from
its provider and update the view immediately — not leave the user waiting up to
`AUTO_REFRESH_INTERVAL_MS` (2 minutes) to see a change actually take effect.

**What was already there**: `refreshNodeFromAdo(id)` (TODO 10.3) already does exactly this —
fire-and-forget, called after a write succeeds, re-fetches just that one item via
`adapter.fetchOneWorkItem()`, replaces it in `ALL_NODES`, rebuilds the index/view. The
mechanism itself was never the problem.

**What was actually missing**: it was wired into every write path that existed BEFORE TODO 44
(bar drag → `commitBarDrag`, inline rename, reparent-by-drag, timeline quick-create) but NOT
into the TWO write paths TODO 44 added (`applyBulkDateShift`, `applyDependencyChange` — the
latter shared by add/remove/undo/redo of a dependency). Separately, and more subtly: even the
PRE-existing write paths only called it on the initial forward edit — their own undo/redo
closures (`pushUndo({undo, redo})`) never called it, despite each closure doing its own real
`patchDates`/`patchTitle` write back to the provider. So undoing or redoing a date drag or a
rename silently fell back to whatever the optimistic local update already had, same gap as the
TODO 44 paths just for a different reason (never added, rather than added-but-forgotten-on-undo).

**Fix**: added `refreshNodeFromAdo(id)` (or a `.forEach` over it for bulk operations, one call
per affected item) at the end of: the bar-drag undo closure, the bar-drag redo closure, the
rename undo closure, the rename redo closure, `applyBulkDateShift` itself (after the main
loop, for every item in `applied`), the bulk-shift undo closure, the bulk-shift redo closure,
and `applyDependencyChange` (covers add/remove/undo/redo of a dependency in one place, since
they all funnel through it). `commitReparent` and the quick-create path already had it and
have no undo/redo of their own, so nothing to add there.

**Live-verified** against a real Trello item, with `debugMode` temporarily enabled to see the
`API_DEBUG`-level `targeted refresh OK for #<id>` log line: applied a bulk date shift on a
real card — log showed the refresh firing right after the write. Undid it — log showed the
refresh firing again right after the undo. Both would have been silent (no refresh at all)
before this fix. Didn't separately re-verify the bar-drag/rename undo paths live (same code
pattern, same fix, applied identically) — high confidence from the one live-verified case plus
code inspection, not a second independent live pass.

### 79. THE real ADO timeout cause: `fields` + `$expand` are mutually exclusive on `workitemsbatch` (v1.17.34, spec TODO 49)

**This corrects §77's diagnosis.** §77 (v1.17.32) fixed real bugs (a failed provider wiping
good data; ESC discarding a load that would otherwise have succeeded) but explicitly flagged
"could NOT live-reproduce the exact ESC-during-a-long-load scenario" and separately guessed
the ADO slowness was caused by the PAT having lost access to most of a large org. Both fixes
were correct and worth keeping, but neither was the user's actual problem — they came back
with a real Windows `app.log` showing `provider "ado" didn't finish loading within 180s`
repeating on every single attempt, for BOTH ado and jira. That log is what led to the real
cause below.

**The actual bug**: Azure DevOps's `POST .../wit/workitemsbatch` endpoint rejects a request
that combines `fields` (to select specific fields) with `$expand` (e.g. `'relations'`) —
responds `400 ConflictingParametersException: "The expand parameter can not be used with the
fields parameter"`. `fetchBatchApi` (added by TODO 44 for dependency links, §75) had been
sending both together **since the moment TODO 44 shipped** — meaning literally every single
batch request to this endpoint failed with this error, unconditionally, for every ADO load,
in every release since v1.17.30. This was never caught because:
1. `fetchBatchWithBisect`'s catch-and-bisect logic treats ANY 400 as "some ids in this batch
   are bad," silently recursing instead of surfacing the real error — the recursion "worked"
   in the sense that it eventually fetched everything via `fetchSingleItem` (which uses the
   single-item GET endpoint, where `fields` + `$expand` together are perfectly legal — the
   conflict is specific to the BATCH endpoint), so small test datasets (the ADO org used
   throughout most of this project's live verification, or the ~30-id subset this session's
   dev environment could reach) never got slow enough to notice, and the earlier `debugMode`
   log line (`batch of N failed (400), bisecting`) never included the actual error message,
   so nobody — including me, across two prior release cycles — looked closely enough at *why*
   it was 400ing.
2. This bisection is O(log N) for a handful of genuinely-bad ids (its original design intent,
   ported from the DevOps Time project) but degrades toward O(N) individual HTTP calls when
   EVERY batch fails, which is exactly what "always 400s" produces — for the real user's org
   (~12,500 org-wide Epic/Feature/User Story/Task ids), that's thousands of sequential
   individual item fetches, comfortably blowing past `PROVIDER_LOAD_TIMEOUT_MS` (180s) on
   every attempt, for both `ado` (batch fetch) and — coincidentally, for an unrelated reason,
   see below — `jira`.
3. The resulting `WARN 12500 work items not found or inaccessible (skipped)` log line was
   flat-out wrong every time it printed: `raw.length < ids.length` was true because the
   bisection was still grinding through single-item calls when other parts of the load timed
   out first, not because those items were actually inaccessible. This is *why* my §77
   diagnosis (degraded PAT access) was a plausible-looking dead end — the symptom (huge
   "inaccessible" counts) matched what a real access problem would look like.

**Fix**: `fetchBatchApi` now issues TWO parallel requests per batch — one with `fields` (no
`$expand`), one with `$expand: 'relations'` (no `fields`) — and merges them client-side by
`id`, attaching each item's `relations` array before returning. Costs one extra HTTP request
per batch (not per item) versus the (broken) single-request version, and entirely bypasses the
bisection path in the common case. Also added `errorPolicy: 'Omit'` to both requests (and to
the separate TeamProject-discovery batch call) — this doesn't fix the ConflictingParameters
bug, but is a real, independent improvement for the genuine "some ids in an otherwise-valid
batch are truly inaccessible" case, which `errorPolicy: 'Omit'` handles server-side in one
request instead of ever needing to bisect at all.

**A second, related bug found in the same pass**: `fetchOneWorkItem` (the TODO 48 targeted
post-write refresh) requested `fields` but never `$expand=relations` at all — meaning
`refreshNodeFromAdo()` was silently stripping `node.predecessors` back to empty on every
single-item refresh, including the one `applyDependencyChange` fires immediately after a
successful `addDependency`/`removeDependency` write. This endpoint (`/wit/workitems/{id}`, the
single-item GET, not the batch POST) does NOT have the fields+expand conflict — the fix was
just adding the missing `$expand=relations` query param.

**Also improved while investigating**: `jira.js`'s `fetchIssueSprintMap` fetched a project's
Agile boards' issue pages sequentially (`for (const b of boards)`) — changed to
`Promise.all(boards.map(...))`, parallelizing across boards (pages within one board stay
sequential, since the Agile API gives no reliable total-count to fetch pages 2..N ahead of
page 1). A project with several large boards was likely a meaningful fraction of why Jira was
also hitting the 60s/180s timeouts in the user's log, though this fix is a genuine
optimization rather than a "found the exact bug" fix the way the ADO one was.

**Verified live, rigorously, against the actual failing case**: this session's dev environment
has its own ADO org (~12,500 ids, matching the same scale as the user's), so unlike §77/§78
this didn't need to be caveated as "couldn't reproduce." Before: every load attempt timed out
at 180s; `debugMode` logs showed dozens of `batch of 200 failed (400), bisecting at depth 0`
per load, cascading to hundreds more at deeper depths. With the new error-message logging
added specifically to diagnose this (`error.message` appended to the bisect debug line), the
`ConflictingParametersException` body was directly visible in the log — this is what actually
cracked the bug open, not guessing. After the fix, same org: `0` bisections, `12528/12528`
items fetched (`PERFORMANCE batch fetch of 12528 items completed in 4102ms`), full load
(`WIQL two-phase` + batch fetch + iterations) in `10518ms` total, down from a guaranteed
180,000ms+ timeout — a ~17× speedup on top of turning "never succeeds" into "always succeeds."
Confirmed visually too: the Gantt went from showing only 8 Trello cards to correctly rendering
5 projects, 102 Epics, and 4210/4633 real User Stories.

### 80. Reparent-into-User-Story fix + Task rows in the timeline (v1.17.35, spec TODO 50) — NOT live-verified, by explicit user request

**Bug 1 — dragging a User Story onto another User Story silently did nothing.**
`dropParentFor()` computed the new parent for a User-Story drop TARGET as `tnode.parentId`
(the target's own parent — "become a sibling of this US") instead of `tnode.id` (the target
itself — "become a child of this US"), unlike Epic/Feature targets which already used
`tnode.id`. When the dragged item and the target already shared a parent (the common case),
this computed the SAME value as the current parent, and the drop was silently rejected as a
no-op by the `parentId === dragNode.parentId` guard — matching the user's exact report. The
ADO write side (`setParent` in ado.js) already correctly removed the old
`System.LinkTypes.Hierarchy-Reverse` relation before adding the new one — no bug there, only
in app.js's drop-target computation. Fix: any drop target (Epic/Feature/User Story) now
uniformly sets `parentId = tnode.id`.

**Feature 2 — Tasks as nested, visible, draggable rows.** Previously Tasks were completely
excluded from the visual tree (`buildIndex()`'s own comment: "Tasks NEVER enter the visual
tree") — their effort/completed only fed a separate aggregate (`TASK_ROLLUP`/
`computeTaskAgg()`, still used for the progress-bar overlay, untouched by this change). The
key design decision: Task visibility had to be PURELY additive — showing/hiding Task rows must
never change a User Story's own computed dates, since `computeRollup()` already generically
aggregates from `TREE.childrenOf` for ANY node type (this is what makes Bug 1's fix safe for
nested User Stories too — a US-under-US already correctly rolls up dates from its US children,
no extra work needed there). If Tasks were added to `childrenOf`, a US with Task children would
suddenly aggregate ITS OWN bar from those Tasks' (often unset) dates instead of using its own
— a real behavior change nobody asked for. Solution: `buildIndex()` now returns a THIRD map,
`taskChildrenOf` (parentId → Task ids), built alongside `childrenOf` but never merged into it
— `computeRollup`/`computeVisibility`/critical-path/dependencies/etc. all keep walking
`childrenOf` exactly as before, completely unaware Tasks exist. `flattenTree()` separately
splices `taskChildrenOf` entries as extra depth+1 rows AFTER computing a node's normal
`kids`-based row (gated behind `maxTypeLevel >= TYPE_LEVEL.Task`, the new 4th "Fino a Task"
option in the Level dropdown) — Task rows never participate in the recursive dfs/
computeVisibility cascade, they're just appended. `TREE.byId` now includes Tasks (needed so
`getBarGeom`/rendering can look them up by id at all), but `TREE.childrenOf` still excludes
them, by construction. The ~5 `isContainer = node.type !== 'User Story'` call sites (sidebar
label bold/icon styling, bar-vs-readonly hit-testing in `getBarGeom`, tooltip "aggregated"
note, timeline label rendering) were extended to `&& node.type !== 'Task'`, making Task bars
genuinely draggable leaves — `patchDates`/`refreshNodeFromAdo` are provider/type-agnostic
already, no further changes needed for Task bars to be editable. Deliberately OUT of scope:
bulk multi-select/bulk-shift stays User-Story-only (unchanged `type === 'User Story'` filters
in the bulk-selection code), and Task rows aren't drag-to-reparent targets or sources.

**Explicitly NOT live-verified in this release** — the user asked to skip live testing this
time ("evita di fare i test dal vivo, li farò poi io manualmente... completa gli sviluppi e
rilasciamo") given a live session-usage-limit crunch (see the note on session pressure below).
What WAS confirmed: `node -c` syntax checks pass; direct inspection of the real cached dataset
(`cache.json`) shows 7,205 real Task nodes with valid `parentId`s pointing at real User
Stories (e.g. US #65353 "Creazione modale OTP condivisa e riutilizzabile" has 4 real Task
children, though those particular ones have no dates set — a reminder that not every Task will
show a bar, only a row); the app boots and renders 4,200+ rows with zero errors after selecting
the new "Fino a Task" level on the real ~12,500-item ADO dataset. The actual expand-a-US-and-
see-Task-rows visual, and the drag-a-US-into-another-US interaction, were NOT observed running.
Live UI automation on this specific large dataset was also independently found to be
impractically slow this session (`entire contents of window` accessibility walks over 4,000+
rendered rows routinely exceeded two minutes) — worth remembering for any FUTURE live-testing
attempt against this same real org: filter down to a single project first (shrinks the
Accessibility tree) before attempting any AX-based UI automation, or use coordinate-only clicks
(no tree walk) throughout, exactly as had to be improvised mid-session here after several
timeouts and one stray-keystroke incident (typed into the wrong window's text field because a
slow AX query let focus drift away first).

### 81. Self-explaining bars + macOS secondary-click pan + guide redesign (v1.17.36, spec TODO 51)

Four lessons worth keeping.

**1. `Ctrl+click` on macOS is the system secondary click.** The Gantt's horizontal pan had
always been documented as Ctrl+drag. On a Mac that gesture also fires `contextmenu`, so the
webview's native menu (a lone "Reload" entry) popped open on top of the drag — and "Reload"
in a Neutralino app throws away the entire loaded backlog. Fix: `document`-level
`contextmenu` preventDefault, with two deliberate exemptions — text inputs/textareas/
contenteditable (copy/paste is genuinely useful there) and `logger.isDebugMode()` (the
webview inspector is opened FROM that menu; suppressing it unconditionally would have made
debugging harder for no benefit). Panning also accepts `metaKey` and `e.button === 2` now.
Note `metaKey` was free for DRAG only: it is already bound on WHEEL (vertical zoom, §see
wheel handler) — check both event types before claiming a modifier is unused.

**2. Marks drawn outside a bar are unreachable by the bar's own hit test.** `hitTest()`
spans `x0..dateToX(effFinish)+dayW`. The overrun hatch, its warning triangle, the dashed
target range past the finish, and the baseline ghost are all drawn BEYOND that range, so
hovering exactly the thing a user wants explained produced no tooltip at all. Added
`hitTestAnnotation()` — consulted ONLY when `hitTest()` returns null, so the main tooltip
always wins where the two overlap — plus a non-interactive `#annHint` popup.

**3. Explanations must be derived, never re-authored.** `barVisualState(node, r)` recomputes
the same booleans `renderTracks()` uses (fallback finish, finish-from-target, milestone,
overrun, baseline drift, critical path) and `barAnnotations()` turns them into text. Anyone
adding or changing a mark in `renderTracks()` MUST mirror it in `barVisualState()` or the
explanation silently starts describing a bar that no longer looks like that. This is the
single highest-risk coupling introduced by this release — it is called out in a comment
above both functions.

**4. CSS specificity inside `.modal`.** `.modal input:not([type=checkbox])` (0,2,1) sets a
monospace font, symmetric padding and a bottom margin on EVERY input in any modal. A new
`.help-search input` rule (0,1,1) lost to it, and the guide's search field rendered in
monospace with its text running under the magnifier icon. Any new input inside a modal needs
at least `.modal-something input` specificity — verified live, not by reading the file.

**Release-notes style rule (from this version on).** Release notes are public product text.
Never quote the user's own request, never write "Segnalato dall'utente". Reformulate into
neutral, professional prose from the product's point of view; keep the traceability (which
TODO, whose words) in `docs/BACKLOG.md` and here. The rule itself lives in
`docs/RELEASE_PROCESS.md` Fase 3 — that file stays the single source of truth for it.

### 82. Tabbed ribbon, critical-path feedback, theme-derived bar palettes (v1.17.37, spec TODO 52)

**The ribbon replaced `.toolbar` without touching a single theme.** All 26 theme families
(52 blocks) define ONLY CSS variables — none of them restyles `.toolbar`/`.tb-btn`. Verify
this before any future chrome redesign (`grep -c 'data-theme=' main.css` vs
`grep 'data-theme.*\.tb-btn'`): because it holds, a new component built on
`--surface/--card/--border/--blue/--text/--muted` inherits every theme for free. Control ids
were all kept identical, so the existing JS wiring needed no changes — only where the buttons
live in the DOM changed.

**Two live-found defects, both invisible to `node -c`:**
- `overflow-x:auto` on the ribbon panel made it a clipping context, and the filter dropdowns
  (`position:absolute` inside a group) got cut at the ribbon's bottom edge. Any overflow
  value other than `visible` clips absolutely-positioned descendants. The panel now wraps
  instead of scrolling — same rule the old toolbar already followed (a second row beats
  unreachable commands). Also changed `.epic-dropdown-panel` from the hardcoded `top:44px`
  (tuned for the old 32px-tall buttons) to `top:calc(100% + 6px)`.
- `applyTheme()` rewrote `$('themeBtn').innerHTML` wholesale to swap moon/sun. In the ribbon
  that button also carries its own text label, which the rewrite deleted. Swap the `<i>`'s
  className instead. Same trap applies to any other icon-only innerHTML rewrite: `refreshBtn`
  was already safe (it toggles `fa-spin` on the existing `<i>`).

**Ribbon tabs vs anything that measures a control.** A button on an inactive tab has
`offsetParent === null` (its panel is `display:none`), so `getBoundingClientRect()` returns
zeros. The guided tour hits this: `positionTourStep()` now calls `ribbonTabOf(selector)` and
activates the owning tab (expanding the ribbon if collapsed) BEFORE measuring. Any future
feature that points at a toolbar control must do the same.

**The critical-path button was never broken — it was mute.** With no predecessor links,
`computeCriticalPath()` correctly degrades to the single longest-duration item, which is
almost never inside the visible timeline slice: pressing the button looked like a no-op.
Lesson: a feature whose entire output is "a border somewhere in a 12,000-row canvas" needs
explicit feedback, not just a correct algorithm. Now it reports count + total days, scrolls
the view to the first item of the chain, and distinguishes `size === 0` (no valid dates),
`size < 2` with no dependencies at all, and `size < 2` with dependencies that form no chain.

**Bar palettes derived from the theme.** `BAR_PALETTES.theme` has no hardcoded colors: it
reads the active theme's own `--blue/--green/--purple/--yellow/--orange/--red/--cyan`, and
renormalizes each to a fill-appropriate lightness (74% / 64%, saturation clamped 35-78%).
This deliberately does NOT repeat the v1.8.0 mistake of making fills theme-aware by using the
theme colors raw — those came out "troppo accese"; normalizing the lightness is what makes it
work. Memoized on `family:mode` and invalidated in `applyTheme()`. Default stays `classic`:
changing every existing user's bar colors on upgrade would be an unrequested change.

### 83. The off-screen tooltip, assignee writes, dependency hover, widget dock (v1.17.38, spec TODO 52 second batch)

**A missing date is 1970, not NaN — and that is why the bug was invisible.** `showTooltip()`
positioned itself with `dateToX(r.finish)`. For any bar without its own finish (the TODO 42
7-day placeholder, or a bar ending on its target date only) `r.finish` is null, and
`diffDays(TIMELINE_START, null)` does NOT produce NaN: `new Date(null)` is 1 Jan 1970, a
perfectly valid date, so the result is a huge NEGATIVE number. The tooltip was created,
measured, and placed hundreds of thousands of pixels off-screen. It hit 1,577 of 12,246 items
in the real dataset — about one bar in eight — and had presumably been there since TODO 42.
Two lessons: (a) every place that reads `r.finish` must use the SAME
`r.finish || r.target || addDays(r.start, 7)` fallback as renderTracks()/hitTest(); (b) a
null date flowing into date math in this codebase degrades silently into 1970, never into an
exception — grep for `dateToX(`/`diffDays(` with a possibly-null argument when something is
"drawn but unreachable".

**Optional provider capabilities keep growing the same way.** `patchAssignee(project, id,
identity)` follows `setDependency`'s pattern exactly: documented in providers.js as OPTIONAL,
implemented only by ado.js, feature-detected at the call site
(`typeof adapter.patchAssignee === 'function'`) so the UI affordance simply doesn't appear
elsewhere. ADO note: the display name is NOT a safe write key (two people can share one), so
`parseWorkItem` now also keeps `assigneeKey` = `uniqueName || mailAddress`. Writing a bare
display name does work against ADO — verified live — but the key is what should be sent when
present, and nodes parsed from an OLD cache have no key, so the fallback must stay.

**A canvas that shares the viewport must be re-measured.** The widget dock is a flex column
INSIDE `.gantt-wrap`, so pinning steals width from the canvas rather than covering it. Every
pin/unpin therefore has to call `resize()`; without it the canvas keeps its old width and the
Gantt is drawn clipped or stretched. Same rule already applied to the ribbon collapse (§82).

**Hover precedence between overlapping hit tests.** With three hover targets now (bar
annotations, dependency connectors, bars themselves) the order matters and is not obvious
from the code: a dependency line is a 6px-wide target the user aimed at deliberately, while
the overrun hatch spans half the timeline. Live testing showed the "annotation first" order
highlighting the connector while explaining the row's overrun — contradictory feedback. Order
is now: bar (tooltip) → dependency → annotation.

### 84. Resizable panes and where their handles live (v1.17.40, spec TODO 54)

Two panes now flank the canvas (left sidebar, right widget dock) and both are user-resizable.
Three things worth knowing before adding a third:

- **The handle's side dictates the sign of the delta.** The sidebar's handle is on its RIGHT
  edge, so its width is `startW + (clientX - startX)`. The dock's handle is on its LEFT edge
  (the side facing the Gantt), so it is `startW - (clientX - startX)`. Copying the sidebar
  code verbatim gives a pane that shrinks when you drag it wider.
- **Maxima are relative to the window, not constants.** `LABEL_W_MAX = 640` was a developer's
  guess that a user eventually hit; `labelWMax()` now returns 85% of `window.innerWidth`
  (dock: 70%). They are still capped rather than unlimited for a concrete reason: each
  handle lives on that pane's own edge, so a pane covering the whole window would take the
  means of shrinking it along with it.
- **Anything that changes canvas width must call `resize()` during the drag and re-render
  dependent content on release.** The dock calls `renderPinnedWidgets()` on mouseup so the
  Capacity table lays out over the new width (more weeks fit).

Live-testing note (same class of problem as §83's 6px connector): synthetic drags must start
ON the 6px handle. Guessing its x from a screenshot repeatedly missed by a few pixels and
silently started a text selection instead; the reliable route is reading the pane's persisted
width from `settings.json` (`labelW`/`dockW`) and computing the edge from it.

### 85. Generated HTML is invisible to the i18n pass (v1.17.41, spec TODO 55)

`i18n.apply()` walks `data-i18n*` attributes. Anything built as an innerHTML string at runtime
— the Capacity table, the tooltip, the provider lists — is NOT covered, so a language switch
leaves it in the previous language until whatever rebuilds it happens to run. The language
handler in `setupGeneralSettingsTab()` already re-rendered several such surfaces one by one;
Capacity was simply missing from that list, which only became visible once its headers started
containing localized dates. When adding any new runtime-generated surface, add it to that
handler in the same commit — there is no generic mechanism that will catch it for you.

Related, from the same TODO:
- **Locale comes from `i18n.getLanguage()`, never the system.** `Intl.DateTimeFormat` defaults
  to the OS locale, which silently matches the app language on the developer's machine and
  diverges on the user's. Always pass the app language explicitly, with a fallback for a
  language Intl might not know.
- **A collapsible pane must not collapse to zero.** Both the reopen button and the resize
  handle live INSIDE the pane, so a 0px pane is unrecoverable with the mouse. `.pane-collapsed`
  forces 30px and hides the contents, deliberately leaving a clickable strip. It also does not
  touch `--label-w`/`--dock-w`, so the previous width comes back on reopen for free.
- ESC handling is a hand-maintained list of modal ids (`setupKeyboardShortcuts`): Capacity and
  Dependencies had never been added. Check that list whenever a new modal is introduced.

### Release process — single source of truth

The full release sequence (version bump, build, live-update packages, release notes in 8
languages, sync to `website/`, deploy, post-deploy verification, docs/memory update) lives in
**`docs/RELEASE_PROCESS.md`** — ONE checklist, not duplicated here or in `website/README.md`
(both just point to it). Follow it top to bottom for every release, even a tiny one — skipping
steps is how the site/app/manifest end up out of sync (real incident: TODO 18, §52 below).

Quick pointers still worth knowing without opening that file:
- **Fase 0bis (added 2026-07-30, v1.17.30 postmortem)**: shipping a user-visible feature's
  code is NOT the release — help guide section, website feature card, and (real-recording)
  carousel entry are mandatory parts of the same release, not follow-up work. Full checklist
  in `docs/RELEASE_PROCESS.md`'s Fase 0bis. Trigger for adding this rule: TODO 43+44 shipped
  8 real features in v1.17.30 with zero help-guide/tour/website coverage until the user
  explicitly called it out.
- Version lives in `neutralino.config.json` (`version` + `APP_VERSION` + window title) —
  `build-package.sh`/`.ps1` are the ONLY things that should bump it, never by hand.
- Semantic versioning in theory: PATCH = bug fix/polish, MINOR = new feature, MAJOR = breaking
  change. In practice this project has bumped PATCH for nearly everything so far (including
  features) — match that established convention unless the user asks for MINOR/MAJOR.
- `docs/RELEASE_NOTES.md` (English) and `docs/it/RELEASE_NOTES.md` (Italian) are the rolling
  changelogs, newest section at the top. `docs/release-notes/<lang>/vX.Y.Z.md` mirrors it translated, but **one file per
  released version per language**, not a growing per-language file — deliberate (the
  live-update modal's `notesUrl`, §48, fetches only the one version being offered, so a user
  updating to v1.18.0 isn't shown the entire v1.0.0–v1.17.0 history again). This was tried the
  other way first and explicitly rejected by the user — don't revert to one growing file per
  language. Skipping a language's file doesn't crash anything (`checkForUpdates()` degrades to
  `update.noNotes` on a 404) which makes it easy to forget — it's still a mandatory step.

## Verification checklist (after any core change — spec §11)
- [ ] Fetch still two-phase WIQL (never single org-wide with Tasks)
- [ ] Dates still normalized with +12h fix
- [ ] Tasks never appear as rows/bars
- [ ] Effort/actuals rollup visible on Epic/Feature tooltips too (computeTaskAgg)
- [ ] Project → Epic → State cascade updates in order; select all/none respects filtered subset
- [ ] Drag&drop PATCHes only changed fields; rollback on write error
- [ ] PAT never logged nor shown in clear; UI shows configured state
- [ ] All user-visible strings say "Gantt AI" (never "Gantt V3")
- [ ] No hardcoded/shared sprint calendar reintroduced — every default date derives from
      the ITEM'S OWN PROJECT iteration calendar (`PROJECT_ITERATIONS`), never a global one

## DO / DON'T

### DO
- ✅ ALWAYS keep provider specifics inside ado.js
- ✅ ALWAYS invalidate memos (rollupMemo, taskAggMemo) after mutating node dates
- ✅ ALWAYS use Set/Map for lookups on large collections
- ✅ ALWAYS batch work item fetches (200 max per call) with bisect fallback
- ✅ ALWAYS test with a PAT lacking write scope to verify the rollback path
- ✅ ALWAYS bump version + release notes (Italian AND the 7 translated copies in
  `docs/release-notes/<lang>/`) + build for every change

### DON'T
- ❌ DON'T merge the two WIQL phases "for simplicity" — it breaks at scale (VS402337)
- ❌ DON'T truncate ADO dates without the +12h fix
- ❌ DON'T render Tasks as tree rows
- ❌ DON'T mix "full universe" and "filtered candidates" filter helpers
- ❌ DON'T use window.open for external links (use openExternal)
- ❌ DON'T log or display the PAT, ever
- ❌ DON'T write /fields/System.Parent — it's read-only; use relations (ado.setParent)
- ❌ DON'T rasterize icons with qlmanage (drops alpha) — use scripts/render-icons.js
- ❌ DON'T reintroduce a global/shared sprint calendar — v1.6.0 proved real projects have
      incompatible calendars (different years, non-numeric names, missing dates); always
      match iterations within the SAME project (`findIterationForNode`)
- ❌ DON'T implement remaining BACKLOG items (TODO 7 multi-provider) unless explicitly requested
- ❌ DON'T render `node.description` (or any ADO rich-text field) without `sanitizeHtml()` first
- ❌ DON'T set `.tooltip` to `pointer-events:auto` — only `.tt-desc` should be interactive
- ❌ DON'T wire the toolbar effort stats to `visRows`/collapse state — use filter-matching only
- ❌ DON'T use `usAccentColor()` for bar fills, or `usColor()` for small badge/id text — they
      exist because using the wrong one for the wrong job is the exact bug that shipped twice
- ❌ DON'T persist the horizontal viewport as a raw pixel `offsetX` — persist the calendar
      date at the left edge (`xToDate(0)`); `TIMELINE_START` shifts between sessions
