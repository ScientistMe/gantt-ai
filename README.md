<div align="center">

<img src="resources/icons/appIcon.png" width="96" alt="Gantt AI icon">

# Gantt AI

**Your Agile backlog, finally as a live Gantt chart.**

A free, open-source desktop app (macOS · Windows · Linux) that turns your Azure DevOps, Jira,
GitLab, GitHub Issues, Linear, Trello, YouTrack, ClickUp or Shortcut backlog into one interactive
timeline, and writes every change back to your tracker.

[Website](https://scientistme.github.io/gantt-ai/) · [Download](https://github.com/ScientistMe/gantt-ai/releases/latest) · [Release notes](docs/RELEASE_NOTES.md) · [Support ♥](https://paypal.me/upper81) · [Italiano](docs/it/README.md)

<img src="docs/assets/demo-hero.gif" alt="Gantt AI demo" width="900">

</div>

## Why

Agile trackers are great at lists and boards and bad at answering *"when will this actually be done?"*.
Gantt AI reads your Epics → Features → User Stories, rolls dates and effort up the hierarchy, and lets
you plan directly on the timeline. No export, no spreadsheet, no copy that goes stale.

## Features

- **9 providers, one timeline**: Azure DevOps, Jira (Cloud & Server/Data Center), GitLab, GitHub Issues,
  Linear, Trello, YouTrack, ClickUp, Shortcut. Several instances of the same provider can be shown together.
- **Drag & drop that writes back**: move or resize bars to change dates, drag rows to re-parent.
  Every edit is synced to your provider, with undo/redo.
- **Automatic rollup**: Epic and Feature bars follow their children's dates, effort and progress.
- **Planning tools**: finish-to-start dependencies, critical path, baselines, milestones, capacity view.
- **Sprints from your tracker**: iteration bands come straight from each project's calendar.
- **Export**: PNG/JPG snapshots or a full Excel workbook with calendar and colours.
- **Built for daily use**: saved views, cascading filters, instant search, bulk actions,
  custom fields, configurable colouring, 25 themes (light & dark), 8 languages including RTL.
- **Lightweight**: built on [Neutralino.js](https://neutralino.js.org), no Electron. The download is a few MB.

## Install

Grab the latest build from the [Releases page](https://github.com/ScientistMe/gantt-ai/releases/latest),
unzip and run. On first launch, open **⚙️ Settings**, add a provider and paste an access token
(for Azure DevOps: a PAT with `Work Items (Read & Write)`).

## Run from source

```bash
npm install          # installs the neu CLI
npx neu update       # downloads the Neutralino binaries into bin/
npx neu run          # starts the app in dev mode
```

Build distributable packages:

```bash
./build-package.sh          # macOS/Linux: bumps the patch version and zips into dist/
./build-package.sh minor    # bumps the minor version
.\build-package.ps1         # Windows (needs rcedit.exe in the project root for icon/metadata)
```

The architecture is described in [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md); the release checklist is in [docs/RELEASE_PROCESS.md](docs/RELEASE_PROCESS.md).
Each provider is a single module in `resources/js/` (`ado.js`, `jira.js`, `gitlab.js`, …) registered in
`providers.js`, so adding a new tracker doesn't touch the rendering code.

## Privacy

- Your tokens stay on your machine (`~/Library/Application Support/Gantt AI/` on macOS,
  `%APPDATA%/Gantt AI/` on Windows). The app talks directly to your provider's API, with no
  server in between.
- The app sends an **anonymous** usage ping (app version, OS platform and coarse event names such as
  "app launched") to a self-hosted [Umami](https://umami.is) instance. No user IDs, no organisation
  names, no work-item data. See `trackAppEvent` in [resources/js/app.js](resources/js/app.js).
- Update checks read a public manifest from `gantt-ai.fly.dev`, which also hosts the anonymous statistics.

## Support

Gantt AI is free and will stay free. If it saves you time, you can support its development with a
small donation on [PayPal](https://paypal.me/upper81). The app has the same option behind the ♥ button.
Starring the repo and telling your team about it helps too.

## Contributing

Issues and pull requests are welcome, especially new providers, translations and bug reports with
steps to reproduce. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Daniele Ciattaglia
