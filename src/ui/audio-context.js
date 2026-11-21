// Contesto audio condiviso (Web Audio API) per suoni di gioco, UI e musica.
//
// Perché non basta <audio>.volume: su iPhone e iPad Safari IGNORA la
// proprietà volume degli elementi audio (è di sola lettura, vale sempre 1),
// quindi i cursori del volume in Impostazioni non avevano alcun effetto. Con
// la Web Audio API il volume passa da un GainNode, che iOS rispetta.
//
// Su iOS il contesto nasce "sospeso" e si sblocca solo dentro un gesto
// dell'utente (tocco, tasto): unlockAudioOnUserGesture() aggancia un
// ascoltatore permanente che lo riattiva a ogni gesto, anche dopo che il
// sistema lo ha interrotto (chiamata in arrivo, app in background...).

let sharedContext = null;
let contextUnavailable = false;

// Presentazione del 21/11/2026: su iPhone, giocando con la DETTATURA (senza
// tastiera), musica e suoni del set non partivano; la musica è comparsa da
// sola minuti dopo e poi si è "incantata" come un disco rotto. Causa: la
// dettatura usa il microfono, iOS interrompe l'audio della pagina e il
// contesto Web Audio resta "interrupted"/"suspended". Nessun tasto premuto
// = nessun tentativo di riattivarlo, e quando torna attivo da solo la
// musica (che passa dal contesto) riparte inceppata. Ora:
//  - si riprova a riattivarlo anche su input di testo (la dettatura scrive
//    senza keydown), ritorno del focus e a intervalli regolari;
//  - chi suona (musica) viene avvisato quando il contesto torna "running",
//    così può ripartire pulito invece di incepparsi;
//  - gli ultimi cambi di stato restano registrati per il comando "diagnosi".
const resumeListeners = new Set();
const stateLog = [];
let wasRunning = false;
let watchdog = null;

function logState(state) {
  const time = new Date().toTimeString().slice(0, 8);
  stateLog.push(`${time} ${state}`);
  if (stateLog.length > 8) stateLog.shift();
}

function onContextStateChange() {
  const ctx = sharedContext;
  if (!ctx) return;
  logState(ctx.state);
  const running = ctx.state === 'running';
  if (running && !wasRunning) {
    resumeListeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // un ascoltatore guasto non blocca gli altri
      }
    });
  }
  wasRunning = running;
}

export function getAudioContext() {
  if (sharedContext || contextUnavailable) return sharedContext;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) {
    contextUnavailable = true;
    return null;
  }
  try {
    sharedContext = new Ctor();
    wasRunning = sharedContext.state === 'running';
    logState(`creato ${sharedContext.state} ${sharedContext.sampleRate} Hz`);
    sharedContext.addEventListener('statechange', onContextStateChange);
  } catch {
    contextUnavailable = true;
    sharedContext = null;
  }
  return sharedContext;
}

export function isAudioContextRunning() {
  const ctx = getAudioContext();
  return Boolean(ctx && ctx.state === 'running');
}

export function resumeAudioContext() {
  const ctx = getAudioContext();
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // resume rifiutato (nessun gesto): si riproverà
    }
  }
}

// Prova a riattivare il contesto e aspetta al massimo timeoutMs: risolve
// true se ora è attivo.
export function ensureAudioRunning(timeoutMs = 300) {
  const ctx = getAudioContext();
  if (!ctx) return Promise.resolve(false);
  if (ctx.state === 'running') return Promise.resolve(true);
  resumeAudioContext();
  return new Promise((resolve) => {
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      ctx.removeEventListener('statechange', check);
      resolve(ctx.state === 'running');
    };
    const check = () => {
      if (ctx.state === 'running') done();
    };
    ctx.addEventListener('statechange', check);
    timer = setTimeout(done, timeoutMs);
  });
}

// cb viene chiamata ogni volta che il contesto torna "running" dopo essere
// stato sospeso o interrotto. Ritorna la funzione per staccarla.
export function onAudioResumed(cb) {
  resumeListeners.add(cb);
  return () => resumeListeners.delete(cb);
}

export function audioDiagnostics() {
  const ctx = sharedContext;
  const state = ctx ? `${ctx.state}, ${ctx.sampleRate} Hz` : 'non ancora creato';
  return `contesto ${state}; cambi: ${stateLog.join(', ') || 'nessuno'}`;
}

export function unlockAudioOnUserGesture() {
  // Con gli elementi <audio> i suoni dell'app suonavano anche con
  // l'interruttore silenzioso dell'iPhone attivo; la Web Audio API invece di
  // default lo rispetta. 'playback' mantiene il comportamento di prima
  // (Safari 16.4+, ignorato dove non esiste).
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    // API non disponibile: nessun problema
  }
  const events = ['pointerdown', 'touchend', 'keydown', 'click'];
  events.forEach((type) => {
    document.addEventListener(type, resumeAudioContext, { capture: true, passive: true });
  });
  // La dettatura scrive nel campo senza alcun keydown: anche l'input e il
  // ritorno del focus valgono come occasione per riattivare l'audio.
  ['input', 'focusin'].forEach((type) => {
    document.addEventListener(type, resumeAudioContext, { capture: true, passive: true });
  });
  window.addEventListener('focus', resumeAudioContext);
  window.addEventListener('pageshow', resumeAudioContext);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') resumeAudioContext();
  });
  // Dopo un'interruzione (microfono della dettatura, chiamata, Siri) iOS
  // permette di riprendere senza gesto, ma nessuno glielo chiede: un
  // controllo leggero ogni 1,5 s lo fa. Se il contesto è attivo non fa nulla.
  if (!watchdog) {
    watchdog = setInterval(() => {
      if (!sharedContext || document.visibilityState !== 'visible') return;
      if (sharedContext.state !== 'running') resumeAudioContext();
    }, 1500);
  }
}

// Decodifica compatibile anche con le versioni di Safari che conoscono solo
// la forma a callback di decodeAudioData.
export function decodeAudio(ctx, arrayBuffer) {
  return new Promise((resolve, reject) => {
    const maybePromise = ctx.decodeAudioData(arrayBuffer, resolve, reject);
    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(resolve, reject);
    }
  });
}

// L'orecchio percepisce il volume in scala logaritmica: per la musica di
// sottofondo il cursore (0-1) viene mappato su una curva "audio taper",
// lineare in dB su un intervallo di TAPER_RANGE_DB, così abbassare il cursore
// abbassa davvero ciò che si sente su tutta la corsa.
const TAPER_RANGE_DB = 40;

export function perceptualGain(value) {
  const v = Math.max(0, Math.min(1, Number(value) || 0));
  if (v <= 0) return 0;
  const db = TAPER_RANGE_DB * (v - 1);
  return Math.pow(10, db / 20);
}
