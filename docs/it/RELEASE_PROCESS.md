# Gantt AI — Processo di rilascio (checklist unica, da seguire sempre)

*Versione inglese: [docs/RELEASE_PROCESS.md](../RELEASE_PROCESS.md)*

Questo è l'UNICO documento con la sequenza completa dei passi per rilasciare qualunque
modifica a Gantt AI (bug fix, feature, anche piccola). Non esistono altre checklist parallele:
`website/README.md` e `.github/agents/gantt-ai-expert.agent.md` rimandano qui invece di
ripetere i passi, per evitare che le due copie vadano fuori sincrono. Segui le fasi in ordine,
senza saltarne nessuna — anche per un fix minuscolo si passa da tutte, altrimenti si finisce
con sito/app/manifest disallineati (è già successo, vedi TODO 18 nell'agent doc §52).

Ogni fase con comandi shell si esegue dalla radice del repository.

Dove vivono le cose:

| Cosa | Dove | Si pubblica con |
|---|---|---|
| Sorgenti dell'app, documentazione, release notes (fonte di verità) | questo repo, [ScientistMe/gantt-ai](https://github.com/ScientistMe/gantt-ai) | `git push` + release GitHub |
| Manifest di live-update, pacchetti di aggiornamento, release notes lette dall'app | `website/` (repo privato separato, ignorato qui) → `https://gantt-ai.fly.dev` | `flyctl deploy` |
| Sito pubblico | repo [ScientistMe/ScientistMe.github.io](https://github.com/ScientistMe/ScientistMe.github.io), cartella `gantt-ai/` → `https://scientistme.github.io/gantt-ai/` | `git push` (GitHub Pages) |
| Statistiche d'uso anonime (Umami) | `analytics/` → `https://gantt-ai-analytics.fly.dev` | fuori dal ciclo di rilascio |

## Fase 0 — Pre-flight

- [ ] Nessun altro processo `neutralino-mac_x64`/Gantt AI reale dell'utente è in esecuzione
      prima di lanciare build/dev (`ps aux | grep -i neutralino`) — se c'è una sessione live
      dell'utente, NON toccarla (kill/relaunch), aspettare.
- [ ] Il fix/feature è già stato verificato dal vivo (non solo `node -c`) quando possibile:
      dati reali, screenshot, o test manuale chiesto all'utente — le release notes non devono
      mai dichiarare "risolto" qualcosa mai osservato funzionare.
- [ ] `flyctl auth whoami` se non si è sicuri di essere ancora autenticati all'account
      fly.io del maintainer.

## Fase 0bis — Rendere la feature visibile ovunque (OBBLIGATORIA, non solo per feature grandi)

**Regola assoluta** (2026-07-30, dopo che TODO 43+44 sono stati rilasciati senza questo
passo): scrivere il codice di una nuova feature utente-visibile non è mai sufficiente da
solo. Una feature che esiste nel codice ma non è raccontata da nessuna parte è, agli occhi
di chi usa l'app, una feature che non esiste. Ogni feature nuova o modificata in modo
visibile (non un fix invisibile interno) DEVE includere anche:

- [ ] **Guida in linea** (`resources/index.html` → `#helpModal`, testi in
      `resources/js/i18n.js` chiave `help.<sezione>.*`): una nuova `<section class="help-section">`
      con titolo + corpo, tradotta in tutte le 8 lingue. Screenshot (`icons/help/<nome>.png`)
      solo se la feature ha una superficie visiva che vale la pena mostrare — diverse sezioni
      esistenti (tooltip, providers, language, shortcuts) non ce l'hanno, è un pattern
      accettato, non un'omissione.
- [ ] **Tour guidato** (`resources/js/app.js` → `TOUR_STEPS`): il tour è progettato per
      restare BREVE (6 step) e rimandare alla guida per i dettagli (l'ultimo step lo dice
      esplicitamente) — non aggiungere uno step per ogni feature. Se una release aggiunge più
      feature insieme, valuta UN step riepilogativo che le menziona collettivamente e rimanda
      al bottone Aiuto; per una singola feature isolata, di norma non serve nessun step nuovo.
- [ ] **Sito web** (`gantt-ai/index.html` nel repo ScientistMe.github.io → `#features`,
      testi in `gantt-ai/i18n.js` chiave `features.f<N>.*`): una nuova voce tra gli highlight
      o nell'elenco "tutte le funzionalità", tradotta in tutte le 8 lingue.
- [ ] **Screenshot del sito** (stesso file → `#screenshots`): SOLO registrazioni
      vere (mai animazioni sintetiche su screenshot statici).
      I dati mostrati devono essere **fake/fabbricati apposta per la registrazione**, MAI dati
      reali di clienti — questo è lo standard già usato in passato, non un'eccezione. Se serve
      un dataset multi-provider per mostrare differenze, costruiscilo con dati fittizi
      realistici (più provider configurati con progetti/item inventati), non con l'org/account
      reale dell'utente. Se costruire il dataset richiede tempo non disponibile in questo
      turno, aggiungi comunque la feature al resto (guida/tour/sito testuale) e crea un TODO
      dedicato in `docs/BACKLOG.md` per il carosello — non saltarlo silenziosamente.
- [ ] **Release notes**: già in Fase 3 di questo documento, scontato ma va ribadito qui come
      parte dello stesso principio — nessuna feature "silenziosa".

Questa fase va eseguita PRIMA della Fase 1 (bump versione), perché i file toccati
(`resources/js/i18n.js`, `resources/index.html`) devono finire nel pacchetto della stessa
release, non in una release successiva "di recupero".

## Fase 1 — Bump versione + build del pacchetto

```bash
./build-package.sh patch   # default. minor per una feature nuova, major per breaking change, none per rebuild senza bump
```

Questo SOLO script aggiorna la versione (in `neutralino.config.json`, `package.json`,
`build-package.ps1`) — non bumpare mai la versione a mano altrove, per evitare doppi bump o
disallineamenti. Alla fine stampa `Bump: patch (CURRENT -> NEW)`: quel `NEW` è la versione
di questa release, da riusare identica in TUTTI i passi successivi.

- [ ] Verifica `dist/gantt-ai/` e `dist/Gantt-AI-vX.Y.Z.zip` creati.
- [ ] Rileggi la versione da `neutralino.config.json` (`version`) per avere la conferma scritta,
      non fidarsi solo dell'output di terminale se il turno è lungo.

## Fase 2 — Pacchetti live-update (minimi, per piattaforma)

```bash
./scripts/make-update-packages.sh
```

Usa **questo** script (in `scripts/`), non l'omonimo `./build-update-package.sh` nella root
(più vecchio, superato — lasciato per storia, non usarlo). Richiede che la Fase 1 sia già
stata eseguita (legge da `dist/gantt-ai/`). Output: `dist/update-packages/gantt-ai-update-
{darwin,linux,win32}.zip`.

- [ ] Verifica che i 3 zip esistano in `dist/update-packages/`.

## Fase 3 — Release notes (italiano canonico + 8 lingue + versions.json)

1. **`docs/it/RELEASE_NOTES.md`** — nuova sezione in TESTA al file (il più recente sempre in
   cima), italiano. La stessa sezione in inglese va in testa a `docs/RELEASE_NOTES.md`
   (identica a `docs/release-notes/en/vX.Y.Z.md`):
   ```markdown
   ## vX.Y.Z (Mese Anno)
   **{CATEGORIA} - {Titolo breve}**

   **Cosa cambia**: (dal punto di vista di chi usa l'app: cosa vede di diverso, cosa può
   fare adesso che prima non poteva)
   **Perché**: (la causa tecnica, solo quando aiuta davvero a capire il cambiamento)
   **Note**: (limiti noti, livello di verifica, comportamenti volutamente non toccati)
   ```
   Categorie in uso: BUG FIX, FEATURE, CRITICAL FIX, UX IMPROVEMENT, PERFORMANCE, CONFIG.
   Tono onesto e trasparente anche sui propri errori (es. una regressione introdotta e poi
   corretta nello stesso intervento va raccontata, non nascosta — vedi v1.17.7).

   **Regola di stile (2026-07-31, richiesta esplicita dell'utente — vale da qui in avanti)**:
   le release notes sono un testo pubblico, letto dall'utente finale nel modale di
   aggiornamento e sul sito. Vanno quindi **scritte, non trascritte**:
   - MAI citare tra virgolette il messaggio con cui la modifica è stata chiesta, e MAI
     formule tipo "Segnalato dall'utente", "richiesto dall'utente", "come da richiesta".
     Una nota di rilascio non è un verbale della conversazione.
   - La richiesta va **riformulata in modo asettico e professionale**, in terza persona e
     dal punto di vista del prodotto ("il trascinamento di una User Story dentro un'altra
     non aggiornava il parent") — non dal punto di vista di chi l'ha segnalata.
   - La tracciabilità interna (quale TODO del backlog, chi l'ha chiesto, con che parole)
     resta in `docs/BACKLOG.md` e nell'agent doc, che sono documenti interni: non va
     riversata nel testo pubblico. Nelle note pubbliche il riferimento al TODO si può
     omettere del tutto.
   - Vale identicamente per tutte e 8 le traduzioni: non tradurre una citazione, riformula.

2. **`docs/release-notes/<lang>/vX.Y.Z.md`** — UN file nuovo per lingua (it, en, fr, es, ru,
   zh, ja, ar), NON un file crescente per lingua. Contenuto: la traduzione della SOLA sezione
   appena scritta al punto 1 (non ritradurre mai le versioni vecchie). L'italiano
   (`docs/release-notes/it/vX.Y.Z.md`) è lo stesso testo del punto 1, isolato in un file suo.
   Se questo passo viene saltato, il modale di update in-app degrada silenziosamente a "note
   non disponibili" per quella lingua — non rompe nulla ma è comunque un passo obbligatorio,
   non opzionale (facile da dimenticare proprio perché il fallimento è silenzioso).

3. **`docs/release-notes/versions.json`** — aggiungi `"vX.Y.Z"` in testa all'array.

- [ ] Controlla che esistano tutti e 8 i file per la nuova versione prima di proseguire:
  ```bash
  for l in it en fr es ru zh ja ar; do test -f "docs/release-notes/$l/vX.Y.Z.md" || echo "MANCA: $l"; done
  ```

## Fase 4 — Sync verso `website/` + manifest

1. Sync release notes (il sito serve una copia propria, non punta a `docs/`):
   ```bash
   rm -rf website/release-notes
   cp -R docs/release-notes website/release-notes
   ```
2. Copia i pacchetti live-update minimi:
   ```bash
   cp dist/update-packages/gantt-ai-update-darwin.zip \
      dist/update-packages/gantt-ai-update-linux.zip \
      dist/update-packages/gantt-ai-update-win32.zip \
      website/updates/
   ```
3. Copia lo zip completo multi-piattaforma per i bottoni di download del sito (nome fisso,
   NON versionato nell'URL — i bottoni puntano sempre a questo stesso nome):
   ```bash
   cp "dist/Gantt-AI-vX.Y.Z.zip" website/updates/Gantt-AI-latest.zip
   ```
4. Aggiorna `website/updates/manifest.json` — solo `app.version` e `app.notesUrl` cambiano
   (gli URL dei package/updater restano stabili, si sovrascrivono i file, non i nomi):
   ```json
   { "app": { "version": "X.Y.Z", "notesUrl": "https://gantt-ai.fly.dev/release-notes/[LANG]/vX.Y.Z.md", ... } }
   ```
5. (Raro) Se `resources/updater/gantt-ai-updater.sh`/`.ps1` sono cambiati in questa release,
   copiali anche in `website/updates/`:
   ```bash
   diff resources/updater/gantt-ai-updater.sh website/updates/gantt-ai-updater.sh || cp resources/updater/gantt-ai-updater.sh website/updates/
   diff resources/updater/gantt-ai-updater.ps1 website/updates/gantt-ai-updater.ps1 || cp resources/updater/gantt-ai-updater.ps1 website/updates/
   ```

## Fase 4bis — Sync verso il sito pubblico (GitHub Pages)

La sezione "Novità" del sito legge una sua copia delle release notes.

```bash
SITE=../ScientistMe.github.io/gantt-ai   # adatta al percorso in cui è clonato quel repo
rm -rf "$SITE/release-notes"
cp -R docs/release-notes "$SITE/release-notes"
```

Le eventuali modifiche al sito della Fase 0bis vanno nello stesso commit.

## Fase 5 — Controlli pre-deploy

- [ ] `node -c` su ogni file `.js` toccato in questa release (app.js, i18n.js, adapter
      provider, i18n.js del sito, ecc.).
- [ ] `python3 -mjson.tool website/updates/manifest.json > /dev/null` (o equivalente) per
      validare il JSON del manifest prima di pubblicarlo.
- [ ] Se `website/nginx.conf` è stato toccato in questa release: `curl -I` su OGNI location
      modificata e diff dell'INTERO set di header contro quello di prima, non solo l'header che
      si intendeva cambiare — un `add_header` in un location block fa sparire silenziosamente
      tutti gli `add_header` del blocco `server` padre per quel path (causa reale di una
      regressione CORS in TODO 18, agent doc §52).

- [ ] Ricontrolla i file da pubblicare per nomi di clienti, hostname privati e token
      (questo repo è pubblico).

## Fase 6 — Pubblicazione

```bash
# 1. fly.io: manifest, pacchetti e release notes per le app installate
(cd website && flyctl deploy && git add -A && git commit -m "vX.Y.Z" && git push)

# 2. Repo dell'app + release GitHub
git add -A && git commit -m "vX.Y.Z: <titolo breve>" && git push
git tag vX.Y.Z && git push origin vX.Y.Z
gh release create vX.Y.Z "dist/Gantt-AI-vX.Y.Z.zip" --title "Gantt AI vX.Y.Z" --notes-file docs/release-notes/en/vX.Y.Z.md

# 3. Sito pubblico
(cd ../ScientistMe.github.io && git add -A && git commit -m "Gantt AI vX.Y.Z" && git push)
```

## Fase 7 — Verifica post-deploy (mai dare per scontato che sia andata bene)

```bash
curl -s https://gantt-ai.fly.dev/updates/manifest.json | python3 -m json.tool   # app.version == X.Y.Z
curl -sI https://gantt-ai.fly.dev/updates/manifest.json                        # 200, Cache-Control: no-store, Access-Control-Allow-Origin: *
curl -sI https://gantt-ai.fly.dev/release-notes/it/vX.Y.Z.md                    # 200, stessi header di cache/CORS
curl -sI https://gantt-ai.fly.dev/updates/Gantt-AI-latest.zip                   # 200, dimensione plausibile (qualche MB)
curl -sI https://scientistme.github.io/gantt-ai/release-notes/en/vX.Y.Z.md      # 200 (Pages può metterci un minuto)
```

- [ ] Se possibile, verifica anche dal vivo nell'app: Impostazioni → "Controlla ora" deve
      offrire la nuova versione (non "sei già aggiornato" — bug reale già capitato, TODO 18).

## Fase 8 — Aggiornamento documentazione di progetto (sempre, non solo per feature grandi)

- [ ] `docs/it/BACKLOG.md` e `docs/BACKLOG.md`: marca il/i TODO risolti con `✅ COMPLETATO` e una riga di nota.
- [ ] `.github/agents/gantt-ai-expert.agent.md`: nuova sezione numerata (`### N. Titolo (vX.Y.Z,
      spec TODO N)`) se in questa release si è imparato qualcosa di non ovvio dal codice
      (bug class nuova, gotcha di piattaforma, decisione di design) — non serve per un fix
      banale senza lezioni da tramandare.

## Note valide finché restano vere

- **Versionamento semantico in uso in questo progetto**: nella pratica quasi ogni rilascio
  (anche con feature nuove tipo il tint per provider o le query Jira) è stato un bump `patch`,
  non `minor` — segui questa convenzione già stabilita a meno che l'utente chieda
  esplicitamente un `minor`/`major`.
- **Analytics self-hosted (Umami, `analytics/`) NON fa parte di questo ciclo di rilascio** —
  è un'infrastruttura a parte, deployata una volta (`cd analytics && flyctl deploy`), non
  richiede redeploy ad ogni versione dell'app.
