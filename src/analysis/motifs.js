// analysis/motifs: il PERCHÉ di una mossa, per l'analisi di fine partita
// (richiesta di Roberto del 23/11/2026: analisi "in lingua", non a codici).
//
// Stockfish dice solo quanto vale una posizione. Qui, guardando le varianti
// che Stockfish ha trovato (la risposta migliore dell'avversario dopo la
// mossa giocata, e la mossa migliore che c'era), si riconoscono i motivi più
// comuni:
//  - matto concesso / matto mancato;
//  - pezzo mosso in una casella dove viene preso;
//  - pezzo lasciato senza difesa (il pezzo mosso lo difendeva);
//  - minaccia non vista (il pezzo era già attaccato prima della mossa);
//  - forchetta (un pezzo che attacca due pezzi insieme);
//  - presa mancata (c'era un pezzo da prendere gratis);
//  - quanto materiale costa l'errore.
// E per la mossa migliore: mette in salvo, difende, prende, forchetta, matto.
//
// Tutto qui è logica pura (chess.js), senza testi: le frasi le scrive
// analysis-text.js nella lingua scelta. Ogni motivo porta con sé le caselle
// da illuminare sulla scacchiera (per gli ipovedenti).
import { Chess } from '../vendor/chess.js';
import { MATE_CP } from '../engine/engine.js';

export const MATE_THRESHOLD = MATE_CP - 1000;
export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const other = (c) => (c === 'w' ? 'b' : 'w');

// Mosse in più del matto: cp = MATE_CP - n.
export function mateIn(cp) {
  return cp >= MATE_THRESHOLD ? Math.max(1, MATE_CP - cp) : 0;
}

export function materialBalance(chess, color) {
  let sum = 0;
  chess.board().flat().forEach((cell) => {
    if (!cell) return;
    sum += cell.color === color ? VALUES[cell.type] : -VALUES[cell.type];
  });
  return sum;
}

// Esegue una mossa UCI ("e2e4", "e7e8q"); null se non è legale.
export function playUci(chess, uci) {
  if (!uci) return null;
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
}

// Mossa UCI come oggetto Move di chess.js (con san, piece, captured...),
// senza toccare la posizione di partenza.
export function uciToMove(fen, uci) {
  return playUci(new Chess(fen), uci);
}

// Bilancio del materiale (dal punto di vista di `color`) seguendo una
// variante: si gioca fino a `maxPlies` semimosse, più una se l'ultima era
// una presa e la successiva la riprende, così uno scambio non viene tagliato
// a metà.
export function balanceAlongLine(fen, line, color, maxPlies = 6) {
  const chess = new Chess(fen);
  let n = 0;
  for (; n < line.length && n < maxPlies; n++) {
    if (!playUci(chess, line[n])) break;
  }
  if (n === maxPlies && n < line.length) {
    const last = chess.history({ verbose: true }).slice(-1)[0];
    const next = line[n];
    if (last && last.captured && next && next.slice(2, 4) === last.to) playUci(chess, next);
  }
  return materialBalance(chess, color);
}

// Pezzi di `victimColor` attaccati dal pezzo in `square` che valgono la
// pena: il re (scacco), un pezzo che vale di più dell'attaccante, o uno
// senza difesa. Due o più = forchetta.
export function forkTargets(chess, square) {
  const attacker = chess.get(square);
  if (!attacker) return [];
  const victimColor = other(attacker.color);
  const targets = [];
  chess.board().flat().forEach((cell) => {
    if (!cell || cell.color !== victimColor) return;
    if (!chess.attackers(cell.square, attacker.color).includes(square)) return;
    const defended = chess.attackers(cell.square, victimColor).length > 0;
    if (cell.type === 'k' || VALUES[cell.type] > VALUES[attacker.type] || (!defended && cell.type !== 'p')) {
      targets.push({ square: cell.square, type: cell.type });
    }
  });
  return targets.sort((a, b) => (b.type === 'k') - (a.type === 'k') || VALUES[b.type] - VALUES[a.type]);
}

function forkAfter(fen, uci) {
  const chess = new Chess(fen);
  const mv = playUci(chess, uci);
  if (!mv) return null;
  const targets = forkTargets(chess, mv.to);
  return targets.length >= 2 ? { move: mv, targets } : null;
}

// Pezzi di `color` (re escluso) che l'avversario può prendere con
// guadagno: attaccati e senza difesa, o attaccati da un pezzo che vale meno.
// Gli attaccanti sono in ordine di valore, il meno prezioso per primo.
export function hangingPieces(chess, color) {
  const opp = other(color);
  const out = [];
  chess.board().flat().forEach((cell) => {
    if (!cell || cell.color !== color || cell.type === 'k') return;
    const attackers = chess.attackers(cell.square, opp).sort((a, b) => VALUES[chess.get(a).type] - VALUES[chess.get(b).type]);
    if (!attackers.length) return;
    const defended = chess.attackers(cell.square, color).length > 0;
    if (!defended || VALUES[chess.get(attackers[0]).type] < VALUES[cell.type]) out.push({ square: cell.square, type: cell.type, attackers });
  });
  return out.sort((a, b) => VALUES[b.type] - VALUES[a.type]);
}

// Motivi di un ERRORE del giocatore.
//   fenBefore: posizione prima della mossa (tocca al giocatore)
//   move: mossa giocata (Move di chess.js)
//   best: { move, cp, pv } la mossa migliore che c'era
//   reply: { move, cp, pv } la risposta migliore dell'avversario dopo la
//          mossa giocata (cp dal punto di vista dell'avversario)
// Ritorna { problem, material, correction, highlights }:
//   problem: il motivo principale (o null), material: punti persi rispetto
//   alla mossa migliore, correction: perché la mossa migliore era meglio.
export function explainMistake({ fenBefore, move, best, reply }) {
  const color = move.color;
  const fenAfter = move.after;
  const replyMove = reply && reply.pv && reply.pv.length ? uciToMove(fenAfter, reply.pv[0]) : null;
  const bestMove = best && best.pv && best.pv.length ? uciToMove(fenBefore, best.pv[0]) : null;
  const bestIsPlayed = bestMove && bestMove.from === move.from && bestMove.to === move.to;

  // Materiale: variante migliore contro variante dopo la mossa giocata.
  const base = materialBalance(new Chess(fenBefore), color);
  const bestBal = best && best.pv ? balanceAlongLine(fenBefore, best.pv, color) : base;
  const playedBal = reply && reply.pv ? balanceAlongLine(fenAfter, reply.pv, color, 5) : materialBalance(new Chess(fenAfter), color);
  const material = Math.max(0, bestBal - playedBal);

  const highlights = { wrong: [move.from, move.to], exploit: [], danger: [], best: [] };
  if (bestMove && !bestIsPlayed) highlights.best = [bestMove.from, bestMove.to];

  let problem = null;
  const replyMate = reply ? mateIn(reply.cp) : 0;
  const bestMate = best ? mateIn(best.cp) : 0;

  if (replyMate && replyMove) {
    problem = { type: 'allowedMate', n: replyMate, reply: replyMove };
    highlights.exploit = [replyMove.from];
    const king = new Chess(fenAfter).board().flat().find((c) => c && c.type === 'k' && c.color === color);
    if (king) highlights.danger = [king.square];
  } else if (bestMate && !bestIsPlayed) {
    problem = { type: 'missedMate', n: bestMate };
  } else if (replyMove && replyMove.captured && material >= 1) {
    const victimSq = replyMove.isEnPassant && replyMove.isEnPassant() ? `${replyMove.to[0]}${replyMove.from[1]}` : replyMove.to;
    const victim = { type: replyMove.captured, square: victimSq };
    const attacker = { type: replyMove.piece, square: replyMove.from };
    highlights.exploit = [replyMove.from];
    highlights.danger = [victimSq];
    const before = new Chess(fenBefore);
    const after = new Chess(fenAfter);
    if (victimSq === move.to) {
      problem = { type: 'movedIntoAttack', victim, attacker, reply: replyMove };
    } else if (
      before.attackers(victimSq, color).includes(move.from) &&
      !after.attackers(victimSq, color).includes(move.to)
    ) {
      problem = { type: 'leftUndefended', victim, attacker, mover: { type: move.piece, square: move.to }, reply: replyMove };
    } else if (before.attackers(victimSq, other(color)).includes(replyMove.from)) {
      problem = { type: 'ignoredThreat', victim, attacker, reply: replyMove };
    } else {
      problem = { type: 'allowedCapture', victim, attacker, reply: replyMove };
    }
  }

  if (!problem && replyMove && material >= 1) {
    const fork = forkAfter(fenAfter, reply.pv[0]);
    if (fork) {
      problem = { type: 'fork', attacker: { type: fork.move.piece, square: fork.move.to }, targets: fork.targets, reply: fork.move };
      highlights.exploit = [fork.move.from];
      highlights.danger = fork.targets.map((t) => t.square);
    }
  }

  // Senza una presa nella variante di Stockfish (magari l'avversario ha
  // una mossa ancora più forte), si guarda la posizione: il pezzo appena
  // mosso è in presa? Un altro pezzo è rimasto senza difesa?
  if (!problem) {
    const after = new Chess(fenAfter);
    const hanging = hangingPieces(after, color);
    const was = new Set(hangingPieces(new Chess(fenBefore), color).map((h) => h.square));
    const moved = hanging.find((h) => h.square === move.to);
    const fresh = moved || hanging.find((h) => !was.has(h.square));
    if (fresh) {
      const attacker = { type: after.get(fresh.attackers[0]).type, square: fresh.attackers[0] };
      const victim = { type: fresh.type, square: fresh.square };
      highlights.exploit = [attacker.square];
      highlights.danger = [victim.square];
      problem = moved
        ? { type: 'movedIntoAttack', victim, attacker }
        : new Chess(fenBefore).attackers(victim.square, color).includes(move.from)
          ? { type: 'leftUndefended', victim, attacker, mover: { type: move.piece, square: move.to } }
          : { type: 'allowedCapture', victim, attacker };
    }
  }

  if (!problem && bestMove && !bestIsPlayed && bestMove.captured && bestBal - base >= 1) {
    problem = { type: 'missedCapture', victim: { type: bestMove.captured, square: bestMove.to }, by: { type: bestMove.piece, square: bestMove.from } };
  }

  if (!problem && bestMove && !bestIsPlayed && best.pv) {
    const fork = forkAfter(fenBefore, best.pv[0]);
    if (fork && bestBal - base >= 2) problem = { type: 'missedFork', fork };
  }

  return { problem, material, correction: bestIsPlayed ? null : explainBest({ fenBefore, bestMove, best, problem, replyAfterPlayed: replyMove }), highlights, bestMove: bestIsPlayed ? null : bestMove };
}

// Perché la mossa migliore era migliore. Ritorna { type, ... } o null.
function explainBest({ fenBefore, bestMove, best, problem, replyAfterPlayed }) {
  if (!bestMove) return null;
  if (mateIn(best.cp) === 1 || bestMove.san.endsWith('#')) return { type: 'mates' };
  if (mateIn(best.cp)) return { type: 'mateAttack', n: mateIn(best.cp) };
  const threatened = problem && problem.victim && problem.type !== 'missedCapture' ? problem.victim : null;
  if (threatened && bestMove.from === threatened.square) return { type: 'saves', piece: threatened };
  if (threatened) {
    const chess = new Chess(fenBefore);
    playUci(chess, best.pv[0]);
    const sq = threatened.square;
    const piece = chess.get(sq);
    if (piece && chess.attackers(sq, piece.color).length > new Chess(fenBefore).attackers(sq, piece.color).length) {
      return { type: 'defends', piece: threatened };
    }
    if (replyAfterPlayed && piece && !chess.attackers(sq, other(piece.color)).includes(replyAfterPlayed.from)) {
      return { type: 'blocks', piece: threatened };
    }
  }
  if (problem && problem.type === 'allowedMate') return { type: 'stopsMate' };
  if (bestMove.captured) return { type: 'captures', victim: { type: bestMove.captured, square: bestMove.to } };
  const fork = best.pv ? forkAfter(fenBefore, best.pv[0]) : null;
  if (fork) return { type: 'forks', targets: fork.targets };
  if (bestMove.san.includes('+')) return { type: 'checks' };
  return null;
}

// Perché una mossa BUONA era buona (sezione "mosse migliori").
export function explainGoodMove({ fenBefore, move, best }) {
  if (move.san.endsWith('#')) return { type: 'mates' };
  if (best && mateIn(best.cp)) return { type: 'mateAttack', n: mateIn(best.cp) };
  const fork = forkAfter(fenBefore, `${move.from}${move.to}${move.promotion || ''}`);
  if (fork) return { type: 'forks', targets: fork.targets };
  const before = new Chess(fenBefore);
  if (move.captured) {
    const defended = before.attackers(move.to, other(move.color)).length > 0;
    if (!defended || VALUES[move.captured] > VALUES[move.piece]) return { type: 'captures', victim: { type: move.captured, square: move.to } };
  }
  // Un pezzo attaccato messo in salvo.
  const attackedBefore = before.attackers(move.from, other(move.color)).length > 0;
  if (attackedBefore && move.piece !== 'p') return { type: 'saves', piece: { type: move.piece, square: move.from } };
  return null;
}

// Fasi della partita (come il "Divider" di Lichess, semplificato):
// il mediogioco comincia quando restano 10 pezzi (esclusi re e pedoni) o
// meno, o quando una delle due prime traverse si svuota, o comunque dopo la
// mossa 12; il finale quando ne restano 6 o meno.
export function phaseOfFen(fen, ply) {
  const chess = new Chess(fen);
  let pieces = 0;
  let back = { w: 0, b: 0 };
  chess.board().flat().forEach((cell) => {
    if (!cell) return;
    if (cell.type !== 'k' && cell.type !== 'p') pieces += 1;
    if (cell.color === 'w' && cell.square[1] === '1') back.w += 1;
    if (cell.color === 'b' && cell.square[1] === '8') back.b += 1;
  });
  if (pieces <= 6) return 'endgame';
  if (pieces <= 10 || back.w < 4 || back.b < 4 || ply >= 24) return 'middlegame';
  return 'opening';
}

// Fase di ogni semimossa: le fasi vanno solo avanti (una volta nel
// mediogioco non si torna in apertura).
export function phasesForGame(fens) {
  const order = ['opening', 'middlegame', 'endgame'];
  let current = 0;
  return fens.map((fen, ply) => {
    const p = order.indexOf(phaseOfFen(fen, ply));
    if (p > current) current = p;
    return order[current];
  });
}
