// analysis/analysis-text: le frasi dell'analisi di fine partita, divise in
// sezioni (richiesta di Roberto del 23/11/2026).
//
// Due linguaggi:
//  - "esteso": frasi naturali, scritte a mano per ogni lingua (non
//    tradotte parola per parola), che spiegano il PERCHÉ di ogni errore;
//  - "scacchistico": conciso, con la notazione e le parentesi.
// Sezioni: riepilogo, apertura, mediogioco, finale, mosse migliori, errori,
// tutte le mosse. Ogni frase porta con sé la semimossa di cui parla (per
// portare lì la scacchiera) e le caselle da illuminare.
//
// Italiano, inglese, spagnolo e francese (le ultime due dal 23/11/2026 sera).
import { getLanguage } from '../i18n/i18n.js';
import { squareToCity, moveToCompactText } from '../themes/i18n-voice.js';
import { VALUES } from './motifs.js';
import { openingNameForFen } from '../themes/openings.js';

export const PART_KEYS = ['summary', 'opening', 'middlegame', 'endgame', 'best', 'worst', 'allMoves'];
// "Completa": tutto tranne la lista di tutte le mosse, che è lunghissima.
export const FULL_PARTS = { summary: true, opening: true, middlegame: true, endgame: true, best: true, worst: true, allMoves: false };

export function hasNewTexts() {
  return ['it', 'en', 'es', 'fr'].includes(getLanguage());
}

// ---------------------------------------------------------------- italiano

const IT_NAME = { k: 're', q: 'dama', r: 'torre', b: 'alfiere', n: 'cavallo', p: 'pedone' };
const IT_FEM = { q: true, r: true };
const IT_PLURAL = { k: 're', q: 'dame', r: 'torri', b: 'alfieri', n: 'cavalli', p: 'pedoni' };
const IT_ORD = ['', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];

// Articoli e preposizioni articolate: "il cavallo", "l'alfiere", "della
// torre", "al pedone". Con "tuo" non c'è elisione: "il tuo alfiere".
function itArticle(type, form, elide) {
  const f = IT_FEM[type];
  const vowel = elide && /^[aeiou]/.test(IT_NAME[type]);
  const table = {
    il: f ? (vowel ? "l'" : 'la ') : vowel ? "l'" : 'il ',
    del: f ? (vowel ? "dell'" : 'della ') : vowel ? "dell'" : 'del ',
    al: f ? (vowel ? "all'" : 'alla ') : vowel ? "all'" : 'al ',
    con: f ? (vowel ? "con l'" : 'con la ') : vowel ? "con l'" : 'con il ',
  };
  return table[form];
}

// owner: 'mine' | 'opp' | null. "il tuo cavallo", "la torre avversaria",
// "l'alfiere".
function itPiece(type, owner, form = 'il', square = null) {
  const name = IT_NAME[type];
  let s;
  if (owner === 'mine') s = `${itArticle(type, form, false)}${IT_FEM[type] ? 'tua' : 'tuo'} ${name}`;
  else if (owner === 'opp') s = `${itArticle(type, form, true)}${name} ${IT_FEM[type] ? 'avversaria' : 'avversario'}`;
  else s = `${itArticle(type, form, true)}${name}`;
  return square ? `${s} in ${squareToCity(square)}` : s;
}

function itJoin(list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`;
}

// Una mossa a parole. tense: 'hai' (passato, tu), 'ha' (passato,
// l'avversario), 'inf' (infinito: "era meglio portare..."). mover: chi
// muove, 'mine' | 'opp'; i pezzi presi sono dell'altro.
function itMove(move, tense, mover) {
  const victimOwner = mover === 'mine' ? 'opp' : 'mine';
  const verb = (inf, past) => (tense === 'inf' ? inf : `${tense} ${past}`);
  if (move.isKingsideCastle && move.isKingsideCastle()) return verb('arroccare corto', 'arroccato corto');
  if (move.isQueensideCastle && move.isQueensideCastle()) return verb('arroccare lungo', 'arroccato lungo');
  const from = squareToCity(move.from);
  const to = squareToCity(move.to);
  if (move.promotion) {
    const promo = `a ${IT_NAME[move.promotion]}`;
    if (move.captured) return `${verb('prendere', 'preso')} ${itPiece(move.captured, victimOwner, 'il', move.to)} con il pedone, promuovendolo ${promo}`;
    return `${verb('promuovere', 'promosso')} il pedone ${promo} in ${to}`;
  }
  if (move.captured) {
    const sq = move.isEnPassant && move.isEnPassant() ? `${move.to[0]}${move.from[1]}` : move.to;
    const enp = move.isEnPassant && move.isEnPassant() ? ' (en passant)' : '';
    return `${verb('prendere', 'preso')} ${itPiece(move.captured, victimOwner, 'il', sq)} ${itPiece(move.piece, null, 'con')} da ${from}${enp}`;
  }
  if (move.piece === 'p') return `${verb('spingere', 'spinto')} il pedone da ${from} a ${to}`;
  return `${verb('portare', 'portato')} ${itPiece(move.piece, null)} da ${from} a ${to}`;
}

// Materiale perso, a parole: "un pedone", "un cavallo", "la qualità".
function itMaterial(points, victimType) {
  const n = Math.round(points);
  if (victimType && Math.abs(VALUES[victimType] - points) < (VALUES[victimType] >= 5 ? 1.6 : 0.6) && victimType !== 'k') {
    return `${IT_FEM[victimType] ? 'una' : 'un'} ${IT_NAME[victimType]}`;
  }
  if (n <= 1) return 'un pedone';
  if (n === 2) return victimType === 'r' ? 'la qualità' : 'due pedoni';
  if (n === 3) return 'un pezzo';
  if (n === 4) return 'un pezzo e un pedone';
  if (n === 5) return 'una torre';
  return 'molto materiale';
}

function itMate(n) {
  return n === 1 ? 'in una mossa' : `in ${IT_ORD[n] || n} mosse`;
}

function itTargets(targets) {
  return itJoin(targets.map((t) => itPiece(t.type, 'mine', 'il', t.square)));
}

function itTargetsOpp(targets) {
  return itJoin(targets.map((t) => itPiece(t.type, 'opp', 'il', t.square)));
}

const IT = {
  pastMine: (m) => itMove(m, 'hai', 'mine'),
  title: { summary: 'Riepilogo', opening: 'Apertura', middlegame: 'Mediogioco', endgame: 'Finale', best: 'Le tue mosse migliori', worst: 'I tuoi errori', allMoves: 'Tutte le tue mosse' },
  head: 'Analisi della partita.',
  tooShort: "La partita è stata troppo breve per un'analisi.",
  kind: { blunder: 'un errore grave', mistake: 'un errore', inaccuracy: "un'imprecisione" },
  kindShort: { blunder: 'errore grave', mistake: 'errore', inaccuracy: 'imprecisione' },
  count: { blunder: ['errore grave', 'errori gravi'], mistake: ['errore', 'errori'], inaccuracy: ['imprecisione', 'imprecisioni'] },
  join: itJoin,
  verdict(acc) {
    if (acc >= 90) return 'hai giocato molto bene';
    if (acc >= 80) return 'hai giocato bene';
    if (acc >= 65) return 'hai giocato con qualche incertezza';
    return 'hai avuto qualche difficoltà';
  },

  // --- Esteso ---
  accuracy: (me, opp) => `Precisione: tu ${me} su 100, l'avversario ${opp} su 100.`,
  movesPlayed: (n, list) => `Hai giocato ${n} mosse${list ? `, con ${list}` : ', senza errori'}.`,
  decisiveMine: (n, kind) => `La partita è girata alla mossa ${n}, con ${{ blunder: 'un tuo errore grave', mistake: 'un tuo errore', inaccuracy: 'una tua imprecisione' }[kind]}.`,
  decisiveOpp: (n, move) => `La partita è girata alla mossa ${n}, quando l'avversario ${itMove(move, 'ha', 'opp')}: è stato il suo errore più pesante.`,
  openingName: (name) => `Avete giocato: ${name}.`,
  openingUnknown: "L'apertura non è tra quelle che conosco: una scelta poco comune.",
  openingBook: (n) => `Siete rimasti nella teoria fino alla mossa ${n}.`,
  phaseRange: (title, a, b, acc) => `${title}, ${a === b ? `alla mossa ${a}` : `dalla mossa ${a} alla ${b}`}: precisione ${acc} su 100, ${IT.verdict(acc)}.`,
  phaseErrors: (list, n) => `${n === 1 ? "L'errore di questa fase" : 'Gli errori di questa fase'}: ${list}.`,
  phaseErrorItem: (n, kind) => `mossa ${n}, ${kind}`,
  phaseNoErrors: 'In questa fase non hai commesso errori.',
  phaseMissing: { opening: 'La partita è finita prima di uscire dall\'apertura.', middlegame: 'La partita non è arrivata al mediogioco.', endgame: 'La partita non è arrivata al finale.' },
  noErrors: 'Nessun errore da segnalare: complimenti!',
  noGood: 'In questa partita non ci sono mosse particolarmente brillanti da segnalare.',
  moveAt: (n, text) => `Alla mossa ${n} ${text}.`,
  wasKind: (kind) => `${kind.startsWith("un'") ? 'È stata' : 'È stato'} ${kind}`,
  problem(p, material) {
    switch (p.type) {
      case 'allowedMate':
        return p.n === 1
          ? `: l'avversario poteva darti scacco matto subito, ${itPiece(p.reply.piece, null, 'con')} in ${squareToCity(p.reply.to)}`
          : `: così l'avversario aveva uno scacco matto ${itMate(p.n)}`;
      case 'missedMate':
        return `: avevi uno scacco matto ${itMate(p.n)}`;
      case 'movedIntoAttack': {
        const lo = IT_FEM[p.victim.type] ? 'prenderla' : 'prenderlo';
        return `: ${itPiece(p.victim.type, 'mine')} è finit${IT_FEM[p.victim.type] ? 'a' : 'o'} in una casella dove ${itPiece(p.attacker.type, 'opp', 'il', p.attacker.square)} poteva ${lo}`;
      }
      case 'leftUndefended':
        return `: spostando ${itPiece(p.mover.type, 'mine')} hai lasciato senza difesa ${itPiece(p.victim.type, 'mine', 'il', p.victim.square)}, e ${itPiece(p.attacker.type, 'opp', 'il', p.attacker.square)} poteva prender${IT_FEM[p.victim.type] ? 'la' : 'lo'}`;
      case 'ignoredThreat':
        return `: non hai visto che ${itPiece(p.attacker.type, 'opp', 'il', p.attacker.square)} minacciava ${itPiece(p.victim.type, 'mine', 'il', p.victim.square)}`;
      case 'allowedCapture':
        return `: permettevi all'avversario di prendere ${itPiece(p.victim.type, 'mine', 'il', p.victim.square)} ${itPiece(p.attacker.type, null, 'con')}`;
      case 'fork':
        return `: l'avversario poteva rispondere con una forchetta, ${itPiece(p.attacker.type, null, 'con')} in ${squareToCity(p.attacker.square)} che attaccava insieme ${itTargets(p.targets)}`;
      case 'missedCapture':
        return `: potevi prendere ${itPiece(p.victim.type, 'opp', 'il', p.victim.square)} ${itPiece(p.by.type, null, 'con')}${material >= VALUES[p.victim.type] - 0.5 ? ', gratis' : ''}`;
      case 'missedFork':
        return `: avevi una forchetta, ${itPiece(p.fork.move.piece, null, 'con')} in ${squareToCity(p.fork.move.to)} che attaccava insieme ${itTargetsOpp(p.fork.targets)}`;
      default:
        return '';
    }
  },
  generic(entry) {
    if (entry.winBefore >= 60 && entry.winAfter <= 40) return ': la tua posizione da migliore è diventata peggiore';
    if (entry.winBefore >= 40 && entry.winAfter < 25) return ': la posizione è diventata difficile';
    if (entry.winAfter > 75) return ': la posizione restava buona, ma c\'era di meglio';
    return ": c'era una mossa più forte";
  },
  materialLost: (m, victim) => `In tutto perdevi ${itMaterial(m, victim)}.`,
  better: (move, reason) => `Era meglio ${itMove(move, 'inf', 'mine')}${reason ? `, ${reason}` : ''}.`,
  reason(c, bestMove) {
    switch (c.type) {
      case 'mates': return 'che dava scacco matto';
      case 'mateAttack': return `che portava allo scacco matto ${itMate(c.n)}`;
      case 'saves': return `per mettere in salvo ${itPiece(c.piece.type, 'mine')}`;
      case 'defends': return `che difendeva ${itPiece(c.piece.type, 'mine', 'il', c.piece.square)}`;
      case 'blocks': return `che metteva al riparo ${itPiece(c.piece.type, 'mine', 'il', c.piece.square)}`;
      case 'stopsMate': return 'che evitava lo scacco matto';
      case 'captures': return bestMove && bestMove.captured ? 'e guadagnare materiale' : null;
      case 'forks': return `che attaccava insieme ${itTargetsOpp(c.targets)}`;
      case 'checks': return 'con scacco';
      default: return null;
    }
  },
  good: (n, move, why) => `Alla mossa ${n} ${itMove(move, 'hai', 'mine')}: ottima mossa${why ? `, ${why}` : ", l'unica davvero buona in quella posizione"}.`,
  goodWhy(g) {
    if (!g) return null;
    switch (g.type) {
      case 'mates': return 'scacco matto';
      case 'mateAttack': return `che avviava uno scacco matto ${itMate(g.n)}`;
      case 'forks': return `una forchetta che attaccava insieme ${itTargetsOpp(g.targets)}`;
      case 'captures': return `${itPiece(g.victim.type, 'opp')} ${IT_FEM[g.victim.type] ? 'era rimasta' : 'era rimasto'} senza difesa`;
      case 'saves': return `che metteva in salvo ${itPiece(g.piece.type, 'mine')}, ed era l'unica`;
      default: return null;
    }
  },
  plain: (n, move, judgement) => `Mossa ${n}: ${itMove(move, 'hai', 'mine')}. ${judgement}`,
  judgement(e) {
    if (e.isBest) return 'La mossa migliore.';
    if (e.loss < 2) return 'Ottima.';
    if (e.loss < 5) return 'Buona.';
    return 'Accettabile.';
  },

  // --- Scacchistico ---
  sAccuracy: (me, opp) => `Precisione ${me} (avversario ${opp}).`,
  sCounts: (n, list) => `${n} mosse${list ? `: ${list}` : ', nessun errore'}.`,
  sDecisive: (label, mine) => `Momento decisivo: ${label} (${mine ? 'tuo errore' : "errore dell'avversario"}).`,
  sOpening: (name, book) => `${name || 'Apertura non classificata'}${book ? `, teoria fino alla mossa ${book}` : ''}.`,
  sPhase: (title, a, b, acc, errs) => `${title} (mosse ${a}-${b}): precisione ${acc}${errs ? `; ${errs.includes(',') ? 'errori alle mosse' : 'errore alla mossa'} ${errs}` : ', nessun errore'}.`,
  sProblem(p, sq) {
    switch (p.type) {
      case 'allowedMate': return `concede il matto ${p.n === 1 ? 'in 1' : `in ${p.n}`}`;
      case 'missedMate': return `c'era matto in ${p.n}`;
      case 'movedIntoAttack': return `${IT_NAME[p.victim.type]} in presa`;
      case 'leftUndefended': return `lascia indifes${IT_FEM[p.victim.type] ? 'a la' : 'o il'} ${IT_NAME[p.victim.type]} ${sq(p.victim.square)}`;
      case 'ignoredThreat': return `non para la minaccia su ${sq(p.victim.square)}`;
      case 'allowedCapture': return `perde ${IT_FEM[p.victim.type] ? 'la' : 'il'} ${IT_NAME[p.victim.type]} ${sq(p.victim.square)}`;
      case 'fork': return `permette la forchetta in ${sq(p.attacker.square)}`;
      case 'missedCapture': return `c'era da prendere ${sq(p.victim.square)}`;
      case 'missedFork': return `c'era la forchetta in ${sq(p.fork.move.to)}`;
      default: return '';
    }
  },
  sMaterial: (m, victim) => `perde ${itMaterial(m, victim)}`,
  sBetter: 'meglio',
  sGood: 'unica mossa buona',
  sGoodWhy(g) {
    if (!g) return '';
    return { mates: 'matto', mateAttack: `matto in ${g.n}`, forks: 'forchetta', captures: 'guadagna materiale', saves: 'salva il pezzo' }[g.type] || '';
  },
  sJudgement(e) {
    if (e.isBest) return 'migliore';
    if (e.loss < 2) return 'ottima';
    if (e.loss < 5) return 'buona';
    return 'accettabile';
  },
};

// ---------------------------------------------------------------- inglese

const EN_NAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
const EN_NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// owner: 'mine' -> "your knight"; 'opp' -> "your opponent's knight";
// 'their' -> "their knight" (soggetto: l'avversario); null -> "the knight".
function enPiece(type, owner, square = null) {
  const name = EN_NAME[type];
  const prefix = { mine: 'your', opp: "your opponent's", their: 'their' }[owner] || 'the';
  const s = `${prefix} ${name}`;
  return square ? `${s} on ${squareToCity(square)}` : s;
}

function enJoin(list) {
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`;
}

// tense: 'you' (past, you), 'they' (past, your opponent), 'inf' (base
// form: "it was better to move...", "your opponent could take...").
function enMove(move, tense, mover) {
  const mine = mover === 'mine';
  const own = mine ? 'mine' : 'their';
  const victimOwner = mine ? 'opp' : 'mine';
  const subj = tense === 'you' ? 'you ' : tense === 'they' ? 'your opponent ' : '';
  const v = (base, past) => `${subj}${tense === 'inf' ? base : past}`;
  if (move.isKingsideCastle && move.isKingsideCastle()) return v('castle kingside', 'castled kingside');
  if (move.isQueensideCastle && move.isQueensideCastle()) return v('castle queenside', 'castled queenside');
  const from = squareToCity(move.from);
  const to = squareToCity(move.to);
  if (move.promotion) {
    if (move.captured) return `${v('take', 'took')} ${enPiece(move.captured, victimOwner, move.to)} with a pawn, promoting it to a ${EN_NAME[move.promotion]}`;
    return `${v('promote', 'promoted')} ${enPiece('p', own)} to a ${EN_NAME[move.promotion]} on ${to}`;
  }
  if (move.captured) {
    const sq = move.isEnPassant && move.isEnPassant() ? `${move.to[0]}${move.from[1]}` : move.to;
    const enp = move.isEnPassant && move.isEnPassant() ? ' en passant' : '';
    return `${v('take', 'took')} ${enPiece(move.captured, victimOwner, sq)} with ${enPiece(move.piece, own)} from ${from}${enp}`;
  }
  if (move.piece === 'p') return `${v('push', 'pushed')} ${enPiece('p', own)} from ${from} to ${to}`;
  return `${v('move', 'moved')} ${enPiece(move.piece, own)} from ${from} to ${to}`;
}

function enMaterial(points, victimType) {
  const n = Math.round(points);
  if (victimType && Math.abs(VALUES[victimType] - points) < (VALUES[victimType] >= 5 ? 1.6 : 0.6) && victimType !== 'k') return `a ${EN_NAME[victimType]}`;
  if (n <= 1) return 'a pawn';
  if (n === 2) return victimType === 'r' ? 'the exchange' : 'two pawns';
  if (n === 3) return 'a piece';
  if (n === 4) return 'a piece and a pawn';
  if (n === 5) return 'a rook';
  return 'a lot of material';
}

function enMate(n) {
  return n === 1 ? 'in one' : `in ${EN_NUM[n] || n}`;
}

const EN = {
  pastMine: (m) => enMove(m, 'you', 'mine'),
  title: { summary: 'Summary', opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame', best: 'Your best moves', worst: 'Your mistakes', allMoves: 'All your moves' },
  head: 'Game analysis.',
  tooShort: 'The game was too short for an analysis.',
  kind: { blunder: 'a blunder', mistake: 'a mistake', inaccuracy: 'an inaccuracy' },
  kindShort: { blunder: 'blunder', mistake: 'mistake', inaccuracy: 'inaccuracy' },
  count: { blunder: ['blunder', 'blunders'], mistake: ['mistake', 'mistakes'], inaccuracy: ['inaccuracy', 'inaccuracies'] },
  join: enJoin,
  verdict(acc) {
    if (acc >= 90) return 'you played very well';
    if (acc >= 80) return 'you played well';
    if (acc >= 65) return 'you played with a few hesitations';
    return 'you had some trouble';
  },
  accuracy: (me, opp) => `Accuracy: you ${me} out of 100, your opponent ${opp} out of 100.`,
  movesPlayed: (n, list) => `You played ${n} moves${list ? `, with ${list}` : ', without mistakes'}.`,
  decisiveMine: (n, kind) => `The game turned on move ${n}, with ${EN.kind[kind]} of yours.`,
  decisiveOpp: (n, move) => `The game turned on move ${n}, when ${enMove(move, 'they', 'opp')}: that was their biggest mistake.`,
  openingName: (name) => `You played the ${name}.`.replace('the the ', 'the '),
  openingUnknown: "The opening isn't one I know: an unusual choice.",
  openingBook: (n) => `You both stayed in known theory until move ${n}.`,
  phaseRange: (title, a, b, acc) => `${title}, ${a === b ? `on move ${a}` : `from move ${a} to ${b}`}: accuracy ${acc} out of 100, ${EN.verdict(acc)}.`,
  phaseErrors: (list, n) => `${n === 1 ? 'The mistake in this phase' : 'Mistakes in this phase'}: ${list}.`,
  phaseErrorItem: (n, kind) => `move ${n}, ${kind}`,
  phaseNoErrors: 'No mistakes in this phase.',
  phaseMissing: { opening: 'The game ended before leaving the opening.', middlegame: 'The game never reached the middlegame.', endgame: 'The game never reached the endgame.' },
  noErrors: 'No mistakes to report: well done!',
  noGood: 'No particularly brilliant moves to point out in this game.',
  moveAt: (n, text) => `On move ${n} ${text}.`,
  wasKind: (kind) => `It was ${kind}`,
  problem(p, material) {
    switch (p.type) {
      case 'allowedMate':
        return p.n === 1
          ? `: your opponent could checkmate you at once with ${enPiece(p.reply.piece, 'their')} on ${squareToCity(p.reply.to)}`
          : `: it gave your opponent a checkmate ${enMate(p.n)}`;
      case 'missedMate':
        return `: you had a checkmate ${enMate(p.n)}`;
      case 'movedIntoAttack':
        return `: ${enPiece(p.victim.type, 'mine')} landed on a square where ${enPiece(p.attacker.type, 'opp', p.attacker.square)} could take it`;
      case 'leftUndefended':
        return `: moving ${enPiece(p.mover.type, 'mine')} left ${enPiece(p.victim.type, 'mine', p.victim.square)} undefended, and ${enPiece(p.attacker.type, 'opp', p.attacker.square)} could take it`;
      case 'ignoredThreat':
        return `: you missed that ${enPiece(p.attacker.type, 'opp', p.attacker.square)} was threatening ${enPiece(p.victim.type, 'mine', p.victim.square)}`;
      case 'allowedCapture':
        return `: it let your opponent take ${enPiece(p.victim.type, 'mine', p.victim.square)} with ${enPiece(p.attacker.type, 'their')}`;
      case 'fork':
        return `: your opponent could answer with a fork, ${enPiece(p.attacker.type, 'their')} on ${squareToCity(p.attacker.square)} attacking ${enJoin(p.targets.map((t) => enPiece(t.type, 'mine', t.square)))} at the same time`;
      case 'missedCapture':
        return `: you could have taken ${enPiece(p.victim.type, 'opp', p.victim.square)} with ${enPiece(p.by.type, 'mine')}${material >= VALUES[p.victim.type] - 0.5 ? ', for free' : ''}`;
      case 'missedFork':
        return `: you had a fork, ${enPiece(p.fork.move.piece, 'mine')} on ${squareToCity(p.fork.move.to)} attacking ${enJoin(p.fork.targets.map((t) => enPiece(t.type, 'opp', t.square)))} at the same time`;
      default:
        return '';
    }
  },
  generic(entry) {
    if (entry.winBefore >= 60 && entry.winAfter <= 40) return ': your better position turned into a worse one';
    if (entry.winBefore >= 40 && entry.winAfter < 25) return ': the position became difficult';
    if (entry.winAfter > 75) return ': your position stayed good, but there was something better';
    return ': there was a stronger move';
  },
  materialLost: (m, victim) => `Overall you were losing ${enMaterial(m, victim)}.`,
  better: (move, reason) => `It was better to ${enMove(move, 'inf', 'mine')}${reason ? `, ${reason}` : ''}.`,
  reason(c, bestMove) {
    switch (c.type) {
      case 'mates': return 'giving checkmate';
      case 'mateAttack': return `leading to checkmate ${enMate(c.n)}`;
      case 'saves': return `to bring ${enPiece(c.piece.type, 'mine')} to safety`;
      case 'defends': return `defending ${enPiece(c.piece.type, 'mine', c.piece.square)}`;
      case 'blocks': return `shielding ${enPiece(c.piece.type, 'mine', c.piece.square)}`;
      case 'stopsMate': return 'stopping the checkmate';
      case 'captures': return bestMove && bestMove.captured ? 'winning material' : null;
      case 'forks': return `attacking ${enJoin(c.targets.map((t) => enPiece(t.type, 'opp', t.square)))} at the same time`;
      case 'checks': return 'with check';
      default: return null;
    }
  },
  good: (n, move, why) => `On move ${n} ${enMove(move, 'you', 'mine')}: excellent${why ? `, ${why}` : ', the only really good move in that position'}.`,
  goodWhy(g) {
    if (!g) return null;
    switch (g.type) {
      case 'mates': return 'checkmate';
      case 'mateAttack': return `starting a checkmate ${enMate(g.n)}`;
      case 'forks': return `a fork attacking ${enJoin(g.targets.map((t) => enPiece(t.type, 'opp', t.square)))} at the same time`;
      case 'captures': return `${enPiece(g.victim.type, 'opp')} had been left hanging`;
      case 'saves': return `saving ${enPiece(g.piece.type, 'mine')}, and the only way to do it`;
      default: return null;
    }
  },
  plain: (n, move, judgement) => `Move ${n}: ${enMove(move, 'you', 'mine')}. ${judgement}`,
  judgement(e) {
    if (e.isBest) return 'The best move.';
    if (e.loss < 2) return 'Excellent.';
    if (e.loss < 5) return 'Good.';
    return 'Playable.';
  },
  sAccuracy: (me, opp) => `Accuracy ${me} (opponent ${opp}).`,
  sCounts: (n, list) => `${n} moves${list ? `: ${list}` : ', no mistakes'}.`,
  sDecisive: (label, mine) => `Turning point: ${label} (${mine ? 'your mistake' : "your opponent's mistake"}).`,
  sOpening: (name, book) => `${name || 'Unclassified opening'}${book ? `, theory until move ${book}` : ''}.`,
  sPhase: (title, a, b, acc, errs) => `${title} (moves ${a}-${b}): accuracy ${acc}${errs ? `; ${errs.includes(',') ? 'mistakes on moves' : 'mistake on move'} ${errs}` : ', no mistakes'}.`,
  sProblem(p, sq) {
    switch (p.type) {
      case 'allowedMate': return `allows mate in ${p.n}`;
      case 'missedMate': return `missed mate in ${p.n}`;
      case 'movedIntoAttack': return `${EN_NAME[p.victim.type]} left en prise`;
      case 'leftUndefended': return `leaves the ${EN_NAME[p.victim.type]} on ${sq(p.victim.square)} undefended`;
      case 'ignoredThreat': return `ignores the threat on ${sq(p.victim.square)}`;
      case 'allowedCapture': return `drops the ${EN_NAME[p.victim.type]} on ${sq(p.victim.square)}`;
      case 'fork': return `allows a fork on ${sq(p.attacker.square)}`;
      case 'missedCapture': return `missed the capture on ${sq(p.victim.square)}`;
      case 'missedFork': return `missed the fork on ${sq(p.fork.move.to)}`;
      default: return '';
    }
  },
  sMaterial: (m, victim) => `loses ${enMaterial(m, victim)}`,
  sBetter: 'better',
  sGood: 'only good move',
  sGoodWhy(g) {
    if (!g) return '';
    return { mates: 'mate', mateAttack: `mate in ${g.n}`, forks: 'fork', captures: 'wins material', saves: 'saves the piece' }[g.type] || '';
  },
  sJudgement(e) {
    if (e.isBest) return 'best';
    if (e.loss < 2) return 'excellent';
    if (e.loss < 5) return 'good';
    return 'playable';
  },
};

// ---------------------------------------------------------------- spagnolo

const ES_NAME = { k: 'rey', q: 'dama', r: 'torre', b: 'alfil', n: 'caballo', p: 'peón' };
const ES_FEM = { q: true, r: true };
const ES_NUM = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

// owner: 'mine' -> "tu caballo"; 'opp' -> "el caballo rival"; null -> "el
// caballo". form: 'el' | 'del' | 'al' | 'con'.
function esPiece(type, owner, form = 'el', square = null) {
  const name = ES_NAME[type];
  const f = ES_FEM[type];
  const prep = { el: '', del: 'de ', al: 'a ', con: 'con ' }[form];
  let s;
  if (owner === 'mine') s = `${prep}tu ${name}`;
  else {
    const art = f ? 'la' : 'el';
    const head = form === 'del' && !f ? 'del' : form === 'al' && !f ? 'al' : `${prep}${art}`;
    s = `${head} ${name}${owner === 'opp' ? ' rival' : ''}`;
  }
  return square ? `${s} en ${squareToCity(square)}` : s;
}

function esJoin(list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
}

// tense: 'tu' (pretérito, tú), 'el' (pretérito, el rival), 'inf'.
function esMove(move, tense, mover) {
  const victimOwner = mover === 'mine' ? 'opp' : 'mine';
  const v = (inf, tu, el) => (tense === 'inf' ? inf : tense === 'tu' ? tu : el);
  if (move.isKingsideCastle && move.isKingsideCastle()) return v('enrocar corto', 'enrocaste corto', 'enrocó corto');
  if (move.isQueensideCastle && move.isQueensideCastle()) return v('enrocar largo', 'enrocaste largo', 'enrocó largo');
  const from = squareToCity(move.from);
  const to = squareToCity(move.to);
  if (move.promotion) {
    if (move.captured) return `${v('tomar', 'tomaste', 'tomó')} ${esPiece(move.captured, victimOwner, 'el', move.to)} con el peón, coronando ${move.promotion === 'q' ? 'dama' : ES_NAME[move.promotion]}`;
    return `${v('coronar', 'coronaste', 'coronó')} el peón a ${ES_NAME[move.promotion]} en ${to}`;
  }
  if (move.captured) {
    const ep = move.isEnPassant && move.isEnPassant();
    const sq = ep ? `${move.to[0]}${move.from[1]}` : move.to;
    return `${v('tomar', 'tomaste', 'tomó')} ${esPiece(move.captured, victimOwner, 'el', sq)} ${esPiece(move.piece, null, 'con')} de ${from}${ep ? ' (al paso)' : ''}`;
  }
  if (move.piece === 'p') return `${v('avanzar', 'avanzaste', 'avanzó')} el peón de ${from} a ${to}`;
  return `${v('mover', 'moviste', 'movió')} ${esPiece(move.piece, null)} de ${from} a ${to}`;
}

function esMaterial(points, victimType) {
  const n = Math.round(points);
  if (victimType && Math.abs(VALUES[victimType] - points) < (VALUES[victimType] >= 5 ? 1.6 : 0.6) && victimType !== 'k') return `${ES_FEM[victimType] ? 'una' : 'un'} ${ES_NAME[victimType]}`;
  if (n <= 1) return 'un peón';
  if (n === 2) return victimType === 'r' ? 'la calidad' : 'dos peones';
  if (n === 3) return 'una pieza';
  if (n === 4) return 'una pieza y un peón';
  if (n === 5) return 'una torre';
  return 'mucho material';
}

function esMate(n) {
  return n === 1 ? 'en una jugada' : `en ${ES_NUM[n] || n} jugadas`;
}

const esT = (targets, owner) => esJoin(targets.map((t) => esPiece(t.type, owner, 'el', t.square)));

const ES = {
  pastMine: (m) => esMove(m, 'tu', 'mine'),
  title: { summary: 'Resumen', opening: 'Apertura', middlegame: 'Medio juego', endgame: 'Final', best: 'Tus mejores jugadas', worst: 'Tus errores', allMoves: 'Todas tus jugadas' },
  head: 'Análisis de la partida.',
  tooShort: 'La partida fue demasiado corta para un análisis.',
  kind: { blunder: 'un error grave', mistake: 'un error', inaccuracy: 'una imprecisión' },
  kindShort: { blunder: 'error grave', mistake: 'error', inaccuracy: 'imprecisión' },
  count: { blunder: ['error grave', 'errores graves'], mistake: ['error', 'errores'], inaccuracy: ['imprecisión', 'imprecisiones'] },
  join: esJoin,
  verdict(acc) {
    if (acc >= 90) return 'jugaste muy bien';
    if (acc >= 80) return 'jugaste bien';
    if (acc >= 65) return 'jugaste con algunas dudas';
    return 'tuviste algunas dificultades';
  },
  accuracy: (me, opp) => `Precisión: tú ${me} sobre 100, tu rival ${opp} sobre 100.`,
  movesPlayed: (n, list) => `Hiciste ${n} jugadas${list ? `, con ${list}` : ', sin errores'}.`,
  decisiveMine: (n, kind) => `La partida cambió en la jugada ${n}, con ${{ blunder: 'un error grave tuyo', mistake: 'un error tuyo', inaccuracy: 'una imprecisión tuya' }[kind]}.`,
  decisiveOpp: (n, move) => `La partida cambió en la jugada ${n}, cuando tu rival ${esMove(move, 'el', 'opp')}: fue su error más grave.`,
  openingName: (name) => `Jugasteis: ${name}.`,
  openingUnknown: 'La apertura no está entre las que conozco: una elección poco común.',
  openingBook: (n) => `Seguisteis la teoría hasta la jugada ${n}.`,
  phaseRange: (title, a, b, acc) => `${title}, ${a === b ? `en la jugada ${a}` : `de la jugada ${a} a la ${b}`}: precisión ${acc} sobre 100, ${ES.verdict(acc)}.`,
  phaseErrors: (list, n) => `${n === 1 ? 'El error de esta fase' : 'Los errores de esta fase'}: ${list}.`,
  phaseErrorItem: (n, kind) => `jugada ${n}, ${kind}`,
  phaseNoErrors: 'En esta fase no cometiste errores.',
  phaseMissing: { opening: 'La partida terminó antes de salir de la apertura.', middlegame: 'La partida no llegó al medio juego.', endgame: 'La partida no llegó al final.' },
  noErrors: 'Ningún error que señalar: ¡enhorabuena!',
  noGood: 'En esta partida no hay jugadas especialmente brillantes que señalar.',
  moveAt: (n, text) => `En la jugada ${n} ${text}.`,
  wasKind: (kind) => `Fue ${kind}`,
  problem(p, material) {
    switch (p.type) {
      case 'allowedMate':
        return p.n === 1
          ? `: tu rival podía darte jaque mate enseguida, ${esPiece(p.reply.piece, null, 'con')} en ${squareToCity(p.reply.to)}`
          : `: así tu rival tenía un jaque mate ${esMate(p.n)}`;
      case 'missedMate':
        return `: tenías un jaque mate ${esMate(p.n)}`;
      case 'movedIntoAttack':
        return `: ${esPiece(p.victim.type, 'mine')} quedó en una casilla donde ${esPiece(p.attacker.type, 'opp', 'el', p.attacker.square)} podía tomar${ES_FEM[p.victim.type] ? 'la' : 'lo'}`;
      case 'leftUndefended':
        return `: al mover ${esPiece(p.mover.type, 'mine')} dejaste sin defensa ${esPiece(p.victim.type, 'mine', 'el', p.victim.square)}, y ${esPiece(p.attacker.type, 'opp', 'el', p.attacker.square)} podía tomar${ES_FEM[p.victim.type] ? 'la' : 'lo'}`;
      case 'ignoredThreat':
        return `: no viste que ${esPiece(p.attacker.type, 'opp', 'el', p.attacker.square)} amenazaba ${esPiece(p.victim.type, 'mine', 'el', p.victim.square)}`;
      case 'allowedCapture':
        return `: permitías a tu rival tomar ${esPiece(p.victim.type, 'mine', 'el', p.victim.square)} ${esPiece(p.attacker.type, null, 'con')}`;
      case 'fork':
        return `: tu rival podía responder con una horquilla, ${esPiece(p.attacker.type, null, 'con')} en ${squareToCity(p.attacker.square)} atacando a la vez ${esT(p.targets, 'mine')}`;
      case 'missedCapture':
        return `: podías tomar ${esPiece(p.victim.type, 'opp', 'el', p.victim.square)} ${esPiece(p.by.type, 'mine', 'con')}${material >= VALUES[p.victim.type] - 0.5 ? ', gratis' : ''}`;
      case 'missedFork':
        return `: tenías una horquilla, ${esPiece(p.fork.move.piece, null, 'con')} en ${squareToCity(p.fork.move.to)} atacando a la vez ${esT(p.fork.targets, 'opp')}`;
      default:
        return '';
    }
  },
  generic(entry) {
    if (entry.winBefore >= 60 && entry.winAfter <= 40) return ': tu posición pasó de mejor a peor';
    if (entry.winBefore >= 40 && entry.winAfter < 25) return ': la posición se volvió difícil';
    if (entry.winAfter > 75) return ': la posición seguía siendo buena, pero había algo mejor';
    return ': había una jugada más fuerte';
  },
  materialLost: (m, victim) => `En total perdías ${esMaterial(m, victim)}.`,
  better: (move, reason) => `Era mejor ${esMove(move, 'inf', 'mine')}${reason ? `, ${reason}` : ''}.`,
  reason(c, bestMove) {
    switch (c.type) {
      case 'mates': return 'que daba jaque mate';
      case 'mateAttack': return `que llevaba al jaque mate ${esMate(c.n)}`;
      case 'saves': return `para poner a salvo ${esPiece(c.piece.type, 'mine')}`;
      case 'defends': return `que defendía ${esPiece(c.piece.type, 'mine', 'el', c.piece.square)}`;
      case 'blocks': return `que protegía ${esPiece(c.piece.type, 'mine', 'el', c.piece.square)}`;
      case 'stopsMate': return 'que evitaba el jaque mate';
      case 'captures': return bestMove && bestMove.captured ? 'y ganar material' : null;
      case 'forks': return `que atacaba a la vez ${esT(c.targets, 'opp')}`;
      case 'checks': return 'con jaque';
      default: return null;
    }
  },
  good: (n, move, why) => `En la jugada ${n} ${esMove(move, 'tu', 'mine')}: excelente jugada${why ? `, ${why}` : ', la única realmente buena en esa posición'}.`,
  goodWhy(g) {
    if (!g) return null;
    switch (g.type) {
      case 'mates': return 'jaque mate';
      case 'mateAttack': return `que iniciaba un jaque mate ${esMate(g.n)}`;
      case 'forks': return `una horquilla que atacaba a la vez ${esT(g.targets, 'opp')}`;
      case 'captures': return `${esPiece(g.victim.type, 'opp')} se había quedado sin defensa`;
      case 'saves': return `que ponía a salvo ${esPiece(g.piece.type, 'mine')}, y era la única`;
      default: return null;
    }
  },
  plain: (n, move, judgement) => `Jugada ${n}: ${esMove(move, 'tu', 'mine')}. ${judgement}`,
  judgement(e) {
    if (e.isBest) return 'La mejor jugada.';
    if (e.loss < 2) return 'Excelente.';
    if (e.loss < 5) return 'Buena.';
    return 'Aceptable.';
  },
  sAccuracy: (me, opp) => `Precisión ${me} (rival ${opp}).`,
  sCounts: (n, list) => `${n} jugadas${list ? `: ${list}` : ', ningún error'}.`,
  sDecisive: (label, mine) => `Momento decisivo: ${label} (${mine ? 'error tuyo' : 'error del rival'}).`,
  sOpening: (name, book) => `${name || 'Apertura no clasificada'}${book ? `, teoría hasta la jugada ${book}` : ''}.`,
  sPhase: (title, a, b, acc, errs) => `${title} (jugadas ${a}-${b}): precisión ${acc}${errs ? `; ${errs.includes(',') ? 'errores en las jugadas' : 'error en la jugada'} ${errs}` : ', ningún error'}.`,
  sProblem(p, sq) {
    switch (p.type) {
      case 'allowedMate': return `permite mate en ${p.n}`;
      case 'missedMate': return `había mate en ${p.n}`;
      case 'movedIntoAttack': return `${ES_NAME[p.victim.type]} colgad${ES_FEM[p.victim.type] ? 'a' : 'o'}`;
      case 'leftUndefended': return `deja sin defensa ${ES_FEM[p.victim.type] ? 'la' : 'el'} ${ES_NAME[p.victim.type]} de ${sq(p.victim.square)}`;
      case 'ignoredThreat': return `no para la amenaza sobre ${sq(p.victim.square)}`;
      case 'allowedCapture': return `pierde ${ES_FEM[p.victim.type] ? 'la' : 'el'} ${ES_NAME[p.victim.type]} de ${sq(p.victim.square)}`;
      case 'fork': return `permite la horquilla en ${sq(p.attacker.square)}`;
      case 'missedCapture': return `se podía tomar en ${sq(p.victim.square)}`;
      case 'missedFork': return `había horquilla en ${sq(p.fork.move.to)}`;
      default: return '';
    }
  },
  sMaterial: (m, victim) => `pierde ${esMaterial(m, victim)}`,
  sBetter: 'mejor',
  sGood: 'única jugada buena',
  sGoodWhy(g) {
    if (!g) return '';
    return { mates: 'mate', mateAttack: `mate en ${g.n}`, forks: 'horquilla', captures: 'gana material', saves: 'salva la pieza' }[g.type] || '';
  },
  sJudgement(e) {
    if (e.isBest) return 'la mejor';
    if (e.loss < 2) return 'excelente';
    if (e.loss < 5) return 'buena';
    return 'aceptable';
  },
};

// ---------------------------------------------------------------- francese

const FR_NAME = { k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' };
const FR_FEM = { q: true, r: true };
const FR_NUM = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];

// "de" + case, avec élision : "d'Anna 1", "d'Eva 2", "d'Hector 3".
function frDe(square) {
  const city = squareToCity(square);
  return /^[aeiouhéè]/i.test(city) ? `d'${city}` : `de ${city}`;
}

// owner: 'mine' -> "votre cavalier"; 'opp' -> "le cavalier adverse";
// null -> "le cavalier". form: 'le' | 'du' | 'au' | 'avec'.
function frPiece(type, owner, form = 'le', square = null) {
  const name = FR_NAME[type];
  const f = FR_FEM[type];
  let s;
  if (owner === 'mine') s = `${{ le: '', du: 'de ', au: 'à ', avec: 'avec ' }[form]}votre ${name}`;
  else {
    const art = { le: f ? 'la' : 'le', du: f ? 'de la' : 'du', au: f ? 'à la' : 'au', avec: f ? 'avec la' : 'avec le' }[form];
    s = `${art} ${name}${owner === 'opp' ? ' adverse' : ''}`;
  }
  return square ? `${s} en ${squareToCity(square)}` : s;
}

function frJoin(list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`;
}

// tense: 'vous' (passé composé, vous), 'il' (votre adversaire), 'inf'.
function frMove(move, tense, mover) {
  const victimOwner = mover === 'mine' ? 'opp' : 'mine';
  const v = (inf, pp) => (tense === 'inf' ? inf : tense === 'vous' ? `vous avez ${pp}` : `a ${pp}`);
  if (move.isKingsideCastle && move.isKingsideCastle()) return v('faire le petit roque', 'fait le petit roque');
  if (move.isQueensideCastle && move.isQueensideCastle()) return v('faire le grand roque', 'fait le grand roque');
  const to = squareToCity(move.to);
  if (move.promotion) {
    if (move.captured) return `${v('prendre', 'pris')} ${frPiece(move.captured, victimOwner, 'le', move.to)} avec le pion, promu en ${FR_NAME[move.promotion]}`;
    return `${v('promouvoir', 'promu')} le pion en ${FR_NAME[move.promotion]} en ${to}`;
  }
  if (move.captured) {
    const ep = move.isEnPassant && move.isEnPassant();
    const sq = ep ? `${move.to[0]}${move.from[1]}` : move.to;
    return `${v('prendre', 'pris')} ${frPiece(move.captured, victimOwner, 'le', sq)} ${frPiece(move.piece, null, 'avec')} ${frDe(move.from)}${ep ? ' (en passant)' : ''}`;
  }
  if (move.piece === 'p') return `${v('pousser', 'poussé')} le pion ${frDe(move.from)} en ${to}`;
  return `${v('déplacer', 'déplacé')} ${frPiece(move.piece, null)} ${frDe(move.from)} en ${to}`;
}

function frMaterial(points, victimType) {
  const n = Math.round(points);
  if (victimType && Math.abs(VALUES[victimType] - points) < (VALUES[victimType] >= 5 ? 1.6 : 0.6) && victimType !== 'k') return `${FR_FEM[victimType] ? 'une' : 'un'} ${FR_NAME[victimType]}`;
  if (n <= 1) return 'un pion';
  if (n === 2) return victimType === 'r' ? "la qualité" : 'deux pions';
  if (n === 3) return 'une pièce';
  if (n === 4) return 'une pièce et un pion';
  if (n === 5) return 'une tour';
  return 'beaucoup de matériel';
}

function frMate(n) {
  return n === 1 ? 'en un coup' : `en ${FR_NUM[n] || n} coups`;
}

const frT = (targets, owner) => frJoin(targets.map((t) => frPiece(t.type, owner, 'le', t.square)));

const FR = {
  pastMine: (m) => frMove(m, 'vous', 'mine'),
  title: { summary: 'Résumé', opening: 'Ouverture', middlegame: 'Milieu de partie', endgame: 'Finale', best: 'Vos meilleurs coups', worst: 'Vos erreurs', allMoves: 'Tous vos coups' },
  head: 'Analyse de la partie.',
  tooShort: 'La partie était trop courte pour une analyse.',
  kind: { blunder: 'une gaffe', mistake: 'une erreur', inaccuracy: 'une imprécision' },
  kindShort: { blunder: 'gaffe', mistake: 'erreur', inaccuracy: 'imprécision' },
  count: { blunder: ['gaffe', 'gaffes'], mistake: ['erreur', 'erreurs'], inaccuracy: ['imprécision', 'imprécisions'] },
  join: frJoin,
  verdict(acc) {
    if (acc >= 90) return 'vous avez très bien joué';
    if (acc >= 80) return 'vous avez bien joué';
    if (acc >= 65) return 'vous avez joué avec quelques hésitations';
    return 'vous avez eu quelques difficultés';
  },
  accuracy: (me, opp) => `Précision : vous ${me} sur 100, votre adversaire ${opp} sur 100.`,
  movesPlayed: (n, list) => `Vous avez joué ${n} coups${list ? `, avec ${list}` : ', sans erreur'}.`,
  decisiveMine: (n, kind) => `La partie a basculé au coup ${n}, sur ${{ blunder: 'une de vos gaffes', mistake: 'une de vos erreurs', inaccuracy: 'une de vos imprécisions' }[kind]}.`,
  decisiveOpp: (n, move) => `La partie a basculé au coup ${n}, quand votre adversaire ${frMove(move, 'il', 'opp')} : ce fut sa plus grosse erreur.`,
  openingName: (name) => `Ouverture jouée : ${name}.`,
  openingUnknown: "Cette ouverture ne fait pas partie de celles que je connais : un choix peu courant.",
  openingBook: (n) => `Vous êtes restés dans la théorie jusqu'au coup ${n}.`,
  phaseRange: (title, a, b, acc) => `${title}, ${a === b ? `au coup ${a}` : `du coup ${a} au coup ${b}`} : précision ${acc} sur 100, ${FR.verdict(acc)}.`,
  phaseErrors: (list, n) => `${n === 1 ? "L'erreur de cette phase" : 'Les erreurs de cette phase'} : ${list}.`,
  phaseErrorItem: (n, kind) => `coup ${n}, ${kind}`,
  phaseNoErrors: "Aucune erreur dans cette phase.",
  phaseMissing: { opening: "La partie s'est terminée avant de sortir de l'ouverture.", middlegame: "La partie n'est pas arrivée au milieu de partie.", endgame: "La partie n'est pas arrivée en finale." },
  noErrors: 'Aucune erreur à signaler : félicitations !',
  noGood: 'Pas de coup particulièrement brillant à signaler dans cette partie.',
  moveAt: (n, text) => `Au coup ${n}, ${text}.`,
  wasKind: (kind) => `C'était ${kind}`,
  problem(p, material) {
    switch (p.type) {
      case 'allowedMate':
        return p.n === 1
          ? ` : votre adversaire pouvait vous mater tout de suite, ${frPiece(p.reply.piece, null, 'avec')} en ${squareToCity(p.reply.to)}`
          : ` : votre adversaire avait ainsi un mat ${frMate(p.n)}`;
      case 'missedMate':
        return ` : vous aviez un mat ${frMate(p.n)}`;
      case 'movedIntoAttack':
        return ` : ${frPiece(p.victim.type, 'mine')} s'est retrouvé${FR_FEM[p.victim.type] ? 'e' : ''} sur une case où ${frPiece(p.attacker.type, 'opp', 'le', p.attacker.square)} pouvait ${FR_FEM[p.victim.type] ? 'la' : 'le'} prendre`;
      case 'leftUndefended':
        return ` : en déplaçant ${frPiece(p.mover.type, 'mine')}, vous avez laissé sans défense ${frPiece(p.victim.type, 'mine', 'le', p.victim.square)}, et ${frPiece(p.attacker.type, 'opp', 'le', p.attacker.square)} pouvait ${FR_FEM[p.victim.type] ? 'la' : 'le'} prendre`;
      case 'ignoredThreat':
        return ` : vous n'avez pas vu que ${frPiece(p.attacker.type, 'opp', 'le', p.attacker.square)} menaçait ${frPiece(p.victim.type, 'mine', 'le', p.victim.square)}`;
      case 'allowedCapture':
        return ` : vous permettiez à votre adversaire de prendre ${frPiece(p.victim.type, 'mine', 'le', p.victim.square)} ${frPiece(p.attacker.type, null, 'avec')}`;
      case 'fork':
        return ` : votre adversaire pouvait répondre par une fourchette, ${frPiece(p.attacker.type, null, 'avec')} en ${squareToCity(p.attacker.square)} qui attaquait à la fois ${frT(p.targets, 'mine')}`;
      case 'missedCapture':
        return ` : vous pouviez prendre ${frPiece(p.victim.type, 'opp', 'le', p.victim.square)} ${frPiece(p.by.type, 'mine', 'avec')}${material >= VALUES[p.victim.type] - 0.5 ? ', gratuitement' : ''}`;
      case 'missedFork':
        return ` : vous aviez une fourchette, ${frPiece(p.fork.move.piece, null, 'avec')} en ${squareToCity(p.fork.move.to)} qui attaquait à la fois ${frT(p.fork.targets, 'opp')}`;
      default:
        return '';
    }
  },
  generic(entry) {
    if (entry.winBefore >= 60 && entry.winAfter <= 40) return ' : votre meilleure position est devenue moins bonne';
    if (entry.winBefore >= 40 && entry.winAfter < 25) return ' : la position est devenue difficile';
    if (entry.winAfter > 75) return " : la position restait bonne, mais il y avait mieux";
    return ' : il y avait un coup plus fort';
  },
  materialLost: (m, victim) => `Au total, vous perdiez ${frMaterial(m, victim)}.`,
  better: (move, reason) => `Il valait mieux ${frMove(move, 'inf', 'mine')}${reason ? `, ${reason}` : ''}.`,
  reason(c, bestMove) {
    switch (c.type) {
      case 'mates': return 'qui donnait mat';
      case 'mateAttack': return `qui menait au mat ${frMate(c.n)}`;
      case 'saves': return `pour mettre à l'abri ${frPiece(c.piece.type, 'mine')}`;
      case 'defends': return `qui défendait ${frPiece(c.piece.type, 'mine', 'le', c.piece.square)}`;
      case 'blocks': return `qui protégeait ${frPiece(c.piece.type, 'mine', 'le', c.piece.square)}`;
      case 'stopsMate': return 'qui évitait le mat';
      case 'captures': return bestMove && bestMove.captured ? 'et gagner du matériel' : null;
      case 'forks': return `qui attaquait à la fois ${frT(c.targets, 'opp')}`;
      case 'checks': return 'avec échec';
      default: return null;
    }
  },
  good: (n, move, why) => `Au coup ${n}, ${frMove(move, 'vous', 'mine')} : excellent coup${why ? `, ${why}` : ', le seul vraiment bon dans cette position'}.`,
  goodWhy(g) {
    if (!g) return null;
    switch (g.type) {
      case 'mates': return 'échec et mat';
      case 'mateAttack': return `qui lançait un mat ${frMate(g.n)}`;
      case 'forks': return `une fourchette qui attaquait à la fois ${frT(g.targets, 'opp')}`;
      case 'captures': return `${frPiece(g.victim.type, 'opp')} était resté${FR_FEM[g.victim.type] ? 'e' : ''} sans défense`;
      case 'saves': return `qui mettait à l'abri ${frPiece(g.piece.type, 'mine')}, et c'était le seul`;
      default: return null;
    }
  },
  plain: (n, move, judgement) => `Coup ${n} : ${frMove(move, 'vous', 'mine')}. ${judgement}`,
  judgement(e) {
    if (e.isBest) return 'Le meilleur coup.';
    if (e.loss < 2) return 'Excellent.';
    if (e.loss < 5) return 'Bon.';
    return 'Jouable.';
  },
  sAccuracy: (me, opp) => `Précision ${me} (adversaire ${opp}).`,
  sCounts: (n, list) => `${n} coups${list ? ` : ${list}` : ', aucune erreur'}.`,
  sDecisive: (label, mine) => `Moment décisif : ${label} (${mine ? 'votre erreur' : 'erreur de votre adversaire'}).`,
  sOpening: (name, book) => `${name || 'Ouverture non classée'}${book ? `, théorie jusqu'au coup ${book}` : ''}.`,
  sPhase: (title, a, b, acc, errs) => `${title} (coups ${a}-${b}) : précision ${acc}${errs ? ` ; ${errs.includes(',') ? 'erreurs aux coups' : 'erreur au coup'} ${errs}` : ', aucune erreur'}.`,
  sProblem(p, sq) {
    switch (p.type) {
      case 'allowedMate': return `permet le mat en ${p.n}`;
      case 'missedMate': return `il y avait mat en ${p.n}`;
      case 'movedIntoAttack': return `${FR_NAME[p.victim.type]} en prise`;
      case 'leftUndefended': return `laisse ${FR_FEM[p.victim.type] ? 'la' : 'le'} ${FR_NAME[p.victim.type]} ${sq(p.victim.square)} sans défense`;
      case 'ignoredThreat': return `ne pare pas la menace sur ${sq(p.victim.square)}`;
      case 'allowedCapture': return `perd ${FR_FEM[p.victim.type] ? 'la' : 'le'} ${FR_NAME[p.victim.type]} ${sq(p.victim.square)}`;
      case 'fork': return `permet la fourchette en ${sq(p.attacker.square)}`;
      case 'missedCapture': return `il y avait une prise en ${sq(p.victim.square)}`;
      case 'missedFork': return `il y avait une fourchette en ${sq(p.fork.move.to)}`;
      default: return '';
    }
  },
  sMaterial: (m, victim) => `perd ${frMaterial(m, victim)}`,
  sBetter: 'mieux',
  sGood: 'seul bon coup',
  sGoodWhy(g) {
    if (!g) return '';
    return { mates: 'mat', mateAttack: `mat en ${g.n}`, forks: 'fourchette', captures: 'gagne du matériel', saves: 'sauve la pièce' }[g.type] || '';
  },
  sJudgement(e) {
    if (e.isBest) return 'le meilleur';
    if (e.loss < 2) return 'excellent';
    if (e.loss < 5) return 'bon';
    return 'jouable';
  },
};

function P() {
  return { en: EN, es: ES, fr: FR }[getLanguage()] || IT;
}

// ---------------------------------------------------------------- sezioni

// Casella nella notazione, pronunciabile: in italiano la colonna h da sola
// viene letta come "ore", quindi "Hotel 5".
function nsq(square) {
  if (getLanguage() === 'it' && square[0] === 'h') return `Hotel ${square[1]}`;
  return square;
}

// "13. C f3" oppure "13... C f6" (mossa del nero).
function notation(entry) {
  return `${entry.moveNumber}${entry.color === 'w' ? '.' : '...'} ${moveToCompactText(entry.move)}`;
}

function countList(w, counts) {
  return w.join(
    ['blunder', 'mistake', 'inaccuracy']
      .filter((k) => counts[k] > 0)
      .map((k) => `${counts[k]} ${w.count[k][counts[k] === 1 ? 0 : 1]}`)
  );
}

// Frasi di un errore. Ritorna [{ text, ply, highlights }].
function mistakeSentences(w, e, language) {
  const x = e.explain || {};
  const ply = e.ply + 1; // la scacchiera mostra la posizione DOPO la mossa sbagliata
  const highlights = x.highlights || { wrong: [e.move.from, e.move.to], exploit: [], danger: [], best: [] };
  const victim = x.problem && x.problem.victim ? x.problem.victim.type : null;
  const mateProblem = x.problem && (x.problem.type === 'allowedMate' || x.problem.type === 'missedMate');

  if (language === 'scacchistico') {
    const bits = [];
    if (x.problem) bits.push(w.sProblem(x.problem, nsq));
    if (x.material >= 1 && !mateProblem && !(x.problem && x.problem.type === 'missedCapture')) bits.push(w.sMaterial(x.material, victim));
    const better = x.bestMove ? ` (${w.sBetter} ${moveToCompactText(x.bestMove)})` : '';
    const text = `${notation(e)}, ${w.kindShort[e.kind]}${better}${bits.length ? `${w === FR ? ' : ' : ': '}${bits.join(', ')}` : ''}.`;
    return [{ text, ply, highlights }];
  }

  const out = [];
  out.push({ text: w.moveAt(e.moveNumber, w.pastMine(e.move)), ply, highlights });
  const clause = x.problem ? w.problem(x.problem, x.material) : w.generic(e);
  out.push({ text: `${w.wasKind(w.kind[e.kind])}${clause}.`, ply, highlights });
  const said = x.problem && x.problem.type === 'missedCapture';
  if (x.material >= 1.5 && !mateProblem && !said) out.push({ text: w.materialLost(x.material, victim), ply, highlights });
  // "Potevi prendere l'alfiere" e poi "era meglio prendere l'alfiere"
  // direbbero due volte la stessa cosa.
  const sameAsProblem = x.problem && x.problem.type === 'missedCapture' && x.bestMove && x.bestMove.to === x.problem.victim.square;
  if (x.bestMove && !sameAsProblem) {
    const reason = x.correction ? w.reason(x.correction, x.bestMove) : null;
    out.push({ text: w.better(x.bestMove, reason), ply, highlights });
  }
  return out;
}

function goodSentence(w, e, language) {
  const ply = e.ply + 1;
  const highlights = { wrong: [], exploit: [], danger: [], best: [e.move.from, e.move.to] };
  if (language === 'scacchistico') {
    const why = w.sGoodWhy(e.good);
    return { text: `${notation(e)}, ${w.sGood}${why ? ` (${why})` : ''}.`, ply, highlights };
  }
  return { text: w.good(e.moveNumber, e.move, w.goodWhy(e.good)), ply, highlights };
}

// Errori da raccontare: tutti gli errori e gli errori gravi; le
// imprecisioni solo se in tutto non diventano troppi.
function chosenMistakes(report) {
  const errors = report.moves.filter((e) => e.mine && e.kind);
  const serious = errors.filter((e) => e.kind !== 'inaccuracy');
  const list = errors.length <= 8 ? errors : serious.concat(errors.filter((e) => e.kind === 'inaccuracy').sort((a, b) => b.loss - a.loss).slice(0, Math.max(0, 8 - serious.length)));
  return list.sort((a, b) => a.ply - b.ply);
}

function chosenGoods(report) {
  return report.moves
    .filter((e) => e.mine && e.isBest && e.gap >= 15 && !e.decided && !e.recapture)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 5)
    .sort((a, b) => a.ply - b.ply);
}

// report: risultato di buildReport; outcome: 'win' | 'loss' | 'draw'.
// opts.language: 'esteso' | 'scacchistico'; opts.parts: quali sezioni.
// Ritorna [{ id, title, sentences: [{ text, ply, highlights }] }].
export function buildSections(report, outcome, { language = 'esteso', parts = FULL_PARTS } = {}) {
  const w = P();
  if (!report || report.playerMoves < 3) return [{ id: 'summary', title: w.title.summary, sentences: [{ text: w.tooShort, ply: null }] }];
  const sections = [];
  const add = (id, sentences) => {
    if (parts[id] && sentences.length) sections.push({ id, title: w.title[id], sentences });
  };
  const S = (text, ply = null, highlights = null) => ({ text, ply, highlights });
  const scacch = language === 'scacchistico';

  // Riepilogo
  const summary = [];
  const list = countList(w, report.counts);
  if (scacch) {
    summary.push(S(w.sAccuracy(report.accuracy.player, report.accuracy.opponent)));
    summary.push(S(w.sCounts(report.playerMoves, list)));
    if (report.decisive) summary.push(S(w.sDecisive(notation(report.decisive), report.decisive.mine), report.decisive.ply + 1));
  } else {
    summary.push(S(w.accuracy(report.accuracy.player, report.accuracy.opponent)));
    summary.push(S(w.movesPlayed(report.playerMoves, list)));
    const d = report.decisive;
    if (d && d.mine) summary.push(S(w.decisiveMine(d.moveNumber, d.kind), d.ply + 1));
    else if (d) summary.push(S(w.decisiveOpp(d.moveNumber, d.move), d.ply + 1));
  }
  add('summary', summary);

  // Apertura
  const op = [];
  const ops = report.phases.opening;
  // Il nome si cerca adesso, nella lingua di adesso (l'analisi può essere
  // riletta dopo aver cambiato lingua).
  const openingName = report.fens && report.opening.bookPly >= 0 ? openingNameForFen(report.fens[report.opening.bookPly + 1]) : report.opening.name;
  if (scacch) {
    op.push(S(w.sOpening(openingName, report.opening.bookMove > 1 ? report.opening.bookMove : 0)));
  } else {
    op.push(S(openingName ? w.openingName(openingName) : w.openingUnknown));
    if (report.opening.bookMove > 1) op.push(S(w.openingBook(report.opening.bookMove), report.opening.bookPly + 1));
  }
  op.push(...phaseSentences(w, 'opening', ops, scacch, S));
  add('opening', op);

  add('middlegame', phaseSentences(w, 'middlegame', report.phases.middlegame, scacch, S, true));
  add('endgame', phaseSentences(w, 'endgame', report.phases.endgame, scacch, S, true));

  // Mosse migliori
  const goods = chosenGoods(report);
  add('best', goods.length ? goods.map((e) => goodSentence(w, e, language)) : [S(w.noGood)]);

  // Errori
  const mistakes = chosenMistakes(report);
  add('worst', mistakes.length ? mistakes.flatMap((e) => mistakeSentences(w, e, language)) : [S(w.noErrors)]);

  // Tutte le mosse
  if (parts.allMoves) {
    const all = [];
    report.moves.filter((e) => e.mine && typeof e.loss === 'number').forEach((e) => {
      if (e.kind) all.push(...mistakeSentences(w, e, language));
      else if (scacch) all.push(S(`${notation(e)}, ${w.sJudgement(e)}.`, e.ply + 1, { wrong: [], exploit: [], danger: [], best: [] }));
      else all.push(S(w.plain(e.moveNumber, e.move, w.judgement(e)), e.ply + 1, { wrong: [], exploit: [], danger: [], best: [] }));
    });
    add('allMoves', all);
  }
  return sections;
}

function phaseSentences(w, id, stats, scacch, S, withMissing = false) {
  if (!stats) return withMissing ? [S(w.phaseMissing[id])] : [];
  if (scacch) {
    const short = stats.errors.map((e) => `${e.moveNumber} (${w.kindShort[e.kind]})`).join(', ');
    return [S(w.sPhase(w.title[id], stats.firstMove, stats.lastMove, stats.accuracy, short))];
  }
  const errs = stats.errors.map((e) => w.phaseErrorItem(e.moveNumber, w.kindShort[e.kind]));
  const out = [S(w.phaseRange(w.title[id], stats.firstMove, stats.lastMove, stats.accuracy))];
  out.push(S(errs.length ? w.phaseErrors(errs.join('; '), errs.length) : w.phaseNoErrors));
  return out;
}

// Testo unico. withTitles: true per il file di testo (titoli in righe a
// sé), false per la voce (il titolo diventa una frase: "Apertura.").
export function sectionsToText(sections, { withTitles = false } = {}) {
  if (withTitles) return sections.map((s) => [s.title.toUpperCase(), ...s.sentences.map((x) => x.text)].join('\n')).join('\n\n');
  const head = P().head;
  return [head, ...sections.flatMap((s) => [`${s.title}.`, ...s.sentences.map((x) => x.text)])].join(' ');
}
