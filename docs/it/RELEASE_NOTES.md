# Gantt AI — Release Notes

*Versione inglese: [docs/RELEASE_NOTES.md](../RELEASE_NOTES.md). Ogni versione è disponibile anche in 8 lingue in [docs/release-notes/](../release-notes/).*

## v1.17.45 (Luglio 2026)
**UX IMPROVEMENT - Riquadro informativo più grande e leggibile, e due icone rifatte**

**Cosa cambia**:

*Il riquadro di una barra cresce con quello che contiene.* Era stato dimensionato quando
mostrava metà delle informazioni di oggi: 440 pixel di larghezza e testo da 12. Da allora si
sono aggiunti stato, sprint e assegnatario modificabili, le spiegazioni degli indicatori, gli
allegati. Ora è largo fino a 560 pixel, il testo di base passa a 13, il titolo a 16,5 e la
tabella dei campi respira di più. I campi modificabili — le caselle di ricerca di
assegnatario, sprint e stato, i loro elenchi e il bottone di conferma — sono più alti e con
caratteri più grandi, così si leggono e si centrano col mouse senza sforzo.

*Il testo non viene più tagliato.* Con molte informazioni il contenuto poteva superare
l'altezza della finestra, e la parte in fondo — proprio le spiegazioni aggiunte di recente —
restava fuori senza alcun modo di raggiungerla. Ora il riquadro non supera mai l'altezza utile
dello schermo e scorre al suo interno, e la sua posizione viene comunque mantenuta dentro i
bordi della finestra.

*Due icone rifatte.* Il bottone che espande e collassa tutta la gerarchia, e le frecce che
riducono i pannelli laterali, usavano glifi sottili e grigi che si leggevano come i segni
tipografici « » più che come icone. Sono ora icone piene, nel colore d'accento del tema, in
linea con il resto dell'interfaccia. Nello stesso passaggio quel bottone ha smesso di essere
l'unico con l'etichetta scritta in italiano nel codice: ora segue la lingua scelta come tutto
il resto.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo:
riquadro informativo nella nuova dimensione con i campi modificabili ingranditi, e le due
icone nella loro nuova forma.

## v1.17.44 (Luglio 2026)
**FEATURE + BUG FIX - Le barre tratteggiate diventano modificabili: si spostano, si chiudono,
e nascono da un doppio click**

**Cosa cambia**:

*Le barre tratteggiate si trascinano.* Un elemento con la sola data di inizio viene disegnato
come una barra sfumata e tratteggiata larga sette giorni: una durata dichiaratamente ancora da
decidere. Finora quella barra era inerte — nessun trascinamento, nessun bordo afferrabile —
perché il calcolo delle zone di trascinamento usciva subito quando mancava la data di fine.
Ora la geometria usa la stessa fine effettiva con cui la barra viene disegnata: spostare la
barra cambia la sola data di inizio (nessuna fine viene inventata), e il bordo sinistro fa lo
stesso.

*Confermare la data di fine dal bordo destro.* Trascinando il bordo destro di una barra
tratteggiata si sceglie la data di fine, che da quel momento è reale e la barra diventa piena.
Rilasciare senza spostarsi non è un gesto a vuoto: conferma come fine proprio il giorno su cui
la barra già finiva, che è il modo più diretto per chiudere una barra lasciandola dov'è.

*Il doppio click su una riga senza barra.* Ora imposta la sola data di inizio, facendo nascere
la barra tratteggiata di sette giorni invece di inventare una fine a tre giorni che nessuno
aveva scelto. Vale per qualsiasi riga foglia, User Story e Task: da quando i Task hanno una
riga propria, limitare la scorciatoia alle sole User Story ne lasciava fuori metà. Restano
esclusi Epic e Feature, le cui date sono la somma dei figli. Inoltre un doppio click su una
barra tratteggiata ora apre l'elemento, come su qualsiasi altra barra: prima cadeva nel ramo
di creazione e ne riscriveva la data di inizio.

*Annullamento della creazione rapida.* Era l'unica scrittura senza voce di annullamento:
creata per sbaglio sulla riga accanto, l'unico rimedio era ripulire il campo sul provider. Ora
si annulla con Ctrl+Z come tutto il resto. Perché funzioni è stato corretto anche il modo in
cui si svuota una data: Azure DevOps rifiuta un valore nullo ("Value cannot be null") e vuole
l'operazione di rimozione del campo.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo il
doppio click su una riga senza date — nel log la scrittura della sola data di inizio, e la
barra tratteggiata comparsa di conseguenza — e lo svuotamento dei campi data, usato per
riportare l'elemento di prova esattamente com'era. Il trascinamento di una barra tratteggiata
(spostamento e conferma della fine) è stato verificato solo per ispezione del codice: in questa
sessione la finestra dell'app ha smesso di ricevere gli eventi di tastiera necessari a
raggiungere l'elemento di prova, mentre un trascinamento di controllo su una barra normale ha
confermato che il comportamento esistente non è stato toccato.

## v1.17.43 (Luglio 2026)
**FEATURE - Cambio di stato direttamente dal tooltip di una barra**

**Cosa cambia**:

*Modificare lo stato.* Dopo assegnatario e sprint, anche lo stato di un elemento si cambia
dal tooltip: una nuova riga "Stato" apre l'elenco degli stati, filtrabile mentre si scrive,
con un bottone che conferma. La modifica viene scritta subito sul provider e si annulla con
Ctrl+Z come qualsiasi altra.

*Gli stati proposti sono quelli davvero ammessi.* Non vengono dedotti dagli stati incontrati
nei dati già caricati, ma richiesti al provider per quel tipo di elemento in quel progetto:
su Azure DevOps dipendono dal processo del progetto — Agile, Scrum, CMMI o un processo
ereditato personalizzato — quindi due progetti della stessa organizzazione possono
legittimamente offrirne insiemi diversi, e proporre uno stato non ammesso produrrebbe solo
una scrittura rifiutata. L'elenco arriva con i colori definiti dal provider stesso, ed è
richiesto una sola volta per progetto e tipo. Se la richiesta non riesce, si ripiega sugli
stati osservati nei dati: meglio una lista imperfetta che nessuna scelta.

*Aggiornamento immediato ovunque.* Confermata la modifica, si aggiornano insieme il tooltip,
il colore della barra e la pastiglia di stato nella barra laterale, e l'elemento viene
riletto dal provider per confermare lo stato reale. Se è attivo un filtro Stato, la riga può
uscire dalla vista, perché non lo soddisfa più.

*Altri provider.* Come per le dipendenze, l'assegnatario e lo sprint, è una capacità
opzionale: la riga resta di sola lettura dove il provider non la espone. È stata predisposta
anche per Jira, dove cambiare stato non è la scrittura di un campo ma l'esecuzione di una
transizione del workflow: l'adattatore chiede le transizioni disponibili per quella issue ed
esegue quella che porta allo stato richiesto, dicendo esplicitamente se nessuna ci arriva.
Non essendo disponibile un account Jira reale, quel percorso resta non verificato.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo, su
un elemento vero: elenco stati recuperato dal processo del progetto (New, Active, Ready for
test, Closed, Removed con i colori di Azure DevOps), passaggio da "Ready for test" ad
"Active" con aggiornamento immediato di tooltip, colore della barra e barra laterale, e
ritorno allo stato iniziale con l'annullamento — entrambe le scritture registrate nel log.

## v1.17.42 (Luglio 2026)
**FEATURE - Cambio sprint direttamente dal tooltip di una barra**

**Cosa cambia**:

*Spostare un elemento in un altro sprint.* La riga "Sprint" del tooltip è diventata
modificabile, come già l'assegnatario: si apre l'elenco delle iterazioni del progetto a cui
quell'elemento appartiene, ciascuna con le proprie date, filtrabile mentre si scrive, e un
bottone con la spunta conferma. La modifica viene scritta subito sul provider — su Azure
DevOps cambia l'Iteration Path del work item — e si annulla con Ctrl+Z come qualsiasi altra
modifica.

L'elenco proposto è sempre e solo il calendario del progetto di quell'elemento, mai una lista
globale: lo stesso "Sprint 1" esiste in progetti diversi con date completamente diverse, e
mostrarli insieme sarebbe un invito a sbagliare. Le date accanto a ogni voce servono allo
stesso scopo, oltre a rendere evidente se si sta spostando un elemento nel passato.

*Aggiornamento immediato.* Dopo la conferma l'elemento viene riletto dal provider e la vista
ricostruita: la riga mostra subito il nuovo sprint. Per un elemento senza date proprie — che
quindi le ereditava dallo sprint — anche la barra si sposta da sola sul nuovo periodo. Se il
filtro Sprint è attivo, la riga può uscire dalla vista, perché non lo soddisfa più.

*Altri provider.* La scrittura dello sprint è una capacità opzionale del contratto provider,
come già le dipendenze e l'assegnatario: la riga resta di sola lettura dove il provider non la
espone, o dove il progetto non ha un calendario di iterazioni da cui scegliere. Oltre ad Azure
DevOps è stata predisposta anche per Jira, tramite l'endpoint Agile che sposta una issue in
uno sprint; non essendo disponibile un account Jira reale, quel percorso resta non verificato,
come tutto il resto dell'adattatore Jira.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo, su
un elemento vero: spostato da Sprint 8 a Sprint 9, riletto con il nuovo sprint mostrato nel
tooltip, e riportato a Sprint 8 con l'annullamento — entrambe le scritture registrate nel log.

## v1.17.41 (Luglio 2026)
**UX IMPROVEMENT - Capacità con date nella lingua scelta e sprint in intestazione, pannelli
laterali richiudibili**

**Cosa cambia**:

*Intestazioni della Capacità.* Le colonne della tabella indicavano la settimana con un crudo
"07-20", un formato che metà del mondo legge al contrario. Ora la data di inizio settimana
segue il formato della lingua selezionata — "20 lug" in italiano, "Jul 20" in inglese — e
cambia immediatamente cambiando lingua, senza riaprire nulla. Sotto la data compare inoltre lo
sprint che copre quella settimana, così una colonna dice a colpo d'occhio non solo quando, ma
anche in quale iterazione ci si trova. Quando una settimana è a cavallo di due sprint viene
mostrato quello che la copre di più, e vengono considerati soltanto gli sprint dei progetti
attualmente selezionati.

*Pannelli laterali richiudibili.* Sia l'elenco Epic / Feature / User Story sia la colonna dei
widget agganciati hanno un bottone che li riduce a una sottile striscia, restituendo tutto lo
spazio al diagramma, e li riapre alla larghezza che avevano prima. Lo stato viene ricordato
tra un avvio e l'altro. La striscia resta volutamente visibile e cliccabile: un pannello
chiuso del tutto porterebbe via anche il modo di riaprirlo, dato che sia il bottone sia la
maniglia di ridimensionamento vivono al suo interno.

*Correzioni emerse durante la verifica.* Il tasto Esc non chiudeva le finestre Capacità e
Dipendenze, a differenza di tutte le altre; ora sì.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo:
intestazioni in italiano e in inglese con i rispettivi formati e lo sprint sotto la data,
aggiornamento immediato al cambio lingua, chiusura e riapertura di entrambi i pannelli con il
diagramma che si ridimensiona di conseguenza.

## v1.17.40 (Luglio 2026)
**UX IMPROVEMENT - Larghezze decise da chi usa l'app: colonna dei widget ridimensionabile e
barra laterale senza limite fisso**

**Cosa cambia**:

*Colonna dei widget ridimensionabile.* La colonna di destra che ospita i widget agganciati si
allarga e si restringe trascinandone il bordo sinistro, esattamente come la barra laterale di
sinistra. La larghezza scelta viene ricordata tra un avvio e l'altro, e la tabella della
Capacità si ridisegna sullo spazio nuovo mostrando più settimane quando la colonna si allarga.

*Barra laterale senza tetto fisso.* L'elenco Epic / Feature / User Story si fermava a 640
pixel, una soglia decisa in fase di sviluppo che con titoli lunghi restava stretta. Il limite
è ora relativo alla finestra: si può arrivare all'85% della sua larghezza. Non è illimitata di
proposito — la maniglia di ridimensionamento vive sul bordo destro della barra, quindi una
barra a tutto schermo porterebbe via anche il modo di rimpicciolirla.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo:
colonna dei widget portata da 340 a 683 pixel con la tabella Capacità che si è ridisegnata
sulle settimane in più e il diagramma che si è ristretto di conseguenza, valore ritrovato nelle
impostazioni salvate; barra laterale portata a 1022 pixel, ben oltre il vecchio limite.

## v1.17.39 (Luglio 2026)
**FEATURE - Le frecce di dipendenza diventano navigabili: salto animato tra i due elementi
collegati e tipo di legame esplicito**

**Cosa cambia**:

*Saltare da un capo all'altro di un collegamento.* Cliccando una freccia di dipendenza la
vista si sposta sull'altro elemento collegato con una breve animazione con rimbalzo, e un
messaggio conferma su quale elemento si è arrivati; ricliccando la stessa freccia si torna
indietro. Si può così percorrere una catena di dipendenze avanti e indietro senza cercare a
mano dove sia finito il predecessore, che nella maggior parte dei casi sta fuori dalla
porzione di timeline inquadrata — è il motivo per cui una freccia usciva dal bordo dello
schermo senza portare, in pratica, da nessuna parte. Se l'elemento collegato non è tra le
righe visibili perché escluso da un filtro o nascosto sotto un genitore collassato, viene
detto esplicitamente invece di lasciare il click senza effetto.

*Tipo di legame.* Il riquadro che compare passando il mouse su una freccia ora dichiara anche
di che tipo è la dipendenza — fine → inizio (finish-to-start) — e da quale provider proviene
il collegamento. È l'unico tipo che l'applicazione crea, ed è la semantica dei legami nativi
su cui si appoggia (Predecessore/Successore su Azure DevOps, "Blocks" su Jira): dichiararlo
evita di doverlo dedurre dalla forma della freccia. Lo stesso riquadro ricorda che la freccia
è cliccabile, e il puntatore cambia forma quando ci passa sopra.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo,
su una dipendenza vera tra due elementi del backlog: comparsa del tipo e dei due titoli al
passaggio del mouse, salto animato al predecessore con messaggio di conferma, e ritorno al
successore al click successivo.

## v1.17.38 (Luglio 2026)
**BUG FIX + FEATURE - Tooltip che mancava su 1 barra su 8, riassegnazione dal tooltip,
dipendenze leggibili, widget agganciabili**

**Cosa cambia**:

*Il tooltip mancante.* Passando il mouse su alcune barre non compariva nulla. Riguardava
ogni elemento senza una data di fine propria: quelli disegnati come segnaposto di 7 giorni e
quelli che arrivano alla sola Target Date — 1.577 elementi su 12.246 nel dataset reale su cui
è stato riprodotto il problema, cioè circa una barra su otto. Il tooltip veniva effettivamente
aperto, ma posizionato fuori dalla finestra: il calcolo della sua posizione usava la data di
fine grezza, che per quelle barre è assente, e una data assente non produce un errore
evidente bensì il 1° gennaio 1970, cioè una coordinata di centinaia di migliaia di pixel a
sinistra dello schermo. Ora la posizione usa la stessa data di fine effettiva con cui la
barra viene disegnata.

*Riassegnazione dal tooltip.* La riga "Assegnatario" del tooltip è diventata cliccabile: si
apre un campo di ricerca con l'elenco delle persone già presenti nei dati caricati, filtrato
mentre si scrive, e un bottone con la spunta per confermare. La modifica viene scritta subito
sul provider e si annulla con Ctrl+Z come qualsiasi altra. È una capacità opzionale del
contratto provider: oggi la implementa Azure DevOps, e dove manca la riga resta informativa
come prima.

*Dipendenze leggibili.* Passando il mouse su una freccia di collegamento, la spezzata si
accende in arancione con un alone e un messaggio indica quali due elementi collega, con i
titoli veri. Dove più frecce si incrociano non era possibile capire quale linea si stesse
seguendo.

*Widget agganciabili.* La finestra Capacità ha ora un bottone "Aggancia a destra" che sposta
la tabella in una colonna laterale permanente: il Gantt si restringe invece di essere coperto,
e il contenuto si aggiorna da solo a ogni cambio di filtri o di assegnazione. La colonna è
pensata come area dei widget agganciati, di cui la Capacità è il primo.

*Riconoscibilità delle righe.* Nella barra laterale anche User Story e Task mostrano l'icona
del proprio tipo: prima l'avevano solo Epic e Feature, cioè le due categorie meno numerose.

*Sostieni sempre raggiungibile.* Il bottone è stato spostato nella testata accanto alle
statistiche, così resta visibile qualunque scheda sia attiva e anche con la barra
multifunzione compressa.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo:
comparsa del tooltip su una barra segnaposto che prima non ne mostrava alcuno, riassegnazione
di un elemento reale con successiva conferma dell'annullamento (entrambe le scritture
registrate nel log), evidenziazione di una freccia di dipendenza reale, aggancio e sgancio
del widget Capacità con il canvas ridimensionato di conseguenza, icone di tipo sulle righe e
bottone Sostieni in testata. L'aggiornamento automatico del widget agganciato è stato
osservato al cambio dei filtri; il ricalcolo immediato dopo una riassegnazione passa dalla
stessa funzione ma non è stato osservato produrre un numero diverso a schermo.

## v1.17.37 (Luglio 2026)
**UX IMPROVEMENT - Barra multifunzione a schede, percorso critico che risponde, palette
delle barre legata al tema**

**Cosa cambia**:

*Barra multifunzione a schede.* La barra in alto raccoglieva una ventina di comandi in
un'unica fila piatta, senza raggruppamenti, che già sotto i 1600 pixel andava a capo su due
righe. I comandi sono ora organizzati in quattro schede — Home (filtri, gerarchia,
navigazione, annulla/ripristina), Analisi (percorso critico, capacità, baseline), Condividi
(esportazione e viste salvate) e App (tema, impostazioni, guida, sostegno) — con bottoni a
icona grande ed etichetta, raccolti in gruppi con didascalia. La testata resta sempre
visibile con le statistiche del piano. Doppio click su una scheda (o la freccetta in alto a
destra) comprime la fascia dei comandi e restituisce l'altezza al Gantt: da compressa, un
click su una scheda la mostra al volo e si richiude da sola al primo click fuori. Scheda
attiva e stato compresso vengono ricordati tra un avvio e l'altro. L'intero ribbon è
costruito sulle variabili di tema, quindi si adatta da solo a tutti e 26 i temi disponibili
in entrambe le varianti chiara e scura.

*Percorso critico.* Il bottone accendeva un bordo arancione su una catena di barre che, in
pratica, non era quasi mai nella porzione di timeline inquadrata: dal punto di vista di chi
lo premeva non succedeva nulla di visibile. Ora ogni attivazione riporta quanti elementi
sono stati evidenziati e quanti giorni copre la catena, e la vista si sposta sul primo
elemento del percorso. Soprattutto, i due casi in cui un percorso critico non esiste
davvero vengono detti apertamente invece di essere lasciati interpretare: nessuna dipendenza
impostata tra le attività, oppure dipendenze presenti che però non formano una catena tra
gli elementi caricati. In entrambi i casi il messaggio indica come procedere.

*Palette delle barre.* Fino a oggi le barre usavano sempre gli stessi quindici pastelli,
identici su qualunque tema: un tema giallo e nero e un tema grigio caldo mostravano
esattamente gli stessi azzurrini. Nelle Impostazioni generali c'è ora la scelta della
palette, con anteprima dei colori reali: i pastelli classici (default invariato), sei
palette a tema — vivace, tenue, oceano, tramonto, foresta, monocromatica — e "Automatica",
che ricava i colori dalle tinte del tema attivo, così cambiando tema cambia anche il Gantt.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo
(4.636 elementi): navigazione tra le quattro schede, compressione ed espansione della
fascia comandi con il richiamo temporaneo, apertura dei menu a tendina dei filtri, messaggi
del percorso critico e cambio di palette con aggiornamento immediato delle barre. Durante la
verifica è emerso e stato corretto un difetto di questa stessa release: la fascia comandi
tagliava i menu a tendina dei filtri al proprio bordo inferiore.

## v1.17.36 (Luglio 2026)
**UX IMPROVEMENT - Il Gantt si spiega da solo: indicatori con spiegazione, guida in linea
ridisegnata, navigazione orizzontale su macOS**

**Cosa cambia**:

*Navigazione orizzontale su macOS.* Su Mac, Ctrl+clic è il clic secondario di sistema: la
gesture documentata per spostarsi nel tempo faceva quindi comparire il menu contestuale
nativo del webview — una sola voce, "Reload", che per giunta avrebbe ricaricato l'app
buttando via tutto il backlog già scaricato. Quel menu non compare più sull'area dell'app
(resta dove serve davvero: nei campi di testo per copia/incolla, e in debug mode per
l'ispettore). Alla stessa gesture si aggiungono due alternative comode su Mac: Cmd +
trascinamento e trascinamento con il tasto destro del mouse.

*Ogni indicatore della barra ha una spiegazione.* Il tooltip di una barra ha una nuova
sezione "Cosa vedi su questa barra" che elenca, in linguaggio esplicito, solo le situazioni
che riguardano davvero quell'elemento: ritardo, durata sconosciuta, fine dedotta dalla
target, barra aggregata dai figli, riga Task, milestone, target date, scostamento dalla
baseline, percorso critico, avanzamento. I segni disegnati fuori dalla barra — la fascia
rossa tratteggiata con il triangolo di avviso che arriva fino a oggi, l'intervallo
tratteggiato della target, la barra fantasma della baseline — non erano raggiungibili dal
tooltip perché stanno oltre i bordi della barra: ora hanno una spiegazione dedicata che
compare passandoci sopra il mouse, con i dati concreti del caso (data di fine prevista,
giorni di ritardo, stato dell'elemento).

*Guida in linea ridisegnata.* Da colonna stretta di testo piccolo a finestra larga su due
colonne: indice laterale con tutte le sezioni ed evidenziazione di quella che si sta
leggendo, ricerca live che filtra le sezioni mentre si scrive, corpo del testo più grande e
con maggiore interlinea. Nuova sezione "Legenda delle barre" con la legenda visiva completa
di ogni segno del Gantt.

**Perché**: gli indicatori grafici delle barre (fascia di ritardo, tratteggi, barra
fantasma, bordo del percorso critico, striscia di avanzamento) esistevano da diverse
versioni ma non erano nominati da nessuna parte nell'interfaccia: l'unico modo per
capirli era indovinare. La spiegazione viene ora ricavata dagli stessi dati che decidono
il disegno della barra, quindi non può divergere da ciò che si sta guardando.

**Note**: verificato dal vivo sull'organizzazione Azure DevOps reale usata per lo sviluppo
(4.636 elementi, livello "Fino a Task"): spiegazione del ritardo al passaggio del mouse
sulla fascia rossa, sezione esplicativa nel tooltip di una barra, guida ridisegnata con
indice, ricerca e legenda, spostamento orizzontale sia con Ctrl+trascinamento sia con il
tasto destro, e assenza del menu contestuale nativo in entrambi i casi.

## v1.17.35 (Luglio 2026)
**FEATURE + BUG FIX - Backlog TODO 50: User Story annidate dentro altre User Story, Task
visibili come righe nella timeline**

**Segnalato/richiesto dall'utente**: "1) quando sposto una user story dentro un'altra user
story vedo che la cosa non accade — il flusso corretto sarebbe verificare se sto spostando
l'item dentro un altro, controllare se ha già un parent, rimuoverlo, e associare il nuovo
parent. 2) vorrei vedere anche i task contenuti nella user story, espandendola come per le
altre gerarchie, con possibilità di nasconderli dal menu Livello."

**Causa del bug (1)**: trascinare una User Story sopra un'altra User Story calcolava il nuovo
parent come "lo stesso parent della User Story bersaglio" (diventa un fratello) invece di "la
User Story bersaglio stessa" (diventa un figlio) — quando le due User Story condividevano già
lo stesso parent (il caso più comune), il calcolo risultava identico al parent attuale e il
drop veniva scartato silenziosamente come no-op. La scrittura verso Azure DevOps
(`setParent`) gestiva già correttamente rimozione del vecchio parent + aggiunta del nuovo,
quindi non serviva alcuna modifica lì.

**Fix (1)**: trascinare un elemento sopra QUALSIASI riga (Epic, Feature o User Story) ora lo
rende figlio di quella riga, in modo uniforme — esattamente l'algoritmo descritto.

**Feature (2)**: nuova opzione "Fino a Task" nel menu Livello. I Task vengono mostrati come
righe annidate sotto la loro User Story (o Epic/Feature) genitore, con barra trascinabile
come qualsiasi altro elemento foglia — ma NON contribuiscono al calcolo delle date/effort
aggregate del genitore (che continua a usare le proprie date dirette), per non alterare il
comportamento esistente quando i Task vengono semplicemente mostrati o nascosti. Le azioni
multiple (selezione + spostamento in blocco) restano intenzionalmente limitate alle User
Story, come oggi.

**Verificato solo tramite ispezione del codice e dei dati**, non con interazione dal vivo su
questa release specifica — su richiesta esplicita dell'utente, che effettuerà lui stesso il
test manuale. Confermato che il dataset reale contiene 7.205 Task con `parentId` validi verso
le rispettive User Story, e che l'app carica senza errori con la nuova opzione di Livello
selezionata (4200+ righe visibili, nessun crash). Il flusso di trascinamento/riparent non è
stato esercitato dal vivo in questa release.

## v1.17.34 (Luglio 2026)
**CRITICAL FIX - Backlog TODO 49: Azure DevOps non caricava più nulla su organizzazioni grandi
— causa reale trovata e risolta**

**Segnalato dall'utente**, con un log reale dalla propria macchina Windows: "continuo a vedere
che le nuove versioni tirano giù i dati di Azure, ma non vedo nulla nel Gantt" — il log
mostrava caricamenti che finivano sempre in timeout dopo 180 secondi, sia per Azure DevOps che
per Jira.

**Causa reale trovata dal vivo** (non la stessa ipotizzata nelle due release precedenti):
l'endpoint di fetch a blocchi di Azure DevOps (`workitemsbatch`) **non accetta `fields` e
`$expand` nella stessa richiesta** — Azure Devops risponde con un errore
"ConflictingParametersException". La chiamata introdotta con TODO 44 per leggere le
dipendenze (`$expand: 'relations'`) veniva però inviata SEMPRE insieme a `fields`, quindi
OGNI SINGOLO blocco di item falliva con questo errore — non per problemi di accesso o
permessi. Il meccanismo di recupero esistente (bisezione ricorsiva del blocco) interpretava
questo come "alcuni id non sono accessibili" e si spezzava in due, poi ancora in due, fino a
richiedere gli item UNO PER UNO — per un'organizzazione con 12.500+ item, questo significa
migliaia di richieste HTTP individuali invece di poche decine di blocchi, superando
ampiamente i 180 secondi di timeout ad ogni tentativo. Il messaggio "12500 work items not
found or inaccessible" nei log era quindi fuorviante: non erano davvero inaccessibili, era la
richiesta stessa a essere strutturalmente malformata.

**Fix**: separate le due richieste per blocco (una per i campi, una per le relazioni/
dipendenze), unite lato client per id — nessun'altra modifica al comportamento, solo una
richiesta in più per blocco invece di una richiesta rotta. Corretto anche un bug correlato:
il refresh mirato di un singolo item dopo una scrittura (introdotto in v1.17.33) non
richiedeva le relazioni, quindi cancellava silenziosamente le dipendenze di un item ogni
volta che veniva aggiornato — incluso subito dopo aver aggiunto la dipendenza stessa.
Migliorata anche la velocità del calendario sprint di Jira (i "board" di un progetto vengono
ora recuperati in parallelo invece che uno alla volta).

**Verificato dal vivo in modo rigoroso** contro l'organizzazione Azure DevOps reale
dell'utente (la stessa che appare nel log allegato): prima del fix, ogni tentativo di
caricamento falliva dopo 180 secondi con centinaia di bisezioni. Dopo il fix: **0
bisezioni**, **12.528/12.528 item recuperati con successo** (nessuno davvero inaccessibile),
caricamento completo in **10,5 secondi** invece di fallire dopo 3 minuti. Il Gantt ora mostra
correttamente 5 progetti, 102 Epic e migliaia di User Story reali — dati che prima non erano
mai arrivati a comparire.

## v1.17.33 (Luglio 2026)
**BUG FIX - Backlog TODO 48: refresh mirato mancante dopo alcune modifiche (bisogna aspettare
il refresh automatico ogni 2 minuti per vederle riflesse)**

**Segnalato dall'utente**: "quando sposto una data, o muovo una barra o faccio qualsiasi tipo
di modifica che impattano un item, per quell'item voglio che riesegui una lettura dello stato
dal provider ed aggiorni la situazione grafica nell'app. Questo perché non è possibile dover
aspettare un refresh dopo 2 minuti per vedere concretizzata una modifica ad un item."

**Causa**: esiste già dal TODO 10.3 un meccanismo di refresh mirato (`refreshNodeFromAdo`) che
rilegge lo stato autoritativo di UN item dal provider subito dopo una scrittura, senza
aspettare il prossimo poll in background — ma era cablato solo su alcuni percorsi di
scrittura (trascinamento di una barra, rinomina inline, riassegnazione del parent, creazione
rapida), tutti introdotti prima del TODO 44. I percorsi di scrittura aggiunti con TODO 44 —
spostamento date in blocco (azioni multiple) e aggiunta/rimozione di una dipendenza — non lo
richiamavano affatto. Peggio ancora, nemmeno l'annulla/ripristina (undo/redo) di un
trascinamento data o di una rinomina lo richiamava, anche se quei percorsi ESISTEVANO da
prima del TODO 44: solo la modifica "in avanti" veniva seguita da un refresh mirato, il suo
annullamento no.

**Fix**: aggiunta la chiamata al refresh mirato in tutti i punti mancanti — annulla/ripristina
di uno spostamento data, annulla/ripristina di una rinomina, applicazione E annulla/ripristina
dello spostamento date in blocco (per ogni elemento coinvolto), aggiunta/rimozione di una
dipendenza (e il loro annulla/ripristina, che condividono la stessa funzione). Ogni modifica
che scrive su un provider ora aggiorna la vista con lo stato autoritativo subito dopo, non più
solo un sottoinsieme dei casi.

**Verificato dal vivo** con un vero elemento Trello: applicato uno spostamento date in blocco
e confermato nel log ("targeted refresh OK for #...") che il refresh mirato scatta subito
dopo la scrittura; annullata la stessa modifica e confermato che il refresh mirato scatta
anche dopo l'annullamento — prima di questo fix non accadeva in nessuno dei due casi.

## v1.17.32 (Luglio 2026)
**BUG FIX - Backlog TODO 47: dati che spariscono dal Gantt dopo un refresh fallito, ESC che
scarta tutto invece di mostrare quanto già caricato**

**Segnalato dall'utente**: "1) Sto provando a caricare ancora azuredevops, il PAT tira giù dei
dati ma poi nel Gantt non vedo nulla. 2) Quando sta caricando qualcosa di molto grande (Jira)
e interrompo premendo ESC, mi dice che i dati sono stati mantenuti ma in realtà non carica
nulla — mi aspetterei che caricasse almeno le storie/feature/epic già caricate fino a quel
momento."

**Causa 1 (dati che spariscono)**: `loadFromADO()` sostituiva SEMPRE l'intero `ALL_NODES` con
i soli nodi arrivati in QUESTO tentativo — se un provider falliva (anche solo per un errore di
rete transitorio, o il refresh automatico ogni 2 minuti in background), i suoi nodi
precedentemente caricati con successo venivano cancellati dalla vista, senza alcun avviso
visibile (i refresh in background non mostrano toast di errore). Un log reale ha mostrato
esattamente questa sequenza: un caricamento riuscito ("loaded 31 nodes from Azure DevOps +
Trello") seguito, pochi minuti dopo, da un fallimento silenzioso di Azure DevOps che ha
azzerato tutti quei dati dalla vista.

**Fix 1**: se un provider fallisce in un dato tentativo, i suoi nodi già caricati in
precedenza vengono ora mantenuti nella vista invece di sparire — un errore transitorio non
cancella più dati validi.

**Causa 2 (ESC scarta tutto)**: il meccanismo di annullamento (TODO 43) confrontava la
"generazione" del caricamento con un contatore globale che si incrementa a OGNI nuovo
tentativo — non solo quando qualcosa di più recente aveva effettivamente sostituito i
risultati. Il caricamento abbandonato dopo ESC continua comunque a scaricare i dati in
background (non esiste un vero abort di rete); quando finiva, i suoi risultati venivano
scartati SEMPRE, anche se nel frattempo non era arrivato nulla di più aggiornato — quindi
l'utente non vedeva mai comparire i dati che il caricamento era comunque riuscito a
recuperare.

**Fix 2**: il confronto ora distingue "annullato ma niente di più recente è ancora arrivato"
(i risultati vengono comunque applicati, silenziosamente, appena pronti) da "davvero superato
da un caricamento più recente già applicato" (in quel caso, e solo in quel caso, i risultati
vengono scartati). Il messaggio dopo ESC è stato aggiornato per riflettere il comportamento
reale ("...il caricamento continua in background e si aggiornerà da solo al termine") invece
di lasciar intendere che nulla sarebbe più successo.

**Verificato dal vivo**: confermato che l'app continua a caricare/avviarsi correttamente dopo
le modifiche, e che un fallimento di Azure DevOps (riprodotto dal vivo con il PAT reale
dell'utente, attualmente con accesso ridotto sull'org) viene gestito correttamente mostrando
comunque il resto dei dati senza errori. **Non riprodotta dal vivo end-to-end** la sequenza
esatta "ESC durante un caricamento lungo → i dati arrivano comunque dopo" — in questo
ambiente Azure DevOps fallisce rapidamente (non c'è più un caricamento abbastanza lungo da
annullare a metà) e non è configurato alcun account Jira reale; la correttezza della logica è
stata verificata leggendo con attenzione il codice e il suo flusso, non osservando l'esatto
scenario riportato dall'utente. Consigliato un nuovo test da parte dell'utente stesso, che ha
condizioni reali (un caricamento Jira effettivamente lungo) per confermare pienamente il fix 2.

## v1.17.31 (Luglio 2026)
**UX IMPROVEMENT - Backlog TODO 46: rendere visibili ovunque le feature di baseline e TODO 44**

**Nuova regola di processo**: da questa release in poi, ogni feature utente-visibile deve
includere anche guida in linea, sito e (quando pertinente) tour guidato nella STESSA release
del codice — non come lavoro successivo (vedi Fase 0bis in `docs/RELEASE_PROCESS.md`). Questa
release applica la regola retroattivamente alle 9 feature già rilasciate senza questo passo:
baseline (v1.17.29), percorso critico, dipendenze, capacità, milestone, viste salvate, azioni
multiple, undo/redo, colorazione configurabile (v1.17.30).

**Guida in linea**: 9 nuove sezioni nella guida (bottone "?" in toolbar), una per ciascuna
feature, tradotte in tutte le 8 lingue.

**Tour guidato**: aggiunto un solo step riepilogativo che menziona collettivamente i nuovi
strumenti avanzati e rimanda alla guida per i dettagli — scelta deliberata per non allungare
un tour pensato per restare breve (6→7 step, non 6→15).

**Sito** (`gantt-ai.fly.dev`): 9 nuove card nella sezione "Features", e 5 nuove clip animate
nella galleria — registrazioni VERE (mai sintetiche) ottenute pilotando l'app reale con un
dataset interamente fittizio (4 provider fake — Azure DevOps, Jira, Trello, GitLab — con nomi
di progetto ed elementi inventati, mai dati reali di clienti). Le clip mostrano: più provider
sulla stessa timeline con percorso critico e linee di dipendenza, la vista Capacità, il
salvataggio di una vista, le azioni multiple con annulla/ripristina reali, e la colorazione
configurabile delle barre.

## v1.17.30 (Luglio 2026)
**BUG FIX + FEATURE - Backlog TODO 43 e TODO 44: fix sync Jira/ESC, percorso critico, dipendenze,
capacità, milestone, viste salvate, azioni multiple, undo/redo, colorazione configurabile**

**BUG FIX (TODO 43) — l'overlay di caricamento ricompariva dopo aver annullato con ESC**:
causa reale, il callback di progresso di `loadFromADO` non teneva conto della cancellazione —
anche dopo che ESC incrementava il "generation counter" e nascondeva l'overlay, la promise del
provider ormai abbandonata continuava a girare in background e il suo callback di progresso
richiamava comunque `setLoading(true, ...)`, facendo ricomparire l'overlay. Fix: il callback
ora cattura la generation al momento della chiamata e si disattiva se non corrisponde più a
quella corrente. Risolto anche il secondo sintomo segnalato ("sync Jira bloccata sul recupero
sprint"): il fetch del calendario sprint per progetto ora ha un timeout complessivo di 60s
(prima i timeout erano solo per singola richiesta, insufficienti quando tante richieste veloci
si accumulano su un progetto con molte iterazioni).

**FEATURE — tutte le 8 funzioni rimaste del TODO 44** (lista di feature proposte in una sessione
precedente, sviluppate per intero su richiesta esplicita dell'utente):

- **Percorso critico**: bottone in toolbar che evidenzia con un bordo colorato la catena più
  lunga di elementi collegati da dipendenze (algoritmo CPM semplificato — DFS memoizzata sulla
  durata, con guardia anti-ciclo). Richiede che esistano dipendenze impostate tra i task.
- **Dipendenze tra attività**: predecessori/successori impostabili direttamente da Gantt AI, con
  scrittura verso il provider — implementato per Azure DevOps (relazione nativa
  `System.LinkTypes.Dependency-Reverse`) e Jira (issue link di tipo "Blocks"); sugli altri
  provider la UI segnala esplicitamente che le dipendenze non sono supportate invece di fallire
  silenziosamente. Le catene di dipendenza abilitano anche il calcolo del percorso critico e
  disegnano linee di collegamento tra le barre nel Gantt.
- **Vista Capacità**: bottone "Capacità" apre una tabella settimanale del carico di lavoro
  stimato per assegnatario (ore ripartite sulla durata di ciascun elemento assegnato), con
  soglia configurabile e celle colorate in base al superamento.
- **Milestone**: un elemento foglia con data di inizio e fine coincidenti viene ora disegnato
  come rombo (diamante) con etichetta compatta, invece che come barra piatta.
- **Viste salvate**: menu "Viste" per salvare la combinazione corrente di filtri (progetti,
  epic, stato, livello, sprint) con un nome, e riapplicarla in un click.
- **Azioni multiple (bulk)**: click su una riga User Story la seleziona, Ctrl/Cmd-click aggiunge
  alla selezione, Shift-click seleziona un intervallo; una barra flottante permette di spostare
  le date di tutti gli elementi selezionati con un'unica scrittura per elemento.
- **Annulla/ripristina (undo/redo)**: bottoni dedicati (e Ctrl+Z / Ctrl+Shift+Z) per annullare e
  ripetere trascinamento date, rinomina inline, spostamento date bulk e aggiunta/rimozione
  dipendenze — ogni annullamento ripete la scrittura reale verso il provider, non è solo uno
  stato locale.
- **Colorazione configurabile**: nelle impostazioni generali, le barre possono ora essere
  colorate per elemento (comportamento di sempre), per assegnatario, per tag o per un campo
  custom a scelta.

**Verificato dal vivo** con dati reali (workspace Trello autenticato): aperta l'app in modalità
sviluppo, cliccati direttamente tutti i nuovi bottoni di toolbar. Confermati funzionanti con
interazione reale: toggle Percorso critico (stato "on"/"off" senza errori), modale Capacità
(incluso lo stato vuoto quando non ci sono elementi con date/effort validi), Viste salvate
(salvataggio, toast di conferma, ricomparsa nel menu, cancellazione), Azioni multiple + Undo/Redo
insieme — selezionato un elemento reale, applicato uno spostamento date che ha scritto
davvero su Trello, poi Annulla e Ripristina hanno rieseguito la scrittura inversa/diretta reale
con toast di conferma corretti ("Annullato: spostamento date di 1 elementi" /
"Ripristinato: ..."). Verificata anche l'apertura del menu a tendina "Colora barre per" con le 4
opzioni attese. Non verificate con interazione diretta in questa sessione (solo revisione del
codice): il pannello dipendenze (richiede hover sul tooltip di una barra) e l'effetto visivo del
cambio di colorazione sulle barre reali — nessun errore riscontrato nei punti toccati, ma senza
osservazione diretta di questi due sotto-casi specifici. Le scritture di dipendenze verso Jira
restano nella categoria "provider non verificato dal vivo" di questo progetto (nessun'istanza
Jira reale disponibile in questo ambiente), a differenza di Azure DevOps e Trello.

## v1.17.29 (Luglio 2026)
**FEATURE - Backlog TODO 44: baseline / confronto del piano**

**Nuova funzione**: un bottone "Baseline" in toolbar permette di salvare uno scatto del piano
attuale (le date di ogni elemento) in qualsiasi momento. Attivando il confronto, ogni barra
del Gantt mostra anche una "barra fantasma" tratteggiata grigia nella posizione della
baseline salvata — se le date non sono cambiate, il fantasma resta completamente coperto
dalla barra reale; se il piano è slittato o anticipato, il fantasma sbuca da uno dei due lati
mostrando visivamente lo scostamento, senza bisogno di spazio aggiuntivo nella riga.

La baseline è indipendente dai ricaricamenti live: una volta salvata resta ferma finché non
la sostituisci tu con un nuovo salvataggio o la cancelli esplicitamente. Puoi
mostrare/nascondere il confronto in qualsiasi momento senza perdere la baseline salvata.

**Verificato dal vivo** con dati reali: creato uno scarto di test tra le date reali di un
elemento e una baseline simulata, confermato che la barra fantasma appare esattamente nella
posizione attesa, visivamente distinta dalla barra reale.

## v1.17.28 (Luglio 2026)
**FEATURE + BUG FIX - Backlog TODO 42: redesign barre Gantt, ID reale, annulla sync con ESC, correzione nitidezza**

**Redesign barre**: le barre ora mostrano l'identificativo come "tag" con solo il bordo
disegnato (sfondo trasparente, si vede il colore della barra sotto), angoli leggermente
arrotondati, su una riga propria in alto — il titolo va sulla riga sotto. Mostrato l'ID reale
del provider quando disponibile (es. la chiave Jira "PROJ-1234", quella nell'URL) invece
del solo numero interno — vale sia per le barre che per la sidebar e il tooltip. Il testo
ora resta sempre leggibile anche con zoom molto ridotto: prima, quando non c'era spazio
nemmeno per i puntini di sospensione, il testo spariva del tutto — ora si vede sempre almeno
un carattere.

**Correzione nitidezza**: trovata la causa reale dei bordi "sfumati come in CGI" — il disegno
del Gantt non teneva conto della risoluzione effettiva dello schermo (specialmente su
schermi ad alta densità come i Mac Retina), costringendo il browser a ingrandire un'immagine
a bassa risoluzione. Corretto: ora tutto il disegno è nitido, non solo il titolo.

**Barra segnaposto per date mancanti**: gli elementi con solo data di inizio (nessuna fine né
data target) prima sparivano completamente dal Gantt. Ora mostrano comunque una barra di
almeno 7 giorni, con uno stile a sfumatura/tratteggio distinto per far capire chiaramente che
la durata è indicativa, non reale.

**Annulla sincronizzazione con ESC**: se una sincronizzazione (es. da Jira) resta bloccata o
è solo più lenta del previsto, premendo ESC ora si esce subito dalla schermata di
caricamento, mantenendo i dati precedenti — senza dover chiudere e riaprire l'app.

**Verificato dal vivo** con dati reali (screenshot ravvicinati del nuovo disegno delle barre,
inclusa la barra segnaposto, effettivamente osservata su un elemento reale del tuo backlog) —
non solo letto come codice.

## v1.17.27 (Luglio 2026)
**BUG FIX - Backlog TODO 42: gerarchia Epic→Story mancante su progetti Jira "classic"**

**Segnalato dall'utente**: sincronizzando un progetto Jira, le Epic venivano scaricate ma
apparivano vuote — nessuna User Story/Task/Bug annidata sotto, nonostante esistessero
davvero lato Jira.

**Causa**: Jira ha due modi diversi di collegare una Epic ai suoi figli, a seconda del tipo
di progetto. Nei progetti "team-managed" (i più recenti) si usa un campo `parent` standard,
già gestito. Nei progetti "classic" (probabilmente il caso di questo progetto) si usa invece
un campo personalizzato chiamato "Epic Link", il cui identificativo tecnico varia da
un'installazione Jira all'altra — non era mai stato gestito.

**Fix**: il campo "Epic Link" viene ora individuato automaticamente (non con un id fisso, che
varierebbe da installazione a installazione, ma cercando il tipo di campo standard di Jira
per questo scopo, stabile su qualunque istanza) e usato come alternativa quando il campo
`parent` standard non è presente — la gerarchia Epic→Story→Task ora si ricostruisce
correttamente anche sui progetti "classic".

**Trasparenza**: corretto e verificato con test mirati sulla logica (simulando dati realistici
di un progetto classic), ma non è stato possibile verificarlo dal vivo contro un'istanza Jira
reale in questo ambiente — resta da confermare con la tua prossima sincronizzazione.

## v1.17.26 (Luglio 2026)
**UX IMPROVEMENT - Backlog TODO 41: velocità zoom orizzontale invertita**

**Richiesto dall'utente**: lo zoom orizzontale (Ctrl+scroll) era veloce di default e più
rapido ancora tenendo premuto Shift (TODO 11). L'esperienza migliore è il contrario: veloce
di default, più preciso/lento con Shift premuto.

**Fix**: invertita la combinazione — Ctrl+scroll da solo ora è la modalità veloce, Ctrl+Shift+
scroll quella precisa. Aggiornato anche il testo della guida in-app in tutte le 8 lingue.

## v1.17.25 (Luglio 2026)
**BUG FIX - Backlog TODO 40: sync Jira poteva bloccarsi, chiusura finestra Windows ancora lenta**

**Segnalato dall'utente**: 1) sincronizzando un progetto Jira, il caricamento si è bloccato
sulla dicitura "calendario sprint" senza andare più avanti, costringendo a chiudere e
riaprire l'app; 2) su Windows la finestra rimane visibile per almeno 5 secondi dopo aver
cliccato sulla X, nonostante il fix precedente (TODO 29).

**Causa 1 (sync Jira)**: il calendario sprint di ogni progetto veniva scaricato uno alla
volta, in sequenza — un singolo progetto lento o con una board irraggiungibile bloccava tutti
quelli successivi, e il messaggio di caricamento veniva aggiornato solo una volta all'inizio
del ciclo, quindi un caricamento semplicemente lento sembrava identico a uno bloccato per
sempre. In più, le chiamate di rete verso Jira Cloud (a differenza di quelle verso Server/
Data Center, già protette da un timeout nel processo `curl` sottostante) non avevano alcun
limite di tempo.

**Fix 1**: il calendario sprint di tutti i progetti ora si scarica in parallelo, non in
sequenza, con un messaggio di progresso aggiornato per ogni progetto completato; ogni
chiamata verso Jira ha ora un timeout esplicito di 30 secondi; il fallimento di un singolo
progetto non blocca più gli altri. Aggiunto anche un limite di sicurezza generale, a livello
di applicazione: se il caricamento di un provider qualsiasi non si conclude entro 3 minuti,
viene trattato come fallito invece di lasciare l'utente bloccato indefinitamente sulla
schermata di caricamento.

**Causa 2 (chiusura Windows)**: il timer di sicurezza esistente (pensato per forzare la
chiusura entro 5 secondi in caso di problemi) scattava sistematicamente proprio a 5 secondi
— segno che la chiusura "normale" dell'applicativo si bloccava sempre su Windows, mentre il
nascondimento immediato della finestra (già presente) funzionava correttamente.

**Fix 2**: su Windows, la chiusura ora salta direttamente al meccanismo di terminazione
forzata (comunque sicuro, dopo il salvataggio dei dati) invece di attendere quello
"normale" che si bloccava — e il timer di sicurezza generale è stato comunque abbassato da 5
a 2 secondi come ulteriore margine. macOS e Linux, dove il problema non si presentava, restano
invariati.

**Trasparenza**: entrambi i fix sono stati verificati con test mirati dove possibile (logica
isolata per Jira, avvio reale dell'app), ma non è stato possibile riprodurre né la sincronizzazione
Jira reale né la chiusura della finestra su una macchina Windows in questo ambiente — resta da
confermare con un test reale.

## v1.17.24 (Luglio 2026)
**BUG FIX - Strumenti di sviluppo si aprivano da soli su Windows**

**Segnalato dall'utente**: su Windows, la finestra degli strumenti di sviluppo (l'equivalente
della console di un browser) si apriva automaticamente ogni volta all'avvio dell'app.

**Causa**: un'impostazione (`enableInspector`) rimasta attiva dalla fase di sviluppo, mai
disattivata per la versione distribuita agli utenti. Su Windows, con questa impostazione
attiva, il motore usato per la finestra dell'app (WebView2) apre automaticamente gli
strumenti di sviluppo all'avvio invece di renderli solo disponibili su richiesta.

**Fix**: disattivata. Gli strumenti di sviluppo non fanno parte dell'esperienza pensata per
chi usa l'app, quindi la correzione corretta è disattivarli del tutto, non solo evitare
l'apertura automatica.

## v1.17.23 (Luglio 2026)
**CRITICAL FIX - Live-update su Windows: rilevamento cartella d'installazione poteva puntare a C:\Windows\System32**

**Segnalato dall'utente**: nel tentativo di aggiornamento successivo alla conferma del TODO
34, l'`updater.log` ha mostrato `installDir=C:\Windows\System32` — l'aggiornamento ha
tentato di estrarre i file dell'app dentro la cartella di sistema di Windows, fallendo solo
perché Windows nega la scrittura lì senza permessi di amministratore.

**Causa**: la stessa correzione che ha risolto il TODO 34 (riavviare l'app tramite Esplora
file/`explorer.exe` invece di avviarla direttamente) ha introdotto questo problema come
effetto collaterale — avviare un programma tramite `explorer.exe <percorso>` non imposta la
cartella di lavoro del nuovo processo sulla cartella dell'app stessa, e può impostarla per
default su `C:\Windows\System32`. Il rilevamento della cartella d'installazione si basava
proprio su questa cartella di lavoro (tramite il comando `cd`), quindi al ciclo di
aggiornamento SUCCESSIVO al primo riavvio via Esplora file, il rilevamento è risultato
sbagliato.

**Fix**: il rilevamento della cartella d'installazione su Windows non usa più la cartella di
lavoro del processo — ora legge direttamente dal sistema operativo il percorso reale
dell'eseguibile in esecuzione (tramite `Win32_Process.ExecutablePath`), un dato che Windows
riporta sempre correttamente indipendentemente da come il programma è stato avviato.
Aggiunto anche un controllo di sicurezza esplicito: se la cartella rilevata risultasse
comunque dentro `C:\Windows`, l'aggiornamento si ferma subito con un errore invece di
procedere, come rete di sicurezza aggiuntiva.

**Trasparenza**: nessun danno reale si è verificato — Windows ha bloccato la scrittura per
mancanza di permessi — ma è stato un campanello d'allarme reale che meritava una correzione
immediata, non solo il prossimo bugfix in coda.

## v1.17.22 (Luglio 2026)
**FEATURE - Backlog TODO 36: TODO 34 confermato, ricerca anche per tag**

**Conferma TODO 34**: il quarto `updater.log` reale è arrivato finalmente fino in fondo
("relaunch process started (via explorer.exe)" + "update complete") — il live-update su
Windows funziona end-to-end. Chiuso dopo 5 fix consecutivi, ognuno guidato da un log reale
diverso.

**Ricerca per tag**: la casella di ricerca nella sidebar (che già cercava per titolo,
assegnatario e ID) ora cerca anche nei tag/etichette dell'attività — stessa casella, nessun
filtro nuovo da imparare. Implementato per Azure DevOps (verificato dal vivo sui tuoi dati
reali: 12.613 elementi ricaricati correttamente con il nuovo campo). Esteso anche agli altri
8 provider non ancora verificati dal vivo, sullo stesso concetto nativo di ciascuno (labels
per Jira/GitLab/GitHub/Shortcut, etichette colorate per Trello, tag nativi per YouTrack,
etichette per Linear/ClickUp) — stessa cautela già usata per questi provider in tutta la
sessione: solidi sulla carta, da confermare quando ci sarà modo di provarli con credenziali
reali.

## v1.17.21 (Luglio 2026)
**BUG FIX - Backlog TODO 34: terzo log reale, "Accesso negato" persistente su tutti e 3 i tentativi**

**Segnalato dall'utente**: terzo `updater.log` reale, con lo stesso identico errore su tutti e
3 i tentativi automatici appena introdotti (con pause di qualche secondo tra uno e l'altro):
`Impossibile eseguire il comando a causa dell'errore seguente: Accesso negato.`

**Causa**: il fatto che l'errore sia identico e persistente su ogni tentativo esclude che si
trattasse di un blocco temporaneo (es. una scansione antivirus in corso, che di solito si
risolve da sola dopo qualche secondo). La spiegazione più solida: Windows tratta in modo
diverso l'avvio di un programma quando avviene tramite un vero doppio click dell'utente
rispetto a quando avviene da uno script in background — anche se è esattamente lo stesso file
che l'utente può aprire normalmente a mano. Alcuni controlli di sicurezza di Windows
permettono la conferma "esegui comunque" solo quando l'avvio avviene tramite Esplora file, e
negano semplicemente l'accesso in tutti gli altri casi.

**Fix**: il comando di riavvio ora passa attraverso `explorer.exe` (lo stesso programma che
gestisce i doppi click) invece di avviare l'eseguibile direttamente dallo script — questo
dovrebbe far sì che Windows tratti il riavvio come un lancio "normale", con lo stesso livello
di fiducia di un doppio click reale.

**Trasparenza**: ogni tentativo precedente in questa serie ha fatto avanzare il punto esatto
del blocco grazie ai log reali forniti — questo è un buon segnale, ma la vera conferma arriva
solo dal prossimo tentativo.

## v1.17.20 (Luglio 2026)
**BUG FIX - Backlog TODO 34: secondo log reale, "Accesso negato" al riavvio finale**

**Segnalato dall'utente**: secondo `updater.log` reale. Questa volta lo script è arrivato
oltre il punto in cui si bloccava prima (grazie al fix precedente) e ha effettivamente
intercettato un errore vero invece di morire in silenzio: `FATAL: Impossibile eseguire il
comando a causa dell'errore seguente: Accesso negato.`, proprio nel tentativo di riavviare
l'app dopo l'estrazione.

**Causa**: i file appena estratti da uno zip scaricato da internet portano con sé
un'indicazione nascosta di Windows ("Mark of the Web") che li segna come provenienti da
internet. Normalmente, all'avvio di un file così segnato, Windows mostrerebbe un avviso di
sicurezza (SmartScreen) chiedendo conferma — ma lo script che applica l'aggiornamento gira
completamente in background, senza nessuna finestra visibile a cui mostrare quell'avviso,
quindi Windows si limita a negare l'accesso invece di chiedere conferma.

**Fix**: subito dopo l'estrazione, lo script ora rimuove esplicitamente quell'indicazione da
tutti i file appena scritti, prima di provare a riavviare l'app. Aggiunto anche un piccolo
margine di sicurezza: se il riavvio fallisse comunque (ad esempio per una scansione antivirus
in corso proprio in quell'istante), lo script ora riprova automaticamente fino a 3 volte con
una breve pausa, invece di arrendersi al primo tentativo.

**Trasparenza**: il fatto che questa volta lo script abbia raggiunto un punto più avanzato e
abbia registrato un errore preciso (invece di fermarsi nel nulla) è un buon segnale che i fix
precedenti stavano funzionando come previsto — ma, come sempre, la conferma reale arriva solo
dal prossimo tentativo.

## v1.17.19 (Luglio 2026)
**BUG FIX - Backlog TODO 34: primo log reale ottenuto, causa trovata nel riavvio finale**

**Segnalato dall'utente**: primo `updater.log` reale mai raccolto. Mostra chiaramente che il
download, la chiusura dell'app e l'estrazione dei file funzionano tutti correttamente (i file
vengono davvero sostituiti — confermato riavviando manualmente l'app, che risultava già
aggiornata). Il log però si ferma di colpo subito dopo il messaggio "extraction complete,
relaunching", senza errori e senza il messaggio finale di completamento: l'app non si
riapriva da sola.

**Causa**: lo script di aggiornamento su Windows viene lanciato in modalità completamente
invisibile (nessuna finestra/console). Al suo interno, per riavviare l'app, veniva usata la
stessa modalità "invisibile" anche per il comando di riavvio finale — questa combinazione
specifica (uno script già senza finestra propria che ne lancia un altro impostandolo anch'esso
come invisibile) è un caso noto in cui PowerShell può bloccarsi o fallire in un modo che il
nostro stesso meccanismo di sicurezza (pensato per intercettare qualunque errore e scriverlo
nel log) non riesce a intercettare — spiegando perché il log si interrompe di netto proprio lì,
senza né un errore né un completamento.

**Fix**: rimossa la modalità invisibile dal comando di riavvio finale — tra l'altro non aveva
neanche senso nasconderlo, dato che è proprio la finestra dell'app che l'utente si aspetta di
rivedere aperta dopo l'aggiornamento. Aggiunto anche un nuovo checkpoint di log subito dopo il
comando di riavvio, per avere ancora più dettaglio in caso di un problema diverso al prossimo
tentativo.

**Trasparenza**: questa volta la causa individuata è supportata da un log reale (non solo
un'ipotesi come nel tentativo precedente), quindi la fiducia è più alta — ma resta comunque da
confermare con un ultimo tentativo reale prima di considerare il problema definitivamente
chiuso.

## v1.17.18 (Luglio 2026)
**BUG FIX - Backlog TODO 34: live-update su Windows, ulteriore bug trovato nel riavvio finale**

**Contesto**: prima di rilasciare questa versione solo per permettere un nuovo test dal vivo
del fix precedente (v1.17.17), è stata fatta una revisione mirata dell'intero percorso
Windows del live-update, per non far ripetere all'utente l'ennesimo tentativo su un bug
banale già individuabile da codice.

**Trovato**: un bug concreto nell'ultimo passo dello script di aggiornamento Windows, quello
che riavvia l'app dopo aver sostituito i file. Il comando passava per `cmd.exe`, e passandogli
gli argomenti come lista separata (invece che come stringa unica) PowerShell non aggiunge le
virgolette automaticamente attorno al percorso — che contiene sempre uno spazio, perché sia la
cartella di installazione che l'eseguibile si chiamano "Gantt AI". Il risultato sarebbe stato
un comando spezzato a metà nome, con il riavvio che fallisce silenziosamente (visibile solo
nel log dell'updater).

**Fix**: rimossa l'indirection tramite `cmd.exe` (non necessaria su Windows, a differenza di
macOS/Linux dove serve a interpretare la sintassi `open "..."`), sostituita con un avvio
diretto dell'eseguibile che gestisce da solo il quoting del percorso.

**Trasparenza**: come per la v1.17.17, anche questo fix non è ancora confermato con un log
reale — resta da vedere con il prossimo aggiornamento se questo, il fix del distacco processo
di v1.17.17, o entrambi insieme risolvono il problema. Se il live-update dovesse ancora non
funzionare, il contenuto di `updater.log` sarà comunque più utile che mai per individuare il
prossimo punto esatto di blocco.

## v1.17.17 (Luglio 2026)
**IN CORSO - Backlog TODO 34: live-update su Windows, ulteriore tentativo**

**Segnalato dall'utente**: dopo il fix precedente, l'aggiornamento continuava a non
sostituire i file né a riavviare l'app.

**Trovato**: un secondo problema, indipendente dal precedente — il processo che applica
l'aggiornamento su Windows non veniva avviato con un meccanismo esplicito per renderlo
indipendente dall'app principale (macOS e Linux lo fanno già). È possibile che la chiusura
dell'app terminasse anche il processo di aggiornamento appena avviato, prima che potesse
fare qualsiasi cosa.

**Fix**: applicato il meccanismo standard di Windows per avviare processi realmente
indipendenti, e nascosta la finestra che sarebbe apparsa brevemente durante l'operazione.

**Trasparenza**: non è ancora confermato che questa fosse la causa reale — non essendo
disponibile un aggiornamento da scaricare al momento della segnalazione, non è stato
possibile raccogliere il log che lo confermerebbe. Il prossimo tentativo con questa
versione lo dirà.

## v1.17.16 (Luglio 2026)
**BUG FIX - Backlog TODO 32: live-update, l'app non si sostituiva dopo la chiusura**

**Segnalato dall'utente**: dopo i fix precedenti, il download e la chiusura funzionavano,
ma l'app non ripartiva da sola e riavviandola manualmente la versione era rimasta quella
vecchia — nessuna sostituzione dei file.

**Causa**: un errore di formattazione nel comando usato per riavviare l'app dopo
l'aggiornamento su Windows, che probabilmente impediva allo script di aggiornamento di
partire del tutto (non solo il riavvio finale, ma anche la sostituzione dei file stessi).

**Fix**: corretta la formattazione del comando. Aggiunta anche più tracciabilità nello
script di aggiornamento per diagnosticare più rapidamente eventuali problemi futuri.
Poiché lo script di aggiornamento viene scaricato automaticamente ad ogni controllo
aggiornamenti (indipendentemente dalla versione dell'app), anche le installazioni che
hanno già la versione precedente riceveranno la correzione automaticamente.

## v1.17.15 (Luglio 2026)
**BUG FIX - Backlog TODO 31: Jira Server/Data Center usava l'API sbagliata**

**Segnalato dall'utente**: durante un nuovo test dal vivo, il caricamento dati da Jira
falliva con un errore di parsing ("Unexpected token '<'... is not valid JSON").

**Causa**: l'app chiamava sempre la versione 3 delle API REST di Jira, che è disponibile
solo su Jira Cloud — Jira Server/Data Center supporta al massimo la versione 2. Contattare
un endpoint inesistente probabilmente causava un reindirizzamento verso una pagina di
errore HTML invece di una risposta JSON pulita, da cui l'errore di parsing.

**Fix**: la versione delle API usata ora dipende dalla modalità di autenticazione scelta
(Cloud → v3 invariata, Server/Data Center → v2). Corretta anche la creazione di nuovi
elementi con descrizione, che usava un formato valido solo su Cloud.

**Anche in questa release**: completata l'anteprima degli allegati Jira per Server/Data
Center (stesso meccanismo del fix CORS già applicato al caricamento dati principale).

## v1.17.14 (Luglio 2026)
**BUG FIX - Backlog TODO 30: live-update bloccato su Windows subito dopo il download**

**Segnalato dall'utente**: sul secondo test reale, il download dell'aggiornamento
completava correttamente (confermato dal log) ma subito dopo l'app restava ferma senza
errori né progressi.

**Causa**: due funzioni interne, chiamate subito dopo il download, usavano comandi validi
solo su macOS/Linux (`pwd` e una variabile di shell POSIX) — su Windows quei comandi non
esistono nella stessa forma, e la chiamata restava bloccata indefinitamente senza mai
restituire un errore.

**Fix**: sostituiti con i rispettivi comandi Windows. Per l'identificazione del processo
(un dato usato per sapere quando è sicuro sostituire i file dell'app) è stato necessario un
approccio più robusto, dato che Windows non ha un equivalente diretto — risale
automaticamente l'albero dei processi finché non trova quello giusto, indipendentemente da
come Windows organizza i processi intermedi. Aggiunto anche un controllo di sicurezza: se
questi valori non vengono rilevati correttamente, l'aggiornamento si ferma con un errore
esplicito invece di procedere comunque.

## v1.17.13 (Luglio 2026)
**BUG FIX - Backlog TODO 29: chiusura lenta su Windows, Jira Server bloccato da CORS**

**Chiusura lenta su Windows**: la finestra si chiudeva rapidamente su macOS ma restava
lenta su Windows nonostante il fix già applicato in precedenza. Causa: mancava
un'impostazione (`exitProcessOnClose`) che lascia il controllo completo della chiusura al
nostro codice invece di farla gestire anche da Neutralino in parallelo — la stessa
impostazione già usata con successo nell'app gemella DevOps Time. Corretto.

**Jira Server/Data Center bloccato da CORS**: confermato con un log reale — non un bug
dell'app, ma una restrizione del browser: un server Jira Server/Data Center (a differenza
di Jira Cloud) di solito non invia gli header necessari perché il browser autorizzi
chiamate dirette. Aggiunto un meccanismo di richiesta alternativo che passa attraverso un
processo di sistema reale (`curl`) invece del browser della webview, usato solo per Jira
Server/Data Center — Jira Cloud resta invariato. Richiede `curl` disponibile sul sistema
(presente di default su macOS, Linux e Windows 10/11 recenti). Non ancora verificato dal
vivo su Windows in questo ambiente di sviluppo — da confermare con un nuovo tentativo.

## v1.17.12 (Luglio 2026)
**FEATURE - Backlog TODO 24: statistiche anonime più dettagliate**

Le statistiche di utilizzo anonime (Umami self-hosted, nessun dato di terze parti) ora
distinguono eventi diversi invece di un unico conteggio generico:
- **Avvio app** e **aggiornamento completato** sono due eventi separati — l'evento di
  aggiornamento viene registrato solo al riavvio successivo, quando è confermato che la
  nuova versione è realmente partita (non al semplice click su "Aggiorna ora").
- **Provider configurato**: viene registrato solo il tipo di provider (es. "Jira", "Azure
  DevOps") quando lo colleghi — mai nomi di organizzazioni, progetti o istanze personalizzate.
- **Tema cambiato**: famiglia e variante (scuro/chiaro) scelte, ad ogni cambio esplicito.

Nessun dato personale o identificativo in nessuno di questi eventi, come già per il ping
di avvio esistente.

## v1.17.11 (Luglio 2026)
**BUG FIX - Backlog TODO 28: live-update bloccato senza errore**

**Segnalato dall'utente**: durante il primo vero test del live-update su Windows, il
pulsante "Aggiorna ora" restava bloccato con lo spinner per diversi minuti, senza nessun
errore visibile.

**Causa probabile**: nessuna delle chiamate di rete del live-update (download del
pacchetto, controllo manifest, note di rilascio, script di aggiornamento) aveva un
timeout. Se una connessione si blocca dopo aver accettato la richiesta (scenario comune
dietro certi proxy/firewall aziendali), la chiamata non va né a buon fine né in errore:
resta in attesa per sempre, e il codice non mostrava mai un messaggio d'errore né
riabilitava il pulsante.

**Fix**: aggiunto un timeout (90 secondi per il download del pacchetto, 20 per il resto)
su tutte queste chiamate — un blocco ora diventa un errore visibile invece di uno spinner
muto. Aggiunti anche dei log dettagliati (Debug Mode) prima e dopo ogni fase del download,
per individuare subito il punto esatto in caso ricapiti — prima l'intero processo non
lasciava nessuna traccia nei log fino al suo completamento.

**Verificato in questa release**: nessun limite di 100 elementi nella tendina Epics (era
un conteggio reale, non un bug — confermato dal log dal vivo). Nessuna causa nel codice
per l'apertura automatica di una finestra Azure DevOps su Windows — indagine ancora
aperta, in attesa di ulteriori dettagli.

## v1.17.10 (Luglio 2026)
**FEATURE - Backlog TODO 27: Jira Server/Data Center con solo PAT**

**Segnalato dall'utente**: nel suo caso reale lato cliente, l'accesso a Jira avviene con un
Personal Access Token di un'utenza tecnica, senza email — la configurazione attuale
richiedeva sempre email + token (autenticazione valida solo per Jira Cloud).

**Causa**: Jira Cloud e Jira Server/Data Center usano due schemi di autenticazione diversi,
non una semplice variante — Cloud usa Basic auth (email:token), Server/Data Center usa
Bearer auth (solo il token). Il codice supportava solo il primo.

**Fix**: aggiunta una tendina "Modalità di autenticazione" nella configurazione del
provider Jira (Cloud / Server-Data Center). In modalità Server il campo email si nasconde
automaticamente (non serve) e la richiesta usa l'header Bearer corretto. Nessun impatto
per chi usa già Jira Cloud (comportamento identico a prima, resta l'opzione di default).

**Indagine (nessun bug trovato)**: verificato anche un sospetto limite di 100 elementi
nella tendina Epics — controllata l'intera pipeline (query, fetch a batch, rendering):
nessun limite hardcoded presente nel codice.

## v1.17.9 (Luglio 2026)
**PULIZIA - Rimossi tutti i riferimenti al progetto/cliente originale dal codice e dalla documentazione**

Gantt AI è nato come strumento interno per un progetto specifico. Con una verifica completa
di tutto il codice, delle note di rilascio storiche e dei metadati dell'applicazione,
abbiamo rimosso ogni riferimento residuo a quel contesto originale — inclusi un valore di
default nascosto nel codice (mai mostrato in interfaccia, ma comunque presente) e alcune
note di rilascio storiche che, spiegando bug ormai risolti, citavano nomi reali. Cambiati
anche l'identificativo interno dell'applicazione e le informazioni di copyright nei
pacchetti di build. Nessun impatto sull'uso quotidiano dell'app: chi ha già configurato
Organizzazione/Progetto Azure DevOps nelle Impostazioni non nota alcuna differenza.

## v1.17.8 (Luglio 2026)
**FEATURE + BUG FIX - Backlog TODO 19/20/21/22: query Jira configurabili, copia-incolla, multi-tema**

**Copia-incolla nei campi di configurazione (TODO 19)**: Cmd/Ctrl+C/X/V non funzionavano nei
campi di testo (in particolare PAT/Token). Causa: Neutralino non crea un vero menu "Modifica"
nativo su macOS, e senza quel menu le scorciatoie di sistema per copia/taglia/incolla non
arrivano alla finestra. Corretto gestendole direttamente via l'API clipboard di Neutralino su
tutti i campi di testo dell'app, non solo PAT/Token.

**Query/progetto configurabile per Jira (TODO 19)**: senza limiti, un provider Jira scarica
sempre TUTTE le issue del sito. Aggiunto un campo opzionale "Progetto o query JQL" nella
configurazione del provider, con un "+" per aggiungerne più di uno — una chiave progetto
(es. `PROJ`) o JQL libero, uniti in OR. Lasciato vuoto, il comportamento resta invariato
(scarica tutto).

**Multi-tema (TODO 20/22)**: introdotti temi ispirati a design system reali (Linear, Vercel,
Stripe, Figma, Claude, Notion, Supabase, Apple, Helios, Bento Grid e altri 15 — Swiss
Minimalism, Aurora UI, Grunge 90s, Art Nouveau, Flat Corporate, Steampunk, De Stijl,
Cyber-Tribal, Rococò, Swiss Grafico, Retro-Futurism, Neubrutalism, Liquid Glass, Neumorphism,
Bossa Nova), colori presi dai design system reali pubblicati su designmd.co. In Impostazioni,
due tendine separate — "Tema" (25 design system + il Predefinito) e "Variante" (Scuro/Chiaro)
— così ogni tema ha sia la versione scura che quella chiara, invece di un'unica lista con
tutte le combinazioni. Le installazioni esistenti mantengono automaticamente il tema già
scelto al primo avvio dopo l'aggiornamento.

**Hover delle barre del Gantt (TODO 20/21)**: il bagliore esterno che appariva passando il
mouse sopra una barra è stato sostituito da un bordo che si illumina — stesso colore della
barra, opacità alzata invece di uno sfumato esterno, così resta leggibile invece di dare
un'impressione datata.

## v1.17.7 (Luglio 2026)
**BUG FIX - Backlog TODO 18: "Controlla ora" diceva "sei aggiornato" subito dopo una release reale**

**Segnalato dall'utente**: dopo aver visto confermare che il sito era già alla v1.17.6,
cliccando "Controlla ora" nell'app (ferma alla v1.17.5) il risultato era "sei già aggiornato"
— chiaramente sbagliato.

**Causa**: il file delle informazioni sugli aggiornamenti (e i pacchetti stessi) non avevano
nessuna indicazione esplicita di "non salvare in cache", quindi venivano cacheati e serviti
di nuovo tali e quali anche dopo una release reale. Corretto sia lato server (il sito non
cachea più in nessun caso questi file) sia lato app (ogni controllo forza sempre una copia
fresca, mai quella eventualmente salvata in precedenza).

**Bug introdotto e corretto nello stesso intervento**: il primo tentativo di fix ha
accidentalmente disattivato l'autorizzazione cross-origin necessaria proprio al controllo
aggiornamenti per gli stessi file — trovato e corretto subito, verificato dal vivo prima di
considerarlo chiuso.

## v1.17.6 (Luglio 2026)
**BUG FIX - Backlog TODO 17: work item creati su provider non-ADO senza progetto**

**Segnalato dall'utente**: creando un work item su Trello, la barra non appariva sulla riga
dell'attività nonostante start/end date impostate, e appariva invece una barra scura/sbagliata
sulla voce padre.

**Causa trovata dal vivo, sui tuoi dati Trello reali**: la creazione di un nuovo work item non
passava il progetto del genitore all'adapter — Azure DevOps non ne risente (lo ricava dai
propri dati), ma Trello (e potenzialmente altri provider non-ADO) ne avevano bisogno per
funzionare correttamente. Il nuovo work item finiva senza progetto assegnato, il che lo
escludeva dai filtri e mandava in crash il menu dei progetti al primo utilizzo successivo.

**Fix**: il nuovo work item eredita ora correttamente il progetto del suo genitore, come già
avviene per la gerarchia. Corretta anche una fragilità di fondo perché un problema simile con
un provider futuro non possa più bloccare l'intera app. Ripristinato senza perdite il work
item già creato con questo bug sui tuoi dati reali.

## v1.17.5 (Luglio 2026)
**BUG FIX - Backlog TODO 16: gestione multi-provider nella creazione work item + crash con dati Trello reali**

**Segnalato dall'utente**: cliccando "+" su una riga di un provider diverso da Azure DevOps,
la modale di creazione mostrava comunque "Crea su Azure DevOps" — equivoco comprensibile,
anche se la scrittura andava già correttamente al provider giusto. Corretto: l'etichetta
del pulsante (e i messaggi di conferma dopo creazione, rinomina, modifica data) ora nominano
sempre il provider realmente interessato. Corretta anche la schermata di caricamento
iniziale, che nominava sempre Azure DevOps a prescindere dai provider configurati.

**Trovato durante la verifica, con i tuoi dati Trello reali**: l'app andava in crash
all'avvio non appena venivano caricati work item con id non numerici (gli id di Trello sono
stringhe alfanumeriche, non numeri come Azure DevOps/Jira) — la logica di assegnazione
colore delle barre presumeva id numerici. Corretto: ora funziona con qualunque formato di
id, senza cambiare il colore già assegnato ai work item Azure DevOps esistenti.

## v1.17.4 (Luglio 2026)
**FEATURE - Backlog TODO 15: guida approfondita + evidenziazione colore per provider**

Guida in-app e sito arricchiti con spiegazioni prima mancanti: il Gantt si genera **in
automatico** (anzi, automagicamente) dalla gerarchia e dalle date già presenti nel tuo
backlog — nessuna barra da creare a mano. Con più provider collegati insieme, i loro backlog
compaiono uniti nella stessa timeline, oppure puoi filtrare per vederne uno solo.

Nuovo: quando più provider sono attivi insieme, ogni riga del Gantt riceve una sfumatura di
colore molto tenue nello sfondo, diversa per provider — giusto per distinguerli a colpo
d'occhio, senza appesantire la vista. Nessuna configurazione richiesta.

## v1.17.3 (Luglio 2026)
**FEATURE - Backlog TODO 15: statistiche di utilizzo, self-hosted e anonime**

Gantt AI ora invia un piccolo conteggio anonimo ad ogni avvio (solo versione e sistema
operativo — nessun dato personale, nessun identificativo) verso un'analytics **self-hosted**
gestita direttamente da questo progetto (Umami, open source), non un servizio di terze parti.
Lo stesso strumento traccia anche le visite al sito e i download, senza cookie.

Nessuna azione richiesta: attivo di default, dichiarato sia nel sito che in Impostazioni >
Generale.

## v1.17.2 (Luglio 2026)
**BUG FIX - Backlog TODO 13.3: 3 correzioni + sito e aggiornamenti automatici ora online**

**Tendina "Esporta" sempre aperta all'avvio.** Causa: una regola CSS del pannello export
sovrascriveva involontariamente lo stato nascosto condiviso da tutte le tendine della
toolbar. Corretto — ora resta chiusa finché non ci si clicca sopra, come le altre.

**Export PNG/JPG/Excel limitato al solo intervallo di date visibile a schermo.** L'export
usava lo zoom/scroll correnti invece di coprire tutto il calendario del filtro attivo.
Corretto: ora l'export calcola dal vivo la data più antica e più recente tra le barre
visibili con i filtri correnti e genera un'immagine/foglio che copre l'intero intervallo,
dalla prima attività all'ultima.

**`settings.json` non veniva creato su un'installazione pulita.** Il file si scriveva solo
al primo cambio di un'impostazione (filtro, zoom, tema) — su un'app appena installata e mai
toccata, non esisteva ancora. Corretto: ora viene creato subito al primo avvio.

**Sito vetrina e aggiornamenti automatici ora pubblicati** su `https://gantt-ai.fly.dev` —
il controllo aggiornamenti in Impostazioni è ora attivo di default (restava disattivato
finché non c'era un indirizzo reale da usare).

## v1.17.1 (Luglio 2026)
**BUG FIX - Backlog TODO 13.1: nessun feedback sull'export PNG/JPG/Excel**

**Issue:** l'export in PNG, JPG ed Excel non dava alcun riscontro: nessun file visibile,
nessun errore. Causa trovata dal vivo: `Neutralino.os.showSaveDialog()` non apre mai una vera
finestra in questo ambiente — la promise si risolve dopo circa 1,5 secondi con un percorso
vuoto, senza che compaia nulla sullo schermo, e il codice trattava un percorso vuoto come
"utente ha annullato", uscendo silenziosamente.

**Fix:** rimossa la dipendenza dal dialog nativo. L'export ora salva automaticamente in
`~/Downloads/Gantt AI Exports/` (nome file con data e orario al secondo, per non sovrascrivere
export multipli nello stesso giorno) e mostra una modale di conferma con il percorso completo
e due pulsanti, "Apri file" e "Apri cartella" — verificato dal vivo che "Apri file" apra
davvero il file appena esportato con l'applicazione predefinita.

## v1.17.0 (Luglio 2026)
**FEATURE - Backlog TODO 11.8: sistema di aggiornamento automatico**

Gantt AI può ora controllare da solo se è disponibile una versione più recente e installarla
senza passare da un app store. Il controllo avviene all'avvio (in background, senza rallentare
l'apertura dell'app) e su richiesta da Impostazioni > Generale > "Controlla ora".

L'indirizzo da cui controllare gli aggiornamenti è impostabile liberamente in Impostazioni —
per ora è vuoto (funzione disattivata) perché non è ancora stato deciso dove ospitare gli
aggiornamenti; quando sarà pronto basterà inserire l'indirizzo, nessun'altra modifica
necessaria.

Quando è disponibile una nuova versione, compare una finestra con le note di rilascio (nella
lingua dell'app) e un bottone "Aggiorna ora": il download e l'installazione avvengono tramite
un piccolo programma di supporto separato, così l'app può chiudersi in sicurezza e riaprirsi
già aggiornata senza perdere impostazioni, cache o token salvati.

## v1.16.0 (Luglio 2026)
**FEATURE - Backlog TODO 13: esportazione del Gantt in immagine e in Excel**

Nuovo bottone "Esporta" in toolbar con tre opzioni:

**Immagine (PNG/JPG)**

Esporta lo snapshot del Gantt così com'è — barra laterale con id/titoli/gerarchia inclusa,
non solo le barre — pronto da incollare in una presentazione o in un'overview. Vengono
esportate tutte le righe attualmente filtrate (anche quelle fuori dallo scroll verticale
corrente), sull'intervallo di date attualmente visibile a schermo.

**Excel**

Genera un file .xls apribile direttamente in Excel (Mac, Windows, 365) con il calendario in
alto e, sotto, una riga per ogni attività visibile con le celle colorate secondo lo stesso
colore mostrato nel Gantt — stesso intervallo di date visibile, weekend e oggi evidenziati.
Il file è completamente modificabile in Excel, pensato per essere rifinito rapidamente prima
di una presentazione con il PM.

## v1.15.0 (Luglio 2026)
**FEATURE - Backlog TODO 11 (parte 1, completamento): donazioni PayPal, screenshot reali nella guida**

**Donazioni**

Nuovo bottone a forma di cuore in toolbar: apre una modale con importi preselezionati
(1/2/5/10/20/50€) che aprono il tuo link PayPal.Me con l'importo già impostato, più
un'opzione per un importo libero. La modale compare automaticamente una sola volta, al
secondo avvio dell'applicazione, e resta comunque raggiungibile in qualsiasi momento dal
bottone in toolbar. Nessuna chiave API, nessun SDK: solo un link diretto a PayPal.

**Guida in-app con screenshot reali**

La guida (bottone "?") ora mostra schermate reali dell'applicazione — toolbar, barra
laterale, diagramma di Gantt, statistiche, impostazioni, modale di creazione — al posto
delle sole icone illustrative della versione precedente. Le schermate sono state catturate
dall'app reale con i dati reali dell'organizzazione, non sono mockup.

## v1.14.0 (Luglio 2026)
**FIX + FEATURE - Backlog TODO 11 (parte 1) e TODO 12: 4 bugfix, guida in-app, tour guidato, ADO generalizzato, multi-istanza provider**

**Bugfix**

- I campi custom selezionati nelle impostazioni ora appaiono anche nella modale di
  creazione di un nuovo work item, valorizzabili già in fase di creazione (prima erano
  configurati solo per la visualizzazione nel tooltip).
- Il titolo della finestra non menziona più solo Azure DevOps (era rimasto da prima del
  supporto multi-provider) — ora è semplicemente "Gantt AI", su tutte le piattaforme.
- Corretto un bug per cui, cambiando progetto, restavano visibili sullo sfondo del Gantt
  gli sprint del progetto precedente se il nuovo progetto non aveva iterazioni proprie con
  date sovrapposte per coincidenza.
- Lo zoom orizzontale (Ctrl+scroll) è ora più veloce se si tiene premuto anche Shift,
  utile per coprire rapidamente un intervallo di date ampio senza perdere la precisione
  della velocità base.

**Guida in-app**

Nuovo bottone "?" in toolbar che apre una guida completa con 12 sezioni (filtri, barra
laterale, diagramma di Gantt, tooltip, creazione work item, statistiche, impostazioni,
provider supportati, multilingua, aggiornamento dati, scorciatoie da tastiera), disponibile
in tutte e 8 le lingue. Nota: la guida usa icone illustrative anziché screenshot reali
dell'applicazione — in questo ambiente non è disponibile alcuna funzione di cattura schermo
per generarli.

**Tour guidato al primo avvio**

Al primo avvio (dopo il wizard PAT, se mostrato), un tour in 6 passi evidenzia le aree
principali dell'interfaccia con un effetto "spotlight". Compare una sola volta (lo stato
è salvato in `settings.json`, sopravvive ai riavvii) ed è saltabile in qualsiasi momento.
Costruito in JavaScript puro, senza librerie di terze parti, coerente con la scelta
architetturale di non introdurre framework/pacchetti nel frontend.

**Azure DevOps: organizzazione e progetto non più hardcoded (backlog TODO 12.1)**

L'organizzazione Azure DevOps (e il progetto di fallback) erano finora una costante fissa
nel codice — impossibile da usare per un cliente esterno con una propria organizzazione.
Ora sono due campi in più nelle impostazioni (e nel wizard di primo avvio, che prima
mostrava semplicemente "contoso" come se fosse un valore fisso). Retrocompatibile: chi
ha già un PAT configurato senza aver mai impostato l'organizzazione continua a funzionare
esattamente come prima, senza dover fare nulla.

**Preferenze — chiarimento (backlog TODO 12.2)**

Le preferenze sono già salvate su file JSON reali (`settings.json`/`cache.json`/
`secret.json`, nella cartella dati dell'app) fin dalla primissima versione — non serviva
nessuna modifica, era già così. Verificato di nuovo leggendo i file reali sul disco per
essere sicuri che non ci fosse un percorso alternativo dimenticato: non c'è, tutto passa
da lì.

**Provider: più istanze dello stesso tipo (backlog TODO 12.3)**

Ogni provider (tranne Azure DevOps, che ha una UI dedicata pensata per una singola
organizzazione) può ora essere configurato più volte — ad esempio un Jira aziendale e un
Jira di un cliente, come server completamente separati con il proprio URL e il proprio
token. Un bottone "+" accanto al nome del provider nelle impostazioni apre una richiesta
del nome dell'istanza (es. "Cliente ACME") e crea una nuova card di configurazione
indipendente. Le istanze aggiuntive sopravvivono al riavvio dell'applicazione (il loro
stato viene ricostruito automaticamente all'avvio a partire da quanto salvato). Verificato
dal vivo l'intero ciclo — creazione, instradamento delle scritture all'istanza corretta,
sopravvivenza a un riavvio simulato, rimozione completa — senza mai toccare la
configurazione ADO reale.

## v1.13.0 (Luglio 2026)
**FEATURE - Backlog TODO 7 fase 2: otto provider reali (Jira, Trello, GitLab + Linear, GitHub Issues, YouTrack, ClickUp, Shortcut)**

⚠️ **Nota importante**: a differenza di ogni altra funzionalità di questa app (sempre
verificata dal vivo contro l'org ADO reale), questi otto provider sono stati implementati
seguendo fedelmente le rispettive API pubbliche documentate **senza un account reale con
cui testarli**. Sono un solido punto di partenza da rifinire non appena avrai le
credenziali di uno di questi servizi — non darli per garantiti come il resto dell'app.

**Cosa è stato aggiunto**

- Otto nuovi adapter (`resources/js/{jira,trello,gitlab,linear,github,youtrack,clickup,
  shortcut}.js`), ciascuno registrato nel provider registry introdotto nella fase
  architetturale precedente. Ogni file ha in testa un commento che spiega le scelte di
  mappatura specifiche e le aree più a rischio — da leggere prima di modificare o
  debuggare un provider.
- Storage esteso: oltre al token, ogni provider può ora salvare una configurazione
  extra non segreta (URL istanza, email, API key) — necessaria perché quasi nessuno di
  questi servizi usa un singolo bearer token come ADO (Jira vuole email+token, Trello
  vuole key+token, gli altri hanno header di autenticazione diversi tra loro).
- Impostazioni: la tab "Provider & PAT" ora mostra una card ripiegabile per ognuno di
  questi provider, generata automaticamente dai campi che l'adapter dichiara di
  richiedere — nessun codice UI scritto a mano per provider, un nono provider futuro
  richiederà solo il suo file adapter.
- Caricamento reso resiliente: se uno di questi provider (non ancora verificato) fallisce
  il caricamento, gli altri — inclusa la tua connessione ADO reale — continuano a
  funzionare normalmente; l'errore viene mostrato con un toast che indica quale provider
  ha fallito, senza bloccare gli altri. Verificato dal vivo con un provider fittizio che
  fallisce sempre: i 12.446 nodi ADO reali sono rimasti intatti.
- Ogni provider mappa a modo suo la gerarchia Epic/Feature/User Story/Task
  dell'applicazione (nessuno di questi servizi ha la stessa tassonomia di ADO) — i
  dettagli sono nei singoli file e riassunti in `.github/agents/gantt-ai-expert.agent.md`
  §36. In breve: Jira/GitLab/GitHub usano un container a 2 livelli (senza "Feature"),
  Trello/Shortcut riusano il meccanismo esistente dei Task per i checklist-item interni
  alle card/story, Linear/GitHub sfruttano le sotto-issue native.
- Calendario sprint: nativo e affidabile per Shortcut (Iterations) e Jira/YouTrack
  (Agile board); basato su Milestone per GitLab/GitHub (GitHub non ha una data di inizio
  nativa, viene approssimata); non implementato per Trello/ClickUp (nessuna euristica
  azzardata, il calendario resta vuoto per quei due).

**Verificato dal vivo (solo la parte generica, non i singoli provider)**: sintassi di
tutti i file, registrazione degli 8 adapter al boot, rendering corretto delle relative
card nelle impostazioni con i campi di configurazione giusti, e soprattutto — nessuna
regressione sui dati ADO reali (12.446 nodi, boot pulito, nessun errore in log).

## v1.12.0 (Luglio 2026)
**ARCHITETTURA - Backlog TODO 7: registry multi-provider (solo architettura, adapter ADO)**

Come concordato, questa fase implementa **solo l'architettura**, non un secondo provider
funzionante: costruire un adapter Jira/Trello/GitLab realmente funzionante avrebbe
richiesto credenziali reali per verificarlo dal vivo con lo stesso standard di rigore
usato finora per ADO (mai codice mai testato contro un servizio vero) — fuori scope per
questa fase.

**Cosa cambia**

- Nuovo `js/providers.js`: un registro di provider (`register`, `get`, `list`,
  `configured`, `forNode`, `forUrl`) con il contratto completo che un adapter deve
  rispettare documentato come commento in testa al file. `ado.js` diventa la prima
  implementazione di riferimento di questo contratto: guadagna `id:'ado'`,
  `displayName:'Azure DevOps'`, marca ogni nodo che produce con `provider:'ado'`, e si
  auto-registra al proprio caricamento.
- Ogni chiamata di scrittura/lettura in `app.js` che prima chiamava `ado.XXX(...)`
  direttamente ed aveva un nodo a disposizione ora passa da `providers.forNode(node).XXX
  (...)` — trascinamento barre, rinomina, riassegnazione genitore, creazione rapida
  barra, apertura su browser, refresh mirato per-item, creazione work item. Le due
  chiamate senza un nodo a disposizione (caricamento immagini/allegati, che vedono solo
  un URL) passano da `providers.forUrl(url)`, che chiede a ogni provider registrato se
  l'URL gli appartiene.
- Il caricamento dati (`loadFromADO`, nome invariato per minimizzare le modifiche) ora
  itera su tutti i provider **configurati** (quelli con un PAT salvato, non solo quelli
  registrati) e unisce i risultati — con un solo provider attivo oggi il comportamento è
  identico byte-per-byte a prima, verificato dal vivo.
- `storage.js` era già pronto per PAT multi-provider da v1.10.0 (TODO 9) — nessuna
  modifica necessaria qui.
- Compatibilità con la cache reale esistente: i ~12.450 work item già in `cache.json`
  (scritti prima di questa versione, senza il campo `provider`) continuano a funzionare
  — `providers.forNode()` ricade su `'ado'` quando il campo manca. Verificato dal vivo sia
  sul caso legacy (nodo sintetico senza `provider`) sia su un caricamento fresco reale
  (100% dei nodi marcati correttamente `provider:'ado'`).

**Provider suggeriti per il futuro** (oltre a Jira, Trello, GitLab già richiesti): Linear,
GitHub Issues/Projects, YouTrack (JetBrains), ClickUp, Asana, Monday.com — la lista
completa con note su calendario sprint/API è nella risposta in chat.

**Cosa NON è cambiato in questa fase** (deliberatamente): nessun secondo provider
funzionante, nessuna UI impostazioni multi-provider (il tab "Provider & PAT" resta
ADO-centrico), nessun cambiamento al wizard di primo avvio o alla gestione dei campi
custom — tutti esplicitamente rimandati a quando un secondo provider verrà davvero
implementato.

## v1.11.0 (Luglio 2026)
**FIX - Backlog TODO 10: chiusura finestra istantanea, nomi campi custom invisibili, refresh mirato dopo ogni scrittura**

**1. Chiusura finestra lenta (soprattutto su Windows)**

Prima di questa versione, alla chiusura l'app aspettava il salvataggio delle preferenze e
`Neutralino.app.exit()` PRIMA di far sparire la finestra — su Windows in particolare la
finestra restava visibile (con l'impressione di essere bloccata) per diversi secondi.
Portato lo stesso pattern già in uso in DevOps Time: al click sulla X la finestra si
nasconde **immediatamente** (`Neutralino.window.hide()`, fire-and-forget), poi in
background viene salvato lo stato e l'app termina davvero — con un timer di sicurezza che
forza la chiusura del processo se anche questo dovesse incastrarsi.

**2. Campi custom: checkbox visibili ma senza il nome del campo — causa trovata**

Indagine mirata (nessuna ipotesi, verifica diretta sullo stile calcolato degli elementi
con dati reali dell'organizzazione): la regola CSS generica `.modal input{width:100%}`,
pensata per i campi di testo del modale (PAT, creazione work item), si applicava per
errore **anche alle checkbox** della lista campi custom — essendo l'unica lista di
checkbox dell'app effettivamente annidata dentro un `.modal` (quelle di Progetti/Epic/
Stato vivono in un pannello a parte). Il risultato: ogni checkbox veniva forzata a
occupare il 100% della riga flessibile, schiacciando l'etichetta con il nome del campo a
**larghezza zero** — il testo era presente nel DOM, colorato correttamente, ma di fatto
invisibile. Corretto escludendo le checkbox dalla regola. Verificato dal vivo: la
larghezza calcolata dell'etichetta passa da 0 a un valore reale con i 276 campi custom
reali dell'organizzazione.

**3. Refresh mirato dopo ogni scrittura, polling di sicurezza ridotto a 2 minuti**

Dopo ogni operazione fatta dall'utente nell'app (trascinamento di una barra, rinomina,
riassegnazione del genitore, creazione rapida di una barra), l'app ora ri-legge subito da
ADO **solo quel singolo work item** (non l'intero dataset) per avere lo stato autorevole
post-scrittura — utile se ADO applica regole/campi calcolati lato server dopo la scrittura,
senza dover aspettare il prossimo ciclo di polling. Il polling di sfondo resta attivo come
rete di sicurezza per i cambi fatti da altri direttamente su ADO (non intercettabili con un
refresh mirato), con l'intervallo ridotto da 5 a **2 minuti** dato che non deve più fare da
unico segnale per le proprie modifiche. Niente websocket/webhook: Azure DevOps supporta
Service Hooks in uscita, ma richiederebbero un endpoint pubblico raggiungibile da ADO —
infrastruttura sproporzionata per un'app desktop mono-utente.

## v1.10.0 (Luglio 2026)
**FEATURE - Backlog TODO 9: multilingua (8 lingue), wizard primo avvio, impostazioni a tab, storage multi-PAT**

Le tre richieste del backlog TODO 9, tutte verificate dal vivo (build reale, boot con e
senza PAT configurato, switch di lingua a runtime incluso arabo RTL, round-trip storage).

**1. Multilingua per l'intera applicazione — Italiano, English, Français, Español, 中文,
日本語, Русский, العربية**

Nuovo modulo `js/i18n.js`: dizionario chiave→stringa per le 8 lingue, applicato al DOM
tramite attributi `data-i18n` / `data-i18n-title` / `data-i18n-placeholder` (per testo,
`title` e `placeholder`), più `i18n.t(key, vars)` per le stringhe costruite a runtime in
`app.js` (tutti i toast, le etichette del tooltip Start/Finish/Target/Sprint/Assegnatario/
Effort, i contatori dei campi custom, i testi del wizard e del modale di creazione). La
lingua persiste in `settings.json` (`lang`), con rilevamento automatico dalla lingua del
sistema al primo avvio (`navigator.language`) se non ancora impostata. Cambiare lingua
dalla tab **Generale** delle impostazioni si applica **immediatamente**, senza riavvio:
sia il markup statico (`i18n.apply()`) sia le parti costruite dinamicamente (tooltip,
lista campi custom, badge PAT, dropdown sprint) vengono ri-renderizzate sul posto.
Per l'arabo, l'interfaccia (toolbar, sidebar, modali) si specchia con `dir="rtl"`, ma la
timeline del Gantt (canvas), la sidebar delle righe e la statusbar restano **sempre**
left-to-right — il tempo deve scorrere in una direzione coerente indipendentemente dalla
lingua, mai specchiato. Verificato dal vivo con un self-test temporaneo: switch a
arabo/giapponese e ritorno a italiano, con controllo di `dir`, classe `lang-rtl` e testo
tradotto letto direttamente dal DOM.

**2. Wizard di primo avvio quando non c'è nessun PAT configurato**

Se l'app parte senza nessun PAT salvato, al posto della vista Gantt (vuota e poco
esplicativa per un utente alle prime armi) appare un overlay a schermo intero che spiega
in 3 passi cos'è un PAT, come crearlo (bottone che apre direttamente la pagina dei token
di Azure DevOps nel browser di sistema, con il nome dell'organizzazione già mostrato) e
dove incollarlo. "Salta per ora" lascia il comportamento precedente (Gantt vuoto,
configurabile in un secondo momento dalle impostazioni); "Salva e continua" salva il PAT e
avvia subito il primo caricamento dati, esattamente come il flusso già esistente dal
modale impostazioni. Verificato dal vivo: backup temporaneo del PAT reale, boot a vuoto
(wizard mostrato, nessun errore in log), ripristino del PAT reale, riavvio pulito.

**3. Impostazioni riprogettate a tab: Generale / Provider & PAT / Campi Custom**

Il singolo modale impostazioni, che stava diventando affollato, è ora diviso in tre tab:
- **Generale** (prima tab mostrata di default): lingua e tema chiaro/scuro, sincronizzati
  in tempo reale con il bottone tema della toolbar.
- **Provider & PAT**: il flusso PAT di Azure DevOps esistente, invariato nella sostanza.
- **Campi Custom**: la lista campi custom esistente, spostata qui senza cambiamenti di
  comportamento.

Lo storage del PAT (`secret.json`) è stato generalizzato da singolo token a **mappa per
provider** (`{providers:{ado:{pat,savedAt}, ...}}`), con migrazione automatica e
trasparente del vecchio formato al primo avvio — nessuna azione richiesta, il PAT esistente
resta valido. Solo il provider `ado` è funzionalmente collegato oggi (nessun'altra chiamata
di rete usa altri provider), ma lo storage è pronto per un futuro PAT Jira/Trello/GitLab
(TODO 7) senza un altro cambio di schema. Verificato dal vivo con un self-test temporaneo
su un provider `jira` fittizio: salvataggio, lettura, elenco provider, rimozione — senza
mai toccare il PAT ADO reale già in uso.

## v1.9.0 (Luglio 2026)
**FEATURE - Backlog TODO 8: auto-refresh in background, zoom smooth, tooltip più intelligente, statistiche spiegate**

Cinque richieste dal backlog TODO 8, tutte verificate dal vivo con dati reali
dell'organizzazione (non solo a tavolino).

**1. Campi custom "non mostrati" nelle impostazioni — indagine completa**

Investigato a fondo: la pipeline dati (fetch ADO → filtro `Custom.` → rendering) risulta
**corretta e funzionante** — verificato dal vivo pilotando il flusso reale (click sul
bottone impostazioni) con i dati dell'organizzazione: 276 campi custom recuperati e
renderizzati correttamente in DOM. Non essendo riuscito a riprodurre un guasto nella
logica, la causa più probabile è che un fallimento di rete passasse **silenzioso**: il
log di un errore era gated da `debugMode` (quindi invisibile a meno di averlo già attivato
PRIMA del problema) e in caso di fallimento la lista veniva silenziosamente ripristinata
allo stato precedente, senza alcun messaggio. Corretto comunque:
- Log **sempre attivo** (non più gated) per successo e fallimento del caricamento campi
  custom, sia automatico all'apertura del modale sia manuale dal bottone.
- **Messaggio di errore esplicito** nella lista in caso di fallimento (prima: si tornava
  silenziosamente allo stato precedente, spesso vuoto la prima volta).
- **Contatore visibile** ("N campi disponibili · M selezionati") sopra la lista, così è
  immediato capire se il fetch è andato a buon fine anche solo scorrendo con lo sguardo.
- Riquadro della lista ingrandito (160px → 320px) con bordo proprio, per renderlo più
  riconoscibile come area scrollabile indipendente.

**2. Aggiornamento automatico in background**

Confermato: il meccanismo del vecchio prototipo (`startGanttV3.sh` + web server python)
serviva **solo** a bypassare i problemi CORS/localStorage di `file://`, mai stato un
meccanismo di aggiornamento automatico — l'unico modo per vedere dati aggiornati era
sempre stato il click manuale su **🔄 Live**. Aggiunto un vero **polling in background**:
ogni 5 minuti l'app ricarica silenziosamente i dati da ADO (nessun overlay bloccante,
solo una piccola rotazione sull'icona del bottone Live), salta il ciclo se è in corso un
drag o un altro caricamento, e riprova al ciclo successivo in caso di errore (loggato,
non mostrato con un toast per non essere invadente ogni 5 minuti). Verificato dal vivo
con un intervallo ridotto per il test: un ciclo completo ha aggiornato correttamente i
dati (12414 → 12438 nodi, nuovi item reali arrivati nel frattempo).

**3. Zoom orizzontale e verticale più smooth**

Causa del comportamento "impreciso": il fattore di zoom era **fisso per ogni evento
wheel**, non proporzionale a quanto si è effettivamente scrollato. Su trackpad, un
singolo gesto genera molti eventi piccoli — ognuno applicava comunque il fattore
completo, che si moltiplicava rapidamente in un salto enorme rispetto al gesto percepito
("troppo avanti o troppo indietro"). Corretto rendendo il fattore proporzionale
all'ampiezza reale di ogni evento (`deltaY`), con un tetto massimo per evento per evitare
salti bruschi durante scroll "a inerzia" veloci. Un singolo click della rotella del mouse
si comporta come prima; lo scroll fine del trackpad ora è proporzionalmente fine.

**4. Il tooltip ora si chiude durante scroll/pan/zoom**

Prima restava aperto e "appiccicato" a coordinate schermo fisse anche quando la barra a
cui si riferiva si spostava sotto di lui (scroll verticale delle righe, pan orizzontale,
zoom). Ora si chiude immediatamente su qualunque scroll/pan/zoom, sia da canvas sia da
sidebar — verificato dal vivo: aperto un tooltip, simulato un evento di scroll, il
tooltip sparisce come atteso.

**5. Statistiche in toolbar spiegate al passaggio del mouse**

Ogni chip del pannello statistiche (US, Stimato, Consuntivo, % avanzamento) ha ora un
tooltip nativo che spiega esattamente cosa viene calcolato e con quali campi ADO — inclusa
la formula della percentuale (Consuntivo ÷ Stimato × 100) e le soglie colore
(verde/arancio/rosso).

**Technical Changes:**
- `resources/js/app.js` — `loadFromADO(silent)`, `scheduleAutoRefresh()`,
  `AUTO_REFRESH_INTERVAL_MS`; fattore zoom orizzontale/verticale proporzionale a
  `Math.pow(base, -deltaY)` con clamp; `hideTooltip()` in `scrollTracksBy()`, nel wheel
  handler e all'avvio del pan Ctrl+drag; log sempre attivo + messaggio d'errore esplicito
  + contatore nel flusso campi custom
- `resources/index.html` — `#customFieldsCount`, `title` esplicativi sui 4 `.stat-chip`,
  tooltip aggiornato sul bottone Live
- `resources/styles/main.css` — `.custom-fields-list` ingrandita con bordo,
  `.custom-fields-count`

**Benefits:** 🔍 campi custom finalmente diagnosticabili se qualcosa va storto; 🔄 dati
sempre freschi senza dover ricordarsi di premere Live; 🎯 zoom preciso e prevedibile;
🧹 tooltip che non resta mai "orfano" sullo schermo; 📖 statistiche trasparenti, formula
sempre a un hover di distanza.

**Testing:** aprire le impostazioni → 276 campi custom visibili con contatore; lasciare
l'app aperta 5+ minuti → dati si aggiornano da soli (icona Live ruota brevemente);
Ctrl+scroll con trackpad → zoom fine e prevedibile; aprire un tooltip e scrollare →
sparisce; hover su una chip statistiche → spiegazione della formula.

---

## v1.8.2 (Luglio 2026)
**BUG FIX - Click singolo su una barra apriva Azure DevOps anche durante un drag**

**Issue:** trascinando una barra per spostarla, al rilascio del mouse si apriva anche la
pagina del work item su Azure DevOps — il click di fine-drag veniva interpretato come un
click di navigazione.

**Implementation:**
- Rimosso il listener `click` singolo sul canvas che apriva ADO.
- Il **doppio click** su una barra esistente ora apre la scheda su Azure DevOps —
  coerente con la sidebar, dove il doppio click ha sempre avuto questo comportamento.
  Riutilizza lo stesso gestore `dblclick` già usato per creare barre su righe vuote
  (TODO 3): se il doppio click cade su una barra esistente si apre ADO, se cade su una
  riga User Story senza barra se ne crea una minima, altrimenti non fa nulla.
- Rimossa la variabile `justDragged`, non più necessaria: esisteva solo per distinguere
  un click di navigazione da un click di fine-drag, distinzione che non serve più dato
  che il doppio click non può mai essere il risultato accidentale di un drag.

**Verificato dal vivo**: simulato un click singolo su una barra → nessuna navigazione;
simulato un doppio click sulla stessa barra → aperta immediatamente la pagina ADO (log
`opened externally via os.open`).

**Technical Changes:**
- `resources/js/app.js` — rimosso il listener `click` su `uiC`; `setupTimelineQuickCreate()`
  ora gestisce anche l'apertura ADO su doppio click di una barra esistente; rimossa la
  variabile `justDragged`

**Benefits:** 🖱️ trascinare una barra non apre più accidentalmente il browser; comportamento
coerente tra sidebar e canvas (doppio click ovunque per navigare).

**Testing:** trascinare una barra per spostare le date → nessuna apertura del browser al
rilascio; doppio click su una barra → si apre la scheda ADO.

---

## v1.8.1 (Luglio 2026)
**UX IMPROVEMENT - Barre pastello, badge accentati, posizione/zoom orizzontale persistiti**

**1. Le barre erano diventate troppo accese**

Il fix v1.8.0 per il contrasto in tema chiaro applicava la palette accentata OVUNQUE,
incluso il riempimento delle barre nel Gantt — che invece deve restare morbido/pastello,
non "gridato". Corretto separando due funzioni:
- `usColor(id)` — sempre la palette pastello originale, per i **riempimenti** (corpo
  barra, overlay target, riempimento tratteggiato dei container). Non più theme-aware.
- `usAccentColor(id)` — la variante accentata/leggibile, riservata ai **testi piccoli**
  (badge #id in sidebar, chip #id nel tooltip) dove serve davvero contrasto.

Risultato: le barre nel Gantt tornano pastello come prima in entrambi i temi, mentre gli
id restano leggibili in tema chiaro come richiesto nel fix precedente.

**2. Zoom orizzontale e posizione temporale ora persistiti**

Prima, zoom orizzontale e posizione sulla timeline si azzeravano ad ogni riavvio
(tornando sempre a "oggi", zoom 1.0x) — solo lo zoom verticale delle righe era già
salvato. Ora entrambi vengono ricordati e l'app riapre esattamente dove l'hai lasciata.

**Nota tecnica**: non è stato salvato l'offset in pixel così com'è, ma la **data
di calendario** al bordo sinistro della vista. Il motivo: `TIMELINE_START` (l'origine da
cui si misurano gli offset) non è più una costante fissa dalla v1.6.0 — viene ricalcolata
ad ogni caricamento dai dati ADO/sprint reali, quindi può cambiare leggermente da una
sessione all'altra. Un offset in pixel salvato punterebbe a un giorno diverso se
`TIMELINE_START` si sposta; una data di calendario no, viene sempre riproiettata
correttamente sulla timeline corrente al riavvio.

**Verificato con un riavvio reale del processo** (non solo in memoria): impostata una
posizione (zoom 2.3x, 23 luglio 2025), salvata, terminato il processo, riavviato — il log
conferma `viewport restored: zoom=2.3 savedDate=2025-07-23`, esattamente il valore
lasciato.

**Technical Changes:**
- `resources/js/app.js` — `usColor()`/`usAccentColor()` separate (era un'unica funzione
  theme-aware); `saveViewportPosition()`/`restoreViewportPosition()`, agganciate a ogni
  interazione che cambia zoom/posizione orizzontale (drag Ctrl, rotellina Ctrl/Shift,
  slider zoom, bottone Oggi); richiamate sia al boot sia dopo un caricamento live
  automatico (nel caso `TIMELINE_START` cambi con l'arrivo di dati reali)

**Benefits:** 🎨 barre di nuovo morbide, id sempre leggibili; 🧭 riprendi il lavoro
esattamente da dove l'avevi lasciato, senza dover ritrovare zoom e posizione ogni volta.

**Testing:** trascinare/zoomare la timeline, chiudere e riaprire l'app → si riapre nella
stessa posizione e zoom; verificare che le barre in tema chiaro siano di nuovo pastello e
gli id ben leggibili in entrambi i temi.

---

## v1.8.0 (Luglio 2026)
**FEATURE - Bundle .app macOS con nome corretto ovunque + colori più leggibili in tema chiaro**

**1. L'app si chiamava "neutralino-mac_x64" invece di "Gantt AI"**

**Root Cause:** Neutralino distribuisce solo un binario nudo, non un vero pacchetto
`.app` macOS. Un binario rinominato mostra comunque il proprio **nome file** come identità
dell'applicazione ovunque in macOS (barra dei menu, Dock, Cmd+Tab, Activity Monitor) —
il titolo della finestra ("Gantt AI v1.8.0 — ...") non c'entra, è un'informazione diversa
da quella che il sistema operativo mostra come "nome applicazione". In modalità sviluppo
(`neu run`) questo è strutturale e non risolvibile senza abbandonare il workflow di
sviluppo con live-reload — ma per il pacchetto di **distribuzione** (quello che l'utente
finale esegue davvero) andava sistemato.

**Implementation:**
1. ✅ **Bundle `.app` vero e proprio**, costruito da `build-package.sh` a partire dal
   binario universale (x64+arm64) già prodotto da Neutralino: struttura
   `Gantt AI.app/Contents/{MacOS,Resources}/` con un `Info.plist` che dichiara
   `CFBundleName`/`CFBundleDisplayName` = "Gantt AI", `CFBundleIdentifier` =
   `com.ganttai.app`, icona, versione.
2. ✅ **Icona `.icns` generata** dallo stesso `appIcon.svg` sorgente (esteso
   `scripts/render-icons.js` con le taglie 512/1024 richieste da `iconutil`).
3. ✅ **Eseguibile reale spostato in `Contents/Resources/`**, con un piccolo script
   wrapper come `CFBundleExecutable` che fa `cd` nella cartella corretta prima di
   avviarlo — necessario perché la risoluzione di `resources.neu` di Neutralino è stata
   finora verificata funzionante solo relativa alla cartella di lavoro (pattern già usato
   dal vecchio `launch-mac.sh`), e Finder lancia un `.app` senza garantire quella cartella.
4. ✅ **Script "Sblocca e avvia Gantt AI.command"**: essendo l'app non firmata (nessun
   Apple Developer ID), Gatekeeper la blocca al primo avvio come "sviluppatore non
   identificato" — questo script rimuove la quarantena una volta sola, poi il doppio
   click su `Gantt AI.app` funziona normalmente per sempre.

**Verificato dal vivo**: bundle compilato ed effettivamente avviato — `lsappinfo` conferma
`LSDisplayName="Gantt AI"`, `bundleID="com.ganttai.app"`, versione corretta, e persino i
processi ausiliari WebKit si chiamano "Gantt AI Networking"/"Gantt AI Web Content" (macOS
li deriva automaticamente dal nome dell'app padre) — non un test a tavolino.

Windows era già corretto (metadati exe via `rcedit`: ProductName/FileDescription = "Gantt
AI"); Linux era già ragionevole (file `.desktop` con `Name=Gantt AI` + binario rinominato).

**2. Colori troppo chiari in tema light**

La palette pastello (`PASTELS`) usata per i badge #id in sidebar e per il riempimento
delle barre nel Gantt è pensata per risaltare su sfondo **scuro**: un colore pastello già
chiaro, usato come colore testo/bordo su uno sfondo **chiaro**, perde quasi tutto il
contrasto ("chiaro su chiaro").

**Implementation:**
- Calcolata una **variante per il tema chiaro** della stessa palette (stesse tonalità,
  stessa "identità" cromatica) via conversione HSL, con l'aggiunta di un controllo sulla
  **luminanza relativa WCAG** — la semplice riduzione di luminosità HSL non bastava per
  tonalità come il giallo/verde lime, che l'occhio percepisce come "chiare" anche a parità
  di valore L; ora ogni colore viene scurito finché la sua luminanza percepita reale non
  scende sotto una soglia fissa, non solo il suo numero HSL.
- `usColor()` è ora **theme-aware**: un unico punto di modifica applica il fix ovunque
  (badge sidebar, riempimento barre, badge ed etichette nel canvas, badge del tooltip,
  gradiente del diamante target) senza dover toccare ogni chiamante singolarmente.
- Verificato dal vivo confrontando `usColor()` in tema scuro vs chiaro per più id: es.
  `#ffffb5` (giallo pastello, illeggibile su sfondo chiaro) diventa `#8c8c00` (senapato,
  ben leggibile) in tema chiaro, mantenendo la stessa tonalità.

**Technical Changes:**
- `scripts/render-icons.js` — genera anche `appIcon.icns` (macOS-only, via `iconutil`) e
  le taglie 512/1024 necessarie
- `build-package.sh` — sezione macOS riscritta: bundle `.app` completo con `Info.plist`,
  wrapper `Contents/MacOS/Gantt AI`, binario in `Contents/Resources/Gantt AI-bin`, script
  di sblocco Gatekeeper; rimossi i binari mac sciolti e il vecchio `launch-mac.sh`
- `resources/js/app.js` — `hexToHsl()`/`hslToHex()`/`relLuminance()`, `PASTELS_LIGHT`
  calcolata una sola volta all'avvio, `usColor()` ora legge `data-theme` dal DOM

**Benefits:** 🍎 l'app si chiama "Gantt AI" ovunque in macOS, non solo nel titolo finestra;
🔓 pronta per l'uso quotidiano senza dover lanciare uno script ogni volta; 👁️ id e barre
leggibili anche in tema chiaro.

**Testing:** aprire `Gantt AI.app` con doppio click (dopo il primo sblocco) → nome corretto
in barra menu/Dock/Cmd+Tab; passare a tema chiaro → badge #id e barre ben visibili, non più
"lavati".

---

## v1.7.2 (Luglio 2026)
**FEATURE - Fix pannello statistiche invisibile, filtro livello gerarchia, tooltip navigabile con immagini e allegati**

**1. Bug reale trovato: il pannello statistiche v1.7.0 era invisibile**

L'autore segnalava di non vedere lo specchietto effort descritto nelle note di v1.7.0.
Causa: la toolbar (5 dropdown + selettore zoom + vari bottoni + badge PAT + pannello
statistiche) non aveva `flex-wrap`, quindi su finestre non larghissime il contenuto
eccedeva la larghezza disponibile e il pannello statistiche — l'ultimo elemento — veniva
spinto oltre il bordo destro della finestra, **letteralmente fuori schermo, senza
scrollbar per raggiungerlo**. Verificato con un test dal vivo: `left=1035 right=1480
windowW=1500` prima del fix (fuori dai 1500px disponibili in alcuni layout), rientrato
nei bordi dopo la correzione.

**Fix**: lo slider di zoom orizzontale (richiesto altrove, vedi punto 2) è stato spostato
dalla toolbar alla statusbar in basso, liberando spazio; inoltre la toolbar ora va in
**wrap su una seconda riga** invece di spingere contenuto fuori vista se lo spazio non
basta — non deve poter succedere più, silenziosamente, in futuro.

**2. Zoom orizzontale spostato in basso**

Lo slider "Zoom" ora vive nella statusbar, accanto al valore che già mostrava
("zoom: 1.0x") — più coerente, ed è lo stesso spostamento che ha risolto il bug del
pannello statistiche.

**3. Filtro "Livello" (Epic / Feature / User Story)**

Nuovo dropdown in toolbar, subito dopo il filtro Stato: **Solo Epic**, **Fino a
Feature**, **Fino a User Story** (default). Controlla fino a che profondità della
gerarchia disegnare righe/barre. Le righe nascoste NON vengono escluse dal rollup: una
barra Epic in modalità "Solo Epic" mostra comunque le date/effort aggregati di tutti i
suoi discendenti nascosti (rollup e progress-bar restano invariati, solo le righe di
dettaglio scompaiono) — e per lo stesso motivo il pannello statistiche in toolbar
continua a mostrare il totale reale, non azzerato, quando si restringe il livello
visualizzato (la profondità è un controllo di visualizzazione, non un filtro sui dati,
esattamente come il collassa/espandi).

**4. Tooltip navigabile: resta aperto, si chiude quando serve**

Prima, uscendo dalla barra verso il tooltip (per scrollare la descrizione o cliccare un
link), il tooltip si chiudeva a metà strada — il mouse doveva attraversare uno spazio
vuoto di canvas tra la barra e il tooltip, e ogni movimento su quello spazio vuoto lo
richiudeva immediatamente. Ora il tooltip è completamente interattivo
(`pointer-events:auto`) e gestito con un **timer di grazia** (300ms): si chiude solo se
il mouse non torna su una barra né entra nel tooltip entro quel tempo. Si chiude anche
cliccando fuori, oppure passando sopra un'altra barra (che apre subito il nuovo tooltip).
Corretto anche un effetto collaterale: prima il tooltip veniva ricostruito ad ogni minimo
movimento del mouse *sulla stessa barra*, causando sfarfallio ora che contiene immagini/
allegati caricati in modo asincrono — ora si ricostruisce solo quando la barra sotto il
cursore cambia davvero.

**5. Immagini nella descrizione**

Le immagini incorporate nella descrizione (es. screenshot allegati al testo) ora vengono
mostrate. Nota tecnica non ovvia: le immagini ADO richiedono lo stesso PAT usato per
tutte le altre chiamate — un normale `<img src="https://dev.azure.com/...">` non porta
l'header di autenticazione e fallirebbe con 401/403. La soluzione: prima dell'inserimento
nel DOM, l'URL viene "deviato" (`data-lazy-src` + pixel trasparente placeholder) così il
browser non tenta mai la richiesta non autenticata; subito dopo, l'immagine viene
scaricata con lo stesso meccanismo autenticato usato per il resto dell'app e convertita
in data URL. Risultato cache-ato per URL (niente doppio download se la stessi immagine
ricompare). Verificato con un work item reale (`#64441`) — immagine caricata
correttamente end-to-end.

**6. Sezione Allegati + anteprima immagine on-hover**

Il tooltip mostra ora una sezione **Allegati** (recuperata pigramente per singolo work
item all'apertura del tooltip, non nel caricamento bulk — evita di appesantire il
caricamento iniziale per i pochi item che hanno effettivamente allegati). Passando il
mouse sul nome di un allegato **immagine**, si apre un piccolo popup di anteprima
posizionato accanto al nome, con lo stesso meccanismo di fetch autenticato/cache delle
immagini di descrizione.

**Technical Changes:**
- `resources/index.html` — filtro `#typeLevelFilter`, zoom spostato in statusbar,
  elemento `#attachmentPreview`
- `resources/styles/main.css` — `.toolbar` con `flex-wrap`, `.sb-zoom-control`,
  `.tt-attachments*`, `.attachment-preview`, shimmer per immagini in caricamento
- `resources/js/ado.js` — `isAdoHostedUrl()`, `fetchAsDataUrl()`, `fetchAttachments()`
- `resources/js/app.js` — `TYPE_LEVEL`/`maxTypeLevel` in `flattenTree()`,
  `scheduleHideTooltip()`/`cancelHideTooltip()`/`setupTooltipInteractivity()`,
  `deferAdoImages()`/`hydrateAdoImages()`/`resolveAdoAsset()`, `getAttachments()`/
  `renderAttachmentsHtml()`/`wireAttachmentHovers()`/`setupAttachmentPreview()`,
  mousemove rebuild-tooltip-only-on-change guard

**Benefits:** 📊 il pannello statistiche finalmente visibile; 🔍 controllo della
profondità gerarchica senza perdere i rollup; 🖱️ tooltip finalmente utilizzabile (scroll,
click su link) senza sparire; 🖼️ contenuto ricco delle descrizioni (immagini) e degli
allegati visibile direttamente dal Gantt.

**Testing:** verificato dal vivo con dati reali dell'organizzazione — pannello
statistiche entro i bordi finestra; "Solo Epic" mostra solo righe Epic; tooltip resta
aperto durante un mouseenter simulato e si chiude dopo il mouseleave; immagine reale di
un work item scaricata e convertita in data URL con successo; sonda allegati su 15 work
item reali senza errori.

---

## v1.7.1 (Luglio 2026)
**BUG FIX - Descrizioni Markdown mostrate come testo grezzo nel tooltip**

**Issue:** alcune descrizioni work item (es. `#123919`) apparivano nel tooltip come un
unico blocco di testo senza a capo, con simboli `##`/`###` e backtick letterali invece di
titoli/formattazione — vedi screenshot fornito dall'autore.

**Root Cause:** `System.Description` in ADO è quasi sempre HTML (editor rich-text), ma
alcuni team scrivono la descrizione direttamente in **Markdown puro** senza passare
dall'editor. Il tooltip (introdotto in v1.7.0) presumeva sempre HTML: passando testo
Markdown a un parser HTML, gli "a capo singoli" vengono trattati come normali spazi
(regola standard di collasso whitespace dell'HTML) e simboli come `##`/`**`/backtick
restano caratteri letterali invece di essere interpretati — risultato: un unico paragrafo
illeggibile.

**Implementation:**
1. ✅ **Rilevamento automatico HTML vs Markdown** (`looksLikeHtml()`): cerca la presenza
   di tag HTML riconoscibili (`<p>`, `<div>`, `<strong>`, ...) prima di decidere come
   trattare il contenuto.
2. ✅ **Convertitore Markdown→HTML minimale** (`markdownToHtml()`, vanilla JS, nessuna
   libreria): titoli ATX (`#`..`######`), grassetto/corsivo, codice inline e a blocchi
   (` ``` `, con rimozione del tag linguaggio), liste puntate/numerate, link, paragrafi e
   a-capo. L'output passa comunque per `sanitizeHtml()` (difesa in profondità).
3. ✅ Verificato sia con un campione sintetico ricalcato sullo screenshot, sia con un work
   item reale (`#58719`) che invece contiene HTML vero da editor ADO (con @mention) — il
   percorso HTML esistente continua a funzionare correttamente, inclusa la rimozione degli
   attributi `data-vss-mention`/`href="#"` non validi dagli @mention.

**Technical Changes:**
- `resources/js/app.js` — `looksLikeHtml()`, `markdownToHtml()`; `showTooltip()` sceglie
  il percorso corretto prima di chiamare `sanitizeHtml()`

**Benefits:** 📄 le descrizioni Markdown ora si leggono come previsto (titoli, liste,
codice, grassetto, a-capo); 🔒 nessuna riduzione della sicurezza — il Markdown convertito
passa comunque dal sanitizzatore HTML come qualunque altro contenuto.

**Testing:** hover su un work item con descrizione Markdown (es. `#123919`) → titoli e
liste renderizzati correttamente; hover su un work item con HTML vero da editor ADO →
comportamento invariato.

---

## v1.7.0 (Luglio 2026)
**FEATURE - Ricerca live, filtro Sprint a cascata, pannello effort, tooltip riprogettato, fix zoom Mac**

Cinque richieste dell'autore dopo l'uso quotidiano dell'app.

**1. Fix zoom verticale su Mac**

`Alt+scroll` per lo zoom verticale delle righe non funzionava in modo affidabile su Mac:
su alcuni trackpad, WebKit intercetta Option+wheel come gesto di "smart magnify" invece
di farlo arrivare come evento wheel normale con `altKey`. Aggiunto **Cmd (⌘) come
alternativa**: ora `Alt/Cmd+scroll` fanno entrambi zoom verticale. Testo di aiuto in
statusbar aggiornato.

**2. Filtro Sprint a cascata**

Il dropdown Sprint mostrava sempre TUTTI gli sprint di TUTTI i progetti caricati, anche
quando Project/Epic erano già filtrati. Ora usa `getFilterCandidateNodes()` — la stessa
funzione già usata dal filtro Stato — quindi le opzioni si restringono automaticamente ai
soli sprint effettivamente presenti tra i work item dei progetti/epic selezionati, con gli
stessi trigger di aggiornamento dello Stato (checkbox Project/Epic, Seleziona tutti/nessuno).

**3. Ricerca live nella sidebar**

Sotto l'intestazione "Epic / Feature / User Story" (accanto a "Collassa/espandi tutto") è
comparsa una casella di ricerca: filtra in tempo reale (debounce 120ms) per **titolo**,
**assegnatario** o **#ID**, case-insensitive. Cascata coerente con gli altri filtri: un
Epic/Feature resta visibile se un suo discendente corrisponde, anche se il titolo
dell'Epic stesso non contiene il testo cercato. Esc nella casella pulisce la ricerca senza
chiudere altre modali (lo shortcut globale Esc è isolato da questo campo).

**4. Pannello statistiche effort (toolbar, in alto a destra)**

Il vecchio "X US visibili · Y totali" è diventato uno **specchietto a chip**: conteggio US
filtrate/totali, **Effort stimato**, **Consuntivo**, e una chip **% di avanzamento**
colorata (verde/arancio/rosso, stessa soglia della mini progress-bar sulle barre). Si
ricalcola automaticamente ad ogni cambio di filtro (Project/Epic/Stato/Sprint/Ricerca) —
il totale è quello delle User Story che soddisfano i filtri correnti, indipendentemente
dal collasso/espansione delle righe (collassare una riga è solo una comodità visiva, non
un filtro: il "quanto sto pianificando" resta stabile anche se collassi un Epic).

**5. Tooltip riprogettato**

Il popup su hover di una barra era una sequenza di righe una sotto l'altra, poco leggibile
e senza la descrizione del work item. Ora:
- **Dimensione** ~1/6 schermo (`min(440px,36vw)` × fino a `min(70vh,620px)`)
- **Descrizione HTML** del work item (nuovo campo `System.Description` nel fetch),
  renderizzata come la vedi su Azure DevOps (paragrafi, liste, tabelle, link, immagini),
  in un riquadro **scrollabile in autonomia** (max 200px) così non fa esplodere l'altezza
  del tooltip
- **Dati organizzati in tabella** (griglia icona+etichetta / valore) invece di righe
  sparse: Start, Finish, Target, Sprint, Assegnatario, Effort, rollup Task cascata,
  consuntivato, campi custom — tutto allineato in colonne
- Header con badge (#id/stato/tipo), titolo e progetto invariati nello stile

⚠️ **Nota di sicurezza importante**: la descrizione arriva da un campo rich-text di ADO,
quindi è HTML scritto dagli utenti dell'organizzazione, non generato dall'app. Inserirlo
così com'è nel DOM (`innerHTML`) sarebbe un rischio XSS reale — e in questa app più serio
del solito, perché il contesto Neutralino ha accesso a API di sistema (filesystem,
esecuzione comandi) che un browser normale non concede a una pagina web. È stato quindi
scritto un **sanitizzatore HTML a whitelist** (`sanitizeHtml()`, vanilla JS, nessuna
libreria — coerente con la convenzione "no dipendenze frontend" di DevOps Time):
- Tag non in whitelist vengono "spacchettati" (il testo resta, il tag sparisce) —
  ricorsivamente, così un tag pericoloso annidato dentro un tag sconosciuto non sfugge
  alla sanificazione (bug trovato e corretto in fase di test: un primo tentativo con una
  singola passata "snapshot" lasciava passare `<foo><img onerror=...></foo>`)
- Attributi non in whitelist rimossi da ogni tag superstite (niente `onclick`, `onerror`,
  `style`, ...)
- `href`/`src` accettati solo se `http(s)://` o `data:image/` — niente `javascript:`
- Verificato con 8 payload reali (script, onerror, div+onclick+style, SVG annidato,
  javascript: URI, commenti HTML, bypass nested) — tutti neutralizzati correttamente

**Technical Changes:**
- `resources/js/app.js` — `sanitizeHtml()`, `ttRow()`, `showTooltip()` riscritta,
  `setupWorkItemSearch()`, `matchesSearch()`/`searchQuery`, `computeVisibleEffortSummary()`/
  `updateStatsPanel()`, `refreshSprintFilterOptions()` ora usa `getFilterCandidateNodes()`,
  `state.HEADER_H` = `RULER_H(72)+SEARCH_ROW_H(34)`, wheel handler accetta `e.metaKey`
- `resources/js/ado.js` — aggiunto `System.Description` a `ADO_FIELDS`, nodo con campo
  `description`
- `resources/index.html` — riga di ricerca sotto l'header sidebar, pannello statistiche
  a chip nella toolbar
- `resources/styles/main.css` — `.tt-desc`/`.tt-table` (nuovo tooltip), `.label-search-*`,
  `.stat-chip`/`.stats-panel`

**Testing:** ricerca "mario" in sidebar → solo righe con Mario come assegnatario (+ Epic/
Feature antenati); cambiare Project filter → dropdown Sprint si aggiorna; filtrare per uno
Stato → pannello effort si ricalcola; hover su barra con descrizione ricca (immagini,
tabelle) → si vede correttamente, scroll interno funziona senza scrollare tutto il
tooltip; Cmd+scroll su Mac → zoom verticale righe.

---

## v1.6.0 (Luglio 2026)
**FEATURE - Calendario sprint per-progetto (da ADO live) + barre con badge ID e titolo leggibile**

Due richieste dell'autore dopo l'uso reale con dati multi-progetto.

**1. Calendario sprint generalizzato (non più hardcoded/globale)**

Il vecchio `SPRINTS` era un array fisso di 19 sprint copiato dalle date di un solo progetto
(`Contoso-Onboarding`) e usato per TUTTI i progetti tramite un regex
`/Sprint (\d+)/`. Verificando con i dati reali dell'organizzazione, i progetti hanno
calendari completamente diversi:
- `Contoso-Platform`: iterazioni **nidificate per team** (`"Test Team\Sprint 1"`,
  `"OTP\Sprint 1"`), con date **2025**, mai le stesse del calendario hardcoded.
- `Fabrikam`: nome iterazione `"Sprint Team Azzurro 1"` — la vecchia regex
  `/Sprint (\d+)/` non l'avrebbe mai riconosciuta (nessuna cifra dopo "Sprint ").
- `Basic-POC - Contoso MDC`: iterazioni presenti ma **senza date configurate**.

Con il vecchio calendario, User Story prive di data su Contoso/Fabrikam avrebbero
preso silenziosamente le date sbagliate (o nessuna data). Ora ogni progetto usa il **proprio**
calendario, recuperato live da ADO:

- ✅ **`ado.fetchProjectIterations(project)`**: `GET .../_apis/wit/classificationnodes/Iterations?$depth=20`,
  appiattito in `{name, path, start, finish}` per nodo (path relativo al progetto, senza il
  segmento tecnico `\Iteration\`).
- ✅ **Matching esatto per progetto**: `System.IterationPath` del work item (es.
  `"Contoso-Platform\Test Team\Sprint 1"`) viene ridotto allo stesso path relativo
  e confrontato SOLO contro le iterazioni del progetto di quel work item — mai contro quelle
  di un altro progetto, anche a parità di nome.
- ✅ **Nessuna data inventata**: se un progetto non ha iterazioni configurate, o l'iterazione
  non ha date, la User Story resta senza barra — si vedono solo i giorni, come richiesto.
- ✅ **Fasce sprint nello sfondo** ora disegnate dall'unione delle iterazioni (con date) di
  tutti i progetti caricati, non da un array fisso; con più progetti mostrati insieme, la
  fascia riporta `Progetto · NomeSprint` per evitare ambiguità tra sprint omonimi.
- ✅ **Filtro Sprint dinamico**: le opzioni del dropdown sono generate dai nomi (foglia)
  effettivamente presenti nei dati caricati — funziona con qualunque convenzione di naming,
  non solo "Sprint N".
- ✅ **Target di default nella creazione rapida (TODO 1)**: ora calcolato sul calendario del
  progetto del genitore (fine dello sprint corrente/prossimo), con fallback esplicito a
  +14 giorni e avviso in UI quando il progetto non ha un calendario configurato.
- ✅ **Persistenza**: il calendario per-progetto viaggia nella stessa `cache.json` dei nodi,
  così le fasce sprint sono visibili subito al boot, prima di un refresh live.
- ✅ **Nota per il futuro (Jira, spec TODO 7)**: quando verrà aggiunto un provider Jira,
  dovrà esporre un calendario sprint equivalente **per progetto/board** tramite la sua
  Sprint/Board API (`/rest/agile/1.0/board/{id}/sprint` o il custom field Sprint
  dell'issue) nella stessa forma `iterationsByProject` — mai un calendario globale
  condiviso anche lì. Annotato in `ado.js` e in `docs/BACKLOG.md`.

**Verificato con i dati reali dell'organizzazione**: 4 progetti, 46 iterazioni con date
recuperate correttamente, incluso il caso "zero iterazioni con date" (Basic-POC) gestito
senza errori.

**2. Barre con badge ID + titolo leggibile (come la sidebar)**

Le barre ora mostrano l'ID come **badge/pillola colorata** (stesso linguaggio visivo del
tag `#id` nella sidebar) seguito dal **titolo** — grassetto per Epic/Feature, semi-bold per
le User Story — troncato con **ellissi** invece di sparire del tutto sotto una soglia fissa.
Prima il titolo appariva solo se la barra superava 180px, altrimenti spariva
completamente; ora c'è sempre almeno il badge ID, e il titolo compare (anche troncato)
già a partire da barre molto più strette.

**Technical Changes:**
- `resources/js/ado.js` — `fetchAllWorkItemIds` ritorna anche i progetti coinvolti;
  `apiIterationRelativePath`/`workItemIterationRelativePath`/`flattenIterationTree`/
  `fetchProjectIterations`/`findIterationForNode`; `parseNode` usa `iterationsByProject`
  al posto del vecchio array `sprints`+regex; `loadAllNodes` ritorna
  `{nodes, iterationsByProject}`
- `resources/js/storage.js` — `cache.json` include ora `iterations` (Map serializzata)
- `resources/js/app.js` — rimosso `SPRINTS`/`DEFAULT_SPRINTS`; aggiunti
  `PROJECT_ITERATIONS`/`ALL_ITERATIONS_FLAT`/`rebuildIterationsFlat()`;
  `recomputeTimeline()` deriva il range da nodi+iterazioni con fallback finestra mobile;
  `renderBg()` disegna le fasce da `ALL_ITERATIONS_FLAT`; `matchesFilter`/
  `refreshSprintFilterOptions()` sostituiscono il regex "Sprint N" con match sul nome
  foglia; `suggestedTargetDate(project)` per la modale di creazione; badge+titolo in
  `renderTracks()` con nuovo helper `truncateToWidth()`

**Testing:** con più progetti selezionati, le fasce sprint nello sfondo mostrano nomi e
date reali per progetto; una User Story di un progetto senza calendario configurato non
mostra barra finché non le vengono assegnate date esplicite; il filtro Sprint elenca i
nomi reali presenti nei dati; le barre mostrano badge #id + titolo leggibile a quasi
ogni zoom.

---

## v1.5.1 (Luglio 2026)
**BUG FIX - Doppio click su User Story e click sulle barre non aprivano Azure DevOps**

**Issue:** in Neutralino, doppio click su una riga User Story nella sidebar e click sulle
barre nella timeline non aprivano più la scheda work item su Azure DevOps (funzionava nel
prototipo web originale, dove girava in un vero browser).

**Root Cause:** `openExternal()` chiamava `Neutralino.os.open(url)` con un `.catch(() =>
window.open(url, '_blank'))` **silenzioso**: se `os.open` falliva per qualsiasi motivo
(permesso di sistema, edge case della piattaforma, ecc.), l'errore veniva inghiottito senza
nessuna traccia in log, e `window.open()` dentro la webview di Neutralino **non spawna il
browser di sistema** (nella migliore delle ipotesi apre una webview figlia invisibile) —
quindi visivamente "non succedeva nulla" e non c'era modo di capire perché.

**Diagnosi:** verificata chiamando `os.open` direttamente sul websocket nativo di
Neutralino (bypassando la UI) — l'API risponde correttamente; poi verificato con eventi
sintetici (`dispatchEvent`) sui veri handler dell'app che sia il doppio click sidebar sia
il click sulle barre raggiungono `openExternal()` senza eccezioni. La causa era quindi
esclusivamente l'assenza di un fallback affidabile e di logging per i casi in cui
`os.open` non si comporta come atteso.

**Implementation:**
1. ✅ **Fallback affidabile**: se `Neutralino.os.open()` fallisce, si tenta
   `Neutralino.os.execCommand()` con il comando nativo della piattaforma (`open` su
   macOS, `start` su Windows, `xdg-open` su Linux) — molto più universalmente supportato.
2. ✅ **Logging esplicito** di ogni fallimento (mai più silenzioso) via `logger.always`,
   con toast di errore visibile all'utente se anche il fallback fallisce.
3. ✅ **`window.onerror` / `unhandledrejection` globali**: qualunque eccezione JS non
   gestita finisce ora nel log invece di sparire nel nulla — utile per diagnosticare
   futuri bug simili senza dover ripetere l'indagine da zero.

**Technical Changes:**
- `resources/js/app.js` — `openExternal()` riscritta (async, fallback execCommand,
  logging), aggiunti listener globali `error`/`unhandledrejection`

**Benefits:** 🔗 doppio click in sidebar e click sulle barre aprono di nuovo Azure DevOps
in modo affidabile su tutte le piattaforme; 🔍 eventuali problemi futuri di questo tipo
saranno visibili in `logs/app.log` invece di manifestarsi come "non succede nulla".

**Testing:** doppio click su una riga US → si apre la scheda ADO nel browser di sistema;
click su una barra nella timeline → stesso comportamento; con Ctrl+Shift+D attivo,
`logs/app.log` mostra `API_DEBUG: opened externally via os.open: ...` per ogni apertura.

---

## v1.5.0 (Luglio 2026)
**UX IMPROVEMENT - Icone flat Font Awesome + gerarchie figlie estese + nuovo marker target**

Tre richieste dell'autore dopo il primo utilizzo reale:

**1. Icone flat Font Awesome ovunque (requisito di famiglia DevOps Time)**

Tutte le icone emoji dell'interfaccia sono state sostituite con **Font Awesome 6.5.1**
(stesso CDN cdnjs di DevOps Time), tranne l'icona dell'app che resta invariata:
- Toolbar: `fa-folder` Progetti, `fa-sitemap` Epics, `fa-bullseye` Stato, `fa-moon/fa-sun`
  tema, `fa-calendar-day` Oggi, `fa-rotate` Live, `fa-gear` impostazioni, `fa-key` badge PAT
- Sidebar: caret `fa-caret-right/down`, azioni hover `fa-plus`/`fa-pen` (matita ora flat),
  `fa-angles-up/down` collassa tutto
- Tipi work item con colori in stile ADO: `fa-crown` Epic (arancio), `fa-trophy` Feature
  (viola), `fa-book-open` User Story (azzurro), `fa-list-check` Task (giallo)
- Tooltip: `fa-folder`, `fa-calendar-day`, `fa-flag-checkered`, `fa-gem`, `fa-calendar-week`,
  `fa-user`, `fa-clock`, `fa-ruler-combined`, `fa-receipt`, `fa-puzzle-piece`, `fa-chart-gantt`
- Toast con icona automatica (`fa-circle-check` / `fa-triangle-exclamation`), spinner
  `fa-spinner fa-spin` nei bottoni di caricamento, `fa-inbox` empty state
- **Canvas**: i glifi Epic/Feature sulle barre e il warning di overrun usano il font
  "Font Awesome 6 Free" caricato via `document.fonts.load` (`FA_CANVAS`, fallback pulito
  se il font non è disponibile)

**2. Gerarchie figlie estese (menu ＋)**

Feature e User Story ora possono annidarsi sotto se stesse:
- Epic → Feature
- Feature → **Feature**, User Story
- User Story → **User Story**, Task
- Task/Bug/Epic non si annidano mai sotto se stessi.
Il menu ＋ mostra tutte le opzioni disponibili con le icone tipo colorate.

**3. Marker target ridisegnato ("gem")**

Il vecchio rombo piatto è ora una **gemma sfaccettata**: silhouette con curve
quadratiche, gradiente verticale chiaro→scuro nel colore della barra, contorno netto,
linee di sfaccettatura, highlight speculare e glow morbido (più intenso in hover).
Scala con lo zoom verticale; area di aggancio del drag aumentata (8→10px).

**Technical Changes:**
- `resources/index.html` — link FA 6.5.1, tutte le icone markup
- `resources/js/app.js` — `typeIconHtml()`, `FA_CANVAS`/`loadCanvasIconFont()`,
  `drawTargetMarker()` (+ `hexToRgb`/`mixColor`), `CHILD_TYPES` esteso, toast con icona,
  emoji rimossi da tutti i messaggi
- `resources/styles/main.css` — `.wi-*` colori tipo, `.tt-ic`, `.toast-ic`, tb-btn flex

**Benefits:** 🎨 look flat coerente con DevOps Time; 🌳 gerarchie reali ADO (Feature/US
annidate); 💎 marker target riconoscibile e gradevole a ogni zoom.

**Testing:** verificare icone flat in toolbar/sidebar/tooltip/modali; hover su una US →
＋ → menu con "Nuovo User Story figlio" e "Nuovo Task figlio"; barra con target → gemma
sfaccettata con glow su hover.

---

## v1.4.0 (Luglio 2026)
**FEATURE - Rinomina inline del titolo dalla sidebar (spec TODO 4)**

In hover su una riga della sidebar compare l'icona ✏️: al click il titolo diventa un input
inline. **Invio o blur** confermano, **Esc** annulla.

**Implementation:**
- `startInlineRename()` in app.js: input sovrapposto al titolo, aggiornamento ottimistico
  con rollback su errore di scrittura.
- `ado.patchTitle()`: PATCH `System.Title` via json-patch.
- Se il nodo rinominato è un'Epic, la selezione Epic e il dropdown vengono risincronizzati.

**Technical Changes:**
- `resources/js/app.js` — `startInlineRename()`, icona ✏️ in `buildLabels()`
- `resources/js/ado.js` — `patchTitle()`
- `resources/styles/main.css` — `.lbl-rename-input`, `.lbl-actions`

**Benefits:** ✅ rinomina in 2 click senza aprire il browser; 🔒 ADO resta la fonte di verità.

**Testing:** hover su una riga → ✏️ → modifica → Invio → toast di conferma; verificare il
nuovo titolo su ADO. Con PAT read-only: toast di errore + titolo ripristinato.

---

## v1.3.0 (Luglio 2026)
**FEATURE - Doppio click su timeline vuota crea una barra minima (spec TODO 3)**

Se una User Story non ha Start/Finish (nessuna barra disegnata), doppio click in un punto
vuoto della timeline sulla sua riga crea: **Start = giorno cliccato**, **Finish/Target =
giorno cliccato + 3 giorni**, con PATCH immediato su ADO (stessa logica di `commitBarDrag`).

**Implementation:**
- `setupTimelineQuickCreate()` in app.js: hit-test della riga da Y, guardia "solo US senza
  barra", aggiornamento ottimistico + rollback su errore.

**Technical Changes:**
- `resources/js/app.js` — `setupTimelineQuickCreate()` (listener `dblclick` su canvas #ui)

**Benefits:** ⚡ pianificazione immediata delle US appena create; nessuna barra "fantasma"
per righe che una barra ce l'hanno già.

**Testing:** US senza date → doppio click sulla timeline → barra di 3 giorni + toast;
verificare le date su ADO.

---

## v1.2.0 (Luglio 2026)
**FEATURE - Drag verticale delle User Story per riassegnare il parent (spec TODO 2)**

Trascinando verticalmente una riga User Story nella sidebar la si può spostare sotto un
altro Feature/Epic: al rilascio l'app aggiorna la gerarchia su ADO.

**Implementation:**
- Drag con soglia di 5px (il click resta collapse/expand), ghost flottante col nome della
  US, evidenziazione del **genitore effettivo** di destinazione (bordo blu) o del target
  non valido (bordo rosso). Drop senza genitore valido = operazione annullata.
- Target validi: riga Feature/Epic (diventa il parent) o riga US (stesso parent di quella
  US). Drop sullo stesso parent attuale o su se stessa/discendente = invalido.
- **`System.Parent` è read-only su ADO**: la riassegnazione passa dalle relations —
  `ado.setParent()` fa GET `$expand=relations`, rimuove la relazione
  `System.LinkTypes.Hierarchy-Reverse` esistente (per indice) e ne aggiunge una nuova.

**Technical Changes:**
- `resources/js/app.js` — `beginRowDrag()`, `dropParentFor()`, `commitReparent()`
- `resources/js/ado.js` — `setParent()`
- `resources/styles/main.css` — `.drag-ghost`, `.drop-target`, `.drop-invalid`, `.drag-source`

**Benefits:** 🔀 ristrutturazione della gerarchia direttamente dal Gantt; 🎯 feedback visivo
chiaro su dove finirà la US; 🔒 scrittura solo su drop valido.

**Testing:** trascinare una US sotto un altro Feature → evidenziazione blu → rilascio →
toast + gerarchia aggiornata su ADO (refresh 🔄 per conferma). Drop su riga invalida
(stesso parent, se stessa) → bordo rosso, nessuna scrittura.

---

## v1.1.0 (Luglio 2026)
**FEATURE - Creazione rapida di work item dalla sidebar (spec TODO 1)**

In hover su una riga della sidebar compare l'icona ＋: apre un menu con il tipo figlio
coerente con la gerarchia ADO (Epic → Feature, Feature → User Story, User Story → Task),
poi una modale con Titolo, Descrizione, Start (default oggi), End (vuoto), Target (default
fine sprint corrente dal calendario SPRINTS), Effort.

**Implementation:**
- POST `/{project}/_apis/wit/workitems/${Type}?api-version=7.1` con
  `application/json-patch+json` e parent via relazione `System.LinkTypes.Hierarchy-Reverse`
  (basta nel body di creazione: nessun secondo PATCH necessario).
- **Effort sul campo corretto per tipo** (spec §3.5): Task → `OriginalEstimate`; altri tipi
  → `Custom.Effortestimate` con **retry automatico** su `Microsoft.VSTS.Scheduling.Effort`
  se il processo ADO non ha il campo custom.
- Il nodo creato viene normalizzato dalla risposta POST (`ado.parseWorkItem`) e fuso nel
  modello locale: ADO resta la fonte di verità (spec TODO 5), nessun refetch completo.

**Technical Changes:**
- `resources/js/ado.js` — `createWorkItem()`, `parseWorkItem()` esposto
- `resources/js/app.js` — `showTypeMenu()`, `openCreateModal()`, `submitCreateModal()`,
  icone hover in `buildLabels()`
- `resources/index.html` — modale `#createModal`
- `resources/styles/main.css` — `.lbl-actions`, `.type-menu`, form styles

**Benefits:** ➕ creazione di Feature/US/Task senza lasciare il Gantt; 📅 default intelligenti
(oggi + fine sprint corrente); 🧮 il Task appena creato entra subito nel rollup effort.

**Testing:** hover su Epic → ＋ → "Nuovo Feature figlio" → compila → Crea → toast con il
nuovo #ID, riga visibile nell'albero, work item verificabile su ADO col parent corretto.

---

## v1.0.1 (Luglio 2026)
**BUG FIX - Icona applicativa con sfondo bianco**

**Issue:** l'icona appariva con lo sfondo bianco su macOS (Dock/Finder) e dentro l'app.

**Root Cause:** i PNG erano stati rasterizzati dall'SVG con `qlmanage` (QuickLook), che
non preserva il canale alfa: gli angoli arrotondati diventavano bianchi opachi.

**Implementation:** rasterizzazione rifatta con **sharp** (libvips) → PNG RGBA con
trasparenza reale a tutte le dimensioni (16→256) + ICO Windows rigenerato. Nuovo script
riutilizzabile `scripts/render-icons.js` (`node scripts/render-icons.js` dopo ogni modifica
all'SVG).

**Technical Changes:**
- `scripts/render-icons.js` (nuovo) — pipeline SVG → PNG RGBA → ICO
- `resources/icons/*` — tutti i PNG e l'ICO rigenerati (colortype 6 = RGBA verificato)
- `package.json` — devDependency `sharp`

**Benefits:** ✅ niente più angoli bianchi su Dock, Finder, toolbar in-app e taskbar Windows.

---

## v1.0.0 (Luglio 2026)
**FEATURE - Porting completo da prototipo web a Neutralino.js**

Prima release desktop di **Gantt AI**: porting del prototipo single-file `Gantt_V3.html`
(HTML+CSS+JS vanilla servito via `python3 -m http.server`) ad applicazione desktop nativa
Neutralino.js, secondo `NEUTRALINO-PORT-SPEC.md`.

**Implementation:**

1. ✅ **Architettura modulare** — il monolite da ~2000 righe è stato scomposto in moduli:
   - `resources/js/ado.js` — layer di accesso dati Azure DevOps (UNICO punto che conosce
     `dev.azure.com` e i campi `System.*`/`Microsoft.VSTS.*` — future-proofing multi-provider, spec TODO 7)
   - `resources/js/app.js` — core applicativo (albero, rollup, filtri, canvas, drag&drop)
   - `resources/js/storage.js` — persistenza su file (sostituisce localStorage)
   - `resources/js/logger.js` — sistema di logging portato da DevOps Time

2. ✅ **Persistenza Neutralino (spec §5)** — tre file in `<data>/Gantt AI/`:
   - `settings.json` (preferenze UI: filtri, righe collassate, zoom, tema, campi custom, debugMode)
   - `cache.json` (ultimo fetch riuscito: nodi + timestamp — file separato perché grande)
   - `secret.json` (PAT offuscato XOR+base64 + data salvataggio — mai in chiaro, mai loggato)

3. ✅ **Caching intelligente da DevOps Time** — batch fetch con fallback bisect ricorsivo
   (`AZURE_BULK_SMART_FETCHING.md`): un batch che fallisce con 404/400 viene diviso a metà e
   ritentato, isolando gli item inaccessibili in O(log N) chiamate.

4. ✅ **Logging + debug shortcut (pattern DevOps Time)** — `logger.always()` sempre attivo su
   `<data>/Gantt AI/logs/app.log`; `logger.debug()` gated dal flag `debugMode`, attivabile a
   runtime con **Ctrl+Shift+D** (persistito, indicatore DEBUG nella statusbar). F12/Ctrl+Shift+I
   mostra l'hint DevTools. Scrub automatico di stringhe simili a token nei log.

5. ✅ **Miglioramenti rispetto al prototipo:**
   - Tema chiaro/scuro **persistito** (spec §6.6)
   - Sprint calendar **configurabile** via `settings.json` → chiave `sprints` (spec §4/TODO)
   - Opzioni del filtro Sprint generate dinamicamente dal calendario (niente lista hardcoded)
   - Link esterni aperti nel **browser di sistema** via `Neutralino.os.open`
   - Flush dei salvataggi pendenti su `windowClose`

6. ✅ **Branding Gantt AI (spec §7/TODO 6)** — nessuna stringa "Gantt V3" visibile; icona
   applicativa dedicata (stile famiglia DevOps Time: rounded-rect gradiente, barre Gantt,
   diamante target, spark AI) generata in SVG + PNG 16-256 + ICO Windows.

7. ✅ **Build & distribuzione (pattern DevOps Time)** — `build-package.sh` (macOS/Linux) e
   `build-package.ps1` (Windows, con icona/metadati via rcedit): bump semantico della versione
   propagato su tutti i file, rinomina binari user-friendly, ZIP versionato, cartella Latest.

**Invarianti preservati dal prototipo (spec §11):**
- Fetch WIQL in due fasi (mai org-wide con i Task — fix VS402337 / limite 20.000)
- Normalizzazione date ADO con +12h prima del troncamento
- Task mai renderizzati come righe; rollup effort/consuntivato a cascata (`computeTaskAgg`)
  visibile anche su Epic/Feature
- Filtri a cascata Project → Epic → State con distinzione universo/candidati
- Drag&drop che scrive solo i campi cambiati, con rollback ottimistico su errore
- PAT mai mostrato in chiaro dopo il salvataggio (placeholder puntinato + stato)

**Testing:**
- `npx neu run` → l'app si avvia, tema/zoom/filtri persistono tra i riavvii
- Configurare un PAT (⚙️) → fetch live, barre renderizzate, tooltip con rollup
- Trascinare una barra con PAT read-only → toast di errore + rollback
- Ctrl+Shift+D → indicatore DEBUG in statusbar + log su file
