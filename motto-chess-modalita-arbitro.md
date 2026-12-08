# Motto Chess: modalità arbitro

Documento di progetto, 23 novembre 2026. Decisioni prese con Roberto in quattro giri di domande.
Punto 4 della lista dei desideri. Aggiornato l'8 dicembre 2026 (vedi "Decisioni dell'8/12").

## Decisioni dell'8/12/2026 (prevalgono su quanto scritto sotto)

- **Dove si trova:** per ora NASCOSTA in Impostazioni, come ultima voce (sotto "Analisi di fine
  partita"). Andrà nel menu iniziale solo quando Roberto l'avrà provata con altri arbitri.
- **Mossa impossibile scritta dall'arbitro:** solo "Mossa impossibile, riprova", nessuna domanda.
  Le mosse illegali dei giocatori si segnano solo con i loro pulsanti.
- **Regole di patta FIDE:** 50 mosse e tripla ripetizione NON chiudono la partita: l'app avvisa
  "il bianco/nero può reclamare la patta" e l'arbitro conferma con un pulsante. 75 mosse e
  quintupla ripetizione chiudono la partita da sole. Stallo e materiale insufficiente: da sole.
- **Auricolari:** avviso nella preparazione ("Usa gli auricolari: in vivavoce i giocatori sentono
  anche lo screen reader. Se esci dall'app, gli avvisi del tempo arrivano quando torni"). Al ritorno
  nell'app si leggono subito i due tempi.
- **Scegli la mossa:** prima lista con i pezzi in ordine fisso PEDONE, ALFIERE, CAVALLO, TORRE,
  DONNA, RE (solo quelli che possono muovere, con il numero di mosse). Seconda lista: le caselle
  dalla più probabile (in apertura le aperture classiche, poi Stockfish veloce, poi prese e scacchi,
  poi il resto). In cima alla prima lista "Mosse probabili" con 3-4 mosse di qualsiasi pezzo. Se
  Stockfish non ha finito, ordine semplice: non si aspetta mai. Pulsante "Ripeti l'ultima mossa".
  La scacchiera al tocco (navigazione verticale) resta sempre disponibile.
- **Lettura delle mosse** (scelta nella preparazione): ESTESA ("Bianco: cavallo da Genova 1 a
  Firenze 3", "Nero: pedone prende in Empoli 5") o COMPATTA ("Cavallo Firenze 3", "Prende Empoli
  5", "Empoli 5"). Colonne con le CITTÀ anche nella compatta (consigliato e predefinito); scelta
  "solo lettere" per chi la vuole.
- **Avvisi sul tempo:** per ciascun giocatore separatamente, una volta sola per soglia, con
  percentuale e tempo vero ("Al nero resta il 20 per cento: 1 minuto e 12 secondi"). Soglie 50,
  20, 5 per cento e un minuto (NIENTE 10 per cento). Percentuale sul tempo iniziale; se
  l'incremento riporta sopra la soglia, l'avviso non si ripete.
- **Struttura del codice:** registro di tutte le azioni (mosse, illegali, pause, correzioni del
  tempo, offerte di patta); lo stato si ricalcola dal registro. Annulla = togli l'ultima voce;
  Correzione = modifica una voce e rigioca; salvataggio e report escono dal registro.
- **Condivisione del report:** stesso sistema dell'esportazione delle partite (src/ui/share-game.js,
  .pgn o .txt con la condivisione del telefono).

## A cosa serve

Le partite tra giocatori non vedenti si giocano spesso in una chiamata di gruppo su WhatsApp.
Ogni giocatore ha la sua scacchiera, dice a voce la mossa, e un arbitro tiene il tempo e segna le
mosse. Oggi si usano programmi per Windows. Con la modalità arbitro, Motto Chess fa questo lavoro
su un telefono o un tablet: nessuno gioca nell'app, l'arbitro ascolta, inserisce le mosse e l'app
tiene gli orologi, controlla le regole e scrive il report ufficiale.

Funziona da sola, offline, su un solo dispositivo. Nel gioco online diventerà una parte più grande
(lì l'app stessa farà da arbitro).

## Chi la usa e come

- Gli arbitri sono di solito non vedenti o ipovedenti. Tutto deve funzionare con lo screen reader
  (VoiceOver, TalkBack, NVDA, JAWS) e con scritte grandi e ben contrastate.
- **Il punto critico:** l'arbitro usa spesso l'iPhone mentre è in chiamata WhatsApp con i giocatori.
  - Non può dettare: durante una chiamata la dettatura non c'è.
  - Con VoiceOver il doppio tocco a due dita chiude la chiamata: l'app non deve mai averne bisogno.
  - Non tutti hanno una tastiera Bluetooth.
  - Qualcuno userà un tablet per l'app e l'iPhone per la chiamata.

## 1. Preparazione della partita

Nella schermata iniziale c'è un nuovo pulsante: **Arbitra una partita**. Si apre la preparazione:

- **Torneo:** nome, scelto da un menu a tendina con i tornei già usati, oppure nuovo.
- **Turno**, e se serve tavolo o sala.
- **Luogo** (per esempio "Stanza WhatsApp").
- **Giocatori:** nome del bianco e del nero, scelti fra i nomi già usati oppure nuovi.
- **Email facoltative dei giocatori** (si possono aggiungere anche a fine partita, se le chiedono).
- **Arbitro:** nome ed email (sua o del torneo). Lì va sempre il report ufficiale.
- **Cadenza:** solo minuti e secondi di incremento, uguali per i due giocatori.
- **Regole sulle mosse illegali:** casella spenta all'inizio, cioè solo segnalazione e conteggio.
  Se accesa, si sceglie:
  - regolamento FIDE: al primo tentativo 2 minuti all'avversario, al secondo partita persa;
  - regola dell'arbitro: quanti minuti di penalità e dopo quanti tentativi si perde.
- **Avvisi sul tempo:** spenti o accesi. Se accesi, uno o più fra: quando a un giocatore resta il
  50 per cento del tempo, il 20 per cento, il 5 per cento, un minuto.
- **Modalità silenziosa:** accesa all'inizio. Niente suoni di gioco né musica, solo lo screen
  reader, per non disturbare la chiamata. Si può spegnere.
- **Set di pezzi** (conta solo per la grafica e, senza modalità silenziosa, per i suoni).

Tutte le scelte restano ricordate per la partita successiva, e si possono sempre cambiare.

Alla fine: pulsante **Avvia la partita**, che fa partire l'orologio del bianco.

## 2. Durante la partita

### Inserire le mosse

L'arbitro inserisce le mosse di tutti e due i colori, a turno. Quattro strade, tutte sulla stessa
schermata:

1. **Scegli la mossa**, il modo più veloce senza tastiera. Due elenchi brevi:
   - i pezzi di chi deve muovere che hanno almeno una mossa possibile ("Cavallo in Genova 1");
   - poi solo le caselle dove quel pezzo può andare o mangiare ("Firenze 3", "Hotel 3, prende
     il pedone").
   L'arrocco compare fra le mosse del re; la promozione chiede il pezzo. È sempre attivo.
2. **La scacchiera al tocco**, come nella partita normale.
3. **Il campo di testo, sempre visibile**, per la notazione compatta ("Nf3", "nf3", "e4",
   "g1f3", da sistemare anche "g1 f3" con lo spazio) e per i comandi.
4. **Lo stesso campo in notazione estesa** ("cavallo Firenze 3").

Dopo ogni mossa lo screen reader la ripete ("Bianco: cavallo in Firenze 3") e l'orologio passa
subito all'avversario, con l'incremento a chi ha mosso. Nessuna conferma: per gli errori ci sono
"Annulla l'ultima azione" e la Correzione. L'orologio dell'avversario parte a mossa completata,
cioè quando l'arbitro l'ha inserita, come vuole il regolamento FIDE per i non vedenti.

### Mosse illegali

- Pulsanti **Mossa illegale del bianco** e **Mossa illegale del nero**: l'arbitro li preme quando
  un giocatore annuncia una mossa impossibile. L'app conta il tentativo e applica la regola scelta
  nella preparazione (avviso, minuti all'avversario, partita persa).
- Se l'arbitro scrive o tocca sulla scacchiera una mossa illegale, l'app la rifiuta e chiede se
  segnarla come tentativo illegale del giocatore (potrebbe essere solo un errore di battitura
  dell'arbitro).

### Orologi e tempo

- **Pausa / Riprendi:** ferma e fa ripartire tutti e due gli orologi (dubbio, linea caduta).
- **Tempo rimasto:** pulsante e comando t. Tempi esatti di tutti e due ("Bianco 7 minuti e 12
  secondi, nero 3 minuti e 40"), da dire ai giocatori quando lo chiedono.
- **Correggi il tempo:** aggiungere o togliere minuti e secondi a un giocatore.
- **Avvisi automatici** scelti nella preparazione ("Al nero resta un minuto").
- L'orologio misura il tempo vero trascorso: resta giusto anche se l'arbitro passa un attimo a
  WhatsApp e torna.
- Lo schermo resta sempre acceso durante la partita.

### Offerte di patta

Pulsanti **Offerta di patta del bianco** e **del nero**. Se l'offerta è rifiutata resta scritta
nel report ("alla mossa 30 il bianco offre patta, rifiutata"); se accettata, si usa Patta
d'accordo.

### Comandi informativi

Tutti quelli della partita normale: pezzi (p), traverse e colonne (s3, sa), casella (i e4),
materiale (x), pezzi in pericolo (a), ultime mosse (l), più il tempo (t) e l'aiuto.

### Annullare un pulsante premuto per sbaglio

**Annulla l'ultima azione**: un pulsante sempre sullo schermo (si usa senza tastiera), con la
scorciatoia z per chi ha la tastiera. Toglie l'ultima cosa fatta, qualunque sia: mossa, mossa
illegale segnata (con la sua penalità), offerta di patta, correzione del tempo. Dice cosa ha
annullato ("Annullato: mossa illegale del bianco, tolti i 2 minuti al nero"). Premuto più volte,
torna indietro di più azioni. Gli orologi tornano ai tempi di quel momento.

## 3. Correzione

Per una mossa segnata male di cui ci si accorge dopo.

1. Pulsante **Correzione**: orologi fermi.
2. **Mossa precedente** e **Mossa successiva** per tornare indietro: ogni mossa viene letta.
3. Sulla mossa sbagliata si inserisce quella giusta (con "Scegli la mossa", la scacchiera o il
   testo).
4. L'app rigioca da sola le mosse successive.
   - Se restano tutte legali, si torna all'ultima posizione e si riprende.
   - Se una diventa illegale, l'app si ferma e lo dice ("La mossa 23 del nero non è più
     possibile"). Le mosse da lì in avanti si cancellano solo dopo la conferma dell'arbitro, e la
     partita riprende da quel punto.
5. Gli orologi restano come sono; se serve, l'arbitro usa Correggi il tempo.
6. La correzione resta scritta nel report.

## 4. Fine della partita

- **Automatica:** scacco matto, stallo, materiale insufficiente, regola delle 50 mosse.
  Ripetizione della posizione per tre volte: l'app la segnala, l'arbitro conferma.
- **Bandierina:** quando un tempo arriva a zero l'app lo annuncia. Se l'avversario non ha più
  materiale per dare matto, la partita è patta, come da regolamento.
- **Pulsanti:** Patta d'accordo, Abbandona il bianco, Abbandona il nero, Tempo scaduto. Chiedono
  sempre una conferma prima di chiudere la partita.
- **Perdita per mosse illegali**, se la regola lo prevede.

## 5. Report ufficiale e invio

Il report ha due parti:

- **Riepilogo leggibile:** torneo, turno, luogo, data, arbitro, giocatori, cadenza, risultato e
  come è finita, tempi finali, mosse illegali, correzioni, offerte di patta.
- **File PGN completo:** gli stessi dati nelle intestazioni (Event, Round, Site, Date, White,
  Black, TimeControl, Arbiter...), il tempo rimasto dopo ogni mossa nel formato standard (%clk,
  letto da Lichess e ChessBase), commenti per correzioni, mosse illegali e offerte di patta,
  risultato e motivo.

Invio a fine partita, a scelta, uno o tutti e due:

- **Invia su WhatsApp:** si apre la condivisione del telefono con il report pronto; l'arbitro
  sceglie il gruppo o la persona.
- **Invia per email:** si apre Mail con l'indirizzo dell'arbitro (o del torneo) e quelli dei
  giocatori già scritti, e il report nel testo.

Un'app che funziona dal browser non può spedire email da sola. L'invio automatico arriverà con
il server del gioco online (account Cloudflare, solo con il via di Roberto).

La partita finisce anche nelle Partite salvate: si può riprodurre, e l'analisi di fine partita
funziona per tutti e due i giocatori.

## 6. Protezioni

- La partita si salva da sola dopo ogni azione. Se l'app si chiude per sbaglio, alla riapertura
  chiede "Riprendere la partita arbitrata?", con gli orologi in pausa.
- Lo schermo resta acceso.
- Nessun gesto speciale dello screen reader (niente doppio tocco a due dita).

## 7. Ordine di lavoro proposto

1. Preparazione della partita, con i dati ricordati e i menu a tendina.
2. Schermata della partita: Scegli la mossa, scacchiera, campo di testo, orologi, pausa, tempo
   rimasto, comandi, Annulla l'ultima azione, salvataggio automatico.
3. Mosse illegali e regole, offerte di patta, correzione del tempo, avvisi.
4. Correzione delle mosse.
5. Fine della partita, report, PGN, invio.
6. Traduzioni (inglese, spagnolo, francese) e capitolo nuovo nel manuale sul sito.

Prova con l'arbitro vero (VoiceOver, iPhone in chiamata WhatsApp) dopo i punti 2 e 5.

## Più avanti, con il gioco online

- Invio automatico del report per email.
- L'app stessa come arbitro, con i giocatori collegati.
- Tornei con più turni e tabelloni.
