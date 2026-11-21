// Riproduzione musica ambientale in loop continuo durante la partita: canale
// volume indipendente dai suoni di gioco/UI (SoundManager), pensato per una
// singola traccia alla volta che parte con l'inizio partita e si ferma a
// fine partita/uscita dalla schermata.
//
// La traccia resta un elemento <audio> in streaming (decodificarla tutta in
// memoria costerebbe decine di MB), ma il suo segnale passa da un GainNode
// della Web Audio API: su iOS è l'unico modo perché il volume impostato
// venga rispettato (Safari ignora <audio>.volume). Senza Web Audio si
// ripiega su <audio>.volume, che funziona su tutti gli altri sistemi.
import { AMBIENT_TRACKS } from '../session/settings.js';
import { getAudioContext, resumeAudioContext, perceptualGain, onAudioResumed } from './audio-context.js';

const AMBIENT_BASE = 'assets/sounds/ambient/';

export class AmbientPlayer {
  constructor() {
    this.audio = null;
    this.source = null;
    this.gain = null;
    this.trackKey = null;
    this.volume = 0;
    this._retry = null;
    // Quando il contesto audio torna attivo dopo una sospensione o
    // un'interruzione (su iPhone: la dettatura col microfono), la traccia
    // collegata al vecchio grafo restava muta e poi ripartiva inceppata
    // ("disco rotto", presentazione del 21/11/2026). Si fa ripartire la
    // traccia dallo stesso punto (vedi _rebuild). Ascoltatore attivo solo
    // mentre la musica suona.
    this._unsubscribe = null;
  }

  get isPlaying() {
    return Boolean(this.audio);
  }

  // trackKey: chiave in AMBIENT_TRACKS (es. 'nessuna', 'newage')
  play(trackKey, volume) {
    this.stop();
    const track = AMBIENT_TRACKS[trackKey];
    if (!track || !track.file) return;
    this.trackKey = trackKey;
    this.volume = volume;
    this._unsubscribe = onAudioResumed(() => this._rebuild());
    this._start(track.file);
  }

  _start(file) {
    try {
      const audio = new Audio(AMBIENT_BASE + file);
      audio.loop = true;
      audio.preload = 'auto';
      this.audio = audio;
      const ctx = getAudioContext();
      if (ctx && typeof ctx.createMediaElementSource === 'function') {
        resumeAudioContext();
        this.source = ctx.createMediaElementSource(audio);
        this.gain = ctx.createGain();
        this.source.connect(this.gain).connect(ctx.destination);
      }
      this.setVolume(this.volume);
      audio.play().catch(() => this._retryOnNextGesture(audio));
    } catch {
      // riproduzione audio non disponibile: non blocca la partita
      this.stop();
    }
  }

  // Si riusa lo stesso elemento (pausa, riposizionamento, play): un elemento
  // nuovo, fuori da un gesto, verrebbe bloccato dall'autoplay di iOS.
  // Il riposizionamento svuota i buffer che si ripetevano "a disco rotto".
  _rebuild() {
    const audio = this.audio;
    if (!audio || !this.trackKey) return;
    try {
      const position = audio.currentTime || 0;
      audio.pause();
      audio.currentTime = position;
    } catch {
      // posizione non impostabile: riparte da dove si trova
    }
    this.setVolume(this.volume);
    audio.play().catch(() => this._retryOnNextGesture(audio));
  }

  diagnostics() {
    if (!this.audio) return 'musica ferma';
    const a = this.audio;
    return `musica ${this.trackKey}, ${a.paused ? 'in pausa' : 'in riproduzione'}, secondo ${Math.round(a.currentTime || 0)}, pronta ${a.readyState}`;
  }

  // Safari su iPhone rifiuta play() se non arriva direttamente da un tocco o
  // da un tasto: succedeva avviando la partita da "Gioca subito", dove la
  // partita parte dopo il dialogo del colore, e la musica si sentiva solo
  // nelle anteprime. Se il primo tentativo viene rifiutato si riprova al
  // primo gesto successivo (tipicamente il primo tasto della prima mossa).
  _retryOnNextGesture(audio) {
    this._clearRetry();
    // Prima il tentativo era uno solo: se anche quello falliva la musica
    // restava muta per tutta la partita. Ora si riprova a ogni gesto finché
    // non parte. 'input' copre chi gioca con la dettatura.
    const events = ['keydown', 'pointerdown', 'touchend', 'click', 'input'];
    let trying = false;
    const handler = () => {
      if (this.audio !== audio) {
        this._clearRetry();
        return;
      }
      if (trying) return;
      trying = true;
      resumeAudioContext();
      audio
        .play()
        .then(() => {
          if (this.audio === audio) this._clearRetry();
        })
        .catch(() => {})
        .finally(() => {
          trying = false;
        });
    };
    events.forEach((type) => document.addEventListener(type, handler, { capture: true, passive: true }));
    this._retry = () => events.forEach((type) => document.removeEventListener(type, handler, { capture: true }));
  }

  _clearRetry() {
    if (this._retry) this._retry();
    this._retry = null;
  }

  setVolume(volume) {
    this.volume = volume;
    const g = perceptualGain(volume);
    if (this.gain) {
      this.gain.gain.value = g;
    } else if (this.audio) {
      this.audio.volume = g;
    }
  }

  stop() {
    if (this._unsubscribe) this._unsubscribe();
    this._unsubscribe = null;
    this._clearRetry();
    this.trackKey = null;
    if (this.audio) {
      this.audio.pause();
      try {
        // Ferma anche lo scaricamento della traccia (alcuni MB).
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        // niente da fermare
      }
    }
    try {
      if (this.source) this.source.disconnect();
      if (this.gain) this.gain.disconnect();
    } catch {
      // già scollegati
    }
    this.audio = null;
    this.source = null;
    this.gain = null;
  }
}
