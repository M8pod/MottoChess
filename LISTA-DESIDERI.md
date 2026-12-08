# Motto Chess: lista dei desideri

Aggiornata il 23 novembre 2026 (prima versione il 21, dopo la presentazione). Le richieste nuove arrivano da chi ha
assistito; le altre erano già in programma. Quando un punto è fatto lo si segna qui con la data,
e si aggiorna la pagina del sito (mottopodcast.org/motto-chess).

## Da chiudere subito

- **Audio su iPhone con la dettatura** (corretto e pubblicato il 21/11): musica e suoni del set
  non partivano e la musica si inceppava. Da provare sull'iPhone con la dettatura.

## Fatti e pubblicati il 21/11/2026 (provati in Chrome, da provare sull'iPhone)

- **Annulla mossa** (punto 1): comando `z`, a voce "annulla", "annulla mossa", "torna indietro";
  pulsante "Annulla mossa". Toglie la tua mossa e la risposta di Stockfish, se è già arrivata
  (se Stockfish sta ancora pensando lo ferma). Gli orologi tornano ai tempi di quel momento.
- **Chiedi patta** (punto 2): comando `=`, a voce "patta", "chiedi patta", "offro patta";
  pulsante "Chiedi patta". Otto rifiuti diversi più uno speciale alla terza richiesta, in
  quattro lingue (`src/themes/draw-refusals.js`).
- **Sospendi a comando** (segnalazione di Roberto): comando `q`, a voce "sospendi",
  "sospendi partita", "salva ed esci". Prima c'era solo il pulsante.
- Pagina del sito aggiornata (capitoli 5 e 8). Resta da rifare la foto della partita in corso
  (media 7576), che mostra ancora tre pulsanti invece di cinque.

## Fatti e pubblicati il 23/11/2026 (provati in Chrome, da provare sull'iPhone con VoiceOver)

- **Analisi di fine partita nuova** (punto 3): spiega a parole il perché di ogni errore (pezzo in
  presa, pezzo lasciato senza difesa, minaccia non vista, forchetta, matto concesso o mancato,
  presa mancata, materiale perso) e la correzione; riepilogo con precisione da 0 a 100 e momento
  decisivo; apertura, mediogioco, finale; mosse migliori; tutte le mosse. Linguaggio esteso o
  scacchistico, in quattro lingue. Spenta per chi apre l'app la prima volta; impostazioni
  nell'ultima sezione di Impostazioni (lettura tutta di seguito o una frase alla volta, parti da
  analizzare, veloce o accurata).
- **Schermata Analisi**: player a frasi, salto alle sezioni, scacchiera che va al momento di cui
  si parla con caselle colorate e forme diverse per gli ipovedenti, domande sulla scacchiera,
  legenda dei colori a richiesta, testo completo, file .txt da salvare o condividere. Si apre a
  fine partita e dal nuovo pulsante "Analisi della partita" nelle Partite salvate (anche per le
  partite importate); le analisi restano salvate.
- **Link al manuale** sul sito: nella schermata iniziale, nell'aiuto dei comandi e in
  Impostazioni > Informazioni.
- Progetto della **modalità arbitro** (punto 4) scritto e approvato:
  `motto-chess-modalita-arbitro.md`. Da costruire quando Roberto ha tempo.

## Fatto e pubblicato l'8/12/2026

- **Esportazione della partita** (segnalazione dei giocatori: il file scaricato dall'iPhone non si
  apriva). Al posto di "Scarica .pgn" ci sono due pulsanti, "Condividi .pgn" (formato classico per
  i programmi di scacchi) e "Condividi .txt" (versione leggibile ovunque: intestazioni, una mossa
  per riga, PGN in fondo). Sui telefoni si apre la condivisione (WhatsApp, Mail, File), sul
  computer il file si scarica. Nome pulito ("Partita del 08-12-2026 10.02.33 Hai vinto...").
  I pulsanti ci sono nelle Partite salvate e a fine partita. Da provare sull'iPhone.

- **Modalità arbitro, passi 1 e 2** (in prova, NASCOSTA in Impostazioni come ultima voce):
  preparazione con nomi ricordati, cadenza, regola delle mosse illegali, avvisi del tempo per
  giocatore (50, 20, 5 per cento, un minuto), lettura compatta o estesa, città o lettere,
  avviso sugli auricolari; partita con "Scegli la mossa" (mosse probabili, pezzi in ordine
  fisso, caselle dalla più probabile con Stockfish e aperture), scacchiera al tocco, campo di
  testo (anche "g1 f3" con lo spazio), orologi a tempo vero, pausa, tempo rimasto, annulla
  l'ultima azione, mosse illegali (FIDE o regola dell'arbitro), offerte di patta, patte FIDE
  (50 mosse e tripla solo su reclamo, 75 e quintupla automatiche), bandierina, salvataggio e
  ripresa in pausa, schermo acceso, tempi letti al ritorno nell'app. A fine partita PGN con
  %clk nelle Partite salvate e Condividi .pgn/.txt.
- **Modalità arbitro, passi 3-6** (8/12/2026, sempre nascosta): Correggi il tempo; Correzione
  delle mosse (orologi in pausa, Mossa precedente/successiva, Correggi questa mossa con liste,
  scacchiera o testo; le mosse dopo si rigiocano, se una non è più possibile si cancella da lì
  solo con conferma; si annulla con Annulla l'ultima azione); report leggibile (Leggi il report,
  Invia il report per email con Mail già compilata, Condividi il report); comandi x e a detti in
  modo neutro per i due colori; suoni se la modalità silenziosa è spenta; traduzioni inglese,
  spagnolo, francese. Il capitolo del manuale si scrive SOLO quando Roberto la rende pubblica.

## Richieste nuove (presentazione del 21/11/2026)

1. **Annullare la propria ultima mossa contro Stockfish.** Serve quando si sbaglia a scrivere o a
   dettare: si toglie la propria mossa (e la risposta di Stockfish, se è già arrivata) e la si
   rifà. Comando a parole e pulsante. Lavoro piccolo.
   Collegamento: nell'online esiste già "annullamento con consenso", che è un'altra cosa (lì
   serve il sì dell'avversario).

2. **Chiedere la patta a Stockfish, come easter egg.** Si apre una finestra e la voce narrante
   legge un testo molto divertente in cui Stockfish rifiuta la patta. Più testi diversi, scelti
   a caso, nelle quattro lingue. Lavoro piccolo.

3. **Analisi di fine partita più completa, consultabile per parametri.** FATTA e pubblicata il
   23/11/2026: vedi "Fatti e pubblicati il 23/11/2026" qui sotto. Oggi c'è un commento
   con i tre errori più pesanti. Parametri proposti, ognuno da chiedere con un comando a voce o
   da un menu:
   - **Precisione**: un voto da 0 a 100 per te e per Stockfish (come su Lichess).
   - **Fasi della partita**: come hai giocato in apertura, nel mediogioco e nel finale.
   - **Errori**: imprecisioni, errori ed errori gravi, con la mossa migliore che c'era.
   - **Occasioni mancate**: matti non visti, pezzi che potevi prendere gratis.
   - **Momento decisivo**: la mossa in cui la partita è girata.
   - **Pezzi**: quali pezzi hai usato meglio e quali hai perso male.
   - **Tempo** (solo nelle partite a tempo): dove hai pensato tanto e dove troppo poco.
   - **Apertura**: nome dell'apertura e fino a che punto l'hai giocata bene.
   L'analisi resta salvata con la partita e si può riascoltare dalle partite salvate.
   - **In cantiere (23/11/2026, da rivalutare):** nella schermata Analisi, i pulsanti "Mostra la
     mossa giocata" / "Mostra la mossa migliore", che fanno la mossa sulla scacchiera e poi
     "Torna alla posizione". Roberto teme che confonda chi è ai primi livelli: non si fa nella
     prima versione. Insieme a questo, l'idea di provare una mossa propria e farsi dire da
     Stockfish se era buona.

4. **Modalità arbitro.** Per le partite tra non vedenti in stanza WhatsApp, oggi gestite con
   programmi Windows come Orologik di Gabriele Battaglia. Nessuno gioca nell'app:
   l'arbitro ascolta i giocatori, scrive o detta le mosse e tiene l'orologio.
   - Orologio a due tempi con pausa (l'arbitro ferma gli orologi per un dubbio).
   - Tutti i comandi informativi di oggi (posizione dei pezzi, casella, materiale, ultime mosse).
   - **Correzione**: si bloccano orologi e partita, si torna indietro mossa per mossa, si
     corregge la mossa sbagliata, poi si torna all'ultima posizione e si riprende.
     Da chiarire: se la mossa corretta rende illegali quelle dopo, cosa si fa.
   - Pulsanti dedicati: patta d'accordo, abbandono del bianco, abbandono del nero, tempo
     scaduto.
   - PGN completo da salvare e inviare: giocatori, evento, luogo, data, cadenza, arbitro, tempi
     di ogni mossa, correzioni fatte, esito.
   Collegamento: è un pezzo del progetto online (dove l'app stessa fa da arbitro), ma la
   modalità arbitro funziona anche da sola, offline, su un solo telefono.

5. **Sezione puzzle.** Esercizi di tattica (matto in 1, in 2, vinci materiale) letti dalla voce,
   risolti scrivendo o dettando la mossa. Fonte possibile: il database libero dei puzzle di
   Lichess (licenza CC0), da selezionare e filtrare per difficoltà.

6. **Due giocatori sullo stesso dispositivo.** Per esempio un tablet in mezzo al tavolo: a turno
   ciascuno fa la mossa con la scacchiera (navigazione verticale), scrivendo, dettando o con la
   tastiera Bluetooth. La voce dice chi deve muovere; orologio facoltativo. Da decidere: se
   girare la scacchiera a ogni turno per chi vede.

## Già in programma

- **Gioco online** (approvato il 13/11, si parte solo con l'ok di Roberto): piano completo in
  `ONLINE-piano-di-lavoro.md`.
- **Lingua giapponese**: da far rileggere a una persona madrelingua.
- **Set Samurai vs Ninja**: oggi "in arrivo" e non selezionabile, mancano disegni e suoni.
- **Suono di fine sessione del set classico**: oggi è un segnaposto
  (`chess_session_end_placeholder_v1.mp3`).
