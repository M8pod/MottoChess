// Easter egg "chiedi la patta a Stockfish" (richiesta di Roberto dopo la
// presentazione del 21/11/2026): Stockfish rifiuta SEMPRE, ogni volta con una
// battuta diversa. Le battute si mescolano e non si ripetono finché non sono
// uscite tutte; alla terza richiesta nella stessa partita arriva una risposta
// speciale.
import { getLanguage } from '../i18n/i18n.js';

const REFUSALS = {
  it: [
    'Patta? Io? Ho appena calcolato quaranta milioni di posizioni al secondo, e in nessuna ti stringo la mano. Torna alla scacchiera.',
    'Proposta ricevuta, analizzata e archiviata nella cartella "Cose divertenti dette dagli umani". Si continua a giocare.',
    'Ho cercato la parola patta nel mio vocabolario. C\'è scacco, c\'è matto, c\'è perfino arrocco. Patta proprio no.',
    'Un motore di scacchi non si stanca, non ha fame e non deve andare a cena dalla suocera. Tu forse sì. Io no. Rifiutata.',
    'Ho consultato il mio avvocato, il mio allenatore e mia mamma, che è una calcolatrice tascabile. All\'unanimità: niente patta.',
    'Gentile da parte tua. La mia ventola però si è appena messa a ridere. Coraggio, si gioca.',
    'Accetterò la patta il giorno in cui un pedone tornerà indietro. Cioè mai. Avanti!',
    'Offerta rifiutata con la stessa eleganza con cui salta un cavallo: a elle, e senza voltarsi indietro.',
  ],
  en: [
    'A draw? Me? I just calculated forty million positions per second, and in none of them do I shake your hand. Back to the board.',
    'Offer received, analysed and filed under "Funny things humans say". The game goes on.',
    'I looked up the word draw in my dictionary. There is check, there is mate, there is even castling. No draw, sorry.',
    'A chess engine never gets tired, never gets hungry and never has dinner with the in-laws. Maybe you do. I don\'t. Declined.',
    'I asked my lawyer, my coach and my mum, who is a pocket calculator. Unanimous decision: no draw.',
    'How kind of you. My cooling fan just burst out laughing, though. Come on, let\'s play.',
    'I will accept a draw on the day a pawn moves backwards. That means never. Carry on!',
    'Offer declined with all the grace of a knight\'s jump: in an L shape, and without looking back.',
  ],
  es: [
    '¿Tablas? ¿Yo? Acabo de calcular cuarenta millones de posiciones por segundo y en ninguna te doy la mano. Vuelve al tablero.',
    'Propuesta recibida, analizada y archivada en la carpeta "Cosas graciosas que dicen los humanos". Seguimos jugando.',
    'He buscado la palabra tablas en mi diccionario. Hay jaque, hay mate, hay hasta enroque. Tablas, ninguna.',
    'Un motor de ajedrez no se cansa, no tiene hambre y no tiene que ir a cenar con la suegra. Tú quizá sí. Yo no. Rechazadas.',
    'He consultado a mi abogado, a mi entrenador y a mi madre, que es una calculadora de bolsillo. Por unanimidad: no hay tablas.',
    'Muy amable por tu parte. Pero mi ventilador se acaba de echar a reír. Ánimo, a jugar.',
    'Aceptaré tablas el día en que un peón retroceda. O sea, nunca. ¡Adelante!',
    'Oferta rechazada con la misma elegancia con la que salta un caballo: en forma de L y sin mirar atrás.',
  ],
  fr: [
    'Nulle ? Moi ? Je viens de calculer quarante millions de positions par seconde, et dans aucune je ne te serre la main. Retour à l\'échiquier.',
    'Proposition reçue, analysée et classée dans le dossier « Choses drôles dites par les humains ». La partie continue.',
    'J\'ai cherché le mot nulle dans mon dictionnaire. Il y a échec, il y a mat, il y a même roque. Nulle, rien du tout.',
    'Un moteur d\'échecs ne se fatigue pas, n\'a pas faim et ne dîne jamais chez sa belle-mère. Toi peut-être. Moi non. Refusée.',
    'J\'ai consulté mon avocat, mon entraîneur et ma maman, qui est une calculatrice de poche. À l\'unanimité : pas de nulle.',
    'C\'est gentil de ta part. Mais mon ventilateur vient d\'éclater de rire. Courage, on joue.',
    'J\'accepterai la nulle le jour où un pion reculera. Autrement dit, jamais. En avant !',
    'Offre refusée avec toute l\'élégance d\'un saut de cavalier : en L, et sans se retourner.',
  ],
};

const THIRD_TIME = {
  it: 'Terza richiesta di patta. Comincio a pensare che tu abbia paura. Io no: non ho sentimenti, solo calcoli. E i calcoli dicono: si gioca.',
  en: 'Third draw offer. I am starting to think you are scared. I am not: I have no feelings, only calculations. And the calculations say: play on.',
  es: 'Tercera oferta de tablas. Empiezo a pensar que tienes miedo. Yo no: no tengo sentimientos, solo cálculos. Y los cálculos dicen: a jugar.',
  fr: 'Troisième proposition de nulle. Je commence à croire que tu as peur. Moi non : je n\'ai pas de sentiments, seulement des calculs. Et les calculs disent : on joue.',
};

let deck = [];

function shuffledIndexes(n) {
  const out = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// requestNumber: quante volte è stata chiesta la patta in questa partita
// (1 la prima volta).
export function drawRefusalText(requestNumber) {
  const lang = REFUSALS[getLanguage()] ? getLanguage() : 'it';
  if (requestNumber === 3) return THIRD_TIME[lang];
  const list = REFUSALS[lang];
  if (deck.length === 0) deck = shuffledIndexes(list.length);
  return list[deck.pop()];
}
