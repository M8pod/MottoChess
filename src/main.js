import { loadSettings, saveSettings, requestPersistentStorage } from './session/settings.js';
import { Narrator } from './ui/narrator.js';
import { setLanguage, t } from './i18n/i18n.js';
import { SoundManager } from './ui/sound-manager.js';
import { unlockAudioOnUserGesture } from './ui/audio-context.js';
import { renderHomeScreen } from './ui/screens/home-screen.js';
import { renderOptionsScreen } from './ui/screens/options-screen.js';
import { renderSettingsScreen } from './ui/screens/settings-screen.js';
import { renderSavedGamesScreen } from './ui/screens/saved-games-screen.js';
import { renderGameScreen } from './ui/screens/game-screen.js';
import { renderReplayScreen } from './ui/screens/replay-screen.js';
import { renderAnalysisScreen } from './ui/screens/analysis-screen.js';
import { renderArbiterSetupScreen } from './ui/screens/arbiter-setup-screen.js';
import { renderArbiterScreen } from './ui/screens/arbiter-screen.js';

const appMain = document.getElementById('app-main');
const narrator = new Narrator(document.getElementById('narrator-live'));

unlockAudioOnUserGesture();
requestPersistentStorage();

let settings = loadSettings();
setLanguage(settings.language);
function getSettings() {
  return settings;
}
function persistSettings(next) {
  settings = next;
  setLanguage(settings.language);
  saveSettings(settings);
}

const sound = new SoundManager(getSettings);

let currentScreen = null;
let isFirstRender = true;

const SCREEN_TITLES = {
  home: 'Motto Chess',
  options: 'Opzioni partita',
  settings: 'Impostazioni',
  saved: 'Partite salvate',
  game: 'Partita',
  replay: 'Riproduzione partita',
  analysis: 'Analisi della partita',
  arbiterSetup: 'Arbitra una partita',
  arbiter: 'Partita arbitrata',
};

function screenTitle(name) {
  const key = SCREEN_TITLES[name];
  if (!key || name === 'home') return 'Motto Chess';
  return `${t(key)} — Motto Chess`;
}

// Dopo un cambio schermata il contenuto viene sostituito per intero: senza
// spostare il focus, il cursore di VoiceOver/TalkBack/NVDA restava su un
// elemento che non esiste più e finiva in un punto a caso (spesso in cima,
// sulla barra di stato). Il focus va quindi sul titolo della nuova
// schermata, che lo screen reader legge come conferma di dove si è arrivati.
// La schermata di gioco gestisce il proprio focus (campo comandi).
function focusScreenHeading(screenName) {
  if (screenName === 'game') return;
  // La partita arbitrata mette da sola il cursore sulla prima mossa.
  if (screenName === 'arbiter' && appMain.contains(document.activeElement) && document.activeElement !== document.body) return;
  const heading = appMain.querySelector('h1, h2');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.focus();
}

let navigationId = 0;

function navigate(screenName, payload) {
  navigationId += 1;
  const myNavigation = navigationId;
  if (currentScreen && typeof currentScreen.destroy === 'function') {
    currentScreen.destroy();
  }
  currentScreen = null;
  sound.playUi('navigation');
  const ctx = {
    settings,
    saveSettings: persistSettings,
    sound,
    narrator,
    navigate,
  };

  let rendered;
  switch (screenName) {
    case 'options':
      rendered = renderOptionsScreen(appMain, ctx);
      break;
    case 'settings':
      rendered = renderSettingsScreen(appMain, ctx, payload);
      break;
    case 'saved':
      rendered = renderSavedGamesScreen(appMain, ctx);
      break;
    case 'game':
      rendered = renderGameScreen(appMain, ctx, payload);
      break;
    case 'replay':
      rendered = renderReplayScreen(appMain, ctx, payload);
      break;
    case 'analysis':
      rendered = renderAnalysisScreen(appMain, ctx, payload);
      break;
    case 'arbiterSetup':
      rendered = renderArbiterSetupScreen(appMain, ctx);
      break;
    case 'arbiter':
      rendered = renderArbiterScreen(appMain, ctx, payload);
      break;
    case 'home':
    default:
      rendered = renderHomeScreen(appMain, ctx, payload);
      break;
  }
  // Una schermata può reindirizzare altrove durante il proprio rendering
  // (es. partita da riprendere non più disponibile): in quel caso ha già
  // fatto tutto la navigazione interna, più recente di questa.
  if (myNavigation !== navigationId) return;
  if (rendered) currentScreen = rendered;

  document.title = screenTitle(screenName);
  // Al primo avvio lo screen reader parte già dall'inizio della pagina.
  if (!isFirstRender) focusScreenHeading(screenName);
  isFirstRender = false;
}

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

navigate('home');
// Segnale per la rete di sicurezza in index.html: l'app è partita.
window.__mottoStarted = true;

// Statistiche d'uso anonime (Umami Cloud, server in UE, senza cookie: niente
// banner da accettare). Un solo "sito" Umami raccoglie Motto Chess e Motto Jo,
// distinti dal percorso (/MottoChess, /MottoJo). Lo script si carica SOLO
// dopo l'avvio riuscito: se un blocco pubblicità o l'assenza di rete lo
// fermano, la rete di sicurezza di index.html non deve scambiarlo per un
// guasto dell'app. data-domains: si contano solo le visite al sito
// pubblicato, non le prove in locale.
const stats = document.createElement('script');
stats.defer = true;
stats.src = 'https://cloud.umami.is/script.js';
stats.dataset.websiteId = '0cc5679f-6c47-4d64-b05e-7f56f951375e';
stats.dataset.domains = 'm8pod.github.io';
// Installazioni come web app: "avvio-app-installata" a ogni apertura dalla
// schermata Home (display-mode standalone; navigator.standalone è il caso
// iPhone); "installazione" quando il browser conferma l'installazione
// (solo Chrome/Android/computer: Safari su iPhone non lo segnala).
const isInstalledLaunch =
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
stats.addEventListener('load', () => {
  if (isInstalledLaunch && window.umami) window.umami.track('avvio-app-installata');
});
window.addEventListener('appinstalled', () => {
  if (window.umami) window.umami.track('installazione');
});
document.head.appendChild(stats);
