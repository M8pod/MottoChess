// Condivisione di una partita come file: .pgn (il formato classico degli
// scacchi, per Lichess, ChessBase e gli altri programmi) oppure .txt (si apre
// ovunque, anche nelle Note o in un editor qualsiasi).
//
// Segnalazione dell'8/12/2026: il file scaricato dall'iPhone non si apriva.
// Cause: tipo "application/x-chess-pgn" sconosciuto a Safari (file salvato
// con nomi strani o senza estensione), nome pieno di trattini bassi, nessuna
// condivisione. Ora: sui telefoni si apre la condivisione del sistema
// (WhatsApp, Mail, File); sul computer il file si scarica con un nome pulito.
import { Chess } from '../vendor/chess.js';
import { t } from '../i18n/i18n.js';

// Nome leggibile e sicuro per tutti i sistemi: lettere accentate senza
// accento, niente caratteri vietati (/ : ecc.), spazi singoli.
export function cleanFileName(text, fallback = 'Motto Chess') {
  const base = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d)\/(?=\d)/g, '$1-') // 08/12/2026 -> 08-12-2026
    .replace(/(\d):(?=\d)/g, '$1.') // 10:02:33 -> 10.02.33
    .replace(/[^A-Za-z0-9 .\-()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cut = base.length > 80 ? base.slice(0, 80).replace(/\s+\S*$/, '') : base;
  return cut.replace(/[ .-]+$/, '') || fallback;
}

// Versione leggibile della partita: intestazioni come "Chiave: valore",
// una riga per mossa ("12. Nf3 e5"), e il PGN in fondo per chi vuole
// copiarlo in un programma di scacchi.
export function pgnToReadableText(pgn, title = '') {
  const lines = [];
  let headers = {};
  let sans = [];
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    headers = c.getHeaders ? c.getHeaders() : c.header();
    sans = c.history();
  } catch {
    // PGN non leggibile: si mette solo il testo così com'è.
  }
  lines.push('Motto Chess');
  if (title) lines.push(title);
  lines.push('');
  Object.entries(headers).forEach(([k, v]) => {
    if (v && !/^[?.\-]+$/.test(v)) lines.push(`${k}: ${v}`);
  });
  if (sans.length) {
    lines.push('', `${t('Mosse')}:`);
    for (let i = 0; i < sans.length; i += 2) {
      lines.push(`${i / 2 + 1}. ${sans[i]}${sans[i + 1] ? ` ${sans[i + 1]}` : ''}`);
    }
  }
  lines.push('', 'PGN:', pgn.trim(), '');
  return lines.join('\r\n');
}

function isMobile() {
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// format: 'pgn' | 'txt'. Ritorna true se il file è stato condiviso o
// scaricato, false se la persona ha chiuso la condivisione.
export async function shareGameFile({ pgn, label, format = 'pgn', narrator = null }) {
  const name = `${cleanFileName(label)}.${format}`;
  const text = format === 'txt'
    ? `﻿${pgnToReadableText(pgn, label)}` // BOM: lettere accentate giuste anche nel Blocco note di Windows
    : `${pgn.trim()}\n`;
  // text/plain anche per il .pgn: è il tipo che Safari accetta nella
  // condivisione e che non trasforma il file. L'estensione resta .pgn.
  const file = new File([text], name, { type: 'text/plain' });
  if (isMobile() && navigator.canShare) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
      // Altri errori: si prova a scaricare.
    }
  }
  // application/octet-stream: il browser salva il file così com'è, senza
  // aprirlo in anteprima né cambiargli l'estensione.
  const blob = new Blob([text], { type: format === 'txt' ? 'text/plain;charset=utf-8' : 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  if (narrator) narrator.announce(t('File salvato: {name}.', { name }));
  return true;
}

// I due pulsanti "Condividi .pgn" e "Condividi .txt" per una partita.
export function shareButtons({ pgn, label, narrator = null }) {
  const make = (format, text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (label) b.setAttribute('aria-label', `${text}, ${label}`);
    b.addEventListener('click', () => shareGameFile({ pgn, label, format, narrator }));
    return b;
  };
  return [
    make('pgn', t('Condividi .pgn')),
    make('txt', t('Condividi .txt')),
  ];
}
