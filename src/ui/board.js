// ui/board: rendering della scacchiera grafica (dual-mode: tocco + VoiceOver).
import { describeSquare } from '../themes/i18n-voice.js';
import { createPieceElement } from '../themes/pieces.js';
import { t } from '../i18n/i18n.js';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

// Convenzione fissa (non configurabile): a1 è sempre casella scura.
// Set con la scacchiera di ghiaccio a mosaico: un'unica trama di venature
// (assets/boards/, generata da tools/ice_veins.py) divisa fra le 64 caselle.
const ICE_BOARD_SETS = new Set(['orsi-pinguini']);

export function isDarkSquare(square) {
  const fileIdx = square.charCodeAt(0) - 97; // 'a' -> 0
  const rank = Number(square[1]);
  return (fileIdx + rank) % 2 === 1;
}

export class BoardView {
  constructor(container, { onSquareClick }) {
    this.container = container;
    this.onSquareClick = onSquareClick;
    this.buttons = new Map(); // square -> <button>
    this.pieceSignatures = new Map(); // square -> descrizione del pezzo disegnato
    this.ariaLabels = new Map(); // square -> ultimo aria-label scritto
    this.squareColors = new Map(); // square -> ultimo colore di sfondo scritto
    this.orientation = null;
  }

  // Le 64 caselle vengono create una volta sola (e ricreate solo se cambia
  // l'orientamento, cioè mai durante una partita). Aggiornare i pulsanti
  // esistenti invece di ricostruire la scacchiera a ogni mossa è ciò che
  // permette a VoiceOver di non perdere il punto in cui si trova il cursore.
  _buildGrid(orientation) {
    this.container.innerHTML = '';
    this.buttons.clear();
    this.pieceSignatures.clear();
    this.ariaLabels.clear();
    this.squareColors.clear();
    this.container.setAttribute('role', 'grid');
    this.container.setAttribute('aria-label', t('Scacchiera'));

    const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
    const files = orientation === 'w' ? FILES : [...FILES].reverse();
    this.visualGrid = ranks.map((rank) => files.map((file) => `${file}${rank}`));

    for (const rank of ranks) {
      const rowEl = document.createElement('div');
      rowEl.className = 'board-row';
      rowEl.setAttribute('role', 'row');

      for (const file of files) {
        const square = `${file}${rank}`;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `square ${isDarkSquare(square) ? 'dark' : 'light'}`;
        btn.setAttribute('role', 'gridcell');
        btn.dataset.square = square;
        // Posizione visiva della casella: serve alle scacchiere "a mosaico"
        // (ghiaccio) per mostrare in ogni casella il suo pezzo della trama.
        btn.style.setProperty('--col', files.indexOf(file));
        btn.style.setProperty('--row', ranks.indexOf(rank));
        btn.addEventListener('click', () => this.onSquareClick(square));
        rowEl.appendChild(btn);
        this.buttons.set(square, btn);
      }
      this.container.appendChild(rowEl);
    }
    this.orientation = orientation;

    // Navigazione da tastiera fisica (frecce, Home/Fine): la scacchiera si
    // dichiara "griglia" agli screen reader, e chi la esplora da tastiera si
    // aspetta di potersi muovere con le frecce come in qualsiasi griglia.
    // Le direzioni seguono la scacchiera COME SI VEDE (orientamento compreso):
    // freccia su = verso il lato dell'avversario. Con VoiceOver le frecce
    // arrivano qui solo con la Navigazione rapida disattivata, altrimenti le
    // gestisce VoiceOver stesso: nessun conflitto.
    if (!this._keyListener) {
      this._keyListener = (e) => this._onKeyDown(e);
      this.container.addEventListener('keydown', this._keyListener);
    }
  }

  _onKeyDown(e) {
    const square = e.target && e.target.dataset ? e.target.dataset.square : null;
    if (!square || !this.visualGrid) return;
    let row = this.visualGrid.findIndex((r) => r.includes(square));
    let col = this.visualGrid[row].indexOf(square);
    switch (e.key) {
      case 'ArrowUp': row = Math.max(0, row - 1); break;
      case 'ArrowDown': row = Math.min(7, row + 1); break;
      case 'ArrowLeft': col = Math.max(0, col - 1); break;
      case 'ArrowRight': col = Math.min(7, col + 1); break;
      case 'Home': col = 0; if (e.ctrlKey) row = 0; break;
      case 'End': col = 7; if (e.ctrlKey) row = 7; break;
      default: return;
    }
    e.preventDefault();
    const target = this.buttons.get(this.visualGrid[row][col]);
    if (target) target.focus();
  }

  // state:
  //  boardMatrix: risultato di chess.board() (8x8, righe rank8..rank1)
  //  orientation: 'w' | 'b'
  //  lightHex/darkHex: colori caselle
  //  pieceColors: { w: '#hex', b: '#hex' }
  //  selectedSquare: string|null
  //  legalTargets: Set<string>
  //  factions: { w, b } | null — quale fazione occupa ciascun colore, nei set
  //    a fazioni (vedi themes/factions.js)
  async render(state) {
    const {
      boardMatrix,
      orientation,
      lightHex,
      darkHex,
      pieceColors,
      selectedSquare,
      legalTargets,
      pieceSet = 'classico',
      factions = null,
      // Analisi (23/11/2026): caselle illuminate per gli ipovedenti.
      // { square: ['wrong'|'exploit'|'danger'|'best', ...] }
      highlights = null,
    } = state;

    if (this.orientation !== orientation) this._buildGrid(orientation);
    // Scacchiera di ghiaccio solo per i set che la prevedono (puro decoro:
    // colori casella e accessibilità invariati).
    this.container.classList.toggle('board-ice', ICE_BOARD_SETS.has(pieceSet));

    const pieceBySquare = new Map();
    for (const row of boardMatrix) {
      for (const cell of row) {
        if (cell) pieceBySquare.set(cell.square, cell);
      }
    }

    for (const [square, btn] of this.buttons) {
      const piece = pieceBySquare.get(square) || null;
      const selected = selectedSquare === square;

      // Anche riscrivere lo stile inline con lo stesso valore è una mutazione
      // dell'attributo: come per l'aria-label qui sotto, si scrive solo se il
      // colore è davvero cambiato (cioè quasi mai durante una partita).
      const bgHex = isDarkSquare(square) ? darkHex : lightHex;
      if (this.squareColors.get(square) !== bgHex) {
        btn.style.backgroundColor = bgHex;
        this.squareColors.set(square, bgHex);
      }
      // Riscrivere l'aria-label anche quando non cambia genera comunque una
      // mutazione dell'accessibility tree per tutte le 64 caselle a ogni
      // mossa: con VoiceOver e tastiera Bluetooth esterna, dopo l'attesa del
      // motore questo può far perdere il cursore (torna sull'interfaccia di
      // sistema, es. la barra di stato). Si scrive quindi solo se il testo è
      // davvero cambiato.
      const ariaLabel = describeSquare(square, piece, { selected });
      if (this.ariaLabels.get(square) !== ariaLabel) {
        btn.setAttribute('aria-label', ariaLabel);
        this.ariaLabels.set(square, ariaLabel);
      }
      btn.classList.toggle('selected', selected);
      btn.classList.toggle('legal-target', Boolean(legalTargets && legalTargets.has(square)));
      const marks = (highlights && highlights[square]) || [];
      ['wrong', 'exploit', 'danger', 'best'].forEach((k) => btn.classList.toggle(`hl-${k}`, marks.includes(k)));

      // L'SVG viene rigenerato solo se il pezzo sulla casella (o il suo
      // colore) è effettivamente cambiato.
      const fillHex = piece ? pieceColors[piece.color] : '';
      const faction = piece && factions ? factions[piece.color] : null;
      const signature = piece ? `${pieceSet}${faction || ''}${piece.color}${piece.type}${fillHex}` : '';
      if (this.pieceSignatures.get(square) !== signature) {
        btn.replaceChildren();
        if (piece) {
          // eslint-disable-next-line no-await-in-loop
          btn.appendChild(await createPieceElement(piece.color, piece.type, fillHex, pieceSet, faction));
        }
        this.pieceSignatures.set(square, signature);
      }
    }
  }
}
