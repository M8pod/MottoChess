// Modalità arbitro: ordine delle mosse in "Scegli la mossa", dalla più
// probabile (decisione di Roberto dell'8/12/2026). L'arbitro trova quasi
// sempre la mossa detta dal giocatore fra le prime della lista.
//
// Punteggio:
//  - mosse suggerite da Stockfish (analisi veloce, quando è pronta): in cima;
//  - mosse "da libro" delle aperture conosciute (themes/openings.js);
//  - prese (più vale il pezzo preso, più su), scacchi, promozioni;
//  - poi le altre, verso il centro prima che sui bordi.
import { bookMovesForFen } from '../themes/openings.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Ordine fisso dei pezzi nella prima lista (Roberto, 8/12/2026).
export const PIECE_ORDER = ['p', 'b', 'n', 'r', 'q', 'k'];

function centrality(square) {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]) - 1;
  return 7 - (Math.abs(3.5 - f) + Math.abs(3.5 - r)); // 0 (angolo) .. 6 (centro)
}

// moves: mosse verbose di chess.js per la posizione `fen`.
// engineSans: mosse di Stockfish in SAN, la migliore per prima.
export function rankMoves(moves, fen, engineSans = []) {
  const book = bookMovesForFen(fen);
  const scored = moves.map((m) => {
    let score = centrality(m.to);
    const e = engineSans.indexOf(m.san);
    if (e >= 0) score += 1000 - e * 60;
    const b = book.indexOf(m.san);
    if (b >= 0) score += 700 - b * 40;
    if (m.captured) score += 120 + VALUE[m.captured] * 15 - VALUE[m.piece];
    if (/[+#]$/.test(m.san)) score += 90;
    if (m.promotion) score += m.promotion === 'q' ? 110 : 20;
    if (m.san === 'O-O' || m.san === 'O-O-O') score += 60;
    // In apertura i pedoni centrali avanzano spesso di uno o due passi
    // (e4, d4, e3, d3...): un piccolo aiuto anche fuori dal libro.
    if (m.piece === 'p' && 'cdef'.includes(m.to[0])) score += 8;
    return { move: m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.move);
}

// Le N mosse più probabili di qualunque pezzo (voce "Mosse probabili").
export function topMoves(moves, fen, engineSans = [], n = 4) {
  return rankMoves(moves, fen, engineSans).slice(0, n);
}
