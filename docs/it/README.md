# Gantt AI

*English version: [README.md](../../README.md)*

**Gantt live per Azure DevOps, Jira, GitLab e altri provider** — applicazione desktop Neutralino.js, open source (MIT).

Sito: https://scientistme.github.io/gantt-ai/ · Sostieni il progetto: https://paypal.me/upper81

Gerarchia **Epic → Feature → User Story** renderizzata su canvas, con rollup
effort/consuntivato a cascata dai Task, filtri Project → Epic → State, e
**drag&drop delle barre** che scrive Start/Finish/Target direttamente su ADO.

App gemella di **DevOps Time** (stesse convenzioni, stesso sistema di build/logging).

## Avvio rapido

```bash
npm install          # solo la prima volta (CLI neu)
npx neu run          # sviluppo
```

Al primo avvio: bottone **⚙️** → incolla un PAT Azure DevOps con scope
`Work Items (Read)` (`Read & Write` per il drag&drop delle date) → **💾 Salva & Carica**.

## Build distribuzione

```bash
./build-package.sh          # macOS/Linux — bump patch + ZIP in dist/
./build-package.sh minor    # bump feature
.\build-package.ps1         # Windows (applica icona/metadati exe via rcedit)
```

## Scorciatoie

| Comando | Azione |
|---|---|
| Ctrl+scroll | Zoom timeline (centrato sul cursore) |
| Alt+scroll | Zoom verticale righe |
| Shift+scroll | Pan orizzontale |
| Ctrl+drag | Pan orizzontale |
| Drag bordo/corpo barra | Modifica Start / Finish / entrambe (su ADO) |
| Drag diamante 🎯 | Modifica Target date (su ADO) |
| Doppio click riga sidebar | Apri work item su Azure DevOps |
| **Ctrl+Shift+D** | Toggle debug mode (log estesi su file) |

## Dati locali

`~/Library/Application Support/Gantt AI/` (macOS) · `%APPDATA%/Gantt AI/` (Windows):
`settings.json` (preferenze), `cache.json` (ultimo fetch), `secret.json` (PAT offuscato),
`logs/app.log`.

## Documentazione

- [STRUTTURA_PROGETTO.md](STRUTTURA_PROGETTO.md) — architettura e moduli
- [RELEASE_PROCESS.md](RELEASE_PROCESS.md) — processo di rilascio
- [RELEASE_NOTES.md](RELEASE_NOTES.md) — note di rilascio
- [BACKLOG.md](BACKLOG.md) — backlog di sviluppo
- [gantt-ai-expert.agent.md](../../.github/agents/gantt-ai-expert.agent.md) — agente esperto
