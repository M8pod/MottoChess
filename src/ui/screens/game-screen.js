import { GameCore } from '../../game-core/game-core.js';
import { Engine, eloForLevel } from '../../engine/engine.js';
import { parseMoveText, parseCommandText } from '../../io-text/io-text.js';
import {
  moveToCompactText,
  moveToExpandedText,
  promotionConfirmationText,
  formatDuration,
  describeSquareForListing,
  describePieceLocations,
  describeSquareInfo,
  describeHangingPieces,
  describeMaterial,
  fileName,
  colorName,
} from '../../themes/i18n-voice.js';
import { t, getLanguage } from '../../i18n/i18n.js';
import { AMBIENT_TRACKS, ambientTrackAllowed, setOwnAmbientTrack, paceFor } from '../../session/settings.js';
import { loadLastConfig, saveLastConfig } from '../../session/options.js';
import { factionsByColor, playerFaction } from '../../themes/factions.js';
import { pieceSetLabel } from '../../themes/pieces.js';
import { boardColorsFor } from '../board-colors.js';
import { BoardView } from '../board.js';
import { ChessClock } from '../clock.js';
import { askPromotionChoice, askResignConfirmation, showHelpDialog, openDialog } from '../modal.js';
import { drawRefusalText } from '../../themes/draw-refusals.js';
import { applyPgnMetadata, outcomeTexts, saveGame } from '../../pgn/pgn.js';
import { shareButtons } from '../share-game.js';
import { AmbientPlayer } from '../ambient-player.js';
import { audioDiagnostics } from '../audio-context.js';
import { saveGameProgress, loadGameProgress, clearGameProgress } from '../../session/game-progress.js';
import { openingNameForFen, lastOpeningName, OPENING_MAX_PLY } from '../../themes/openings.js';
import { analyseGame, progressText } from '../../analysis/game-analysis.js';
import { FULL_PARTS, buildSections } from '../../analysis/analysis-text.js';
import { analysisKey, saveAnalysis } from '../../analysis/analysis-store.js';

const FILES_ORDER = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function computeResultTag(outcome) {
  if (!outcome) return '*';
  if (outcome.kind === 'checkmate') return outcome.winner === 'w' ? '1-0' : '0-1';
  if (outcome.kind === 'draw') return '1/2-1/2';
  if (outcome.kind === 'timeout') return outcome.loser === 'w' ? '0-1' : '1-0';
  if (outcome.kind === 'resign') return outcome.loser === 'w' ? '0-1' : '1-0';
  return '*';
}

function sessionForPgn(session) {
  return {
    color: session.color,
    level: session.level,
    pieceSet: session.pieceSet,
    pieceSetLabel: pieceSetLabel(session.pieceSet),
    faction: playerFaction(session.pieceSet, session.color, session.faction),
    factions: factionsByColor(session.pieceSet, { faction: session.faction, color: session.color }),
    levelElo: eloForLevel(session.level),
    timeEnabled: session.timeEnabled,
    minutes: session.minutes,
    incrementSec: session.incrementSec,
    startedAt: session.startedAt,
  };
}

// Salva nell'archivio "Partite salvate" una partita conclusa (o interrotta,
// con risultato "*").
function archiveGame(gameCore, session, settings, outcome, labelSuffix) {
  const resultTag = computeResultTag(outcome);
  const pgnText = applyPgnMetadata(gameCore, {
    session: sessionForPgn(session),
    pgnOptions: settings.pgn,
    result: resultTag,
    outcome,
  });
  const locale = { en: 'en-GB', es: 'es-ES', fr: 'fr-FR' }[getLanguage()] || 'it-IT';
  const dateLabel = new Date(session.startedAt).toLocaleString(locale);
  // Il titolo è ciò che VoiceOver legge nell'elenco: esito a parole e set,
  // non il "1-0" del PGN.
  const esito = labelSuffix || outcomeTexts(outcome, session.color).esito;
  const label = t('Partita del {date}: {outcome}, set {set}', { date: dateLabel, outcome: esito, set: pieceSetLabel(session.pieceSet) });
  saveGame({ pgn: pgnText, label });
  return { pgn: pgnText, label };
}

// Una partita sospesa che viene sostituita da una nuova non va persa: finisce
// in "Partite salvate" come interrotta (risultato "*").
function archiveSuspendedGame(settings) {
  const progress = loadGameProgress();
  if (!progress) return;
  clearGameProgress();
  if (progress.moves.length === 0) return;
  const core = new GameCore();
  try {
    progress.moves.forEach((san) => core.chess.move(san));
  } catch {
    return;
  }
  archiveGame(core, progress.session, settings, null, t('interrotta'));
}

function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// payload: la sessione di una partita nuova
//   { color: 'w'|'b', timeEnabled, minutes, incrementSec, level, pieceSet,
//     faction, ambientTrack, startedAt }
// oppure { resume: true } per riprendere la partita sospesa (vedi
// session/game-progress.js).
// faction è la fazione impersonata dal giocatore nei set che la prevedono
// (già sciolta, mai 'casuale'); negli altri set è null/assente.
export function renderGameScreen(container, ctx, payload) {
  const { settings, sound, narrator, navigate } = ctx;
  // Voce e musica si possono cambiare anche durante la partita: la scelta
  // vale da subito e resta salvata per le partite successive.
  function persistSettings() {
    ctx.saveSettings(structuredClone(settings));
  }

  let resumeState = null;
  if (payload && payload.resume) {
    resumeState = loadGameProgress();
    if (!resumeState) {
      navigate('home');
      return null;
    }
  } else {
    archiveSuspendedGame(settings);
  }
  const session = resumeState ? resumeState.session : payload;

  container.innerHTML = '';
  const heading = document.createElement('h2');
  heading.className = 'sr-only';
  heading.textContent = t('Partita');
  container.appendChild(heading);

  const clockBar = document.createElement('div');
  clockBar.className = 'clock-bar';
  clockBar.hidden = !session.timeEnabled;
  const yourClock = document.createElement('span');
  yourClock.className = 'clock-you';
  const oppClock = document.createElement('span');
  oppClock.className = 'clock-opp';
  clockBar.append(yourClock, oppClock);
  container.appendChild(clockBar);

  const boardContainer = document.createElement('div');
  boardContainer.className = 'board-container';
  container.appendChild(boardContainer);

  const functionBox = document.createElement('div');
  functionBox.className = 'function-box';
  // "Abbandona" e non "Resign": con la pagina in italiano gli screen reader
  // leggevano la parola inglese con la pronuncia italiana.
  const resignBtn = document.createElement('button');
  resignBtn.type = 'button';
  resignBtn.textContent = t('Abbandona');
  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.textContent = t('Aiuto');
  helpBtn.addEventListener('click', () => showHelpDialog());
  // Uscire senza abbandonare: la partita resta salvata e si riprende dalla
  // schermata iniziale.
  const suspendBtn = document.createElement('button');
  suspendBtn.type = 'button';
  suspendBtn.textContent = t('Sospendi e torna al menu');
  // Annulla la propria ultima mossa e chiedi patta (21/11/2026): anche a
  // comando, "z"/"annulla" e "="/"patta".
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.textContent = t('Annulla mossa');
  const drawBtn = document.createElement('button');
  drawBtn.type = 'button';
  drawBtn.textContent = t('Chiedi patta');
  functionBox.append(undoBtn, drawBtn, resignBtn, helpBtn, suspendBtn);
  container.appendChild(functionBox);

  // Voce e musica durante la partita (richiesta dei tester, 11/11/2026): lo
  // stile della narrazione, la traccia e il volume della sola musica. Gli
  // stessi cambi si fanno dal campo comandi con "v", "m", "m+" e "m-".
  const liveFs = document.createElement('fieldset');
  liveFs.className = 'live-settings';
  const liveLegend = document.createElement('legend');
  liveLegend.textContent = t('Voce e musica');
  liveFs.appendChild(liveLegend);

  function liveRow(labelText, inputEl) {
    const div = document.createElement('div');
    div.className = 'field';
    const label = document.createElement('label');
    label.textContent = `${t(labelText)} `;
    label.appendChild(inputEl);
    div.appendChild(label);
    return div;
  }

  const styleSelect = document.createElement('select');
  [
    ['compatto', 'Compatto (es. N f3)'],
    ['espanso', 'Espanso, più semplice (es. cavallo in Firenze 3)'],
  ].forEach(([value, text]) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = t(text);
    styleSelect.appendChild(o);
  });
  styleSelect.value = settings.narrationStyle;
  liveFs.appendChild(liveRow('Stile narrazione', styleSelect));

  const trackSelect = document.createElement('select');
  Object.entries(AMBIENT_TRACKS).filter(([key]) => ambientTrackAllowed(key, session.pieceSet)).forEach(([key, track]) => {
    const o = document.createElement('option');
    o.value = key;
    o.textContent = t(track.label);
    trackSelect.appendChild(o);
  });
  liveFs.appendChild(liveRow('Musica', trackSelect));

  const musicVolume = document.createElement('input');
  musicVolume.type = 'range';
  musicVolume.min = '0';
  musicVolume.max = '1';
  musicVolume.step = '0.05';
  const musicVolumeOut = document.createElement('span');
  musicVolumeOut.className = 'volume-value';
  musicVolumeOut.setAttribute('aria-hidden', 'true');
  const musicVolumeRow = liveRow('Volume musica', musicVolume);
  musicVolumeRow.appendChild(musicVolumeOut);
  liveFs.appendChild(musicVolumeRow);
  container.appendChild(liveFs);

  const postGamePanel = document.createElement('div');
  postGamePanel.className = 'post-game-panel';
  postGamePanel.hidden = true;
  container.appendChild(postGamePanel);

  // Il campo comandi è l'ULTIMO elemento della schermata: così, se il focus di
  // VoiceOver si perde, si ritrova sempre in fondo alla pagina.
  //
  // Volutamente NON è un <form>: su iPhone, con tastiera Bluetooth, l'Invio
  // dentro un form innesca la "implicit submission" di WebKit, che come
  // effetto collaterale toglie il focus al campo (è il meccanismo che chiude
  // la tastiera a schermo). Con VoiceOver attivo il cursore resta quindi senza
  // elemento e salta in cima allo schermo, sulla barra di stato / Dynamic
  // Island. Senza form quel percorso non può proprio scattare: l'Invio lo
  // gestiamo noi da 'keydown' e il focus non si muove mai dal campo.
  const commandBar = document.createElement('div');
  commandBar.className = 'move-form';
  const textInput = document.createElement('input');
  textInput.type = 'text';
  textInput.autocomplete = 'off';
  textInput.enterKeyHint = 'send';
  textInput.setAttribute('aria-label', t("Comando mossa testuale o comando informativo (aiuto per l'elenco)"));
  textInput.placeholder = t('es. e4, Empoli 4, aiuto...');
  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.textContent = t('Invia');
  commandBar.append(textInput, submitBtn);
  container.appendChild(commandBar);

  const gameCore = new GameCore();
  if (resumeState) {
    try {
      resumeState.moves.forEach((san) => gameCore.chess.move(san));
    } catch {
      // Salvataggio danneggiato: meglio ripartire dal menu che giocare una
      // posizione sbagliata.
      clearGameProgress();
      navigate('home');
      return null;
    }
  }
  let selectedSquare = null;
  let legalTargetsForSelected = new Map();
  let gameOver = false;
  let destroyed = false;
  let clock = null;
  let engine = null;
  // Promessa risolta quando Stockfish è inizializzato e ha il livello
  // impostato: chi gioca col bianco può muovere prima che il motore sia
  // pronto, e la sua prima risposta deve aspettare (prima poteva partire
  // senza il limite di forza impostato).
  let engineReady = null;

  const boardView = new BoardView(boardContainer, { onSquareClick });
  const ambient = new AmbientPlayer();
  let ambientTrackKey = ambientTrackAllowed(session.ambientTrack, session.pieceSet) ? session.ambientTrack : 'nessuna';
  // Ultima traccia vera scelta: "m" riaccende quella dopo averla spenta (di
  // partenza la traccia propria del set, se ne ha una).
  let lastRealTrack = ambientTrackKey !== 'nessuna' ? ambientTrackKey : (setOwnAmbientTrack(session.pieceSet) || 'newage');
  trackSelect.value = ambientTrackKey;

  function percent(value) {
    return Math.round(Number(value) * 100);
  }

  function refreshMusicVolume() {
    musicVolume.value = String(settings.volumeAmbient);
    musicVolume.setAttribute('aria-valuetext', t('{n} per cento', { n: percent(settings.volumeAmbient) }));
    musicVolumeOut.textContent = `${percent(settings.volumeAmbient)}%`;
  }
  refreshMusicVolume();

  function setMusicVolume(value) {
    settings.volumeAmbient = Math.max(0, Math.min(1, Math.round(value * 20) / 20));
    ambient.setVolume(settings.volumeAmbient);
    refreshMusicVolume();
    persistSettings();
  }

  // Cambia traccia (o 'nessuna' per spegnere) e la ricorda: per riprendere
  // questa partita e come scelta delle partite successive.
  function setTrack(key) {
    ambientTrackKey = key;
    if (key !== 'nessuna') lastRealTrack = key;
    trackSelect.value = key;
    session.ambientTrack = key;
    saveLastConfig({ ...loadLastConfig(settings.defaultPieceSet), ambientTrack: key });
    if (gameOver || key === 'nessuna') ambient.stop();
    else ambient.play(key, settings.volumeAmbient);
  }

  function setNarrationStyle(style) {
    settings.narrationStyle = style;
    styleSelect.value = style;
    persistSettings();
  }

  styleSelect.addEventListener('change', () => setNarrationStyle(styleSelect.value));
  trackSelect.addEventListener('change', () => setTrack(trackSelect.value));
  musicVolume.addEventListener('input', () => setMusicVolume(Number(musicVolume.value)));

  // Chi occupa quale colore in questa partita, nei set a fazioni: { w, b }
  // (null per gli altri set). Calcolata una volta sola: vale fino alla fine.
  const factions = factionsByColor(session.pieceSet, {
    faction: session.faction,
    color: session.color,
  });
  // Contesto passato ai suoni. La fazione è quella di CHI AGISCE — come il
  // pezzo, che nelle catture è quello che mangia — così un set a fazioni può
  // far sentire "chi ha mosso" senza che il chiamante sappia come.
  function soundCtxFor(color, piece) {
    return {
      pieceSet: session.pieceSet,
      piece,
      faction: factions ? factions[color] : null,
    };
  }

  function currentColors() {
    return boardColorsFor(settings, session.pieceSet);
  }

  async function renderBoardAndControls() {
    const { lightHex, darkHex, pieceColors } = currentColors();
    await boardView.render({
      boardMatrix: gameCore.board(),
      orientation: session.color,
      lightHex,
      darkHex,
      pieceColors,
      selectedSquare,
      legalTargets: new Set(legalTargetsForSelected.keys()),
      pieceSet: session.pieceSet,
      factions,
    });
  }

  // Il campo testo resta sempre abilitato: i comandi informativi (l, c,
  // s+numero/lettera, aiuto) devono funzionare anche fuori dal proprio turno
  // e a partita finita. Solo l'invio di una mossa vera è vincolato al turno
  // (vedi submitCurrentInput).
  //
  // Il focus torna al campo comandi dopo ogni invio, ma NON viene mai tolto
  // alla scacchiera (se l'utente la sta esplorando al tocco o con VoiceOver,
  // rubargli il focus lo riporterebbe indietro a ogni mossa dell'avversario)
  // né a un dialogo aperto (es. "aiuto"): lì il focus lo gestisce il <dialog>
  // nativo, compreso il ripristino sul campo comandi alla chiusura.
  function focusInput() {
    if (!textInput.isConnected) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest('.board-container')) return;
    if (active instanceof HTMLElement && active.closest('dialog')) return;
    if (active === textInput) return;
    textInput.focus();
  }

  // ANCORAGGIO DEL CAMPO COMANDI (VoiceOver + tastiera Bluetooth).
  //
  // Come nelle altre app di scacchi accessibili: si scrive la mossa, Invio,
  // si sentono la propria mossa e quella dell'avversario, e il cursore resta
  // nel campo pronto per la mossa successiva. Su iOS però il sistema a volte
  // toglie il focus al campo "verso il nulla" (nessun altro elemento lo
  // riceve): succede quando decide di chiudere la tastiera, quando la pagina
  // cambia molto, al ritorno da una notifica. VoiceOver resta allora senza
  // cursore e salta altrove (spesso in cima, sulla barra di stato).
  //
  // Prima la rete di sicurezza restava attiva solo 1,5 secondi dopo ogni
  // mossa: ma Stockfish può pensare fino a 6 secondi, e se la sua mossa
  // arrivava dopo quella finestra la perdita di focus non veniva più
  // corretta. Era il "a volte" del problema.
  //
  // Ora la regola è permanente per tutta la partita:
  //  - focus perso verso il nulla, senza un tocco/clic dell'utente appena
  //    prima -> il cursore torna SEMPRE nel campo (con più tentativi, perché
  //    iOS a volte ignora il primo);
  //  - focus passato a un altro elemento (l'utente esplora col dito o con la
  //    tastiera, apre un dialogo, tocca la scacchiera) -> lo si rispetta;
  //  - tocco/clic su uno spazio vuoto della pagina -> lo si rispetta.
  // Esplorare col dito con VoiceOver non sposta il focus del campo, quindi
  // non viene mai ostacolato.
  const RECENT_GESTURE_MS = 800;
  let lastPointerGestureAt = 0;
  function notePointerGesture(e) {
    if (e.target === textInput) return;
    lastPointerGestureAt = Date.now();
  }
  document.addEventListener('pointerdown', notePointerGesture, true);
  document.addEventListener('touchstart', notePointerGesture, { capture: true, passive: true });

  // Registro delle ultime perdite di focus, leggibile col comando "diagnosi":
  // se il cursore dovesse ancora spostarsi, chi gioca può farsi dire cosa è
  // successo e riferirlo, senza strumenti di sviluppo.
  const focusLog = [];
  function logFocusEvent(text) {
    const now = new Date();
    const stamp = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    focusLog.push(`${stamp} ${text}`);
    if (focusLog.length > 8) focusLog.shift();
  }

  function describeElement(el) {
    if (!el || el === document.body) return 'nessun elemento';
    const label = el.getAttribute('aria-label') || el.textContent || el.tagName;
    return label.trim().slice(0, 40);
  }

  // Il campo deve tornare al suo posto? No se un dialogo è aperto, se il focus
  // è su un altro elemento, se la schermata non c'è più o la pagina è
  // nascosta.
  function shouldReanchor() {
    if (destroyed || !textInput.isConnected) return false;
    if (document.visibilityState === 'hidden') return false;
    if (document.querySelector('dialog[open]')) return false;
    const active = document.activeElement;
    return !active || active === document.body || active === document.documentElement;
  }

  function reanchor(reason) {
    // Tre tentativi distanziati: iOS può rifiutare un focus() chiesto mentre
    // sta ancora elaborando la perdita di focus o un aggiornamento della
    // pagina.
    [0, 250, 800].forEach((delay) => {
      setTimeout(() => {
        if (!shouldReanchor()) return;
        textInput.focus();
        if (delay === 0) logFocusEvent(`cursore riportato nel campo (${reason})`);
      }, delay);
    });
  }

  textInput.addEventListener('focusout', (e) => {
    if (e.relatedTarget) {
      logFocusEvent(`focus passato a: ${describeElement(e.relatedTarget)}`);
      return; // scelta dell'utente (o dialogo): si rispetta
    }
    if (Date.now() - lastPointerGestureAt < RECENT_GESTURE_MS) {
      logFocusEvent('focus lasciato con un tocco');
      return;
    }
    logFocusEvent('focus perso verso il nulla');
    reanchor('perdita di focus');
  });

  // Al ritorno nell'app (notifica, Siri, multitasking) il cursore torna nel
  // campo se nel frattempo è rimasto senza elemento.
  function onReturnToApp() {
    if (document.visibilityState !== 'visible') return;
    if (shouldReanchor()) reanchor('ritorno nell\'app');
  }
  document.addEventListener('visibilitychange', onReturnToApp);
  window.addEventListener('focus', onReturnToApp);


  function updateClockDisplay(remaining) {
    if (!session.timeEnabled) return;
    const youMs = remaining[session.color];
    const oppColor = session.color === 'w' ? 'b' : 'w';
    const oppMs = remaining[oppColor];
    // L'orologio scatta 4 volte al secondo ma il testo cambia una volta al
    // secondo: riscriverlo comunque era una modifica della pagina ogni 250
    // ms, rumore inutile per lo screen reader (e una delle cose che possono
    // disturbare il cursore di VoiceOver).
    const youText = `${t('Tu')}: ${formatClock(youMs)}`;
    const oppText = `${t('Avversario')}: ${formatClock(oppMs)}`;
    if (yourClock.textContent !== youText) yourClock.textContent = youText;
    if (oppClock.textContent !== oppText) oppClock.textContent = oppText;
  }

  if (session.timeEnabled) {
    clock = new ChessClock({
      minutes: session.minutes,
      incrementSec: session.incrementSec,
      callbacks: {
        onTick: updateClockDisplay,
        onWarning10: (side, remainingMs) => {
          if (side !== session.color || !settings.timeWarning10Enabled) return;
          narrator.announce(
            t('Attenzione, tempo in esaurimento: restano circa {time}.', { time: formatDuration(remainingMs) })
          );
        },
        onWarning5: (side, remainingMs) => {
          if (side !== session.color || !settings.timeWarning5Enabled) return;
          narrator.announce(
            t('Attenzione, tempo quasi scaduto: restano circa {time}.', { time: formatDuration(remainingMs) })
          );
        },
        onElapsed10Min: (markMs) => {
          if (!settings.timeElapsedEvery10MinEnabled) return;
          narrator.announce(t('Sono trascorsi {n} minuti di gioco.', { n: Math.round(markMs / 60000) }));
        },
        onFlag: (side) => endGame({ kind: 'timeout', loser: side }),
      },
    });
    if (resumeState && resumeState.clock) clock.restore(resumeState.clock);
    updateClockDisplay(clock.remaining);
  }

  // Salvataggio della partita in corso, per poterla riprendere (dopo ogni
  // mossa, quando l'app va in background e quando si esce dalla schermata).
  function persistProgress() {
    if (gameOver) return;
    saveGameProgress({
      session,
      moves: gameCore.history({ verbose: false }),
      clock: clock ? clock.snapshot() : null,
    });
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'hidden') persistProgress();
  }
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', persistProgress);

  function autoSaveGame(outcome) {
    return archiveGame(gameCore, session, settings, outcome);
  }

  function endGame(outcome) {
    if (gameOver) return;
    gameOver = true;
    clearGameProgress();
    if (clock) clock.stop();
    ambient.stop();

    let soundKey;
    let text;
    if (outcome.kind === 'checkmate') {
      const won = outcome.winner === session.color;
      soundKey = won ? 'outcome_win_checkmate' : 'outcome_loss_checkmate';
      text = won ? t('Scacco matto. Hai vinto.') : t('Scacco matto. Hai perso.');
    } else if (outcome.kind === 'draw') {
      soundKey = 'outcome_draw';
      const map = {
        stalemate: 'Patta per stallo.',
        threefold: 'Patta per tripla ripetizione.',
        fifty: 'Patta per regola delle cinquanta mosse.',
        insufficient: 'Patta per materiale insufficiente.',
      };
      text = t(map[outcome.reason]);
    } else if (outcome.kind === 'timeout') {
      const lost = outcome.loser === session.color;
      soundKey = lost ? 'outcome_loss_resign_timeout' : 'outcome_win_resign_timeout';
      text = lost ? t('Tempo scaduto. Hai perso.') : t("Tempo scaduto per l'avversario. Hai vinto.");
    } else {
      soundKey = 'outcome_loss_resign_timeout';
      text = t('Hai abbandonato la partita. Hai perso.');
    }

    // Prima finisce di leggere la mossa che ha chiuso la partita, poi il
    // suono dell'esito, la pausa e la voce.
    const outcomeSound = soundKey;
    audioSequence = waitUntilQuiet().then(() =>
      soundsThenVoice([() => sound.playGame(outcomeSound, soundCtxFor(session.color), 6000)], [text])
    );
    const archived = autoSaveGame(outcome);

    postGamePanel.hidden = false;
    postGamePanel.innerHTML = '';
    const resultText = document.createElement('p');
    resultText.textContent = text;
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.textContent = t('Torna al menu');
    menuBtn.addEventListener('click', () => {
      sound.playGame('session_end', soundCtxFor(session.color));
      if (engine) engine.destroy();
      stopAnalysis();
      navigate('home');
    });
    // Condivisione della partita appena finita (WhatsApp, Mail, File).
    const shareRow = document.createElement('div');
    shareRow.className = 'post-game-share';
    shareRow.append(...shareButtons({ pgn: archived.pgn, label: archived.label, narrator }));
    postGamePanel.append(resultText, shareRow, menuBtn);

    if (settings.postGameAnalysis) runPostGameAnalysis(outcome);
  }

  // --- Commento a fine partita (impostazione "Commento e analisi a fine
  // partita") ---
  // Un'istanza di Stockfish dedicata, a piena forza: quella della partita
  // viene chiusa (poteva essere ancora a metà di una riflessione, per
  // esempio se l'avversario ha finito il tempo mentre pensava). Il commento
  // viene letto e resta scritto nel riquadro di fine partita, con un
  // pulsante per riascoltarlo.
  let analysisEngine = null;
  let analysisCancelled = false;

  function stopAnalysis() {
    analysisCancelled = true;
    if (analysisEngine) {
      analysisEngine.destroy();
      analysisEngine = null;
    }
  }

  function outcomeForPlayer(outcome) {
    if (outcome.kind === 'checkmate') return outcome.winner === session.color ? 'win' : 'loss';
    if (outcome.kind === 'draw') return 'draw';
    if (outcome.kind === 'timeout') return outcome.loser === session.color ? 'loss' : 'win';
    return 'loss';
  }

  async function runPostGameAnalysis(outcome) {
    const moves = gameCore.history({ verbose: true });
    const playerMoves = moves.filter((m) => m.color === session.color).length;
    if (playerMoves < 3) return;

    if (engine) {
      engine.destroy();
      engine = null;
    }
    const section = document.createElement('section');
    section.className = 'post-game-analysis';
    const h = document.createElement('h3');
    h.textContent = t('Analisi della partita');
    const body = document.createElement('p');
    body.textContent = progressText(moves.length, settings.analysisQuality);
    section.append(h, body);
    postGamePanel.insertBefore(section, postGamePanel.lastChild);
    // Il narratore mette in coda: si sente dopo l'esito, prima del commento.
    narrator.announce(progressText(moves.length, settings.analysisQuality));

    try {
      analysisEngine = new Engine();
      await analysisEngine.init();
      const result = await analyseGame({
        moves,
        playerColor: session.color,
        engine: analysisEngine,
        isCancelled: () => analysisCancelled || destroyed,
        quality: settings.analysisQuality,
      });
      if (!result || analysisCancelled || destroyed) return;
      const analysisOpts = {
        style: settings.narrationStyle,
        language: settings.analysisLanguage,
        parts: settings.analysisMode === 'scelgo' ? settings.analysisParts : FULL_PARTS,
      };
      const sans = moves.map((m) => m.san);
      saveAnalysis(analysisKey({ startFen: null, sans, playerColor: session.color }), result.evals, settings.analysisQuality);
      const sections = buildSections(result, outcomeForPlayer(outcome), analysisOpts);
      const summary = sections.find((sec) => sec.id === 'summary') || sections[0];
      // A fine partita si legge solo il riepilogo: tutto il resto si ascolta
      // nella schermata Analisi, frase per frase, con la scacchiera.
      body.textContent = summary.sentences.map((x) => x.text).join(' ');
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.textContent = t("Apri l'analisi completa");
      openBtn.addEventListener('click', () =>
        navigate('analysis', {
          sans,
          startFen: null,
          playerColor: session.color,
          outcome: outcomeForPlayer(outcome),
          pieceSet: session.pieceSet,
          back: 'home',
        })
      );
      section.appendChild(openBtn);
      narrator.announce(`${t('Analisi pronta.')} ${body.textContent} ${t("Per ascoltarla tutta, con la scacchiera, premi Apri l'analisi completa.")}`);
    } catch {
      body.textContent = t('Non è stato possibile analizzare la partita.');
    } finally {
      if (analysisEngine) {
        analysisEngine.destroy();
        analysisEngine = null;
      }
    }
  }

  function checkGameOverAfterMove(moveColor) {
    const status = gameCore.status();
    if (status.isCheckmate) {
      endGame({ kind: 'checkmate', winner: moveColor });
      return true;
    }
    if (status.isStalemate) {
      endGame({ kind: 'draw', reason: 'stalemate' });
      return true;
    }
    if (status.isThreefoldRepetition) {
      endGame({ kind: 'draw', reason: 'threefold' });
      return true;
    }
    if (status.isDrawByFiftyMoves) {
      endGame({ kind: 'draw', reason: 'fifty' });
      return true;
    }
    if (status.isInsufficientMaterial) {
      endGame({ kind: 'draw', reason: 'insufficient' });
      return true;
    }
    return false;
  }

  // Testo di una mossa nello stile scelto, con la casella di partenza se
  // l'impostazione "Pronuncia sempre la casella di partenza" è attiva.
  function moveText(move, { isCheck = false, isCheckmate = false, announceMate = true } = {}) {
    const alwaysFrom = !!settings.announceFromSquare;
    return settings.narrationStyle === 'compatto'
      ? moveToCompactText(move, { announceMate, alwaysFrom })
      : moveToExpandedText(move, { isCheck, isCheckmate, alwaysFrom });
  }

  // Nome dell'apertura (impostazione "Pronuncia il nome delle aperture"):
  // detto quando la posizione raggiunta ne ha uno nuovo, solo nelle prime
  // mosse. In una partita ripresa si parte dall'ultima già riconosciuta,
  // senza ripeterla.
  function historyFens() {
    return gameCore.history({ verbose: true }).map((m) => m.after);
  }
  let lastOpening = lastOpeningName(historyFens());

  function announceOpeningIfNew() {
    if (!settings.announceOpenings) return;
    if (gameCore.history().length > OPENING_MAX_PLY) return;
    const name = openingNameForFen(gameCore.fen);
    if (!name || name === lastOpening) return;
    lastOpening = name;
    narrator.announce(t('Apertura: {name}.', { name }));
  }

  function announceOpeningCommand() {
    const name = lastOpeningName(historyFens());
    narrator.announce(name ? t('Apertura: {name}.', { name }) : t('Nessuna apertura riconosciuta finora.'));
  }

  // --- Ritmo di suoni e voce (richiesta di Roberto, 21/11/2026) ---
  // Per ogni mossa: prima il suono (del set), poi una breve pausa, poi la
  // voce. Il suono della mossa dell'avversario parte solo quando la voce ha
  // finito (stima del narratore) più la stessa pausa, così ogni suono del
  // set si sente per intero e non si sovrappone alla lettura.
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Ultima sequenza suono -> voce ancora in corso (sigla iniziale compresa).
  let audioSequence = Promise.resolve();

  async function waitUntilQuiet() {
    await audioSequence;
    const remaining = narrator.remainingSpeechMs();
    if (remaining > 0) await delay(remaining + paceFor(settings).pauseMs);
  }

  // Suona i suoni in fila, aspetta la pausa e poi legge i testi.
  function soundsThenVoice(soundCalls, texts) {
    const pace = paceFor(settings);
    narrator.msPerChar = pace.msPerChar;
    // Se nel frattempo una mossa viene annullata, la sua lettura non parte.
    const epoch = moveEpoch;
    const run = (async () => {
      for (const play of soundCalls) {
        await play();
        if (destroyed || epoch !== moveEpoch) return;
      }
      if (soundCalls.length) await delay(pace.pauseMs);
      if (destroyed || epoch !== moveEpoch) return;
      texts.filter(Boolean).forEach((text) => narrator.announce(text));
    })();
    audioSequence = run.catch(() => {});
    return run;
  }

  // --- Annulla mossa (21/11/2026) ---
  // moveEpoch cambia a ogni annullamento: una mossa ancora "in volo" (voce
  // che la sta leggendo, Stockfish che sta pensando) nata prima
  // dell'annullamento si accorge di essere vecchia e non prosegue.
  // clockBefore[n] = orologio nel momento in cui è stata giocata la
  // semimossa n (prima dell'incremento): annullando, si torna a quei tempi.
  let moveEpoch = 0;
  const clockBefore = [];

  async function afterMoveApplied(moveObj) {
    const epoch = moveEpoch;
    // Qualunque sia la strada della mossa (tocco, testo, motore), una
    // selezione fatta prima sulla scacchiera non vale più: prima restava
    // evidenziata (e annunciata come "selezionata") dopo una mossa scritta.
    selectedSquare = null;
    legalTargetsForSelected = new Map();

    const soundCtx = soundCtxFor(moveObj.color, moveObj.piece);
    const status = gameCore.status();
    if (clock) {
      clockBefore[gameCore.history().length - 1] = clock.snapshot();
      clock.addIncrement(moveObj.color);
    }
    // La scacchiera si aggiorna subito; suoni e voce seguono il loro ritmo.
    const rendered = renderBoardAndControls();

    let mainSound = 'move';
    if (moveObj.isKingsideCastle() || moveObj.isQueensideCastle()) mainSound = 'castle';
    else if (moveObj.captured) mainSound = 'capture';
    const soundCalls = [() => sound.playGame(mainSound, soundCtx)];
    if (status.isCheck && !status.isCheckmate) soundCalls.push(() => sound.playGame('check', soundCtx));
    if (moveObj.isPromotion()) soundCalls.push(() => sound.playGame('promotion', soundCtx));
    await soundsThenVoice(soundCalls, [
      moveText(moveObj, { isCheck: status.isCheck, isCheckmate: status.isCheckmate, announceMate: false }),
      moveObj.isPromotion() ? promotionConfirmationText(moveObj.promotion) : null,
    ]);
    if (destroyed || epoch !== moveEpoch) return;
    announceOpeningIfNew();

    await rendered;
    if (epoch !== moveEpoch) return;

    if (checkGameOverAfterMove(moveObj.color)) return;

    persistProgress();
    if (clock) clock.start(gameCore.turn);

    // Rimesso prima della mossa del motore: durante la sua riflessione il
    // campo comandi resta pronto e i comandi informativi restano usabili.
    // Vale anche per la mossa del motore stesso: appena la scacchiera è
    // aggiornata, il campo deve essere (e restare) il posto dov'è il cursore.
    focusInput();

    if (gameCore.turn !== session.color) {
      await triggerEngineMove();
    }
  }

  // Una sola riflessione del motore alla volta: se il giocatore muove prima
  // che Stockfish sia pronto, sia la sua mossa sia l'avvio partita chiedono
  // la risposta del motore, e senza questo controllo ne arrivavano due.
  let engineThinking = false;

  async function triggerEngineMove() {
    if (engineThinking) return;
    engineThinking = true;
    try {
      // Se durante la riflessione la mossa è stata annullata e il giocatore
      // ha già rigiocato, la risposta va calcolata di nuovo sulla posizione
      // nuova: per questo si ripete finché tocca al motore.
      let guard = 0;
      while (!gameOver && !destroyed && gameCore.turn !== session.color && guard < 5) {
        guard += 1;
        await runEngineMove();
      }
    } finally {
      engineThinking = false;
    }
  }

  async function runEngineMove() {
    await engineReady;
    if (gameOver || destroyed || gameCore.turn === session.color) return;
    const epoch = moveEpoch;
    engine.setPositionFen(gameCore.fen);
    const goOpts = clock
      ? {
          wtimeMs: clock.remaining.w,
          btimeMs: clock.remaining.b,
          wincMs: clock.incrementMs,
          bincMs: clock.incrementMs,
        }
      : {};
    const uci = await engine.bestMove(goOpts);
    if (gameOver || destroyed || !uci || epoch !== moveEpoch) return;
    // Il suono della risposta parte solo dopo che la voce ha letto la mossa
    // precedente (o la frase d'inizio partita).
    await waitUntilQuiet();
    if (gameOver || destroyed || epoch !== moveEpoch) return;
    const moveObj = gameCore.applyUci(uci);
    await afterMoveApplied(moveObj);
  }

  async function onSquareClick(square) {
    if (gameOver || gameCore.turn !== session.color) return;
    const soundCtx = soundCtxFor(session.color);

    if (!selectedSquare) {
      const moves = gameCore.legalMovesFrom(square);
      if (moves.length === 0) return;
      selectedSquare = square;
      legalTargetsForSelected = new Map(moves.map((m) => [m.to, m]));
      sound.playGame('select', soundCtx);
      await renderBoardAndControls();
      return;
    }

    if (square === selectedSquare) {
      selectedSquare = null;
      legalTargetsForSelected = new Map();
      sound.playGame('deselect', soundCtx);
      await renderBoardAndControls();
      return;
    }

    if (legalTargetsForSelected.has(square)) {
      const candidate = legalTargetsForSelected.get(square);
      let promotion;
      if (candidate.isPromotion()) {
        promotion = await askPromotionChoice();
        if (!promotion) return; // annullato
      }
      const from = selectedSquare;
      selectedSquare = null;
      legalTargetsForSelected = new Map();
      const moveObj = gameCore.applyMove({ from, to: square, promotion });
      await afterMoveApplied(moveObj);
      return;
    }

    const otherMoves = gameCore.legalMovesFrom(square);
    if (otherMoves.length > 0) {
      selectedSquare = square;
      legalTargetsForSelected = new Map(otherMoves.map((m) => [m.to, m]));
      sound.playGame('select', soundCtx);
    } else {
      selectedSquare = null;
      legalTargetsForSelected = new Map();
      sound.playGame('illegal', soundCtx);
    }
    await renderBoardAndControls();
  }

  // Descrive una mossa della cronologia per i comandi 'l'/'l+numero',
  // includendo numero di mossa e colore (a differenza dell'annuncio "a caldo"
  // di una mossa appena giocata, qui serve contesto perché può essere letta
  // in un momento qualsiasi).
  function describeHistoryMove(move, index) {
    const moveNumber = Math.floor(index / 2) + 1;
    const sideLabel = colorName(move.color);
    const isCheckmate = move.san.endsWith('#');
    const isCheck = isCheckmate || move.san.endsWith('+');
    const text = moveText(move, { isCheck, isCheckmate });
    return t('Mossa {n}, {side}: {text}', { n: moveNumber, side: sideLabel, text });
  }

  function announceLastMoves(requestedCount) {
    const history = gameCore.history({ verbose: true });
    if (history.length === 0) {
      narrator.announce(t('Nessuna mossa giocata finora.'));
      return;
    }
    const count = Math.max(1, Math.min(requestedCount, history.length));
    const startIdx = history.length - count;
    const parts = history.slice(startIdx).map((move, i) => describeHistoryMove(move, startIdx + i));
    const prefix = count === 1 ? t('Ultima mossa.') : t('Ultime {n} mosse.', { n: count });
    narrator.announce(`${prefix} ${parts.join('. ')}.`);
  }

  function announceClock() {
    if (!session.timeEnabled || !clock) {
      narrator.announce(t('Questa partita non ha il tempo attivato.'));
      return;
    }
    const oppColor = session.color === 'w' ? 'b' : 'w';
    const yours = formatDuration(clock.remaining[session.color]);
    const opp = formatDuration(clock.remaining[oppColor]);
    narrator.announce(t("Tempo residuo: tu hai {yours}, l'avversario ha {opp}.", { yours, opp }));
  }

  function announceRank(rank) {
    const parts = FILES_ORDER.map((file) => {
      const square = `${file}${rank}`;
      return describeSquareForListing(square, gameCore.pieceAt(square));
    });
    narrator.announce(`${t('Traversa {n}', { n: rank })}: ${parts.join(', ')}.`);
  }

  function announceFile(file) {
    const parts = [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => {
      const square = `${file}${rank}`;
      return describeSquareForListing(square, gameCore.pieceAt(square));
    });
    narrator.announce(`${t('Colonna {name}', { name: fileName(file) })}: ${parts.join(', ')}.`);
  }

  function announcePieces(pieceType, color) {
    const colors = color ? [color] : ['w', 'b'];
    const parts = colors.map((c) => {
      const squares = [];
      // Ordine di lettura: colonna per colonna (Ancona, Bologna...), dalla
      // traversa 1 alla 8.
      FILES_ORDER.forEach((file) => {
        for (let rank = 1; rank <= 8; rank++) {
          const square = `${file}${rank}`;
          const piece = gameCore.pieceAt(square);
          if (piece && piece.type === pieceType && piece.color === c) squares.push(square);
        }
      });
      return describePieceLocations(pieceType, c, squares);
    });
    narrator.announce(parts.join(' '));
  }

  function toggleNarrationStyle() {
    const next = settings.narrationStyle === 'compatto' ? 'espanso' : 'compatto';
    setNarrationStyle(next);
    narrator.announce(
      next === 'espanso'
        ? t('Stile narrazione espanso: per esempio, cavallo in Firenze 3.')
        : t('Stile narrazione compatto: per esempio, N f3.')
    );
  }

  function toggleMusic() {
    if (gameOver) {
      narrator.announce(t('La partita è terminata.'));
      return;
    }
    if (ambientTrackKey !== 'nessuna') {
      setTrack('nessuna');
      narrator.announce(t('Musica spenta.'));
    } else {
      setTrack(lastRealTrack);
      narrator.announce(
        t('Musica accesa: {track}, volume {n} per cento.', { track: t(AMBIENT_TRACKS[lastRealTrack].label), n: percent(settings.volumeAmbient) })
      );
    }
  }

  function changeMusicVolume(delta) {
    setMusicVolume(settings.volumeAmbient + delta);
    const off = ambientTrackKey === 'nessuna' ? ` ${t('La musica è spenta: scrivi m per accenderla.')}` : '';
    narrator.announce(`${t('Volume musica {n} per cento.', { n: percent(settings.volumeAmbient) })}${off}`);
  }

  // Annulla la propria ultima mossa (comando "z" / "annulla", pulsante
  // "Annulla mossa"): toglie la mossa del giocatore e, se è già arrivata, la
  // risposta di Stockfish; gli orologi tornano ai tempi di quel momento.
  // Pensato per chi ha sbagliato a scrivere o a dettare.
  function undoLastMove() {
    if (gameOver) {
      narrator.announce(t('La partita è terminata.'));
      return;
    }
    const history = gameCore.history({ verbose: true });
    let lastIdx = -1;
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i].color === session.color) {
        lastIdx = i;
        break;
      }
    }
    if (lastIdx < 0) {
      narrator.announce(t('Non hai ancora mosse da annullare.'));
      return;
    }
    const removed = [];
    while (gameCore.history().length > lastIdx) {
      const move = gameCore.undo();
      if (!move) break;
      removed.unshift(move);
    }
    // Ciò che era ancora in corso per le mosse tolte (voce, Stockfish che
    // pensa) non deve più proseguire.
    moveEpoch += 1;
    if (engineThinking && engine) engine.stop();
    selectedSquare = null;
    legalTargetsForSelected = new Map();
    if (clock) {
      if (clockBefore[lastIdx]) clock.restore(clockBefore[lastIdx]);
      clockBefore.length = lastIdx;
      updateClockDisplay(clock.remaining);
      clock.start(gameCore.turn);
    }
    lastOpening = lastOpeningName(historyFens());
    persistProgress();
    renderBoardAndControls();

    const mine = removed.find((m) => m.color === session.color);
    const opp = removed.find((m) => m.color !== session.color);
    const text = opp
      ? t("Annullate la tua mossa, {mine}, e la risposta dell'avversario, {opp}. Tocca a te.", {
          mine: moveText(mine),
          opp: moveText(opp),
        })
      : t('Mossa annullata: {mine}. Tocca a te.', { mine: moveText(mine) });
    soundsThenVoice([() => sound.playGame('deselect', soundCtxFor(session.color))], [text]);
    focusInput();
  }

  // Chiedi patta (comando "=" / "patta", pulsante "Chiedi patta"): easter
  // egg, Stockfish rifiuta sempre con una battuta. La battuta è il testo del
  // dialogo, letto dallo screen reader all'apertura.
  let drawRequests = 0;
  async function offerDraw() {
    if (gameOver) {
      narrator.announce(t('La partita è terminata.'));
      return;
    }
    drawRequests += 1;
    const body = document.createElement('p');
    body.textContent = drawRefusalText(drawRequests);
    sound.playGame('illegal', soundCtxFor(session.color === 'w' ? 'b' : 'w'));
    await openDialog({
      titleText: t('Stockfish rifiuta la patta'),
      bodyNode: body,
      buttons: [{ label: t('Va bene, si gioca'), value: true, primary: true, autofocus: true }],
    });
    focusInput();
  }

  // Sospendi (comando "q" / "sospendi", pulsante "Sospendi e torna al
  // menu"): la partita resta salvata e si riprende dalla schermata iniziale.
  let suspending = false;
  function suspendGame() {
    if (gameOver) {
      navigate('home');
      return;
    }
    suspending = true;
    persistProgress();
    narrator.announce(t('Partita sospesa. Puoi riprenderla dalla schermata iniziale.'));
    navigate('home');
  }

  function handleCommand(command) {
    switch (command.type) {
      case 'undo':
        undoLastMove();
        break;
      case 'drawOffer':
        offerDraw();
        break;
      case 'suspend':
        suspendGame();
        break;
      case 'pieces':
        announcePieces(command.piece, command.color);
        break;
      case 'narrationStyle':
        toggleNarrationStyle();
        break;
      case 'attention':
        narrator.announce(describeHangingPieces(gameCore.fen, session.color));
        break;
      case 'squareInfo':
        narrator.announce(describeSquareInfo(gameCore.fen, command.square));
        break;
      case 'material':
        narrator.announce(describeMaterial(gameCore.fen, session.color));
        break;
      case 'opening':
        announceOpeningCommand();
        break;
      case 'musicToggle':
        toggleMusic();
        break;
      case 'musicVolume':
        changeMusicVolume(command.delta);
        break;
      case 'help':
        showHelpDialog();
        break;
      case 'diagnostics':
        narrator.announce(
          `${
            focusLog.length
              ? `${t('Ultimi eventi del cursore:')} ${focusLog.join('. ')}.`
              : t('Nessuna perdita del cursore registrata in questa partita.')
          } Audio: ${audioDiagnostics()}; ${ambient.diagnostics()}.`
        );
        break;
      case 'clock':
        announceClock();
        break;
      case 'lastMove':
        announceLastMoves(1);
        break;
      case 'lastMoves':
        announceLastMoves(command.count);
        break;
      case 'rank':
        announceRank(command.rank);
        break;
      case 'file':
        announceFile(command.file);
        break;
      default:
        break;
    }
  }

  // Chi gioca dal campo testo (tipicamente con VoiceOver) non deve doverlo
  // ritrovare ad ogni invio: attivare "Invia" sposta naturalmente il focus
  // su quel pulsante, quindi lo riportiamo qui sul campo comandi in ogni
  // caso (mossa valida, comando, mossa illegale, fuori turno, partita
  // finita...). focusInput() rispetta comunque scacchiera e dialoghi aperti.
  async function submitCurrentInput() {
    const raw = textInput.value;
    textInput.value = '';
    try {
      if (!raw.trim()) return;

      // I comandi informativi funzionano sempre: fuori dal proprio turno e
      // anche a partita finita (utile per rivedere l'ultima mossa/i tempi).
      const command = parseCommandText(raw);
      if (command) {
        handleCommand(command);
        return;
      }

      if (gameOver) {
        narrator.announce(t('La partita è terminata.'));
        return;
      }
      if (gameCore.turn !== session.color) {
        narrator.announce(t('Non è il tuo turno.'));
        return;
      }

      const legalMoves = gameCore.allLegalMoves();
      const result = parseMoveText(raw, legalMoves);
      if (!result.ok) {
        sound.playGame(result.reason === 'invalid' ? 'invalid' : 'illegal', soundCtxFor(session.color));
        return;
      }
      const moveObj = gameCore.applyMove(result.move);
      await afterMoveApplied(moveObj);
    } finally {
      focusInput();
    }
  }

  // Invio da tastiera (fisica o a schermo): lo intercettiamo qui e blocchiamo
  // il comportamento predefinito, così il campo non perde mai il focus.
  textInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    submitCurrentInput();
  });

  submitBtn.addEventListener('click', () => {
    submitCurrentInput();
  });

  resignBtn.addEventListener('click', async () => {
    if (gameOver) return;
    const confirmed = await askResignConfirmation();
    if (!confirmed) return;
    endGame({ kind: 'resign', loser: session.color });
  });

  suspendBtn.addEventListener('click', () => suspendGame());
  undoBtn.addEventListener('click', () => undoLastMove());
  drawBtn.addEventListener('click', () => offerDraw());

  function resumeAnnouncement() {
    const colorText = session.color === 'w' ? t('il bianco') : t('il nero');
    const turnText = gameCore.turn === session.color ? t('tocca a te') : t("tocca all'avversario");
    const history = gameCore.history({ verbose: true });
    let lastText = '';
    if (history.length > 0) {
      const last = history[history.length - 1];
      const isCheckmate = last.san.endsWith('#');
      const isCheck = isCheckmate || last.san.endsWith('+');
      const lastMoveText = moveText(last, { isCheck, isCheckmate });
      lastText = ` ${t('Ultima mossa, {side}: {text}.', { side: colorName(last.color), text: lastMoveText })}`;
    }
    return `${t('Partita ripresa. Giochi con {color}, {turn}.', { color: colorText, turn: turnText })}${lastText}`;
  }

  async function start() {
    sound.preloadGameSounds(session.pieceSet);
    const startSound = () => sound.playGame('session_start', soundCtxFor(session.color), 8000);
    ambient.play(ambientTrackKey, settings.volumeAmbient);
    engine = new Engine();
    engineReady = engine.init().then(() => {
      engine.setLevel(session.level);
    });

    // Prima la sigla del set, poi la frase d'inizio.
    soundsThenVoice([startSound], [
      resumeState
        ? resumeAnnouncement()
        : session.color === 'w'
          ? t('Nuova partita. Giochi con il bianco, muovi tu.')
          : t("Nuova partita. Giochi con il nero, attendi la mossa dell'avversario."),
    ]);

    await renderBoardAndControls();
    await engineReady;
    if (destroyed) return;

    // Una partita ripresa può essere già finita nella posizione salvata
    // (caso limite: chiusura dell'app nell'istante del matto).
    if (resumeState && gameCore.history().length > 0) {
      const last = gameCore.history({ verbose: true }).pop();
      if (checkGameOverAfterMove(last.color)) return;
    }

    if (clock) clock.start(gameCore.turn);

    focusInput();

    if (gameCore.turn !== session.color) {
      await triggerEngineMove();
    }
  }

  start();

  return {
    destroy() {
      destroyed = true;
      // Uscita dalla schermata senza che la partita sia finita: resta
      // riprendibile (il pulsante "Sospendi" ha già salvato).
      if (!gameOver && !suspending) persistProgress();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('visibilitychange', onReturnToApp);
      window.removeEventListener('focus', onReturnToApp);
      document.removeEventListener('pointerdown', notePointerGesture, true);
      document.removeEventListener('touchstart', notePointerGesture, true);
      window.removeEventListener('pagehide', persistProgress);
      if (clock) clock.stop();
      ambient.stop();
      if (engine) engine.destroy();
      stopAnalysis();
    },
  };
}
