// Modalità arbitro: PGN della partita arbitrata, con il tempo rimasto dopo
// ogni mossa nel formato standard {[%clk h:mm:ss]} (letto da Lichess e
// ChessBase) e i commenti per mosse illegali, offerte di patta, pause e
// correzioni del tempo. Il report completo (riepilogo leggibile + invio) è il
// passo 5 del progetto.
import { t } from '../i18n/i18n.js';
import { colorName } from '../themes/i18n-voice.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function clk(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 3600)}:${pad2(Math.floor((s % 3600) / 60))}:${pad2(s % 60)}`;
}

function tagValue(v) {
  return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').replace(/"/g, "'").replace(/\\/g, '/').trim();
}

const REASON_TEXT = {
  checkmate: 'Scacco matto',
  stalemate: 'Patta per stallo',
  insufficient: 'Patta per materiale insufficiente',
  seventyFive: 'Patta per la regola delle 75 mosse',
  fivefold: 'Patta per ripetizione della posizione cinque volte',
  agreement: 'Patta d\'accordo',
  claimFifty: 'Patta reclamata: regola delle 50 mosse',
  claimThreefold: 'Patta reclamata: tripla ripetizione',
  resign: 'Abbandono',
  timeout: 'Tempo scaduto',
  timeoutNoMate: 'Tempo scaduto, ma l\'avversario non può dare matto: patta',
  illegal: 'Partita persa per mosse illegali',
};

export function reasonText(reason) {
  return t(REASON_TEXT[reason] || 'Partita interrotta');
}

function colorWord(c) {
  return colorName(c);
}

export function eventComment(ev) {
  switch (ev.type) {
    case 'illegal': {
      let txt = t('Mossa illegale del {color} (tentativo {n})', { color: colorWord(ev.color), n: ev.count });
      if (ev.penaltyMs) txt += `, ${t('{min} minuti all\'avversario', { min: Math.round(ev.penaltyMs / 60000) })}`;
      if (ev.lost) txt += `, ${t('partita persa')}`;
      return txt;
    }
    case 'drawOffer':
      return t('Il {color} offre patta', { color: colorWord(ev.color) });
    case 'pause':
      return ev.auto ? t('App riaperta, orologi in pausa') : t('Orologi in pausa');
    case 'resume':
      return t('Orologi ripartiti');
    case 'adjust':
      return t('Tempo del {color} corretto di {sec} secondi', { color: colorWord(ev.color), sec: Math.round(ev.deltaMs / 1000) });
    case 'correction':
      return t('Correzione dell\'arbitro: {old} diventa {new}', { old: ev.oldSan, new: ev.newSan })
        + (ev.removed ? `, ${t('cancellate {n} mosse', { n: ev.removed })}` : '');
    default:
      return '';
  }
}

export function pgnDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

export function arbiterPgn(game) {
  const c = game.config;
  const s = game.state;
  const result = s.result ? s.result.result : '*';
  const headers = [
    ['Event', c.tournament || 'Motto Chess'],
    ['Site', c.site || '?'],
    ['Date', pgnDate(s.startedAt || Date.now())],
    ['Round', c.round || '-'],
    ['White', c.white],
    ['Black', c.black],
    ['Result', result],
    ['TimeControl', `${c.minutes * 60}+${c.incrementSec}`],
    ['Arbiter', c.arbiter || '?'],
  ];
  if (c.board) headers.push(['Board', c.board]);
  if (s.result) headers.push(['Termination', reasonText(s.result.reason)]);
  headers.push(['IllegalMoves', `${s.illegal.w}-${s.illegal.b}`]);

  const sans = game.chess.history();
  const commentsAt = new Map(); // ply -> [testi]
  s.events.forEach((ev) => {
    const txt = eventComment(ev);
    if (!txt) return;
    // La correzione si scrive subito dopo la mossa corretta.
    const at = ev.type === 'correction' ? Math.min(ev.target + 1, sans.length) : Math.min(ev.ply, sans.length);
    commentsAt.set(at, [...(commentsAt.get(at) || []), txt]);
  });

  const tokens = [];
  if (commentsAt.has(0)) tokens.push(`{${commentsAt.get(0).join('; ')}}`);
  sans.forEach((san, i) => {
    if (i % 2 === 0) tokens.push(`${i / 2 + 1}.`);
    else if (tokens.length && tokens[tokens.length - 1].endsWith('}')) tokens.push(`${Math.floor(i / 2) + 1}...`);
    tokens.push(san);
    const clock = s.clockAfter[i];
    const extra = commentsAt.get(i + 1) || [];
    const inner = [typeof clock === 'number' ? `[%clk ${clk(clock)}]` : '', extra.join('; ')].filter(Boolean).join(' ');
    if (inner) tokens.push(`{${inner}}`);
  });
  tokens.push(result);

  // Righe di al massimo 80 caratteri, come vuole lo standard PGN.
  const lines = [];
  let line = '';
  tokens.forEach((tok) => {
    if (line && (line.length + 1 + tok.length) > 80) {
      lines.push(line);
      line = tok;
    } else {
      line = line ? `${line} ${tok}` : tok;
    }
  });
  if (line) lines.push(line);
  return `${headers.map(([k, v]) => `[${k} "${tagValue(v)}"]`).join('\n')}\n\n${lines.join('\n')}\n`;
}
