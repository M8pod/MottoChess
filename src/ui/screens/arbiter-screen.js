// Modalità arbitro, passo 2: la partita arbitrata.
// Progetto: motto-chess-modalita-arbitro.md (decisioni del 23/11 e dell'8/12/2026).
//
// Ordine sullo schermo pensato per VoiceOver (si scorre dall'alto):
//  1. titolo e stato (chi muove, numero di mossa, i due tempi);
//  2. "Scegli la mossa": Ripeti l'ultima mossa, Mosse probabili, poi i pezzi
//     in ordine fisso (pedone, alfiere, cavallo, torre, donna, re) e, scelto
//     un pezzo, le sue caselle dalla più probabile;
//  3. campo di testo sempre visibile (mosse e comandi);
//  4. pulsanti dell'arbitro (annulla, pausa, tempo, mosse illegali, patta...);
//  5. la scacchiera, da toccare come nella partita normale.
// Nessun gesto speciale dello screen reader: solo pulsanti.
import { t } from '../../i18n/i18n.js';
import { Chess } from '../../vendor/chess.js';
import { ArbiterGame } from '../../arbiter/arbiter-game.js';
import { rankMoves, topMoves, PIECE_ORDER } from '../../arbiter/move-ranking.js';
import { moveSpeech, announceMove, squareText } from '../../arbiter/arbiter-speech.js';
import { arbiterPgn, reasonText } from '../../arbiter/arbiter-pgn.js';
import { arbiterReportText, reportMailto, reportTitle } from '../../arbiter/arbiter-report.js';
import { saveArbiterGame, loadArbiterGame, clearArbiterGame } from '../../arbiter/arbiter-store.js';
import { parseMoveText, parseCommandText } from '../../io-text/io-text.js';
import {
  pieceName, colorName, formatDuration, describeSquareInfo, describeSquareForListing, describePieceLocations,
  describeMaterialForArbiter, describeHangingForArbiter,
} from '../../themes/i18n-voice.js';
import { factionsByColor } from '../../themes/factions.js';
import { boardColorsFor } from '../board-colors.js';
import { BoardView } from '../board.js';
import { askConfirmation, askPromotionChoice, openDialog } from '../modal.js';
import { Engine } from '../../engine/engine.js';
import { saveGame } from '../../pgn/pgn.js';
import { shareButtons } from '../share-game.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Nome del pezzo al plurale per la prima lista ("Pedone, 16 mosse").
function plural(n, one, many) {
  return n === 1 ? one : many;
}

function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function button(text, onClick, className = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (className) b.className = className;
  b.addEventListener('click', onClick);
  return b;
}

function clockText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function renderArbiterScreen(container, ctx, payload = {}) {
  const { navigate, narrator, settings, sound } = ctx;
  const saved = loadArbiterGame();
  if (!saved) {
    navigate('settings');
    return null;
  }
  const game = ArbiterGame.restore(saved);
  const cfg = game.config;
  const speechOpts = { reading: cfg.moveReading, fileNames: cfg.fileNames };
  const playerName = (c) => (c === 'w' ? cfg.white : cfg.black);
  const sideText = (c) => `${cap(colorName(c))} (${playerName(c)})`;
  let destroyed = false;

  container.innerHTML = '';

  // --- 1. Titolo e stato ---
  const h2 = document.createElement('h2');
  h2.textContent = t('Arbitro: {white} contro {black}', { white: cfg.white, black: cfg.black });
  const statusP = document.createElement('p');
  statusP.className = 'arbiter-status';
  const clocksDiv = document.createElement('div');
  clocksDiv.className = 'arbiter-clocks';
  const clockEls = { w: document.createElement('p'), b: document.createElement('p') };
  clockEls.w.className = 'arbiter-clock';
  clockEls.b.className = 'arbiter-clock';
  clocksDiv.append(clockEls.w, clockEls.b);
  container.append(h2, statusP, clocksDiv);

  // --- 2. Scegli la mossa ---
  const chooser = document.createElement('section');
  chooser.className = 'arbiter-chooser';
  const chooserH = document.createElement('h3');
  chooserH.textContent = t('Scegli la mossa');
  const chooserBody = document.createElement('div');
  chooser.append(chooserH, chooserBody);
  container.appendChild(chooser);

  // --- 3. Campo di testo ---
  const form = document.createElement('form');
  form.className = 'arbiter-input';
  const inputLabel = document.createElement('label');
  inputLabel.textContent = t('Mossa o comando');
  const textInput = document.createElement('input');
  textInput.type = 'text';
  textInput.autocomplete = 'off';
  textInput.autocapitalize = 'off';
  textInput.spellcheck = false;
  textInput.placeholder = t('es. Nf3, g1 f3, cavallo Firenze 3, t');
  inputLabel.appendChild(textInput);
  const sendBtn = document.createElement('button');
  sendBtn.type = 'submit';
  sendBtn.textContent = t('Invia');
  form.append(inputLabel, sendBtn);
  container.appendChild(form);

  // --- 4. Pulsanti dell'arbitro ---
  const tools = document.createElement('section');
  tools.className = 'arbiter-tools';
  const toolsH = document.createElement('h3');
  toolsH.textContent = t('Pulsanti dell\'arbitro');
  const claimBox = document.createElement('div');
  claimBox.className = 'arbiter-claims';
  const undoBtn = button(t('Annulla l\'ultima azione'), () => undoAction());
  const pauseBtn = button(t('Pausa'), () => togglePause());
  const timeBtn = button(t('Tempo rimasto'), () => announceTimes());
  const adjustBtn = button(t('Correggi il tempo'), () => correctTime());
  const correctBtn = button(t('Correzione delle mosse'), () => startCorrection());
  const illegalW = button(t('Mossa illegale del bianco'), () => markIllegal('w'));
  const illegalB = button(t('Mossa illegale del nero'), () => markIllegal('b'));
  const offerW = button(t('Offerta di patta del bianco'), () => markOffer('w'));
  const offerB = button(t('Offerta di patta del nero'), () => markOffer('b'));
  const agreeBtn = button(t('Patta d\'accordo'), () => endBy('agreement'));
  const resignW = button(t('Abbandona il bianco'), () => endBy('resign', 'w'));
  const resignB = button(t('Abbandona il nero'), () => endBy('resign', 'b'));
  const helpBtn = button(t('Aiuto'), () => showHelp());
  const exitBtn = button(t('Esci, la partita resta salvata'), () => exitScreen());
  const toolsGrid = document.createElement('div');
  toolsGrid.className = 'arbiter-tools-grid';
  toolsGrid.append(undoBtn, pauseBtn, timeBtn, adjustBtn, correctBtn, illegalW, illegalB, offerW, offerB, agreeBtn, resignW, resignB, helpBtn, exitBtn);
  tools.append(toolsH, claimBox, toolsGrid);
  container.appendChild(tools);

  // --- Fine partita ---
  const endPanel = document.createElement('section');
  endPanel.className = 'post-game-panel';
  endPanel.hidden = true;
  container.appendChild(endPanel);

  // --- 5. Scacchiera ---
  const boardH = document.createElement('h3');
  boardH.textContent = t('Scacchiera');
  const boardEl = document.createElement('div');
  boardEl.className = 'board';
  container.append(boardH, boardEl);
  const factions = factionsByColor(cfg.pieceSet, { faction: null, color: 'w' });
  let selectedSquare = null;
  const boardView = new BoardView(boardEl, { onSquareClick: (sq) => onSquareClick(sq) });

  // --- Stockfish per le mosse probabili ---
  let engine = null;
  let engineSans = [];
  let engineFen = null;
  let engineBusy = false;
  (async () => {
    try {
      const e = new Engine();
      await e.init();
      if (destroyed) { e.destroy(); return; }
      engine = e;
      requestEngine();
    } catch {
      engine = null; // senza Stockfish la lista resta in ordine semplice
    }
  })();

  async function requestEngine() {
    if (!engine || engineBusy || game.ended) return;
    const fen = game.chess.fen();
    if (fen === engineFen) return;
    engineBusy = true;
    try {
      const lines = await engine.analyse(fen, { depth: 10, ms: 300, multipv: 4 });
      if (destroyed) return;
      const legal = game.chess.moves({ verbose: true });
      const sans = lines.map((l) => {
        const uci = String(l.move || '');
        const m = legal.find((x) => x.from === uci.slice(0, 2) && x.to === uci.slice(2, 4) && (!x.promotion || x.promotion === (uci[4] || 'q')));
        return m ? m.san : null;
      }).filter(Boolean);
      if (game.chess.fen() === fen) {
        engineSans = sans;
        engineFen = fen;
        // Si aggiornano le mosse probabili solo se l'arbitro non ci sta
        // lavorando dentro: spostare la lista sotto il cursore di VoiceOver
        // lo farebbe perdere.
        if (!chooser.contains(document.activeElement)) renderChooser();
      }
    } catch {
      // nessun suggerimento: va bene lo stesso
    } finally {
      engineBusy = false;
      if (game.chess.fen() !== engineFen) requestEngine();
    }
  }

  // --- Salvataggio ---
  function persist() {
    saveArbiterGame(game.serialize());
  }

  // --- Stato a schermo ---
  function renderStatus() {
    const s = game.state;
    if (game.ended) {
      statusP.textContent = `${t('Partita finita')}: ${s.result.result}. ${reasonText(s.result.reason)}.`;
    } else if (!s.started) {
      statusP.textContent = t('Pronti. Premi Avvia gli orologi quando i giocatori sono pronti.');
    } else {
      const paused = s.paused ? ` ${t('Orologi in pausa.')}` : '';
      statusP.textContent = `${t('Tocca a {side}', { side: sideText(game.turn) })}. ${t('Mossa {n}', { n: game.moveNumber })}.${paused}`;
    }
    pauseBtn.textContent = s.paused ? t('Riprendi gli orologi') : t('Pausa');
    undoBtn.disabled = !game.canUndo();
    renderClocks();
  }

  function renderClocks() {
    ['w', 'b'].forEach((c) => {
      const running = game.state.running === c && !game.state.paused && !game.ended;
      clockEls[c].textContent = `${sideText(c)}: ${clockText(game.remaining(c))}${running ? ' ◀' : ''}`;
    });
  }

  // Correzione delle mosse: null, oppure { ply, picking }. `ply` è la mossa
  // che si sta guardando (0 = prima del bianco); con picking l'arbitro sta
  // scegliendo la mossa giusta, e liste, scacchiera e campo di testo lavorano
  // sulla posizione PRIMA di quella mossa.
  let correcting = null;
  function workChess() {
    if (correcting && correcting.picking) {
      const c = new Chess();
      game.chess.history().slice(0, correcting.ply).forEach((san) => c.move(san));
      return c;
    }
    return game.chess;
  }
  // Nella correzione la mossa sbagliata non si ripropone nelle liste.
  function withoutOldMove(moves) {
    if (!(correcting && correcting.picking)) return moves;
    const old = game.chess.history()[correcting.ply];
    return moves.filter((m) => m.san !== old);
  }
  function moveRef(ply) {
    const n = Math.floor(ply / 2) + 1;
    return ply % 2 === 0 ? t('mossa {n} del bianco', { n }) : t('mossa {n} del nero', { n });
  }

  // Suoni solo se l'arbitro ha spento la modalità silenziosa.
  function playSound(name, color, piece) {
    if (cfg.silent || !sound) return;
    try {
      sound.playGame(name, { pieceSet: cfg.pieceSet, piece, faction: factions ? factions[color] : null });
    } catch {
      // un suono che manca non deve fermare la partita
    }
  }

  async function renderBoard() {
    const { lightHex, darkHex, pieceColors } = boardColorsFor(settings, cfg.pieceSet);
    const targets = new Set();
    const wc = workChess();
    if (selectedSquare) wc.moves({ square: selectedSquare, verbose: true }).forEach((m) => targets.add(m.to));
    await boardView.render({
      boardMatrix: wc.board(),
      orientation: 'w',
      lightHex,
      darkHex,
      pieceColors,
      selectedSquare,
      legalTargets: targets,
      pieceSet: cfg.pieceSet,
      factions,
    });
  }

  // --- Scegli la mossa ---
  // Etichetta di una mossa nelle liste. Nella lettura compatta, se due pezzi
  // uguali vanno sulla stessa casella si dice anche da dove partono.
  function moveLabel(move, list) {
    const twin = list.some((m) => m !== move && m.piece === move.piece && m.to === move.to && m.from !== move.from);
    return moveSpeech(move, { ...speechOpts, withFrom: twin, withCheck: false });
  }

  function chooseButtons(moves, labelList) {
    return moves.map((m) => button(moveLabel(m, labelList), () => submitMove(m), 'arbiter-move'));
  }

  function renderChooser(focusFirst = false) {
    chooserBody.innerHTML = '';
    if (game.ended) {
      chooser.hidden = true;
      return;
    }
    chooser.hidden = false;
    if (!game.state.started) {
      const startBtn = button(t('Avvia gli orologi'), () => startClocks(), 'primary-button');
      chooserBody.appendChild(startBtn);
      if (focusFirst) startBtn.focus();
      return;
    }
    chooserH.textContent = correcting ? t('Correzione delle mosse') : t('Scegli la mossa');
    if (correcting && !correcting.picking) {
      renderCorrection();
      return;
    }
    const wc = workChess();
    const legal = withoutOldMove(wc.moves({ verbose: true }));
    const fen = wc.fen();
    const sans = engineFen === fen ? engineSans : [];
    const turn = wc.turn();

    if (correcting) {
      const old = game.chess.history({ verbose: true })[correcting.ply];
      const intro = document.createElement('p');
      intro.textContent = t('Scegli la mossa giusta al posto di {move}. Puoi anche usare la scacchiera o scriverla.', { move: moveSpeech(old, speechOpts) });
      chooserBody.append(intro, button(t('Torna alla correzione'), () => { correcting.picking = false; selectedSquare = null; refresh(true); }));
    } else {
      chooserBody.appendChild(button(t('Ripeti l\'ultima mossa'), () => announceLastMove()));
    }

    const probH = document.createElement('h4');
    probH.textContent = t('Mosse probabili del {color}', { color: colorName(turn) });
    const probList = document.createElement('div');
    probList.className = 'arbiter-list';
    const top = topMoves(legal, fen, sans, 4);
    probList.append(...chooseButtons(top, legal));
    chooserBody.append(probH, probList);

    const piecesH = document.createElement('h4');
    piecesH.textContent = t('Pezzi del {color}', { color: colorName(turn) });
    const piecesList = document.createElement('div');
    piecesList.className = 'arbiter-list';
    PIECE_ORDER.forEach((type) => {
      const moves = legal.filter((m) => m.piece === type);
      if (!moves.length) return;
      const n = moves.length;
      const label = `${cap(pieceName(type))}, ${n} ${plural(n, t('mossa'), t('mosse'))}`;
      piecesList.appendChild(button(label, () => renderPieceMoves(type), 'arbiter-piece'));
    });
    chooserBody.append(piecesH, piecesList);
    if (focusFirst) {
      const first = probList.querySelector('button') || piecesList.querySelector('button');
      if (first) first.focus();
    }
  }

  // Seconda lista: tutte le mosse di quel tipo di pezzo, dalla più probabile.
  function renderPieceMoves(type) {
    const wc = workChess();
    const legal = withoutOldMove(wc.moves({ verbose: true }));
    const fen = wc.fen();
    const sans = engineFen === fen ? engineSans : [];
    const moves = rankMoves(legal.filter((m) => m.piece === type), fen, sans);
    chooserBody.innerHTML = '';
    const h = document.createElement('h4');
    h.textContent = t('{piece}: dove va', { piece: cap(pieceName(type)) });
    const back = button(t('Torna ai pezzi'), () => renderChooser(true));
    const list = document.createElement('div');
    list.className = 'arbiter-list';
    list.append(...chooseButtons(moves, moves));
    chooserBody.append(h, list, back);
    const first = list.querySelector('button');
    if (first) first.focus();
  }

  // --- Correzione delle mosse (passo 4) ---
  function submitMove(moveInput) {
    if (correcting && correcting.picking) return applyCorrection(moveInput);
    return playMove(moveInput);
  }

  function correctionText() {
    const m = game.chess.history({ verbose: true })[correcting.ply];
    return `${cap(moveRef(correcting.ply))}: ${moveSpeech(m, speechOpts)}.`;
  }

  function startCorrection() {
    if (game.ended || !game.state.started) return;
    if (!game.chess.history().length) {
      narrator.announceNow(t('Nessuna mossa da correggere.'));
      return;
    }
    if (!game.state.paused) game.pause();
    persist();
    correcting = { ply: game.chess.history().length - 1, picking: false };
    selectedSquare = null;
    narrator.announceNow(`${t('Correzione: orologi in pausa.')} ${correctionText()} ${t('Usa Mossa precedente e Mossa successiva, poi Correggi questa mossa.')}`);
    refresh(true);
    chooser.scrollIntoView({ block: 'start' });
  }

  function renderCorrection() {
    const total = game.chess.history().length;
    const p = document.createElement('p');
    p.className = 'arbiter-correction-current';
    const prev = button(t('Mossa precedente'), () => stepCorrection(-1));
    const next = button(t('Mossa successiva'), () => stepCorrection(1));
    const fix = button(t('Correggi questa mossa'), () => {
      correcting.picking = true;
      narrator.announceNow(t('Scegli la mossa giusta per la {ref}.', { ref: moveRef(correcting.ply) }));
      refresh(true);
    });
    const done = button(t('Fine correzione'), () => {
      correcting = null;
      narrator.announceNow(t('Correzione chiusa senza modifiche. Orologi in pausa: premi Riprendi gli orologi per ripartire.'));
      refresh(false);
      pauseBtn.focus();
    });
    // I pulsanti non si disattivano mai: un pulsante disattivato sotto il
    // dito farebbe perdere il punto a VoiceOver. Si dice solo che si è in fondo.
    const update = () => {
      p.textContent = correctionText();
    };
    stepCorrection = (d) => {
      const target = correcting.ply + d;
      if (target < 0) { narrator.announceNow(t('È la prima mossa della partita.')); return; }
      if (target >= total) { narrator.announceNow(t('È l\'ultima mossa giocata.')); return; }
      correcting.ply = target;
      update();
      narrator.announceNow(correctionText());
    };
    update();
    const list = document.createElement('div');
    list.className = 'arbiter-list';
    list.append(prev, next, fix, done);
    chooserBody.append(p, list);
    prev.focus();
  }
  let stepCorrection = () => {};

  async function applyCorrection(moveInput) {
    const ply = correcting.ply;
    const p = game.previewCorrection(ply, moveInput);
    if (!p.ok) {
      narrator.announceNow(t('Mossa impossibile, riprova.'));
      return;
    }
    if (p.newSan === p.oldSan) {
      narrator.announceNow(t('È la stessa mossa di prima: scegline un\'altra, oppure Torna alla correzione.'));
      return;
    }
    if (p.brokenAt != null) {
      const ok = await askConfirmation({
        titleText: t('Una mossa successiva non è più possibile'),
        bodyText: t('Con la correzione, la {ref} ({san}) non è più possibile. Cancellare le mosse da lì in avanti? La partita riprende da quel punto.', { ref: moveRef(p.brokenAt), san: p.brokenSan }),
        confirmLabel: t('Sì, cancella e correggi'),
        cancelLabel: t('No, lascia com\'era'),
      });
      if (!ok) return;
    }
    const r = game.applyCorrection(ply, moveInput);
    if (!r.ok) return;
    persist();
    correcting = null;
    selectedSquare = null;
    const fixed = game.chess.history({ verbose: true })[ply];
    let text = t('Corretta la {ref}: ora {move}.', { ref: moveRef(ply), move: moveSpeech(fixed, speechOpts) });
    text += ' ';
    text += r.removed ? t('Cancellate {n} mosse.', { n: r.removed }) : t('Le mosse successive sono state rigiocate.');
    text += ' ';
    text += r.ended ? endText() : t('Orologi in pausa. Tocca a {side}: premi Riprendi gli orologi per ripartire.', { side: sideText(game.turn) });
    narrator.announceNow(text);
    refresh(true);
    if (r.ended) showEnd();
  }

  // --- Correggi il tempo ---
  function radioGroup(legendText, name, options) {
    const fs = document.createElement('fieldset');
    const lg = document.createElement('legend');
    lg.textContent = legendText;
    fs.appendChild(lg);
    options.forEach(([value, text], i) => {
      const l = document.createElement('label');
      const r = document.createElement('input');
      r.type = 'radio';
      r.name = name;
      r.value = value;
      r.checked = i === 0;
      l.append(r, ` ${text}`);
      fs.appendChild(l);
    });
    return fs;
  }

  function numberField(text, max) {
    const l = document.createElement('label');
    l.textContent = text;
    const i = document.createElement('input');
    i.type = 'number';
    i.min = '0';
    i.max = String(max);
    i.value = '0';
    i.inputMode = 'numeric';
    l.appendChild(i);
    return { label: l, input: i };
  }

  async function correctTime() {
    if (game.ended || !game.state.started) return;
    const body = document.createElement('div');
    body.className = 'time-adjust';
    const who = radioGroup(t('Giocatore'), 'adj-color', [['w', sideText('w')], ['b', sideText('b')]]);
    const how = radioGroup(t('Cosa fare'), 'adj-sign', [['1', t('Aggiungere tempo')], ['-1', t('Togliere tempo')]]);
    const min = numberField(t('Minuti'), 180);
    const sec = numberField(t('Secondi'), 59);
    body.append(who, how, min.label, sec.label);
    const ok = await openDialog({
      titleText: t('Correggi il tempo'),
      bodyNode: body,
      describeBody: false,
      buttons: [{ label: t('Applica'), value: true, primary: true }, { label: t('Annulla'), value: false }],
    });
    if (!ok) return;
    const color = body.querySelector('input[name=adj-color]:checked').value;
    const sign = Number(body.querySelector('input[name=adj-sign]:checked').value);
    const ms = ((Math.max(0, Number(min.input.value) || 0) * 60) + Math.max(0, Number(sec.input.value) || 0)) * 1000;
    if (!ms) {
      narrator.announceNow(t('Nessuna correzione: il tempo è zero.'));
      return;
    }
    game.adjustTime(color, sign * ms);
    persist();
    narrator.announceNow(t('Tempo del {color}: {what} {time}. Ora ha {now}.', {
      color: colorName(color),
      what: sign > 0 ? t('aggiunti') : t('tolti'),
      time: formatDuration(ms),
      now: formatDuration(game.remaining(color)),
    }));
    refresh(false);
    adjustBtn.focus();
  }

  // --- Azioni ---
  function startClocks() {
    game.start();
    persist();
    narrator.announce(t('Orologi avviati. Tocca al bianco, {name}.', { name: cfg.white }));
    refresh(true);
  }

  async function playMove(moveInput) {
    if (game.ended) return;
    if (!game.state.started) {
      narrator.announce(t('Prima avvia gli orologi.'));
      return;
    }
    const r = game.move(moveInput);
    if (!r.ok) {
      narrator.announce(t('Mossa impossibile, riprova.'));
      return;
    }
    selectedSquare = null;
    persist();
    // Se la mossa chiude la partita col matto, "scacco matto" lo dice già
    // l'annuncio della fine: non due volte.
    const mate = r.ended && game.state.result.reason === 'checkmate';
    let text = announceMove(r.move, { ...speechOpts, withCheck: !mate });
    const mv = r.move;
    playSound(mv.san.startsWith('O-O') ? 'castle' : mv.captured ? 'capture' : 'move', mv.color, mv.piece);
    if (mv.san.endsWith('+')) playSound('check', mv.color, mv.piece);
    if (r.ended) playSound('session_end', mv.color, mv.piece);
    if (r.ended) {
      text += ` ${endText()}`;
    } else {
      if (r.claim.threefold) text += ` ${t('Posizione ripetuta tre volte: il {color} può reclamare la patta.', { color: colorName(game.turn) })}`;
      if (r.claim.fifty) text += ` ${t('Cinquanta mosse senza prese né mosse di pedone: si può reclamare la patta.')}`;
    }
    narrator.announce(text);
    refresh(true);
    if (r.ended) showEnd();
  }

  function announceLastMove() {
    const hist = game.chess.history({ verbose: true });
    if (!hist.length) {
      narrator.announceNow(t('Nessuna mossa ancora.'));
      return;
    }
    narrator.announceNow(announceMove(hist[hist.length - 1], speechOpts));
  }

  function announceTimes() {
    narrator.announceNow(`${cap(colorName('w'))} ${formatDuration(game.remaining('w'))}, ${colorName('b')} ${formatDuration(game.remaining('b'))}.`);
  }

  function undoAction() {
    correcting = null;
    const label = game.undo();
    if (!label) {
      narrator.announceNow(t('Niente da annullare.'));
      return;
    }
    persist();
    endPanel.hidden = true;
    const texts = {
      move: () => t('Annullata la mossa {san}.', { san: label.san || '' }),
      illegal: () => t('Annullata la mossa illegale del {color}.', { color: colorName(label.color) }),
      pause: () => t('Annullata la pausa.'),
      resume: () => t('Annullata la ripresa: orologi in pausa.'),
      adjust: () => t('Annullata la correzione del tempo.'),
      drawOffer: () => t('Annullata l\'offerta di patta del {color}.', { color: colorName(label.color) }),
      end: () => t('Annullata la fine della partita: si gioca ancora.'),
      correction: () => {
        const back = game.chess.history({ verbose: true })[label.ply];
        return t('Annullata la correzione: alla {ref} torna {san}.', { ref: moveRef(label.ply), san: back ? moveSpeech(back, speechOpts) : label.oldSan });
      },
    };
    narrator.announceNow(`${(texts[label.type] || (() => t('Azione annullata.')))()} ${t('Tocca a {side}', { side: sideText(game.turn) })}.`);
    refresh(false);
  }

  function togglePause() {
    if (game.ended || !game.state.started) return;
    if (game.state.paused) {
      game.resume();
      narrator.announceNow(t('Orologi ripartiti. Tocca a {side}.', { side: sideText(game.turn) }));
    } else {
      game.pause();
      narrator.announceNow(t('Orologi in pausa.'));
    }
    persist();
    refresh(false);
  }

  function markIllegal(color) {
    if (game.ended || !game.state.started) return;
    const r = game.illegal(color);
    if (!r) return;
    playSound('illegal', color);
    persist();
    let text = t('Mossa illegale del {color}: tentativo {n}.', { color: colorName(color), n: r.count });
    if (r.penaltyMs) text += ` ${t('{min} minuti in più al {other}.', { min: Math.round(r.penaltyMs / 60000), other: colorName(color === 'w' ? 'b' : 'w') })}`;
    if (r.lost) text += ` ${endText()}`;
    narrator.announceNow(text);
    refresh(false);
    if (r.lost) showEnd();
  }

  function markOffer(color) {
    if (!game.drawOffer(color)) return;
    persist();
    narrator.announceNow(t('Offerta di patta del {color} registrata. Se l\'avversario accetta, premi Patta d\'accordo.', { color: colorName(color) }));
    refresh(false);
  }

  async function endBy(reason, loser = null) {
    if (game.ended || !game.state.started) return;
    const title = {
      agreement: t('Chiudere la partita con la patta d\'accordo?'),
      resign: t('Il {color} abbandona?', { color: colorName(loser) }),
      claimFifty: t('Patta per la regola delle 50 mosse?'),
      claimThreefold: t('Patta per tripla ripetizione?'),
    }[reason];
    const ok = await askConfirmation({ titleText: title, confirmLabel: t('Sì, chiudi la partita'), cancelLabel: t('No') });
    if (!ok) return;
    game.end(reason, loser);
    persist();
    narrator.announceNow(endText());
    refresh(false);
    showEnd();
  }

  function endText() {
    const r = game.state.result;
    if (!r) return '';
    // Se il nome è solo "Bianco"/"Nero" (lasciato vuoto nella preparazione)
    // non si ripete: "Vince il nero." e basta.
    const plainWin = (c) => `${t('Vince il {color}', { color: colorName(c) })}.`;
    const named = (c) => {
      const name = playerName(c);
      return name && name.toLowerCase() !== colorName(c).toLowerCase();
    };
    const who = r.result === '1-0' ? (named('w') ? t('Vince il bianco, {name}.', { name: cfg.white }) : plainWin('w'))
      : r.result === '0-1' ? (named('b') ? t('Vince il nero, {name}.', { name: cfg.black }) : plainWin('b'))
        : t('Patta.');
    return `${reasonText(r.reason)}. ${who}`;
  }

  // Patte da reclamare (FIDE): pulsanti che compaiono solo quando servono.
  function renderClaims() {
    claimBox.innerHTML = '';
    if (game.ended || !game.state.started) return;
    const c = game.claimableDraw();
    if (c.threefold) claimBox.appendChild(button(t('Patta reclamata: tripla ripetizione'), () => endBy('claimThreefold')));
    if (c.fifty) claimBox.appendChild(button(t('Patta reclamata: regola delle 50 mosse'), () => endBy('claimFifty')));
  }

  let archived = false;
  function showEnd() {
    if (!game.ended) return;
    const pgn = arbiterPgn(game);
    const r = game.state.result;
    const label = t('Arbitraggio: {white} contro {black}, {result}, {date}', {
      white: cfg.white, black: cfg.black, result: r.result, date: new Date().toLocaleDateString(),
    });
    if (!archived) {
      saveGame({ pgn, label });
      archived = true;
    }
    endPanel.hidden = false;
    endPanel.innerHTML = '';
    const p = document.createElement('p');
    p.textContent = `${endText()} ${t('La partita è salvata in Partite salvate.')}`;
    // Report (passo 5): leggerlo, mandarlo per email, condividerlo (WhatsApp).
    const reportH = document.createElement('h3');
    reportH.textContent = t('Report della partita');
    const reportRow = document.createElement('div');
    reportRow.className = 'post-game-share';
    const readBtn = button(t('Leggi il report'), () => showReport());
    const mail = reportMailto(game);
    const mailLink = document.createElement('a');
    mailLink.className = 'button-link';
    mailLink.href = mail.href;
    mailLink.textContent = t('Invia il report per email');
    mailLink.addEventListener('click', () => {
      narrator.announce(mail.hasRecipients
        ? t('Si apre Mail con il report già scritto: controlla e premi Invia.')
        : t('Si apre Mail con il report già scritto: nella preparazione non c\'erano indirizzi email, scrivi tu il destinatario.'));
    });
    const shareBtn = button(t('Condividi il report'), () => shareReport());
    reportRow.append(readBtn, mailLink, shareBtn);
    const pgnH = document.createElement('h3');
    pgnH.textContent = t('File della partita');
    const row = document.createElement('div');
    row.className = 'post-game-share';
    row.append(...shareButtons({ pgn, label, narrator }));
    const newBtn = button(t('Nuova partita arbitrata'), () => { clearArbiterGame(); navigate('arbiterSetup'); });
    const menuBtn = button(t('Torna al menu'), () => { clearArbiterGame(); navigate('home'); });
    endPanel.append(p, reportH, reportRow, pgnH, row, newBtn, menuBtn);
  }

  async function showReport() {
    const pre = document.createElement('pre');
    pre.className = 'arbiter-report';
    // Il titolo è già quello del dialogo: nel testo si parte dalla riga dopo.
    pre.textContent = arbiterReportText(game).split('\n').slice(2).join('\n');
    await openDialog({ titleText: reportTitle(game), bodyNode: pre, describeBody: false, buttons: [{ label: t('Chiudi'), value: true, primary: true, autofocus: true }] });
  }

  async function shareReport() {
    const text = `${arbiterReportText(game)}\n\n${arbiterPgn(game)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: reportTitle(game), text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      narrator.announceNow(t('Report copiato: incollalo nella chat o nell\'email.'));
    } catch {
      narrator.announceNow(t('Non riesco a condividere il report da qui: usa Invia il report per email.'));
    }
  }

  function exitScreen() {
    persist();
    narrator.announce(t('Partita arbitrata salvata: la riprendi da Impostazioni, Modalità arbitro.'));
    navigate('settings');
  }

  function refresh(focusChooser) {
    renderStatus();
    renderClaims();
    renderChooser(focusChooser);
    renderBoard();
    requestEngine();
  }

  // --- Scacchiera al tocco ---
  async function onSquareClick(square) {
    if (game.ended || !game.state.started) return;
    if (correcting && !correcting.picking) return;
    const wc = workChess();
    const piece = wc.get(square);
    if (selectedSquare) {
      const candidates = wc.moves({ square: selectedSquare, verbose: true }).filter((m) => m.to === square);
      if (candidates.length) {
        let promotion;
        if (candidates.some((m) => m.promotion)) {
          promotion = await askPromotionChoice();
          if (!promotion) return;
        }
        await submitMove({ from: selectedSquare, to: square, promotion });
        return;
      }
    }
    if (piece && piece.color === wc.turn() && wc.moves({ square, verbose: true }).length) {
      selectedSquare = square;
      narrator.announceNow(t('{piece} in {square} scelto: tocca la casella di arrivo.', { piece: cap(pieceName(piece.type)), square: squareText(square, cfg.fileNames) }));
    } else {
      selectedSquare = null;
    }
    renderBoard();
  }

  // --- Campo di testo: mosse e comandi ---
  function handleCommand(raw) {
    const plain = raw.trim().toLowerCase();
    if (plain === 't' || plain === 'tempo') { announceTimes(); return true; }
    const cmd = parseCommandText(raw);
    if (!cmd) return false;
    switch (cmd.type) {
      case 'clock': announceTimes(); break;
      case 'undo': undoAction(); break;
      case 'suspend': exitScreen(); break;
      case 'help': showHelp(); break;
      case 'lastMove': announceLastMove(); break;
      case 'lastMoves': {
        const hist = game.chess.history({ verbose: true }).slice(-cmd.count);
        narrator.announceNow(hist.length ? hist.map((m) => announceMove(m, speechOpts)).join(' ') : t('Nessuna mossa ancora.'));
        break;
      }
      case 'squareInfo': narrator.announceNow(describeSquareInfo(game.chess.fen(), cmd.square)); break;
      case 'material': narrator.announceNow(describeMaterialForArbiter(game.chess.fen())); break;
      case 'attention': narrator.announceNow(describeHangingForArbiter(game.chess.fen())); break;
      case 'rank': {
        const parts = FILES.map((f) => describeSquareForListing(`${f}${cmd.rank}`, game.chess.get(`${f}${cmd.rank}`) || null));
        narrator.announceNow(`${t('Traversa {n}', { n: cmd.rank })}: ${parts.join(', ')}.`);
        break;
      }
      case 'file': {
        const parts = [1, 2, 3, 4, 5, 6, 7, 8].map((r) => describeSquareForListing(`${cmd.file}${r}`, game.chess.get(`${cmd.file}${r}`) || null));
        narrator.announceNow(`${parts.join(', ')}.`);
        break;
      }
      case 'pieces': {
        const colors = cmd.color ? [cmd.color] : ['w', 'b'];
        const text = colors.map((c) => {
          const squares = [];
          FILES.forEach((f) => { for (let r = 1; r <= 8; r++) { const p = game.chess.get(`${f}${r}`); if (p && p.type === cmd.piece && p.color === c) squares.push(`${f}${r}`); } });
          return describePieceLocations(cmd.piece, c, squares);
        }).join(' ');
        narrator.announceNow(text);
        break;
      }
      default:
        narrator.announceNow(t('Questo comando non c\'è nella modalità arbitro. Scrivi aiuto per l\'elenco.'));
    }
    return true;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = textInput.value;
    textInput.value = '';
    if (!raw.trim()) return;
    if (handleCommand(raw)) { textInput.focus(); return; }
    if (game.ended) { narrator.announceNow(t('La partita è terminata.')); return; }
    if (!game.state.started) { narrator.announceNow(t('Prima avvia gli orologi.')); return; }
    if (correcting && !correcting.picking) { narrator.announceNow(t('Prima premi Correggi questa mossa.')); return; }
    const r = parseMoveText(raw, workChess().moves({ verbose: true }));
    if (!r.ok) {
      narrator.announceNow(t('Mossa impossibile, riprova.'));
      textInput.focus();
      return;
    }
    Promise.resolve(submitMove(r.move)).then(() => textInput.focus());
  });

  async function showHelp() {
    const body = document.createElement('div');
    const items = [
      t('Mosse: Nf3, g1f3, g1 f3, e4, cavallo Firenze 3. Promozione: e8=Q oppure e8 cavallo. Arrocco: oo, ooo.'),
      t('t: tempo rimasto dei due giocatori.'),
      t('l: ultima mossa; l5: ultime 5 mosse.'),
      t('x: materiale; a: pezzi in pericolo.'),
      t('z: annulla l\'ultima azione.'),
      t('p più pezzo: dove sono i pezzi (p torri, p cavalli neri).'),
      t('s più numero o lettera: traversa o colonna (s3, se).'),
      t('i più casella: cosa c\'è in quella casella (i e4).'),
      t('q: esci, la partita resta salvata.'),
    ];
    const ul = document.createElement('ul');
    items.forEach((x) => { const li = document.createElement('li'); li.textContent = x; ul.appendChild(li); });
    body.appendChild(ul);
    await openDialog({ titleText: t('Comandi della modalità arbitro'), bodyNode: body, buttons: [{ label: t('Chiudi'), value: true, primary: true, autofocus: true }] });
  }

  // --- Orologio, avvisi, schermo acceso, ritorno nell'app ---
  const timer = setInterval(() => {
    if (destroyed) return;
    const out = game.tick();
    out.alerts.forEach((a) => {
      const pct = { p50: 50, p20: 20, p5: 5 }[a.key];
      const text = pct
        ? t('Al {color} resta il {pct} per cento: {time}.', { color: colorName(a.color), pct, time: formatDuration(a.remainingMs) })
        : t('Al {color} resta un minuto.', { color: colorName(a.color) });
      narrator.announce(text);
    });
    if (out.flag) {
      persist();
      narrator.announce(`${t('Tempo scaduto per il {color}.', { color: colorName(out.flag.color) })} ${endText()}`);
      refresh(false);
      showEnd();
      return;
    }
    renderClocks();
  }, 250);

  // Salvataggio ogni 5 secondi: se l'app si chiude, gli orologi riprendono
  // da un momento molto vicino.
  const saver = setInterval(() => { if (!game.ended) persist(); }, 5000);

  let wakeLock = null;
  async function keepScreenOn() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch {
      wakeLock = null; // non disponibile su questo dispositivo
    }
  }
  keepScreenOn();

  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      persist();
      return;
    }
    keepScreenOn();
    if (game.state.started && !game.ended) {
      // Al ritorno da WhatsApp: prima gli avvisi arretrati, poi i due tempi.
      setTimeout(() => announceTimes(), 600);
    }
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', persist);

  // --- Avvio ---
  // "Avvia la partita" nella preparazione fa partire subito l'orologio del
  // bianco (progetto, punto 1).
  if (payload.fresh && !game.state.started) {
    game.start();
    persist();
    narrator.announce(t('Partita avviata: parte il tempo del bianco, {name}.', { name: cfg.white }));
    refresh(true);
  } else {
    refresh(false);
  }
  if (game.ended) showEnd();
  if (payload.fresh) {
    // già annunciato
  } else if (game.state.started && !game.ended) {
    narrator.announce(t('Partita arbitrata ripresa, orologi in pausa. Tocca a {side}. Premi Riprendi gli orologi per ripartire.', { side: sideText(game.turn) }));
  } else if (!game.state.started) {
    narrator.announce(t('Tutto pronto. Quando i giocatori sono pronti, premi Avvia gli orologi: parte il tempo del bianco.'));
  }

  return {
    destroy() {
      destroyed = true;
      clearInterval(timer);
      clearInterval(saver);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', persist);
      if (!game.ended) persist();
      if (wakeLock) wakeLock.release().catch(() => {});
      if (engine) engine.destroy();
    },
  };
}
