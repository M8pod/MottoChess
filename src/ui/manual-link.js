// Collegamento al manuale ufficiale (richiesta di Roberto, 23/11/2026): il
// manuale è la pagina "Motto Chess" del sito di Motto Podcast, aggiornata a
// ogni modifica del gioco (vedi NOTA-PAGINA-SITO.md). Nel gioco c'è solo il
// collegamento, così il manuale è sempre uno e sempre quello aggiornato.
import { t, getLanguage } from '../i18n/i18n.js';

export const MANUAL_URL = 'https://mottopodcast.org/motto-chess/';

// Un vero link (lo screen reader lo annuncia come "link"), che si apre in
// una nuova scheda: la partita in corso non si perde.
export function createManualLink({ className = '' } = {}) {
  const a = document.createElement('a');
  a.href = MANUAL_URL;
  a.target = '_blank';
  a.rel = 'noopener';
  if (className) a.className = className;
  // La pagina è in italiano: nelle altre lingue lo si dice nel nome.
  a.textContent = getLanguage() === 'it' ? t('Manuale di gioco (si apre la pagina sul sito)') : t('Manuale di gioco (si apre la pagina sul sito, in italiano)');
  return a;
}
