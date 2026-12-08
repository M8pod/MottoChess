// Modalità arbitro, passo 1: preparazione della partita.
// Per ora si apre solo da Impostazioni (ultima voce): andrà nel menu iniziale
// quando Roberto l'avrà provata con altri arbitri (decisione dell'8/12/2026).
import { t } from '../../i18n/i18n.js';
import { PIECE_SET_CHOICES, hasPlaceholderArt } from '../../themes/pieces.js';
import { ArbiterGame } from '../../arbiter/arbiter-game.js';
import {
  loadArbiterPrefs, saveArbiterPrefs, loadNames, rememberNames, saveArbiterGame, loadArbiterGame,
} from '../../arbiter/arbiter-store.js';
import { askConfirmation } from '../modal.js';

let datalistCounter = 0;

// Campo di testo con i suggerimenti dei nomi già usati.
function textField(labelText, value, suggestions = [], { type = 'text', autocomplete = 'off', hint = '' } = {}) {
  const div = document.createElement('div');
  div.className = 'field';
  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = type;
  input.value = value || '';
  input.autocomplete = autocomplete;
  if (suggestions.length) {
    datalistCounter += 1;
    const list = document.createElement('datalist');
    list.id = `arbiter-list-${datalistCounter}`;
    suggestions.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s;
      list.appendChild(opt);
    });
    input.setAttribute('list', list.id);
    div.appendChild(list);
  }
  label.appendChild(input);
  div.appendChild(label);
  if (hint) {
    const p = document.createElement('p');
    p.className = 'field-hint';
    p.textContent = hint;
    div.appendChild(p);
  }
  return { div, input };
}

function numberField(labelText, value, { min = 0, max = 600 } = {}) {
  const div = document.createElement('div');
  div.className = 'field';
  const label = document.createElement('label');
  label.textContent = labelText;
  const input = document.createElement('input');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  label.appendChild(input);
  div.appendChild(label);
  return { div, input };
}

function fieldset(legendText) {
  const fs = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = legendText;
  fs.appendChild(legend);
  return fs;
}

function radioGroup(name, legendText, choices, current) {
  const fs = document.createElement('fieldset');
  fs.className = 'field nested-fieldset';
  const legend = document.createElement('legend');
  legend.textContent = legendText;
  fs.appendChild(legend);
  const inputs = [];
  choices.forEach(([value, text]) => {
    const label = document.createElement('label');
    label.className = 'radio-row';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = value;
    input.checked = value === current;
    label.append(input, ` ${text}`);
    fs.appendChild(label);
    inputs.push(input);
  });
  return { fs, value: () => (inputs.find((i) => i.checked) || inputs[0]).value, inputs };
}

function checkbox(text, checked) {
  const label = document.createElement('label');
  label.className = 'checkbox-row';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = Boolean(checked);
  label.append(input, ` ${text}`);
  return { label, input };
}

export function renderArbiterSetupScreen(container, ctx) {
  const { navigate } = ctx;
  const prefs = loadArbiterPrefs();
  const names = loadNames();
  container.innerHTML = '';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'back-link';
  backBtn.textContent = `← ${t('Torna alle impostazioni')}`;
  backBtn.addEventListener('click', () => navigate('settings'));
  container.appendChild(backBtn);

  const h2 = document.createElement('h2');
  h2.textContent = t('Arbitra una partita');
  container.appendChild(h2);

  const intro = document.createElement('p');
  intro.textContent = t('Modalità in prova. Tu inserisci le mosse che senti dai giocatori; l\'app tiene i due orologi, controlla le regole e prepara il report.');
  container.appendChild(intro);

  // Avviso sugli auricolari (decisione dell'8/12/2026).
  const headphones = document.createElement('p');
  headphones.className = 'arbiter-warning';
  headphones.textContent = t('Usa gli auricolari: in vivavoce i giocatori sentono anche lo screen reader. Se esci dall\'app per passare a WhatsApp, gli orologi restano giusti, ma gli avvisi del tempo arrivano quando torni.');
  container.appendChild(headphones);

  const form = document.createElement('form');

  // --- Torneo ---
  const eventFs = fieldset(t('Torneo'));
  const tournament = textField(t('Nome del torneo'), prefs.tournament, names.tournaments);
  const round = textField(t('Turno'), '', [], { hint: t('Facoltativo, per esempio 3.') });
  const board = textField(t('Tavolo o sala'), '', [], { hint: t('Facoltativo.') });
  const site = textField(t('Luogo'), prefs.site || t('Stanza WhatsApp'), names.sites);
  eventFs.append(tournament.div, round.div, board.div, site.div);

  // --- Giocatori ---
  const playersFs = fieldset(t('Giocatori'));
  const white = textField(t('Nome del bianco'), '', names.players);
  const black = textField(t('Nome del nero'), '', names.players);
  const whiteEmail = textField(t('Email del bianco (facoltativa)'), '', [], { type: 'email', autocomplete: 'email' });
  const blackEmail = textField(t('Email del nero (facoltativa)'), '', [], { type: 'email', autocomplete: 'email' });
  playersFs.append(white.div, black.div, whiteEmail.div, blackEmail.div);

  // --- Arbitro ---
  const arbiterFs = fieldset(t('Arbitro'));
  const arbiter = textField(t('Nome dell\'arbitro'), prefs.arbiter, names.arbiters);
  const arbiterEmail = textField(t('Email per il report ufficiale'), prefs.arbiterEmail, [], {
    type: 'email', autocomplete: 'email', hint: t('La tua o quella del torneo: lì va sempre il report.'),
  });
  arbiterFs.append(arbiter.div, arbiterEmail.div);

  // --- Cadenza ---
  const timeFs = fieldset(t('Cadenza, uguale per i due giocatori'));
  const minutes = numberField(t('Minuti per giocatore'), prefs.minutes, { min: 1, max: 600 });
  const increment = numberField(t('Secondi di incremento a ogni mossa'), prefs.incrementSec, { min: 0, max: 300 });
  timeFs.append(minutes.div, increment.div);

  // --- Mosse illegali ---
  const illegalFs = fieldset(t('Mosse illegali dei giocatori'));
  const illegalRule = radioGroup('arb-illegal', t('Regola'), [
    ['count', t('Solo segnalazione e conteggio')],
    ['fide', t('Regolamento FIDE: 2 minuti all\'avversario al primo tentativo, partita persa al secondo')],
    ['custom', t('Regola dell\'arbitro')],
  ], prefs.illegalRule);
  const customPenalty = numberField(t('Minuti di penalità (all\'avversario)'), prefs.customPenaltyMin, { min: 0, max: 60 });
  const customMax = numberField(t('Tentativi che fanno perdere la partita'), prefs.customMaxIllegal, { min: 1, max: 20 });
  const customBox = document.createElement('div');
  customBox.append(customPenalty.div, customMax.div);
  const syncCustom = () => { customBox.hidden = illegalRule.value() !== 'custom'; };
  illegalRule.inputs.forEach((i) => i.addEventListener('change', syncCustom));
  syncCustom();
  illegalFs.append(illegalRule.fs, customBox);

  // --- Avvisi sul tempo ---
  const alertsFs = fieldset(t('Avvisi sul tempo'));
  const alertsOn = checkbox(t('Avvisi sul tempo di ciascun giocatore'), prefs.alertsOn);
  const alertBoxes = [
    ['p50', t('Quando resta il 50 per cento')],
    ['p20', t('Quando resta il 20 per cento')],
    ['p5', t('Quando resta il 5 per cento')],
    ['min1', t('Quando resta un minuto')],
  ].map(([key, text]) => ({ key, ...checkbox(text, prefs.alerts[key]) }));
  const alertList = document.createElement('div');
  alertList.className = 'nested-options';
  alertBoxes.forEach((b) => alertList.appendChild(b.label));
  const syncAlerts = () => { alertList.hidden = !alertsOn.input.checked; };
  alertsOn.input.addEventListener('change', syncAlerts);
  syncAlerts();
  alertsFs.append(alertsOn.label, alertList);

  // --- Lettura delle mosse ---
  const readFs = fieldset(t('Lettura delle mosse'));
  const moveReading = radioGroup('arb-reading', t('Come si leggono le mosse'), [
    ['compatta', t('Compatta, per chi è veloce: cavallo Firenze 3, prende Empoli 5')],
    ['estesa', t('Estesa, per chi comincia: bianco, cavallo da Genova 1 a Firenze 3')],
  ], prefs.moveReading);
  const fileNames = radioGroup('arb-files', t('Colonne'), [
    ['citta', t('Con le città (consigliato): Empoli 4')],
    ['lettere', t('Solo lettere: e 4')],
  ], prefs.fileNames);
  readFs.append(moveReading.fs, fileNames.fs);

  // --- Suoni e set ---
  const soundFs = fieldset(t('Suoni e pezzi'));
  const silent = checkbox(t('Modalità silenziosa: niente suoni né musica, solo lo screen reader'), prefs.silent);
  const setDiv = document.createElement('div');
  setDiv.className = 'field';
  const setLabel = document.createElement('label');
  setLabel.textContent = t('Set di pezzi');
  const setSelect = document.createElement('select');
  PIECE_SET_CHOICES.filter((c) => c.available && !hasPlaceholderArt(c.value)).forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.value;
    opt.textContent = t(c.label);
    if (c.value === prefs.pieceSet) opt.selected = true;
    setSelect.appendChild(opt);
  });
  setLabel.appendChild(setSelect);
  setDiv.appendChild(setLabel);
  soundFs.append(silent.label, setDiv);

  const startBtn = document.createElement('button');
  startBtn.type = 'submit';
  startBtn.className = 'primary-button';
  startBtn.textContent = t('Avvia la partita');

  const errorP = document.createElement('p');
  errorP.className = 'status-message';
  errorP.setAttribute('role', 'alert');

  form.append(eventFs, playersFs, arbiterFs, timeFs, illegalFs, alertsFs, readFs, soundFs, errorP, startBtn);
  container.appendChild(form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = (input, fallback) => {
      const n = Math.round(Number(input.value));
      return Number.isFinite(n) ? n : fallback;
    };
    const config = {
      tournament: tournament.input.value.trim(),
      round: round.input.value.trim(),
      board: board.input.value.trim(),
      site: site.input.value.trim(),
      white: white.input.value.trim() || t('Bianco'),
      black: black.input.value.trim() || t('Nero'),
      whiteEmail: whiteEmail.input.value.trim(),
      blackEmail: blackEmail.input.value.trim(),
      arbiter: arbiter.input.value.trim(),
      arbiterEmail: arbiterEmail.input.value.trim(),
      minutes: Math.min(600, Math.max(1, num(minutes.input, 15))),
      incrementSec: Math.min(300, Math.max(0, num(increment.input, 0))),
      illegalRule: illegalRule.value(),
      customPenaltyMin: Math.max(0, num(customPenalty.input, 2)),
      customMaxIllegal: Math.max(1, num(customMax.input, 3)),
      alertsOn: alertsOn.input.checked,
      alerts: Object.fromEntries(alertBoxes.map((b) => [b.key, b.input.checked])),
      silent: silent.input.checked,
      pieceSet: setSelect.value,
      moveReading: moveReading.value(),
      fileNames: fileNames.value(),
    };

    // Una partita arbitrata ancora aperta non si perde senza chiederlo.
    const existing = loadArbiterGame();
    if (existing && existing.state && existing.state.started && !existing.state.result) {
      const ok = await askConfirmation({
        titleText: t('C\'è una partita arbitrata non finita'),
        bodyText: t('Se ne inizi una nuova, quella non finita viene cancellata.'),
        confirmLabel: t('Inizia la nuova'),
        cancelLabel: t('Annulla'),
      });
      if (!ok) return;
    }

    saveArbiterPrefs(config);
    rememberNames(config);
    const game = new ArbiterGame(config);
    saveArbiterGame(game.serialize());
    navigate('arbiter', { fresh: true });
  });

  return { destroy() {} };
}
