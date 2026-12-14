# Gantt AI — Backlog (from NEUTRALINO-PORT-SPEC §8)

*Italian version: [docs/it/BACKLOG.md](it/BACKLOG.md). Each entry keeps the original request
followed by what was done; the requests are rendered here in English.*

> Status as of 2026-07-17: TODO 1–6 **done**. Only TODO 7 (multi-provider) is still open,
> explicitly deferred by the spec.

## TODO 1 — Quick creation of new work items from the sidebar
- ✅ DONE in v1.1.0. ＋ icon on hover, type menu consistent with the hierarchy, modal with
  smart defaults, POST with the parent set via `System.LinkTypes.Hierarchy-Reverse` in the
  creation body (verified: a second PATCH is NOT needed), automatic retry
  Custom.Effortestimate → Effort.

## TODO 2 — Vertical drag of User Stories to reassign the parent
- ✅ DONE in v1.2.0. Drag with a 5px threshold, ghost, highlighting of the valid/invalid target
  parent, cancel on an invalid drop. Implementation note: `System.Parent` is read-only — the
  parent is reassigned by removing/adding the Hierarchy-Reverse relation (`ado.setParent`).

## TODO 3 — Quick creation of a bar for rows without dates
- ✅ DONE in v1.3.0. Double click on an empty timeline → Start = clicked day,
  Finish/Target = +3 days, immediate PATCH with rollback on error.

## TODO 4 — Inline rename of the title from the sidebar
- ✅ DONE in v1.4.0. ✏️ icon on hover → inline input → Enter/blur confirms → PATCH
  `System.Title`.

## TODO 5 — All writes go through the ADO APIs
- ✅ RESPECTED in all features 1–4: every write is a POST/PATCH to ADO; the local cache is only
  synchronised after success (`storage.touchCache`).

## TODO 6 — Final application name
- ✅ DONE in v1.0.0 ("Gantt AI" branding everywhere + dedicated icon; transparency fixed in v1.0.1).

## TODO 7 — Multi-provider abstraction — ✅ Architecture (v1.12.0) + 8 real providers (v1.13.0)
- ✅ Architecture phase (v1.12.0): `js/providers.js` (registry + adapter contract), `ado.js` as
  the first reference implementation (`id:'ado'`, every node marked `provider:'ado'`,
  self-registration), writes/reads routed through `providers.forNode(node)`, loading as a loop
  over `providers.configured()`.
- ✅ Eight real providers implemented in v1.13.0: **Jira**, **Trello**, **GitLab** (the three
  requested) + **Linear**, **GitHub Issues**, **YouTrack**, **ClickUp**, **Shortcut** (the five
  suggested). ⚠️ **None of these eight has been verified live** (no real credentials available
  to test them, unlike ADO) — they are a solid starting point to refine with real data, not to
  be considered final. Each adapter file
  (`resources/js/{jira,trello,gitlab,linear,github,youtrack,clickup,shortcut}.js`) documents at
  the top its own mapping choices and its riskiest points. Storage extended with extra
  per-provider configuration (instance URL, email, API key — not all of them use a single bearer
  token like ADO); settings with a generic card per provider generated from the fields declared
  by the adapter; loading made resilient (`Promise.allSettled`) so that an unverified provider
  that fails does not block the others, ADO included. Details in
  `.github/agents/gantt-ai-expert.agent.md` §36-38.
- Natural next step when real credentials for one of these services are available: verify it
  live (same standard used for ADO throughout this app) and fix the mapping assumptions
  specific to that instance (custom field names, issue types, link conventions — see the caveats
  in the individual files). Still to do: settings UI truly for several simultaneous providers in
  the same timeline (it works structurally today but has not been tried with several providers
  configured together), a first-run wizard generalised beyond ADO, custom field handling for
  providers other than ADO.
- **Sprint/iteration calendar (constraint unchanged since v1.6.0)**: every provider must expose
  a sprint calendar **per project/board**, never shared, normalised into the same
  `iterationsByProject` shape (`Map<project, {name, path, start, finish}[]>`) already used for
  ADO. Respected by all 8 new adapters — empty (no risky heuristics) for Trello/ClickUp, which
  have no reliably detectable sprint concept.
- Other provider candidates for the future, beyond the eight already implemented: Asana, Monday,
  Wrike, Smartsheet — public APIs available but a weaker fit for the per-project sprint concept
  than the ones already implemented.

## TODO 8 Fixes — ✅ DONE in v1.9.0
- ✅ Custom fields "not shown": full investigation, data pipeline confirmed correct (276 fields
  verified end to end with real data); most likely cause a silent network failure — now always
  logged, with an explicit error message in the UI and a visible "N fields available" counter.
- ✅ Clarified: a live-update mechanism never existed (the old `startGanttV3.sh` only served to
  bypass the CORS/localStorage limits of `file://`). Added silent background polling every
  5 minutes, with anti-overlap and anti-drag guards.
- ✅ Zoom made proportional to the real scroll amount (no longer a fixed factor per event, which
  compounded badly on trackpads).
- ✅ The tooltip closes on any scroll/pan/zoom (canvas and sidebar).
- ✅ Explanatory tooltips with the formula on all 4 statistics chips in the toolbar.

## TODO 9 Development — ✅ DONE in v1.10.0

- ✅ Preferences already in a JSON file loaded at startup (`settings.json`/`cache.json`, DevOps
  Time pattern, present since v1.0.0). Added: a full-screen wizard shown INSTEAD of the Gantt
  when no PAT is configured, with 3 guided steps (what a PAT is, how to create one with a direct
  link to the ADO token page, where to paste it) and "Skip for now" for those who want to
  configure it later from the settings.

- ✅ Multilingual support for the whole application: Italiano, English, Français, Español,
  中文, 日本語, Русский, العربية. New `js/i18n.js` module (dictionary + `data-i18n` +
  `i18n.t()`), language switch at runtime without restart, automatic detection from the system
  language on first launch, RTL for Arabic across the whole interface EXCEPT the Gantt timeline
  (which always stays left-to-right, being chronological).

- ✅ Settings split into 3 tabs: **General** (language + theme, first tab shown),
  **Providers & PAT** (existing ADO PAT flow), **Custom fields** (existing list, moved). PAT
  storage generalised to a per-provider map (`secret.json` → `{providers:{ado:{...}}}`) with
  automatic migration from the previous format — ready for a future Jira/Trello/GitLab PAT
  (TODO 7) without further schema changes; only `ado` is functionally wired today.

## TODO 10 Bug fixes — ✅ DONE in v1.11.0

- ✅ Slow window closing (especially on Windows): ported the same pattern already used in DevOps
  Time — on clicking the X the window hides immediately (`Neutralino.window.hide()`,
  fire-and-forget), then the state is saved in the background and the app really exits, with a
  safety timer that forces the exit if this too should get stuck.

- ✅ Custom fields "checkboxes visible but without text" — cause found (it was not the data
  pipeline, already verified correct in TODO 8.1): the CSS rule `.modal input{width:100%}` was
  mistakenly applied to the checkboxes of the custom field list too (the only checkbox list
  nested inside a `.modal`), forcing them to take the whole row and squeezing the name label to
  zero width. Fixed by excluding checkboxes from the rule.

- ✅ Targeted refresh after every write (drag/rename/reassignment/quick bar creation): the app
  now immediately re-reads from ADO only the single work item involved, instead of waiting for
  the next polling cycle. Background polling stays as a safety net for changes made by others
  directly in ADO, with the interval reduced from 5 to 2 minutes. No websockets/webhooks: they
  would need a public endpoint reachable from ADO, infrastructure out of proportion for a
  single-user desktop app.


## TODO 11 Bug fixes and developments — ✅ DONE in v1.14.0/v1.15.0, only the showcase website remains

- ✅ Custom fields added in the settings now also appear in the modal for creating a new work
  item (before, they were configured only for the tooltip).
- ✅ Window title: it had stayed "Azure DevOps Live Gantt" from before multi-provider support,
  now it is just "Gantt AI" on all platforms.
- ✅ Fixed: the previous project's sprints no longer stay visible in the Gantt background when
  switching to a project without its own iterations.
- ✅ Faster horizontal zoom when Shift is held too (Ctrl+Shift+scroll).
- ✅ Help button in the toolbar with a complete 12-section guide, in all 8 languages. Since
  v1.15.0 with **real screenshots** of the app (no longer just icons) — screen capture works in
  this environment (it only needed the macOS permission, then confirmed available).
- ✅ Guided tour on first launch, 6 steps with a spotlight effect, shown only once (state saved
  in `settings.json`), in plain JavaScript without external libraries.
- ✅ PayPal donations (v1.15.0): heart button in the toolbar, modal with preset amounts
  (1/2/5/10/20/50€) via a PayPal.Me link (`paypal.me/upper81`), shown automatically only once at
  the second launch.
- ✅ **Live-update system** (v1.17.0): the app checks on its own whether a newer version exists
  (at startup, in the background, and on demand from Settings), shows the localised release
  notes, downloads the update and installs it through a separate helper program that waits for
  the app to close, replaces the files and reopens it — without touching saved
  settings/cache/tokens. The address to check is configurable in Settings (empty/disabled until
  it is decided where to host the updates — meanwhile it can be tested with a local web server,
  see `docs/live-update-test-server/`). A full cycle was verified live (old version → detects
  update → downloads → replaces the files → restarts updated, data intact). The pattern is
  documented in a reusable way for other applications too in `docs/LIVE_UPDATE_PATTERN.md`, as
  explicitly requested. Technical details in `.github/agents/gantt-ai-expert.agent.md` §48.
  Multilingual structure for the release notes (requested separately, initially lost and then
  recovered): `docs/release-notes/<language>/`, one folder for each of the app's 8 languages,
  with **one file per released version** (`v1.17.0.md`, `v1.16.0.md`, ...) — not a single
  growing file, precisely so that the update modal shows only what is new in the offered release
  and so that past versions can be browsed one by one in the future. The general file
  `docs/RELEASE_NOTES.md` (Italian, the full history in a single file) stays separate and
  unchanged. Also populated with the history: all 24 historical versions translated into
  English, French, Spanish, Russian, Chinese, Japanese and Arabic (192 files in total). It must
  be updated at every future release with a new file per language (it does not happen on its
  own) — see the "Multilingual release notes" section in
  `.github/agents/gantt-ai-expert.agent.md`.
- ✅ **Showcase website** (developed locally, as explicitly instructed not to wait for the
  hosting): a standalone `website/` folder — plain HTML/CSS/JS, no build, multilingual in the
  same 8 languages as the app (Arabic RTL included, verified live), hero / features / screenshot
  gallery (real, reused from the in-app guide) / how it works / download / footer sections,
  Apple-style reveal-on-scroll effects, SEO meta tags + structured data + robots.txt +
  sitemap.xml, **no mention of donations**, a prominent "free forever" message. The download
  buttons show "available soon" until the real hosting is decided — see `website/README.md` for
  the checklist to complete before the real deploy (real domain instead of the placeholder, real
  download links). Tried live in a real browser (Chrome), not just read as code. Details in
  `.github/agents/gantt-ai-expert.agent.md` §49.

## TODO 12 Bug fixes — ✅ DONE in v1.14.0

- ✅ Azure DevOps organisation and project are no longer hardcoded: two new fields in the
  settings (and in the first-run wizard, which previously showed "contoso" as if it were fixed).
  Backward compatible — an existing installation without these fields configured keeps working
  exactly as before.
- ✅ Clarified: preferences have been saved to real JSON files on disk
  (`settings.json`/`cache.json`/`secret.json`, in the app's data folder) since the very first
  version — they do not use browser storage. Verified again by reading the real files to make
  sure there was no forgotten path.
- ✅ Several instances of the same provider (e.g. a company Jira and a customer's Jira on
  different servers): a "+" button in the settings to add extra instances, each with its own
  configuration and token, which survive an application restart. Not implemented for Azure
  DevOps (it has a dedicated UI designed for a single organisation). Details in
  `.github/agents/gantt-ai-expert.agent.md` §43.


## TODO 13
- Request: add Gantt export features. Export the snapshot exactly as it looks as a JPG/PNG
  image, to put it quickly into an overview or a PowerPoint. The other export mode can create an
  Excel file that reproduces the calendar at the top and, below it, the bars of the activities
  visible in the Gantt at that moment, colours included — everything you see in the Gantt but in
  Excel, useful to bring to presentations with PMs, where it can also be edited a little.

  ✅ DONE (v1.16.0) — "Export" button in the toolbar with 3 options: PNG and JPG (complete
  snapshot — sidebar with ids/titles/hierarchy + coloured bars, all the currently filtered rows,
  the date range currently visible on screen) and Excel (.xls SpreadsheetML, opens natively in
  Excel without external libraries: calendar at the top, one row per activity below with the
  cells coloured exactly as in the Gantt, weekends/today highlighted, fully editable). Verified
  live on the 12,452 real work items of the ADO org. Details in
  `.github/agents/gantt-ai-expert.agent.md` §47.

## TODO 13.1
Request: the JPG and PNG export produces nothing, or at least gives no feedback on whether the
file was generated. The user must get feedback at the end of the generation, including the path
where the file was saved, with "open file location" and "open file" as option buttons in the
feedback modal. Same for the Excel file: it did not appear to be generated and there was no
feedback.

Website bug: some screenshots are missing from the carousels; they need to be generated, as some
images seem not to exist. In the screenshots, references to a company project can be read, in
particular the customer's name: change the name to PROJECT where [omitted] appears. Videos had
also been requested, but there is nothing about them on the site. Add a release notes section
that uses the release notes files being created in each language.

  ✅ DONE (export part, v1.17.1) — cause found live: `Neutralino.os.showSaveDialog()` NEVER
  opens a real window in this environment (the promise resolves after ~1.5s with an empty path,
  without anything appearing on screen) — the same behaviour was found on the user's Mac, not a
  limit of the development environment only. Removed the dependency on the native dialog: the
  export now saves automatically to `~/Downloads/Gantt AI Exports/` (file name with date and
  time to the second, so that several exports on the same day are not overwritten) and shows a
  modal with the full path and two buttons, "Open file" and "Open folder" (verified live: "Open
  file" really opens Numbers.app on the generated .xls file). Applies to both PNG/JPG and Excel.
  Details in `.github/agents/gantt-ai-expert.agent.md` §47.

  Follow-up request: change all the entries of the visible Gantt a little, to avoid creating
  problems with the company. Every entry in the Gantt should be replaced with realistic,
  plausible texts for a project, so that the screenshots become much more generic.

  ✅ DONE (website screenshots + anonymisation) — two distinct problems found and fixed:
  1) gallery cards with very "strip-like" screenshots (toolbar, stats) were squashed to a few
  pixels of height by the fixed-width layout, looking "missing" even though the files were there
  — fixed with a fixed-height frame (`.shot-frame`) identical for all cards. 2) all 7
  screenshots (in-app guide + website, they are the same files) were captured again from scratch
  against completely fictitious data generated on the fly (not just customer name → "PROJECT":
  every Epic/Feature/User Story/Task title and every project name was replaced with generic but
  plausible text, keeping technical prefixes such as [BE]/[FE]/[MS] for consistency of style) —
  including the discovery of another sensitive reference not explicitly reported (the name of a
  real customer bank visible in the text of the creation modal), now made generic as well. Also
  added `gantt.png` to the website gallery (previously present as a file but not referenced in
  any section). Technical details, including the change of tool for precise cropping
  (Python/Pillow instead of `sips --cropOffset`, which proved unreliable), in
  `.github/agents/gantt-ai-expert.agent.md` §46/§49.
  ✅ DONE (demo GIF in the website hero) — `ffmpeg` installed via Homebrew on explicit request.
  The first approach (a "Ken Burns" zoom applied in post-production to a static screenshot) was
  explicitly rejected: a real video recording of the demo was wanted, not a synthetic
  animation. Redone from scratch: build of the real package → real screen recording with
  `screencapture -V` during a real interaction with the app (pan/zoom of the Gantt with
  anonymised data) → frame extraction with a Swift/AVFoundation script (needed because ffmpeg
  cannot decode the output of `screencapture -V` beyond the first few seconds, a codec timestamp
  problem that cannot be solved with `avconvert` either) → cropping of the frames to the app
  window only (Python/Pillow) → GIF optimised with a dedicated palette
  (`palettegen`/`paletteuse`). Result: `website/assets/demo/demo-hero.gif` (800×413, ~270 KB,
  9s), now in the website hero instead of the static screenshot. Verified live by comparing
  several frames of the source recording. Details in `.github/agents/gantt-ai-expert.agent.md`
  §49.
  It was then reported that in the GIF the central section of the Gantt stayed empty (only the
  sidebar could be seen animating) — bug fixed: the pan/zoom panned over a date range without
  real bars, not anchored to the real data. Fix: the date range actually dense with bars for the
  epic used in the demo was found live (temporary probe), and the pan is now anchored to a real
  DATE (no longer to a fixed px offset) so it stays correct while the zoom changes. The same
  treatment (real recording, not a static screenshot) was then requested for all 7 screenshots
  of the gallery below, one per feature.
  ✅ DONE (GIFs for the whole website gallery: overview/sidebar/gantt/create/settings/
  toolbar/stats) — a single continuous recording (~30s) with a harness that drives in sequence
  the real interactions for each of the 6 features (besides "overview", which reuses the hero
  clip): expand/collapse the hierarchy in the sidebar, pan/zoom over the coloured bars, opening
  the creation modal with text typed character by character, opening the settings with a tab
  change, opening the filters in the toolbar, count-up of the statistics. Each segment is then
  cropped from the same recording (no separate recording per feature) with a dedicated crop to
  frame only the relevant part. Also found and fixed a leak of real data while building the
  settings segment: the "Providers & PAT" tab showed the real name of the Azure DevOps
  organisation (same category as the customer name problem already fixed in the static
  screenshots) — now overwritten with a placeholder before recording; the "Custom fields" tab
  (which shows real field names of the org, which cannot be made generic cheaply) was excluded
  from the recording. Also hit a non-obvious environmental problem: the Mac's screen locked for
  inactivity in the middle of some recording attempts, silently pausing the app's rendering (no
  error, no log) — diagnosed and documented for the future. Full details in
  `.github/agents/gantt-ai-expert.agent.md` §49.
  ✅ DONE (release notes section on the website) — new "What's new" section (link in the nav),
  shows the latest version (it uses exactly the `docs/release-notes/<language>/vX.Y.Z.md` files
  just created, copied into `website/release-notes/` for the standalone deploy) with a "See
  previous versions" button that loads the other 23 on demand. A small Markdown→HTML parser
  written from scratch for the website (`website/markdown.js`), independent of the app. A CSS
  style bug found and fixed during the live check: the "see previous versions" button is the
  only real `<button>` on the site (the others are `<a>` links) and without an explicit reset it
  kept the browser's native background under the intended transparent style, with the effect of
  dark, hard-to-read text on a grey pill. Details in `.github/agents/gantt-ai-expert.agent.md`
  §49.

## TODO 13.3
Bug fix: when the app starts, the export dropdown is always open. The image export only exports
what is visible, but it should export the whole available calendar — for example taking as the
time range everything from the first activity recorded for that particular Gantt filter to the
last visible one.

Development: start focusing on the deploy to fly.io. An account can be created, but say what is
needed — in previous experiences the CLI was used and worked well, so the flow would be: point
to the login, log in and get the CLI token. Then deploy the website, the release notes for the
various languages and a folder for the live updates, so that there is also an address to set in
the settings.

Another thing: the settings are said to be in a settings.json, but it cannot be seen in the
distributable package. Even launching the app, it does not seem to be generated automatically;
this must be fixed if the file is missing.

  ✅ DONE (3 bug fixes) — 1) "Export" dropdown always open at startup: a pure CSS cause,
  `.export-dropdown-panel{display:flex}` overrode the base `display:none` shared by all the
  dropdowns, regardless of the JS state — fixed by removing `display` from that rule and
  updating the toggle to open/close with `'flex'`. 2) PNG/JPG export limited to the date range
  visible on screen only (current zoom/scroll) instead of the whole calendar of the filter: it
  now computes live the earliest and latest date among the bars actually visible with the
  current filters (the same rollup dates used to draw the bars) and temporarily resizes the real
  canvases to that full width (same technique already used for the height), verified live on
  the real data (April→November 2026 range instead of just the scrolled window). The same fix
  also applies to the Excel export (it too was limited to the viewport, not just the image).
  3) `settings.json` not created on first launch: a real cause, not a reading bug — the file is
  written only by `setSetting()`, never called until the user touches a filter/zoom/theme; a
  clean install without any interaction never generated the file. Fixed by writing the detected
  language and theme right at startup (the same values already in use, no change in behaviour)
  — the file now always exists after the first launch, verified live by simulating a clean
  install. Full details in `.github/agents/gantt-ai-expert.agent.md` §47/§7.

  ✅ DONE (deploy to fly.io) — the fly.io CLI was already installed and authenticated from a
  previous project, so there was no need to create an account or log in again. Website
  published at `https://gantt-ai.fly.dev` (Dockerfile with nginx + fly.toml, scales to zero when
  idle). It includes the complete website with the release notes in the 8 languages, and a real
  `/updates/` folder for automatic updates (manifest.json + the packages). As pointed out, the
  Neutralino build already produces all platforms (macOS/Windows/Linux) in a single output — so
  the website's 3 download buttons all point to the same file (the 3 buttons stay distinct only
  for textual clarity). For automatic background updates, on the other hand, MINIMAL packages
  per platform are needed (only the files to overwrite, not the whole bundle) — created a new
  script (`scripts/make-update-packages.sh`) that generates them automatically at every
  release. The update check address in Settings is now active by default (before, it was
  empty/disabled waiting for real hosting). All this meant a version bump to v1.17.2 (it also
  includes the 3 bug fixes above, which had been rebuilt without a bump by mistake —
  corrected). Verified live end to end: the app contacts the real manifest and correctly
  confirms "You are up to date". Full details in `.github/agents/gantt-ai-expert.agent.md` §49
  and `website/README.md` (checklist to follow at every future release).

## TODO 14

- Request: give a meaning to the name Gantt AI, which suggests that AI is used. First, ideas to
  develop for using AI. One option is to add the possibility of connecting one's own LLM account
  (Anthropic, GitHub Copilot, OpenAI, etc.) and give the user AI capabilities in the
  application, though it is unclear what it should do. For example, a "Test Plan" function:
  given the number of people in the team and their roles, the AI, with a carefully written
  prompt, checks the plan and works out whether it can work or not. Not sure about it: analyse
  and give suggestions and/or alternatives.


## TODO 15
- Request: get a sense of who uses the application — not who as a person, but usage
  statistics. Is there a free way to track this with some existing tool? Statistics are wanted
  for website visitors, for those who download the app and for those who are using it.

The in-app guide is missing some fundamental steps (and so is the website), for example
explaining how the Gantt bars are created: it must be stressed that the Gantt is created
automatically, indeed automagically, using all the information in the platform's backlog.
Another thing that does not come across is that with several providers, the various backlogs
are visible in the same Gantt (if wanted; filters can show only what is needed). So both the
website and the in-app guide need to go deeper, be much more detailed, and add feature
descriptions.

- For example, a feature to distinguish the data coming from the various providers, probably
  not done yet: a different colour highlight? Perhaps configurable per provider configuration?
  The highlight must obviously not be dominant: in the background of the Gantt section for that
  provider, with a lot of transparency, just enough to show the difference.

  ✅ DONE (v1.17.3 + v1.17.4) — 1) **Self-hosted statistics**: deployed a second fly.io app
  (`gantt-ai-analytics`, open-source Umami, with its own small Postgres database on fly.io) —
  no third-party service, data 100% the maintainer's own. It tracks website visits and clicks
  on the 3 download buttons (a distinct event per platform). For "who is using the app", an
  anonymous ping at every launch was added (only version + operating system, no personal data)
  — clearly stated both on the website and in Settings > General, as discussed before
  implementing it. 2) **Guide and website expanded**: both the in-app guide and the website now
  explain that the Gantt is generated automatically — indeed, automagically — from the
  hierarchy and dates already in the backlog, and that with several providers connected
  together the backlogs appear merged in the same timeline (or can be filtered to just one).
  Translated into all 8 languages. 3) **Colour highlight per provider**: when several providers
  are active together, each Gantt row gets a very faint, per-provider colour tint in the
  background (no UI configuration was added to customise the colours — it seemed a secondary
  detail compared to the main request, available on request). Verified live with simulated
  multi-provider data, first with a raised opacity for unambiguous confirmation and then with
  the real production value. Full details in `.github/agents/gantt-ai-expert.agent.md` §50.

## TODO 16
Bug: clicking the + on a sidebar row, the add-task modal shows the "add to Azure" button even
when it was clicked on an item of another provider. This is a bug, also because clicking the
button seems to really try adding to Azure, as if it only used those APIs. Multi-provider must
be handled instead.

  ✅ DONE (v1.17.5) — good news on the most worrying part: the real write already used
  `providers.forNode()` to route to the right provider (Jira/GitLab/etc.), NEVER to Azure DevOps
  by mistake — the bug was only in the button label, hardcoded to "Create in Azure DevOps"
  regardless. Fixed by making it dynamic based on the parent's real provider, and extended the
  same fix to the confirmation messages after creation/rename/date change (same problem, they
  all said "Azure DevOps") and to the initial loading screen. **While verifying with real Trello
  data, a crash at startup was also found** (not related to the reported bug, but discovered
  thanks to the same multi-provider check): Trello ids are alphanumeric strings, not numbers
  like Azure DevOps — the bar colour logic assumed numeric ids and crashed. Fixed as well.
  Details in `.github/agents/gantt-ai-expert.agent.md` §51.


## TODO 17
Another bug: after creating an item in Trello, the new row appears after a refresh, but even
with start and end dates set, no bar is created on the activity's row. Instead, the bar of the
item above it in the hierarchy is updated, but it is black and looks bad.

  ✅ DONE (v1.17.6) — cause found live, on real Trello data: creating a new work item did not
  pass the parent's project to the adapter (Azure DevOps is not affected, it derives it from its
  own data; Trello needs it instead). The new item ended up without an assigned project — this
  excluded it from the filters (no bar on its row) and crashed the projects menu at the next
  render (probably the cause of the "black" bar: the canvas state stayed that of a half-finished
  error). Fixed by always passing the parent's project to the new item, as already happens for
  the hierarchy; the downstream code was also hardened so that a similar problem with a future
  provider no longer blocks the whole app. The Trello work item already created with this bug
  before the fix was also repaired in place, without losses. Verified live — the creation was
  seen working correctly in real time while the app was in use. Details in
  `.github/agents/gantt-ai-expert.agent.md` §51.


## TODO 18 (reported in chat)
"Check now" was clicked in the app (still at v1.17.5) right after the website had already been
updated to v1.17.6, and the result was "you are up to date" — wrong.

  ✅ DONE (v1.17.7) — cause: neither the update information file nor the packages themselves
  had an explicit indication not to be cached, so an old copy could stay "valid" even after a
  real release. Fixed both on the server side (the website no longer caches these files in any
  case) and on the app side (every check always forces a fresh copy). **The first fix attempt
  introduced a regression**: the way the server-side fix was applied mistakenly disabled the
  cross-origin authorisation needed precisely by the update check — found and fixed right away,
  verified live with the right header before considering it closed. Details in
  `.github/agents/gantt-ai-expert.agent.md` §52.

## TODO 19
Thinking about Jira: the Jira provider should be able to configure either a project name per
provider or a query, otherwise it risks pulling down too large a slice of data. Each provider
could have its own configured query, or several queries — so it should be possible to add more
than one query per provider, handled with "+" buttons to add queries in the provider
configuration. These fields (project or queries) are optional anyway: without configuring them,
the whole Jira can be fetched.

Another bug: when configuring a provider, copy and paste with keyboard shortcuts does not work,
certainly in the PAT and token fields — they must work there too, otherwise everything has to be
typed by hand every time.

  ✅ DONE (v1.17.8) — 1) **Copy-paste**: cause found, it was not a bug in the app's code but a
  platform limit — Neutralino does not create a real native "Edit" menu on macOS, and without
  that menu the system shortcuts for copy/cut/paste never reach the window. Fixed by handling
  them directly through Neutralino's clipboard API on all the app's text fields (not just
  PAT/token, to cover the same problem wherever it could appear). 2) **Jira query/project**:
  added an optional "Project or JQL query" field in the Jira provider configuration, with a "+"
  to add more than one — a simple project key or free JQL, combined with OR if there is more
  than one. Left empty, the behaviour stays exactly as before (fetches everything). Not yet
  verified live with a real Jira instance (none available in this environment) — still to be
  tested once it can be configured on the user's PC. Details in
  `.github/agents/gantt-ai-expert.agent.md` §53.

## TODO 20
Request: introduce multi-theme support. Use the website www.designmd.co to pull down a set of
design systems and give the application at least ten themes.
Also: the Gantt bars light up on hover, which is nice, but when lighting up an outer glow
appears around the bar, which looks a bit old-style; instead, the border should light up —
choose the most appropriate colour for the lit border.

## TODO 21
Request: an update on the lit bar border. The colour used is always the same; it should take the
bar's colour, only brighter. So if the bar is, for example, blue with 30% opacity, the border
will be the same colour with 90% opacity, so the contrast shows.

Also, some themes look very similar to each other; there should be a visible difference between
one and the other, so try to differentiate them a bit. For example some dark themes all look the
same — is there perhaps some CSS overriding them so that the difference does not show?

  ✅ DONE (v1.17.8) — 1) **Border**: the problem was exactly how it was computed — the bar
  colour was lightened towards white, and on different hues this makes them all converge
  towards a similar milky white. Changed exactly as proposed: same colour as the bar, only with
  the opacity raised to 90% instead of mixed with white. 2) **Similar themes**: no CSS override
  bug (verified — each theme has its own variables correctly isolated), the problem was one of
  design: the dark themes most faithful to the original brands (Linear/Vercel/Supabase/Apple)
  use almost all neutral black backgrounds, which look the same at a glance. Each was given a
  light chromatic tint consistent with its own identity (Linear→indigo, Vercel→magenta,
  Supabase→emerald green), leaving Apple as the "pure black" reference; the same on the most
  similar light themes. Details in `.github/agents/gantt-ai-expert.agent.md` §53.

## TODO 22
Request: perhaps the best thing is to pull down and prepare both a dark and a light version for
every theme, with a dropdown in the settings window to choose the theme and a dropdown to choose
the dark or light version. So the double versions of each theme must be downloaded too. Then
expand the number of available themes to at least 25, each dark and light.

  ✅ DONE (v1.17.8) — Settings now has two separate dropdowns, "Theme" (design system) and
  "Variant" (Dark/Light), instead of a single list with all the combinations. Downloaded another
  15 real design systems from designmd.co (Swiss Minimalism, Aurora UI, Grunge 90s, Art Nouveau,
  Flat Corporate, Steampunk, De Stijl, Cyber-Tribal, Rococo, Swiss Graphic, Retro-Futurism,
  Neubrutalism, Liquid Glass, Neumorphism, Bossa Nova) to reach 25 families in total, and each
  of the 25 (including the 10 from TODO 20) now has both the dark and the light version — 50
  combinations in all plus the Default theme. The 🌙/☀️ quick button in the toolbar only changes
  the variant, staying on the same family. Existing installations automatically migrate the
  choice already made at the first launch after the update, without losing it. Details in
  `.github/agents/gantt-ai-expert.agent.md` §53.

## TODO 23 (reported in chat)
Request to verify that no reference to the original project/company (names omitted) remained
anywhere in the code, not even in the HTML.

  ✅ DONE (v1.17.9) — full scan of the repo, references found in 4 categories: 1) hardcoded
  fallbacks in the shipped code (`resources/js/ado.js`: default org/project when not
  configured), 2) two pre-port legacy files never removed (`Gantt_V3.html`, `startGanttV3.sh`,
  the old "Gantt V3" prototype), 3) historical release notes (v1.6.0/v1.8.0/v1.14.0), also
  published on the live website, which mentioned real project/customer names to explain past
  bugs — including one not reported but of the same type, found during the scan: **[name
  omitted]** (the name of a customer bank), 4) the app's identity itself
  (`applicationId`/copyright "[company omitted]"). On explicit confirmation, all 4 were removed:
  the historical references in the documentation were made generic with Microsoft-style
  placeholder names (Contoso/Fabrikam) (52 files, 8 languages), the org/project fallback in
  `ado.js` was emptied (before, it silently hid the original customer's name as a default), the
  two legacy files were sanitised, `applicationId` was changed to `com.ganttai.app` and the
  copyright to "Gantt AI". **Important note**: the maintainer's real installation had NEVER
  explicitly configured the ADO org/project in Settings — it was working only thanks to the
  hidden fallback just removed. To avoid breaking the app at the next update, the real values
  were written as explicit configuration in the local `secret.json` (not in the code) before
  releasing — no action required, the app keeps working as before. Details in
  `.github/agents/gantt-ai-expert.agent.md` §42 (updated) and §54.


## TODO 24

Request: in the Umami visit counter tracking, add distinct events in the app tracking to
distinguish:
- the application launch
- the live update

and, if possible, also track the template change and the addition and configuration of a
provider, so as to track — anonymously, of course — which providers and themes are configured.

  ✅ DONE (v1.17.12) — the existing ping was generalised into a reusable
  `trackAppEvent(name, data)`, with four distinct events instead of a single count:
  `app-launch` (unchanged), `live-update-completed` (checked at the boot FOLLOWING the update,
  by comparing the version — the only way to know whether it really succeeded, since the
  downloading process exits and hands over to a separate updater), `provider-configured` (only
  the provider TYPE, e.g. "jira"/"ado", never the name of a cloned instance such as "ACME
  customer"), `theme-changed` (family+variant, on every explicit change). No personal or
  identifying data, as already for the existing launch ping. Details in
  `.github/agents/gantt-ai-expert.agent.md` §58.


## TODO 25

Request: for search engine visibility, check that all the tags recognised by search engines are
written correctly for the website and that it follows to the letter the principles of the best
SEO experts and agencies for ranking at the top of search engines for keywords such as Project
Management, Gantt, project, planning, and other relevant keywords.

  ✅ DONE — full check of the website's SEO tags, with fixes. Found and fixed:
  1) **Title/description too long** (84/226 characters — Google truncates beyond ~60/~160):
  rewritten in all 8 languages (already handled dynamically via JS, not only in Italian) with
  the right length AND explicit keywords (project management, planning, Gantt, project) both in
  the title/description and in the page's first H2. 2) **`og:image`/`twitter:image` with a
  relative URL** — a real bug: many social crawlers (Facebook, LinkedIn, Twitter) do not resolve
  relative URLs for preview images correctly, absolute ones are needed — fixed. 3) **`hreflang`
  was missing** for the 8 supported languages (the site is multilingual but did not tell search
  engines) — added, the same URL for all languages since the switch happens client-side without
  a build. 4) Enriched the JSON-LD schema (`SoftwareApplication`) with missing fields (url,
  image, publisher, keywords, version, the specific "Project Management Software" category).
  5) Added `og:locale`/`og:locale:alternate` for the 8 languages, real dimensions of the preview
  image (verified, not invented). 6) Added `lastmod` to the sitemap. **Deliberately NOT added**
  the `<meta name="keywords">` tag: Google has ignored it since 2009, the best SEO experts today
  explicitly advise against it (sometimes read as a spam signal by other engines) — reported for
  transparency instead of adding it just because it "seems" relevant. Deployed on the live
  website, verified with curl. Details in `.github/agents/gantt-ai-expert.agent.md` §55.




## TODO 26
Possible bug: the Epics dropdown with 4 projects selected shows 100 epics. It could be a
coincidence that there are exactly 100, but it looks like there is a limit in the GET, so check
for any limits in the queries or API calls.


## TODO 27
On the Jira implementation, meaning its configuration, one more thing to point out: it asks for
the API key and the email, but that is only one of the authentication methods. For example, on
the customer side there is a configuration with only the PAT of a technical user, for which not
even the email was provided because it is not needed. So a switch to choose the authentication
mode is probably needed: normal user, email + API key, PAT only. And of course they must all
work.

Another thing: on Windows the application starts with the DevOps window already open. It may be
a leftover of a personal setting, but it is not acceptable if production behaves like that.

  ✅ DONE part 1 (v1.17.10) — **Jira authentication**: it was not just "optional email" but two
  different authentication schemes — Jira Cloud uses Basic auth (email+token), Jira Server/Data
  Center with a PAT only uses Bearer auth, and Basic auth with an empty username is not a valid
  substitute. Added an "Authentication mode" dropdown (Cloud / Server-Data Center) to the Jira
  provider configuration: in Server mode the email field hides automatically and the request
  uses the correct Bearer header. No impact for those already using Cloud (it stays the
  default). Not yet verified live with a real Jira Server instance (none available in this
  environment) — still to be tested once it can be configured on the user's PC.
  **Part 2 pending — Windows bug**: all the code was checked, there is no place that
  automatically opens URLs or windows at startup — one more detail is needed (a screenshot,
  whether it is the browser or a second app window) to continue the investigation.
  Details in `.github/agents/gantt-ai-expert.agent.md` §56.

## TODO 28 (reported in chat)
Testing the live update on Windows (probably the same PC as the DevOps window bug in TODO 27),
the "Update now" button stays stuck with the spinner for more than two minutes, with no visible
error.

  🔧 IN PROGRESS — most likely cause: `performUpdate()` downloads the update zip with a
  `fetch()` without a timeout — if the connection stalls (packets accepted but no data arriving,
  a common scenario behind certain corporate proxies/firewalls) the spinner stays stuck forever
  with no error, because the code never throws an exception. Since it cannot be reproduced here
  (no Windows environment available), for now: 1) added a timeout (90s for the package
  download, 20s for manifest/notes/script) with an `AbortController` on EVERY live-update
  network fetch, so that a stall becomes a visible error instead of a silent spinner; 2) added
  log checkpoints (debug mode) before and after each phase (updater script installation,
  download, writing to disk, detection of the installation folder) so that the exact point can
  be found right away if it happens again. The real cause is still to be confirmed with a new
  attempt (debug mode active from the start) when the user tries again. Details in
  `.github/agents/gantt-ai-expert.agent.md` §57.

  **Update from the real log**: the log shared by the user confirmed TODO 26 (no limit, 5282
  Epic/Feature/US ids in total — ~100 Epics is a real count) and showed a repeated error
  `load failed for provider jira: Failed to fetch` — very probably CORS (Jira Server/Data
  Center, unlike Cloud, often does not allow direct calls from the browser unless the
  administrator configures it explicitly), to be confirmed by checking the browser's Network tab
  on the specific request. The log, however, did not yet cover the download attempt (previous
  version, without the new checkpoints) — released as v1.17.11 with the fixes above, waiting
  for a new attempt.

## TODO 29
Two bugs to fix:
- On Windows, closing the window is still very slow. This is the known bug that was also solved
  in DevOps Time; it was fixed on Mac (indeed the error does not show on Mac), but on Windows it
  is still very slow. If no fix is found, use the suggested workaround that DevOps Time also
  uses.
- Trying to fetch the Jira data after configuring the provider with a PAT only, this error
  appears in the console:
```
Access to fetch at 'https://jira.example.com/rest/api/3/search?jql=project%20%3D%20%22PROJ%22%20ORDER%20BY%20created%20ASC&startAt=0&maxResults=100&fields=summary,status,assignee,issuetype,project,parent,duedate,timetracking,description' from origin 'http://localhost:62545' has been blocked by CORS policy: Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
jira.js:89  GET https://jira.example.com/rest/api/3/search?jql=project%20%3D%20%22PROJ%22%20ORDER%20BY%20created%20ASC&startAt=0&maxResults=100&fields=summary,status,assignee,issuetype,project,parent,duedate,timetracking,description net::ERR_FAILED
```

- Other things to develop and integrate in this solution, more at the level of the solution:
- implement the graphify tool here: https://github.com/Graphify-Labs/graphify
- also integrate the RTK tool to reduce the number of tokens used
Are these things possible, so as to improve the repo's performance?

  ✅ DONE — bugs 1/2 (v1.17.13): **Slow closing on Windows**: found the exact difference with the
  workaround already used in DevOps Time — `exitProcessOnClose` was `true` in
  `neutralino.config.json` instead of `false`. With `true`, Neutralino handles the native close
  IN PARALLEL with our JS handler (which already correctly did immediate hide + asynchronous
  exit) — on Windows this double path is probably exactly what makes closing feel slow. Changed
  to `false`, the same value used by DevOps Time.
  **CORS on Jira Server/Data Center**: confirmed by the log — it is not a bug in the app: that
  Jira Server (unlike Cloud) does not send the CORS headers needed for a browser to call it
  directly, and this cannot be worked around client-side with a normal `fetch()`. Added a
  native fetch (`resources/js/nativefetch.js`) that goes through a real `curl` process instead
  of the webview's browser — a system process is never subject to CORS, unlike `fetch()`. Used
  ONLY for Jira Server/Data Center (Cloud is unchanged, it already worked). Requires `curl` on
  the system PATH (present by default on macOS/Linux and on Windows 10 1803+/11). Not verified
  live on Windows in this environment — exactly the kind of thing that must be tried on the
  machine that found the original bug. **Note**: the Jira attachment preview
  (`fetchAsDataUrl`) has NOT yet been updated with the same fix — it will probably have the
  same CORS problem on Server/Data Center, but it is a secondary feature compared to the main
  data loading, not touched for now.
  **Third point (graphify/RTK)**: answered in chat, not a change to the app's code.
  Details in `.github/agents/gantt-ai-expert.agent.md` §58.

## TODO 30 (reported in chat)
New log from the live-update test on Windows: the download completes and the zip file is
written to disk, but nothing happens afterwards — no error, no progress.

  ✅ DONE (v1.17.14) — cause found from the log: right after the download, the code calls two
  functions (`getInstallDir`/`getOwnPid`) that use `pwd` and `echo $PPID` — POSIX syntax
  (bash/sh), not valid in Windows' `cmd.exe`, where `os.execCommand()` in practice runs forever
  without ever completing or returning an error. Fixed with Windows equivalents: `cd` (without
  arguments) instead of `pwd`; for the PID, since `cmd.exe` has no direct equivalent of `$PPID`,
  a temporary PowerShell script that walks up the parent process tree by name until it finds
  "Gantt AI.exe" (robust regardless of how many shell levels `execCommand` adds on Windows,
  instead of assuming a fixed depth). Also added a safety validation: if the detected PID or
  installation folder are not valid, the update stops with an explicit error instead of
  proceeding — since the updater needs that PID to know when the app is really closed before
  overwriting the files, a wrong value is a corruption risk, not just a nuisance. Not verified
  live on Windows in this environment — it is the most delicate step of the whole live-update
  mechanism and deserves another real attempt. Details in
  `.github/agents/gantt-ai-expert.agent.md` §59.

## TODO 31 (reported in chat)
Request to release a new version only to test the live update, "even a fake one". In doing so,
the known gap left open by TODO 29 (Jira attachment preview via CORS) was closed instead of an
empty release — and during the live test a new real error emerged:
```
[ERROR] load failed for provider jira: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

  ✅ DONE (v1.17.15) — two things in this release: 1) **Jira attachment preview**: the same CORS
  fix already made for the main data loading (TODO 29), extended to this secondary path too — new
  `nativeFetchDataUrl` function in `nativefetch.js` that downloads via `curl` and builds a data
  URL directly (more direct than imitating `Response.blob()`). 2) **Real cause of the JSON error
  found**: `jira.js` always used Jira's REST API **v3**, which is exclusive to Jira **Cloud** —
  Server/Data Center only supports up to v2. Hitting a non-existent v3 endpoint on that server
  very probably caused a redirect to an HTML error/login page instead of a clean JSON error —
  hence the parsing crash. Fixed by making the API version conditional on the authentication
  mode (v2 for Server/Data Center, v3 for Cloud, unchanged). Also fixed how the description is
  written on creation (different format between v2 and v3). Not verified live — the real test is
  the next attempt. Details in `.github/agents/gantt-ai-expert.agent.md` §60.

## TODO 32 (reported in chat)
The live update got further (thanks to the TODO 30 fix), but the closed app did not restart on
its own, and when restarted manually the version was still the old one — no file replacement.

  ✅ DONE (v1.17.16) — found a double-quoting bug in the Windows restart command: the value was
  already built with the quotes included, then the same value was wrapped in ANOTHER pair of
  quotes when passed to the script — the result (`""C:\...\Gantt AI.exe""`) is interpreted
  inconsistently by `cmd.exe`. It is plausible that this made the whole PowerShell script fail
  before even reaching the zip extraction (PowerShell's mandatory parameters are validated
  BEFORE the script body starts — if the value does not bind correctly, the script runs no line
  at all, explaining both the missing replacement and the missing restart with a single cause).
  Fixed by removing the duplicated quotes. Also added: a log of the restart command from the
  very first line of the script (before, it was written to the log only further on — had it
  failed earlier, there would have been no trace), and a try/catch around the whole script body
  so that an unexpected error at any point ends up in the log instead of disappearing silently.
  Also raised the updater version in the manifest (1.0.0 → 1.0.1): the app downloads an updated
  copy of the script automatically at every update check, so the current installation too
  (which already has the old, faulty copy saved on disk) will receive it without reinstalling
  everything from scratch. Not verified live on Windows in this environment. Details in
  `.github/agents/gantt-ai-expert.agent.md` §61.



## TODO 33

Question: was TODO 24 implemented?



On the website the carousels are not very visible; they should be bigger, and the site should be
clearer for a newly arriving user. The carousels show a limited set of features, and it is fine
to put only the most important features in the carousel, but the rest of the site should also
describe the other killer features — there really are many. Update the site with these details
and make it more marketing-oriented.

  ✅ DONE — screenshot carousel enlarged (frame from 280px to 400px high, wider cards) and two
  visible navigation arrows added at the sides; before, there was only horizontal scrolling
  with no hint that it was interactive. Added 8 new feature cards (from 8 to 16 in total) for
  real features not yet described on the site: instant search, cascading filters, the 25 themes
  just introduced, quick creation, custom fields, multi-instance providers, configurable
  queries, live statistics in the toolbar — all 8 languages. Verified live in a real browser
  (not just read as code).




## TODO 34

The app still does not replace itself after the download and is not relaunched anyway, so the
live update still does not work.

  🔧 IN PROGRESS (v1.17.17) — since there was no new update available for the user at the time
  of the report, it was not possible to get an `updater.log` to confirm the exact cause. A second
  real problem was found, however, independent of the double-quoting already fixed in TODO 32:
  the updater process on Windows was launched with a direct `powershell ...`, without any
  explicit mechanism to "detach" it from the main process — unlike macOS/Linux, which already use
  `nohup`/`disown` to guarantee that the updater survives the app closing. It is not confirmed
  that this was really the problem, but it is a real and plausible gap: if the updater process
  stayed somehow tied to the main process, closing the app (`Neutralino.app.exit()`, ~400ms
  after starting the updater) might have terminated it before it did anything. Fixed by using
  `start` (the native `cmd.exe` command for launching a truly independent process), with the
  window hidden as well. The next attempt with this version, together with the content of
  `updater.log`, will tell whether this was the real cause or whether there is more. Details in
  `.github/agents/gantt-ai-expert.agent.md` §62.

  🔧 IN PROGRESS (v1.17.18) — released only to allow a new real attempt of the previous fix.
  Before the bump, a targeted review of the whole Windows live-update path (so as not to make
  the user repeat yet another test because of a trivial bug) — found another real bug, this
  time in the LAST step, the app restart after extraction: the PowerShell script went through
  `cmd.exe /c` with the arguments as a separate list instead of a single string, and in that
  case PowerShell does not automatically add quotes around the path — which always contains a
  space, because both the installation folder and the executable are called "Gantt AI". The
  result would have been a command split in the middle of the name (`Gantt` taken as the
  command, `AI.exe` as an argument), hence a silently failed restart. Fixed by removing the
  indirection through `cmd.exe` (not needed on Windows, unlike the POSIX version, which uses
  `eval` to interpret shell syntax) and using `Start-Process -FilePath` directly, which handles
  the quoting by itself. Also raised the updater version in the manifest (1.0.1 → 1.0.2)
  because the script changed again. Not verified live — still no real `updater.log` collected so
  far on any of the previous attempts. Details in `.github/agents/gantt-ai-expert.agent.md` §63.

  ✅ DONE cause, part 1 (v1.17.19) — **first real `updater.log` obtained**: it confirms that
  download, app closing and file extraction/replacement were all already working correctly
  (also verified by restarting manually: version already updated). The log stops abruptly right
  after "extraction complete, relaunching: ...", with no error and no completion line — which
  rules out the double-quoting bug just fixed in v1.17.18 (that bug, on its own, would still
  have let the script continue to the end). Cause found: the updater script is launched
  completely invisible (`-WindowStyle Hidden`), and inside it the final restart command again
  used the same invisible mode — this combination (a script already without a window launching
  another one also set as invisible) is a known case in which PowerShell can fail in a way that
  escapes even our own `try/catch` designed to catch any error. Fixed by removing the invisible
  mode from the final restart command (it made no sense to hide it anyway: it is the app window
  the user expects to see again). Also added a further log checkpoint right after the restart
  command. Raised the updater version in the manifest (1.0.2 → 1.0.3). This time the cause is
  supported by a real log, not just a hypothesis — still to be confirmed with one last real
  attempt. Details in `.github/agents/gantt-ai-expert.agent.md` §64.

  ✅ DONE cause, part 2 (v1.17.20) — **second real `updater.log`, progress confirmed**: this
  time the script got past the point where it used to stop and caught a precise error instead
  of dying silently — `FATAL: Unable to run the command because of the following error: Access
  denied.` exactly when trying to restart the app after extraction. Proof that the v1.17.19 fix
  (removal of the nested `-WindowStyle Hidden`) worked as expected: before, the script died
  silently at that point, now it fails in a diagnosable way. Cause: files just extracted from a
  zip downloaded from the internet carry Windows' "Mark of the Web" — normally it would show a
  SmartScreen warning, but the script runs completely in the background without any window to
  show it in, so Windows denies access instead of asking for confirmation. Fixed by explicitly
  removing that mark from all the extracted files (`Unblock-File`, recursive) right after
  extraction, before the restart. Also added a retry loop (up to 3 attempts with a 2s pause)
  around the restart, to also cover an antivirus scan in progress temporarily locking the file
  just written — exactly the same error message, a different cause, free coverage. Raised
  `updater.version` (1.0.3→1.0.4). Still not declared confirmed — it remains to be seen whether
  the next `updater.log` reaches "update complete". Details in
  `.github/agents/gantt-ai-expert.agent.md` §65.

  ✅ DONE cause, part 3 (v1.17.21) — **third real `updater.log`**: exactly the same `Access
  denied` error on all 3 automatic attempts introduced in v1.17.20, with 2s pauses between them
  — this rules out a temporary lock (e.g. an antivirus scan, which would have cleared on its own
  on at least one of the attempts) and also disproves that it was (only) the Mark of the Web,
  since `Unblock-File` had already been applied before the restart. Most likely cause
  identified: Windows treats launching a program through a real double click by the user
  differently from launching it from a background script, even for exactly the same file — some
  security checks allow the "run anyway" confirmation only when the launch goes through File
  Explorer, denying access without asking in all other cases. Fixed by routing the restart
  through `explorer.exe` (the same mechanism as a real double click) instead of launching the
  executable directly from the script — same retry logic (3 attempts) kept. Raised
  `updater.version` (1.0.4→1.0.5). Still not declared confirmed — every attempt so far has moved
  the exact point of the block forward thanks to the real logs, a good sign, but the next
  `updater.log` reaching "update complete" is needed. Details in
  `.github/agents/gantt-ai-expert.agent.md` §66.

  ✅✅ **CONFIRMED (v1.17.21)** — fourth real `updater.log`, finally complete:
  ```
  extraction complete, relaunching via explorer.exe: ...Gantt AI.exe
  relaunch process started (via explorer.exe)
  update complete
  ```
  The live-update cycle on Windows works end to end: download → close → extraction → restart
  via `explorer.exe` → completion. Bug closed after 5 consecutive attempts/fixes, each driven by
  a different real log (§59 POSIX command on cmd.exe, §61 double quoting, §64 nested hidden
  Start-Process, §65 Mark of the Web, §66 launch from a script vs double click). TODO 34 closed.
  Details in `.github/agents/gantt-ai-expert.agent.md` §66.


## TODO 36

- Now that the live update has worked, could the updater be an exe instead of a script? Is it
  feasible? If there are critical issues, explain them so they can be discussed.
- Feature to add: in the sidebar search field, the ability to search by tag too — with the same
  text box, besides searching the ways it already does, it should also search the tags.

  **Point 1 (.exe updater)** — answered in chat, advised against: an unsigned `.exe` downloaded
  from the internet is subject to a STRICTER SmartScreen/reputation check than a script run by
  `powershell.exe` (a binary signed by Microsoft, already trusted by the system) — it would risk
  reintroducing the same type of block just solved in TODO 34. It would also need a separate
  build toolchain (C#/Go/Rust) for a single component of the app, with double maintenance
  compared to the rest of the project (JS/Neutralino). No code change made for this point.

  ✅ DONE part 2 (v1.17.22) — **search by tag**: `matchesSearch()` in `app.js` now also checks
  `node.tags` besides title/assignee/id. Implemented for Azure DevOps (`System.Tags`, a
  semicolon-separated string → array) — VERIFIED live: app started with a real build, 12,613
  nodes correctly reloaded from ADO+Trello with the new field in the WIQL query, no errors in
  the log; match logic also tested in isolation (case-insensitive, partial match, nodes without
  tags do not cause crashes). Also extended to the other 8 providers not verified live, on each
  one's equivalent native concept: `labels` (Jira/GitLab/GitHub/Shortcut/Linear via GraphQL),
  coloured labels (Trello — added `labels` to the fields query), native tags (YouTrack — added
  `tags(name)` to the query), `tags` (ClickUp). The same "not verified live" caution already
  used for these 8 providers throughout the session. Also updated the adapter contract in
  `providers.js` with the new `node.tags` property. Details in
  `.github/agents/gantt-ai-expert.agent.md` §67.

## TODO 37 (reported in chat, CRITICAL)
A real `updater.log` of the update cycle FOLLOWING the confirmation of TODO 34 showed
`installDir=C:\Windows\System32` — the update tried to extract the app's files into the Windows
system folder, failing only for lack of administrator permissions (no real damage, but a serious
warning sign).

  ✅ DONE (v1.17.23) — cause: a side effect of the TODO 34 fix itself. Restarting the app through
  `explorer.exe <path>` (introduced to solve the "Access denied" block) does not set the new
  process's working directory to the app's folder — Windows can default it to
  `C:\Windows\System32`. The detection of the installation folder (`getInstallDir`) relied on
  the `cd` command, i.e. exactly on that working directory — so at the first update cycle
  FOLLOWING a restart via File Explorer, the detection was wrong. Fixed by replacing the
  approach: now a single PowerShell call (which reuses the existing logic of walking up the
  process tree to find "Gantt AI") reads `Win32_Process.ExecutablePath` — the real path of the
  running executable, always reported correctly by the operating system regardless of how the
  process was started — and derives the folder from it by removing the file name. Also added an
  explicit safety check: if the detected folder were still inside `C:\Windows`, the update stops
  with an error instead of proceeding. Verified with isolated unit tests of the logic (folder
  extraction from a path, recognition of system folders) — not verified live on Windows in this
  environment, but the fix removes the fragile assumption (the process's working directory) that
  caused the problem, replacing it with a value Windows always guarantees to be correct. Details
  in `.github/agents/gantt-ai-expert.agent.md` §68.

## TODO 38 (reported in chat)
On Windows, the developer tools window always opens on its own when the app starts.

  ✅ DONE (v1.17.24) — cause: `enableInspector: true` in `neutralino.config.json`, left active
  from the development phase. On Windows, with this setting active, the engine used for the app
  window (WebView2) automatically opens the developer tools at startup instead of only making
  them available on request. Fixed by disabling the setting — the developer tools are not part of
  the experience intended for the end user. Details in `.github/agents/gantt-ai-expert.agent.md`
  §69.

**Correlation note**: this could also be the real explanation of the "mysterious startup with an
Azure DevOps window open" reported in TODO 27 and never solved for lack of details — a
non-technical user who sees an unknown window with technical text appear at startup might
describe it in different ways. Not confirmed, but worth checking whether that problem comes back
now that the developer tools are disabled.

## TODO 39 (reported in chat)
Request to carry all the improvements made to the live update (TODO 30/32/34/37) into the
document meant to be reused by another LLM on another application
(`docs/LIVE_UPDATE_PATTERN.md`), so that the future implementation is right at the first attempt
without redoing all the live debugging already done here.

  ✅ DONE (documentation only, no app version to release) — the document had stayed at its
  original version, prior to all the Windows bugs discovered in this session: it still described
  `cd`/`pwd` for the installation folder on Windows (the exact cause of TODO 37) and did not
  mention the other 4 real bugs at all. Thoroughly rewritten: added an opening section "Windows:
  implement it right the first time" summarising the 5 real bugs in order of discovery (POSIX
  syntax on cmd.exe, double quoting, nested Start-Process with a hidden window,
  Mark-of-the-Web/SmartScreen + relaunch via explorer.exe, installation folder from the working
  directory instead of from `ExecutablePath`), each with cause/symptom/fix; updated the detailed
  steps of the flow (installation folder detection, restart command, PID detection, script
  spawn) and the "contract" of the updater script with all the Windows-specific details (log as
  the first line, total try/catch, Unblock-File, retry on restart); added the explicit safety
  guard (refuse if the detected folder is inside `C:\Windows`) as an explicit recommended
  practice, not only implemented in Gantt AI's code. Also added the "meta-lesson": every fix
  attempted WITHOUT a real log was wrong or incomplete, every fix made AFTER reading a real log
  was right at the first try — with the explicit instruction to get a real log before writing a
  second speculative fix.


## TODO 40
Syncing a Jira project seems to have found a bug: it downloaded the tasks, but then got stuck on
the "downloading sprint structure" message for the project. This part needs to be made more
robust and errors handled, but it should also be investigated why in this case it got stuck and
did not go any further. As for error handling, after a certain time it must not stay stuck there
with the preloader — in that case the application had to be closed and reopened, not nice.

Another bug: on Windows the window-closing bug is still there — the window stays open for
seconds, at least 5, after clicking the X. This is not acceptable; rather use the workaround
used in the other app, described some time ago, i.e. hide the window immediately on clicking
the X and then let the exit happen asynchronously, more calmly.

  ✅ DONE (v1.17.25) — 1) **Jira sync stuck**: cause found in `jira.js` — `loadAllNodes()`
  downloaded each project's sprint calendar in a SEQUENTIAL loop (`for...await`), so a single
  slow project or one with an unreachable board blocked all the following projects; the progress
  message was shown only once at the start of the loop, so a merely slow load looked identical
  to one stuck forever. The calls to Jira Cloud (plain `fetch()`, unlike those to Server/Data
  Center already protected by the `curl` timeout in `nativefetch.js`) also had no time limit.
  Fixed: 1) all projects load their calendar in PARALLEL (`Promise.allSettled`) with a progress
  message updated at each completed project, and the failure of one no longer blocks the others;
  2) added an explicit 30s timeout on every Jira Cloud call (`fetchWithTimeout30s`), consistent
  with the one already present for Server/Data Center. 3) Also added a general safety limit in
  `app.js` (`loadFromADO`/`withLoadTimeout`): if the loading of ANY provider does not finish
  within 3 minutes, it is treated as failed instead of leaving the user stuck indefinitely on the
  loading screen — explicitly meeting the requirement that it "must not stay stuck there with
  the preloader". Not verified live against a real Jira instance in this environment (none
  available), only the syntactic/logical correctness was verified.
  2) **Windows window closing**: cause found — the existing safety timer (meant to force the
  exit within 5s in case of problems) systematically fired exactly at 5s, a sign that
  `Neutralino.app.exit()` (the "normal" exit path, already preceded by hiding the window
  immediately — the requested workaround was already implemented since TODO 10/29) hung
  specifically on Windows without ever resolving or failing, while on macOS/Linux it works
  correctly. Fixed: on Windows the exit goes straight to the forced termination mechanism (still
  safe, after `storage.flush()`) instead of waiting for the "normal" one that always hung; the
  general safety timer was also lowered from 5 to 2 seconds as a further margin, for all
  platforms. Not verified live on a Windows machine in this environment (it is not even possible
  to simulate the click on the X here, the Accessibility permissions are missing in this macOS
  development environment). Details in `.github/agents/gantt-ai-expert.agent.md` §70.

## TODO 41

A while ago a more sensitive zoom was requested, made faster by holding Shift. The better user
experience, however, is to keep it fast without key combinations, and more sensitive when Shift
is pressed.

  ✅ DONE (v1.17.26) — agreed, immediate change: inverted the exponential base of the horizontal
  zoom (Ctrl+scroll) — before 1.0015 by default/1.003 with Shift (slow→fast), now 1.003 by
  default/1.0015 with Shift (fast→precise). Also updated the in-app guide text in all 8
  languages, which still described the old behaviour.


## TODO 42
A Jira project was pulled down: the epics came down, but nothing shows inside them, even though
those epics are known to have child user stories, tasks, subtasks, bugs, etc. The parent-child
structure is not recreated, while with Azure it works.

- Also: write a whole series of proposals for new features to explore over time and decide what
  to bring in and when.

  ✅ DONE part 1 (v1.17.27) — cause: the gap was already documented in the header of `jira.js`
  but never solved. Jira links Epics and children in two different ways depending on the project
  type: "team-managed" projects (the most recent) use the standard `parent` field, already
  handled; "classic" projects (probably this case) instead use a custom field called "Epic
  Link", whose technical id varies from one Jira installation to another (not a fixed id such as
  `customfield_10014`, so it cannot be known in advance). Fixed: the field is now discovered
  automatically by looking for the standard Jira field TYPE for this purpose (stable on any
  instance, independent of the specific name or id), included automatically in the data request,
  and used as a fallback when the native `parent` field is missing. Its value is the Epic's KEY
  (e.g. "PROJ-1"), resolved to its internal id through a map built from the same data already
  downloaded in that load (every possible Epic is already among the results). Verified with a
  targeted test of the resolution logic (Epic/Story/Subtask simulated with realistic data from a
  classic project), not verified live against a real Jira instance in this environment.
  **Note**: only the WRITE side (moving an item between Epics in a classic project) remains not
  implemented — already explicitly flagged by `setParent()`, out of scope for this fix, which
  was about reading/displaying. Details in `.github/agents/gantt-ai-expert.agent.md` §72.

  **Part 2 (new feature proposals)**: answered in chat, no code change.


## TODO 42 (second entry with this number)

- For Jira handling, a fix: while it is syncing during a refresh, pressing ESC must stop the
  synchronisation and exit, keeping in the Gantt what has been synchronised up to that moment.
- For Jira, a numeric identifier is shown in the Gantt item's bar and in the sidebar, probably
  the item's id, but not the Jira id, which would be the most useful thing to see — e.g.
  PROJ-1234 instead of 453234234234 — so show the Jira id (which is also the one in the URL).


- Visual improvement of the Gantt bars: the bar should handle multiple lines, with the item's
  id shown at the top in TAG style (a box with rounded corners, but not too rounded — a sort of
  rectangle with rounded corners), only the border visible, the background the same as the bar,
  while the tag's border and text are the same colour. The title just below, starting from the
  left. Other information to put inside the bar may be considered later.
- The title font is not well defined: make it less bold (still bold but a bit less), and the
  edges look like CGI — something more defined is wanted.
- When zooming out and the bars become narrower, the text disappears; the text should be visible
  even when zoomed out quite far, possibly truncated so that it never overflows the bar, but even
  if only one letter fits it should be visible.

- Another thing: work items (of any provider) that only have a start date do not show in the
  Gantt. Implement a display mode for the cases where, the end being unknown, a bar is still
  shown with a width of at least 7 days that fades or is dashed, to make it clear that the target
  date or end date is missing.


  ✅ DONE (v1.17.28) — six distinct points, all in the same release:
  1) **ESC cancels the sync**: `loadFromADO()` now uses a "generation" counter — ESC during a
  visible synchronisation closes the overlay immediately and shows the previous data; if the
  abandoned provider still finishes later in the background, its result is discarded instead of
  silently overwriting what the user is looking at. It is not a real network interruption (no
  adapter supports abort), but the effect for the user — no longer being stuck — is the same.
  2) **The provider's real ID** (e.g. the Jira key "PROJ-1234") instead of only the internal
  numeric id: applied to the bar, the sidebar and the tooltip, using `node.externalKey` when
  present (it already existed in the data model for Jira/GitLab/GitHub/etc., never used for
  display — only ADO, which has no externalKey, still shows "#number").
  3) **Two-line bar redesign**: id tag in "border only" style (transparent background, the bar
  colour shows underneath, rounded but not pill-shaped corners) on the top line, title on the
  line below — when the bar is too short for two lines, it falls back to the previous one-line
  layout.
  4) **Less bold title font**: reduced by one level (from 700/600 to 600/500).
  5) **Real cause of the blur found and fixed**: the canvas did not take the screen's
  `devicePixelRatio` into account — on a Retina/HiDPI display the browser had to enlarge a
  low-resolution bitmap, producing blurred edges on ALL the drawing, not only the font. Fixed by
  scaling the drawing surface according to the real DPR (taking care to restore the scale after
  the temporary resize used by the PNG/JPG export, which must instead stay 1:1). Text truncated
  for lack of space now also always shows at least one character instead of disappearing
  entirely when there is not even room for the ellipsis.
  6) **Placeholder bar for missing dates**: an item with only a start date (no end or target)
  used not to be drawn at all. It now shows a bar of at least 7 days (or up to the target if
  present, more meaningful than an invented value), fading towards the right and with a dashed
  border to clearly signal that it is not a real duration — never draggable (the write side is
  unchanged, display/hover only).
  **Verified live**: started the real build against the maintainer's ADO/Trello data, with
  close-up screenshots confirming the new tag design (border/transparent background, right
  corners, lighter font) — and, by pure chance, one of the real items actually had only a start
  date, so the placeholder bar could be seen working on a real case, not just a simulated one.
  **Transparency note**: during the test the epic/state/project selection and the view position
  saved in the local `settings.json` were temporarily changed to make more bars visible —
  date/zoom were restored to reasonable values at the end, but the epic/state/project selection
  stayed "all selected" (there was no backup of the specific previous filter) — any
  customisations there will need to be set again. Details in
  `.github/agents/gantt-ai-expert.agent.md` §73.

## TODO 43
Jira still got stuck on the sprint GET for the project, and pressing ESC did not load the Jira
project downloaded up to that point. Also, pressing ESC while Jira is downloading removes the
screen, but then the download of the next batch reappears; instead, it should cancel the whole
download at that point.

  ✅ DONE (v1.17.30) — two distinct causes. 1) The overlay reappeared after ESC because the
  `onProgress` callback of `loadFromADO` was not aware of the cancellation: even after ESC
  incremented `loadGeneration` and hid the overlay, the promise of the now abandoned provider
  continued in the background and its callback still called `setLoading(true, ...)`. Fix: the
  callback captures `myGeneration` at call time and becomes a no-op if it no longer matches the
  current one. 2) "Jira sync stuck on the sprint GET": the existing timeouts were only per
  request, insufficient when many fast requests pile up on a project with many iterations —
  added an overall 60s timeout for fetching the sprint calendar per project (`Promise.race` in
  `jira.js`). Details in `.github/agents/gantt-ai-expert.agent.md` §75.

## TODO 44

Advanced planning

Baseline/plan comparison: save a snapshot of the current plan and compare it visually with the
current one ("ghost" bars to see deviations) — the feature that would be missed most compared
to a "serious" PM tool.
Critical path: automatically highlight the chain of activities that determines the project end
date.
Free dependencies between activities: not only the parent-child hierarchy, but "finish-to-start"
links between any activities (e.g. Task B cannot start until Task A finishes), with connecting
arrows on the Gantt. The killer idea here could be to use the links between items (for example
Azure has predecessor and successor, while Jira and others will have similar links), and it would
be great to be able to set them from Gantt AI and, through the integration, set them in the
providers too.
Workload management

Capacity/resource view: a panel showing the load per assignee over time, to spot overloads at a
glance.
Milestones as a standalone element: diamond markers independent of the bars, for point events
(e.g. "v2 release").
Daily productivity

Saved views: named filter combinations, recallable with one click (e.g. "Only my open tasks").
Bulk actions: select several rows and move dates or reassign in bulk.
Undo/redo for drag & drop and quick edits.
Configurable colouring: by assignee, by tag, or by the value of a custom field, not only by
provider.
Notifications and integrations

Desktop notifications for upcoming deadlines or late activities.
Summary on Slack/Teams when a date slips.

  ✅ DONE (v1.17.29) — implemented the first item of the list, "Baseline/plan comparison", chosen
  because it was explicitly flagged as "the feature that would be missed most" and because it is
  self-contained (unlike cross-provider dependencies, it does not require touching all the
  adapters). New "Baseline" button in the toolbar: it saves a snapshot of the current dates of
  each element (`storage.js`, new `baseline.json` file, independent of the live refresh cycle — it
  is never overwritten by a reload). When the comparison is enabled, each bar also shows a grey
  dashed "ghost bar" drawn BEFORE the real one (underneath, in drawing order) at the position of
  the saved baseline — where the dates match, the ghost stays covered by the real bar; where they
  have slipped, it sticks out on one side, without needing extra height in the row. **Verified
  live** rigorously: created a test case with a real gap between current dates and baseline
  dates on a real element, confirmed with close-up screenshots that the ghost bar appears exactly
  in the expected position, clearly distinct from the real one — a first verification attempt on
  a CONTAINER node gave a false negative (container rollup uses the children's dates, not its
  own, so the comparison must always be done on a leaf node — correct behaviour, just a badly
  chosen initial test). Details in `.github/agents/gantt-ai-expert.agent.md` §74.

  ✅ DONE (v1.17.30) — all the 8 remaining items implemented in full, on the explicit instruction
  not to choose a subset autonomously any more (if told to build everything, build everything).
  Critical path (simplified CPM, memoised DFS with an anti-cycle guard on `predecessors`). Free
  dependencies between activities: new `node.predecessors` field, writing to the provider
  through `setDependency()` (OPTIONAL contract in `providers.js`) — implemented for ADO (native
  `System.LinkTypes.Dependency-Reverse` relation, requires `$expand=relations`) and Jira
  ("Blocks" issue link, via `issuelinks`); on the other providers the UI explicitly reports "not
  supported" instead of failing silently. Capacity view: weekly table per assignee with a
  configurable threshold. Milestones: a leaf item with `rawStart === rawFinish` drawn as a
  diamond. Saved views: filter combinations that can be saved/recalled by name. Bulk actions:
  click/Ctrl/Shift selection on User Story rows + a floating bar for moving dates in bulk.
  Undo/redo: a generic undo/redo stack (`{label, undo, redo}`), wired to date drag, inline
  rename, bulk date shift, add/remove dependencies — every undo performs a real write to the
  provider again. Configurable colouring: `colorMode` (`item|assignee|tag|custom:<refName>`)
  applied in `usColor`/`usAccentColor`. Added the translations for all 8 languages (~61 new keys
  per language).
  **Verified live** with real data (authenticated Trello workspace): all the new toolbar buttons
  opened through real automation of the app (not just reading the code). Confirmed with real
  interaction: Critical path toggle, Capacity modal (empty state included), Saved views (save →
  toast → reapply → delete), Bulk actions + Undo/Redo together — a real date shift written to
  Trello was applied, then Undo and Redo performed the real inverse/direct write again with the
  right toasts. Also verified the opening of the "Colour bars by" menu with the 4 expected
  options. **Not verified with direct interaction** (code review only): the dependencies panel
  (requires hovering a bar's tooltip) and the visual effect of the colouring change on real bars
  — no errors in the touched code, but without direct observation of these two sub-cases.
  Dependency writes to Jira remain "provider not verified live" (no real Jira instance available
  in this environment), unlike ADO and Trello. Details in
  `.github/agents/gantt-ai-expert.agent.md` §75.


## TODO 46
Features must always be made visible everywhere (in-app help, tour, website, release notes), not
only developed in the code — a new absolute rule (see Phase 0bis in `docs/RELEASE_PROCESS.md`).
Retroactive work for the 9 features already released without this step (baseline in v1.17.29 +
the 8 features of TODO 44 in v1.17.30): critical path, dependencies, capacity, milestones, saved
views, bulk actions, undo/redo, configurable colouring, baseline.

  ✅ DONE (v1.17.31) — new Phase 0bis added to `docs/RELEASE_PROCESS.md` (mandatory for every
  future release), plus the complete retroactive work for all 9 features: 9 new sections in the
  in-app help (8 languages), 1 summary step in the guided tour (deliberately only one, not one
  per feature, so as not to distort a tour meant to stay short), 9 new cards on the website (8
  languages) and 5 new animated clips in the website gallery — REAL recordings obtained by
  driving the real app with an entirely fictitious 4-provider dataset (never real customer data,
  as per the standard already in use). Full technical details (temporary harness for the fake
  data, recording/frame extraction technique, gotcha with clicks on native dropdowns) in
  `.github/agents/gantt-ai-expert.agent.md` §76.

## TODO 47
1. Loading Azure DevOps again: the PAT pulls down some data, but nothing shows in the Gantt.
2. When something very large is loading, as in the case of Jira, and it is interrupted by
pressing ESC, it says the data was kept, but in reality nothing is loaded; it would be expected
to load at least the stories, features and epics loaded up to that moment.

  ✅ DONE (v1.17.32) — two distinct causes, both in the same pattern "a failed/cancelled load
  throws away good data instead of merely not adding new data". 1) `loadFromADO()` always
  replaced the whole `ALL_NODES` with only the nodes of the current attempt — a provider that
  failed (even just a transient network error, or the automatic refresh every 2 minutes)
  silently deleted its data already loaded successfully in a previous attempt, without any toast
  (background refreshes are silent by design). Confirmed by a real log: a successful load
  ("loaded 31 nodes from Azure DevOps + Trello") followed a few minutes later by a silent failure
  that wiped that data from the view. Fix: the nodes of a provider that failed in a given attempt
  are now kept from the previous attempt instead of disappearing. 2) The cancellation check (TODO
  43) discarded a load's results if `loadGeneration` no longer matched the starting one — but that
  counter is incremented at EVERY attempt, not only when something more recent has really
  replaced the results, so a load cancelled with ESC ALWAYS saw its own results discarded when it
  finished downloading in the background, even if nothing more up to date had arrived in the
  meantime. Fix: a new `lastAppliedGeneration`, compared instead of `loadGeneration` — a
  cancelled load still applies its results as soon as they are ready, unless something genuinely
  more recent has already replaced them. Also updated the text of the toast after ESC to reflect
  the real behaviour ("loading continues in the background...").
  **Only partially verified live**: confirmed that the app loads/starts correctly and that a real
  Azure DevOps failure (a PAT with reduced access on the org, a separate known cause) is handled
  well. The exact sequence "ESC on a long load → the data arrives later anyway" was NOT reproduced
  live end to end in this environment (ADO now fails too quickly for there to be a long load to
  cancel halfway, and there is no real Jira account configured) — correctness verified by reading
  the code, not by observing the exact scenario. A new direct test by the user on a genuinely
  long Jira load is recommended. Details in `.github/agents/gantt-ai-expert.agent.md` §77.

## TODO 48
Another thing: when moving a date, moving a bar or making any kind of change that affects an
item, the app should re-read that item's state from the provider and update the display. It is
not acceptable to have to wait for a refresh after 2 minutes to see a change to an item take
effect.

  ✅ DONE (v1.17.33) — the targeted refresh mechanism already existed since TODO 10.3
  (`refreshNodeFromAdo`, re-reads the authoritative state of ONE item right after a write,
  without waiting for the next background poll) but was wired only to the write paths prior to
  TODO 44 (date drag, rename, parent reassignment, quick creation). The paths added with TODO 44
  (bulk date shift, dependencies) did not call it at all, and neither did the undo/redo of date
  drag and rename (only the "forward" change was covered). Added the missing call in all these
  places. **Verified live** on a real Trello element: applied a bulk date shift and confirmed in
  the log ("targeted refresh OK for #...") that the refresh fires right after, then undid the
  change and confirmed that it also fires after the undo — before the fix it did not happen in
  either case. Details in `.github/agents/gantt-ai-expert.agent.md` §78.

## TODO 49
The new versions still pull down the Azure data, but nothing shows in the Gantt. Log attached:
[real user log from Windows: ADO and Jira loads always ending in a timeout after 180s, e.g.
"provider "ado" didn't finish loading within 180s", "12515 work items not found or inaccessible
(skipped)"]

  ✅ DONE (v1.17.34) — REAL CAUSE found live, different from the one assumed in the two previous
  releases (v1.17.32/33, which had still solved real problems, but not THIS one). Azure DevOps'
  batch endpoint (`workitemsbatch`) does not accept `fields` and `$expand` in the same request —
  it answers with "ConflictingParametersException". The call introduced by TODO 44 for the
  dependencies (`$expand: relations`) was always sent together with `fields`, so EVERY batch
  always failed with this error from the day it was added — not because of access problems. The
  existing recursive bisection mechanism interpreted this as "some inaccessible ids" and split
  recursively until requesting the items one by one: for an org with 12,500+ ids, this means
  thousands of individual HTTP requests instead of a few dozen batches — hence the constant
  timeout at 180s. The log message "12500 work items not found or inaccessible" was therefore
  misleading from the start. Fix: two separate requests per batch (one for the fields, one for
  the relations), merged client-side by id. Also fixed a related bug discovered in the same pass:
  the targeted refresh of an item after a write (TODO 48) did not request the relations, silently
  deleting an item's dependencies at every refresh — including right after adding one. Also
  improved the speed of the Jira sprint calendar (a project's boards fetched in parallel instead
  of one at a time). **Rigorously verified live** against the user's real Azure DevOps org (the
  same as the attached log): from 0 usable items and a constant timeout at 180s, to 0 bisections,
  12,528/12,528 items retrieved successfully, complete load in 10.5 seconds — the Gantt now
  correctly shows 5 projects, 102 Epics, thousands of real User Stories. Details in
  `.github/agents/gantt-ai-expert.agent.md` §79.

## TODO 45

The AI track (TODO 14, never developed)

A "plan check": given the team (number of people, roles) and the current backlog, an AI analysis
that flags risks of overload or unrealistic deadlines.
Automatic rewording of unclear titles/descriptions in work items.

## TODO 50

Two things: moving a user story inside another user story (for example with Azure), which must
be possible, does not happen. There can be several reasons: either there is a bug while doing
it, or, if the user story already has a parent, adding another one is not allowed. Indeed, the
correct flow for this behaviour is to check whether the user story is being moved inside another
item rather than to a position above or below it. In the first case, i.e. putting it inside
another one, check whether the user story being moved already has a parent; if it does, remove
it, and then link the parent to the new work item that hosts the story.

Another feature to implement: also showing the tasks contained in the story. The user story can
be expanded to see the tasks inside it, placed on the timeline like the other user stories.
Whether to show them can be chosen in the Level dropdown, so they can be hidden when a higher
level is needed, but when looking inside, it is useful to see the tasks too.

  ✅ DONE (v1.17.35) — two distinct parts. 1) Reparent bug: dragging a User Story onto another one
  computed the new parent as the parent OF the target User Story (it becomes a sibling) instead of
  the target User Story itself (it becomes a child) — when the two already shared the same parent
  (the common case), the computation matched the current parent and the drop was silently
  discarded as a no-op. The write to ADO (setParent) already correctly handled removing the old
  parent + adding the new one, no change needed there. Fix: dragging onto ANY row
  (Epic/Feature/User Story) now makes it a child of that row, uniformly. 2) Tasks as rows: new
  "Down to Task" option in the Level menu. Tasks are added in flattenTree() from a taskChildrenOf
  structure separate from childrenOf (never used by computeRollup), so showing/hiding them never
  alters the parent's aggregated dates/effort. isContainer extended to exclude Tasks too (bar
  draggable like User Stories). **Verified ONLY by code/data inspection** (not live interaction)
  at the explicit request of the user, who will test manually — 7205 real Tasks with valid
  parentIds confirmed in the dataset, the app loads without errors with the new option selected
  (4200+ rows, no crash). Details in `.github/agents/gantt-ai-expert.agent.md` §80.


## TODO 51

- On Mac, pressing Ctrl and left-clicking to pan shows a "Reload" item, but it should allow
  moving horizontally in the Gantt instead.
- Explain what it means when a bar has a red warning sign at its end; also add a tooltip when
  hovering that icon, to improve communication.
- Some tasks shown have a bar with start and finish, but then a dashed red bar continues up to
  "today", and it is unclear what it is. All these cases must be understandable to the user, so a
  tooltip explaining the case is needed here too — and in general it should be added in all the
  extra situations that are not explained.
- The in-app help has very small, hard-to-read text; it is also a very narrow window
  vertically. Widen it and redesign the in-app help, possibly with bigger, more readable text.
- The release notes reproduce the text written in the request and say "reported by the user".
  But this is a message that ends up in front of the end user, so the release notes should only
  describe the implementation made, rephrasing the request in a more neutral way if needed;
  otherwise they become a copy-paste of the request, which may not be as precise as a
  professional release note. The release note text must be produced professionally.

  ✅ DONE (v1.17.36) — four changes to the app + a process rule.
  1) **Ctrl+click on macOS**: Ctrl+click is the system secondary click, so the pan gesture opened
  the webview's native context menu ("Reload" item). The menu is now suppressed across the whole
  app except text fields (copy/paste) and debug mode (inspector); added Cmd+drag and right-button
  drag as convenient alternatives on Mac.
  2) **Indicators explained**: new `barVisualState()` + `barAnnotations()` model in app.js that
  recomputes from the same inputs as renderTracks() WHICH marks a bar has, and translates them
  into lines of explanation. Shown in the new "What you see on this bar" section of the tooltip
  (10 cases: delay, unknown duration, end from target, aggregated, Task row, milestone, target,
  baseline, critical path, progress).
  3) **Marks outside the bar**: the red delay band + triangle, the target interval and the
  baseline ghost bar lie BEYOND the range of hitTest(), so they could not be reached on hover —
  new `hitTestAnnotation()` + a dedicated `#annHint` hint with the concrete data (expected end
  date, days of delay, state). Consulted only when hitTest() finds nothing, so the main tooltip
  always wins in case of overlap.
  4) **In-app help redesigned**: from 720px/12.5px to 1080px/14px on two columns, a side index
  generated from the DOM (never a second list to maintain) with scroll-spy, live search that
  filters the sections, a new "Bar legend" section with pure-CSS swatches.
  5) **Release notes rule**: `docs/RELEASE_PROCESS.md` Phase 3 rewritten — never quote the
  user's message or write "reported by the user", always a neutral, professional rephrasing;
  traceability stays in the internal documents (this file and the agent doc). Applied from
  v1.17.36 onwards; the notes of the previous versions were not rewritten.
  **Verified live** on the real Azure DevOps org (4,636 items, "Down to Task" level): delay hint,
  tooltip section, help with index/search/legend, pan with Ctrl+drag and with the right button,
  no native context menu. Details in `.github/agents/gantt-ai-expert.agent.md` §81.

## TODO 51b (open — website carousel)

The website carousel (`website/index.html` → `#screenshots`) does not yet cover what is new in
v1.17.36 (indicator explanations, redesigned help). It requires a real recording with data made
up on purpose — not feasible in the session in which the feature was released, so it is tracked
here as Phase 0bis of the release process prescribes.



## TODO 52

- The top toolbar has accumulated a whole series of buttons and features; it may be time to
  redesign it and let it mature a bit. Analyse how to make the top part more usable and the
  features more understandable and reachable. One idea is a bar in the style of Office products:
  a tall bar with fairly tall buttons, icon and text underneath — but if there is a nice layout to
  redesign the toolbar, perhaps with modern libraries or something else, a proposal that
  impresses is welcome. Of course everything must follow the themes that can be chosen in the
  settings.


- It is unclear what the critical path button does; nothing seems to happen when it is clicked.

- Are the bar colours also subject to the themes? It would be nice to be able to change them
  according to the themes, at least as available palettes.

  ✅ DONE (v1.17.37) — three points.
  1) **Tabbed ribbon**: chosen together with the user among three proposals (tabbed ribbon /
  single-row ribbon / command bar with overflow) — the collapsible tabbed ribbon wins. 4 tabs
  (Home, Analysis, Share, App), groups with captions, icon-above-label buttons, a fixed header
  with brand + statistics. Collapsed by double-clicking the tab or the chevron, with a temporary
  overlay recall when collapsed; active tab and collapsed state persisted. No theme touched: the
  52 theme blocks define only CSS variables, and the ribbon uses the same ones. Control ids are
  unchanged, the existing JS wiring keeps working. Two bugs found LIVE during verification and
  fixed in the same release: `overflow-x:auto` on the ribbon panel created a clipping context
  that cut off the filter dropdown menus (now the groups wrap instead of scrolling), and
  `applyTheme()` rewrote the whole innerHTML of the theme button, wiping its new label.
  2) **Critical path**: it was not broken, it was silent — with no dependencies the algorithm
  degrades to the single longest element, almost always outside the framed portion of the
  timeline. Now: a toast with the number of elements and total days, the view moves to the first
  element of the chain, and two distinct messages for the "no dependencies" and "dependencies
  present but no chain" (size < 2) cases, with an indication of how to proceed.
  3) **Bar palettes**: `BAR_PALETTES` with 8 choices, default unchanged ('classic' = the
  historical pastels). 'theme' has no hardcoded colours: it reads --blue/--green/--purple/
  --yellow/--orange/--red/--cyan of the active theme and normalises them to the lightness of a
  fill, memoising on family+mode. `darkenForBadgeText()` extracted from PASTELS_LIGHT because
  the contrast correction for small text applies to any palette. Swatch preview in Settings
  generated from the real colours.
  **Verified live** on the real ADO org (4,636 items): tabs, collapse/expand and temporary
  recall, filter dropdowns, critical path messages, palette change with bars updated instantly.
  Details in `.github/agents/gantt-ai-expert.agent.md` §82.

## TODO 52 (second part)

Improvements:
- When hovering the arrows that connect the bars, they should light up to show which one is
  being followed, because in some cases where there are several lines they overlap and cannot
  be told apart.
- The Support button should always be visible: put it in the statistics area at the top, before
  or at the end of that section.
- In the left sidebar, epics and features have icons that make the type immediately
  recognisable, while user stories and tasks below have no icons — they must have them too.
- Add the ability to change the assignee of user stories or tasks from the modal that opens for
  the bar: choose from a dropdown, with typing and real-time search, then a small tick button to
  confirm.


- The Capacity window could be pinned; when pinned it would go to an area — perhaps a right
  sidebar that becomes the place for pinned widgets. Specifically for the capacity widget, it
  should update in real time if an assignment is changed.

- Some bars do not show the modal, and it is unclear why; they seem to be those created with
  the default 7 days that have no start and end.

  ✅ DONE (v1.17.38) — six points.
  1) **Dependency arrows**: renderTracks() now STORES the geometry of each polyline
  (`depConnectors`), `hitTestDependency()` finds the one within 6px of the cursor and redraws it
  in orange with a halo; the hint reuses `#annHint` and names the two linked elements.
  Precedence is arrow > row indicators: verified live that the opposite order showed the delay
  explanation while the dependency was highlighted.
  2) **Support always visible**: moved from the App tab to the ribbon header next to the
  statistics (`.head-donate-btn`), so it is visible with any tab and with the ribbon collapsed.
  3) **Type icons**: `buildLabels()` limited the icon to Epic/Feature; TYPE_ICONS already had
  User Story and Task. Now every row has its own icon.
  4) **Assignee from the tooltip**: new OPTIONAL method `patchAssignee(project,id,identity)` in
  the providers.js contract, implemented in ado.js; `assigneeKey` (uniqueName/email) is now kept
  on ADO nodes because the display name is not a reliable identifier for writes. UI: the
  Assignee row becomes an editor with real-time search over the people already present in the
  data, a confirm button, optimistic write with rollback and an undo entry. **Verified live with
  a real write to ADO followed by Ctrl+Z** (both PATCHes in the log).
  5) **Pinned widgets**: new `#widgetDock` column INSIDE `.gantt-wrap`, so that pinning takes
  width from the canvas instead of covering it (`resize()` needed at each toggle).
  `renderCapacityInto(wrap, threshold, weeksBack, weeksForward)` extracted to serve both the
  modal and the widget; `renderPinnedWidgets()` called from rebuildView() and after every
  assignee change. State persisted in `pinnedWidgets`.
  6) **Bars without a tooltip**: CAUSE FOUND. `showTooltip()` positioned the window using the raw
  `dateToX(r.finish)`. `diffDays()` on a missing date does not give NaN but 1970
  (`new Date(null)`), so x was hugely negative and the tooltip ended up off screen — open but
  invisible. It affected EVERY bar without its own end date (7-day placeholders and bars that
  reach only the target): 1,577 elements out of 12,246 in the real dataset. Fix: the same
  fallback `r.finish || r.target || addDays(r.start,7)` used by renderTracks/hitTest. Details in
  `.github/agents/gantt-ai-expert.agent.md` §83.

## TODO 53
A feature for the arrows connecting the dependencies: clicking the arrow or the line should move
to the linked bar, and clicking again should return to the initial bar — jumping (animated, with
a bounce-like ease) between one bar and the other, to see which task or issue is linked to which.
Also, if it is not visible or explicit, show the dependency type when hovering the line.

  ✅ DONE (v1.17.39) — two parts.
  1) **Animated jump**: clicking a connector → `jumpAlongDependency()` brings the view to the
  other end with `animateViewportTo()` (requestAnimationFrame + easeOutBack, ~520ms: the slight
  overshoot IS the requested "bounce" and makes it obvious that the view has moved). Clicking
  again goes back: the toggle state lives in `depJump` {predId, succId, at}. The first click
  always goes to the PREDECESSOR, because the arrow enters the successor and the other end is
  what is being looked for. If the opposite end is not among the visible rows (filter or
  collapsed parent), a notice is shown instead of doing nothing. No conflict with the other
  canvas gestures: a single click there never did anything (opening the item has been a double
  click since v1.8.2) and a line always sits over empty space.
  2) **Dependency type in the hint**: two meta lines in the box — "Type: finish → start
  (finish-to-start)" with the provider's name, and the reminder that the arrow is clickable;
  "pointer" cursor over the line. Today the type is always FS because it is the only one the app
  creates and it is the semantics of the native links used (Predecessor/Successor in ADO,
  "Blocks" in Jira): the place to really read it from the link, should others be supported one
  day, is `dependencyHint()`.
  **Verified live** on a real dependency in the ADO backlog (#117743 → #121622): type and titles
  on hover, animated jump to the predecessor with a confirmation toast, return to the successor
  at the next click.

## TODO 54
- The pinned widgets sidebar should be resizable like the left sidebar.
- The left sidebar has an expansion limit, but it should be expandable even more: the user
  chooses how wide.

  ✅ DONE (v1.17.40) — two parts.
  1) **Resizable dock**: `#dockResizeHandle` + `setupDockResize()`, the same scheme as the left
  sidebar with one difference worth remembering — the handle is on the LEFT edge of the dock
  (the side bordering the Gantt), so the mouse delta must be SUBTRACTED from the initial width,
  not added. Width persisted in `dockW`, min 220px, max 70% of the window; at the end of the drag
  `renderPinnedWidgets()` is called so that the Capacity table shows more (or fewer) weeks in the
  new space.
  2) **Sidebar without a fixed ceiling**: `LABEL_W_MAX = 640` was a developer's decision. Now
  `labelWMax()` returns 85% of the window width. It is deliberately not unlimited: the handle
  lives on the right edge of the sidebar, so a full-screen sidebar would also take away the way
  to make it smaller.
  **Verified live**: dock dragged from 340 to 683px (value persisted in settings.json) with
  canvas and table redrawn, sidebar taken to 1022px, well beyond the old limit.



## TODO 55
- Improve the capacity section: the date format must match the format of the selected language,
  and right under those dates, the sprint, if present, should be shown, so it is clearer.
- Add a button to the right and left sidebars to collapse them and reduce them to the minimum,
  leaving only a small portion visible.

  ✅ DONE (v1.17.41) — two parts + two fixes that emerged during verification.
  1) **Capacity headers**: `formatWeekLabel()` uses `Intl.DateTimeFormat` with the app's
  language (not the system's) — before it was a `slice(5)` that gave "MM-DD"; falls back to the
  old format if a language were not supported by Intl. `sprintForWeek()` picks the iteration
  with the LARGEST overlap with the week (a week can straddle two sprints) and filters on
  `projectFilterSet`, like the ruler's bands.
  2) **Pane collapse**: `setPaneCollapsed('label'|'dock', bool)` adds the `.pane-collapsed` class
  (width forced to 30px, content and handle hidden); state persisted and previous width kept
  because the CSS does not touch `--label-w`/`--dock-w`. They are deliberately NOT reduced to 0:
  both the button and the handle live inside the pane, so at zero width it could no longer be
  reopened with the mouse.
  3) Fix: Esc did not close the Capacity and Dependencies modals (they were the only two
  missing from the ESC handler's list).
  4) Fix: when changing language, the Capacity table stayed in the previous language — it is
  generated HTML, not covered by the `data-i18n` pass; now the language change calls
  `renderPinnedWidgets()` and also redraws the modal if open.
  **Verified live**: headers "20 lug / Sprint 8" in Italian and "Jul 20 / Sprint 8" in English
  with an immediate update on language change, collapse and reopening of both panes with the
  canvas resized. Details in `.github/agents/gantt-ai-expert.agent.md` §85.

## TODO 56

In the bar's modal, other information must be editable too, for example the sprint: the
iteration path for Azure and the sprints in the other providers. Of course, after the change it
must update to show the change immediately.

  ✅ DONE (v1.17.42).
  New OPTIONAL method in the contract: `patchIteration(project, id, iteration)`. It receives the
  whole iteration OBJECT (not a string) because each provider uses a different part of it: ado
  writes the path (with the project at the start — `iteration.path` is relative, see
  apiIterationRelativePath), jira POSTs on the sprint's id. `null` = remove from the sprint
  (ado: the project root, which is the default iteration, because the field cannot be empty;
  jira: backlog). Implemented in ado.js (verified) and jira.js (NOT verified, no account — also
  added `externalId` to Jira iterations because the Agile endpoint moves by sprint id, not by
  name).
  UI: the tooltip's "Sprint" row clickable like the assignee one, a list of the iterations of
  ONLY that element's project (the same "Sprint 1" exists in different projects with different
  dates — the same rule as findIterationForNode), with dates next to the name, real-time search,
  confirmation, optimistic write with rollback and an undo entry. After the write:
  `rebuildView()` (not just buildLabels — changing sprint can make the row enter/leave the active
  Sprint filter) + `refreshNodeFromAdo()`, which re-reads the item with the iteration calendar:
  for a User Story without its own dates, start/finish DERIVE from the sprint, so the bar moves
  on its own. Condition for showing the editor: the provider exposes the method AND the project
  has at least one iteration.
  **Verified live** on #113862 of the real ADO org: moved from Sprint 8 to Sprint 9, tooltip
  updated, brought back to Sprint 8 with Ctrl+Z (both PATCHes in the log).


## TODO 57
From the modal it must also be possible to change the item's state, with the same idea of
showing the update immediately, in the modal, in the bar colours and in the sidebar.

  ✅ DONE (v1.17.43).
  Two new OPTIONAL methods in the contract: `patchState(project, id, state)` and
  `fetchStates(project, type, id)`. The second is the non-obvious part: the allowed states CANNOT
  be deduced from the loaded data, they depend on the project's process (Agile/Scrum/CMMI or
  inherited) and on the type, so two projects of the same org have different sets. ado.js asks
  `workitemtypes/{type}/states` for them (with colours) and memoises them per project+type;
  app.js falls back to the states observed in the data if the call fails. jira.js: the state is
  NOT a field — it is a workflow TRANSITION; the adapter reads `/issue/{id}/transitions` and runs
  the one leading to the requested state (NOT verified).
  UI: a "State" row in the tooltip with a coloured dot, the same mechanics as assignee/sprint.
  After the write, `rebuildView()` updates the tooltip, the state stripe on the bar and the pill
  in the sidebar together (all from stateColor()), then `refreshNodeFromAdo()`; with an active
  State filter the row can leave the view.
  **Verified live** on #113862 of the real ADO org: real list of states (New/Active/Ready for
  test/Closed/Removed with the ADO colours), change to "Active" with an immediate update of
  tooltip and colours, back to "Ready for test" with Ctrl+Z (both PATCHes in the log).

## TODO 58
- Dashed bars too (those with only the start date set) must be movable, and in that case only
  the start date is updated.
- A possible bug in something requested long ago: when a task, or any row, did not yet have a
  bar (i.e. it did not have at least the start date), double-clicking in the central part of the
  Gantt created a bar, setting the start date on the item; without other information such as the
  end date, it becomes a 7-day dashed bar.

- Dashed bars without an end date must accept confirming the end date by dragging the end of the
  dashed block. For example it can be moved one day forward or back, setting that end date, or,
  by clicking on the day where it already is (like a null drag & drop), that date is confirmed.

  ✅ DONE (v1.17.44) — three points + two side fixes.
  1) **Draggable placeholder bars**: `getBarGeom()` returned early with
  `if (!r.start || !r.finish)`, so a bar without an end had NO drag region. It now uses the same
  effective end as the drawing (`r.finish || r.target || start+7`) and returns
  `isFallbackFinish`. In the move, `node.rawFinish` is updated only if a real end exists, and
  commitBarDrag includes `finish` in the fields only if it is not null (writing null would break
  the PATCH, see point 5).
  2) **Double click**: writes ONLY the start (before, start+finish+target at 3 days) and applies
  to every leaf row (User Story AND Task — since TODO 50 Tasks are rows). Also fixed the opening
  branch: the condition was `r.start && r.finish`, so on a placeholder bar the double click fell
  into creation and rewrote its start instead of opening the item.
  3) **Confirming the end from the right edge**: on a placeholder bar the `resize-finish` drag
  starts from the FABRICATED end (otherwise `addDays(null,n)` = 1970) and a release with zero
  movement is NOT a no-op: it confirms that date as the real end.
  4) Quick creation had no undo entry: added.
  5) **`patchDates` could not clear a field**: ADO answers 400 "Value cannot be null" to
  `{op:'add', value:null}`; `{op:'remove'}` is needed. Found while trying the undo of point 4.
  **Verified live** on real ADO: double click on a row without dates (log: "quick bar started
  ... no finish yet") with the dashed bar appearing, and clearing of the date fields (used to
  restore the test item). The drag of a dashed bar was **NOT observed live**: in this session the
  app window stopped receiving keyboard events (sidebar search unusable) and the real
  placeholders were outside the visible branch; a control drag on a normal bar confirmed that the
  existing path was not touched.


## TODO 59

Some restyling of the modal. It looks a bit small: the first requirement used roughly 1/6 of the
screen, but since several pieces of information have been added, it should probably be bigger.
The font is also small; it should become a bit bigger, and the editable fields, the search text
boxes and everything in there should all be a bit more substantial, to be more readable. Also,
some texts placed at the bottom exceed the height of the window. So the window should be a bit
wider too.

The "expand all" button must have a Font Awesome icon, so that the application has a consistent
graphic mood — in this case, and also for the small arrow that collapses the sidebars, which is
not a Font Awesome icon; it should be a proper graphic icon.

  ✅ DONE (v1.17.45).
  1) **Bigger tooltip**: 440px→min(560px,44vw), base font 12→13, title 14.5→16.5, badges, field
  table, notes and attachments enlarged; editable fields (assignee/sprint/state search inputs,
  list items, confirm button) with more padding and bigger text.
  2) **Text cut off**: `.tooltip` had `overflow:hidden` with `max-height:min(70vh,620px)`, so the
  excess content disappeared; now `overflow-y:auto` + `max-height:min(78vh,760px)`. And the
  vertical clamp in showTooltip started from 56px: a box taller than the window still sat there,
  breaking through the bottom edge — now `Math.max(8, Math.min(vh-th-12, ty))`.
  3) **Icons**: `fa-angles-down`/`fa-angles-left` ARE Font Awesome, but rendered thin and grey
  they read as typographic « ». Replaced with solid icons (`fa-square-plus`/`fa-square-minus` for
  collapse/expand all, `fa-square-caret-left|right` for the panes) and `.pane-collapse-btn` now
  uses the accent colour at 15px instead of grey at 11px.
  Note: the lesson is not technical but perceptual — a thin monochrome glyph does not "read" as
  an icon next to the app's other coloured icons, even when it comes from the same library.
  4) Side effect: `updateCollapseAllBtn()` wrote "Espandi tutto"/"Collassa tutto" hardcoded in
  Italian — it was the only button that did not change language; it now uses the existing i18n
  keys.
  **Verified live**: tooltip in the new size with enlarged fields, and the two icons in their new
  form.
