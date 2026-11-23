// analysis/analysis-store: le analisi già fatte restano salvate sul
// dispositivo, così dalle partite salvate si riascoltano senza rifare i
// calcoli (e senza aspettare). Si salvano solo le valutazioni di Stockfish
// (poche righe per posizione): rapporto e frasi si rifanno al volo, nella
// lingua e nel linguaggio scelti in quel momento.
const STORAGE_KEY = 'mottochess.analyses.v1';
const MAX_SAVED = 60;
const PV_KEEP = 6; // mosse di ogni variante da tenere (bastano ai motivi)

// Chiave di una partita: posizione iniziale, mosse e colore del giocatore.
export function analysisKey({ startFen = '', sans, playerColor }) {
  const text = `${startFen || ''}|${sans.join(' ')}|${playerColor}`;
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${sans.length}`;
}

function readAll() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export function loadAnalysis(key) {
  const entry = readAll()[key];
  return entry && Array.isArray(entry.evals) ? entry : null;
}

export function hasAnalysis(key) {
  return !!loadAnalysis(key);
}

export function saveAnalysis(key, evals, quality) {
  const all = readAll();
  all[key] = {
    savedAt: Date.now(),
    quality,
    evals: evals.map((e) =>
      e && e.lines ? { lines: e.lines.map((l) => ({ move: l.move, cp: l.cp, pv: (l.pv || [l.move]).slice(0, PV_KEEP) })) } : e
    ),
  };
  // Le più vecchie lasciano il posto alle nuove.
  const keys = Object.keys(all).sort((a, b) => (all[b].savedAt || 0) - (all[a].savedAt || 0));
  keys.slice(MAX_SAVED).forEach((k) => delete all[k]);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}
