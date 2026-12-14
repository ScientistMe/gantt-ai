# Gantt AI — Backlog (da NEUTRALINO-PORT-SPEC §8)

> Stato al 2026-07-17: TODO 1–6 **completati**. Resta aperto solo il TODO 7 (multi-provider),
> esplicitamente rimandato dalla spec.

## TODO 1 — Creazione rapida di nuovi work item dalla sidebar
- ✅ FATTO in v1.1.0. Icona ＋ in hover, menu tipo coerente con la gerarchia, modale con
  default intelligenti, POST con parent via `System.LinkTypes.Hierarchy-Reverse` nel body
  di creazione (verificato: NON serve un secondo PATCH), retry automatico
  Custom.Effortestimate → Effort.

## TODO 2 — Drag verticale delle User Story per riassegnare il parent
- ✅ FATTO in v1.2.0. Drag con soglia 5px, ghost, evidenziazione genitore target
  valido/invalido, annullamento su drop non valido. Nota implementativa: `System.Parent`
  è read-only — si riassegna rimuovendo/aggiungendo la relation Hierarchy-Reverse
  (`ado.setParent`).

## TODO 3 — Creazione rapida di una barra per righe senza date
- ✅ FATTO in v1.3.0. Doppio click su timeline vuota → Start = giorno cliccato,
  Finish/Target = +3 giorni, PATCH immediato con rollback su errore.

## TODO 4 — Rinomina inline del titolo dalla sidebar
- ✅ FATTO in v1.4.0. Icona ✏️ in hover → input inline → Invio/blur conferma → PATCH
  `System.Title`.

## TODO 5 — Tutte le scritture passano dalle API ADO
- ✅ RISPETTATO in tutte le feature 1–4: ogni scrittura è un POST/PATCH su ADO; la cache
  locale viene solo sincronizzata dopo il successo (`storage.touchCache`).

## TODO 6 — Naming applicativo definitivo
- ✅ FATTO in v1.0.0 (branding "Gantt AI" ovunque + icona dedicata; trasparenza fixata in v1.0.1).

## TODO 7 — Astrazione multi-provider — ✅ Architettura (v1.12.0) + 8 provider reali (v1.13.0)
- ✅ Fase architettura (v1.12.0): `js/providers.js` (registry + contratto adapter),
  `ado.js` come prima implementazione di riferimento (`id:'ado'`, ogni nodo marcato
  `provider:'ado'`, auto-registrazione), scritture/letture instradate tramite
  `providers.forNode(node)`, caricamento a loop su `providers.configured()`.
- ✅ Otto provider reali implementati in v1.13.0: **Jira**, **Trello**, **GitLab** (i tre
  richiesti) + **Linear**, **GitHub Issues**, **YouTrack**, **ClickUp**, **Shortcut** (i
  cinque suggeriti). ⚠️ **Nessuno di questi otto è stato verificato dal vivo** (nessuna
  credenziale reale disponibile per testarli, a differenza di ADO) — sono un punto di
  partenza solido da rifinire con dati reali, non da considerare definitivi. Ogni file
  adapter (`resources/js/{jira,trello,gitlab,linear,github,youtrack,clickup,shortcut}.js`)
  documenta in testa le proprie scelte di mappatura e i punti più a rischio. Storage esteso
  con configurazione extra per provider (URL istanza, email, API key — non tutti usano un
  singolo bearer token come ADO); impostazioni con una card generica per provider generata
  dai campi dichiarati dall'adapter; caricamento reso resiliente (`Promise.allSettled`) così
  un provider non verificato che fallisce non blocca gli altri, ADO incluso. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §36-38.
- Prossimo passo naturale quando disponibili credenziali reali per uno di questi servizi:
  verificarlo dal vivo (stesso standard usato per ADO in tutta questa app) e correggere le
  assunzioni di mappatura specifiche di quell'istanza (nomi custom field, tipi di issue,
  convenzioni di link — vedi i caveat nei singoli file). Restano inoltre da fare: UI
  impostazioni realmente multi-provider simultanei nella stessa timeline (oggi funziona
  strutturalmente ma non è stata provata con più provider configurati insieme), wizard di
  primo avvio generalizzato oltre ADO, gestione campi custom per provider diverso da ADO.
- **Sprint/iteration calendar (vincolo invariato da v1.6.0)**: ogni provider deve esporre
  un calendario sprint **per progetto/board**, mai condiviso, normalizzato nella stessa
  forma `iterationsByProject` (`Map<project, {name, path, start, finish}[]>`) già usata per
  ADO. Rispettato da tutti gli 8 nuovi adapter — vuoto (nessuna euristica azzardata) per
  Trello/ClickUp, che non hanno un concetto di sprint rilevabile in modo affidabile.
- Altri candidati provider per il futuro, oltre agli otto già implementati: Asana, Monday,
  Wrike, Smartsheet — API pubbliche disponibili ma un fit più debole sul concetto di sprint
  per-progetto rispetto ai già-implementati.

## TODO 8 Fixes — ✅ COMPLETATO in v1.9.0
- ✅ Custom fields "non mostrati": indagine completa, pipeline dati confermata corretta
  (276 campi verificati end-to-end con dati reali); causa più probabile un fallimento di
  rete silenzioso — ora loggato sempre, con messaggio d'errore esplicito in UI e contatore
  visibile "N campi disponibili".
- ✅ Chiarito: non è mai esistito un meccanismo di live-update (il vecchio
  `startGanttV3.sh` serviva solo a bypassare CORS/localStorage di `file://`). Aggiunto
  polling in background ogni 5 minuti, silenzioso, con guardie anti-overlap e anti-drag.
- ✅ Zoom reso proporzionale all'ampiezza reale dello scroll (non più un fattore fisso per
  evento, che compoundava male su trackpad).
- ✅ Tooltip si chiude su qualunque scroll/pan/zoom (canvas e sidebar).
- ✅ Tooltip esplicativi con formula su tutte e 4 le chip statistiche in toolbar.

## TODO 9 Sviluppo — ✅ COMPLETATO in v1.10.0

- ✅ Preferenze già su file JSON caricato all'avvio (`settings.json`/`cache.json`, pattern
  DevOps Time, presente da v1.0.0). Aggiunto: wizard a schermo intero mostrato AL POSTO del
  Gantt quando non c'è nessun PAT configurato, con 3 passi guidati (cos'è un PAT, come
  crearlo con link diretto alla pagina token ADO, dove incollarlo) e "Salta per ora" per chi
  vuole configurarlo più tardi dalle impostazioni.

- ✅ Multilingua per l'intera applicazione: Italiano, English, Français, Español, 中文,
  日本語, Русский, العربية. Nuovo modulo `js/i18n.js` (dizionario + `data-i18n` +
  `i18n.t()`), switch di lingua a runtime senza riavvio, rilevamento automatico dalla
  lingua di sistema al primo avvio, RTL per l'arabo su tutta l'interfaccia TRANNE la
  timeline del Gantt (che resta sempre left-to-right, essendo cronologica).

- ✅ Impostazioni divise in 3 tab: **Generale** (lingua + tema, prima tab mostrata),
  **Provider & PAT** (flusso PAT ADO esistente), **Campi Custom** (lista esistente,
  spostata). Storage del PAT generalizzato a mappa per provider
  (`secret.json` → `{providers:{ado:{...}}}`) con migrazione automatica dal formato
  precedente — pronto per un futuro PAT Jira/Trello/GitLab (TODO 7) senza altri cambi di
  schema; solo `ado` è funzionalmente collegato oggi.

## TODO 10 Bugfix — ✅ COMPLETATO in v1.11.0

- ✅ Chiusura finestra lenta (soprattutto Windows): portato lo stesso pattern già usato in
  DevOps Time — al click sulla X la finestra si nasconde subito
  (`Neutralino.window.hide()`, fire-and-forget), poi in background si salva lo stato e
  l'app termina davvero, con un timer di sicurezza che forza la chiusura se anche questo
  si dovesse incastrare.

- ✅ Campi custom "checkbox visibili ma senza testo" — causa trovata (non era la pipeline
  dati, già verificata corretta in TODO 8.1): la regola CSS `.modal input{width:100%}`
  si applicava per errore anche alle checkbox della lista campi custom (l'unica lista di
  checkbox annidata dentro un `.modal`), forzandole a occupare tutta la riga e schiacciando
  l'etichetta del nome a larghezza zero. Corretto escludendo le checkbox dalla regola.

- ✅ Refresh mirato dopo ogni scrittura (drag/rinomina/riassegnazione/creazione rapida
  barra): l'app ora ri-legge subito da ADO solo il singolo work item interessato, invece
  di aspettare il prossimo ciclo di polling. Il polling di sfondo resta come rete di
  sicurezza per i cambi fatti da altri direttamente su ADO, con intervallo ridotto da 5 a
  2 minuti. Niente websocket/webhook: richiederebbe un endpoint pubblico raggiungibile da
  ADO, infrastruttura sproporzionata per un'app desktop mono-utente.


## TODO 11 Bugfix e sviluppi — ✅ COMPLETATA in v1.14.0/v1.15.0, resta solo il sito vetrina

- ✅ Campi custom aggiunti nelle impostazioni ora appaiono anche nella modale di creazione
  di un nuovo work item (prima erano configurati solo per il tooltip).
- ✅ Titolo finestra: era rimasto "Azure DevOps Live Gantt" da prima del supporto
  multi-provider, ora è solo "Gantt AI" su tutte le piattaforme.
- ✅ Corretto: gli sprint del progetto precedente non restano più visibili sullo sfondo
  del Gantt quando si passa a un progetto senza iterazioni proprie.
- ✅ Zoom orizzontale più veloce tenendo premuto anche Shift (Ctrl+Shift+scroll).
- ✅ Bottone Help in toolbar con guida completa a 12 sezioni, in tutte e 8 le lingue. Da
  v1.15.0 con **screenshot reali** dell'app (non più solo icone) — lo screen capture in
  questo ambiente funziona (serviva solo il permesso macOS, poi confermato disponibile).
- ✅ Tour guidato al primo avvio, 6 passi con effetto spotlight, mostrato una sola volta
  (stato salvato in `settings.json`), in JavaScript puro senza librerie esterne.
- ✅ Donazioni PayPal (v1.15.0): bottone cuore in toolbar, modale con importi preselezionati
  (1/2/5/10/20/50€) via link PayPal.Me (`paypal.me/upper81`), mostrata automaticamente una
  sola volta al secondo avvio.
- ✅ **Sistema di live-update** (v1.17.0): l'app controlla da sola se c'è una versione più
  recente (all'avvio, in background, e su richiesta da Impostazioni), mostra le note di
  rilascio localizzate, scarica l'aggiornamento e lo installa tramite un programma di supporto
  separato che aspetta la chiusura dell'app, sostituisce i file e la riapre — senza toccare
  impostazioni/cache/token salvati. L'indirizzo da cui controllare è configurabile in
  Impostazioni (vuoto/disattivato finché non si decide dove ospitare gli aggiornamenti — nel
  frattempo si può testare con un webserver locale, vedi `docs/live-update-test-server/`).
  Verificato dal vivo un ciclo completo (vecchia versione → rileva aggiornamento → scarica →
  sostituisce i file → si riavvia aggiornata, dati intatti). Pattern documentato in modo
  riutilizzabile anche per altre applicazioni in `docs/LIVE_UPDATE_PATTERN.md`, per tua
  esplicita richiesta. Dettagli tecnici in `.github/agents/gantt-ai-expert.agent.md` §48.
  Struttura multilingua per le note di rilascio (richiesta separatamente, inizialmente
  persa e poi recuperata): `docs/release-notes/<lingua>/`, una cartella per ciascuna delle 8
  lingue dell'app, con **un file per ogni versione rilasciata** (`v1.17.0.md`, `v1.16.0.md`,
  ...) — non un unico file che cresce, proprio per far sì che la modale di aggiornamento
  mostri solo le novità della release offerta e per poter in futuro navigare/consultare le
  versioni passate una per una. File generale `docs/RELEASE_NOTES.md` (italiano, storico
  completo in un solo file) resta separato e invariato. Popolata anche con il pregresso: tutte
  le 24 versioni storiche tradotte in inglese, francese, spagnolo, russo, cinese, giapponese e
  arabo (192 file in totale). Va aggiornata ad ogni futura release con un nuovo file per
  lingua (non succede da sola) — vedi la sezione "Multilingual release notes" in
  `.github/agents/gantt-ai-expert.agent.md`.
- ✅ **Sito vetrina** (sviluppato in locale, su tua indicazione esplicita di non aspettare
  l'hosting): cartella `website/` a sé stante — HTML/CSS/JS puro, nessuna build, multilingua
  nelle stesse 8 lingue dell'app (incluso arabo RTL, verificato dal vivo), sezioni hero /
  funzionalità / galleria screenshot (reali, riusati dalla guida in-app) / come funziona /
  download / footer, effetti di reveal allo scroll in stile Apple, meta tag SEO + dati
  strutturati + robots.txt + sitemap.xml, **nessuna menzione delle donazioni**, messaggio
  "gratuito per sempre" in evidenza. I bottoni di download mostrano "disponibile a breve"
  finché non è deciso l'hosting reale — vedi `website/README.md` per la checklist da fare
  prima del deploy vero (dominio reale al posto del placeholder, link di download reali).
  Provato dal vivo in browser reale (Chrome), non solo letto come codice. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §49.

## TODO 12 Bugfix — ✅ COMPLETATO in v1.14.0

- ✅ Organizzazione e progetto Azure DevOps non sono più hardcoded: due nuovi campi nelle
  impostazioni (e nel wizard di primo avvio, che prima mostrava "contoso" come se fosse
  fisso). Retrocompatibile — un'installazione esistente senza questi campi configurati
  continua a funzionare esattamente come prima.
- ✅ Chiarito: le preferenze sono già salvate su file JSON reali su disco
  (`settings.json`/`cache.json`/`secret.json`, nella cartella dati dell'app) fin dalla
  primissima versione — non usano lo storage del browser. Verificato di nuovo leggendo i
  file reali per essere sicuri che non ci fosse un percorso dimenticato.
- ✅ Più istanze dello stesso provider (es. un Jira aziendale e un Jira di un cliente su
  server diversi): bottone "+" nelle impostazioni per aggiungere istanze aggiuntive, ognuna
  con la propria configurazione e il proprio token, che sopravvivono al riavvio
  dell'applicazione. Non implementato per Azure DevOps (ha una UI dedicata pensata per
  una singola organizzazione). Dettagli in `.github/agents/gantt-ai-expert.agent.md` §43.


  ## TODO 13
  - Voglio aggiungere funzionalità di export del gantt. Mi piacerebbe poter far esportare lo snapshot così com'è in jpg/png graficamente così da portarlo in overview o aggiugnerlo velocemente a ppt.
. L'altra modalità di export può essere creare un excel che riproduca in alto il calendario, e sotto le barre con le varie attività del gant visibile in quel momento, anche i colori etc.. diciamo tutto quello che si vede nel gantt ma in excel, utile per portarlo a presentazioni con pmdove si può anceh fare qualche modifica
  ✅ COMPLETATO (v1.16.0) — bottone "Esporta" in toolbar con 3 opzioni: PNG e JPG (snapshot
  completo — barra laterale con id/titoli/gerarchia + barre colorate, tutte le righe filtrate
  correnti, intervallo di date attualmente visibile a schermo) ed Excel (.xls SpreadsheetML,
  apribile nativamente in Excel senza librerie esterne: calendario in alto, una riga per
  attività sotto con le celle colorate esattamente come nel Gantt, weekend/oggi evidenziati,
  completamente modificabile). Verificato dal vivo sui 12.452 work item reali dell'org ADO.
  Dettagli in `.github/agents/gantt-ai-expert.agent.md` §47.

## TODO 13.1
Ho notato che l'export in jpg e png non produce nulla, o perlomeno non ho feedbck se i lfile è stato generato o meno. Quindi sicuramente devi dare un feedback all'utente altermine della generazione e dire anche in quale percorso il file è stato salvato, vorrei anche che chiedessi come pulsanti opzione della modale di feedback, apri percorso file, apri file.
Stessa cosa per il file excel, non l'ho visto generato e non ho feedback quindi vale lo stesso di scorso di sopra.

Bug su sito, ho visto che nei caroselli mancano alcuni screenshot, devi generarli, sembrfa che le immagini in alcuni casi non siano esistenti
Riguardo gli screenshot ti chiedo di fare una piccola modifica alle immagini, vedo che si leggono riferimenti ad un progetto aziendale, nella fattispecie il nome del cliente, riusciresti a cambiare il nome in PROJECT dove appare [omesso]?
Inoltre ti avevo chiesto di creare dei video ma non vedo nulla nel sito a riguardo
Voglio che aggiungi una sezione relativa alle release notes, e che andremo ad usare proprio i file di release notes che stai creando in ogni lingua

  ✅ COMPLETATO (parte export, v1.17.1) — causa trovata dal vivo: `Neutralino.os.showSaveDialog()`
  non apre MAI una vera finestra in questo ambiente (la promise si risolve dopo ~1,5s con un
  percorso vuoto, senza che compaia nulla sullo schermo) — stesso comportamento riscontrato sul
  tuo Mac, non un limite del solo ambiente di sviluppo. Rimossa la dipendenza dal dialog nativo:
  ora l'export salva automaticamente in `~/Downloads/Gantt AI Exports/` (nome file con data e
  orario al secondo, per non sovrascrivere export multipli nello stesso giorno) e mostra una
  modale con il percorso completo e due pulsanti, "Apri file" e "Apri cartella" (verificato dal
  vivo: "Apri file" apre davvero Numbers.app sul file .xls generato). Vale sia per PNG/JPG che
  per Excel. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §47.
  Ti chiedo di fare una modifiche un po a tutte le voci del gantt visibile, per evitare di creare problemi con l'azienda. Quindi ogni NEWADD: voce dal gant cambiala generando dei testi realistici e verosimili per un progetto, così rendiamo gli screenshot molto più generici

  ✅ COMPLETATO (screenshot sito + anonimizzazione) — due problemi distinti trovati e corretti:
  1) le card della galleria con screenshot molto "a striscia" (toolbar, stats) venivano
  schiacciate a pochi pixel di altezza dal layout a larghezza fissa, sembrando "mancanti" pur
  essendo i file presenti — corretto con una cornice ad altezza fissa (`.shot-frame`) uguale
  per tutte le card. 2) tutti e 7 gli screenshot (guida in-app + sito, sono gli stessi file)
  sono stati ricatturati da zero contro dati completamente fittizi generati al volo (non solo
  nome cliente→"PROJECT": ogni titolo di Epic/Feature/User Story/Task e ogni nome progetto è stato
  sostituito con testo generico ma verosimile, mantenendo prefissi tecnici come [BE]/[FE]/[MS]
  per coerenza di stile) — inclusa la scoperta di un altro riferimento sensibile non segnalato
  esplicitamente (un nome di banca cliente reale visibile nel testo della modale di creazione),
  ora anch'esso genericizzato. Aggiunto anche `gantt.png` alla galleria del sito (prima
  presente come file ma non referenziato in nessuna sezione). Dettagli tecnici, incluso il
  cambio di strumento per il ritaglio preciso (Python/Pillow al posto di `sips --cropOffset`,
  rivelatosi inaffidabile), in `.github/agents/gantt-ai-expert.agent.md` §46/§49.
  ✅ COMPLETATO (GIF demo nell'hero del sito) — installato `ffmpeg` via Homebrew su tua
  esplicita richiesta. Primo approccio (zoom "Ken Burns" applicato in post-produzione a uno
  screenshot statico) è stato respinto esplicitamente: volevi una vera registrazione video
  della demo, non un'animazione sintetica. Rifatto da zero: build del pacchetto reale →
  registrazione vera dello schermo con `screencapture -V` durante un'interazione reale
  dell'app (pan/zoom del Gantt con dati anonimizzati) → estrazione frame con uno script
  Swift/AVFoundation (necessario perché ffmpeg non riesce a decodificare oltre i primi
  secondi l'output di `screencapture -V`, problema di timestamp del codec, non risolvibile
  nemmeno con `avconvert`) → ritaglio dei frame sulla sola finestra dell'app (Python/Pillow)
  → GIF ottimizzata con palette dedicata (`palettegen`/`paletteuse`). Risultato:
  `website/assets/demo/demo-hero.gif` (800×413, ~270 KB, 9s), ora nell'hero del sito al posto
  dello screenshot statico. Verificato dal vivo confrontando più frame della registrazione
  sorgente. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §49.
  Hai poi segnalato che nella GIF la sezione centrale del Gantt restava vuota (si vedeva solo
  la sidebar animarsi) — bug corretto: il pan/zoom panava su un intervallo di date senza
  barre reali, non ancorato ai dati veri. Fix: trovato dal vivo (probe temporaneo) l'intervallo
  di date effettivamente denso di barre per l'epic usata nella demo, e il pan ora è ancorato a
  una DATA reale (non più a un offset px fisso) così resta corretto anche mentre lo zoom
  cambia. Hai poi chiesto lo stesso trattamento (vera registrazione, non screenshot statico)
  per tutti e 7 gli screenshot della gallery in basso, uno per funzionalità.
  ✅ COMPLETATO (GIF per tutta la gallery del sito: overview/sidebar/gantt/create/settings/
  toolbar/stats) — una singola registrazione continua (~30s) con un harness che pilota in
  sequenza le interazioni reali per ognuna delle 6 funzionalità (oltre a "overview" che riusa
  la clip della hero): espandi/collassa la gerarchia in sidebar, pan/zoom sulle barre colorate,
  apertura della modale di creazione con testo digitato carattere per carattere, apertura delle
  impostazioni con cambio tab, apertura dei filtri in toolbar, count-up delle statistiche.
  Ogni segmento viene poi ritagliato dalla stessa registrazione (nessuna registrazione
  separata per funzionalità) con un crop dedicato per inquadrare solo la parte rilevante.
  Trovata e corretta anche una fuga di dati reali durante la costruzione del segmento
  impostazioni: il tab "Provider & PAT" mostrava il nome reale dell'organizzazione Azure
  DevOps (stessa categoria del problema nome cliente già corretto sugli screenshot statici)
  — ora sovrascritto con un placeholder prima della registrazione; il tab "Campi Custom" (che
  mostra nomi di campo reali dell'org, non genericizzabili in modo economico) è stato escluso
  dalla registrazione. Incontrato anche un problema ambientale non ovvio: lo schermo del Mac
  si è bloccato per inattività a metà di alcuni tentativi di registrazione, mettendo in pausa
  silenziosamente il rendering dell'app (nessun errore, nessun log) — diagnosticato e
  documentato per il futuro. Dettagli completi in
  `.github/agents/gantt-ai-expert.agent.md` §49.
  ✅ COMPLETATO (sezione release notes nel sito) — nuova sezione "Novità" (link in nav),
  mostra l'ultima versione (usa proprio i file `docs/release-notes/<lingua>/vX.Y.Z.md` appena
  creati, copiati in `website/release-notes/` per il deploy standalone) con un bottone "Vedi
  le versioni precedenti" che carica le altre 23 al bisogno. Piccolo parser Markdown→HTML
  scritto da zero per il sito (`website/markdown.js`), autonomo dall'app. Un bug di stile
  CSS trovato e corretto durante la verifica dal vivo: il bottone "vedi versioni precedenti"
  è l'unico `<button>` vero del sito (gli altri sono link `<a>`) e senza un reset esplicito
  manteneva lo sfondo nativo del browser sotto lo stile trasparente previsto, con l'effetto
  di testo scuro poco leggibile su una pillola grigia. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §49.

 ## TODO 13.3
Bugfix vedo cjhe quando parte l'app è sempre aperta la tendina di export
L'export in immagini vedo che esporta solo il visibile, in realtà io voglio che esport itutto il calendario disponibile, diciamo che potrebbe prendere come riferimento dalla prima rttività censita su quel particolare filtro del gantt all'ultima visibile come ranbge temporale.

Sviluppo: voglio che or ciiniziamo a conbcentrare sul deploy su fly.io, ti serve un account, posso crearlo, ok, ma dimmi cosati serve, perchè so che in esperienze precedenti abbiamo usato la CLI e ci siamo trovati bene, quindi tu dovresti mandarmi verso la login, mi loggo e ricevu il token della cli, ti torna?
Così poi dovrai deployare il sito, le release ntes per le varie lingue, una cartella per i live updates e cos'ì ha anche l'indirizzo da aggiornare nelle impostazioni.

Altra cosa che non capisco: dici che i settings li hai messi in un settings.json ma io nel package distribuibile non lo vedo. Anche lanciando l'app non vedo che si genera autoamticamente, va fixata questa cosa se non c'è il file

  ✅ COMPLETATO (3 bugfix) — 1) tendina "Esporta" sempre aperta all'avvio: causa CSS pura,
  `.export-dropdown-panel{display:flex}` sovrascriveva il `display:none` di base condiviso da
  tutte le tendine, indipendentemente dallo stato JS — corretto rimuovendo `display` da quella
  regola e aggiornando il toggle per aprire/chiudere con `'flex'`. 2) Export PNG/JPG limitato
  al solo intervallo di date visibile a schermo (zoom/scroll correnti) invece di tutto il
  calendario del filtro: ora calcola dal vivo la data più antica e più recente tra le barre
  effettivamente visibili con i filtri correnti (stesse date di rollup usate per disegnare le
  barre) e ridimensiona temporaneamente i canvas reali a quella larghezza intera (stessa
  tecnica già usata per l'altezza), verificato dal vivo sui dati reali (range aprile→novembre
  2026 anziché la sola finestra scrollata). La stessa correzione si applica anche all'export
  Excel (anche lui era limitato al viewport, non solo l'immagine). 3) `settings.json` non
  creato al primo avvio: causa reale, non un bug di lettura — il file viene scritto solo da
  `setSetting()`, mai chiamata finché l'utente non tocca un filtro/zoom/tema; un'installazione
  pulita senza nessuna interazione non generava mai il file. Corretto scrivendo subito lingua
  e tema rilevati all'avvio (stessi valori già in uso, nessun cambio di comportamento) — il
  file ora esiste sempre dopo il primo avvio, verificato dal vivo simulando un'installazione
  pulita. Dettagli completi in `.github/agents/gantt-ai-expert.agent.md` §47/§7.

  ✅ COMPLETATO (deploy su fly.io) — buona notizia: eri già loggato su fly.io
  (`daniele.ciattaglia@gmail.com`, CLI già installata) da un progetto precedente (AurumGuard),
  quindi non è servito creare un account né rifare login. Sito pubblicato su
  `https://gantt-ai.fly.dev` (Dockerfile con nginx + fly.toml, scala a zero quando inattivo).
  Include: il sito completo con le release notes nelle 8 lingue, e una cartella `/updates/`
  reale per gli aggiornamenti automatici (manifest.json + i pacchetti). Come mi hai fatto
  notare, la build Neutralino produce già tutte le piattaforme (macOS/Windows/Linux) in un
  unico output — quindi i 3 bottoni di download del sito puntano tutti allo stesso file (i 3
  bottoni restano distinti solo per chiarezza testuale). Per gli aggiornamenti automatici in
  background invece servono pacchetti MINIMI per piattaforma (solo i file da sovrascrivere,
  non l'intero bundle) — creato un nuovo script (`scripts/make-update-packages.sh`) che li
  genera automaticamente ad ogni release. L'indirizzo di controllo aggiornamenti nelle
  Impostazioni è ora attivo di default (prima era vuoto/disattivato in attesa di un hosting
  reale). Tutto questo ha comportato un bump di versione a v1.17.2 (comprende anche i 3
  bugfix sopra, che erano stati ricompilati senza bump per errore — corretto). Verificato dal
  vivo end-to-end: l'app contatta il manifest reale e conferma correttamente "Sei già
  aggiornato". Dettagli completi in `.github/agents/gantt-ai-expert.agent.md` §49 e
  `website/README.md` (checklist da seguire ad ogni futura release).

## TODO 14

- Voglio dare un senso al nome Gantt AI, il che dovrebbe supporre che ci sia l'utilizzo dell'IA. Intanto ti chiedo delle idee da sviluppare per sfruttare l'IA. Io ho pensato anche eventualemtne di aggiungere la possibilità di collegare il proprio account llm Anthropic o Github copilot, openai etc.. e  dare all'utente la capability dell'IA nell'applicativo, ma non so sincereamente cosa potremmo fargli fare. Ad esempio mi viene in mente che potremmo creare una funzione, "Test Plan", dove dando in pasto il numero di persone del team, ed i loro ruoli, l'ia con un prompt scritto per bene da noi, possa fare un check del piano e capire se il piano può funzionare oppure no. Non so, non ne sono sicuro, vorrei che qui facessi un'analisi e mmi dessi dei suggerimenti e/o alternative


## TODO 15
- Vorrei avere la contezza di chi usa l'applicazione, non tanto chi come persona, ma avere delle statistiche di utilizzo. Riusciamo a trovare il modo di tracciare in modo gratis con qualche strumento già esistente? Vorrei sapere le statistiche di chi visita il sito e poi quelle di chi scarica l'app e chi la sta usando.

Nella guida in linea mancano alcuni passaggi fondamentali (così anche ocme nel sito), dove ad esempio vai a spiegare in che modo le barre del gantt si cfreano, deve esser sottolineato il fatto che i lgantt si crea automaticamente, anzi automagicamente, usando tutte le informazioni del backlog della piattaforma. Altra cosa che non si evince, è che se io ho diversi providers, avrò la visibilità di vari backlog nello stesso gantt (volendo, oppure grazie a filtri posso visualizzare solo quello che mi serve).
Quindi sia il sito che la guida in linea vanno approfonditi, devono essere molto piu dettagliati, vanno aggiunte descrizioni features.

- Ad esempio feature legata al distinguere i dati che arrivano dai vari providers, probabilmente non lo hai ancora fatto, andrebbe implementata una diversa evidenziazione di colore? magari configurabile per config provider? ovviamente l'evidenxziazione non deve essere predominante, lo farei nello sfondo della sezione del gantt relativa a quel provider e con molta trasparenza, deve giusto dare l'evidenza dellea differenza.

  ✅ COMPLETATO (v1.17.3 + v1.17.4) — 1) **Statistiche self-hosted**: deployata una seconda
  app fly.io (`gantt-ai-analytics`, Umami open source, con un proprio piccolo database
  Postgres su fly.io) — nessun servizio di terze parti, dati tuoi al 100%. Traccia le visite
  al sito e i click sui 3 bottoni di download (evento distinto per piattaforma). Per "chi sta
  usando l'app" ho aggiunto un ping anonimo ad ogni avvio (solo versione + sistema operativo,
  nessun dato personale) — dichiarato chiaramente sia sul sito che in Impostazioni > Generale,
  come discusso insieme prima di implementarlo. 2) **Guida e sito approfonditi**: sia la
  guida in-app che il sito ora spiegano che il Gantt si genera in automatico — anzi,
  automagicamente — dalla gerarchia e dalle date già presenti nel backlog, e che con più
  provider collegati insieme i backlog compaiono uniti nella stessa timeline (o filtrabili
  su uno solo). Tradotto in tutte e 8 le lingue. 3) **Evidenziazione colore per provider**:
  quando più provider sono attivi insieme, ogni riga del Gantt riceve una sfumatura di
  colore molto tenue e diversa per provider nello sfondo (non ho aggiunto una configurazione
  UI per personalizzare i colori — mi è sembrato un dettaglio secondario rispetto alla
  richiesta principale, fammi sapere se lo vuoi comunque). Verificato dal vivo con dati
  multi-provider simulati, prima con opacità alzata per conferma inequivocabile poi con il
  valore reale di produzione. Dettagli completi in
  `.github/agents/gantt-ai-expert.agent.md` §50.

## TODO 16
Ho trovato un bug: quando clicco sul +  in una riga della sidebar, la modale di aggiunta del task, mostra il tasto aggiungi ad azure, anche se in realtà l'ho cliccato su un item di un altro provider. questo è un bug, anche perchè mi sembra che se clicco il pulsante lui prova ad aggiugere a azire realmente come se usa solo quelle api. Invece va gestito il multiprovider

  ✅ COMPLETATO (v1.17.5) — buona notizia sulla parte più preoccupante: la scrittura reale
  usava già `providers.forNode()` per instradare al provider giusto (Jira/GitLab/ecc.), MAI
  ad Azure DevOps per sbaglio — il bug era solo nell'etichetta del pulsante, hardcoded a
  "Crea su Azure DevOps" a prescindere. Corretto rendendola dinamica sul provider reale del
  parent, ed esteso lo stesso fix anche ai messaggi di conferma dopo creazione/rinomina/
  modifica data (stesso problema, li dicevano tutti "Azure DevOps") e alla schermata di
  caricamento iniziale. **Durante la verifica con i tuoi dati Trello reali ho trovato anche
  un crash all'avvio** (non collegato al bug che avevi segnalato, ma scoperto grazie alla
  stessa verifica multi-provider): gli id di Trello sono stringhe alfanumeriche, non numeri
  come Azure DevOps — la logica colore delle barre presumeva id numerici e andava in crash.
  Corretto anche quello. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §51.


## TODO 17
Un altro bug, creato un item su trello, veo la nuova riga dopo che ho fatto refresh, ma anche se ho impostato start e end date, non vedo la barra creata alla riga dell'attività. Invece vedo la barra aggiornata on top sulla voce geraricamente superiore, ma è nera e fa cagare.

  ✅ COMPLETATO (v1.17.6) — causa trovata dal vivo, sui tuoi dati Trello reali: creare un
  nuovo work item non passava il progetto del genitore all'adapter (Azure DevOps non ne
  risente, lo ricava dai propri dati; Trello invece ne ha bisogno). Il nuovo item finiva
  senza progetto assegnato — questo lo escludeva dai filtri (niente barra sulla sua riga) e
  mandava in crash il menu progetti al render successivo (da cui probabilmente la barra
  "nera": lo stato del canvas restava quello di un errore a metà). Corretto passando sempre
  il progetto del genitore al nuovo item, come già avviene per la gerarchia; irrobustito
  anche il codice a valle perché un problema simile con un futuro provider non blocchi più
  tutta l'app. Ho anche riparato in-place, senza perdite, il work item Trello che avevi già
  creato con questo bug prima del fix. Verificato dal vivo — anche grazie a te che nel
  frattempo stavi usando l'app, ho visto la creazione funzionare correttamente in tempo
  reale. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §51.


## TODO 18 (segnalato in chat)
Hai cliccato "Controlla ora" nell'app (ferma alla v1.17.5) subito dopo che il sito era già
stato aggiornato alla v1.17.6, e il risultato è stato "sei già aggiornato" — sbagliato.

  ✅ COMPLETATO (v1.17.7) — causa: né il file delle informazioni sugli aggiornamenti né i
  pacchetti stessi avevano un'indicazione esplicita di non essere cacheati, quindi una copia
  vecchia poteva restare "buona" anche dopo una release reale. Corretto sia lato server (il
  sito non cachea più questi file in nessun caso) sia lato app (ogni controllo forza sempre
  una copia fresca). **Nel primo tentativo di fix ho introdotto una regressione**: il modo
  in cui ho applicato la correzione lato server ha disattivato per errore l'autorizzazione
  cross-origin necessaria proprio al controllo aggiornamenti — trovata e corretta subito,
  verificato dal vivo con l'header giusto prima di considerarlo chiuso. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §52.

  ## TODO 19
  Sto pensando al caso jira: i lprovider jira, dovrebbe avere la possibilità di configurare o il nome di un progetto per provider oppure una query, alrtimenti il rischio è che va a tirare giu una fetta troppo grande di dati, ti torna?
  Lo aggiungiamo? così ogni proider può avere la propria query configurata oppure più queries quindi dovrebbe essere possibile anche aggiungere più di una query per ogni provider, possiamo gestire la cosa con dei + per aggiugner query nella config del provider. Questi campi comunque (progetto o queries) sono facoltativi, perchè se non voglio configurarli posso anche decidere di prendere tutto il jira.

  Altro bug che ho visto, ieri ho notato che quando confiugro un provider, il copia e incolla con shortcut da tastiera non funziona, sicuramente nei campi di PAT e Tokens, ma in realtà voglio che funzionino anche li, altrimenti ogni volta devo scrivere a mano e non va bene.

  ✅ COMPLETATO (v1.17.8) — 1) **Copia-incolla**: causa trovata, non era un bug nel codice
  dell'app ma un limite della piattaforma — Neutralino non crea un vero menu "Modifica"
  nativo su macOS, e senza quel menu le scorciatoie di sistema per copia/taglia/incolla non
  arrivano proprio alla finestra. Corretto gestendole direttamente via l'API clipboard di
  Neutralino su tutti i campi di testo dell'app (non solo PAT/Token, per coprire lo stesso
  problema ovunque potesse presentarsi). 2) **Query/progetto Jira**: aggiunto un campo
  opzionale "Progetto o query JQL" nella configurazione del provider Jira, con un "+" per
  aggiungerne più di uno — una chiave progetto semplice o JQL libero, uniti in OR se più di
  uno. Lasciato vuoto, il comportamento resta esattamente quello di prima (scarica tutto). Non
  ancora verificato dal vivo con un'istanza Jira reale (nessuna disponibile in questo
  ambiente) — resta da testare quando avrai modo di configurarlo sul tuo PC. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §53.

  ## TODO 20
  Voglio che si introduca la gestione multi tema. Voglio che utilizzi il sito www.designmd.co per tirare giù una serie di design system ed avere l'applicazione con almeno una decina di temi.
  Inoltre ti chiedo una cosa: vedo che le barre del gantt si accendono quando ci passi sopra, e questo mi piace, però nell'accendersi vedo che appare un bagliore esterno alla barra e questo non mi paice molto, lo reputo un po old style, e vorrei invece che abbia il bordo che si accende, vedi tu qual'è il colore più corretto per far accendere il bordo.


## TODO 21
  Ti chiedo un update sul bordino acceso della barra,. Vedo che il colore che usi è sempre lo stesso ,secondo me deve riprendere il colore della barra ma deve essere piuù acceso. Quindi se la barra ad esempio è blue con opacità 30%, il bordino sarà dello stesso colore ma con opacità 90% in questo modo si vede il comntrasto, ti torna? 

  Altra cosa sto vedendo che i temi alcuni sembrano molto simili tra loro, vorrei che si veda un po la differenza tra uno e l'altro, quindi vedi se riesci a differenziarli un po. Ti faccio l'esempio di alcuni temi dark sembrano tutti iuguali, non è che per caso c'è un qualche css che fa override e non si vede la differenza tra un o el'altro?

  ✅ COMPLETATO (v1.17.8) — 1) **Bordino**: avevi ragione, il problema era proprio come lo
  calcolavo — schiarivo il colore della barra verso il bianco, e su tonalità diverse questo
  le fa convergere tutte verso un bianco-latte simile. Cambiato esattamente come proponevi:
  stesso colore della barra, solo con opacità alzata al 90% invece che miscelato col bianco.
  2) **Temi simili**: nessun bug di override CSS (verificato — ogni tema ha le sue variabili
  isolate correttamente), il problema era di design: i temi scuri più fedeli ai brand
  originali (Linear/Vercel/Supabase/Apple) usano sfondi quasi tutti neri neutri, che a colpo
  d'occhio sembrano uguali. Dato a ciascuno una leggera tinta cromatica coerente con la
  propria identità (Linear→indaco, Vercel→magenta, Supabase→verde smeraldo), lasciando Apple
  come riferimento "nero puro"; stessa cosa sui temi chiari più simili tra loro. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §53.

  ## TODO 22
  Sai che forse la cosa migliore sia di tirar giu e predisporre per ogni tema sia la versione dark che versione ligh, quindi la cosa migliore potrebbe essere nella finestra di configurazione, è una tendina per scegliere il tema e una tendina per scegliere se versione dark o light. Quindi devi scaricare anche le versioni doppie di ogni tema. Poi v oglio che espandi il nuymero di temi disponibili almeno a 25.
  E di ognuno dark e light.

  ✅ COMPLETATO (v1.17.8) — Impostazioni ora ha due tendine separate, "Tema" (design system)
  e "Variante" (Scuro/Chiaro), invece di un'unica lista con tutte le combinazioni. Scaricati
  altri 15 design system reali da designmd.co (Swiss Minimalism, Aurora UI, Grunge 90s, Art
  Nouveau, Flat Corporate, Steampunk, De Stijl, Cyber-Tribal, Rococò, Swiss Grafico,
  Retro-Futurism, Neubrutalism, Liquid Glass, Neumorphism, Bossa Nova) per arrivare a 25
  famiglie totali, e ognuna delle 25 (comprese le 10 di TODO 20) ha ora sia la versione scura
  che quella chiara — 50 combinazioni in tutto più il tema Predefinito. Il pulsante rapido
  🌙/☀️ in toolbar cambia solo la variante restando sulla stessa famiglia. Le installazioni
  esistenti migrano automaticamente la scelta già fatta al primo avvio dopo l'aggiornamento,
  senza perderla. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §53.

## TODO 23 (segnalato in chat)
Richiesta di verificare che non restasse nessun riferimento nel codice al progetto/azienda
originale (nomi omessi), da nessuna parte, neanche nell'HTML.

  ✅ COMPLETATO (v1.17.9) — scansione completa del repo, trovati riferimenti in 4 categorie:
  1) fallback hardcoded nel codice spedito (`resources/js/ado.js`: org/progetto di default
  quando non configurati), 2) due file legacy pre-porting mai rimossi (`Gantt_V3.html`,
  `startGanttV3.sh`, il vecchio prototipo "Gantt V3"), 3) note di rilascio storiche
  (v1.6.0/v1.8.0/v1.14.0) pubblicate anche sul sito live, che citavano nomi reali di
  progetti/clienti per spiegare bug passati — incluso un nome non segnalato ma dello stesso
  tipo, trovato durante la scansione: **[nome omesso]** (nome di una banca cliente), 4)
  l'identità stessa dell'app (`applicationId`/copyright "[azienda omessa]"). Su tua conferma
  esplicita, rimossi tutti e 4: genericizzati con nomi placeholder in stile Microsoft
  (Contoso/Fabrikam) i riferimenti storici nella documentazione (52 file, 8 lingue), svuotato
  il fallback org/progetto in `ado.js` (prima nascondeva silenziosamente il nome del cliente
  originale come default), sanificati i due file legacy, cambiato `applicationId` in
  `com.ganttai.app` e il copyright in "Gantt AI". **Nota importante**: la tua installazione
  reale non aveva MAI configurato esplicitamente org/progetto ADO nelle Impostazioni — stava
  funzionando solo grazie al fallback nascosto appena rimosso. Per non romperti l'app al
  prossimo aggiornamento, ho scritto io stesso i tuoi valori reali come configurazione
  esplicita nel tuo `secret.json` locale (non nel codice) prima di rilasciare — nessuna
  azione richiesta da parte tua, l'app continuerà a funzionare come prima. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §42 (aggiornato) e §54.
  

  ## TODO 24

  vorrei che aggiungessi nella tracciatura del contatore di visite umami, degli eventi distinti nel tracking app, per distinguere:
  -  l'avvio dell'applicazione
  -  il live update

  e poi vorrei anche capire se possibile tracciare il cambio di template e l'aggiunta e configurazione di un provider, così da tracciare in modo anonimo ovviamente, quali sono i provider e temi configurati

  ✅ COMPLETATO (v1.17.12) — generalizzato il ping esistente in un `trackAppEvent(name, data)`
  riusabile, con quattro eventi distinti invece di un unico conteggio: `app-launch`
  (invariato), `live-update-completed` (verificato al boot SUCCESSIVO all'aggiornamento,
  confrontando la versione — unico modo per sapere se è davvero riuscito, dato che il
  processo che scarica esce e passa il testimone a un updater separato),
  `provider-configured` (solo il TIPO di provider, es. "jira"/"ado", mai il nome di
  un'istanza clonata come "Cliente ACME"), `theme-changed` (famiglia+variante, su ogni
  cambio esplicito). Nessun dato personale o identificativo, come già per il ping di avvio
  esistente. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §58.


  ## TODO 25

Dal punto di vista invece della visibilità sui motori di ricerca, vorrei che facess un check che hai scritto correttamente per i lsito tutti i tag che vengono riconosciuti dai motir di ricerca e che stia seguendo alla lettere i principi degi migliori esperti SEO e delle migliori Agenzie per apparire ai primi posti dei motori diricerca cercando parole chiave com Projevt Managemnt, Gentt, project, planning, e altre parole che tu puoi capire sai esattamente quali cercare.

  ✅ COMPLETATO — verifica completa dei tag SEO del sito e correzioni. Trovati e sistemati:
  1) **Title/description troppo lunghi** (84/226 caratteri — Google tronca oltre ~60/~160):
  riscritti in tutte le 8 lingue (già gestite dinamicamente via JS, non solo in italiano)
  con lunghezza corretta E parole chiave esplicite (project management/gestione progetti,
  planning/pianificazione, Gantt, project/progetto) sia nel title/description che nel primo
  H2 della pagina. 2) **`og:image`/`twitter:image` con URL relativo** — bug reale: molti
  crawler social (Facebook, LinkedIn, Twitter) non risolvono correttamente URL relativi per
  le immagini di anteprima, servono assoluti — corretto. 3) **Mancavano `hreflang`** per le 8
  lingue supportate (il sito è multilingua ma senza indicarlo ai motori di ricerca) —
  aggiunti, stessa URL per tutte le lingue dato che il cambio è lato client senza build.
  4) Arricchito lo schema JSON-LD (`SoftwareApplication`) con campi mancanti (url, image,
  publisher, keywords, versione, categoria specifica "Project Management Software").
  5) Aggiunte `og:locale`/`og:locale:alternate` per le 8 lingue, dimensioni reali
  dell'immagine anteprima (verificate, non inventate). 6) Aggiunto `lastmod` alla sitemap.
  **Deliberatamente NON aggiunto** il tag `<meta name="keywords">`: è ignorato da Google dal
  2009, i migliori esperti SEO oggi lo sconsigliano esplicitamente (a volte letto come
  segnale di spam da altri motori) — l'ho segnalato per trasparenza invece di aggiungerlo
  solo perché "sembra" pertinente. Deployato sul sito live, verificato con curl. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §55.




## TODO 26
pèotenzialmente credo di aver trovato un altro bug: vedo che la tendina epics con i miei 4 progetti selezionati mi mostra 100 epics, che per carità può essere un caso che siano esattamente 100, ma la mia impressione è che ci sia un limit nella get che fai, quindi ti chiederei di verificare eventuali limits nelle query o chiamate api


## TODO 27
sull'implementazione Jira intendo la configurazione c'è una cosa in piu da sottolineare:
vedo che mi fai specificare l'api key e la mail, ma questo è uno dei metodi di autenticazione, perchè ad esempio nel mio caso lato cliente ho una configurzione con il solo PAT di un'utenza tecnica per cui non ci è stata fornita neanche l'email perhcè non necessaria, quindi forse serve aggiungere uno switch per scegliere modalità di autenticazione, con utenza normale, email + api key, solo PAT. E ovviamente farle funzionare tutte

Altra cosa che ho visto è che su windows parte subito l'applicativo con la finestra di devops aperta, non so se è un refuso magari di una mia impostazione, ma direi che non va bene se è in produzione così

  ✅ COMPLETATO parte 1 (v1.17.10) — **Autenticazione Jira**: avevi ragione, non era solo
  "email opzionale" ma due schemi di autenticazione diversi — Jira Cloud usa Basic auth
  (email+token), Jira Server/Data Center con solo PAT usa Bearer auth, e Basic auth con
  username vuoto non è un sostituto valido. Aggiunta una tendina "Modalità di
  autenticazione" (Cloud / Server-Data Center) nella configurazione del provider Jira: in
  modalità Server il campo email si nasconde automaticamente e la richiesta usa l'header
  Bearer corretto. Nessun impatto per chi usa già Cloud (resta il default). Non ancora
  verificato dal vivo con un'istanza Jira Server reale (nessuna disponibile in questo
  ambiente) — resta da testare quando riesci a configurarlo sul tuo PC.
  **In sospeso parte 2 — bug Windows**: controllato tutto il codice, nessun punto che apra
  automaticamente URL o finestre all'avvio — serve un dettaglio in più (screenshot, se è il
  browser o una seconda finestra dell'app) per continuare l'indagine.
  Dettagli in `.github/agents/gantt-ai-expert.agent.md` §56.

## TODO 28 (segnalato in chat)
Testando il live update su Windows (probabilmente lo stesso PC del bug della finestra
DevOps di TODO 27), il pulsante "Aggiorna ora" resta bloccato con lo spinner per oltre due
minuti, senza errore visibile.

  🔧 IN CORSO — causa più probabile: `performUpdate()` scarica lo zip di aggiornamento con
  una `fetch()` senza timeout — se la connessione si blocca (pacchetti accettati ma nessun
  dato in arrivo, scenario comune dietro certi proxy/firewall aziendali) lo spinner resta
  bloccato all'infinito senza errore, perché il codice non lancia mai un'eccezione. Non
  potendo riprodurlo qui (nessun ambiente Windows disponibile), per ora ho: 1) aggiunto un
  timeout (90s per il download del pacchetto, 20s per manifest/note/script) con un
  `AbortController` su OGNI fetch di rete del live-update, così un blocco diventa un errore
  visibile invece di uno spinner muto; 2) aggiunti checkpoint di log (debug mode) prima e
  dopo ogni fase (installazione script updater, download, scrittura su disco, rilevamento
  cartella d'installazione) per poter individuare subito il punto esatto in caso ricapiti.
  Resta da confermare la causa reale con un nuovo tentativo (debug mode attivo dall'inizio)
  quando l'utente riprova. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §57.

  **Aggiornamento dal log reale**: il log condiviso dall'utente ha confermato TODO 26
  (nessun limite, 5282 id Epic/Feature/US totali — ~100 Epic è un conteggio reale) e
  mostrato un errore ripetuto `load failed for provider jira: Failed to fetch` — molto
  probabilmente CORS (Jira Server/Data Center, a differenza di Cloud, spesso non permette
  chiamate dirette dal browser a meno che l'amministratore non lo configuri esplicitamente),
  da confermare controllando il tab Network del browser sulla richiesta specifica. Il log
  però non copriva ancora il tentativo di download (versione precedente, senza i nuovi
  checkpoint) — rilasciato come v1.17.11 con i fix sopra, in attesa di un nuovo tentativo.

## TODO 29
ti scrivo qui due bug da fixare
- Su windows la chiusura della finestra è ancora molto lenta, se ricordi ti avevo detto che c'è questo bug noto che anche su devops time abbiamo risolto, mi hai detto che su mac avevi risolto e infatti su mac non vedo l'errore, ma su windows continua a dessere molto lento. Se non trovi una fix, puoi usare il workaround che ti avvo sufggerito che usiamo anche su devops time
-Provando a fare il fetch dei dati jira dopo confiugrato provider con solo PAT, ricevo questo errore in consolle
Access to fetch at 'https://jira.example.com/rest/api/3/search?jql=project%20%3D%20%22PROJ%22%20ORDER%20BY%20created%20ASC&startAt=0&maxResults=100&fields=summary,status,assignee,issuetype,project,parent,duedate,timetracking,description' from origin 'http://localhost:62545' has been blocked by CORS policy: Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.
jira.js:89  GET https://jira.example.com/rest/api/3/search?jql=project%20%3D%20%22PROJ%22%20ORDER%20BY%20created%20ASC&startAt=0&maxResults=100&fields=summary,status,assignee,issuetype,project,parent,duedate,timetracking,description net::ERR_FAILED


- Altre cose che vorrei sviluppassi e integrassi per me in questa soluzione, più a livello di soluzione:
- Voglio che implementiamo qui dentro, il tool graphipy https://github.com/Graphify-Labs/graphify
- voglio che integriamo anche il tool RTK per ridurre il numero di token usati
dimmi se queste cose sono possibili così miglioriamo le performance del repo

  ✅ COMPLETATO — bug 1/2 (v1.17.13): **Chiusura lenta su Windows**: trovata la differenza
  esatta col workaround già usato su DevOps Time — `exitProcessOnClose` era `true` in
  `neutralino.config.json` invece di `false`. Con `true`, Neutralino gestisce la chiusura
  nativa IN PARALLELO al nostro handler JS (che già faceva correttamente hide-immediato +
  exit-asincrono) — su Windows probabilmente è proprio questo doppio percorso a rendere la
  chiusura percepita come lenta. Cambiato a `false`, stesso valore usato da DevOps Time.
  **CORS su Jira Server/Data Center**: confermato dal tuo log — non è un bug nell'app, è che
  il tuo Jira Server (a differenza di Cloud) non manda gli header CORS necessari perché un
  browser possa chiamarlo direttamente, e questo non è aggirabile lato client con `fetch()`
  normale. Aggiunto un fetch nativo (`resources/js/nativefetch.js`) che passa attraverso un
  vero processo `curl` invece del browser della webview — un processo di sistema non è mai
  soggetto a CORS, a differenza di `fetch()`. Usato SOLO per Jira Server/Data Center (Cloud
  resta invariato, funzionava già). Richiede `curl` nel PATH di sistema (presente di default
  su macOS/Linux e su Windows 10 1803+/11). Non verificato dal vivo su Windows in questo
  ambiente — è esattamente il tipo di cosa che va provata sulla macchina che ha trovato il
  bug originale. **Nota**: l'anteprima degli allegati Jira (`fetchAsDataUrl`) NON è stata
  ancora aggiornata con lo stesso fix — avrà probabilmente lo stesso problema CORS su Server/
  Data Center, ma è una funzionalità secondaria rispetto al caricamento dati principale, non
  toccata per ora.
  **Terzo punto (graphify/RTK)**: risposta in chat, non è un cambio di codice dell'app.
  Dettagli in `.github/agents/gantt-ai-expert.agent.md` §58.

## TODO 30 (segnalato in chat)
Nuovo log dal test live-update su Windows: il download completa e il file zip viene
scritto su disco, ma dopo non succede più nulla — nessun errore, nessun proseguimento.

  ✅ COMPLETATO (v1.17.14) — causa trovata dal log: subito dopo il download, il codice
  chiama due funzioni (`getInstallDir`/`getOwnPid`) che usano `pwd` ed `echo $PPID` —
  sintassi POSIX (bash/sh), non valida su `cmd.exe` di Windows, dove `os.execCommand()`
  gira di fatto per sempre senza mai completarsi né restituire un errore. Corretto con
  equivalenti Windows: `cd` (senza argomenti) al posto di `pwd`; per il PID, dato che
  `cmd.exe` non ha un equivalente diretto di `$PPID`, uno script PowerShell temporaneo che
  risale l'albero dei processi genitore per nome finché non trova "Gantt AI.exe" (robusto
  indipendentemente da quanti livelli di shell aggiunge `execCommand` su Windows, invece di
  presumere una profondità fissa). Aggiunta anche una validazione di sicurezza: se il PID o
  la cartella d'installazione rilevati non sono validi, l'aggiornamento si ferma con un
  errore esplicito invece di procedere — dato che quel PID serve all'updater per sapere
  quando l'app è davvero chiusa prima di sovrascrivere i file, un valore sbagliato è un
  rischio di corruzione, non solo un fastidio. Non verificato dal vivo su Windows in questo
  ambiente — è il passo più delicato di tutto il meccanismo di live-update e merita un
  altro tentativo reale. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §59.

## TODO 31 (segnalato in chat)
Richiesta di rilasciare una nuova versione solo per testare il live-update, "anche fake".
Nel farlo, chiuso il gap noto lasciato aperto dal TODO 29 (anteprima allegati Jira via
CORS) invece di un rilascio vuoto — e durante il test dal vivo emerso un nuovo errore reale:
```
[ERROR] load failed for provider jira: Unexpected token '<', "<!DOCTYPE "... is not valid JSON
```

  ✅ COMPLETATO (v1.17.15) — due cose in questa release: 1) **Anteprima allegati Jira**:
  stesso fix del CORS già fatto per il caricamento dati principale (TODO 29), esteso anche
  a questo percorso secondario — nuova funzione `nativeFetchDataUrl` in `nativefetch.js`
  che scarica via `curl` e costruisce direttamente una data URL (più diretto che imitare
  `Response.blob()`). 2) **Causa reale dell'errore JSON trovata**: `jira.js` usava sempre
  l'API REST **v3** di Jira, che è esclusiva di Jira **Cloud** — Server/Data Center supporta
  solo fino alla v2. Colpire un endpoint v3 inesistente sul tuo server molto probabilmente
  causava un redirect verso una pagina di errore/login HTML invece di un errore JSON pulito
  — da qui il crash nel parsing. Corretto rendendo la versione API condizionale alla
  modalità di autenticazione (v2 per Server/Data Center, v3 per Cloud, invariato). Sistemata
  anche la scrittura della descrizione in creazione (formato diverso tra v2 e v3). Non
  verificato dal vivo — la vera prova è il prossimo tentativo. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §60.

## TODO 32 (segnalato in chat)
Il live update è andato più avanti (grazie al fix del TODO 30), ma l'app chiusa non è
ripartita da sola, e riavviandola manualmente la versione è rimasta quella vecchia — niente
sostituzione dei file.

  ✅ COMPLETATO (v1.17.16) — trovato un bug di doppio-quoting nel comando di riavvio per
  Windows: il valore veniva già costruito con le virgolette incluse, poi lo stesso valore
  veniva racchiuso in un'ALTRA coppia di virgolette al momento di passarlo allo script —
  il risultato (`""C:\...\Gantt AI.exe""`) viene interpretato da `cmd.exe` in modo
  incoerente. È plausibile che questo abbia fatto fallire l'intero script PowerShell prima
  ancora di arrivare all'estrazione dello zip (i parametri obbligatori di PowerShell vengono
  validati PRIMA che il corpo dello script parta — se il valore non si lega correttamente,
  lo script non esegue proprio nessuna riga, spiegando sia il mancato replace che il mancato
  riavvio con un'unica causa). Corretto rimuovendo le virgolette duplicate. Aggiunto anche:
  un log del comando di riavvio fin dalla primissima riga dello script (prima si scriveva
  nel log solo più avanti — se fosse fallito prima, non ci sarebbe stata traccia), e un
  try/catch attorno a tutto il corpo dello script così un errore imprevisto in qualsiasi
  punto finisce nel log invece di sparire silenziosamente. Alzata anche la versione
  dell'updater nel manifest (1.0.0 → 1.0.1): l'app scarica una copia aggiornata dello
  script automaticamente ad ogni controllo aggiornamenti, quindi anche la tua installazione
  attuale (che ha già salvata su disco la copia vecchia e difettosa) la riceverà senza
  bisogno di reinstallare tutto da capo. Non verificato dal vivo su Windows in questo
  ambiente. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §61.



  ## TODO 33

  ma il todo 24 lo hai implemtneato ?



  nel sito i caroselli non sono molto visibili, credo debbano essere più grandi e poi vorrei che il sito fosse più chiaro per l'utente che arriva. Io vedo che hai messo nei caroselli un set limitato di feature, e ci può stare che si mettono solo le feature piu importanti su carosello, ma per il resto nel sito, dovresti aggiungere la descrizione anche delle altre killer features e ce ne sno davvero tante, aggiorna il sito con questi dettagli, rendilo più marketing oriented.

  ✅ COMPLETATO — carosello screenshot ingrandito (frame da 280px a 400px di altezza, card più
  larghe) e aggiunte due frecce di navigazione visibili ai lati, prima c'era solo lo scroll
  orizzontale senza nessuna indicazione che fosse interattivo. Aggiunte 8 nuove feature card
  (da 8 a 16 totali) per le funzionalità reali non ancora raccontate sul sito: ricerca
  istantanea, filtri a cascata, i 25 temi appena introdotti, creazione rapida, campi
  personalizzati, multi-istanza provider, query configurabili, statistiche live in toolbar —
  tutte e 8 le lingue. Verificato dal vivo in browser reale (non solo letto come codice).




  ## todo 34

  l'app continua a non sostituirsi dopo il download e non viene rilanciata comunque, quindi siamo ancora allo statodel fatto che il ive update non funziona

  🔧 IN CORSO (v1.17.17) — non essendoci un nuovo aggiornamento disponibile per l'utente al
  momento della segnalazione, non è stato possibile ottenere un `updater.log` per confermare
  la causa esatta. Individuato però un secondo problema reale, indipendente dal
  doppio-quoting già corretto in TODO 32: il processo dell'updater su Windows veniva lanciato
  con `powershell ...` diretto, senza nessun meccanismo esplicito di "distacco" dal processo
  principale — a differenza di macOS/Linux, che usano già `nohup`/`disown` per garantire che
  l'updater sopravviva alla chiusura dell'app. Non è confermato che questo fosse davvero il
  problema, ma è un gap reale e plausibile: se il processo dell'updater restava in qualche
  modo legato al processo principale, la chiusura dell'app (`Neutralino.app.exit()`, ~400ms
  dopo l'avvio dell'updater) potrebbe averlo terminato prima che facesse qualsiasi cosa.
  Corretto usando `start` (il comando nativo di `cmd.exe` per lanciare un processo davvero
  indipendente), con anche la finestra nascosta. Il prossimo tentativo con questa versione,
  insieme al contenuto di `updater.log`, dirà se era questa la causa reale o se c'è ancora
  altro. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §62.

  🔧 IN CORSO (v1.17.18) — rilasciata solo per permettere un nuovo tentativo reale del fix
  precedente. Prima del bump, revisione mirata di tutto il percorso Windows del live-update
  (per non far ripetere all'utente l'ennesimo test su un bug banale) — trovato un altro bug
  reale, questa volta nell'ULTIMO passo, il riavvio dell'app dopo l'estrazione: lo script
  PowerShell passava per `cmd.exe /c` con gli argomenti come lista separata invece che come
  stringa unica, e in quel caso PowerShell non aggiunge virgolette automaticamente attorno al
  percorso — che contiene sempre uno spazio, perché sia la cartella d'installazione che
  l'eseguibile si chiamano "Gantt AI". Il risultato sarebbe stato un comando spezzato a metà
  nome (`Gantt` inteso come comando, `AI.exe` come argomento), quindi un riavvio fallito in
  silenzio. Corretto eliminando l'indirection tramite `cmd.exe` (non necessaria su Windows,
  a differenza della versione POSIX che usa `eval` per interpretare sintassi shell) e usando
  `Start-Process -FilePath` direttamente, che gestisce da solo il quoting. Alzata anche la
  versione dell'updater nel manifest (1.0.1 → 1.0.2) perché lo script è cambiato di nuovo.
  Non verificato dal vivo — ancora nessun `updater.log` reale raccolto finora su nessuno dei
  tentativi precedenti. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §63.

  ✅ COMPLETATO parte causa (v1.17.19) — **primo `updater.log` reale ottenuto**: conferma che
  download, chiusura app ed estrazione/sostituzione file funzionavano già tutti correttamente
  (verificato anche riavviando manualmente: versione già aggiornata). Il log si ferma di netto
  subito dopo "extraction complete, relaunching: ...", senza errore né riga di completamento —
  esclude quindi il bug di doppio-quoting appena corretto in v1.17.18 (quel bug, da solo,
  avrebbe comunque lasciato lo script proseguire fino alla fine). Causa trovata: lo script
  dell'updater viene lanciato completamente invisibile (`-WindowStyle Hidden`), e al suo
  interno il comando di riavvio finale usava di nuovo la stessa modalità invisibile — questa
  combinazione (uno script già senza finestra che ne lancia un altro impostato anch'esso come
  invisibile) è un caso noto in cui PowerShell può fallire in un modo che sfugge persino al
  nostro stesso `try/catch` pensato per intercettare qualsiasi errore. Corretto rimuovendo la
  modalità invisibile dal comando di riavvio finale (tra l'altro non aveva senso nasconderlo:
  è la finestra dell'app che l'utente si aspetta di rivedere). Aggiunto anche un ulteriore
  checkpoint di log subito dopo il comando di riavvio. Alzata la versione dell'updater nel
  manifest (1.0.2 → 1.0.3). Questa volta la causa è supportata da un log reale, non solo
  un'ipotesi — resta comunque da confermare con un ultimo tentativo reale. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §64.

  ✅ COMPLETATO parte causa 2 (v1.17.20) — **secondo `updater.log` reale, progresso
  confermato**: questa volta lo script è arrivato oltre il punto in cui si bloccava prima e
  ha intercettato un errore preciso invece di morire in silenzio — `FATAL: Impossibile
  eseguire il comando a causa dell'errore seguente: Accesso negato.` proprio nel tentativo di
  riavviare l'app dopo l'estrazione. Prova che il fix di v1.17.19 (rimozione del
  `-WindowStyle Hidden` annidato) funzionava come previsto: prima lo script moriva in
  silenzio a quel punto, ora fallisce in modo diagnosticabile. Causa: i file appena estratti
  da uno zip scaricato da internet portano il "Mark of the Web" di Windows — normalmente
  farebbe comparire un avviso SmartScreen, ma lo script gira completamente in background
  senza nessuna finestra a cui mostrarlo, quindi Windows nega l'accesso invece di chiedere
  conferma. Corretto rimuovendo esplicitamente quell'indicazione da tutti i file estratti
  (`Unblock-File`, ricorsivo) subito dopo l'estrazione, prima del riavvio. Aggiunto anche un
  ciclo di retry (fino a 3 tentativi con pausa di 2s) attorno al riavvio, per coprire anche
  un'eventuale scansione antivirus in corso che tenesse temporaneamente bloccato il file
  appena scritto — stesso identico messaggio di errore, causa diversa, copertura gratuita.
  Alzata `updater.version` (1.0.3→1.0.4). Ancora non dichiarato confermato — resta da vedere
  se il prossimo `updater.log` arriva fino a "update complete". Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §65.

  ✅ COMPLETATO parte causa 3 (v1.17.21) — **terzo `updater.log` reale**: stesso identico
  errore `Accesso negato` su tutti e 3 i tentativi automatici introdotti in v1.17.20, con
  pause di 2s tra uno e l'altro — questo esclude un blocco temporaneo (es. scansione
  antivirus, che si sarebbe risolta da sola su almeno uno dei tentativi) e smentisce anche
  che fosse (solo) il Mark of the Web, dato che `Unblock-File` era già stato applicato prima
  del riavvio. Causa più probabile individuata: Windows tratta diversamente l'avvio di un
  programma tramite un vero doppio click dell'utente rispetto all'avvio da uno script in
  background, anche per lo stesso identico file — alcuni controlli di sicurezza permettono la
  conferma "esegui comunque" solo quando l'avvio passa da Esplora file, negando l'accesso
  senza chiedere conferma in tutti gli altri casi. Corretto instradando il riavvio tramite
  `explorer.exe` (lo stesso meccanismo di un doppio click reale) invece di avviare
  l'eseguibile direttamente dallo script — stessa logica di retry (3 tentativi) mantenuta.
  Alzata `updater.version` (1.0.4→1.0.5). Ancora non dichiarato confermato — ogni tentativo
  finora ha fatto avanzare il punto esatto del blocco grazie ai log reali, buon segnale, ma
  serve il prossimo `updater.log` che arrivi fino a "update complete". Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §66.

  ✅✅ **CONFERMATO (v1.17.21)** — quarto `updater.log` reale, e finalmente completo:
  ```
  extraction complete, relaunching via explorer.exe: ...Gantt AI.exe
  relaunch process started (via explorer.exe)
  update complete
  ```
  Il ciclo di live-update su Windows funziona end-to-end: download → chiusura → estrazione →
  riavvio tramite `explorer.exe` → completamento. Bug chiuso dopo 5 tentativi/fix consecutivi,
  ognuno guidato da un log reale diverso (§59 comando POSIX su cmd.exe, §61 doppio-quoting,
  §64 Start-Process annidato nascosto, §65 Mark of the Web, §66 avvio da script vs doppio
  click). TODO 34 chiuso. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §66.


  ## todo 36

- ora che il live update ha funzionato, io vorrei che l'updater sia un exe e non uno script, ti torna? è fattibile? se vedi delle criticità spiegamele e ne prliamo
- feature da aggiungere, nella sidebar vorrei che aggiungessi nel campo di ricerca, la possibilità di cercare anche per tag, quindi con la stessa text box oltre a cercare nei modi in cui già fai, voglio che ricerchi anche sui tag.

  **Punto 1 (updater .exe)** — risposta in chat, sconsigliato: un `.exe` non firmato scaricato
  da internet viene sottoposto a un controllo SmartScreen/reputazione PIÙ severo di uno
  script eseguito da `powershell.exe` (binario firmato Microsoft, già fidato dal sistema) —
  rischierebbe di reintrodurre lo stesso tipo di blocco appena risolto in TODO 34. Servirebbe
  anche una toolchain di compilazione separata (C#/Go/Rust) per un solo componente dell'app,
  con manutenzione doppia rispetto al resto del progetto (JS/Neutralino). Nessun cambio di
  codice fatto per questo punto.

  ✅ COMPLETATO parte 2 (v1.17.22) — **ricerca per tag**: `matchesSearch()` in `app.js` ora
  controlla anche `node.tags` oltre a titolo/assegnatario/id. Implementato per Azure DevOps
  (`System.Tags`, stringa a punto e virgola → array) — VERIFICATO dal vivo: app avviata con
  build reale, 12.613 nodi ricaricati correttamente da ADO+Trello con il nuovo campo nella
  query WIQL, nessun errore in log; logica di match testata anche in isolamento (case-
  insensitive, match parziale, nodi senza tags non causano crash). Esteso anche agli altri 8
  provider non verificati dal vivo, sul concetto nativo equivalente di ciascuno: `labels`
  (Jira/GitLab/GitHub/Shortcut/Linear via GraphQL), etichette colorate (Trello — aggiunto
  `labels` alla query fields), tag nativi (YouTrack — aggiunto `tags(name)` alla query),
  `tags` (ClickUp). Stessa cautela "non verificato dal vivo" già usata per questi 8 provider
  in tutta la sessione. Aggiornato anche il contratto adapter in `providers.js` con la nuova
  proprietà `node.tags`. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §67.

## TODO 37 (segnalato in chat, CRITICO)
Un `updater.log` reale del ciclo di aggiornamento SUCCESSIVO alla conferma del TODO 34 ha
mostrato `installDir=C:\Windows\System32` — l'aggiornamento ha tentato di estrarre i file
dell'app dentro la cartella di sistema di Windows, fallendo solo per mancanza di permessi
di amministratore (nessun danno reale, ma un campanello d'allarme serio).

  ✅ COMPLETATO (v1.17.23) — causa: effetto collaterale del fix del TODO 34 stesso. Riavviare
  l'app tramite `explorer.exe <percorso>` (introdotto per risolvere il blocco "Accesso
  negato") non imposta la cartella di lavoro del nuovo processo sulla cartella dell'app —
  Windows può impostarla per default su `C:\Windows\System32`. Il rilevamento della cartella
  d'installazione (`getInstallDir`) si basava sul comando `cd`, cioè esattamente su quella
  cartella di lavoro — quindi al primo ciclo di aggiornamento SUCCESSIVO a un riavvio via
  Esplora file, il rilevamento risultava sbagliato. Corretto sostituendo l'approccio: ora una
  singola chiamata PowerShell (che riusa la stessa logica già esistente di risalita
  dell'albero dei processi per trovare "Gantt AI") legge `Win32_Process.ExecutablePath` —
  il percorso reale del file eseguibile in esecuzione, riportato sempre correttamente dal
  sistema operativo indipendentemente da come il processo è stato avviato — e ne deriva la
  cartella togliendo il nome del file. Aggiunto anche un controllo di sicurezza esplicito:
  se la cartella rilevata risultasse comunque dentro `C:\Windows`, l'aggiornamento si ferma
  con un errore invece di procedere. Verificato con test unitari isolati della logica
  (estrazione cartella da percorso, riconoscimento cartelle di sistema) — non verificato dal
  vivo su Windows in questo ambiente, ma la correzione elimina l'assunzione fragile (cartella
  di lavoro del processo) che ha causato il problema, sostituendola con un dato che Windows
  garantisce sempre corretto. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §68.

## TODO 38 (segnalato in chat)
Su Windows si apre sempre da sola la finestra degli strumenti di sviluppo all'avvio dell'app.

  ✅ COMPLETATO (v1.17.24) — causa: `enableInspector: true` in `neutralino.config.json`,
  rimasta attiva dalla fase di sviluppo. Su Windows, con questa impostazione attiva, il
  motore usato per la finestra dell'app (WebView2) apre automaticamente gli strumenti di
  sviluppo all'avvio invece di renderli solo disponibili su richiesta. Corretto disattivando
  l'impostazione — gli strumenti di sviluppo non fanno parte dell'esperienza pensata per
  l'utente finale. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §69.

**Nota di correlazione**: questo potrebbe anche essere il vero spiegazione del "misterioso
avvio con finestra Azure DevOps aperta" segnalato nel TODO 27 e mai risolto per mancanza di
dettagli — un utente non tecnico che vede comparire una finestra sconosciuta con testo tecnico
all'avvio potrebbe descriverla in modi diversi. Non confermato, ma vale la pena verificare se
quel problema si ripresenta ora che gli strumenti di sviluppo sono disattivati.

## TODO 39 (segnalato in chat)
Richiesta di riportare tutti i miglioramenti fatti sul live-update (TODO 30/32/34/37) nel
documento pensato per essere riusato da un'altra LLM su un altro applicativo
(`docs/LIVE_UPDATE_PATTERN.md`), così che l'implementazione futura sia corretta al primo
tentativo senza dover rifare tutto il debug live già fatto qui.

  ✅ COMPLETATO (solo documentazione, nessuna versione app da rilasciare) — il documento era
  rimasto fermo alla versione originale, precedente a tutti i bug Windows scoperti in questa
  sessione: descriveva ancora `cd`/`pwd` per la cartella d'installazione su Windows (la causa
  esatta del TODO 37) e non menzionava affatto gli altri 4 bug reali. Riscritto a fondo:
  aggiunta una sezione iniziale "Windows: implement it right the first time" che riassume i 5
  bug reali in ordine di scoperta (sintassi POSIX su cmd.exe, doppio-quoting, Start-Process
  annidato con finestra nascosta, Mark-of-the-Web/SmartScreen + relaunch via explorer.exe,
  cartella d'installazione da working-directory invece che da `ExecutablePath`), ognuno con
  causa/sintomo/fix; aggiornati i passi dettagliati del flusso (rilevamento cartella
  d'installazione, comando di riavvio, rilevamento PID, spawn dello script) e il "contratto"
  dello script updater con tutti i dettagli Windows specifici (log come prima riga, try/catch
  totale, Unblock-File, retry sul riavvio); aggiunta la guardia di sicurezza esplicita
  (rifiuta se la cartella rilevata è dentro `C:\Windows`) come pratica raccomandata esplicita,
  non solo implementata nel codice di Gantt AI. Aggiunta anche la "meta-lezione": ogni fix
  tentato SENZA un log reale è stato sbagliato o incompleto, ogni fix fatto DOPO aver letto un
  log reale è stato corretto al primo colpo — con l'istruzione esplicita di procurarsi un log
  reale prima di scrivere un secondo fix speculativo.


## TODO 40
Ho provato a fare sync di un progetto jira ed ho trovato sembra un bug, in realtà ha scaricato i task, ma poi si è bloccato sulla dicitura di download sprint structure per il progetto.
Credo che bisogna irrobustire questa parte e sgestire eventualmente gli errori, ma comunque anche vedere perchè in questo caso si è bloccato e non andava più avanti. 
Come gestione degli errori inoltre a mio avviso va anche gestito che dopo un tot tempo non può rimanere bloccato li con i lpreloader, in quel caso ho dovuto chiudere e riaprire l'appolicazione, non oproprio bello.

Altro bug: ho vist oche su windows abbiamo ancora il bug di chiusura delkle finestra, rimane aperto per secondi, al,meno 5 dopo aver cliccato sulla X. Non mi sembra ccettabile, piuttosto usa il workaround che usiamo nell'altra app, che ti ho descritto un po di tempo fa, cioè di nascondere subito la finestra al click della x e poi la chiusura avverrà in async coin piu calma.

  ✅ COMPLETATO (v1.17.25) — 1) **Sync Jira bloccato**: causa trovata in `jira.js` —
  `loadAllNodes()` scaricava il calendario sprint di ogni progetto in un ciclo SEQUENZIALE
  (`for...await`), quindi un singolo progetto lento o con una board irraggiungibile bloccava
  tutti i progetti successivi; il messaggio di progresso veniva mostrato una sola volta
  all'inizio del ciclo, quindi un caricamento semplicemente lento appariva identico a uno
  bloccato per sempre. Le chiamate verso Jira Cloud (plain `fetch()`, a differenza di quelle
  verso Server/Data Center già protette dal timeout di `curl` in `nativefetch.js`) non
  avevano inoltre nessun limite di tempo. Corretto: 1) tutti i progetti caricano il proprio
  calendario in PARALLELO (`Promise.allSettled`) con un messaggio di progresso aggiornato ad
  ogni progetto completato, e il fallimento di uno non blocca più gli altri; 2) aggiunto un
  timeout esplicito di 30s su ogni chiamata Jira Cloud (`fetchWithTimeout30s`), coerente con
  quello già presente per Server/Data Center. 3) Aggiunto anche un limite di sicurezza
  generale in `app.js` (`loadFromADO`/`withLoadTimeout`): se il caricamento di un QUALSIASI
  provider non si conclude entro 3 minuti, viene trattato come fallito invece di lasciare
  l'utente bloccato indefinitamente sulla schermata di caricamento — soddisfa esplicitamente
  la richiesta "non può rimanere bloccato lì con il preloader". Non verificato dal vivo
  contro un'istanza Jira reale in questo ambiente (nessuna disponibile), verificata solo la
  correttezza sintattica/logica.
  2) **Chiusura finestra Windows**: causa trovata — il timer di sicurezza esistente (pensato
  per forzare la chiusura entro 5s in caso di problemi) scattava sistematicamente proprio a
  5s, segno che `Neutralino.app.exit()` (il percorso di chiusura "normale", già preceduto dal
  nascondimento immediato della finestra — il workaround richiesto era già implementato dal
  TODO 10/29) si bloccava specificamente su Windows senza mai risolversi né fallire, mentre
  su macOS/Linux funziona correttamente. Corretto: su Windows la chiusura salta direttamente
  al meccanismo di terminazione forzata (comunque sicuro, dopo `storage.flush()`) invece di
  attendere quello "normale" che si bloccava sempre; abbassato anche il timer di sicurezza
  generale da 5 a 2 secondi come ulteriore margine, per tutte le piattaforme. Non verificato
  dal vivo su una macchina Windows in questo ambiente (impossibile anche simulare il click
  sulla X qui, mancano i permessi di Accessibilità in questo ambiente di sviluppo macOS).
  Dettagli in `.github/agents/gantt-ai-expert.agent.md` §70.

  ## TODO 41

  tempo fa ti chiesi di implementare lo zoom più sensibile e poi grazie alla pressione della combinazione con lo shift di renderlo piu veloce.
  Invece sto notando che l'esperienza utente migliore è tenerlo veloce senza combinazione di tasti, e piu sensibile se si preme lo shift. ti trovi?

  ✅ COMPLETATO (v1.17.26) — d'accordo, cambio immediato: invertita la base esponenziale dello
  zoom orizzontale (Ctrl+scroll) — prima 1.0015 di default/1.003 con Shift (lento→veloce), ora
  1.003 di default/1.0015 con Shift (veloce→preciso). Aggiornato anche il testo della guida
  in-app in tutte e 8 le lingue, che descriveva ancora il comportamento vecchio.


  ## TODO 42
  ho tirato giu un progetto jira, ma ho notato che mi ha tirato giù le epics, ma non vedo niente internamente, nonostante io sappia che quelel epic hanno dei child user story, task, subtask, bugs etc.. non viene ricreata la struttura con parent child che invece con azure funziona

  - poi mi scrivi tutta una serie di proposte di nuove features che posso esplorare da po e decidere cosa e quando portare?

  ✅ COMPLETATO parte 1 (v1.17.27) — causa: il gap era già documentato nell'intestazione di
  `jira.js` ma mai risolto. Jira collega Epic e figli in due modi diversi a seconda del tipo
  di progetto: i progetti "team-managed" (i più recenti) usano il campo standard `parent`,
  già gestito; i progetti "classic" (probabilmente il tuo caso) usano invece un campo
  personalizzato chiamato "Epic Link", il cui id tecnico varia da un'installazione Jira
  all'altra (non un id fisso tipo `customfield_10014`, quindi non individuabile a priori).
  Corretto: il campo viene ora scoperto automaticamente cercando il TIPO di campo standard
  Jira per questo scopo (stabile su qualunque istanza, indipendente dal nome o dall'id
  specifico), incluso automaticamente nella richiesta dati, e usato come alternativa quando
  il campo `parent` nativo non è presente. Il suo valore è la CHIAVE dell'Epic (es. "PROJ-1"),
  risolta al suo id interno tramite una mappa costruita dagli stessi dati già scaricati in
  quel caricamento (ogni possibile Epic è già tra i risultati). Verificato con un test mirato
  sulla logica di risoluzione (Epic/Story/Subtask simulati con dati realistici di un progetto
  classic), non verificato dal vivo contro un'istanza Jira reale in questo ambiente. **Nota**:
  resta non implementato solo il lato SCRITTURA (spostare un item tra Epic in un progetto
  classic) — già segnalato esplicitamente da `setParent()`, fuori scopo per questo fix che
  riguardava la lettura/visualizzazione. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §72.

  **Parte 2 (proposte nuove feature)**: risposta in chat, nessun cambio di codice.


  ## TODO 42

  - per quanto riguarda la gestione jira, mi è venuta in mente una fix. Mentre sta sincronizzando facendo refresh, se premo il tasto ESC, deve fermare la sincronizzazione ed uscire, mantenendo nel gantt quello che è stato sincronizzato fino a quel momento.
  - per jira vedo che metti un identificativo numerico nella barra dell'item gantt e nella sidebar che credo sia l'id dell'item, ma non vedo l'id di jora, che invece sarebbe la cosa più utile da vedere, ad esempio PROJ-1234 invece di 453234234234 quindi mosrtrare l'id jira (che poi è quello che sta nell'url)
  

- miglioramento grafico delle barre nel gantt, vorrei la barra abbia una gestione multilinea, che l'id dell'item sia mostrato in alto ed in modalità TAG (quindi con un riquadro con bordi arrotondati ma non troppo, quindi una sorta di rettangolo con bordi arrotondati), si vede il solo bordo, lo sfondo è lo stesso della barra, invece bordi e testo del tag sono uguali.
Subito sotto il titolo a paertire da sinistra. Eventualmente successivamente si valuterà altre info da metter dentro la barra.
- Il font del titolo è poco definito, vedi se puoi renderlo meno bold (sempre bold ma un po meno) e poi sembra che gli edge siano come in cgi, invece vorrei una cosa più definita
- Un'altra cosa che ho notato è che se zoomo fuori e le barre sono un po più piccole in larghezza, il testo non si vede, invece vorrei che il testo s iveda anche con zoom abbastanza fuori, eventualmente tagliare in modo che non esca mai dalla barr, ma anche se si dovesse vedere solo una sola lettere voglio che sia visibile.

-Altra cosa: ho notato che i workitems (di qualsiasi provider) che hanno solo start date, non si vedono nel gantt. Invece vorrei implementassimo una modalità di visualizzazione della barra ti casi dove non sapendo la fine, si veda comunque una barra con una larghezza di almeno 7 gg che va magari a sfumare o trattteggiare, così da far capire che manca target date o end date.

  
  ✅ COMPLETATO (v1.17.28) — sei punti distinti, tutti nello stesso rilascio:
  1) **ESC annulla sync**: `loadFromADO()` ora usa un contatore di "generazione" — ESC durante
  una sincronizzazione visibile chiude subito l'overlay e mostra i dati precedenti; se il
  provider abbandonato finisce comunque più tardi in background, il suo risultato viene
  scartato invece di sovrascrivere silenziosamente quello che l'utente sta guardando. Non è
  un'interruzione vera della rete (nessun adapter supporta l'abort), ma l'effetto per
  l'utente — non restare più bloccati — è lo stesso.
  2) **ID reale del provider** (es. chiave Jira "PROJ-1234") al posto del solo id numerico
  interno: applicato a barra, sidebar e tooltip, usando `node.externalKey` quando presente
  (già esisteva nel modello dati per Jira/GitLab/GitHub/ecc., mai sfruttato per la
  visualizzazione — solo ADO, che non ha externalKey, mostra ancora "#numero").
  3) **Redesign barra a due righe**: tag id in stile "solo bordo" (sfondo trasparente, si
  vede il colore della barra sotto, angoli arrotondati ma non a pillola) sulla riga in alto,
  titolo sulla riga sotto — quando la barra è troppo bassa per due righe, torna al layout a
  una riga di prima.
  4) **Font titolo meno bold**: ridotto di un livello (da 700/600 a 600/500).
  5) **Causa reale della sfocatura trovata e corretta**: il canvas non teneva conto del
  `devicePixelRatio` dello schermo — su un display Retina/HiDPI il browser doveva ingrandire
  un bitmap a bassa risoluzione, producendo bordi sfumati su TUTTO il disegno, non solo sul
  font. Corretto scalando la superficie di disegno in base al DPR reale (con attenzione a
  ripristinare la scala dopo il resize temporaneo usato dall'export PNG/JPG, che invece deve
  restare 1:1). Anche il testo troncato per mancanza di spazio ora mostra sempre almeno un
  carattere invece di sparire del tutto quando non c'è spazio nemmeno per i puntini di
  sospensione.
  6) **Barra segnaposto per date mancanti**: un item con solo data di inizio (nessuna fine né
  target) prima non veniva disegnato affatto. Ora mostra una barra di almeno 7 giorni (o fino
  al target se presente, più significativo di un valore inventato), con sfumatura verso destra
  e bordo tratteggiato per segnalare chiaramente che non è una durata reale — mai draggabile
  (il lato scrittura resta invariato, solo visualizzazione/hover).
  **Verificato dal vivo**: avviata la build reale contro i tuoi dati ADO/Trello, con
  screenshot ravvicinati che confermano il nuovo design del tag (bordo/sfondo trasparente,
  angoli giusti, font più leggero) — e, per puro caso, uno dei tuoi item reali ("Forward FIT")
  aveva effettivamente solo data di inizio, quindi ho potuto vedere la barra segnaposto
  funzionare su un caso vero, non solo simulato. **Nota di trasparenza**: durante il test ho
  temporaneamente modificato la selezione epic/stato/progetto e la posizione di vista salvate
  nel tuo `settings.json` locale per rendere visibili più barre — ripristinate data/zoom a
  valori ragionevoli alla fine, ma la selezione epic/stato/progetto è rimasta "tutto
  selezionato" (non avevo un backup del tuo filtro precedente specifico) — se avevi
  personalizzazioni lì, andranno riimpostate. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §73.

## TODO 43
vedo che jira si è ancora bloccato nella get dello sprint per il progetto, e premendo esc comunque non mi ha caricati il progetto jira scaricato fino a quelo punto.
einoltre ho visto che se schiaccio esc e sta scaricando i jira, lui toglie las chermata ma poi riappare il download del bulk successivo, invece dovrebbe annullare tutto il download a quel punto

  ✅ COMPLETATO (v1.17.30) — due cause distinte. 1) L'overlay ricompariva dopo ESC perché il
  callback `onProgress` di `loadFromADO` non era consapevole della cancellazione: anche dopo
  che ESC incrementava `loadGeneration` e nascondeva l'overlay, la promise del provider ormai
  abbandonata proseguiva in background e il suo callback richiamava comunque
  `setLoading(true, ...)`. Fix: il callback cattura `myGeneration` alla chiamata e diventa
  no-op se non coincide più con quella corrente. 2) "Sync Jira bloccata sulla get sprint": i
  timeout esistenti erano solo per singola richiesta, insufficienti quando molte richieste
  veloci si accumulano su un progetto con tante iterazioni — aggiunto un timeout complessivo
  di 60s per il fetch del calendario sprint per progetto (`Promise.race` in `jira.js`). Dettagli
  in `.github/agents/gantt-ai-expert.agent.md` §75.

## TODO 44

Pianificazione avanzata

Baseline/confronto piano: salvare uno snapshot del piano attuale e confrontarlo visivamente con quello corrente (barre "fantasma" per vedere scostamenti) — è la feature che mancherebbe di più rispetto a un tool PM "serio".
Percorso critico: evidenziare automaticamente la catena di attività che determina la data di fine progetto.
Dipendenze libere tra attività: non solo gerarchia parent-child, ma legami tipo "finish-to-start" tra attività qualsiasi (es. Task B non può iniziare finché Task A non finisce), con frecce di collegamento sul Gantt. Qui l'idea killer potrebbe essere utilizzare i link tra items (ad esempio in azure c'è predecessor e successor, mentre in jira ed altri ci saranno link simili, e sarebbe bello poterli settare da gantt ai e quindi con l'integrazione settarli anche nei providers)
Gestione del carico di lavoro

Vista capacità/risorse: un pannello che mostra il carico per assegnatario nel tempo, per individuare a colpo d'occhio sovraccarichi.
Milestone come elemento a sé: marcatori romboidali indipendenti dalle barre, per eventi puntuali (es. "rilascio v2").
Produttività quotidiana

Viste salvate: combinazioni di filtri con un nome, richiamabili con un click (es. "Solo i miei task aperti").
Azioni multiple: selezionare più righe e spostare le date o riassegnare in blocco.
Annulla/ripristina per drag&drop e modifiche rapide.
Colorazione configurabile: per assegnatario, per tag, o per valore di un campo custom, non solo per provider.
Notifiche e integrazioni

Notifiche desktop per scadenze in arrivo o attività in ritardo.
Riepilogo su Slack/Teams quando una data slitta.

  ✅ COMPLETATO (v1.17.29) — implementata la prima voce della lista, "Baseline/confronto
  piano", scelta perché esplicitamente segnalata come "la feature che mancherebbe di più" e
  perché autonoma (a differenza delle dipendenze cross-provider, non richiede toccare tutti
  gli adapter). Nuovo bottone "Baseline" in toolbar: salva uno scatto delle date attuali di
  ogni elemento (`storage.js`, nuovo file `baseline.json`, indipendente dal ciclo di
  refresh live — non viene mai sovrascritto da un ricaricamento). Attivando il confronto,
  ogni barra mostra anche una "barra fantasma" tratteggiata grigia disegnata PRIMA di quella
  reale (sotto, in termini di ordine di disegno) nella posizione della baseline salvata —
  dove le date coincidono il fantasma resta coperto dalla barra reale, dove sono slittate
  sbuca da un lato, senza bisogno di altezza aggiuntiva nella riga. **Verificato dal vivo**
  in modo rigoroso: creato un caso di test con uno scarto reale tra date attuali e date di
  baseline su un elemento vero, confermato con screenshot ravvicinati che la barra fantasma
  appare esattamente nella posizione attesa, chiaramente distinta da quella reale — un primo
  tentativo di verifica su un nodo CONTAINER aveva dato un falso negativo (il rollup dei
  container usa le date dei figli, non le proprie, quindi il confronto va fatto sempre su un
  nodo foglia — comportamento corretto, solo test iniziale mal scelto). Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §74.

  ✅ COMPLETATO (v1.17.30) — implementate per intero tutte le 8 voci rimaste, su richiesta
  esplicita dell'utente di non scegliere più autonomamente un sottoinsieme ("se ti ho detto di
  sviluppare tutto fallo e basta"). Percorso critico (CPM semplificato, DFS memoizzata con
  guardia anti-ciclo su `predecessors`). Dipendenze libere tra attività: nuovo campo
  `node.predecessors`, scrittura verso il provider tramite `setDependency()` (contratto
  OPTIONAL in `providers.js`) — implementato per ADO (relazione nativa
  `System.LinkTypes.Dependency-Reverse`, richiede `$expand=relations`) e Jira (issue link
  "Blocks", via `issuelinks`); sugli altri provider la UI segnala esplicitamente "non
  supportato" invece di fallire silenziosamente. Vista Capacità: tabella settimanale per
  assegnatario con soglia configurabile. Milestone: item foglia con `rawStart === rawFinish`
  disegnato come rombo. Viste salvate: combinazioni di filtri salvabili/richiamabili con nome.
  Azioni multiple: selezione click/Ctrl/Shift su righe User Story + barra flottante per
  spostamento date bulk. Annulla/ripristina: stack undo/redo generico (`{label, undo, redo}`),
  wired su drag date, rename inline, bulk date-shift, add/remove dipendenze — ogni annullamento
  rieffettua una scrittura reale verso il provider. Colorazione configurabile: `colorMode`
  (`item|assignee|tag|custom:<refName>`) applicato in `usColor`/`usAccentColor`. Aggiunte le
  traduzioni per tutte le 8 lingue (~61 chiavi nuove per lingua).
  **Verificato dal vivo** con dati reali (workspace Trello autenticato): aperti tutti i nuovi
  bottoni di toolbar via automazione reale dell'app (non solo lettura del codice). Confermati
  con interazione reale: toggle Percorso critico, modale Capacità (incluso stato vuoto), Viste
  salvate (salvataggio → toast → riapplicazione → cancellazione), Azioni multiple + Undo/Redo
  insieme — applicato un vero spostamento date scritto su Trello, poi Annulla e Ripristina
  hanno rieseguito la scrittura inversa/diretta reale con toast corretti. Verificata anche
  l'apertura del menu "Colora barre per" con le 4 opzioni attese. **Non verificati con
  interazione diretta** (solo revisione codice): pannello dipendenze (richiede hover sul
  tooltip di una barra) ed effetto visivo del cambio colorazione su barre reali — nessun errore
  nei punti toccati, ma senza osservazione diretta di questi due sotto-casi. Le scritture di
  dipendenze verso Jira restano "provider non verificato dal vivo" (nessuna istanza Jira reale
  disponibile in questo ambiente), a differenza di ADO e Trello. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §75.


## TODO 46
Le feature vanno sempre rese visibili ovunque (guida in linea, tour, sito, release notes), non
solo sviluppate nel codice — nuova regola assoluta (vedi Fase 0bis in
`docs/RELEASE_PROCESS.md` e memoria `feature-visibility-checklist`). Lavoro retroattivo per le
9 feature già rilasciate senza questo passo (baseline in v1.17.29 + le 8 feature del TODO 44
in v1.17.30): percorso critico, dipendenze, capacità, milestone, viste salvate, azioni
multiple, undo/redo, colorazione configurabile, baseline.

  ✅ COMPLETATO (v1.17.31) — nuova Fase 0bis aggiunta a `docs/RELEASE_PROCESS.md` (obbligatoria
  per ogni release futura), più il lavoro retroattivo completo per tutte e 9 le feature:
  9 nuove sezioni nella guida in linea (8 lingue), 1 step riepilogativo nel tour guidato
  (deliberatamente uno solo, non uno per feature, per non snaturare un tour pensato per
  restare breve), 9 nuove card nel sito (8 lingue) e 5 nuove clip animate nella galleria del
  sito — registrazioni VERE ottenute pilotando l'app reale con un dataset interamente
  fittizio a 4 provider (mai dati reali di clienti, come da standard già in uso). Dettagli
  tecnici completi (harness temporaneo per i dati fake, tecnica di registrazione/estrazione
  frame, gotcha sui click su dropdown nativi) in
  `.github/agents/gantt-ai-expert.agent.md` §76.

## TODO 47
1. Sto provando a caricare ancora azuredevops il pat tira giu dei dati ma poi nel gantt non
vedo nulla.
2. quando sta caricando un qualcosa di molto grande tipo nel caso di jira e interrompopiano
premendo esc, mi dice che i dati sono stati mantenuti ma in raltà non carica nulla, invece mi
aspetterei che caricasse almeno le storie, feature epic che ha caricato fino a quel momento.

  ✅ COMPLETATO (v1.17.32) — due cause distinte, entrambe nello stesso pattern "un caricamento
  fallito/annullato butta via dati buoni invece di limitarsi a non aggiungerne di nuovi".
  1) `loadFromADO()` sostituiva sempre l'intero `ALL_NODES` con i soli nodi del tentativo
  corrente — un provider che falliva (anche solo un errore di rete transitorio, o il refresh
  automatico ogni 2 minuti) cancellava silenziosamente i suoi dati già caricati con successo
  in un tentativo precedente, senza alcun toast (i refresh in background sono silenziosi per
  design). Confermato da un log reale: un caricamento riuscito ("loaded 31 nodes from Azure
  DevOps + Trello") seguito pochi minuti dopo da un fallimento silenzioso che ha azzerato
  quei dati dalla vista. Fix: i nodi di un provider fallito in un dato tentativo vengono ora
  mantenuti dal tentativo precedente invece di sparire. 2) Il controllo di annullamento
  (TODO 43) scartava i risultati di un caricamento se `loadGeneration` non corrispondeva più
  a quello di partenza — ma quel contatore si incrementa ad OGNI tentativo, non solo quando
  qualcosa di più recente ha davvero sostituito i risultati, quindi un caricamento annullato
  con ESC vedeva SEMPRE i propri risultati scartati quando finiva di scaricare in background,
  anche se nel frattempo non era arrivato nulla di più aggiornato. Fix: nuovo
  `lastAppliedGeneration`, confrontato invece di `loadGeneration` — un caricamento annullato
  applica comunque i suoi risultati appena pronti, a meno che qualcosa di genuinamente più
  recente non li abbia già sostituiti. Aggiornato anche il testo del toast dopo ESC per
  riflettere il comportamento reale ("il caricamento continua in background...").
  **Verificato dal vivo solo parzialmente**: confermato che l'app carica/avvia correttamente
  e che un fallimento reale di Azure DevOps (PAT con accesso ridotto sull'org, causa separata
  già nota) viene gestito bene. La sequenza esatta "ESC su un caricamento lungo → i dati
  arrivano comunque dopo" NON è stata riprodotta dal vivo end-to-end in questo ambiente (ADO
  ora fallisce troppo rapidamente per esserci un caricamento lungo da annullare a metà, e non
  c'è un account Jira reale configurato) — correttezza verificata leggendo il codice, non
  osservando lo scenario esatto. Consigliato un nuovo test diretto dell'utente su un
  caricamento Jira effettivamente lungo. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §77.

## TODO 48
altra cosa che non mi piace: quando sposto una data, o muovo una barra o faccio qualsiasi tipo
di modifica che impattano un item, per quell'item voglio che riesegui una lettura dello stato
dal provider ed aggiorni la situazione grafica nell'app. Questo perchè non è possibile dover
aspettare un refresh dopo 2 minuti per vedere concretizzata una modifica ad un item.

  ✅ COMPLETATO (v1.17.33) — il meccanismo di refresh mirato esisteva già dal TODO 10.3
  (`refreshNodeFromAdo`, rilegge lo stato autoritativo di UN item subito dopo una scrittura,
  senza aspettare il prossimo poll in background) ma era cablato solo sui percorsi di
  scrittura precedenti al TODO 44 (drag data, rinomina, riassegnazione parent, creazione
  rapida). I percorsi aggiunti col TODO 44 (spostamento date in blocco, dipendenze) non lo
  richiamavano affatto, e nemmeno l'annulla/ripristina di drag data e rinomina lo faceva
  (solo la modifica "in avanti" era coperta). Aggiunta la chiamata mancante in tutti questi
  punti. **Verificato dal vivo** su un vero elemento Trello: applicato uno spostamento date
  in blocco e confermato nel log ("targeted refresh OK for #...") che il refresh scatta
  subito dopo, poi annullata la modifica e confermato che scatta anche dopo l'annullamento —
  prima del fix non succedeva in nessuno dei due casi. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §78.

## TODO 49
io al momento continuo a vedere che le nuove versioni, tirano giu i dati di azure, ma non
vedo nulla nel gantt. ti incollo anche il log che vedo
[log reale dell'utente da Windows: caricamenti ADO e Jira che finiscono sempre in timeout
dopo 180s, es. "provider "ado" didn't finish loading within 180s", "12515 work items not
found or inaccessible (skipped)"]

  ✅ COMPLETATO (v1.17.34) — CAUSA REALE trovata dal vivo, diversa da quella ipotizzata nelle
  due release precedenti (v1.17.32/33, che avevano comunque risolto problemi reali ma non
  QUESTO). L'endpoint a blocchi di Azure DevOps (`workitemsbatch`) non accetta `fields` e
  `$expand` nella stessa richiesta — risponde con "ConflictingParametersException". La
  chiamata introdotta dal TODO 44 per le dipendenze (`$expand: relations`) veniva sempre
  inviata insieme a `fields`, quindi OGNI blocco falliva sempre con questo errore fin dal
  giorno in cui è stato aggiunto — non per problemi di accesso. Il meccanismo di bisezione
  ricorsiva esistente interpretava questo come "alcuni id inaccessibili" e si spezzava
  ricorsivamente fino a richiedere gli item uno per uno: per un'org con 12.500+ id, questo
  significa migliaia di richieste HTTP individuali invece di poche decine di blocchi — da qui
  il timeout costante a 180s. Il messaggio di log "12500 work items not found or
  inaccessible" era quindi fuorviante fin dall'inizio. Fix: due richieste separate per
  blocco (una per i campi, una per le relazioni), unite lato client per id. Corretto anche un
  bug correlato scoperto nello stesso giro: il refresh mirato di un item dopo una scrittura
  (TODO 48) non richiedeva le relazioni, cancellando silenziosamente le dipendenze di un item
  ad ogni refresh — incluso subito dopo averne aggiunta una. Migliorata anche la velocità del
  calendario sprint Jira (board di un progetto recuperati in parallelo invece che uno alla
  volta). **Verificato dal vivo in modo rigoroso** contro l'org Azure DevOps reale
  dell'utente (la stessa del log allegato): da 0 item utilizzabili e timeout costante a 180s,
  a 0 bisezioni, 12.528/12.528 item recuperati con successo, caricamento completo in 10,5
  secondi — Gantt che ora mostra correttamente 5 progetti, 102 Epic, migliaia di User Story
  reali. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §79.

## TODO 45

Il filone IA (TODO 14, mai sviluppato)

Un "controllo piano": dato il team (numero persone, ruoli) e il backlog attuale, un'analisi AI che segnala rischi di sovraccarico o scadenze irrealistiche.
Riformulazione automatica di titoli/descrizioni poco chiari nei work item.

## TODO 50

due cose: quando sposto una user story dentro u'altra user story (ad esempio con Azure) cosa che devo poter fare, vedo che la cosa non accade. I motivi possono essere molteplici, o c'è un bug mentre lo fai, oppure ho pensato che se la user story ha già ubn parent non permette di aggiungerne un altro. Infatti il flusso corretto per applicare questo comportamento sarebbe di verificare se la user story la sto spostando dentro un'altro item, piuttosto che in posizione sopra o sotto. Se è il primo caso quindi la sto mettendo dentro un'altra, devo verificare che la user story che sto spostando non abbia già un parent, se ce l'ha devo rimuoverlo, e poi devo associare il parent con il nuovo workitem che ospita la storia.

Altra feature che vorrei implementassi, è la visualizzazione anche dei task contenuti nella storia. Ovviamente posso espandere la user story e vedere al suo interno anche i task così messi nella timeline come le altre user stories. Ovviamente posso scegliere se mostrarli o meno nella tendina Livello così posso anche non vederle se mi serve un livello più alto, ma sevoglio vedere i task all'interno è utile anche vedere quelli.

  ✅ COMPLETATO (v1.17.35) — due parti distinte. 1) Bug del reparent: trascinare una User
  Story sopra un'altra calcolava il nuovo parent come il parent DELLA User Story bersaglio
  (diventa fratello) invece che la User Story bersaglio stessa (diventa figlio) — quando le
  due condividevano già lo stesso parent (il caso comune), il calcolo coincideva col parent
  attuale e il drop veniva scartato silenziosamente come no-op. La scrittura verso ADO
  (setParent) gestiva già correttamente rimozione vecchio parent + aggiunta nuovo, nessuna
  modifica necessaria lì. Fix: trascinare su QUALSIASI riga (Epic/Feature/User Story) ora la
  rende figlio di quella riga, uniformemente. 2) Task come righe: nuova opzione "Fino a Task"
  nel menu Livello. I Task sono aggiunti in flattenTree() da una struttura taskChildrenOf
  separata da childrenOf (mai usata da computeRollup), così mostrarli/nasconderli non altera
  mai le date/effort aggregate del genitore. isContainer esteso a escludere anche Task (barra
  trascinabile come le User Story). **Verificato SOLO tramite ispezione codice/dati** (non
  interazione dal vivo) su richiesta esplicita dell'utente, che testerà manualmente — 7205
  Task reali con parentId validi confermati nel dataset, app carica senza errori con la nuova
  opzione selezionata (4200+ righe, nessun crash). Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §80.


## TODO 51

-vedo che su mac quando premo ctrl e click sinistro mouse per spostarmi mi appare una vocechiamaa reload, ma dovrebbe invece dare la possibilità di muovermi nel gantt in orizzontale.
-volgio chemi spieghi cosa significa nelle barre quando ho un segnale di warning rosso alla fine della barra, ti direi di aggiungere anche un tooltip andando sopra quell'icona per migliorare la comunicazione
-ho visto che alcuni task che si visualizzano hanno la barra con start e finish ma poi continua una barra rossa tratteggiata fino ad "oggi" e non capisco cos'è, ecco vorrei che tutti questi casi siano comprensibili all'utente quindi anche qui dobbiamo mettere un tooltip che spieghi il caso. Ed in generale andrebbe messo in tutte quelle extra situazioni dove non è spiegato.
- L aguida in linea ha un testo molto piccolo e poco leggibile; tra l'altro è una finestra molto stretta in verticale, suggerisco di allargarla, e ridisegnare la guida in linea, eventualmente con test oopiù grande e leggibile.
- Ho notato che nelle release note riporti il testo che ho scritto io e scrivi riportato dall'utente. Ma questo è un messaggio che va a finiredavanti all'utente finale, quindi nelle release notes, voglio che ti limiti a specificare solo l'implementazione fatta, eventualmente riformulare il mio testo riporandolo più asettico, altrimenti diventa un copia in cola di quello che scrivo ma potrei non essere così preciso come sei tu quando produci in vece un testo di release note professionale. Voglio che produci quel testo tu in modo professionale.

  ✅ COMPLETATO (v1.17.36) — quattro interventi sull'app + una regola di processo.
  1) **Ctrl+clic su macOS**: Ctrl+clic è il clic secondario di sistema, quindi la gesture di
  pan apriva il menu contestuale nativo del webview (voce "Reload"). Il menu è ora soppresso
  su tutta l'app tranne campi di testo (copia/incolla) e debug mode (ispettore); aggiunti
  Cmd+trascinamento e trascinamento col tasto destro come alternative comode su Mac.
  2) **Indicatori spiegati**: nuovo modello `barVisualState()` + `barAnnotations()` in app.js
  che ricalcola dagli stessi input di renderTracks() QUALI segni ha una barra, e li traduce
  in righe di spiegazione. Mostrate nella nuova sezione "Cosa vedi su questa barra" del
  tooltip (10 casi: ritardo, durata sconosciuta, fine da target, aggregata, riga Task,
  milestone, target, baseline, percorso critico, avanzamento).
  3) **Segni fuori dalla barra**: fascia rossa di ritardo + triangolo, intervallo target,
  barra fantasma baseline stanno OLTRE il range di hitTest(), quindi non erano raggiungibili
  in hover — nuovo `hitTestAnnotation()` + hint dedicato `#annHint` con i dati concreti
  (data fine prevista, giorni di ritardo, stato). Consultato solo quando hitTest() non trova
  nulla, così il tooltip principale vince sempre in caso di sovrapposizione.
  4) **Guida in linea ridisegnata**: da 720px/12.5px a 1080px/14px su due colonne, indice
  laterale generato dal DOM (mai una seconda lista da mantenere) con scroll-spy, ricerca
  live che filtra le sezioni, nuova sezione "Legenda delle barre" con swatch in CSS puro.
  5) **Regola release notes**: `docs/RELEASE_PROCESS.md` Fase 3 riscritta — mai citare il
  messaggio dell'utente né scrivere "segnalato dall'utente", sempre riformulazione asettica
  e professionale; la tracciabilità resta nei documenti interni (questo file e l'agent doc).
  Applicata da v1.17.36 in avanti; le note delle versioni precedenti non sono state riscritte.
  **Verificato dal vivo** sull'org Azure DevOps reale (4.636 item, livello "Fino a Task"):
  hint del ritardo, sezione nel tooltip, guida con indice/ricerca/legenda, pan con
  Ctrl+trascinamento e con tasto destro, nessun menu contestuale nativo. Dettagli in
  `.github/agents/gantt-ai-expert.agent.md` §81.

## TODO 51b (aperto — carosello sito)

Il carosello del sito (`website/index.html` → `#screenshots`) non copre ancora le novità
della v1.17.36 (spiegazioni degli indicatori, guida ridisegnata). Richiede una registrazione
vera con dati fabbricati apposta — non fattibile nel turno in cui è stata rilasciata la
feature, quindi tracciata qui come prescrive la Fase 0bis del processo di rilascio.



## TODO 52

- la toolbar in alto, ha agglomerato tutta una serie di pulsanti e funzionalità che forse è i lcaso di ridisegnare e far maturare un po. Ti chiedo di fare un'analisi per rendere la parte in alto più utilizzabile ed avere le funzionalità più a comprensibili e raggiungibili. Mi viene in mente una sorta di sidebar stile quella dei prodotti office quindi barra alta ed i pulsanti abbastanza alti con icona e testo sotto, però capiamo, se hai un bel layout per ridisegnare quella toolbar magari con librerie moderne o altro vediamo, sono pronto ad accettare una bella proposta che mi stupisce. Ovviamente iltutto deve essere soggetto ai temi che possiamo secegliere dai settings.


- Non sto capendo cosa fa il pulsante percorso critico, no nvedo nessuna cos aavvenire al suo click

- Mi chiedo se anche le colorazioni delle barre sono soggette ai temi, sarebbe carino poterle cambiare in base ai temi almeno come palette disponibili.

  ✅ COMPLETATO (v1.17.37) — tre punti.
  1) **Ribbon a schede**: scelto insieme all'utente tra tre proposte (ribbon a schede /
  ribbon a fila unica / command bar con overflow) — vince il ribbon a schede collassabile.
  4 schede (Home, Analisi, Condividi, App), gruppi con didascalia, bottoni icona-sopra-
  etichetta, testata fissa con brand + statistiche. Collasso con doppio click sulla scheda o
  chevron, con richiamo temporaneo in overlay da collassato; scheda attiva e stato collassato
  persistiti. Nessun tema toccato: i 52 blocchi tema definiscono solo variabili CSS, il
  ribbon usa le stesse. Gli id dei controlli sono invariati, il cablaggio JS esistente
  continua a funzionare. Due bug trovati DAL VIVO durante la verifica e corretti nella stessa
  release: `overflow-x:auto` sul pannello ribbon creava un contesto di clipping che tagliava
  i menu a tendina dei filtri (ora i gruppi vanno a capo invece di scorrere), e `applyTheme()`
  riscriveva l'intero innerHTML del bottone tema cancellandone la nuova etichetta.
  2) **Percorso critico**: non era rotto, era muto — con dipendenze assenti l'algoritmo
  degrada al singolo elemento più lungo, quasi sempre fuori dalla porzione di timeline
  inquadrata. Ora: toast con numero di elementi e giorni totali, spostamento della vista sul
  primo elemento della catena, e due messaggi distinti per i casi "nessuna dipendenza" e
  "dipendenze presenti ma nessuna catena" (size < 2), con indicazione di come procedere.
  3) **Palette barre**: `BAR_PALETTES` con 8 scelte, default invariato ('classic' = i
  pastelli storici). 'theme' non ha colori hardcoded: legge --blue/--green/--purple/--yellow/
  --orange/--red/--cyan del tema attivo e li normalizza alla luminosità di un riempimento,
  memoizzando su famiglia+modo. `darkenForBadgeText()` estratta da PASTELS_LIGHT perché la
  correzione di contrasto per i testi piccoli vale per qualunque palette. Anteprima swatch
  in Impostazioni generata dai colori reali.
  **Verificato dal vivo** sull'org ADO reale (4.636 item): schede, collasso/espansione e
  richiamo temporaneo, tendine dei filtri, messaggi del percorso critico, cambio palette con
  barre aggiornate all'istante. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §82.

## TODO 52 (seconda parte)

miglioramenti:
- se passo sopra le frecce che collegano le barre, voglio che si accenda per mostrare quale sto seguendo perchè in alcuni casi dove ci sono piu linee si sovrappongpno e non si vedono
- i ltasto sostieni vorrei sia sempre visibile, lo metterei nella parte di statistiche in alto, prima di quella sezione o alla fine di quella sezione
- nella barra di sx vedo che le epiche e le feature hanno delle icone e rendono immediamtamente riconoscibile il tipo, mentre sotto user stories e task non hanno icone e invece si devono vedere 
- Voglio che aggiungi la possibilità di cambiare assegnatario a user stories o task dalla modale che si apre relativa alla barra. Quindi devo poter scegliere da una tendina, potendo scrivere ed avendo la ricerca in tempo reale e poi il tastino con la spunta per dare la conferma.


- mi piacerebbe che la finestra delle Capacità possa essere pinnata e quando pinnata va a a piazzarsi in una zona potrebbe essere una sidebar di destra che diventerà la zona dove andiamo a piazzare i widget pinnati, che ne pensi? Questo nello specifico legato al widget capacità, voglio che si aggiorni in tempo reale se viene modificata qualche assegnazione.

- ho visto che alcune barre non mostrano la modale, e non capisco perchè, mi sembra siano quelli che vengono creati con i 7 gg di default che non hanno start e end 

  ✅ COMPLETATO (v1.17.38) — sei punti.
  1) **Frecce di dipendenza**: renderTracks() ora MEMORIZZA la geometria di ogni spezzata
  (`depConnectors`), `hitTestDependency()` trova quella entro 6px dal cursore e la ridisegna
  in arancione con alone; l'hint riusa `#annHint` e nomina i due elementi collegati. La
  precedenza è freccia > indicatori della riga: verificato dal vivo che l'ordine opposto
  mostrava la spiegazione del ritardo mentre si evidenziava la dipendenza.
  2) **Sostieni sempre visibile**: spostato dalla scheda App alla testata del ribbon accanto
  alle statistiche (`.head-donate-btn`), quindi visibile con qualsiasi scheda e anche a
  ribbon compresso.
  3) **Icone di tipo**: `buildLabels()` limitava l'icona a Epic/Feature; TYPE_ICONS aveva già
  User Story e Task. Ora tutte le righe hanno la propria icona.
  4) **Assegnatario dal tooltip**: nuovo metodo OPZIONALE `patchAssignee(project,id,identity)`
  nel contratto providers.js, implementato in ado.js; `assigneeKey` (uniqueName/email) ora
  conservato sui nodi ADO perché il display name non è un identificatore affidabile in
  scrittura. UI: la riga Assegnatario diventa un editor con ricerca in tempo reale sulle
  persone già presenti nei dati, bottone di conferma, scrittura ottimistica con rollback e
  voce di undo. **Verificato dal vivo con scrittura reale su ADO e successivo Ctrl+Z**
  (entrambe le PATCH nel log).
  5) **Widget agganciati**: nuova colonna `#widgetDock` DENTRO `.gantt-wrap`, così agganciare
  toglie larghezza al canvas invece di coprirlo (serve `resize()` a ogni toggle).
  `renderCapacityInto(wrap, soglia, weeksBack, weeksForward)` estratta per servire sia la
  modale sia il widget; `renderPinnedWidgets()` richiamata da rebuildView() e dopo ogni
  cambio di assegnatario. Stato persistito in `pinnedWidgets`.
  6) **Barre senza tooltip**: CAUSA TROVATA. `showTooltip()` posizionava la finestra usando
  `dateToX(r.finish)` grezzo. `diffDays()` su una data assente non dà NaN ma il 1970
  (`new Date(null)`), quindi x era enormemente negativo e il tooltip finiva fuori schermo —
  aperto ma invisibile. Riguardava OGNI barra senza data di fine propria (segnaposto 7 giorni
  e barre che arrivano alla sola target): 1.577 elementi su 12.246 nel dataset reale. Fix:
  stesso fallback `r.finish || r.target || addDays(r.start,7)` usato da renderTracks/hitTest.
  Dettagli in `.github/agents/gantt-ai-expert.agent.md` §83.

## TODO 53
vorrei aggiungessi una feature alle frecce che collegano le dipendenze. Se clicco sulla freccia o sulla riga voglio che mi sposti verso la barra collegata e se ci riclicco ritorno alla barra iniziale, devo quindi poter saltare (in modo animato con ease tipo bounce) tra una barra e l'altra così posso guardare quale task o issue è linkato all'altr.
Altra cosa se non si vede o non è esplicitato, voglio che venga mostrato il tipo di dipendenza quando sono sopra alla linea.

  ✅ COMPLETATO (v1.17.39) — due parti.
  1) **Salto animato**: click su un connettore → `jumpAlongDependency()` porta la vista
  sull'altro capo con `animateViewportTo()` (requestAnimationFrame + easeOutBack, ~520ms: il
  leggero sovra-scorrimento È il "rimbalzo" chiesto e rende evidente che la vista si è
  spostata). Ricliccando si torna indietro: lo stato del toggle sta in `depJump`
  {predId, succId, at}. Il primo click va sempre al PREDECESSORE, perché la freccia entra nel
  successore ed è l'altro capo quello che si sta cercando. Se il capo opposto non è tra le
  righe visibili (filtro o genitore collassato) si mostra un avviso invece di non fare nulla.
  Nessun conflitto con gli altri gesti del canvas: il click singolo lì non ha mai fatto niente
  (aprire l'item è un doppio click dalla v1.8.2) e una linea sta sempre su area vuota.
  2) **Tipo di dipendenza nell'hint**: due righe meta nel riquadro — "Tipo: fine → inizio
  (finish-to-start)" col nome del provider, e il promemoria che la freccia è cliccabile;
  cursore "pointer" sopra la linea. Oggi il tipo è sempre FS perché è l'unico che l'app crea
  ed è la semantica dei link nativi usati (Predecessore/Successore su ADO, "Blocks" su Jira):
  il punto in cui leggerlo davvero dal link, se un domani se ne supporteranno altri, è
  `dependencyHint()`.
  **Verificato dal vivo** su una dipendenza reale del backlog ADO (#117743 → #121622): tipo e
  titoli in hover, salto animato al predecessore con toast di conferma, ritorno al successore
  al click seguente.

## TODO 54
- la sidebar di widget agganciati voglio che sia ridimensionabilke come la sidebar di sinistra.
- la sidebar di sinista ho visto che ha un limite di espansione, ma per quanto mi riguarda deve essere espandibile ancora di più. è l'utente che può scegliere quanto largo

  ✅ COMPLETATO (v1.17.40) — due parti.
  1) **Dock ridimensionabile**: `#dockResizeHandle` + `setupDockResize()`, stesso schema della
  sidebar di sinistra con una differenza che vale la pena ricordare — la maniglia sta sul
  bordo SINISTRO del dock (è il lato che confina col Gantt), quindi il delta del mouse va
  SOTTRATTO alla larghezza iniziale, non sommato. Larghezza persistita in `dockW`, min 220px,
  max 70% della finestra; a fine trascinamento si richiama `renderPinnedWidgets()` perché la
  tabella Capacità mostri più (o meno) settimane nello spazio nuovo.
  2) **Sidebar senza tetto fisso**: `LABEL_W_MAX = 640` era una decisione dello sviluppatore.
  Ora `labelWMax()` restituisce l'85% della larghezza della finestra. Non è illimitata di
  proposito: la maniglia vive sul bordo destro della sidebar, quindi una sidebar a tutto
  schermo si porterebbe via anche il modo di rimpicciolirla.
  **Verificato dal vivo**: dock trascinato da 340 a 683px (valore persistito in settings.json)
  con canvas e tabella ridisegnati, sidebar portata a 1022px, ben oltre il vecchio limite.



## TODO 55
- improve della sezione capacity. il formato data deve rispecchiare il formato della lingua che è selezionata e poi vorrei che subito sotto quelel date, se presente lo sprint lo riporterei così è più chiaro
- alle sidebar destra e sinistra aggiungerei comunque un tasto per collapsarle e ridurle al minimo con un tasto, rendendo visibile solo una piccola porzione

  ✅ COMPLETATO (v1.17.41) — due parti + due fix emersi in verifica.
  1) **Intestazioni Capacità**: `formatWeekLabel()` usa `Intl.DateTimeFormat` con la lingua
  dell'app (non quella di sistema) — prima era uno `slice(5)` che dava "MM-DD"; fallback al
  vecchio formato se una lingua non fosse supportata da Intl. `sprintForWeek()` sceglie
  l'iterazione con la MAGGIORE sovrapposizione sulla settimana (una settimana può essere a
  cavallo di due sprint) e filtra su `projectFilterSet`, come le bande del righello.
  2) **Collasso dei pannelli**: `setPaneCollapsed('label'|'dock', bool)` aggiunge la classe
  `.pane-collapsed` (larghezza forzata a 30px, contenuto e maniglia nascosti); stato persistito
  e larghezza precedente conservata perché il CSS non tocca `--label-w`/`--dock-w`. NON si
  riducono a 0 di proposito: sia il bottone sia la maniglia vivono dentro il pannello, quindi
  a larghezza zero non sarebbe più riapribile col mouse.
  3) Fix: Esc non chiudeva le modali Capacità e Dipendenze (erano le uniche due mancanti
  dall'elenco del gestore ESC).
  4) Fix: cambiando lingua la tabella Capacità restava nella lingua precedente — è HTML
  generato, non coperto dal giro `data-i18n`; ora il cambio lingua richiama `renderPinnedWidgets()`
  e ridisegna anche la modale se aperta.
  **Verificato dal vivo**: intestazioni "20 lug / Sprint 8" in italiano e "Jul 20 / Sprint 8"
  in inglese con aggiornamento immediato al cambio lingua, collasso e riapertura di entrambi i
  pannelli con il canvas ridimensionato. Dettagli in `.github/agents/gantt-ai-expert.agent.md` §85.

## TODO 56

Nella modale della barra, devo poter modificare anche altre informazioni, come ad esempio lo sprint, potendo modificare l'iteration path per azure e gli sprint negli altri providers
Ovviamente dopo che ho fatto la mdoifica deve aggiornarsi per mostrare da subito la modifica

  ✅ COMPLETATO (v1.17.42).
  Nuovo metodo OPZIONALE del contratto: `patchIteration(project, id, iteration)`. Riceve
  l'OGGETTO iterazione intero (non una stringa) perché ogni provider ne usa un pezzo diverso:
  ado scrive il path (con il progetto in testa — `iteration.path` è relativo, vedi
  apiIterationRelativePath), jira fa POST sull'id dello sprint. `null` = togli dallo sprint
  (ado: radice del progetto, che è l'iterazione di default, perché il campo non può essere
  vuoto; jira: backlog). Implementato in ado.js (verificato) e jira.js (NON verificato, nessun
  account — aggiunto anche `externalId` alle iterazioni Jira perché l'endpoint Agile sposta
  per id di sprint, non per nome).
  UI: riga "Sprint" del tooltip cliccabile come quella dell'assegnatario, elenco delle
  iterazioni del SOLO progetto di quell'elemento (lo stesso "Sprint 1" esiste in progetti
  diversi con date diverse — stessa regola di findIterationForNode), con date accanto al nome,
  ricerca in tempo reale, conferma, scrittura ottimistica con rollback e voce di undo.
  Dopo la scrittura: `rebuildView()` (non solo buildLabels — cambiando sprint la riga può
  entrare/uscire dal filtro Sprint attivo) + `refreshNodeFromAdo()`, che rilegge l'item con il
  calendario iterazioni: per una User Story senza date proprie start/finish DERIVANO dallo
  sprint, quindi la barra si sposta da sola. Condizione per mostrare l'editor: il provider
  espone il metodo E il progetto ha almeno un'iterazione.
  **Verificato dal vivo** su #113862 dell'org ADO reale: spostato da Sprint 8 a Sprint 9,
  tooltip aggiornato, riportato a Sprint 8 con Ctrl+Z (entrambe le PATCH nel log).


## TODO 57
dalla modale deve essere possibile modificare anche lo stato dell'item, con l ostesso concetto di avere aggiornato immediatamente l'update fatto, sia nella modale, sia nei colori della barra e nella sidebar

  ✅ COMPLETATO (v1.17.43).
  Due nuovi metodi OPZIONALI del contratto: `patchState(project, id, state)` e
  `fetchStates(project, type, id)`. Il secondo è la parte non ovvia: gli stati ammessi NON si
  possono dedurre dai dati caricati, dipendono dal processo del progetto (Agile/Scrum/CMMI o
  ereditato) e dal tipo, quindi due progetti della stessa org ne hanno insiemi diversi.
  ado.js li chiede a `workitemtypes/{type}/states` (con colori) e li memoizza per
  progetto+tipo; app.js ripiega sugli stati osservati nei dati se la chiamata fallisce.
  jira.js: lo stato NON è un campo — è una TRANSIZIONE di workflow; l'adapter legge
  `/issue/{id}/transitions` e esegue quella che porta allo stato richiesto (NON verificato).
  UI: riga "Stato" nel tooltip con pallino colorato, stessa meccanica di assegnatario/sprint.
  Dopo la scrittura `rebuildView()` aggiorna insieme tooltip, striscia di stato sulla barra e
  pastiglia nella sidebar (tutte da stateColor()), poi `refreshNodeFromAdo()`; con un filtro
  Stato attivo la riga può uscire dalla vista.
  **Verificato dal vivo** su #113862 dell'org ADO reale: elenco stati reale (New/Active/Ready
  for test/Closed/Removed con i colori ADO), passaggio a "Active" con aggiornamento immediato
  di tooltip e colori, ritorno a "Ready for test" con Ctrl+Z (entrambe le PATCH nel log).

## TODO 58
-anche le barre tratteggiate (quelle solo con startdate settato) devono essere spostabili, e quindi si andrà in quel caso ad aggiornare solo la startdate
-credo di vedere un bug ti avevo chiesto tempo fa, che nei casi in cui un task o comunque una riga non aveva ancora una barra creata, (quindi non aveva almeno la startdate), potevo fare doppio click nella parte centrale del gantt e creare una barra, dove verrà settata sull'item la start date e quindi non avendo ancora altre info tipo la end date diventerà una barra tratteggiata lunga 7 giorni.

- le barre tratteggiate che non hanno end date devono poter accettare di confermare la end date trascinando la parte finale del blocco tratteggiato. Per esempio la posso portare avanti un giorno in piu o in meno e quindi settare quella enddate, oppure praticamente cliccando sul giorno in cui già si trova (come facessi un drag & drop nullo), riconfermo quella data.

  ✅ COMPLETATO (v1.17.44) — tre punti + due fix collaterali.
  1) **Barre segnaposto trascinabili**: `getBarGeom()` usciva con `if (!r.start || !r.finish)`,
  quindi una barra senza fine non aveva NESSUNA regione di drag. Ora usa la stessa fine
  effettiva del disegno (`r.finish || r.target || start+7`) e restituisce `isFallbackFinish`.
  Nel move, `node.rawFinish` si aggiorna solo se una fine reale esiste, e commitBarDrag include
  `finish` nei campi solo se non nullo (scrivere null romperebbe la PATCH, vedi punto 5).
  2) **Doppio click**: scrive la SOLA start (prima start+finish+target a 3 giorni) e vale per
  ogni riga foglia (User Story E Task — dal TODO 50 i Task sono righe). Corretto anche il ramo
  di apertura: la condizione era `r.start && r.finish`, quindi su una barra segnaposto il
  doppio click cadeva nella creazione e ne riscriveva la start invece di aprire l'item.
  3) **Conferma della fine dal bordo destro**: su una barra segnaposto il drag di
  `resize-finish` parte dalla fine FABBRICATA (altrimenti `addDays(null,n)` = 1970) e un
  rilascio a spostamento nullo NON è un no-op: conferma quella data come fine reale.
  4) La creazione rapida non aveva voce di undo: aggiunta.
  5) **`patchDates` non sapeva svuotare un campo**: ADO risponde 400 "Value cannot be null" a
  `{op:'add', value:null}`; serve `{op:'remove'}`. Trovato provando l'undo del punto 4.
  **Verificato dal vivo** su ADO reale: doppio click su riga senza date (log: "quick bar
  started ... no finish yet") con barra tratteggiata comparsa, e svuotamento dei campi data
  (usato per ripristinare l'item di prova). **NON osservato dal vivo** il trascinamento di una
  barra tratteggiata: in questa sessione la finestra dell'app ha smesso di ricevere eventi di
  tastiera (ricerca in sidebar inutilizzabile) e i segnaposto reali erano fuori dal ramo
  visibile; un drag di controllo su una barra normale ha confermato che il percorso esistente
  non è stato toccato.


## TODO 59

Aggiungo un po un restyling della modale. Intanto la vedo un po piccolina, nel primo requisito avevamo fatto una divisione di circa 1/6 dello schermo, io ragionerei oggi, calcolando che avendo aggiunto diverse info dovremmo magari ingrandire. Inoltre il font è piccolino, voglio che diventi qualcosa di un po più grande, anceh i campi modificabili e le text bx con ricerfca e tutto quello che è li dentr me lo immagino tutto un po più corposo anche per ssere piu leggibile.
Tra l'altro attenzione perchèvedo che alcuni testi che hai messo sotto eccedono l'altezza della finestra.
Quindi anche un po piu larga la finestra.

Il tasto espandi tutto deve avere l'icona fatta con font'awesome e quindi l'applicazione deve godere dello stesso mood di grafica, quindi anche in quest case, ma anche il caso della freccetta per collapsare le sidebar, non è un'icona fontawesome, invece la voglio grafica.

  ✅ COMPLETATO (v1.17.45).
  1) **Tooltip più grande**: 440px→min(560px,44vw), font base 12→13, titolo 14.5→16.5, badge,
  tabella campi, note e allegati ingranditi; campi modificabili (input di ricerca di
  assegnatario/sprint/stato, voci di lista, bottone di conferma) con padding e testo maggiori.
  2) **Testo tagliato**: `.tooltip` aveva `overflow:hidden` con `max-height:min(70vh,620px)`,
  quindi il contenuto in eccesso spariva; ora `overflow-y:auto` + `max-height:min(78vh,760px)`.
  E il clamp verticale in showTooltip partiva da 56px: un riquadro più alto della finestra
  restava comunque appoggiato lì sfondando il bordo inferiore — ora `Math.max(8, Math.min(vh-th-12, ty))`.
  3) **Icone**: `fa-angles-down`/`fa-angles-left` SONO Font Awesome, ma rese sottili e in grigio
  si leggevano come « » tipografici. Sostituite con icone piene (`fa-square-plus`/
  `fa-square-minus` per collassa/espandi tutto, `fa-square-caret-left|right` per i pannelli) e
  `.pane-collapse-btn` ora usa il colore accento a 15px invece del grigio a 11px.
  Nota: la lezione non è tecnica ma percettiva — un glifo sottile monocromatico non "legge"
  come icona accanto alle altre icone colorate dell'app, anche quando viene dalla stessa
  libreria.
  4) Collaterale: `updateCollapseAllBtn()` scriveva "Espandi tutto"/"Collassa tutto" hardcoded
  in italiano — era l'unico bottone che non cambiava lingua; ora usa le chiavi i18n esistenti.
  **Verificato dal vivo**: tooltip nella nuova dimensione con campi ingranditi, e le due icone
  nella nuova forma.

