// Schermata "Analisi della partita" (richiesta di Roberto del 23/11/2026).
//
// In alto un player a frasi: Frase precedente, Riproduci/Pausa, Frase
// successiva, Ripeti la frase, e un pulsante per saltare a ogni sezione.
// Sotto la scacchiera, che va da sola al momento di cui parla la frase in
// corso, con le caselle illuminate per gli ipovedenti (mossa sbagliata, chi
// può approfittarne, pezzo in pericolo, mossa migliore). La scacchiera si
// esplora con lo screen reader e si interroga con i comandi soliti (pezzi,
// traverse, colonne, materiale, attenzione, casella), ma non si gioca.
//
// Le frasi le legge lo screen reader (regione aria-live del narratore):
// chi non vede usa per forza uno screen reader (decisione di Roberto,
// 23/11/2026). Lettura "tutta di seguito" o "una frase alla volta" dalle
// Impostazioni.
//
// payload: { sans, startFen, playerColor, outcome, pieceSet, label, back }
//   back: schermata a cui torna "Indietro" ('saved' o 'home').
import { Chess } from '../../vendor/chess.js';
import { t, getLanguage } from '../../i18n/i18n.js';
import { BoardView } from '../board.js';
import { boardColorsFor } from '../board-colors.js';
import { contrastRatio } from '../color-utils.js';
import { factionsByColor } from '../../themes/factions.js';
import { Engine } from '../../engine/engine.js';
import { buildReport, analyseGame, progressText } from '../../analysis/game-analysis.js';
import { buildSections, sectionsToText, FULL_PARTS } from '../../analysis/analysis-text.js';
import { analysisKey, loadAnalysis, saveAnalysis } from '../../analysis/analysis-store.js';
import { parseCommandText, parseMoveText } from '../../io-text/io-text.js';
import {
  colorName,
  fileName,
  describeSquareForListing,
  describeHangingPieces,
  describeSquareInfo,
  describeMaterial,
  describePieceLocations,
  moveToCompactText,
  moveToExpandedText,
} from '../../themes/i18n-voice.js';
import { openingNameForFen } from '../../themes/openings.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Colori delle caselle illuminate: per ogni tipo, fra alcune tonalità, la
// più visibile sia sulle caselle chiare sia sulle scure del tema in uso.
const HL_CANDIDATES = {
  wrong: ['#E00000', '#FF1744', '#B00020', '#FF5252', '#8B0000'],
  exploit: ['#FF8C00', '#FF6D00', '#E65100', '#FFAB40'],
  danger: ['#FFD600', '#FFEA00', '#F9A825', '#FFF176'],
  best: ['#00C853', '#00E676', '#1B5E20', '#69F0AE'],
};

export function pickHighlightColors(lightHex, darkHex) {
  const out = {};
  Object.entries(HL_CANDIDATES).forEach(([kind, list]) => {
    let best = list[0];
    let bestScore = -1;
    list.forEach((hex) => {
      const score = Math.min(contrastRatio(hex, lightHex), contrastRatio(hex, darkHex));
      if (score > bestScore) {
        best = hex;
        bestScore = score;
      }
    });
    out[kind] = best;
  });
  return out;
}

// Da { wrong: [sq...], exploit: [...], ... } a { sq: ['wrong', ...] }.
function highlightsBySquare(h) {
  const out = {};
  if (!h) return out;
  Object.entries(h).forEach(([kind, squares]) => {
    (squares || []).forEach((sq) => {
      if (!sq) return;
      (out[sq] = out[sq] || []).push(kind);
    });
  });
  return out;
}

function playerOutcome(result, playerColor) {
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return playerColor === 'w' ? 'win' : 'loss';
  if (result === '0-1') return playerColor === 'b' ? 'win' : 'loss';
  return 'draw';
}

export { playerOutcome };

export function renderAnalysisScreen(container, ctx, payload = {}) {
  const { settings, narrator, navigate } = ctx;
  const { sans = [], startFen = null, playerColor = 'w', outcome = 'draw', pieceSet = 'classico', label = '', back = 'home' } = payload;
  let destroyed = false;
  let engine = null;
  let timer = null;

  container.innerHTML = '';
  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'back-link';
  backBtn.textContent = `← ${back === 'saved' ? t('Torna alle partite salvate') : t('Torna al menu')}`;
  backBtn.addEventListener('click', () => navigate(back));
  container.appendChild(backBtn);

  const h2 = document.createElement('h2');
  h2.textContent = t('Analisi della partita');
  container.appendChild(h2);
  if (label) {
    const p = document.createElement('p');
    p.textContent = label;
    container.appendChild(p);
  }

  const waitP = document.createElement('p');
  container.appendChild(waitP);

  // Ricostruzione della partita.
  const chess = new Chess(startFen || undefined);
  const moves = [];
  try {
    sans.forEach((san) => moves.push(chess.move(san)));
  } catch {
    waitP.textContent = t('Questa partita non si può analizzare: le mosse non sono leggibili.');
    return { destroy() {} };
  }
  const key = analysisKey({ startFen, sans, playerColor });

  async function obtainReport() {
    const stored = loadAnalysis(key);
    const fens = [moves.length ? moves[0].before : chess.fen(), ...moves.map((m) => m.after)];
    if (stored && stored.evals.length === fens.length) return buildReport({ moves, fens, evals: stored.evals, playerColor });
    waitP.textContent = progressText(moves.length, settings.analysisQuality);
    narrator.announce(waitP.textContent);
    engine = new Engine();
    await engine.init();
    const report = await analyseGame({ moves, playerColor, engine, isCancelled: () => destroyed, quality: settings.analysisQuality });
    if (engine) engine.destroy();
    engine = null;
    if (report) saveAnalysis(key, report.evals, settings.analysisQuality);
    return report;
  }

  obtainReport()
    .then((report) => {
      if (destroyed || !report) return;
      waitP.remove();
      buildPlayer(report);
    })
    .catch(() => {
      if (!destroyed) waitP.textContent = t('Non è stato possibile analizzare la partita.');
    });

  function buildPlayer(report) {
    const opts = {
      language: settings.analysisLanguage,
      parts: settings.analysisMode === 'scelgo' ? settings.analysisParts : FULL_PARTS,
    };
    const sections = buildSections(report, outcome, opts);
    const flat = [];
    sections.forEach((sec, si) => sec.sentences.forEach((x, k) => flat.push({ ...x, si, k, n: sec.sentences.length })));
    if (!flat.length) return;
    let index = 0;
    let playing = false;
    let shownPly = report.fens.length - 1;
    const byFrase = settings.analysisPlayback === 'frase';

    // --- Player ---
    const status = document.createElement('p');
    status.className = 'analysis-status';
    const current = document.createElement('p');
    current.className = 'analysis-current';
    container.append(status, current);

    const controls = document.createElement('div');
    controls.className = 'function-box replay-controls';
    const mk = (text, parent = controls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      parent.appendChild(b);
      return b;
    };
    const prevBtn = mk(t('Frase precedente'));
    const playBtn = mk(byFrase ? t('Leggi la frase') : t('Riproduci'));
    const nextBtn = mk(t('Frase successiva'));
    const repeatBtn = mk(t('Ripeti la frase'));
    container.appendChild(controls);

    const sectionNav = document.createElement('div');
    sectionNav.className = 'function-box';
    sectionNav.setAttribute('role', 'group');
    sectionNav.setAttribute('aria-label', t('Vai alla sezione'));
    sections.forEach((sec, si) => {
      const b = mk(sec.title, sectionNav);
      b.addEventListener('click', () => {
        stop();
        go(flat.findIndex((x) => x.si === si), true);
      });
    });
    container.appendChild(sectionNav);

    // --- Scacchiera ---
    const boardContainer = document.createElement('div');
    boardContainer.className = 'board-container';
    container.appendChild(boardContainer);
    const boardView = new BoardView(boardContainer, { onSquareClick: () => {} });
    const colors = boardColorsFor(settings, pieceSet);
    const hl = pickHighlightColors(colors.lightHex, colors.darkHex);
    Object.entries(hl).forEach(([k, v]) => boardContainer.style.setProperty(`--hl-${k}`, v));
    const factions = factionsByColor(pieceSet, { faction: null, color: playerColor });
    const position = document.createElement('p');
    position.className = 'replay-position';
    container.appendChild(position);

    // --- Comandi sulla scacchiera (solo domande, niente mosse) ---
    const cmdLabel = document.createElement('label');
    cmdLabel.className = 'field';
    cmdLabel.textContent = `${t('Domande sulla scacchiera (per esempio p, s3, sa, x, a, i e4)')} `;
    const cmdInput = document.createElement('input');
    cmdInput.type = 'text';
    cmdInput.autocomplete = 'off';
    cmdInput.setAttribute('autocapitalize', 'off');
    cmdLabel.appendChild(cmdInput);
    const cmdBtn = document.createElement('button');
    cmdBtn.type = 'button';
    cmdBtn.textContent = t('Invia');
    container.append(cmdLabel, cmdBtn);

    // --- Legenda dei colori (una volta sola, a richiesta) ---
    const legendBtn = document.createElement('button');
    legendBtn.type = 'button';
    legendBtn.textContent = t('Cosa vogliono dire i colori');
    legendBtn.setAttribute('aria-expanded', 'false');
    const legend = document.createElement('ul');
    legend.className = 'analysis-legend';
    legend.hidden = true;
    [
      ['wrong', t('Bordo pieno, rosso: la mossa sbagliata: la casella da cui è partito il pezzo e quella dove è arrivato.')],
      ['exploit', t("Bordo tratteggiato, arancione: il pezzo dell'avversario che può approfittarne.")],
      ['danger', t('Righe oblique, gialle: il tuo pezzo in pericolo, o il re sotto matto.')],
      ['best', t('Angoli verdi: la mossa migliore, da dove a dove. Nessun pezzo si sposta.')],
    ].forEach(([kind, text]) => {
      const li = document.createElement('li');
      const sw = document.createElement('span');
      sw.className = `legend-swatch square hl-${kind}`;
      sw.style.setProperty('--hl-wrong', hl.wrong);
      sw.style.setProperty('--hl-exploit', hl.exploit);
      sw.style.setProperty('--hl-danger', hl.danger);
      sw.style.setProperty('--hl-best', hl.best);
      sw.style.width = '1.6em';
      sw.style.height = '1.6em';
      sw.style.backgroundColor = colors.darkHex;
      sw.setAttribute('aria-hidden', 'true');
      li.append(sw, text);
      legend.appendChild(li);
    });
    legendBtn.addEventListener('click', () => {
      legend.hidden = !legend.hidden;
      legendBtn.setAttribute('aria-expanded', String(!legend.hidden));
    });
    container.append(legendBtn, legend);

    // --- Testo completo e file di testo ---
    const fullBtn = document.createElement('button');
    fullBtn.type = 'button';
    fullBtn.textContent = t("Testo completo dell'analisi");
    fullBtn.setAttribute('aria-expanded', 'false');
    const full = document.createElement('div');
    full.hidden = true;
    sections.forEach((sec) => {
      const h3 = document.createElement('h3');
      h3.textContent = sec.title;
      full.appendChild(h3);
      sec.sentences.forEach((x) => {
        const p = document.createElement('p');
        p.textContent = x.text;
        full.appendChild(p);
      });
    });
    fullBtn.addEventListener('click', () => {
      full.hidden = !full.hidden;
      fullBtn.setAttribute('aria-expanded', String(!full.hidden));
    });
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.textContent = t("Salva l'analisi come testo");
    saveBtn.addEventListener('click', () => saveAsText(report, sections));
    container.append(fullBtn, saveBtn, full);

    // --- Logica ---
    function fenAt(ply) {
      return report.fens[Math.max(0, Math.min(ply, report.fens.length - 1))];
    }

    function positionText(ply) {
      if (ply === 0) return t('Scacchiera: posizione iniziale.');
      const m = report.moves[ply - 1].move;
      const turn = new Chess(fenAt(ply)).turn();
      return t('Scacchiera: dopo la mossa {n} del {side} ({move}). Tocca al {next}.', {
        n: Math.floor((ply - 1) / 2) + 1,
        side: colorName(m.color),
        move: moveToCompactText(m),
        next: colorName(turn),
      });
    }

    async function showBoard(ply, highlights) {
      shownPly = ply;
      const pos = new Chess(fenAt(ply));
      await boardView.render({
        boardMatrix: pos.board(),
        orientation: playerColor,
        lightHex: colors.lightHex,
        darkHex: colors.darkHex,
        pieceColors: colors.pieceColors,
        selectedSquare: null,
        legalTargets: new Set(),
        pieceSet,
        factions,
        highlights: highlightsBySquare(highlights),
      });
      position.textContent = positionText(ply);
    }

    function updateStatus() {
      const x = flat[index];
      status.textContent = t('{section}, frase {k} di {n}', { section: sections[x.si].title, k: x.k + 1, n: x.n });
      current.textContent = x.text;
      prevBtn.disabled = index === 0;
      nextBtn.disabled = index === flat.length - 1;
    }

    function go(i, speak) {
      index = Math.max(0, Math.min(i, flat.length - 1));
      const x = flat[index];
      updateStatus();
      // Le frasi senza un momento preciso (riepilogo, fasi) lasciano la
      // scacchiera dov'era, ma tolgono i colori.
      showBoard(x.ply !== null && x.ply !== undefined ? x.ply : shownPly, x.highlights);
      if (speak) narrator.announceNow(x.text);
    }

    function stop() {
      playing = false;
      clearTimeout(timer);
      if (!byFrase) playBtn.textContent = t('Riproduci');
    }

    function scheduleNext() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!playing || destroyed) return;
        if (index >= flat.length - 1) {
          stop();
          return;
        }
        go(index + 1, true);
        scheduleNext();
      }, narrator.remainingSpeechMs() + 700);
    }

    playBtn.addEventListener('click', () => {
      if (byFrase) {
        go(index, true);
        return;
      }
      if (playing) {
        stop();
        narrator.announceNow(t('Pausa.'));
        return;
      }
      playing = true;
      playBtn.textContent = t('Pausa');
      go(index, true);
      scheduleNext();
    });
    nextBtn.addEventListener('click', () => {
      go(index + 1, true);
      if (playing) scheduleNext();
    });
    prevBtn.addEventListener('click', () => {
      go(index - 1, true);
      if (playing) scheduleNext();
    });
    repeatBtn.addEventListener('click', () => {
      go(index, true);
      if (playing) scheduleNext();
    });

    // Domande sulla scacchiera mostrata.
    function answer(raw) {
      const fen = fenAt(shownPly);
      const pos = new Chess(fen);
      const cmd = parseCommandText(raw);
      if (cmd) {
        switch (cmd.type) {
          case 'pieces': {
            const cols = cmd.color ? [cmd.color] : ['w', 'b'];
            return cols
              .map((c) => {
                const squares = [];
                FILES.forEach((f) => {
                  for (let r = 1; r <= 8; r++) {
                    const p = pos.get(`${f}${r}`);
                    if (p && p.type === cmd.piece && p.color === c) squares.push(`${f}${r}`);
                  }
                });
                return describePieceLocations(cmd.piece, c, squares);
              })
              .join(' ');
          }
          case 'rank':
            return `${t('Traversa {n}', { n: cmd.rank })}: ${FILES.map((f) => describeSquareForListing(`${f}${cmd.rank}`, pos.get(`${f}${cmd.rank}`))).join(', ')}.`;
          case 'file':
            return `${t('Colonna {name}', { name: fileName(cmd.file) })}: ${[1, 2, 3, 4, 5, 6, 7, 8].map((r) => describeSquareForListing(`${cmd.file}${r}`, pos.get(`${cmd.file}${r}`))).join(', ')}.`;
          case 'attention':
            return describeHangingPieces(fen, playerColor);
          case 'squareInfo':
            return describeSquareInfo(fen, cmd.square);
          case 'material':
            return describeMaterial(fen, playerColor);
          case 'opening': {
            let name = null;
            for (let i = 1; i <= shownPly && i < report.fens.length; i++) name = openingNameForFen(report.fens[i]) || name;
            return name ? t('Apertura: {name}.', { name }) : t('Apertura non riconosciuta.');
          }
          case 'lastMove':
          case 'lastMoves': {
            const count = cmd.type === 'lastMove' ? 1 : cmd.count;
            if (shownPly === 0) return t('Nessuna mossa giocata finora.');
            const from = Math.max(0, shownPly - count);
            return report.moves
              .slice(from, shownPly)
              .map((e) => {
                const text = settings.narrationStyle === 'espanso' ? moveToExpandedText(e.move, { alwaysFrom: true }) : moveToCompactText(e.move);
                return t('Mossa {n}, {side}: {text}', { n: e.moveNumber, side: colorName(e.color), text });
              })
              .join('. ');
          }
          default:
            return t("Durante l'analisi questo comando non c'è: si possono fare solo domande sulla scacchiera.");
        }
      }
      const tryMove = parseMoveText(raw, pos.moves({ verbose: true }));
      if (tryMove.ok || tryMove.reason === 'illegal') return t("Durante l'analisi non si possono fare mosse: la scacchiera si può solo esplorare e interrogare.");
      return t('Comando non riconosciuto. Prova per esempio: p (pezzi), s3 (traversa 3), x (materiale), a (pezzi in pericolo), i e4 (casella).');
    }

    function submit() {
      const raw = cmdInput.value;
      cmdInput.value = '';
      if (!raw.trim()) return;
      narrator.announceNow(answer(raw));
      cmdInput.focus();
    }
    cmdInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      submit();
    });
    cmdBtn.addEventListener('click', submit);

    // Partenza: prima frase mostrata; si legge da sola solo con "tutta di
    // seguito" (con "una frase alla volta" si aspetta il primo pulsante).
    go(0, false);
    narrator.announce(t('Analisi pronta: {n} frasi. Usa Riproduci, Frase successiva e Frase precedente.', { n: flat.length }));
    playBtn.focus();
  }

  // File di testo: intestazione, sezioni, legenda in fondo. Sui telefoni si
  // apre la condivisione (File, Note, WhatsApp, email); altrimenti si scarica.
  async function saveAsText(report, sections) {
    const locale = { en: 'en-GB', es: 'es-ES', fr: 'fr-FR' }[getLanguage()] || 'it-IT';
    const head = [
      `Motto Chess — ${t('Analisi della partita')}`,
      label || '',
      `${t('Data')}: ${new Date().toLocaleDateString(locale)}`,
      `${t('Giochi con')}: ${colorName(playerColor)}`,
      `${t('Mosse')}: ${sans.join(' ')}`,
    ].filter(Boolean);
    const legendText = [
      t('Colori sulla scacchiera (nella app)'),
      t('Bordo pieno, rosso: la mossa sbagliata: la casella da cui è partito il pezzo e quella dove è arrivato.'),
      t("Bordo tratteggiato, arancione: il pezzo dell'avversario che può approfittarne."),
      t('Righe oblique, gialle: il tuo pezzo in pericolo, o il re sotto matto.'),
      t('Angoli verdi: la mossa migliore, da dove a dove. Nessun pezzo si sposta.'),
    ].join('\n');
    const text = `${head.join('\n')}\n\n${sectionsToText(sections, { withTitles: true })}\n\n${legendText}\n`;
    const name = `${(label || t('Analisi della partita')).replace(/[^\wÀ-ſ-]+/g, '_').slice(0, 60)}.txt`;
    const file = new File([text], name, { type: 'text/plain' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
        await navigator.share({ files: [file], title: t('Analisi della partita') });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    narrator.announce(t('Analisi salvata come file di testo: {name}.', { name }));
  }

  return {
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      if (engine) {
        engine.destroy();
        engine = null;
      }
    },
  };
}
