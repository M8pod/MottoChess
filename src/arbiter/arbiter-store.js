// Modalità arbitro: ciò che resta salvato sul dispositivo.
//  - le ultime scelte della preparazione (si ripropongono alla partita dopo);
//  - i nomi già usati (tornei, giocatori, arbitri, luoghi) per i menu;
//  - la partita arbitrata in corso, salvata dopo ogni azione.
import { DEFAULT_ARBITER_CONFIG } from './arbiter-game.js';

const PREFS_KEY = 'mottochess.arbiter.prefs.v1';
const NAMES_KEY = 'mottochess.arbiter.names.v1';
const GAME_KEY = 'mottochess.arbiter.game.v1';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Le scelte di ogni partita (cadenza, regole, avvisi...) restano; i dati che
// cambiano sempre (giocatori, turno, tavolo, email dei giocatori) no.
export function loadArbiterPrefs() {
  const p = read(PREFS_KEY, {});
  return { ...DEFAULT_ARBITER_CONFIG, ...p, alerts: { ...DEFAULT_ARBITER_CONFIG.alerts, ...(p.alerts || {}) } };
}

export function saveArbiterPrefs(config) {
  const { white, black, whiteEmail, blackEmail, round, board, ...keep } = config;
  write(PREFS_KEY, keep);
}

export function loadNames() {
  return { tournaments: [], players: [], arbiters: [], sites: [], ...read(NAMES_KEY, {}) };
}

// Ricorda i nomi usati, il più recente per primo, al massimo 30 per elenco.
export function rememberNames(config) {
  const names = loadNames();
  const add = (list, value) => {
    const v = String(value || '').trim();
    if (!v) return list;
    return [v, ...list.filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 30);
  };
  names.tournaments = add(names.tournaments, config.tournament);
  names.players = add(add(names.players, config.black), config.white);
  names.arbiters = add(names.arbiters, config.arbiter);
  names.sites = add(names.sites, config.site);
  write(NAMES_KEY, names);
}

export function saveArbiterGame(data) {
  return write(GAME_KEY, data);
}

export function loadArbiterGame() {
  return read(GAME_KEY, null);
}

export function clearArbiterGame() {
  try {
    localStorage.removeItem(GAME_KEY);
  } catch {
    // niente da fare
  }
}
