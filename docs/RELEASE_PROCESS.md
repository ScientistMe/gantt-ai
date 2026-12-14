# Gantt AI — Release process (one checklist, always followed)

*Italian version: [docs/it/RELEASE_PROCESS.md](it/RELEASE_PROCESS.md)*

This is the ONLY document with the full sequence of steps for releasing any change to Gantt AI
(bug fix, feature, however small). There are no parallel checklists: `website/README.md` and
`.github/agents/gantt-ai-expert.agent.md` point here instead of repeating the steps, so the copies
cannot drift apart. Follow the phases in order without skipping any. Even a tiny fix goes through
all of them; otherwise the site, the app and the update manifest end up out of sync (this has
already happened, see TODO 18 in the agent doc §52).

Every phase with shell commands runs from the repository root.

Where things live:

| What | Where | Published by |
|---|---|---|
| App source, docs, release notes (source of truth) | this repo, [ScientistMe/gantt-ai](https://github.com/ScientistMe/gantt-ai) | `git push` + GitHub release |
| Live-update manifest, update packages, release notes read by the app | `website/` (a separate private repo, ignored here) → `https://gantt-ai.fly.dev` | `flyctl deploy` |
| Public website | repo [ScientistMe/ScientistMe.github.io](https://github.com/ScientistMe/ScientistMe.github.io), folder `gantt-ai/` → `https://scientistme.github.io/gantt-ai/` | `git push` (GitHub Pages) |
| Anonymous usage statistics (Umami) | `analytics/` → `https://gantt-ai-analytics.fly.dev` | not part of the release cycle |

## Phase 0 — Pre-flight

- [ ] No other real `neutralino-mac_x64`/Gantt AI process of the user is running before you
      launch a build or dev session (`ps aux | grep -i neutralino`). If the user has a live
      session, do NOT touch it (no kill/relaunch): wait.
- [ ] The fix or feature has already been verified live (not just `node -c`) when possible:
      real data, screenshots, or a manual test asked of the user. Release notes must never
      claim something is "fixed" when it was never seen working.
- [ ] `flyctl auth whoami` if you are not sure you are still logged in to the maintainer's
      fly.io account.

## Phase 0bis — Make the feature visible everywhere (MANDATORY, not only for big features)

**Absolute rule** (2026-07-30, after TODO 43+44 shipped without this step): writing the code
of a new user-visible feature is never enough on its own. A feature that exists in the code but
is described nowhere is, for the people using the app, a feature that does not exist. Every new
or visibly changed feature (not an invisible internal fix) MUST also include:

- [ ] **In-app help** (`resources/index.html` → `#helpModal`, strings in
      `resources/js/i18n.js` under `help.<section>.*`): a new `<section class="help-section">`
      with title and body, translated into all 8 languages. A screenshot
      (`icons/help/<name>.png`) only if the feature has a visual surface worth showing: several
      existing sections (tooltip, providers, language, shortcuts) have none, and that is an
      accepted pattern, not an omission.
- [ ] **Guided tour** (`resources/js/app.js` → `TOUR_STEPS`): the tour is designed to stay
      SHORT (6 steps) and to point to the help for details (its last step says so). Do not add
      a step for every feature. If a release adds several features together, consider ONE
      summary step that mentions them together and points to the Help button; a single
      isolated feature normally needs no new step.
- [ ] **Website** (`gantt-ai/index.html` in the ScientistMe.github.io repo → `#features`,
      strings in `gantt-ai/i18n.js` under `features.f<N>.*`): a new entry in the highlights or
      in the "all features" list, translated into all 8 languages.
- [ ] **Website screenshots** (`#screenshots` in the same file): ONLY real recordings, never
      synthetic animations of static screenshots. The data shown must be **fake, made up for
      the recording**, NEVER real customer data. If a multi-provider dataset is needed, build
      it with realistic fictitious data (several providers with invented projects and items),
      not with the user's real organisation or account. If building the dataset takes more
      time than is available, still add the feature everywhere else (help, tour, site text)
      and open a dedicated TODO in `docs/BACKLOG.md` for the screenshot: do not skip it
      silently.
- [ ] **Release notes**: already covered in Phase 3, repeated here as part of the same
      principle: no "silent" features.

Run this phase BEFORE Phase 1 (version bump), because the files it touches
(`resources/js/i18n.js`, `resources/index.html`) must go into the package of the same release,
not into a later "catch-up" release.

## Phase 1 — Version bump + package build

```bash
./build-package.sh patch   # default. minor for a new feature, major for a breaking change, none to rebuild without a bump
```

This script is the ONLY thing that changes the version (in `neutralino.config.json`,
`package.json`, `build-package.ps1`). Never bump the version by hand anywhere else, to avoid
double bumps or mismatches. At the end it prints `Bump: patch (CURRENT -> NEW)`: that `NEW` is
the version of this release, to be reused unchanged in ALL the following steps.

- [ ] Check that `dist/gantt-ai/` and `dist/Gantt-AI-vX.Y.Z.zip` were created.
- [ ] Read the version back from `neutralino.config.json` (`version`) for written confirmation;
      do not rely only on terminal output if the session is long.

## Phase 2 — Live-update packages (minimal, per platform)

```bash
./scripts/make-update-packages.sh
```

Use **this** script (in `scripts/`), not the similarly named `./build-update-package.sh` in
the root (older and superseded, kept for history: do not use it). It needs Phase 1 to have run
(it reads from `dist/gantt-ai/`). Output:
`dist/update-packages/gantt-ai-update-{darwin,linux,win32}.zip`.

- [ ] Check that the 3 zips exist in `dist/update-packages/`.

## Phase 3 — Release notes (8 languages + versions.json + the two changelogs)

1. **`docs/release-notes/<lang>/vX.Y.Z.md`**: ONE new file per language (it, en, fr, es, ru,
   zh, ja, ar), not a growing file per language. Never re-translate old versions. Format:
   ```markdown
   ## vX.Y.Z (Month Year)
   **{CATEGORY} - {Short title}**

   **What changed**: (from the point of view of someone using the app: what looks different,
   what they can do now that they could not do before)
   **Why**: (the technical cause, only when it really helps to understand the change)
   **Notes**: (known limits, how it was verified, behaviour deliberately left untouched)
   ```
   Categories in use: BUG FIX, FEATURE, CRITICAL FIX, UX IMPROVEMENT, PERFORMANCE, CONFIG.
   Keep an honest, transparent tone, including about our own mistakes (a regression
   introduced and fixed in the same change is told, not hidden; see v1.17.7).
   If this step is skipped, the in-app update dialog silently falls back to "notes not
   available" for that language: nothing breaks, but the step is still mandatory (easy to
   forget precisely because the failure is silent).

   **Style rule** (2026-07-31, applies from then on): release notes are public text, read in
   the update dialog and on the website. They are **written, not transcribed**:
   - NEVER quote the message in which the change was requested, and NEVER use phrases such as
     "Reported by the user", "requested by the user", "as requested". A release note is not
     a transcript of a conversation.
   - Rephrase the request in a **neutral, professional way**, in the third person and from
     the product's point of view ("dragging a User Story into another one did not update the
     parent"), not from the point of view of whoever reported it.
   - Internal traceability (which backlog TODO, who asked for it, in which words) stays in
     `docs/BACKLOG.md` and in the agent doc. It does not belong in the public text; the TODO
     reference can be left out of the public notes entirely.
   - The same applies to all 8 translations: do not translate a quote, rephrase it.

2. **`docs/release-notes/versions.json`**: add `"vX.Y.Z"` at the top of the array.

3. **Changelogs**: add the new section at the TOP (most recent first) of
   `docs/RELEASE_NOTES.md` (English, same text as `docs/release-notes/en/vX.Y.Z.md`) and of
   `docs/it/RELEASE_NOTES.md` (Italian, same text as `docs/release-notes/it/vX.Y.Z.md`).

- [ ] Check that all 8 files exist for the new version before moving on:
  ```bash
  for l in it en fr es ru zh ja ar; do test -f "docs/release-notes/$l/vX.Y.Z.md" || echo "MISSING: $l"; done
  ```

## Phase 4 — Sync to `website/` (fly.io) + manifest

`website/` serves what the installed app reads: the update manifest, the update packages, the
release notes shown in the update dialog, and the download zip.

1. Sync the release notes (fly serves its own copy, it does not read `docs/`):
   ```bash
   rm -rf website/release-notes
   cp -R docs/release-notes website/release-notes
   ```
2. Copy the minimal live-update packages:
   ```bash
   cp dist/update-packages/gantt-ai-update-darwin.zip \
      dist/update-packages/gantt-ai-update-linux.zip \
      dist/update-packages/gantt-ai-update-win32.zip \
      website/updates/
   ```
3. Copy the full multi-platform zip used by the website's download buttons (fixed name, NOT
   versioned in the URL: the buttons always point to this same name):
   ```bash
   cp "dist/Gantt-AI-vX.Y.Z.zip" website/updates/Gantt-AI-latest.zip
   ```
4. Update `website/updates/manifest.json`: only `app.version` and `app.notesUrl` change (the
   package and updater URLs stay stable; the files are overwritten, the names are not):
   ```json
   { "app": { "version": "X.Y.Z", "notesUrl": "https://gantt-ai.fly.dev/release-notes/[LANG]/vX.Y.Z.md", ... } }
   ```
5. (Rare) If `resources/updater/gantt-ai-updater.sh`/`.ps1` changed in this release, copy them
   to `website/updates/` too:
   ```bash
   diff resources/updater/gantt-ai-updater.sh website/updates/gantt-ai-updater.sh || cp resources/updater/gantt-ai-updater.sh website/updates/
   diff resources/updater/gantt-ai-updater.ps1 website/updates/gantt-ai-updater.ps1 || cp resources/updater/gantt-ai-updater.ps1 website/updates/
   ```

## Phase 4bis — Sync to the public website (GitHub Pages)

The "What's new" section of the website reads its own copy of the release notes.

```bash
SITE=../ScientistMe.github.io/gantt-ai   # adjust to where that repo is cloned
rm -rf "$SITE/release-notes"
cp -R docs/release-notes "$SITE/release-notes"
```

Any website changes from Phase 0bis go in the same commit.

## Phase 5 — Pre-deploy checks

- [ ] `node -c` on every `.js` file touched in this release (app.js, i18n.js, provider
      modules, the website's i18n.js, etc.).
- [ ] `python3 -m json.tool website/updates/manifest.json > /dev/null` (or equivalent) to
      validate the manifest JSON before publishing it.
- [ ] If `website/nginx.conf` was touched in this release: `curl -I` on EVERY changed location
      and diff the WHOLE set of headers against the previous ones, not only the header you
      meant to change. An `add_header` in a location block silently drops all the
      `add_header` of the parent `server` block for that path (the real cause of a CORS
      regression in TODO 18, agent doc §52).
- [ ] Re-scan the files about to be published for customer names, private hostnames and
      tokens (this repo is public).

## Phase 6 — Publish

```bash
# 1. fly.io: update manifest, packages and release notes for the installed apps
(cd website && flyctl deploy && git add -A && git commit -m "vX.Y.Z" && git push)

# 2. App repo + GitHub release
git add -A && git commit -m "vX.Y.Z: <short title>" && git push
git tag vX.Y.Z && git push origin vX.Y.Z
gh release create vX.Y.Z "dist/Gantt-AI-vX.Y.Z.zip" --title "Gantt AI vX.Y.Z" --notes-file docs/release-notes/en/vX.Y.Z.md

# 3. Public website
(cd ../ScientistMe.github.io && git add -A && git commit -m "Gantt AI vX.Y.Z" && git push)
```

## Phase 7 — Post-deploy verification (never assume it went well)

```bash
curl -s https://gantt-ai.fly.dev/updates/manifest.json | python3 -m json.tool   # app.version == X.Y.Z
curl -sI https://gantt-ai.fly.dev/updates/manifest.json                        # 200, Cache-Control: no-store, Access-Control-Allow-Origin: *
curl -sI https://gantt-ai.fly.dev/release-notes/it/vX.Y.Z.md                    # 200, same cache/CORS headers
curl -sI https://gantt-ai.fly.dev/updates/Gantt-AI-latest.zip                   # 200, plausible size (a few MB)
curl -sI https://scientistme.github.io/gantt-ai/release-notes/en/vX.Y.Z.md      # 200 (Pages can take a minute)
```

- [ ] If possible, also check live in the app: Settings → "Check now" must offer the new
      version (not "you are up to date": a real bug that already happened, TODO 18).

## Phase 8 — Project documentation update (always, not only for big features)

- [ ] `docs/BACKLOG.md` and `docs/it/BACKLOG.md`: mark the solved TODO(s) with
      `✅ DONE` / `✅ COMPLETATO` and a one-line note.
- [ ] `.github/agents/gantt-ai-expert.agent.md`: a new numbered section
      (`### N. Title (vX.Y.Z, spec TODO N)`) if this release taught something that is not
      obvious from the code (a new bug class, a platform gotcha, a design decision). Not
      needed for a trivial fix with no lesson to pass on.

## Notes that hold as long as they stay true

- **Semantic versioning in this project**: in practice almost every release (even with new
  features, such as the per-provider tint or the Jira queries) has been a `patch` bump, not a
  `minor`. Follow this established convention unless a `minor`/`major` is explicitly wanted.
- **Self-hosted analytics (Umami, `analytics/`) is NOT part of this release cycle**: it is
  separate infrastructure, deployed once (`cd analytics && flyctl deploy`), and does not need
  a redeploy for each app version.
