# Gantt AI — Project structure

*Italian version: [docs/it/STRUTTURA_PROGETTO.md](it/STRUTTURA_PROGETTO.md)*

```
gantt-ai/
├── neutralino.config.json     # Neutralino manifest: version, window, nativeAllowList
├── package.json               # Only for the neu CLI (devDependency): no modules in the frontend
├── build-package.sh           # Build + ZIP (macOS/Linux)
├── build-package.ps1          # Build + ZIP (Windows, icon/metadata via rcedit.exe)
├── build-update-package.sh    # Superseded by scripts/make-update-packages.sh (kept for reference)
├── resources/
│   ├── index.html             # Markup of the single window (toolbar, sidebar, canvases, modals)
│   ├── js/
│   │   ├── neutralino.js      # Neutralino client library (do not modify)
│   │   ├── logger.js          # Logging: always() + debug() gated by debugMode (Ctrl+Shift+D)
│   │   ├── storage.js         # Persistence: settings.json / cache.json / secret.json
│   │   ├── nativefetch.js     # HTTP through curl for self-hosted servers that block the webview (CORS)
│   │   ├── providers.js       # Provider registry: the only place that lists the trackers
│   │   ├── ado.js             # Azure DevOps provider
│   │   ├── jira.js            # Jira Cloud and Server/Data Center
│   │   ├── gitlab.js, github.js, linear.js, trello.js,
│   │   │   youtrack.js, clickup.js, shortcut.js   # One module per provider
│   │   ├── i18n.js            # UI strings in 8 languages (it, en, fr, es, ru, zh, ja, ar)
│   │   └── app.js             # Core: tree/rollup, filters, canvas rendering, drag & drop, UI
│   ├── styles/main.css        # Complete stylesheet, themes via [data-theme] CSS variables
│   ├── updater/               # Separate updater process for live updates (sh + ps1)
│   └── icons/                 # appIcon.svg (source) + png 16..256 + appIcon.ico
├── scripts/
│   ├── make-update-packages.sh  # Builds the live-update packages for each platform
│   └── render-icons.js          # Renders the PNG/ICO icons from the SVG
├── docs/
│   ├── PROJECT_STRUCTURE.md   # This file
│   ├── RELEASE_PROCESS.md     # The release checklist (always the same)
│   ├── RELEASE_NOTES.md       # Release notes for every version
│   ├── BACKLOG.md             # Development backlog: done and future TODOs
│   ├── LIVE_UPDATE_PATTERN.md # Design of the live-update mechanism
│   ├── release-notes/<lang>/  # Per-version notes in 8 languages, shown in the app and on the site
│   ├── live-update-test-server/ # Local server for testing live updates
│   └── it/                    # Italian versions of the documentation
├── analytics/fly.toml         # Self-hosted Umami instance (anonymous usage statistics)
└── .github/
    ├── agents/gantt-ai-expert.agent.md  # Expert agent with the domain knowledge
    └── FUNDING.yml
```

## Startup flow
1. `index.html` loads neutralino.js → logger → storage → i18n → providers → nativefetch → the provider modules → app
2. `app.init()`: `Neutralino.init()` + `windowClose` handler (flushes pending saves)
3. `storage.init()`: resolves `<data>/Gantt AI/` and loads settings/cache/secret
4. UI state is restored (theme, zoom, filters, collapsed rows) and the cache is rendered
5. If a provider is configured and the cache is missing or uses an old schema → automatic load from the provider

## Persisted data (folder `<os data path>/Gantt AI/`)
| File | Content | Notes |
|---|---|---|
| `settings.json` | filters, collapsed rows, zoom, label width, custom fields, theme, debugMode, sprint overrides, providers | 250 ms debounce |
| `cache.json` | `{nodes: [...], ts}` of the last successful fetch | 400 ms debounce, separate file because it is large |
| `secret.json` | obfuscated tokens (XOR+base64) + savedAt | never logged, never shown in clear text |
| `logs/app.log` | application logs | lines `[ISO] [TYPE] msg` |

## Commands
```bash
npx neu run            # development
./build-package.sh     # build + package (patch bump by default)
```

## Runtime shortcuts
- **Ctrl+Shift+D** — toggle debugMode (extended logs on file, DEBUG indicator in the status bar)
- **F12 / Ctrl+Shift+I** — hint for opening DevTools (right click → Inspect)
- **Ctrl+scroll** timeline zoom · **Alt+scroll** row zoom · **Shift+scroll** pan · **Ctrl+drag** pan
