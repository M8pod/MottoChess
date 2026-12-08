// Modalità arbitro: il "cuore" della partita arbitrata, senza interfaccia.
// Progetto: motto-chess-modalita-arbitro.md (decisioni del 23/11 e dell'8/12/2026).
//
// L'arbitro inserisce le mosse di tutti e due i giocatori; qui si tengono gli
// orologi, si controllano le regole (FIDE) e si registra ogni azione. Ogni
// azione annullabile salva prima uno "scatto" dello stato: "Annulla l'ultima
// azione" lo ripristina, qualunque fosse l'azione (mossa, mossa illegale,
// pausa, offerta di patta, correzione del tempo, fine partita).
//
// L'orologio misura il tempo VERO (Date.now): resta giusto anche se la pagina
// va in background (l'arbitro passa a WhatsApp) e i timer si fermano.
// `now` si può sostituire per le prove automatiche.
import { Chess } from '../vendor/chess.js';

export const ALERT_THRESHOLDS = {
  p50: { kind: 'pct', value: 0.5 },
  p20: { kind: 'pct', value: 0.2 },
  p5: { kind: 'pct', value: 0.05 },
  min1: { kind: 'ms', value: 60000 },
};

export const DEFAULT_ARBITER_CONFIG = {
  tournament: '',
  round: '',
  board: '',
  site: '',
  white: '',
  black: '',
  whiteEmail: '',
  blackEmail: '',
  arbiter: '',
  arbiterEmail: '',
  minutes: 15,
  incrementSec: 10,
  // 'count' = solo segnalazione e conteggio; 'fide' = 2 minuti all'avversario
  // al primo tentativo, partita persa al secondo; 'custom' = regola
  // dell'arbitro (minuti di penalità e tentativi che fanno perdere).
  illegalRule: 'count',
  customPenaltyMin: 2,
  customMaxIllegal: 3,
  alertsOn: true,
  alerts: { p50: true, p20: true, p5: true, min1: true },
  silent: true,
  pieceSet: 'classico',
  moveReading: 'compatta', // 'compatta' | 'estesa'
  fileNames: 'citta', // 'citta' | 'lettere'
};

const FIDE_PENALTY_MS = 2 * 60000;

function positionKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

function other(color) {
  return color === 'w' ? 'b' : 'w';
}

// Vero se `color` non ha più materiale per dare matto in nessun modo
// (regola della bandierina: se cade il tempo e l'avversario non può dare
// matto, la partita è patta). Casi sicuri: solo il re; re e un alfiere o un
// cavallo contro il solo re.
export function cannotMate(chess, color) {
  const pieces = [];
  chess.board().forEach((row) => row.forEach((c) => { if (c && c.color === color && c.type !== 'k') pieces.push(c.type); }));
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0] === 'b' || pieces[0] === 'n')) {
    let others = 0;
    chess.board().forEach((row) => row.forEach((c) => { if (c && c.color !== color && c.type !== 'k') others += 1; }));
    return others === 0;
  }
  return false;
}

export class ArbiterGame {
  constructor(config = {}, { now = () => Date.now() } = {}) {
    this.now = now;
    this.config = { ...DEFAULT_ARBITER_CONFIG, ...config, alerts: { ...DEFAULT_ARBITER_CONFIG.alerts, ...(config.alerts || {}) } };
    this.chess = new Chess();
    const total = Math.max(1, Number(this.config.minutes) || 0) * 60000;
    this.totalMs = total;
    this.incrementMs = Math.max(0, Number(this.config.incrementSec) || 0) * 1000;
    this.state = {
      started: false,
      startedAt: null,
      paused: false,
      running: null, // 'w' | 'b' | null: di chi è l'orologio che gira
      since: null, // istante da cui l'orologio di `running` sta girando
      remaining: { w: total, b: total },
      clockAfter: [], // tempo rimasto a chi ha mosso, dopo ogni mossa (per %clk)
      illegal: { w: 0, b: 0 },
      events: [], // registro leggibile: mosse illegali, offerte, correzioni, pause...
      alertsFired: { w: [], b: [] },
      result: null, // { result: '1-0'|'0-1'|'1/2-1/2', reason, loser? }
    };
    this.undoStack = [];
    this.positions = [positionKey(this.chess.fen())];
  }

  // --- Lettura ---

  get turn() {
    return this.chess.turn();
  }

  get ended() {
    return Boolean(this.state.result);
  }

  get moveNumber() {
    return Math.floor(this.chess.history().length / 2) + 1;
  }

  remaining(side) {
    const s = this.state;
    let r = s.remaining[side];
    if (s.running === side && !s.paused && s.since != null) r -= this.now() - s.since;
    return Math.max(0, r);
  }

  // Ultimo evento registrato al numero di mossa corrente (per il report).
  _event(type, data = {}) {
    this.state.events.push({ type, ply: this.chess.history().length, moveNumber: this.moveNumber, turn: this.turn, at: this.now(), ...data });
  }

  // Porta il tempo trascorso dentro `remaining` e riparte da adesso.
  _settle() {
    const s = this.state;
    if (s.running && !s.paused && s.since != null) {
      s.remaining[s.running] = Math.max(0, s.remaining[s.running] - (this.now() - s.since));
    }
    s.since = this.now();
  }

  _pushUndo(label) {
    this._settle();
    this.undoStack.push({
      label,
      plies: this.chess.history().length,
      sans: this.chess.history(),
      state: JSON.parse(JSON.stringify(this.state)),
      positions: [...this.positions],
    });
  }

  // --- Azioni ---

  start() {
    if (this.state.started) return;
    this.state.started = true;
    this.state.startedAt = this.now();
    this.state.running = 'w';
    this.state.since = this.now();
  }

  // moveInput: { from, to, promotion? } oppure SAN. Ritorna
  // { ok: false } se la mossa non è possibile, altrimenti
  // { ok: true, move, ended, claim: { fifty, threefold } }.
  move(moveInput) {
    if (!this.state.started || this.ended) return { ok: false };
    let move;
    this._pushUndo({ type: 'move' });
    try {
      move = this.chess.move(moveInput);
    } catch {
      move = null;
    }
    if (!move) {
      this.undoStack.pop();
      return { ok: false };
    }
    const s = this.state;
    const mover = move.color;
    s.remaining[mover] += this.incrementMs;
    s.clockAfter.push(s.remaining[mover]);
    s.running = other(mover);
    s.since = this.now();
    this.undoStack[this.undoStack.length - 1].label.san = move.san;
    this.positions.push(positionKey(this.chess.fen()));

    const ended = this._checkAutomaticEnd(mover);
    const claim = ended ? { fifty: false, threefold: false } : this.claimableDraw();
    return { ok: true, move, ended, claim };
  }

  // Patte che il regolamento FIDE lascia al reclamo di un giocatore.
  claimableDraw() {
    const halfmove = Number(this.chess.fen().split(' ')[4]) || 0;
    const key = this.positions[this.positions.length - 1];
    const repeats = this.positions.filter((p) => p === key).length;
    return { fifty: halfmove >= 100, threefold: repeats >= 3 };
  }

  _checkAutomaticEnd(mover) {
    const c = this.chess;
    if (c.isCheckmate()) return this._finish(mover === 'w' ? '1-0' : '0-1', 'checkmate', { loser: other(mover) });
    if (c.isStalemate()) return this._finish('1/2-1/2', 'stalemate');
    if (c.isInsufficientMaterial()) return this._finish('1/2-1/2', 'insufficient');
    const halfmove = Number(c.fen().split(' ')[4]) || 0;
    if (halfmove >= 150) return this._finish('1/2-1/2', 'seventyFive');
    const key = this.positions[this.positions.length - 1];
    if (this.positions.filter((p) => p === key).length >= 5) return this._finish('1/2-1/2', 'fivefold');
    return false;
  }

  _finish(result, reason, extra = {}) {
    this._settle();
    this.state.result = { result, reason, ...extra };
    this.state.running = null;
    this.state.endedAt = this.now();
    return true;
  }

  // Mossa illegale annunciata da un giocatore. Ritorna { count, penaltyMs, lost }.
  illegal(color) {
    if (!this.state.started || this.ended) return null;
    this._pushUndo({ type: 'illegal', color });
    const s = this.state;
    s.illegal[color] += 1;
    const count = s.illegal[color];
    let penaltyMs = 0;
    let lost = false;
    const rule = this.config.illegalRule;
    if (rule === 'fide') {
      if (count >= 2) lost = true;
      else penaltyMs = FIDE_PENALTY_MS;
    } else if (rule === 'custom') {
      if (count >= Math.max(1, Number(this.config.customMaxIllegal) || 1)) lost = true;
      else penaltyMs = Math.max(0, Number(this.config.customPenaltyMin) || 0) * 60000;
    }
    if (penaltyMs) s.remaining[other(color)] += penaltyMs;
    this._event('illegal', { color, count, penaltyMs, lost });
    if (lost) this._finish(color === 'w' ? '0-1' : '1-0', 'illegal', { loser: color });
    return { count, penaltyMs, lost };
  }

  pause() {
    if (!this.state.started || this.ended || this.state.paused) return false;
    this._pushUndo({ type: 'pause' });
    this.state.paused = true;
    this._event('pause');
    return true;
  }

  resume() {
    if (!this.state.started || this.ended || !this.state.paused) return false;
    this._pushUndo({ type: 'resume' });
    this.state.paused = false;
    this.state.since = this.now();
    this._event('resume');
    return true;
  }

  // Correzione manuale del tempo (deltaMs positivo o negativo).
  adjustTime(color, deltaMs) {
    if (!this.state.started || this.ended) return false;
    this._pushUndo({ type: 'adjust', color, deltaMs });
    this.state.remaining[color] = Math.max(0, this.state.remaining[color] + deltaMs);
    this._event('adjust', { color, deltaMs });
    return true;
  }

  drawOffer(color) {
    if (!this.state.started || this.ended) return false;
    this._pushUndo({ type: 'drawOffer', color });
    this._event('drawOffer', { color });
    return true;
  }

  // Fine decisa dall'arbitro: 'agreement' | 'resign' (con loser) | 'claimFifty' |
  // 'claimThreefold' | 'timeout' (con loser, bandierina segnalata a mano).
  end(reason, loser = null) {
    if (!this.state.started || this.ended) return false;
    this._pushUndo({ type: 'end', reason, loser });
    if (reason === 'resign' || reason === 'timeout') {
      if (reason === 'timeout' && cannotMate(this.chess, other(loser))) {
        this._finish('1/2-1/2', 'timeoutNoMate', { loser });
      } else {
        this._finish(loser === 'w' ? '0-1' : '1-0', reason, { loser });
      }
    } else {
      this._finish('1/2-1/2', reason);
    }
    return true;
  }

  // Da chiamare spesso (ogni 250 ms circa). Ritorna gli avvisi nuovi sul
  // tempo e l'eventuale caduta della bandierina:
  // { alerts: [{ color, key, remainingMs }], flag: { color, draw } | null }
  tick() {
    const out = { alerts: [], flag: null };
    const s = this.state;
    if (!s.started || this.ended) return out;
    if (s.running && !s.paused && this.remaining(s.running) <= 0) {
      const color = s.running;
      this._settle();
      s.remaining[color] = 0;
      const draw = cannotMate(this.chess, other(color));
      this._finish(draw ? '1/2-1/2' : color === 'w' ? '0-1' : '1-0', draw ? 'timeoutNoMate' : 'timeout', { loser: color });
      out.flag = { color, draw };
      return out;
    }
    if (!this.config.alertsOn) return out;
    ['w', 'b'].forEach((color) => {
      const r = this.remaining(color);
      Object.entries(ALERT_THRESHOLDS).forEach(([key, th]) => {
        if (!this.config.alerts[key] || s.alertsFired[color].includes(key)) return;
        const limit = th.kind === 'pct' ? this.totalMs * th.value : th.value;
        if (limit >= this.totalMs) return; // soglia oltre il tempo iniziale: non ha senso
        if (r <= limit) {
          s.alertsFired[color].push(key);
          out.alerts.push({ color, key, remainingMs: r });
        }
      });
    });
    return out;
  }

  // Annulla l'ultima azione. Ritorna la sua etichetta ({ type, san?, color? ... })
  // oppure null se non c'è niente da annullare. Gli orologi tornano ai tempi
  // di quel momento e ripartono da adesso.
  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return null;
    if (snap.sans) {
      // Si ricostruisce la partita dalle mosse salvate: dopo una correzione
      // le mosse non sono più quelle di prima, non basta togliere le ultime.
      this.chess = new Chess();
      snap.sans.forEach((san) => this.chess.move(san));
    } else {
      while (this.chess.history().length > snap.plies) this.chess.undo();
    }
    this.state = snap.state;
    this.state.since = this.now();
    this.positions = snap.positions;
    return snap.label;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  // --- Correzione delle mosse (passo 4) ---

  // Prova a sostituire la mossa numero `ply` (0 = prima mossa del bianco) con
  // `moveInput` e a rigiocare le successive. Non cambia niente: ritorna
  // { ok: false } se la mossa nuova non è possibile, altrimenti
  // { ok: true, oldSan, newSan, sans, brokenAt, brokenSan }: `sans` è la
  // partita corretta fino a dove si può arrivare; `brokenAt` è la prima mossa
  // che non è più possibile (null se si rigiocano tutte).
  previewCorrection(ply, moveInput) {
    const old = this.chess.history();
    if (ply < 0 || ply >= old.length) return { ok: false };
    const c = new Chess();
    for (let i = 0; i < ply; i++) c.move(old[i]);
    let m;
    try { m = c.move(moveInput); } catch { m = null; }
    if (!m) return { ok: false };
    let brokenAt = null;
    for (let i = ply + 1; i < old.length; i++) {
      let ok;
      try { ok = c.move(old[i]); } catch { ok = null; }
      if (!ok) { brokenAt = i; break; }
      // Dopo un matto o uno stallo nuovi non si può più muovere.
      if (c.isGameOver() && i < old.length - 1) { brokenAt = i + 1; break; }
    }
    return {
      ok: true, oldSan: old[ply], newSan: m.san, sans: c.history(), brokenAt, brokenSan: brokenAt != null ? old[brokenAt] : null,
    };
  }

  // Applica la correzione (dopo la conferma dell'arbitro se brokenAt non è
  // null: le mosse da lì in avanti si cancellano). Gli orologi restano come
  // sono e in pausa; si annulla con "Annulla l'ultima azione".
  applyCorrection(ply, moveInput) {
    if (!this.state.started || this.ended) return { ok: false };
    const p = this.previewCorrection(ply, moveInput);
    if (!p.ok) return p;
    this._pushUndo({ type: 'correction', ply, oldSan: p.oldSan, newSan: p.newSan });
    const s = this.state;
    const removed = this.chess.history().length - p.sans.length;
    this.chess = new Chess();
    this.positions = [positionKey(this.chess.fen())];
    p.sans.forEach((san) => { this.chess.move(san); this.positions.push(positionKey(this.chess.fen())); });
    s.clockAfter = s.clockAfter.slice(0, p.sans.length);
    s.paused = true;
    s.running = this.turn;
    s.since = this.now();
    this._event('correction', { target: ply, oldSan: p.oldSan, newSan: p.newSan, removed });
    const lastMover = p.sans.length % 2 === 1 ? 'w' : 'b';
    const ended = p.sans.length ? this._checkAutomaticEnd(lastMover) : false;
    return { ...p, ok: true, removed, ended };
  }

  // --- Salvataggio ---

  serialize() {
    return {
      v: 1,
      config: this.config,
      sans: this.chess.history(),
      state: this.state,
      undoStack: this.undoStack,
      positions: this.positions,
      savedAt: this.now(),
    };
  }

  // Ripresa dopo una chiusura dell'app: orologi in pausa, fermi al momento
  // dell'ultimo salvataggio (il tempo in cui l'app era chiusa non si conta).
  static restore(data, opts = {}) {
    const g = new ArbiterGame(data.config, opts);
    (data.sans || []).forEach((san) => g.chess.move(san));
    g.state = data.state;
    g.undoStack = data.undoStack || [];
    g.positions = data.positions || g.positions;
    const s = g.state;
    if (s.running && !s.paused && s.since != null && data.savedAt) {
      s.remaining[s.running] = Math.max(0, s.remaining[s.running] - (data.savedAt - s.since));
    }
    if (s.started && !g.ended && !s.paused) {
      s.paused = true;
      g._event('pause', { auto: true });
    }
    s.since = g.now();
    return g;
  }
}
