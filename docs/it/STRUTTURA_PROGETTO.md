# Gantt AI — Struttura del progetto

*Versione inglese: [docs/PROJECT_STRUCTURE.md](../PROJECT_STRUCTURE.md)*

```
Gantt AI/
├── neutralino.config.json     # Manifest Neutralino: versione, finestra, nativeAllowList
├── package.json               # Solo per il CLI neu (devDependency) — nessun modulo nel frontend
├── build-package.sh           # Build + ZIP (macOS/Linux)
├── build-package.ps1          # Build + ZIP (Windows, icona/metadati via rcedit.exe)
├── rcedit.exe                 # Tool per icona/metadati exe Windows (da DevOps Time)
├── resources/
│   ├── index.html             # Markup unica finestra (toolbar, sidebar, 3 canvas, modali)
│   ├── js/
│   │   ├── neutralino.js      # Client library Neutralino (non modificare)
│   │   ├── logger.js          # Logging: always() + debug() gated da debugMode (Ctrl+Shift+D)
│   │   ├── storage.js         # Persistenza: settings.json / cache.json / secret.json
│   │   ├── ado.js             # ⚠️ UNICO modulo con conoscenza Azure DevOps (spec TODO 7)
│   │   └── app.js             # Core: albero/rollup, filtri, rendering canvas, drag&drop, UI
│   ├── styles/main.css        # Stylesheet completo, temi via [data-theme] CSS variables
│   └── icons/                 # appIcon.svg (sorgente) + png 16..256 + appIcon.ico
├── docs/
│   ├── RELEASE_NOTES.md       # Note di rilascio per OGNI versione (obbligatorie)
│   ├── BACKLOG.md             # TODO futuri dalla spec §8 (non implementare senza richiesta)
│   └── STRUTTURA_PROGETTO.md  # Questo file
├── .github/agents/
│   └── gantt-ai-expert.agent.md  # Agente esperto con la conoscenza del dominio
├── NEUTRALINO-PORT-SPEC.md    # Specifica originale del porting (riferimento storico)
├── Gantt_V3.html              # Prototipo web originale (riferimento storico)
└── Devops Time References/    # Riferimenti dal tool gemello DevOps Time
```

## Flusso di avvio
1. `index.html` carica neutralino.js → logger → storage → ado → app
2. `app.init()`: `Neutralino.init()` + handler `windowClose` (flush salvataggi)
3. `storage.init()`: risolve `<data>/Gantt AI/` e carica settings/cache/secret
4. Ripristino stato UI (tema, zoom, filtri, collassi) + render da cache
5. Se PAT presente e cache assente/vecchio-schema → auto-load da ADO

## Dati persistiti (cartella `<os data path>/Gantt AI/`)
| File | Contenuto | Note |
|---|---|---|
| `settings.json` | epicSelection, stateFilter, projectFilter, collapsed, vzoom, labelW, customFieldsSel/Meta, theme, debugMode, sprints (override) | debounce 250ms |
| `cache.json` | `{nodes: [...], ts}` ultimo fetch riuscito | debounce 400ms, file separato perché grande |
| `secret.json` | PAT offuscato (XOR+base64) + savedAt | mai loggato, mai mostrato in chiaro |
| `logs/app.log` | log applicativi | righe [ISO] [TYPE] msg |

## Comandi
```bash
npx neu run            # sviluppo
./build-package.sh     # build + pacchetto (bump patch di default)
```

## Scorciatoie runtime
- **Ctrl+Shift+D** — toggle debugMode (log estesi su file, indicatore DEBUG in statusbar)
- **F12 / Ctrl+Shift+I** — hint apertura DevTools (click destro → Inspect)
- **Ctrl+scroll** zoom timeline · **Alt+scroll** zoom righe · **Shift+scroll** pan · **Ctrl+drag** pan
