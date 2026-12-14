# Gantt AI — Release Notes

*Italian version: [docs/it/RELEASE_NOTES.md](it/RELEASE_NOTES.md). Each version is also available in 8 languages in [docs/release-notes/](release-notes/).*

---

## v1.17.45 (July 2026)
**UX IMPROVEMENT - A bigger, more readable info box, and two icons redone**

**What changed**:

*A bar's info box grows with what it holds.* It was sized when it showed half of today's
information: 440 pixels wide, 12-pixel text. Since then it gained an editable state, sprint
and assignee, the explanations of the bar's marks, and attachments. It is now up to 560 pixels
wide, the base text moves to 13, the title to 16.5, and the field table has more room. The
editable fields — the assignee, sprint and state search boxes, their lists and the confirm
button — are taller and set in larger type, so they read easily and are easy to hit with the
mouse.

*Text is no longer cut off.* With a lot of information the content could exceed the window's
height, and the part at the bottom — precisely the recently added explanations — stayed
outside with no way to reach it. The box now never exceeds the usable screen height and
scrolls inside itself, and its position is kept within the window's edges regardless.

*Two icons redone.* The button that expands and collapses the whole hierarchy, and the arrows
that shrink the side panes, used thin gray glyphs that read like the typographic « » marks
rather than icons. They are now solid icons in the theme's accent color, in line with the rest
of the interface. In the same pass that button stopped being the only one with its label
hardcoded in Italian: it now follows the selected language like everything else.

**Notes**: verified live against the real Azure DevOps organization used for development: the
info box at its new size with the enlarged editable fields, and both icons in their new shape.

---

## v1.17.44 (July 2026)
**FEATURE + BUG FIX - Dashed bars become editable: they move, they close, and a double-click
creates one**

**What changed**:

*Dashed bars can be dragged.* An item with only a start date is drawn as a faded, dashed
seven-day bar: a duration openly still undecided. Until now that bar was inert — no dragging,
no grabbable edge — because the drag-region calculation bailed out as soon as the finish date was
missing. The geometry now uses the same effective finish the bar is drawn with: moving the bar
changes only the start date (no finish is invented), and its left edge does the same.

*Confirming the finish from the right edge.* Dragging a dashed bar's right edge picks the
finish date, which from then on is real and the bar turns solid. Releasing without moving is
not an empty gesture: it confirms as the finish exactly the day the bar already ended on, which
is the most direct way to close a bar while leaving it where it is.

*Double-clicking a row with no bar.* It now sets only the start date, producing the seven-day
dashed bar instead of inventing a three-day finish nobody chose. It works on any leaf row, User
Stories and Tasks alike: since Tasks got rows of their own, limiting the shortcut to User
Stories left half of them out. Epics and Features stay excluded — their dates are the sum of
their children. Also, double-clicking a dashed bar now opens the item, like any other bar:
before, it fell into the creation branch and rewrote its start date.

*Undo for quick-create.* It was the only write with no undo entry: created by mistake on the
row next to the one you meant, the only remedy was cleaning the field up on the provider. It is
now undone with Ctrl+Z like everything else. Making that work also required fixing how a date
is cleared: Azure DevOps rejects a null value ("Value cannot be null") and wants the field's
remove operation instead.

**Notes**: verified live against the real Azure DevOps organization used for development: the
double-click on a row with no dates — the log showing only the start date being written, and
the dashed bar appearing as a result — and the clearing of date fields, used to put the test
item back exactly as it was. Dragging a dashed bar (moving it and confirming its finish) was
verified by code inspection only: in this session the app window stopped receiving the keyboard
events needed to reach the test item, while a control drag on a normal bar confirmed the
existing behavior is untouched.

---

## v1.17.43 (July 2026)
**FEATURE - Change the state straight from a bar's tooltip**

**What changed**:

*Editing the state.* After the assignee and the sprint, an item's state can now be changed
from the tooltip too: a new "State" row opens the list of states, filtered as you type, with a
button to confirm. The change is written to the provider immediately and can be undone with
Ctrl+Z like any other.

*The states offered are the ones actually allowed.* They are not inferred from the states seen
in the already-loaded data, but requested from the provider for that item type in that
project: on Azure DevOps they depend on the project's process — Agile, Scrum, CMMI or a custom
inherited process — so two projects in the same organization can legitimately offer different
sets, and offering a state the process doesn't allow would only produce a rejected write. The
list arrives with the colors defined by the provider itself, and is requested once per project
and type. If the request fails, it falls back to the states observed in the data: an imperfect
list beats no choice at all.

*Immediate update everywhere.* Once confirmed, the tooltip, the bar's color and the state pill
in the sidebar all update together, and the item is re-read from the provider to confirm its
real state. If a State filter is on, the row may leave the view, because it no longer matches.

*Other providers.* Like dependencies, the assignee and the sprint, this is an optional
capability: the row stays read-only where a provider doesn't expose it. It has also been wired
for Jira, where changing status is not a field write but a workflow transition: the adapter
asks for the transitions available on that issue and runs the one that lands on the requested
status, saying so explicitly when none does. With no real Jira account available, that path
remains unverified.

**Notes**: verified live against the real Azure DevOps organization used for development, on a
genuine item: the state list fetched from the project's process (New, Active, Ready for test,
Closed, Removed with Azure DevOps' own colors), moving from "Ready for test" to "Active" with
the tooltip, bar color and sidebar updating immediately, and back to the original state by
undoing — both writes recorded in the log.

---

## v1.17.42 (July 2026)
**FEATURE - Change the sprint straight from a bar's tooltip**

**What changed**:

*Moving an item to another sprint.* The tooltip's "Sprint" row is now editable, just like the
assignee: it opens the list of iterations belonging to that item's own project, each with its
dates, filtered as you type, with a checkmark button to confirm. The change is written to the
provider immediately — on Azure DevOps it sets the work item's Iteration Path — and can be
undone with Ctrl+Z like any other change.

The list offered is always that item's project calendar, never a global one: the same
"Sprint 1" exists in different projects with completely different dates, and showing them
together would be an invitation to get it wrong. The dates next to each entry serve the same
purpose, and make it obvious when you are moving an item into the past.

*Immediate update.* After confirmation the item is re-read from the provider and the view
rebuilt: the row shows the new sprint at once. For an item with no dates of its own — which
was therefore inheriting them from its sprint — the bar moves to the new period by itself. If
the Sprint filter is on, the row may leave the view, because it no longer matches.

*Other providers.* Writing the sprint is an optional provider capability, like dependencies
and the assignee before it: the row stays read-only where a provider doesn't expose it, or
where the project has no iteration calendar to choose from. Beyond Azure DevOps it has also
been wired for Jira, through the Agile endpoint that moves an issue into a sprint; with no real
Jira account available, that path remains unverified, like the rest of the Jira adapter.

**Notes**: verified live against the real Azure DevOps organization used for development, on a
genuine item: moved from Sprint 8 to Sprint 9, re-read with the new sprint shown in the
tooltip, and put back to Sprint 8 by undoing — both writes recorded in the log.

---

## v1.17.41 (July 2026)
**UX IMPROVEMENT - Capacity headers in the selected language with the sprint shown, and
collapsible side panes**

**What changed**:

*Capacity headers.* The table's columns labelled each week with a bare "07-20", a format half
the world reads the other way round. The week's start date now follows the selected language —
"Jul 20" in English, "20 lug" in Italian — and changes immediately when you switch language,
with nothing to reopen. Below the date, the sprint covering that week is shown too, so a column
tells you at a glance not just when, but which iteration you're in. When a week straddles two
sprints the one covering most of it wins, and only sprints from the currently selected projects
are considered.

*Collapsible side panes.* Both the Epic / Feature / User Story list and the pinned-widgets
column now have a button that shrinks them to a thin strip, handing all the space back to the
chart, and reopens them at the width they had before. The state is remembered between runs. The
strip deliberately stays visible and clickable: a pane closed entirely would take the means of
reopening it along with it, since both the button and the resize handle live inside it.

*Fixes surfaced while verifying.* The Esc key did not close the Capacity and Dependencies
windows, unlike every other one; now it does.

**Notes**: verified live against the real Azure DevOps organization used for development:
headers in Italian and English with their respective formats and the sprint under the date,
updating immediately on a language switch, and closing and reopening both panes with the chart
resizing accordingly.

---

## v1.17.40 (July 2026)
**UX IMPROVEMENT - Widths decided by whoever uses the app: resizable widget column and a
sidebar with no fixed cap**

**What changed**:

*Resizable widget column.* The right-hand column holding pinned widgets can be widened and
narrowed by dragging its left edge, exactly like the left sidebar. The chosen width is
remembered between runs, and the Capacity table redraws into the new space, showing more weeks
as the column grows.

*Sidebar with no fixed cap.* The Epic / Feature / User Story list stopped at 640 pixels — a
threshold decided during development that stayed cramped with long titles. The limit is now
relative to the window: it can reach 85% of its width. It is deliberately not unlimited — the
resize handle lives on the sidebar's right edge, so a full-screen sidebar would take away the
means of shrinking it again.

**Notes**: verified live against the real Azure DevOps organization used for development: the
widget column dragged from 340 to 683 pixels with the Capacity table redrawing over the extra
weeks and the chart shrinking accordingly, the value found again in the saved settings; the
sidebar taken to 1,022 pixels, well past the old limit.

---

## v1.17.39 (July 2026)
**FEATURE - Dependency arrows become navigable: animated jump between the two linked items,
and the link type spelled out**

**What changed**:

*Jumping from one end of a link to the other.* Clicking a dependency arrow moves the view to
the other linked item with a short bouncing animation, and a message confirms which item you
landed on; clicking the same arrow again takes you back. You can walk a dependency chain back
and forth without hunting for where the predecessor ended up — which is usually outside the
visible slice of the timeline, and is exactly why an arrow used to run off the edge of the
screen without leading anywhere in practice. If the linked item isn't among the visible rows
because a filter excludes it or a collapsed parent hides it, that is said explicitly instead
of leaving the click with no effect.

*Link type.* The box that appears when hovering an arrow now also states what kind of
dependency it is — finish-to-start — and which provider the link comes from. It is the only
type the app creates, and it is the semantics of the native links it builds on (Predecessor/
Successor on Azure DevOps, "Blocks" on Jira): stating it removes the need to infer it from
the shape of the arrow. The same box points out that the arrow is clickable, and the cursor
changes shape over it.

**Notes**: verified live against the real Azure DevOps organization used for development, on
a genuine dependency between two backlog items: the type and both titles appearing on hover,
the animated jump to the predecessor with its confirmation message, and the return to the
successor on the next click.

---

## v1.17.38 (July 2026)
**BUG FIX + FEATURE - The tooltip missing on one bar in eight, reassigning from the tooltip,
readable dependencies, pinnable widgets**

**What changed**:

*The missing tooltip.* Hovering some bars showed nothing at all. It affected every item
without a finish date of its own: those drawn as 7-day placeholders and those ending on a
Target Date alone — 1,577 items out of 12,246 in the real dataset where it was reproduced,
roughly one bar in eight. The tooltip was in fact opened, but positioned outside the window:
its placement used the raw finish date, which those bars don't have, and a missing date does
not produce an obvious error — it produces 1 January 1970, i.e. a coordinate hundreds of
thousands of pixels to the left of the screen. Placement now uses the same effective finish
date the bar itself is drawn with.

*Reassigning from the tooltip.* The tooltip's "Assignee" row is now clickable: it opens a
search box listing the people already present in the loaded data, filtered as you type, with
a checkmark button to confirm. The change is written to the provider immediately and can be
undone with Ctrl+Z like any other. It is an optional provider capability: Azure DevOps
implements it today, and where it's missing the row stays informational as before.

*Readable dependencies.* Hovering a connector arrow lights the polyline up in orange with a
glow, and a message names the two items it links, with their real titles. Where several
arrows crossed, there was no way to tell which line you were following.

*Pinnable widgets.* The Capacity window now has a "Pin to the right" button that moves the
table into a permanent side column: the Gantt shrinks rather than being covered, and the
content refreshes by itself on every filter or assignment change. That column is meant as the
home for pinned widgets, of which Capacity is the first.

*Recognizable rows.* In the sidebar, User Stories and Tasks now show their own type icon too:
previously only Epics and Features had one — the two least numerous categories.

*Support button always reachable.* It moved into the header next to the statistics, so it
stays visible whatever tab is active and even with the ribbon collapsed.

**Notes**: verified live against the real Azure DevOps organization used for development: the
tooltip appearing on a placeholder bar that previously showed none, reassigning a real item
and then confirming the undo (both writes recorded in the log), highlighting a real dependency
arrow, pinning and unpinning the Capacity widget with the canvas resizing accordingly, type
icons on the rows and the Support button in the header. The pinned widget's automatic refresh
was observed on a filter change; the immediate recalculation after a reassignment goes through
the same function but was not observed producing a different number on screen.

---

## v1.17.37 (July 2026)
**UX IMPROVEMENT - Tabbed ribbon, a critical path that answers back, theme-aware bar
palettes**

**What changed**:

*Tabbed ribbon.* The top bar held some twenty commands in a single flat row with no grouping,
already wrapping onto two lines below 1600 pixels. Commands are now organized into four tabs
— Home (filters, hierarchy, navigation, undo/redo), Analysis (critical path, capacity,
baseline), Share (export and saved views) and App (theme, settings, guide, support) — as
large icon-and-label buttons collected into captioned groups. The header stays visible at all
times with the plan statistics. Double-clicking a tab (or the chevron on the right) collapses
the command strip and gives the height back to the Gantt: while collapsed, clicking a tab
shows it for a moment and it closes itself on the first click outside. The active tab and the
collapsed state are remembered between runs. The whole ribbon is built on the theme
variables, so it adapts by itself to all 26 available themes, in both light and dark
variants.

*Critical path.* The button lit an orange border on a chain of bars that, in practice, was
almost never inside the visible slice of the timeline: from the user's side, nothing visibly
happened. Every activation now reports how many items were highlighted and how many days the
chain spans, and the view jumps to the first item on the path. More importantly, the two
cases where a critical path genuinely does not exist are now stated outright instead of being
left to interpretation: no dependencies set between tasks at all, or dependencies that exist
but form no chain among the loaded items. In both cases the message says what to do next.

*Bar palettes.* Until now the bars always used the same fifteen pastels, identical on every
theme: a black-and-yellow theme and a warm-gray theme showed exactly the same pale blues.
General settings now offer a palette choice, with a preview of the actual colors: the classic
pastels (unchanged default), six themed palettes — vivid, muted, ocean, sunset, forest,
monochrome — and "Automatic", which derives the colors from the active theme's own hues, so
switching theme changes the Gantt too.

**Notes**: verified live against the real Azure DevOps organization used for development
(4,636 items): navigating the four tabs, collapsing and expanding the command strip including
the temporary peek, opening the filter dropdowns, the critical-path messages, and switching
palette with the bars updating immediately. The verification also surfaced and fixed a defect
introduced by this same release: the command strip was clipping the filter dropdowns at its
own bottom edge.

---

## v1.17.36 (July 2026)
**UX IMPROVEMENT - A Gantt that explains itself: annotated indicators, redesigned in-app
guide, horizontal panning on macOS**

**What changed**:

*Horizontal panning on macOS.* On a Mac, Ctrl+click is the system secondary click, so the
documented gesture for moving through time popped up the webview's native context menu
instead — a single "Reload" entry which, on top of that, would have reloaded the app and
thrown away the whole backlog already downloaded. That menu no longer appears over the app
(it stays where it genuinely helps: text fields, for copy/paste, and debug mode, for the
inspector). Two Mac-friendly alternatives now do the same job: Cmd-drag and right-button
drag.

*Every mark on a bar is explained.* A bar's tooltip has a new "What you are seeing on this
bar" section listing, in plain language, only the situations that actually apply to that
item: overdue, unknown duration, finish taken from the target, aggregated from children,
task row, milestone, target date, baseline drift, critical path, progress. The marks drawn
outside the bar — the dashed red band with the warning triangle running to today, the dashed
target range, the baseline ghost bar — could not be reached from the tooltip at all, since
they sit beyond the bar's edges: they now have a dedicated explanation on hover, with the
concrete numbers for the case at hand (planned finish date, days overdue, item state).

*Redesigned in-app guide.* From a narrow column of small text to a wide two-column window:
a side index listing every section and highlighting the one being read, a live search that
filters sections as you type, and a larger body text with more line spacing. A new "Bar
legend" section carries the full visual legend of every mark on the Gantt.

**Why**: those graphical indicators (the overdue band, the dashed styles, the ghost bar, the
critical-path border, the progress strip) had existed for several versions but were named
nowhere in the interface — the only way to learn one was to guess. The explanation is now
derived from the very same data that decides how the bar is drawn, so it cannot drift from
what you are looking at.

**Notes**: verified live against the real Azure DevOps organization used for development
(4,636 items, "Up to Task" level): the overdue explanation on hovering the red band, the
explanatory section in a bar's tooltip, the redesigned guide with index, search and legend,
horizontal panning with both Ctrl-drag and right-drag, and no native context menu in either
case.

---

## v1.17.35 (July 2026)
**FEATURE + BUG FIX - Backlog TODO 50: User Stories nestable inside other User Stories, Tasks
visible as rows in the timeline**

**Reported/requested by the user**: "1) When I drag a User Story into another User Story,
nothing happens — the correct flow would be to check whether I'm dropping the item inside
another one, check if it already has a parent, remove it, and attach the new parent. 2) I'd
like to also see the tasks contained in a User Story, expanding it like the other hierarchy
levels, with the option to hide them from the Level menu."

**Cause of bug (1)**: dragging a User Story onto another User Story computed the new parent
as "the same parent as the target User Story" (becoming a sibling) instead of "the target
User Story itself" (becoming a child) — when the two User Stories already shared the same
parent (the common case), this computed the same value as the current parent and the drop was
silently discarded as a no-op. The write to Azure DevOps (`setParent`) already correctly
handled removing the old parent and adding the new one, so no change was needed there.

**Fix (1)**: dropping an item onto ANY row (Epic, Feature, or User Story) now makes it a child
of that row, uniformly — exactly the algorithm described.

**Feature (2)**: new "Up to Task" option in the Level menu. Tasks are shown as rows nested
under their parent User Story (or Epic/Feature), with a draggable bar like any other leaf
item — but they do NOT feed into the parent's aggregated date/effort rollup (which keeps
using its own direct dates), so showing or hiding Tasks never changes existing behavior. Bulk
actions (multi-select + bulk date shift) remain intentionally scoped to User Stories, as
today.

**Verified only through code and data inspection**, not through live interaction in this
specific release — at the user's explicit request, since they will do the manual testing
themselves. Confirmed the real dataset contains 7,205 Tasks with valid `parentId` links to
their User Stories, and that the app loads without errors with the new Level option selected
(4,200+ visible rows, no crash). The drag/reparent flow itself was not exercised live in this
release.

---

## v1.17.34 (July 2026)
**CRITICAL FIX - Backlog TODO 49: Azure DevOps stopped loading anything on large
organizations — real cause found and fixed**

**Reported by the user**, with a real log from their own Windows machine: "I keep seeing the
new versions pull down Azure data, but I don't see anything in the Gantt" — the log showed
loads consistently timing out after 180 seconds, for both Azure DevOps and Jira.

**Real cause found live** (not the same one assumed in the previous two releases): Azure
DevOps's batch-fetch endpoint (`workitemsbatch`) **does not accept `fields` and `$expand`
together in the same request** — Azure DevOps responds with a "ConflictingParametersException"
error. The call added by TODO 44 to read dependencies (`$expand: 'relations'`) was always sent
together with `fields`, so EVERY SINGLE batch of items failed with this error — not because of
access or permission issues. The existing recovery mechanism (recursive batch bisection)
interpreted this as "some ids aren't accessible" and kept splitting the batch in half, then in
half again, all the way down to fetching items ONE BY ONE — for an organization with 12,500+
items, that means thousands of individual HTTP requests instead of a few dozen batches, blowing
well past the 180-second timeout on every single attempt. The "12500 work items not found or
inaccessible" log message was therefore misleading: they weren't actually inaccessible, the
request itself was structurally malformed.

**Fix**: split into two requests per batch (one for fields, one for relations/dependencies),
merged client-side by id — no other behavior change, just one extra request per batch instead
of one broken request. Also fixed a related bug: the targeted single-item refresh after a
write (introduced in v1.17.33) never requested relations, so it silently wiped an item's
dependencies every time it ran — including right after adding that very dependency. Also
sped up Jira's sprint calendar (a project's boards are now fetched in parallel instead of one
at a time).

**Rigorously live-verified** against the user's real Azure DevOps organization (the same one
from the attached log): before the fix, every load attempt failed after 180 seconds with
hundreds of bisections. After the fix: **0 bisections**, **12,528/12,528 items fetched
successfully** (none actually inaccessible), full load completed in **10.5 seconds** instead
of failing after 3 minutes. The Gantt now correctly shows 5 projects, 102 Epics, and thousands
of real User Stories — data that had never made it onto the screen before.

---

## v1.17.33 (July 2026)
**BUG FIX - Backlog TODO 48: some edits were missing the targeted post-write refresh (had to
wait for the 2-minute auto-refresh to see them reflected)**

**Reported by the user**: "when I move a date, drag a bar, or make any kind of change that
affects an item, I want that item's state re-read from the provider and the graphical view
updated right away for it. Having to wait up to 2 minutes for a refresh to actually see a
change to an item just isn't workable."

**Cause**: a targeted refresh mechanism (`refreshNodeFromAdo`, since TODO 10.3) already
existed to re-read ONE item's authoritative state from the provider right after a write,
without waiting for the next background poll — but it was only wired into a handful of write
paths (bar drag, inline rename, reparenting, quick-create), all predating TODO 44. The write
paths added by TODO 44 — bulk date shift and adding/removing a dependency — never called it at
all. Worse, even undo/redo of a date drag or a rename didn't call it, despite those paths
existing since before TODO 44 too: only the "forward" edit got a targeted refresh, undoing it
did not.

**Fix**: added the targeted refresh call everywhere it was missing — undo/redo of a date drag,
undo/redo of a rename, both applying AND undoing/redoing a bulk date shift (for every affected
item), and adding/removing a dependency (plus their shared undo/redo). Every write to a
provider now refreshes the view with the authoritative state right after, not just a subset of
cases.

**Live-verified** against a real Trello item: applied a bulk date shift and confirmed in the
log ("targeted refresh OK for #...") that the targeted refresh fires right after the write;
undid the same change and confirmed the targeted refresh fires after the undo too — before
this fix, neither case triggered it.

---

## v1.17.32 (July 2026)
**BUG FIX - Backlog TODO 47: data disappearing from the Gantt after a failed refresh, ESC
discarding everything instead of showing what had already loaded**

**Reported by the user**: "1) I'm trying to load Azure DevOps again, the PAT pulls down some
data but then I see nothing in the Gantt. 2) When loading something very large (Jira) and I
interrupt it by pressing ESC, it tells me the data was kept but actually nothing loads — I'd
expect it to at least load the stories/features/epics it had already loaded by that point."

**Cause 1 (data disappearing)**: `loadFromADO()` always replaced the ENTIRE `ALL_NODES` with
only the nodes that arrived in THIS attempt — if a provider failed (even from a transient
network error, or the 2-minute background auto-refresh), its previously successfully loaded
nodes got wiped from the view, with no visible warning (background refreshes show no error
toast). A real log showed exactly this sequence: a successful load ("loaded 31 nodes from
Azure DevOps + Trello") followed, a few minutes later, by a silent Azure DevOps failure that
zeroed out all that data from the view.

**Fix 1**: if a provider fails on a given attempt, its previously loaded nodes are now kept
in the view instead of disappearing — a transient error no longer wipes out valid data.

**Cause 2 (ESC discards everything)**: the cancellation mechanism (TODO 43) compared the
load's "generation" against a global counter that increments on EVERY new attempt — not only
when something more recent had actually replaced the results. The load abandoned after ESC
keeps fetching in the background regardless (there's no real network abort); when it finished,
its results were ALWAYS discarded, even if nothing more up to date had landed in the
meantime — so the user never saw the data the load had actually managed to fetch.

**Fix 2**: the comparison now distinguishes "cancelled, but nothing more recent has landed
yet" (results are still applied, quietly, once ready) from "genuinely superseded by a more
recent load that already applied" (only then are results discarded). The message shown after
ESC was updated to reflect the real behavior ("...loading continues in the background and
will update on its own once done") instead of implying nothing more would happen.

**Live-verified**: confirmed the app still loads/boots correctly after these changes, and that
an Azure DevOps failure (reproduced live with the user's real PAT, currently with reduced org
access) is handled correctly, still showing the rest of the data with no errors. **Not
live-reproduced end-to-end**: the exact "ESC during a long load → data still arrives
afterward" sequence — in this environment Azure DevOps now fails quickly (there's no longer a
load long enough to cancel mid-way) and no real Jira account is configured here; the logic's
correctness was verified by carefully reading the code and its flow, not by observing the
exact scenario the user reported. Recommend the user re-test this themselves, since they have
real conditions (an actually long Jira load) to fully confirm fix 2.

---

## v1.17.31 (July 2026)
**UX IMPROVEMENT - Backlog TODO 46: make baseline and TODO 44 features visible everywhere**

**New process rule**: from this release on, every user-visible feature must also ship with
in-app help, website coverage, and (when it warrants one) a guided-tour step in the SAME
release as the code — not as follow-up work (see Fase 0bis in `docs/RELEASE_PROCESS.md`). This
release applies the rule retroactively to the 9 features that had shipped without it: baseline
(v1.17.29), critical path, dependencies, capacity, milestones, saved views, bulk actions,
undo/redo, configurable coloring (v1.17.30).

**In-app help**: 9 new sections in the help guide ("?" toolbar button), one per feature,
translated into all 8 languages.

**Guided tour**: added a single summary step mentioning the new advanced tools collectively
and pointing to the help guide for details — a deliberate choice to keep a tour designed to
stay short from growing from 6 to 15 steps (it's now 7).

**Website** (`gantt-ai.fly.dev`): 9 new cards in the "Features" section, and 5 new animated
clips in the gallery — REAL recordings (never synthetic) captured by driving the actual app
against an entirely fabricated dataset (4 fake providers — Azure DevOps, Jira, Trello, GitLab
— with made-up project and item names, never real customer data). The clips show: several
providers on one timeline with critical path and dependency connector lines, the Capacity
view, saving a view, bulk actions with real undo/redo, and configurable bar coloring.

---

## v1.17.30 (July 2026)
**BUG FIX + FEATURE - Backlog TODO 43 and TODO 44: Jira sync/ESC fix, critical path, dependencies,
capacity, milestones, saved views, bulk actions, undo/redo, configurable coloring**

**BUG FIX (TODO 43) — the loading overlay reappeared after cancelling with ESC**: the real
cause was that `loadFromADO`'s progress callback wasn't cancellation-aware — even after ESC
incremented the "generation counter" and hid the overlay, the now-abandoned provider promise
kept running in the background and its progress callback still called `setLoading(true, ...)`,
popping the overlay back up. Fix: the callback now captures the generation at call time and
becomes a no-op if it no longer matches the current one. Also fixed the second reported symptom
("Jira sync stuck fetching sprints"): the per-project sprint calendar fetch now has a hard 60s
overall timeout (previously only per-request timeouts existed, which weren't enough when many
fast requests pile up on a project with many iterations).

**FEATURE — all 8 remaining TODO 44 items** (a feature list proposed in an earlier session,
built in full at the user's explicit request):

- **Critical path**: a toolbar button that highlights, with a colored border, the longest chain
  of dependency-linked items (a simplified CPM algorithm — memoized DFS over duration, with a
  cycle guard). Requires dependencies to already be set between tasks.
- **Task dependencies**: predecessors/successors settable directly from Gantt AI, with
  write-back to the provider — implemented for Azure DevOps (native
  `System.LinkTypes.Dependency-Reverse` relation) and Jira ("Blocks" issue links); on other
  providers the UI explicitly states dependencies aren't supported instead of failing silently.
  Dependency chains also power the critical path calculation and draw connector lines between
  bars on the Gantt.
- **Capacity view**: a "Capacity" button opens a weekly table of estimated workload per
  assignee (hours spread across each assigned item's own duration), with a configurable
  threshold and cells colored by overload.
- **Milestones**: a leaf item whose start and finish dates coincide is now drawn as a diamond
  marker with a compact label, instead of a flat bar.
- **Saved views**: a "Views" menu to save the current filter combination (projects, epics,
  state, level, sprint) under a name, and reapply it in one click.
- **Bulk actions**: clicking a User Story row selects it, Ctrl/Cmd-click adds to the selection,
  Shift-click selects a range; a floating bar lets you shift the dates of all selected items
  with one write per item.
- **Undo/redo**: dedicated buttons (and Ctrl+Z / Ctrl+Shift+Z) to undo and redo date drags,
  inline renames, bulk date shifts, and dependency add/remove — every undo replays a real write
  back to the provider, not just local state.
- **Configurable coloring**: in general settings, bars can now be colored by item (the previous
  default behavior), by assignee, by tag, or by a chosen custom field.

**Live-verified** with real data (an authenticated Trello workspace): opened the app in
development mode and directly clicked every new toolbar button. Confirmed working through real
interaction: Critical path toggle (on/off state, no errors), Capacity modal (including the
empty state when no items have valid dates/effort), Saved views (save, confirmation toast,
reappears in the menu, delete), Bulk actions + Undo/Redo together — selected a real item,
applied a date shift that actually wrote to Trello, then Undo and Redo replayed the real
inverse/forward write with correct confirmation toasts ("Undone: date shift of 1 items" /
"Redone: ..."). Also verified the "Color bars by" dropdown opens with the 4 expected options.
Not verified through direct interaction in this session (code review only): the dependencies
panel (requires hovering a bar's tooltip) and the visual effect of switching coloring mode on
real bars — no errors were found in the areas touched, but these two specific sub-cases weren't
directly observed. Dependency write-back to Jira remains in this project's "provider not
live-verified" category (no real Jira instance was available in this environment), unlike Azure
DevOps and Trello.

---

## v1.17.29 (July 2026)
**NEW - Baseline / plan comparison**

New "Baseline" toolbar button: save a snapshot of the plan's current dates at any time, then
turn on the comparison to see a dashed gray "ghost bar" under each real bar, at the saved
baseline's position — visible only where the plan has actually slipped or moved up since you
saved it. The baseline stays put even after a live reload, until you update or clear it
yourself.

---

## v1.17.28 (July 2026)
**NEW - Gantt bar redesign, real provider ID, cancel sync with ESC, sharpness fix**

Gantt bars now use a two-line design: the ID as an outlined "tag" on its own line up top,
the title below. Shows the provider's own real ID when available (e.g. Jira key
"PROJ-1234") instead of just the internal number, both on bars and in the sidebar. Also
fixed the real cause of "soft/blurry" edges: rendering wasn't accounting for the screen's
actual resolution — everything is crisp now. Text stays readable even at very low zoom.
Added a placeholder bar (dashed, at least 7 days wide) for items with only a start date,
which used to vanish from the Gantt entirely. Pressing ESC during a slow or stuck sync now
immediately returns to the previous data without needing to restart the app.

---

## v1.17.27 (July 2026)
**BUG FIX - Missing Epic→Story hierarchy on "classic" Jira projects**

Fixed: on "classic" Jira projects (unlike "team-managed" ones), Epics were downloaded but
showed up empty, with no User Stories/Tasks/Bugs nested inside — these projects link children
to Epics through a different field ("Epic Link"), never handled until now. It's now detected
automatically and used to rebuild the hierarchy correctly.

Verified with targeted logic tests, not yet live against a real Jira instance.

---

## v1.17.26 (July 2026)
**IMPROVEMENT - Horizontal zoom speed reversed**

Horizontal zoom (Ctrl+scroll) is now fast by default — hold Shift too for a finer, slower
zoom, the opposite of before.

---

## v1.17.25 (July 2026)
**BUG FIX - Jira sync could get stuck, Windows window close still slow**

Two fixes: 1) loading the sprint calendar during a Jira sync now happens in parallel across
all projects instead of one at a time, with a time limit on every request and visible
progress — a slow or unreachable project no longer blocks the whole load, and no load can get
stuck forever anymore. 2) window close on Windows is faster — the "normal" close path was
consistently stalling, now skipped in favor of the direct one (still safe, after data is
saved).

Neither a real Jira sync nor a Windows window close could be verified live in this
environment — still to be confirmed with a real test.

---

## v1.17.24 (July 2026)
**BUG FIX - Developer tools opened on their own on Windows**

Fixed: on Windows, the developer tools window (a technical console, not meant for end
users) opened automatically on every launch. It was a setting left on by mistake from
development — now disabled.

---

## v1.17.23 (July 2026)
**CRITICAL FIX - Live update on Windows, install-folder detection**

A real `updater.log` showed that, in some cases, the update process could mistakenly
identify `C:\Windows\System32` as the app's install folder — the write attempt was blocked
only by Windows' own permissions, with no actual harm done. Cause: the same Explorer-based
relaunch mechanism that fixed the earlier "live update doesn't work" issue had a side effect
on folder detection. Fixed by reading the running executable's actual path directly from the
operating system, independent of how the app was launched, plus an extra safety check that
aborts the update if the detected folder is still inside `C:\Windows`.

---

## v1.17.22 (July 2026)
**FEATURE - Windows live update confirmed, search now includes tags**

The Windows live update is now confirmed working end to end, after 5 consecutive fixes each
guided by a different real log.

Also: the sidebar search box now also searches tags/labels, in addition to title, assignee,
and ID — same search box as always, nothing new to learn. Verified live against real Azure
DevOps data.

---

## v1.17.21 (July 2026)
**BUG FIX - Live update on Windows, persistent "Access denied" across every attempt**

The third real `updater.log` showed the exact same error on all 3 automatic retries (with
pauses in between) — ruling out a transient block like an antivirus scan. Most likely
explanation: Windows treats launching a program via a real user double-click differently
from launching it via a background script, even for the exact same file. Fixed by routing
the relaunch through File Explorer (`explorer.exe`), the same mechanism behind a real
double-click, instead of starting the executable directly from the script.

As always, final confirmation still needs one more real attempt.

---

## v1.17.20 (July 2026)
**BUG FIX - Live update on Windows, "Access denied" on the final relaunch**

The second real `updater.log` showed progress: this time the script got further and caught
a precise error instead of dying silently — "Access denied" while trying to relaunch the
just-updated app. Likely cause: files freshly extracted from a zip downloaded over the
internet carry a hidden Windows marker that would normally trigger a security warning, but
the script runs with no visible window to show it on, so Windows just denies access instead.
Fixed by stripping that marker right after extraction, plus a few automatic retries in case
of a transient lock (e.g. an antivirus scan in progress).

As always, this still needs confirmation from one more real attempt.

---

## v1.17.19 (July 2026)
**BUG FIX - Live update on Windows, cause found thanks to the first real log**

Thanks to the first real `updater.log` ever collected, found the most likely cause of why
the app wasn't reopening on its own after updating (download, closing, and replacing files
were already working correctly): the final relaunch command was launched fully hidden,
inside a script that was itself already hidden — a combination that can make PowerShell
fail in a way that even our own error logging couldn't catch. Fixed by making the relaunch
visible again (which is what you'd want anyway: the app reopening).

This time the cause is backed by a real log, not just a hypothesis — but final confirmation
still needs one more real attempt.

---

## v1.17.18 (July 2026)
**BUG FIX - Live update on Windows, another bug found in the final relaunch step**

Before this release (shipped to allow another real test of the previous fix), a targeted
review of the entire Windows live-update path found another real bug in the last step —
relaunching the app after the update could fail silently because of a space in the
executable path ("Gantt AI.exe") not handled correctly. Fixed.

As with the previous version, it's not yet confirmed live whether this fully resolves the
issue — the next real attempt will tell.

---

## v1.17.17 (July 2026)
**IN PROGRESS - Live update on Windows, another attempt**

Found a second issue (independent of the previous one) in the process that applies the
update on Windows: it lacked a mechanism to make it truly independent from the main app.
Fixed, but not yet confirmed as the definitive cause — another real attempt is needed to
know for sure.

---

## v1.17.16 (July 2026)
**BUG FIX - Live update: the app wasn't replaced after closing on Windows**

Fixed a formatting error in the app's Windows relaunch command that prevented the update
script from ever completing the file replacement. Added more logging to diagnose any
future issues faster.

---

## v1.17.15 (July 2026)
**BUG FIX - Jira Server/Data Center was using the wrong API**

Fixed a data-loading error on Jira Server/Data Center: the app always used the API version
that's only available on Jira Cloud. The correct version is now picked based on the
authentication mode. Also completed attachment previews for Server/Data Center.

---

## v1.17.14 (July 2026)
**BUG FIX - Live update stuck on Windows right after download**

Fixed a hang that occurred on Windows right after the update download completed: two
internal functions used commands that only work on macOS/Linux. Replaced with their
Windows equivalents, plus an added safety check that stops the update with a clear error
if something isn't detected correctly, instead of proceeding anyway.

---

## v1.17.13 (July 2026)
**BUG FIX - Slow close on Windows, Jira Server blocked by CORS**

Fixed slow window closing on Windows (a setting was missing that leaves shutdown fully to
our own code). Added an alternate request path for Jira Server/Data Center that goes
through a system process instead of the browser, fixing a browser-side CORS block — Jira
Cloud is unchanged.

---

## v1.17.12 (July 2026)
**NEW - More detailed anonymous usage stats**

Anonymous usage stats now distinguish app launches, completed updates, configured
providers (type only, e.g. "Jira") and theme changes — instead of one generic count. No
personal or identifying data, same as before.

---

## v1.17.11 (July 2026)
**BUG FIX - Live update stuck with no error**

Live-update network calls had no timeout: a stalled connection left the "Update now"
spinner running forever with no visible error. Added a timeout to every call and detailed
logging to diagnose any future issues faster.

---

## v1.17.10 (July 2026)
**NEW - Jira Server/Data Center with PAT-only auth**

Added an authentication mode for Jira Server/Data Center (Bearer auth with just a
Personal Access Token, no email) alongside the existing Jira Cloud mode (email + API
token) — pick it from a new dropdown in the provider settings. No impact for existing
Jira Cloud users.

---

## v1.17.9 (July 2026)
**CLEANUP - Removed references to the original project**

A full audit of the code and documentation to remove any remaining reference to the
context Gantt AI originally grew out of, including a hidden default value in the code
and some historical release notes. No impact on day-to-day use of the app.

---

## v1.17.8 (July 2026)
**NEW - Configurable Jira queries, copy-paste, multi-theme**

**Copy-paste**: Cmd/Ctrl+C/X/V now work in every text field in the app (including
PAT/Token fields) — previously they never reached the window due to a macOS platform
limitation.

**Jira, scoped**: a new optional field in the Jira provider configuration lets you limit
fetched data to one or more specific projects/queries (with a "+" to add more), instead of
always downloading the entire site. Left empty, it behaves exactly as before.

**Multi-theme**: 25 new themes inspired by real design systems (Linear, Vercel, Stripe,
Figma, Claude, Notion, Supabase, Apple, and many more), each available in both a dark and
a light variant — two separate dropdowns in Settings to pick theme and variant.

**Gantt bars**: the hover effect now lights up the bar's border instead of an outer
blurred glow.

---

## v1.17.7 (July 2026)
**BUG FIX - Backlog TODO 18: "Check now" said "up to date" right after a real release**

**User-reported**: right after confirming the website was already on v1.17.6, clicking
"Check now" in the app (still on v1.17.5) reported "you're up to date" — clearly wrong.

**Cause**: the update-information file (and the update packages themselves) had no explicit
"don't cache this" instruction, so they got cached and served again unchanged even after a
real release. Fixed on both the server side (the site never caches these files anymore) and
the app side (every check now always forces a fresh copy, never a previously saved one).

**A bug introduced and fixed within the same fix**: the first attempt accidentally disabled
the cross-origin permission the update check itself needs for these same files — found and
fixed right away, verified live before considering this closed.

---

## v1.17.6 (July 2026)
**BUG FIX - Backlog TODO 17: work items created on non-ADO providers with no project**

**User-reported**: creating a work item on Trello, the bar didn't show up on the item's own
row despite having start/end dates set, and a dark/wrong-looking bar showed up on the parent
instead.

**Cause found live, on your real Trello data**: creating a new work item didn't pass the
parent's project through to the adapter — Azure DevOps isn't affected (it derives it from
its own data), but Trello (and potentially other non-ADO providers) needed it to work
correctly. The new work item ended up with no project assigned, which excluded it from the
filters and crashed the project menu the next time it rendered.

**Fix**: a new work item now correctly inherits its parent's project, same as it already
does for the hierarchy. Also hardened a related weak spot so a similar gap in a future
provider can no longer take down the whole app. The work item already created with this bug
in your real data was repaired in place, no data lost.

---

## v1.17.5 (July 2026)
**BUG FIX - Backlog TODO 16: multi-provider handling in work item creation + crash with real Trello data**

**User-reported**: clicking "+" on a row from a provider other than Azure DevOps, the
create modal still showed "Create on Azure DevOps" — an understandable source of
confusion, even though the write already correctly went to the right provider. Fixed: the
button label (and the confirmation messages after creating, renaming, or changing dates)
now always names the actual provider involved. Also fixed the initial loading screen,
which always named Azure DevOps regardless of which providers were configured.

**Found while verifying this, with your real Trello data**: the app crashed on launch as
soon as it loaded work items with non-numeric ids (Trello ids are alphanumeric strings, not
numbers like Azure DevOps/Jira) — the bar coloring logic assumed numeric ids. Fixed: it now
works with any id format, without changing the color already assigned to existing Azure
DevOps work items.

---

## v1.17.4 (July 2026)
**FEATURE - Backlog TODO 15: deeper guide + per-provider color highlighting**

The in-app guide and website now explain what was missing before: the Gantt is generated
**automatically** — automagically, even — from the hierarchy and dates already in your
backlog, no bar to create by hand. With several providers connected together, their
backlogs show up merged into the same timeline, or you can filter to see just one.

New: when several providers are active together, every Gantt row gets a very faint
background tint, different per provider — just enough to tell them apart at a glance,
without cluttering the view. No configuration needed.

---

## v1.17.3 (July 2026)
**FEATURE - Backlog TODO 15: usage statistics, self-hosted and anonymous**

Gantt AI now sends a small anonymous count on every launch (just the version and OS — no
personal data, no identifiers) to a **self-hosted** analytics instance run directly by this
project (Umami, open source), not a third-party service. The same tool also tracks website
visits and downloads, cookie-free.

No action needed: on by default, disclosed both on the website and in Settings > General.

---

## v1.17.2 (July 2026)
**BUG FIX - Backlog TODO 13.3: 3 fixes + website and auto-updates now live**

**"Export" dropdown always open on launch.** Cause: a CSS rule on the export panel was
unintentionally overriding the hidden-by-default state shared by all toolbar dropdowns.
Fixed — it now stays closed until clicked, like the others.

**PNG/JPG/Excel export limited to the on-screen date range only.** The export used the
current zoom/scroll instead of covering the full calendar of the active filter. Fixed: the
export now computes the earliest and latest date among the bars visible with the current
filters live, and produces an image/sheet covering the entire range, from the first activity
to the last.

**`settings.json` wasn't created on a fresh install.** The file was only written the first
time a setting changed (filter, zoom, theme) — on a freshly installed, never-touched app it
simply didn't exist yet. Fixed: it's now created right at first launch.

**Website and auto-updates are now published** at `https://gantt-ai.fly.dev` — the update
check in Settings is now on by default (it stayed off until there was a real address to
point it at).

---

## v1.17.1 (July 2026)
**BUG FIX - Backlog TODO 13.1: no feedback on PNG/JPG/Excel export**

**Issue:** exporting to PNG, JPG or Excel gave no feedback at all: no visible file, no error.
Root cause found live: `Neutralino.os.showSaveDialog()` never actually opens a window in this
environment — the promise resolves after about 1.5 seconds with an empty path, with nothing
appearing on screen, and the code treated an empty path as "the user cancelled," silently
returning.

**Fix:** removed the dependency on the native picker entirely. Exports now save automatically
to `~/Downloads/Gantt AI Exports/` (filename timestamped to the second, so repeated same-day
exports never silently overwrite each other) and show a confirmation modal with the full
saved path plus two buttons, "Open file" and "Open folder" — verified live that "Open file"
actually launches the exported file with its default application.

---

## v1.17.0 (July 2026)
**FEATURE - Backlog TODO 11.8: automatic update system**

Gantt AI can now check on its own whether a newer version is available and install it
without going through an app store. The check happens at startup (in the background,
without slowing down the app's launch) and on demand from Settings > General > "Check now".

The address to check for updates against can be freely set in Settings — for now it is
empty (feature disabled) because it hasn't been decided yet where to host updates; once
it's ready, just entering the address will be enough, no other change needed.

When a new version is available, a window appears with the release notes (in the app's
language) and an "Update now" button: download and installation happen through a small,
separate support program, so the app can close safely and reopen already updated without
losing settings, cache, or saved tokens.

---

## v1.16.0 (July 2026)
**FEATURE - Backlog TODO 13: Gantt export to image and Excel**

New "Export" button in the toolbar with three options:

**Image (PNG/JPG)**

Exports a snapshot of the Gantt exactly as it is — sidebar with id/titles/hierarchy
included, not just the bars — ready to paste into a presentation or an overview. All
currently filtered rows are exported (even those outside the current vertical scroll),
over the date range currently visible on screen.

**Excel**

Generates an .xls file that opens directly in Excel (Mac, Windows, 365) with the calendar
at the top and, below it, one row per visible work item with cells colored the same as
in the Gantt chart — same visible date range, weekends and today highlighted. The file
is fully editable in Excel, meant to be quickly polished before a presentation with the PM.

---

## v1.15.0 (July 2026)
**FEATURE - Backlog TODO 11 (part 1, completion): PayPal donations, real screenshots in the guide**

**Donations**

New heart-shaped button in the toolbar: opens a modal with preset amounts (€1/2/5/10/20/50)
that open your PayPal.Me link with the amount already set, plus an option for a free
amount. The modal appears automatically once, on the second launch of the application,
and remains reachable at any time from the toolbar button. No API key, no SDK: just a
direct link to PayPal.

**In-app guide with real screenshots**

The guide (the "?" button) now shows real screenshots of the application — toolbar,
sidebar, Gantt chart, statistics, settings, creation modal — instead of just the
illustrative icons from the previous version. The screenshots were captured from the
real app with the organization's real data, they are not mockups.

---

## v1.14.0 (July 2026)
**FIX + FEATURE - Backlog TODO 11 (part 1) and TODO 12: 4 bugfixes, in-app guide, guided tour, generalized ADO, multi-instance providers**

**Bugfixes**

- Custom fields selected in settings now also appear in the modal for creating a new
  work item, fillable already at creation time (previously they were only configured
  for display in the tooltip).
- The window title no longer mentions only Azure DevOps (a leftover from before
  multi-provider support) — it is now simply "Gantt AI", on all platforms.
- Fixed a bug where, when switching project, the previous project's sprints remained
  visible in the Gantt background if the new project didn't have its own iterations
  with dates that happened to overlap.
- Horizontal zoom (Ctrl+scroll) is now faster if Shift is also held down, useful for
  quickly covering a wide date range without losing the precision of the base speed.

**In-app guide**

New "?" button in the toolbar that opens a full guide with 12 sections (filters,
sidebar, Gantt chart, tooltip, work item creation, statistics, settings, supported
providers, multi-language, data refresh, keyboard shortcuts), available in all 8
languages. Note: the guide uses illustrative icons rather than real screenshots of the
application — no screen capture capability is available in this environment to generate them.

**Guided tour on first launch**

On first launch (after the PAT wizard, if shown), a 6-step tour highlights the main
areas of the interface with a "spotlight" effect. It appears only once (the state is
saved in `settings.json`, survives restarts) and can be skipped at any time. Built in
plain JavaScript, with no third-party libraries, consistent with the architectural
choice of not introducing frameworks/packages into the frontend.

**Azure DevOps: organization and project no longer hardcoded (backlog TODO 12.1)**

The Azure DevOps organization (and the fallback project) used to be a fixed constant in
the code — impossible to use for an external customer with their own organization. Now
they are two additional fields in Settings (and in the first-launch wizard, which
previously simply showed "contoso" as if it were a fixed value). Backward compatible:
anyone who already has a PAT configured without ever having set the organization
continues to work exactly as before, without having to do anything.

**Preferences — clarification (backlog TODO 12.2)**

Preferences have already been saved as real JSON files (`settings.json`/`cache.json`/
`secret.json`, in the app's data folder) since the very first version — no change was
needed, it was already like this. Double-checked by reading the real files on disk to be
sure there wasn't a forgotten alternate path: there isn't, everything goes through there.

**Providers: multiple instances of the same type (backlog TODO 12.3)**

Every provider (except Azure DevOps, which has a dedicated UI designed for a single
organization) can now be configured multiple times — for example a company Jira and a
customer's Jira, as completely separate servers each with its own URL and its own token.
A "+" button next to the provider name in Settings opens a prompt for the instance name
(e.g. "Client ACME") and creates a new, independent configuration card. Additional
instances survive an application restart (their state is automatically rebuilt at
startup from what was saved). The entire cycle was verified live — creation, routing
writes to the correct instance, surviving a simulated restart, complete removal —
without ever touching the real ADO configuration.

---

## v1.13.0 (July 2026)
**FEATURE - Backlog TODO 7 phase 2: eight real providers (Jira, Trello, GitLab + Linear, GitHub Issues, YouTrack, ClickUp, Shortcut)**

⚠️ **Important note**: unlike every other feature in this app (always verified live
against the real ADO org), these eight providers were implemented faithfully following
their respective documented public APIs **without a real account to test them against**.
They are a solid starting point to refine as soon as you have credentials for one of
these services — don't take them for granted like the rest of the app.

**What was added**

- Eight new adapters (`resources/js/{jira,trello,gitlab,linear,github,youtrack,clickup,
  shortcut}.js`), each registered in the provider registry introduced in the previous
  architectural phase. Each file has a comment at the top explaining the specific mapping
  choices and the riskiest areas — worth reading before modifying or debugging a provider.
- Extended storage: besides the token, each provider can now save extra non-secret
  configuration (instance URL, email, API key) — necessary because almost none of these
  services use a single bearer token like ADO (Jira wants email+token, Trello wants
  key+token, the others each have their own different auth headers).
- Settings: the "Providers & PAT" tab now shows a collapsible card for each of these
  providers, automatically generated from the fields the adapter declares it requires —
  no UI code hand-written per provider, a future ninth provider will only need its
  adapter file.
- Loading made resilient: if one of these providers (not yet verified) fails to load,
  the others — including your real ADO connection — keep working normally; the error is
  shown with a toast indicating which provider failed, without blocking the others.
  Verified live with a dummy provider that always fails: the 12,446 real ADO nodes
  remained intact.
- Each provider maps the application's Epic/Feature/User Story/Task hierarchy in its own
  way (none of these services share ADO's taxonomy) — details are in the individual files
  and summarized in `.github/agents/gantt-ai-expert.agent.md` §36. In short: Jira/GitLab/
  GitHub use a 2-level container (no "Feature"), Trello/Shortcut reuse the existing Task
  mechanism for the internal checklist items of cards/stories, Linear/GitHub leverage
  native sub-issues.
- Sprint calendar: native and reliable for Shortcut (Iterations) and Jira/YouTrack
  (Agile board); based on Milestones for GitLab/GitHub (GitHub has no native start date,
  it is approximated); not implemented for Trello/ClickUp (no risky heuristics, the
  calendar stays empty for those two).

**Verified live (generic part only, not the individual providers)**: syntax of all
files, registration of the 8 adapters at boot, correct rendering of the respective cards
in Settings with the right configuration fields, and above all — no regression on real
ADO data (12,446 nodes, clean boot, no errors in the log).

---

## v1.12.0 (July 2026)
**ARCHITECTURE - Backlog TODO 7: multi-provider registry (architecture only, ADO adapter)**

As agreed, this phase implements **only the architecture**, not a second working
provider: building a truly functional Jira/Trello/GitLab adapter would have required
real credentials to verify it live with the same rigor used so far for ADO (never code
untested against a real service) — out of scope for this phase.

**What changes**

- New `js/providers.js`: a provider registry (`register`, `get`, `list`, `configured`,
  `forNode`, `forUrl`) with the full contract an adapter must follow documented as a
  comment at the top of the file. `ado.js` becomes the first reference implementation
  of this contract: it gains `id:'ado'`, `displayName:'Azure DevOps'`, tags every node it
  produces with `provider:'ado'`, and self-registers when it loads.
- Every write/read call in `app.js` that previously called `ado.XXX(...)` directly and
  had a node available now goes through `providers.forNode(node).XXX(...)` — bar
  dragging, renaming, parent reassignment, quick bar creation, opening in browser,
  targeted per-item refresh. The two calls without a node available (image/attachment
  loading, which only see a URL) go through `providers.forUrl(url)`, which asks every
  registered provider whether the URL belongs to it.
- Data loading (`loadFromADO`, name unchanged to minimize changes) now iterates over all
  **configured** providers (those with a saved PAT, not just those registered) and merges
  the results — with only one provider active today the behavior is byte-for-byte
  identical to before, verified live.
- `storage.js` was already ready for multi-provider PATs since v1.10.0 (TODO 9) — no
  change needed here.
- Compatibility with the existing real cache: the ~12,450 work items already in
  `cache.json` (written before this version, without the `provider` field) continue to
  work — `providers.forNode()` falls back to `'ado'` when the field is missing. Verified
  live both on the legacy case (synthetic node without `provider`) and on a fresh real
  load (100% of nodes correctly tagged `provider:'ado'`).

**Providers suggested for the future** (besides Jira, Trello, GitLab already requested):
Linear, GitHub Issues/Projects, YouTrack (JetBrains), ClickUp, Asana, Monday.com — the
full list with notes on sprint calendar/API is in the chat response.

**What did NOT change in this phase** (deliberately): no second working provider, no
multi-provider settings UI (the "Providers & PAT" tab remains ADO-centric), no changes
to the first-launch wizard or custom field handling — all explicitly deferred until a
second provider is actually implemented.

---

## v1.11.0 (July 2026)
**FIX - Backlog TODO 10: instant window close, invisible custom field names, targeted refresh after every write**

**1. Slow window close (especially on Windows)**

Before this version, on close the app waited for preferences to be saved and for
`Neutralino.app.exit()` to run BEFORE the window disappeared — on Windows in particular
the window remained visible (giving the impression of being stuck) for several seconds.
Ported the same pattern already used in DevOps Time: on clicking the X the window hides
**immediately** (`Neutralino.window.hide()`, fire-and-forget), then in the background the
state is saved and the app actually terminates — with a safety timer that forces the
process to close if that too were to get stuck.

**2. Custom fields: checkboxes visible but without the field name — cause found**

Targeted investigation (no guesswork, direct verification of the computed style of the
elements with real organization data): the generic CSS rule `.modal input{width:100%}`,
meant for the modal's text fields (PAT, work item creation), was mistakenly also applying
**to the checkboxes** in the custom fields list — being the only checkbox list in the app
actually nested inside a `.modal` (the Project/Epic/State ones live in a separate panel).
The result: every checkbox was forced to take up 100% of the flex row, squeezing the
label with the field name to **zero width** — the text was present in the DOM, correctly
colored, but effectively invisible. Fixed by excluding checkboxes from the rule. Verified
live: the label's computed width goes from 0 to a real value with the organization's 276
real custom fields.

**3. Targeted refresh after every write, safety polling reduced to 2 minutes**

After every operation the user performs in the app (dragging a bar, renaming, parent
reassignment, quick bar creation), the app now immediately re-reads from ADO **only that
single work item** (not the whole dataset) to get the authoritative post-write state —
useful if ADO applies server-side rules/computed fields after the write, without having
to wait for the next polling cycle. Background polling remains active as a safety net for
changes made by others directly on ADO (not catchable with a targeted refresh), with the
interval reduced from 5 to **2 minutes** since it no longer has to be the sole signal for
one's own changes. No websockets/webhooks: Azure DevOps supports outgoing Service Hooks,
but they would require a public endpoint reachable from ADO — disproportionate
infrastructure for a single-user desktop app.

---

## v1.10.0 (July 2026)
**FEATURE - Backlog TODO 9: multi-language (8 languages), first-launch wizard, tabbed settings, multi-PAT storage**

The three backlog TODO 9 requests, all verified live (real build, boot with and without
a configured PAT, runtime language switching including RTL Arabic, storage round-trip).

**1. Multi-language for the entire application — Italiano, English, Français, Español,
中文, 日本語, Русский, العربية**

New `js/i18n.js` module: a key→string dictionary for the 8 languages, applied to the DOM
via `data-i18n` / `data-i18n-title` / `data-i18n-placeholder` attributes (for text,
`title` and `placeholder`), plus `i18n.t(key, vars)` for strings built at runtime in
`app.js` (all toasts, the Start/Finish/Target/Sprint/Assignee/Effort tooltip labels, the
custom field counters, the wizard texts and the creation modal). The language persists in
`settings.json` (`lang`), with automatic detection from the system language on first
launch (`navigator.language`) if not yet set. Changing language from the **General** tab
in Settings applies **immediately**, without a restart: both the static markup
(`i18n.apply()`) and the dynamically built parts (tooltip, custom field list, PAT badge,
sprint dropdown) are re-rendered in place. For Arabic, the interface (toolbar, sidebar,
modals) mirrors with `dir="rtl"`, but the Gantt timeline (canvas), the row sidebar and the
status bar always stay left-to-right — time must flow in a consistent direction
regardless of language, never mirrored. Verified live with a temporary self-test: switch
to Arabic/Japanese and back to Italian, checking `dir`, the `lang-rtl` class and
translated text read directly from the DOM.

**2. First-launch wizard when no PAT is configured**

If the app starts with no saved PAT, instead of the Gantt view (empty and not very
explanatory for a first-time user) a full-screen overlay appears explaining in 3 steps
what a PAT is, how to create one (button that opens the Azure DevOps tokens page directly
in the system browser, with the organization name already shown) and where to paste it.
"Skip for now" leaves the previous behavior (empty Gantt, configurable later from
Settings); "Save and continue" saves the PAT and immediately starts the first data load,
exactly like the existing flow from the settings modal. Verified live: temporary backup
of the real PAT, empty boot (wizard shown, no errors in the log), restoring the real PAT,
clean restart.

**3. Settings redesigned with tabs: General / Providers & PAT / Custom Fields**

The single settings modal, which was getting crowded, is now split into three tabs:
- **General** (first tab shown by default): language and light/dark theme, synced in
  real time with the toolbar's theme button.
- **Providers & PAT**: the existing Azure DevOps PAT flow, unchanged in substance.
- **Custom Fields**: the existing custom field list, moved here with no change in
  behavior.

PAT storage (`secret.json`) has been generalized from a single token to a **per-provider
map** (`{providers:{ado:{pat,savedAt}, ...}}`), with automatic and transparent migration
of the old format on first launch — no action required, the existing PAT stays valid.
Only the `ado` provider is functionally wired up today (no other network call uses other
providers), but the storage is ready for a future Jira/Trello/GitLab PAT (TODO 7) without
another schema change. Verified live with a temporary self-test on a dummy `jira`
provider: save, read, list providers, remove — without ever touching the real ADO PAT
already in use.

---

## v1.9.0 (July 2026)
**FEATURE - Backlog TODO 8: background auto-refresh, smooth zoom, smarter tooltip, explained statistics**

Five requests from backlog TODO 8, all verified live with the organization's real data
(not just on paper).

**1. Custom fields "not showing" in Settings — full investigation**

Thoroughly investigated: the data pipeline (fetch ADO → filter `Custom.` → render) turns
out to be **correct and working** — verified live by driving the real flow (clicking the
settings button) with the organization's data: 276 custom fields retrieved and correctly
rendered in the DOM. Having been unable to reproduce a fault in the logic, the most
likely cause is that a network failure was passing **silently**: an error log was gated
behind `debugMode` (so invisible unless already enabled BEFORE the problem) and on
failure the list was silently restored to its previous state, with no message. Fixed
anyway:
- **Always-on logging** (no longer gated) for success and failure of custom field
  loading, both automatic on modal open and manual from the button.
- **Explicit error message** in the list on failure (previously: silently reverted to
  the previous state, often empty the first time).
- **Visible counter** ("N fields available · M selected") above the list, so it's
  immediately obvious whether the fetch succeeded just by glancing at it.
- Enlarged list box (160px → 320px) with its own border, to make it more recognizable
  as an independently scrollable area.

**2. Automatic background refresh**

Confirmed: the old prototype's mechanism (`startGanttV3.sh` + python web server) only
ever served to bypass `file://`'s CORS/localStorage issues, never an automatic refresh
mechanism — the only way to see updated data had always been the manual click on
**🔄 Live**. Added real **background polling**: every 5 minutes the app silently reloads
data from ADO (no blocking overlay, just a small spin on the Live button icon), skips the
cycle if a drag or another load is in progress, and retries on the next cycle in case of
error (logged, not shown with a toast so as not to be intrusive every 5 minutes).
Verified live with a shortened interval for testing: a full cycle correctly updated the
data (12414 → 12438 nodes, real new items that had arrived in the meantime).

**3. Smoother horizontal and vertical zoom**

Cause of the "imprecise" behavior: the zoom factor was **fixed per wheel event**, not
proportional to how much was actually scrolled. On a trackpad, a single gesture generates
many small events — each one still applied the full factor, which quickly multiplied into
a huge jump relative to the perceived gesture ("too far forward or too far back"). Fixed
by making the factor proportional to the actual magnitude of each event (`deltaY`), with a
per-event cap to avoid abrupt jumps during fast "inertia" scrolling. A single mouse wheel
click behaves as before; fine trackpad scrolling is now proportionally fine.

**4. The tooltip now closes during scroll/pan/zoom**

Previously it stayed open, "stuck" to fixed screen coordinates even when the bar it
referred to moved underneath it (vertical row scroll, horizontal pan, zoom). Now it
closes immediately on any scroll/pan/zoom, whether from the canvas or the sidebar —
verified live: opened a tooltip, simulated a scroll event, the tooltip disappears as
expected.

**5. Toolbar statistics explained on hover**

Every chip in the statistics panel (US, Planned, Completed, % progress) now has a native
tooltip that explains exactly what is calculated and with which ADO fields — including the
percentage formula (Completed ÷ Planned × 100) and the color thresholds (green/orange/red).

**Technical Changes:**
- `resources/js/app.js` — `loadFromADO(silent)`, `scheduleAutoRefresh()`,
  `AUTO_REFRESH_INTERVAL_MS`; horizontal/vertical zoom factor proportional to
  `Math.pow(base, -deltaY)` with clamp; `hideTooltip()` in `scrollTracksBy()`, in the
  wheel handler and at the start of Ctrl+drag pan; always-on logging + explicit error
  message + counter in the custom fields flow
- `resources/index.html` — `#customFieldsCount`, explanatory `title`s on the 4
  `.stat-chip`s, updated tooltip on the Live button
- `resources/styles/main.css` — `.custom-fields-list` enlarged with border,
  `.custom-fields-count`

**Benefits:** 🔍 custom fields finally diagnosable if something goes wrong; 🔄 data
always fresh without having to remember to press Live; 🎯 precise and predictable zoom;
🧹 tooltip that never stays "orphaned" on screen; 📖 transparent statistics, formula
always a hover away.

**Testing:** open Settings → 276 custom fields visible with counter; leave the app open
5+ minutes → data updates on its own (Live icon briefly spins); Ctrl+scroll with
trackpad → fine, predictable zoom; open a tooltip and scroll → it disappears; hover a
stats chip → formula explanation.

---

## v1.8.2 (July 2026)
**BUG FIX - Single click on a bar opened Azure DevOps even during a drag**

**Issue:** when dragging a bar to move it, releasing the mouse also opened the work
item's page on Azure DevOps — the drag-end click was being interpreted as a navigation
click.

**Implementation:**
- Removed the single `click` listener on the canvas that opened ADO.
- **Double-click** on an existing bar now opens the item on Azure DevOps — consistent
  with the sidebar, where double-click has always had this behavior. Reuses the same
  `dblclick` handler already used to create bars on empty rows (TODO 3): if the double
  click lands on an existing bar it opens ADO, if it lands on a User Story row with no
  bar it creates a minimal one, otherwise it does nothing.
- Removed the `justDragged` variable, no longer needed: it only existed to distinguish a
  navigation click from a drag-end click, a distinction that's no longer needed since a
  double-click can never be the accidental result of a drag.

**Verified live**: simulated a single click on a bar → no navigation; simulated a double
click on the same bar → the ADO page opened immediately (log `opened externally via
os.open`).

**Technical Changes:**
- `resources/js/app.js` — removed the `click` listener on `uiC`; `setupTimelineQuickCreate()`
  now also handles opening ADO on double-click of an existing bar; removed the
  `justDragged` variable

**Benefits:** 🖱️ dragging a bar no longer accidentally opens the browser; consistent
behavior between sidebar and canvas (double-click everywhere to navigate).

**Testing:** drag a bar to change its dates → no browser opens on release; double-click
a bar → the ADO page opens.

---

## v1.8.1 (July 2026)
**UX IMPROVEMENT - Pastel bars, accented badges, persisted horizontal position/zoom**

**1. Bars had become too vivid**

The v1.8.0 fix for contrast in the light theme applied the accented palette EVERYWHERE,
including bar fills in the Gantt chart — which instead needs to stay soft/pastel, not
"neon". Fixed by separating two functions:
- `usColor(id)` — always the original pastel palette, for **fills** (bar body, target
  overlay, container hatch fill). No longer theme-aware.
- `usAccentColor(id)` — the accented/readable variant, reserved for **small text**
  (sidebar #id badges, tooltip #id chips) where contrast is actually needed.

Result: bars in the Gantt chart go back to being pastel as before in both themes, while
ids stay readable in the light theme as requested in the previous fix.

**2. Horizontal zoom and time position now persisted**

Previously, horizontal zoom and position on the timeline reset on every restart (always
back to "today", zoom 1.0x) — only vertical row zoom was already saved. Now both are
remembered and the app reopens exactly where you left it.

**Technical note**: the pixel offset itself wasn't saved, but the **calendar date** at
the view's left edge. The reason: `TIMELINE_START` (the origin from which offsets are
measured) has no longer been a fixed constant since v1.6.0 — it is recomputed on every
load from real ADO/sprint data, so it can shift slightly from one session to the next. A
saved pixel offset would point to a different day if `TIMELINE_START` shifted; a calendar
date won't, it is always correctly re-projected onto the current timeline on restart.

**Verified with a real process restart** (not just in memory): set a position (zoom 2.3x,
July 23, 2025), saved, process terminated, restarted — the log confirms `viewport
restored: zoom=2.3 savedDate=2025-07-23`, exactly the value left.

**Technical Changes:**
- `resources/js/app.js` — `usColor()`/`usAccentColor()` split apart (previously a single
  theme-aware function); `saveViewportPosition()`/`restoreViewportPosition()`, hooked
  into every interaction that changes zoom/horizontal position (Ctrl drag, Ctrl/Shift
  wheel, zoom slider, Today button); called both at boot and after an automatic live
  load (in case `TIMELINE_START` changes when real data arrives)

**Benefits:** 🎨 bars soft again, ids always readable; 🧭 pick up work exactly where you
left it, without having to find zoom and position again every time.

**Testing:** drag/zoom the timeline, close and reopen the app → it reopens at the same
position and zoom; verify that bars in the light theme are pastel again and ids are
readable in both themes.

---

## v1.8.0 (July 2026)
**FEATURE - macOS .app bundle with the correct name everywhere + more readable colors in light theme**

**1. The app was named "neutralino-mac_x64" instead of "Gantt AI"**

**Root Cause:** Neutralino only ships a bare binary, not a real macOS `.app` package. A
renamed binary still shows its own **file name** as the application's identity
everywhere in macOS (menu bar, Dock, Cmd+Tab, Activity Monitor) — the window title
("Gantt AI v1.8.0 — ...") is unrelated, it's different information from what the OS
shows as the "application name". In development mode (`neu run`) this is structural and
can't be fixed without abandoning the live-reload development workflow — but for the
**distribution** package (the one the end user actually runs) it needed fixing.

**Implementation:**
1. ✅ **A real `.app` bundle**, built by `build-package.sh` from the universal
   (x64+arm64) binary already produced by Neutralino: `Gantt AI.app/Contents/{MacOS,
   Resources}/` structure with an `Info.plist` declaring `CFBundleName`/
   `CFBundleDisplayName` = "Gantt AI", `CFBundleIdentifier` = `com.ganttai.app`, icon,
   version.
2. ✅ **`.icns` icon generated** from the same source `appIcon.svg` (extended
   `scripts/render-icons.js` with the 512/1024 sizes required by `iconutil`).
3. ✅ **Real executable moved into `Contents/Resources/`**, with a small wrapper script
   as `CFBundleExecutable` that `cd`s into the right folder before launching it —
   necessary because Neutralino's `resources.neu` resolution has so far only been
   verified to work relative to the working directory (a pattern already used by the old
   `launch-mac.sh`), and Finder launches a `.app` without guaranteeing that folder.
4. ✅ **"Unlock and launch Gantt AI.command" script**: since the app is unsigned (no
   Apple Developer ID), Gatekeeper blocks it on first launch as "unidentified developer"
   — this script removes the quarantine attribute once, then double-clicking
   `Gantt AI.app` works normally forever after.

**Verified live**: bundle compiled and actually launched — `lsappinfo` confirms
`LSDisplayName="Gantt AI"`, `bundleID="com.ganttai.app"`, correct version, and even the
auxiliary WebKit processes are named "Gantt AI Networking"/"Gantt AI Web Content" (macOS
derives them automatically from the parent app's name) — not a desk check.

Windows was already correct (exe metadata via `rcedit`: ProductName/FileDescription =
"Gantt AI"); Linux was already reasonable (`.desktop` file with `Name=Gantt AI` + renamed
binary).

**2. Colors too light in the light theme**

The pastel palette (`PASTELS`) used for sidebar #id badges and for bar fills in the Gantt
chart is designed to stand out on a **dark** background: an already-light pastel color,
used as text/border color on a **light** background, loses almost all contrast ("light on
light").

**Implementation:**
- Computed a **light-theme variant** of the same palette (same hues, same chromatic
  "identity") via HSL conversion, adding a check on **WCAG relative luminance** — simple
  HSL lightness reduction wasn't enough for hues like yellow/lime green, which the eye
  perceives as "light" even at the same L value; now every color is darkened until its
  actual perceived luminance drops below a fixed threshold, not just its HSL number.
- `usColor()` is now **theme-aware**: a single point of change applies the fix
  everywhere (sidebar badges, bar fills, canvas badges and labels, tooltip badge, target
  diamond gradient) without having to touch every caller individually.
- Verified live by comparing `usColor()` in dark vs light theme for several ids: e.g.
  `#ffffb5` (pastel yellow, unreadable on light background) becomes `#8c8c00` (mustard,
  well readable) in light theme, keeping the same hue.

**Technical Changes:**
- `scripts/render-icons.js` — also generates `appIcon.icns` (macOS-only, via
  `iconutil`) and the 512/1024 sizes needed
- `build-package.sh` — macOS section rewritten: full `.app` bundle with `Info.plist`,
  `Contents/MacOS/Gantt AI` wrapper, binary in `Contents/Resources/Gantt AI-bin`,
  Gatekeeper unlock script; removed the loose mac binaries and the old `launch-mac.sh`
- `resources/js/app.js` — `hexToHsl()`/`hslToHex()`/`relLuminance()`, `PASTELS_LIGHT`
  computed once at startup, `usColor()` now reads `data-theme` from the DOM

**Benefits:** 🍎 the app is named "Gantt AI" everywhere in macOS, not just in the window
title; 🔓 ready for daily use without having to run a script every time; 👁️ ids and bars
readable in light theme too.

**Testing:** double-click `Gantt AI.app` (after the first unlock) → correct name in the
menu bar/Dock/Cmd+Tab; switch to light theme → #id badges and bars clearly visible, no
longer "washed out".

---

## v1.7.2 (July 2026)
**FEATURE - Fix invisible stats panel, hierarchy-level filter, tooltip navigable with images and attachments**

**1. Real bug found: the v1.7.0 stats panel was invisible**

The author reported not seeing the effort summary described in the v1.7.0 notes. Cause:
the toolbar (5 dropdowns + zoom selector + various buttons + PAT badge + stats panel) had
no `flex-wrap`, so on windows that weren't very wide the content exceeded the available
width and the stats panel — the last element — was pushed past the window's right edge,
**literally off-screen, with no scrollbar to reach it**. Verified with a live test:
`left=1035 right=1480 windowW=1500` before the fix (out of the 1500px available in some
layouts), back within bounds after the correction.

**Fix**: the horizontal zoom slider (requested elsewhere, see point 2) was moved from the
toolbar to the status bar at the bottom, freeing up space; also the toolbar now **wraps
onto a second row** instead of pushing content out of view if there isn't enough space —
this must not be able to happen again, silently, in the future.

**2. Horizontal zoom moved to the bottom**

The "Zoom" slider now lives in the status bar, next to the value it already showed
("zoom: 1.0x") — more consistent, and it's the same move that fixed the stats panel bug.

**3. "Level" filter (Epic / Feature / User Story)**

New dropdown in the toolbar, right after the State filter: **Epics only**, **Up to
Feature**, **Up to User Story** (default). Controls how deep into the hierarchy rows/bars
are drawn. Hidden rows are NOT excluded from the rollup: an Epic bar in "Epics only" mode
still shows the aggregated dates/effort of all its hidden descendants (rollup and
progress bar remain unchanged, only the detail rows disappear) — and for the same reason
the toolbar stats panel keeps showing the real total, not zeroed out, when the displayed
level is narrowed (depth is a display control, not a data filter, exactly like
collapse/expand).

**4. Navigable tooltip: stays open, closes when it should**

Previously, moving from the bar toward the tooltip (to scroll the description or click a
link) closed the tooltip halfway — the mouse had to cross an empty stretch of canvas
between the bar and the tooltip, and any movement over that empty stretch closed it
immediately. Now the tooltip is fully interactive (`pointer-events:auto`) and managed
with a **grace timer** (300ms): it only closes if the mouse doesn't return to a bar or
enter the tooltip within that time. It also closes on an outside click, or when hovering
another bar (which immediately opens the new tooltip). Also fixed a side effect: the
tooltip used to be rebuilt on every tiny mouse movement *over the same bar*, causing
flicker now that it contains asynchronously loaded images/attachments — now it only
rebuilds when the bar under the cursor actually changes.

**5. Images in the description**

Images embedded in the description (e.g. screenshots attached to the text) are now
shown. Non-obvious technical note: ADO images require the same PAT used for all other
calls — a plain `<img src="https://dev.azure.com/...">` doesn't carry the auth header
and would fail with 401/403. The solution: before insertion into the DOM, the URL is
"diverted" (`data-lazy-src` + a transparent pixel placeholder) so the browser never
attempts the unauthenticated request; right after, the image is downloaded with the same
authenticated mechanism used for the rest of the app and converted to a data URL. The
result is cached by URL (no double download if the same image reappears). Verified with
a real work item (`#64441`) — image loaded correctly end-to-end.

**6. Attachments section + on-hover image preview**

The tooltip now shows an **Attachments** section (fetched lazily per work item when the
tooltip opens, not in the bulk load — avoids weighing down the initial load for the few
items that actually have attachments). Hovering an **image** attachment's name opens a
small preview popup positioned next to the name, using the same authenticated fetch/cache
mechanism as description images.

**Technical Changes:**
- `resources/index.html` — `#typeLevelFilter` filter, zoom moved to status bar,
  `#attachmentPreview` element
- `resources/styles/main.css` — `.toolbar` with `flex-wrap`, `.sb-zoom-control`,
  `.tt-attachments*`, `.attachment-preview`, shimmer for loading images
- `resources/js/ado.js` — `isAdoHostedUrl()`, `fetchAsDataUrl()`, `fetchAttachments()`
- `resources/js/app.js` — `TYPE_LEVEL`/`maxTypeLevel` in `flattenTree()`,
  `scheduleHideTooltip()`/`cancelHideTooltip()`/`setupTooltipInteractivity()`,
  `deferAdoImages()`/`hydrateAdoImages()`/`resolveAdoAsset()`, `getAttachments()`/
  `renderAttachmentsHtml()`/`wireAttachmentHovers()`/`setupAttachmentPreview()`,
  mousemove rebuild-tooltip-only-on-change guard

**Benefits:** 📊 the stats panel finally visible; 🔍 control over hierarchy depth without
losing rollups; 🖱️ tooltip finally usable (scroll, click a link) without disappearing;
🖼️ rich description content (images) and attachments visible directly from the Gantt
chart.

**Testing:** verified live with the organization's real data — stats panel within window
bounds; "Epics only" shows only Epic rows; tooltip stays open during a simulated
mouseenter and closes after mouseleave; a real work item's image downloaded and converted
to a data URL successfully; attachment probe on 15 real work items with no errors.

---

## v1.7.1 (July 2026)
**BUG FIX - Markdown descriptions shown as raw text in the tooltip**

**Issue:** some work item descriptions (e.g. `#123919`) appeared in the tooltip as a
single block of text with no line breaks, with literal `##`/`###` symbols and backticks
instead of headings/formatting — see screenshot provided by the author.

**Root Cause:** `System.Description` in ADO is almost always HTML (rich-text editor), but
some teams write the description directly in **plain Markdown** without going through
the editor. The tooltip (introduced in v1.7.0) always assumed HTML: feeding Markdown text
to an HTML parser causes "single line breaks" to be treated as ordinary spaces (HTML's
standard whitespace-collapsing rule) and symbols like `##`/`**`/backticks remain literal
characters instead of being interpreted — result: a single unreadable paragraph.

**Implementation:**
1. ✅ **Automatic HTML vs Markdown detection** (`looksLikeHtml()`): looks for recognizable
   HTML tags (`<p>`, `<div>`, `<strong>`, ...) before deciding how to treat the content.
2. ✅ **Minimal Markdown→HTML converter** (`markdownToHtml()`, vanilla JS, no library):
   ATX headings (`#`..`######`), bold/italic, inline and block code (` ``` `, stripping
   the language tag), bulleted/numbered lists, links, paragraphs and line breaks. The
   output still goes through `sanitizeHtml()` (defense in depth).
3. ✅ Verified both with a synthetic sample modeled on the screenshot, and with a real
   work item (`#58719`) that instead contains genuine HTML from the ADO editor (with an
   @mention) — the existing HTML path continues to work correctly, including removal of
   the invalid `data-vss-mention`/`href="#"` attributes from @mentions.

**Technical Changes:**
- `resources/js/app.js` — `looksLikeHtml()`, `markdownToHtml()`; `showTooltip()` picks
  the correct path before calling `sanitizeHtml()`

**Benefits:** 📄 Markdown descriptions now read as intended (headings, lists, code, bold,
line breaks); 🔒 no reduction in security — converted Markdown still passes through the
HTML sanitizer like any other content.

**Testing:** hover a work item with a Markdown description (e.g. `#123919`) → headings
and lists rendered correctly; hover a work item with genuine HTML from the ADO editor →
unchanged behavior.

---

## v1.7.0 (July 2026)
**FEATURE - Live search, cascading Sprint filter, effort panel, redesigned tooltip, Mac zoom fix**

Five requests from the author after daily use of the app.

**1. Vertical zoom fix on Mac**

`Alt+scroll` for vertical row zoom wasn't working reliably on Mac: on some trackpads,
WebKit intercepts Option+wheel as a "smart magnify" gesture instead of passing it through
as a normal wheel event with `altKey`. Added **Cmd (⌘) as an alternative**: now
`Alt/Cmd+scroll` both perform vertical zoom. Status bar help text updated.

**2. Cascading Sprint filter**

The Sprint dropdown always showed ALL sprints from ALL loaded projects, even when
Project/Epic were already filtered. It now uses `getFilterCandidateNodes()` — the same
function already used by the State filter — so the options automatically narrow to only
the sprints actually present among the work items of the selected projects/epics, with
the same update triggers as State (Project/Epic checkboxes, Select all/none).

**3. Live search in the sidebar**

Below the "Epic / Feature / User Story" header (next to "Collapse/expand all") a search
box has appeared: filters in real time (120ms debounce) by **title**, **assignee** or
**#ID**, case-insensitive. Consistent cascade with the other filters: an Epic/Feature
stays visible if one of its descendants matches, even if the Epic's own title doesn't
contain the searched text. Esc in the box clears the search without closing other modals
(the global Esc shortcut is isolated from this field).

**4. Effort stats panel (toolbar, top right)**

The old "X US visible · Y total" has become a **chip summary**: filtered/total US count,
**Planned effort**, **Completed**, and a colored **% progress** chip
(green/orange/red, same threshold as the mini progress bar on the bars). Recalculates
automatically on every filter change (Project/Epic/State/Sprint/Search) — the total is
that of the User Stories matching the current filters, regardless of row collapse/expand
(collapsing a row is only a visual convenience, not a filter: "how much am I planning"
stays stable even if you collapse an Epic).

**5. Redesigned tooltip**

The popup on hovering a bar was a sequence of stacked rows, hard to read and without the
work item's description. Now:
- **Size** ~1/6 of the screen (`min(440px,36vw)` × up to `min(70vh,620px)`)
- **HTML description** of the work item (new `System.Description` field in the fetch),
  rendered as you'd see it on Azure DevOps (paragraphs, lists, tables, links, images), in
  a box that **scrolls independently** (max 200px) so it doesn't blow up the tooltip's
  height
- **Data organized in a table** (icon+label / value grid) instead of scattered rows:
  Start, Finish, Target, Sprint, Assignee, Effort, cascading Task rollup, completed,
  custom fields — all aligned in columns
- Header with badge (#id/state/type), title and project unchanged in style

⚠️ **Important security note**: the description comes from an ADO rich-text field, so
it's HTML written by the organization's users, not generated by the app. Inserting it as-
is into the DOM (`innerHTML`) would be a real XSS risk — and in this app more serious
than usual, because the Neutralino context has access to system APIs (filesystem, command
execution) that a normal browser doesn't grant to a web page. A **whitelist-based HTML
sanitizer** (`sanitizeHtml()`, vanilla JS, no library — consistent with DevOps Time's
"no frontend dependencies" convention) was therefore written:
- Tags not on the whitelist are "unwrapped" (the text stays, the tag disappears) —
  recursively, so a dangerous tag nested inside an unknown tag can't slip past
  sanitization (a bug found and fixed during testing: a first attempt with a single
  "snapshot" pass let `<foo><img onerror=...></foo>` through)
- Attributes not on the whitelist are removed from every surviving tag (no `onclick`,
  `onerror`, `style`, ...)
- `href`/`src` accepted only if `http(s)://` or `data:image/` — no `javascript:`
- Verified with 8 real payloads (script, onerror, div+onclick+style, nested SVG,
  javascript: URI, HTML comments, nested bypass) — all correctly neutralized

**Technical Changes:**
- `resources/js/app.js` — `sanitizeHtml()`, `ttRow()`, `showTooltip()` rewritten,
  `setupWorkItemSearch()`, `matchesSearch()`/`searchQuery`, `computeVisibleEffortSummary()`/
  `updateStatsPanel()`, `refreshSprintFilterOptions()` now uses `getFilterCandidateNodes()`,
  `state.HEADER_H` = `RULER_H(72)+SEARCH_ROW_H(34)`, wheel handler accepts `e.metaKey`
- `resources/js/ado.js` — added `System.Description` to `ADO_FIELDS`, node with
  `description` field
- `resources/index.html` — search row below the sidebar header, chip stats panel in the
  toolbar
- `resources/styles/main.css` — `.tt-desc`/`.tt-table` (new tooltip), `.label-search-*`,
  `.stat-chip`/`.stats-panel`

**Testing:** search "mario" in the sidebar → only rows with Mario as assignee (+ ancestor
Epics/Features); change the Project filter → Sprint dropdown updates; filter by a State →
effort panel recalculates; hover a bar with a rich description (images, tables) → renders
correctly, internal scroll works without scrolling the whole tooltip; Cmd+scroll on Mac →
vertical row zoom.

---

## v1.6.0 (July 2026)
**FEATURE - Per-project sprint calendar (live from ADO) + bars with ID badge and readable title**

Two requests from the author after real use with multi-project data.

**1. Generalized sprint calendar (no longer hardcoded/global)**

The old `SPRINTS` was a fixed array of 19 sprints copied from a single project's dates
(`Contoso-Onboarding`) and used for ALL projects via a `/Sprint (\d+)/`
regex. Checking against the organization's real data, projects have completely different
calendars:
- `Contoso-Platform`: iterations **nested by team** (`"Test Team\Sprint 1"`,
  `"OTP\Sprint 1"`), with **2025** dates, never matching the hardcoded calendar.
- `Fabrikam`: iteration name `"Sprint Team Azzurro 1"` — the old `/Sprint (\d+)/`
  regex would never have recognized it (no digit after "Sprint ").
- `Basic-POC - Contoso MDC`: iterations present but **with no dates configured**.

With the old calendar, User Stories with no date on Contoso/Fabrikam would have
silently gotten the wrong dates (or no date). Now every project uses **its own**
calendar, fetched live from ADO:

- ✅ **`ado.fetchProjectIterations(project)`**: `GET .../_apis/wit/classificationnodes/
  Iterations?$depth=20`, flattened into `{name, path, start, finish}` per node (path
  relative to the project, without the technical `\Iteration\` segment).
- ✅ **Exact per-project matching**: the work item's `System.IterationPath` (e.g.
  `"Contoso-Platform\Test Team\Sprint 1"`) is reduced to the same relative path
  and compared ONLY against that work item's own project's iterations — never against
  another project's, even with the same name.
- ✅ **No invented dates**: if a project has no configured iterations, or the iteration
  has no dates, the User Story stays without a bar — only the days are shown, as
  requested.
- ✅ **Sprint bands in the background** are now drawn from the union of the iterations
  (with dates) of all loaded projects, not from a fixed array; with multiple projects
  shown together, the band shows `Project · SprintName` to avoid ambiguity between
  same-named sprints.
- ✅ **Dynamic Sprint filter**: the dropdown options are generated from the (leaf) names
  actually present in the loaded data — works with any naming convention, not just
  "Sprint N".
- ✅ **Default target in quick creation (TODO 1)**: now computed from the parent's
  project calendar (end of the current/next sprint), with an explicit fallback to +14
  days and a UI warning when the project has no configured calendar.
- ✅ **Persistence**: the per-project calendar travels in the same `cache.json` as the
  nodes, so sprint bands are visible right at boot, before a live refresh.
- ✅ **Note for the future (Jira, TODO 7 spec)**: when a Jira provider is added, it will
  need to expose an equivalent per-project/board sprint calendar via its Sprint/Board API
  (`/rest/agile/1.0/board/{id}/sprint` or the issue's Sprint custom field) in the same
  `iterationsByProject` shape — never a shared global calendar there either. Noted in
  `ado.js` and in `docs/BACKLOG.md`.

**Verified with the organization's real data**: 4 projects, 46 iterations with dates
correctly retrieved, including the "zero iterations with dates" case (Basic-POC) handled
with no errors.

**2. Bars with ID badge + readable title (like the sidebar)**

Bars now show the ID as a **colored badge/pill** (same visual language as the `#id` tag
in the sidebar) followed by the **title** — bold for Epic/Feature, semi-bold for User
Stories — truncated with an **ellipsis** instead of disappearing entirely below a fixed
threshold. Previously the title only appeared if the bar exceeded 180px, otherwise it
disappeared completely; now there is always at least the ID badge, and the title appears
(even truncated) starting from much narrower bars.

**Technical Changes:**
- `resources/js/ado.js` — `fetchAllWorkItemIds` also returns the involved projects;
  `apiIterationRelativePath`/`workItemIterationRelativePath`/`flattenIterationTree`/
  `fetchProjectIterations`/`findIterationForNode`; `parseNode` uses
  `iterationsByProject` instead of the old `sprints` array+regex; `loadAllNodes` returns
  `{nodes, iterationsByProject}`
- `resources/js/storage.js` — `cache.json` now includes `iterations` (serialized Map)
- `resources/js/app.js` — removed `SPRINTS`/`DEFAULT_SPRINTS`; added
  `PROJECT_ITERATIONS`/`ALL_ITERATIONS_FLAT`/`rebuildIterationsFlat()`;
  `recomputeTimeline()` derives the range from nodes+iterations with a rolling-window
  fallback; `renderBg()` draws the bands from `ALL_ITERATIONS_FLAT`; `matchesFilter`/
  `refreshSprintFilterOptions()` replace the "Sprint N" regex with a match on the leaf
  name; `suggestedTargetDate(project)` for the creation modal; badge+title in
  `renderTracks()` with a new `truncateToWidth()` helper

**Testing:** with multiple projects selected, the sprint bands in the background show
real per-project names and dates; a User Story from a project with no configured calendar
shows no bar until it's given explicit dates; the Sprint filter lists the real names
present in the data; bars show the #id badge + readable title at almost every zoom level.

---

## v1.5.1 (July 2026)
**BUG FIX - Double-click on User Story and clicking bars didn't open Azure DevOps**

**Issue:** in Neutralino, double-clicking a User Story row in the sidebar and clicking
bars on the timeline no longer opened the work item's page on Azure DevOps (it worked in
the original web prototype, which ran in a real browser).

**Root Cause:** `openExternal()` called `Neutralino.os.open(url)` with a **silent**
`.catch(() => window.open(url, '_blank'))`: if `os.open` failed for any reason (system
permission, platform edge case, etc.), the error was swallowed with no trace in the log,
and `window.open()` inside Neutralino's webview **doesn't spawn the system browser**
(at best it opens an invisible child webview) — so visually "nothing happened" and there
was no way to tell why.

**Diagnosis:** verified by calling `os.open` directly on Neutralino's native websocket
(bypassing the UI) — the API responds correctly; then verified with synthetic events
(`dispatchEvent`) on the app's real handlers that both the sidebar double-click and the
bar click reach `openExternal()` without exceptions. The cause was therefore solely the
lack of a reliable fallback and logging for cases where `os.open` doesn't behave as
expected.

**Implementation:**
1. ✅ **Reliable fallback**: if `Neutralino.os.open()` fails, `Neutralino.os.execCommand()`
   is tried with the platform's native command (`open` on macOS, `start` on Windows,
   `xdg-open` on Linux) — much more universally supported.
2. ✅ **Explicit logging** of every failure (never silent again) via `logger.always`, with
   a visible error toast to the user if the fallback also fails.
3. ✅ **Global `window.onerror` / `unhandledrejection`**: any unhandled JS exception now
   ends up in the log instead of vanishing into thin air — useful for diagnosing future
   similar bugs without having to repeat the investigation from scratch.

**Technical Changes:**
- `resources/js/app.js` — `openExternal()` rewritten (async, execCommand fallback,
  logging), added global `error`/`unhandledrejection` listeners

**Benefits:** 🔗 double-click in the sidebar and clicking bars reliably open Azure DevOps
again on all platforms; 🔍 any future issues of this kind will be visible in
`logs/app.log` instead of manifesting as "nothing happens".

**Testing:** double-click a US row → the ADO page opens in the system browser; click a
bar on the timeline → same behavior; with Ctrl+Shift+D active, `logs/app.log` shows
`API_DEBUG: opened externally via os.open: ...` for every open.

---

## v1.5.0 (July 2026)
**UX IMPROVEMENT - Flat Font Awesome icons + extended child hierarchies + new target marker**

Three requests from the author after the first real use:

**1. Flat Font Awesome icons everywhere (DevOps Time family requirement)**

All emoji icons in the interface were replaced with **Font Awesome 6.5.1** (same cdnjs
CDN as DevOps Time), except the app icon, which remains unchanged:
- Toolbar: `fa-folder` Projects, `fa-sitemap` Epics, `fa-bullseye` State, `fa-moon/fa-sun`
  theme, `fa-calendar-day` Today, `fa-rotate` Live, `fa-gear` settings, `fa-key` PAT badge
- Sidebar: caret `fa-caret-right/down`, hover actions `fa-plus`/`fa-pen` (pencil now
  flat), `fa-angles-up/down` collapse all
- Work item types with ADO-style colors: `fa-crown` Epic (orange), `fa-trophy` Feature
  (purple), `fa-book-open` User Story (light blue), `fa-list-check` Task (yellow)
- Tooltip: `fa-folder`, `fa-calendar-day`, `fa-flag-checkered`, `fa-gem`,
  `fa-calendar-week`, `fa-user`, `fa-clock`, `fa-ruler-combined`, `fa-receipt`,
  `fa-puzzle-piece`, `fa-chart-gantt`
- Toasts with automatic icon (`fa-circle-check` / `fa-triangle-exclamation`), spinner
  `fa-spinner fa-spin` on loading buttons, `fa-inbox` empty state
- **Canvas**: the Epic/Feature glyphs on the bars and the overrun warning use the
  "Font Awesome 6 Free" font loaded via `document.fonts.load` (`FA_CANVAS`, clean
  fallback if the font isn't available)

**2. Extended child hierarchies (＋ menu)**

Feature and User Story can now nest under themselves:
- Epic → Feature
- Feature → **Feature**, User Story
- User Story → **User Story**, Task
- Task/Bug/Epic never nest under themselves.
The ＋ menu shows all available options with colored type icons.

**3. Redesigned target marker ("gem")**

The old flat diamond is now a **faceted gem**: silhouette with quadratic curves, a
vertical light→dark gradient in the bar's color, crisp outline, facet lines, specular
highlight and a soft glow (more intense on hover). Scales with vertical zoom; drag hit
area increased (8→10px).

**Technical Changes:**
- `resources/index.html` — FA 6.5.1 link, all icon markup
- `resources/js/app.js` — `typeIconHtml()`, `FA_CANVAS`/`loadCanvasIconFont()`,
  `drawTargetMarker()` (+ `hexToRgb`/`mixColor`), extended `CHILD_TYPES`, toast with
  icon, emoji removed from all messages
- `resources/styles/main.css` — `.wi-*` type colors, `.tt-ic`, `.toast-ic`, tb-btn flex

**Benefits:** 🎨 flat look consistent with DevOps Time; 🌳 real ADO hierarchies (nested
Feature/US); 💎 target marker recognizable and pleasant at every zoom level.

**Testing:** check flat icons in toolbar/sidebar/tooltip/modals; hover a US → ＋ → menu
with "New child User Story" and "New child Task"; a bar with a target → faceted gem with
glow on hover.

---

## v1.4.0 (July 2026)
**FEATURE - Inline title rename from the sidebar (TODO 4 spec)**

Hovering a sidebar row shows the ✏️ icon: clicking it turns the title into an inline
input. **Enter or blur** confirms, **Esc** cancels.

**Implementation:**
- `startInlineRename()` in app.js: input overlaid on the title, optimistic update with
  rollback on write error.
- `ado.patchTitle()`: PATCH `System.Title` via json-patch.
- If the renamed node is an Epic, the Epic selection and dropdown are resynced.

**Technical Changes:**
- `resources/js/app.js` — `startInlineRename()`, ✏️ icon in `buildLabels()`
- `resources/js/ado.js` — `patchTitle()`
- `resources/styles/main.css` — `.lbl-rename-input`, `.lbl-actions`

**Benefits:** ✅ rename in 2 clicks without opening the browser; 🔒 ADO stays the source
of truth.

**Testing:** hover a row → ✏️ → edit → Enter → confirmation toast; verify the new title
on ADO. With a read-only PAT: error toast + title restored.

---

## v1.3.0 (July 2026)
**FEATURE - Double-click on an empty timeline creates a minimal bar (TODO 3 spec)**

If a User Story has no Start/Finish (no bar drawn), double-clicking an empty point on the
timeline on its row creates: **Start = clicked day**, **Finish/Target = clicked day + 3
days**, with an immediate PATCH to ADO (same logic as `commitBarDrag`).

**Implementation:**
- `setupTimelineQuickCreate()` in app.js: row hit-test from Y, guard "only US with no
  bar", optimistic update + rollback on error.

**Technical Changes:**
- `resources/js/app.js` — `setupTimelineQuickCreate()` (`dblclick` listener on the #ui
  canvas)

**Benefits:** ⚡ immediate planning of newly created US; no "ghost" bar for rows that
already have one.

**Testing:** US with no dates → double-click on the timeline → 3-day bar + toast; verify
the dates on ADO.

---

## v1.2.0 (July 2026)
**FEATURE - Vertical drag of User Stories to reassign the parent (TODO 2 spec)**

Dragging a User Story row vertically in the sidebar lets you move it under another
Feature/Epic: on release the app updates the hierarchy on ADO.

**Implementation:**
- Drag with a 5px threshold (a click stays collapse/expand), floating ghost with the US
  name, highlighting the **actual** destination parent (blue border) or an invalid
  target (red border). Dropping without a valid parent = operation canceled.
- Valid targets: a Feature/Epic row (becomes the parent) or a US row (same parent as that
  US). Dropping on the current parent or on itself/a descendant = invalid.
- **`System.Parent` is read-only on ADO**: reassignment goes through relations —
  `ado.setParent()` does a GET with `$expand=relations`, removes the existing
  `System.LinkTypes.Hierarchy-Reverse` relation (by index) and adds a new one.

**Technical Changes:**
- `resources/js/app.js` — `beginRowDrag()`, `dropParentFor()`, `commitReparent()`
- `resources/js/ado.js` — `setParent()`
- `resources/styles/main.css` — `.drag-ghost`, `.drop-target`, `.drop-invalid`,
  `.drag-source`

**Benefits:** 🔀 hierarchy restructuring directly from the Gantt chart; 🎯 clear visual
feedback on where the US will end up; 🔒 write only on a valid drop.

**Testing:** drag a US under another Feature → blue highlight → release → toast +
hierarchy updated on ADO (🔄 refresh to confirm). Drop on an invalid row (same parent,
itself) → red border, no write.

---

## v1.1.0 (July 2026)
**FEATURE - Quick work item creation from the sidebar (TODO 1 spec)**

Hovering a sidebar row shows the ＋ icon: opens a menu with the child type consistent
with the ADO hierarchy (Epic → Feature, Feature → User Story, User Story → Task), then a
modal with Title, Description, Start (default today), End (empty), Target (default end
of the current sprint from the SPRINTS calendar), Effort.

**Implementation:**
- POST `/{project}/_apis/wit/workitems/${Type}?api-version=7.1` with
  `application/json-patch+json` and parent via the `System.LinkTypes.Hierarchy-Reverse`
  relation (fits in the creation body: no second PATCH needed).
- **Effort on the correct field per type** (spec §3.5): Task → `OriginalEstimate`; other
  types → `Custom.Effortestimate` with **automatic retry** on
  `Microsoft.VSTS.Scheduling.Effort` if the ADO process doesn't have the custom field.
- The created node is normalized from the POST response (`ado.parseWorkItem`) and merged
  into the local model: ADO stays the source of truth (TODO 5 spec), no full refetch.

**Technical Changes:**
- `resources/js/ado.js` — `createWorkItem()`, `parseWorkItem()` exposed
- `resources/js/app.js` — `showTypeMenu()`, `openCreateModal()`, `submitCreateModal()`,
  hover icons in `buildLabels()`
- `resources/index.html` — `#createModal` modal
- `resources/styles/main.css` — `.lbl-actions`, `.type-menu`, form styles

**Benefits:** ➕ create Feature/US/Task without leaving the Gantt chart; 📅 smart
defaults (today + end of current sprint); 🧮 the newly created Task immediately enters
the effort rollup.

**Testing:** hover an Epic → ＋ → "New child Feature" → fill in → Create → toast with
the new #ID, row visible in the tree, work item verifiable on ADO with the correct
parent.

---

## v1.0.1 (July 2026)
**BUG FIX - Application icon with white background**

**Issue:** the icon appeared with a white background on macOS (Dock/Finder) and inside
the app.

**Root Cause:** the PNGs had been rasterized from the SVG with `qlmanage` (QuickLook),
which doesn't preserve the alpha channel: the rounded corners became opaque white.

**Implementation:** rasterization redone with **sharp** (libvips) → RGBA PNGs with real
transparency at all sizes (16→256) + regenerated Windows ICO. New reusable script
`scripts/render-icons.js` (`node scripts/render-icons.js` after every SVG change).

**Technical Changes:**
- `scripts/render-icons.js` (new) — SVG → RGBA PNG → ICO pipeline
- `resources/icons/*` — all PNGs and the ICO regenerated (colortype 6 = RGBA verified)
- `package.json` — `sharp` devDependency

**Benefits:** ✅ no more white corners in the Dock, Finder, in-app toolbar and Windows
taskbar.

---

## v1.0.0 (July 2026)
**FEATURE - Full port from web prototype to Neutralino.js**

First desktop release of **Gantt AI**: porting the single-file `Gantt_V3.html` prototype
(vanilla HTML+CSS+JS served via `python3 -m http.server`) to a native Neutralino.js
desktop application, per `NEUTRALINO-PORT-SPEC.md`.

**Implementation:**

1. ✅ **Modular architecture** — the ~2000-line monolith was broken down into modules:
   - `resources/js/ado.js` — Azure DevOps data access layer (the ONLY place that knows
     about `dev.azure.com` and the `System.*`/`Microsoft.VSTS.*` fields —
     future-proofing for multi-provider, TODO 7 spec)
   - `resources/js/app.js` — application core (tree, rollup, filters, canvas, drag&drop)
   - `resources/js/storage.js` — file-based persistence (replaces localStorage)
   - `resources/js/logger.js` — logging system ported from DevOps Time

2. ✅ **Neutralino persistence (§5 spec)** — three files in `<data>/Gantt AI/`:
   - `settings.json` (UI preferences: filters, collapsed rows, zoom, theme, custom
     fields, debugMode)
   - `cache.json` (last successful fetch: nodes + timestamp — separate file because it's
     large)
   - `secret.json` (PAT obfuscated with XOR+base64 + save date — never in plaintext,
     never logged)

3. ✅ **Smart caching from DevOps Time** — batch fetch with recursive bisect fallback
   (`AZURE_BULK_SMART_FETCHING.md`): a batch that fails with 404/400 is split in half and
   retried, isolating inaccessible items in O(log N) calls.

4. ✅ **Logging + debug shortcut (DevOps Time pattern)** — `logger.always()` always
   active on `<data>/Gantt AI/logs/app.log`; `logger.debug()` gated behind the
   `debugMode` flag, toggleable at runtime with **Ctrl+Shift+D** (persisted, DEBUG
   indicator in the status bar). F12/Ctrl+Shift+I shows the DevTools hint. Automatic
   scrubbing of token-like strings in the logs.

5. ✅ **Improvements over the prototype:**
   - Light/dark theme **persisted** (§6.6 spec)
   - Sprint calendar **configurable** via `settings.json` → `sprints` key (§4/TODO spec)
   - Sprint filter options generated dynamically from the calendar (no hardcoded list)
   - External links opened in the **system browser** via `Neutralino.os.open`
   - Flush of pending saves on `windowClose`

6. ✅ **Gantt AI branding (§7/TODO 6 spec)** — no visible "Gantt V3" string; a
   dedicated application icon (DevOps Time family style: rounded-rect gradient, Gantt
   bars, target diamond, AI spark) generated as SVG + PNG 16-256 + Windows ICO.

7. ✅ **Build & distribution (DevOps Time pattern)** — `build-package.sh` (macOS/Linux)
   and `build-package.ps1` (Windows, with icon/metadata via rcedit): semantic version
   bump propagated across all files, user-friendly binary renaming, versioned ZIP,
   Latest folder.

**Invariants preserved from the prototype (§11 spec):**
- Two-phase WIQL fetch (never org-wide with Tasks — VS402337 fix / 20,000 limit)
- ADO date normalization with +12h before truncation
- Tasks never rendered as rows; cascading effort/completed rollup (`computeTaskAgg`)
  visible on Epic/Feature too
- Cascading Project → Epic → State filters with universe/candidate distinction
- Drag&drop that writes only changed fields, with optimistic rollback on error
- PAT never shown in plaintext after saving (dotted placeholder + status)

**Testing:**
- `npx neu run` → the app starts, theme/zoom/filters persist across restarts
- Configure a PAT (⚙️) → live fetch, bars rendered, tooltip with rollup
- Drag a bar with a read-only PAT → error toast + rollback
- Ctrl+Shift+D → DEBUG indicator in the status bar + log to file
