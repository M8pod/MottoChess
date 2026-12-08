// Modalità arbitro: come si leggono le mosse (decisione dell'8/12/2026).
//  - compatta, per l'arbitro veloce: "Cavallo Firenze 3", "Prende Empoli 5"
//    (pedone che mangia), "Empoli 5" (pedone che si sposta);
//  - estesa, per chi comincia: "Cavallo da Genova 1 a Firenze 3",
//    "Pedone da Domodossola 4 prende pedone in Empoli 5".
// Le colonne si dicono con le città (consigliato) o con le sole lettere.
import { t, getLanguage } from '../i18n/i18n.js';
import { fileName, pieceName, colorName } from '../themes/i18n-voice.js';

function cap(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function squareText(square, fileNames = 'citta') {
  if (fileNames === 'lettere') {
    // La "h" da sola le voci italiane la leggono "ore": si dice "acca".
    const letter = square[0] === 'h' && getLanguage() === 'it' ? 'acca' : square[0];
    return `${letter} ${square[1]}`;
  }
  return `${fileName(square[0])} ${square[1]}`;
}

function castleText(move) {
  if (move.san.startsWith('O-O-O')) return t('arrocco lungo');
  if (move.san.startsWith('O-O')) return t('arrocco corto');
  return null;
}

function suffix(move) {
  if (move.san.endsWith('#')) return `, ${t('scacco matto')}`;
  if (move.san.endsWith('+')) return `, ${t('scacco')}`;
  return '';
}

function promoText(move) {
  return move.promotion ? `, ${t('promuove a {piece}', { piece: pieceName(move.promotion) })}` : '';
}

// Testo di una mossa (già giocata o possibile) senza il colore.
// opts.withFrom: dice sempre la casella di partenza (per distinguere due
// pezzi uguali che vanno sulla stessa casella).
export function moveSpeech(move, { reading = 'compatta', fileNames = 'citta', withFrom = false, withCheck = true } = {}) {
  const castle = castleText(move);
  const tail = (withCheck ? suffix(move) : '') + promoText(move);
  if (castle) return cap(castle) + (withCheck ? suffix(move) : '');
  const to = squareText(move.to, fileNames);
  const from = squareText(move.from, fileNames);
  const ep = move.flags && move.flags.includes('e') ? ` ${t('en passant')}` : '';

  if (reading === 'estesa') {
    const name = pieceName(move.piece);
    if (move.captured) {
      return cap(t('{piece} da {from} prende {captured} in {to}', {
        piece: name, from, captured: pieceName(move.captured), to,
      })) + ep + tail;
    }
    return cap(t('{piece} da {from} a {to}', { piece: name, from, to })) + tail;
  }

  // Compatta
  const parts = [];
  if (move.piece !== 'p') parts.push(pieceName(move.piece));
  if (withFrom) parts.push(t('da {from},', { from }));
  if (move.captured) parts.push(t('prende'));
  parts.push(to);
  return cap(parts.join(' ')) + ep + tail;
}

// Annuncio dopo una mossa inserita: "Bianco: cavallo Firenze 3."
export function announceMove(move, opts) {
  return `${cap(colorName(move.color))}: ${moveSpeech(move, opts)}.`;
}
