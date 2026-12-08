// Modalità arbitro, passo 5: il report ufficiale leggibile e l'email.
// Progetto: motto-chess-modalita-arbitro.md, "Report ufficiale e invio".
// Un'app dal browser non può spedire email da sola: si apre Mail con
// destinatari, oggetto e testo già scritti, e l'arbitro preme Invia.
import { t } from '../i18n/i18n.js';
import { formatDuration, colorName } from '../themes/i18n-voice.js';
import { arbiterPgn, reasonText } from './arbiter-pgn.js';

function colorWord(c) {
  return colorName(c);
}

function moveRef(ply) {
  const n = Math.floor(ply / 2) + 1;
  return ply % 2 === 0 ? t('mossa {n} del bianco', { n }) : t('mossa {n} del nero', { n });
}

export function reportTitle(game) {
  const c = game.config;
  const r = game.state.result;
  return t('Report arbitrale: {white} contro {black}{result}', {
    white: c.white, black: c.black, result: r ? `, ${r.result}` : '',
  });
}

export function arbiterReportText(game) {
  const c = game.config;
  const s = game.state;
  const lines = [];
  const add = (label, value) => { if (value !== '' && value != null) lines.push(`${label}: ${value}`); };
  lines.push(reportTitle(game), '');
  add(t('Torneo'), c.tournament);
  add(t('Turno'), c.round);
  add(t('Tavolo'), c.board);
  add(t('Luogo'), c.site);
  add(t('Data'), new Date(s.startedAt || Date.now()).toLocaleString());
  add(t('Arbitro'), c.arbiter);
  add(t('Bianco'), c.white);
  add(t('Nero'), c.black);
  add(t('Cadenza'), t('{min} minuti più {sec} secondi a mossa', { min: c.minutes, sec: c.incrementSec }));
  const rule = { count: t('solo conteggio'), fide: t('FIDE'), custom: t('{min} minuti all\'avversario, persa al tentativo {n}', { min: c.customPenaltyMin, n: c.customMaxIllegal }) }[c.illegalRule];
  add(t('Regola per le mosse illegali'), rule);
  lines.push('');
  if (s.result) {
    add(t('Risultato'), `${s.result.result}, ${reasonText(s.result.reason)}`);
  } else {
    add(t('Risultato'), t('partita non finita'));
  }
  add(t('Mosse giocate'), game.chess.history().length);
  add(t('Tempo finale del bianco'), formatDuration(game.remaining('w')));
  add(t('Tempo finale del nero'), formatDuration(game.remaining('b')));
  add(t('Mosse illegali'), t('bianco {w}, nero {b}', { w: s.illegal.w, b: s.illegal.b }));

  const ev = s.events;
  const illegal = ev.filter((e) => e.type === 'illegal');
  const offers = ev.filter((e) => e.type === 'drawOffer');
  const corrections = ev.filter((e) => e.type === 'correction');
  const adjusts = ev.filter((e) => e.type === 'adjust');
  const pauses = ev.filter((e) => e.type === 'pause' && !e.auto);
  const reopen = ev.filter((e) => e.type === 'pause' && e.auto);

  if (illegal.length) {
    lines.push('', t('Mosse illegali, in dettaglio:'));
    illegal.forEach((e) => {
      let x = `- ${t('Alla mossa {n}, tentativo {k} del {color}', { n: e.moveNumber, k: e.count, color: colorWord(e.color) })}`;
      if (e.penaltyMs) x += `, ${t('{min} minuti all\'avversario', { min: Math.round(e.penaltyMs / 60000) })}`;
      if (e.lost) x += `, ${t('partita persa')}`;
      lines.push(x);
    });
  }
  if (offers.length) {
    lines.push('', t('Offerte di patta:'));
    const agreed = s.result && s.result.reason === 'agreement';
    offers.forEach((e, i) => {
      const accepted = agreed && i === offers.length - 1;
      lines.push(`- ${t('Alla mossa {n} il {color} offre patta', { n: e.moveNumber, color: colorWord(e.color) })}, ${accepted ? t('accettata') : t('rifiutata')}`);
    });
  }
  if (corrections.length) {
    lines.push('', t('Correzioni delle mosse:'));
    corrections.forEach((e) => {
      let x = `- ${t('{ref}: {old} corretta in {new}', { ref: moveRef(e.target), old: e.oldSan, new: e.newSan })}`;
      if (e.removed) x += `, ${t('cancellate {n} mosse', { n: e.removed })}`;
      lines.push(x);
    });
  }
  if (adjusts.length) {
    lines.push('', t('Correzioni del tempo:'));
    adjusts.forEach((e) => {
      const sec = Math.round(e.deltaMs / 1000);
      lines.push(`- ${t('Alla mossa {n}, {color}: {delta}', {
        n: e.moveNumber, color: colorWord(e.color),
        delta: `${sec > 0 ? t('aggiunti') : t('tolti')} ${formatDuration(Math.abs(e.deltaMs))}`,
      })}`);
    });
  }
  if (pauses.length) add(t('Pause dell\'arbitro'), pauses.length);
  if (reopen.length) add(t('Riaperture dell\'app'), reopen.length);

  // Le mosse, una coppia per riga.
  const sans = game.chess.history();
  if (sans.length) {
    lines.push('', t('Mosse:'));
    for (let i = 0; i < sans.length; i += 2) lines.push(`${i / 2 + 1}. ${sans[i]}${sans[i + 1] ? ` ${sans[i + 1]}` : ''}`);
  }
  return lines.join('\n');
}

function validEmail(x) {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(x || '').trim());
}

// Link mailto: all'arbitro, in copia i giocatori; testo = report + PGN.
export function reportMailto(game) {
  const c = game.config;
  const to = [c.arbiterEmail].filter(validEmail).map((x) => x.trim());
  const cc = [c.whiteEmail, c.blackEmail].filter(validEmail).map((x) => x.trim());
  const body = `${arbiterReportText(game)}\n\n${t('File PGN (si può incollare in Lichess o ChessBase):')}\n\n${arbiterPgn(game)}`;
  const params = [`subject=${encodeURIComponent(reportTitle(game))}`, `body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`];
  if (cc.length) params.unshift(`cc=${encodeURIComponent(cc.join(','))}`);
  return { href: `mailto:${encodeURIComponent(to.join(',')).replace(/%40/g, '@')}?${params.join('&')}`, hasRecipients: to.length + cc.length > 0 };
}
