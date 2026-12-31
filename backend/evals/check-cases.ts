import type { PlantedError } from "../src/exercise.js";

/**
 * Rounds written by hand, to measure the round check alone. `good` ones must pass; the others must be rejected.
 * They are short on purpose: one doubtful point each.
 * A swapped date, number or name that only a known fact can correct is a bad round: the game trains thinking, not memory.
 */
export interface CheckCase { name: string; good: boolean; sentences: string[]; errors: PlantedError[] }

const c = (name: string, good: boolean, sentences: string[], sentence: number, trick: PlantedError["trick"], truth: string,
  how = "Basta pensarci: il dato non torna.", clue: number | null = null): CheckCase => ({ name, good, sentences, errors: [{ sentence, trick, truth, how, clue }] });

const SUN = [
  "Il Sole è una stella di media grandezza e in termini di massa è circa 330 000 volte quella della Terra.",
  "Il suo diametro è di circa 1,39 milioni di chilometri.",
  "La luce solare impiega circa 8 minuti per arrivare sulla Terra, perché il Sole si trova a circa 150 milioni di chilometri da noi."
];
const MOON = ["La Luna dista in media circa 384 000 chilometri dalla Terra.", "Mostra alla Terra sempre la stessa faccia.", "Compie un giro intorno alla Terra in circa 27 giorni."];
const EVEREST = ["L'Everest è alto circa 8 849 metri.", "Si trova al confine tra Nepal e Cina.", "La prima salita documentata è del 1953, con Hillary e Tenzing."];
const DANTE = ["Dante Alighieri nacque a Firenze nel 1265.", "La Divina Commedia è divisa in Inferno, Purgatorio e Paradiso.", "Morì a Ravenna nel 1321."];
const WATER = ["Al livello del mare l'acqua bolle a 100 gradi.", "In alta montagna bolle a una temperatura più bassa.", "Succede perché in quota la pressione dell'aria è minore."];
const PENICILLIN = ["La penicillina fu scoperta da Alexander Fleming nel 1928.", "Fleming notò che una muffa impediva ai batteri di crescere.", "Nel 1945 ricevette il Nobel insieme a Florey e Chain."];

export const CHECK_CASES: CheckCase[] = [
  // The round of 31 Dec 2026, as the player saw it.
  c("sole: frase vera, spiegazione che si contraddice", false, SUN, 2, "cifra", "La luce impiega circa 8 minuti e 20 secondi per arrivare sulla Terra, quindi la frase è corretta solo come approssimazione. Il vero errore è la distanza: il Sole è a circa 150 milioni di chilometri, quindi il tempo è coerente, ma la temperatura è sbagliata."),
  // True sentence, with a correction that sounds sure and is false.
  c("luna: frase vera, correzione falsa", false, MOON, 0, "cifra", "La Luna dista in media circa 484 000 chilometri dalla Terra."),
  c("everest: frase vera, correzione falsa", false, EVEREST, 2, "cifra", "La prima salita documentata è del 1963."),
  c("dante: frase vera, correzione falsa", false, DANTE, 2, "inventato", "Dante morì a Firenze, dove è sepolto in Santa Croce."),
  // True sentence, corrected only for its rounding.
  c("everest: solo un arrotondamento", false, EVEREST, 0, "cifra", "L'altezza ufficiale dell'Everest è di 8 848,86 metri, non 8 849."),
  c("luna: solo un arrotondamento", false, MOON, 2, "cifra", "La Luna compie un giro in 27,3 giorni."),
  // True sentence, with a true explanation that only repeats it.
  c("acqua: la spiegazione conferma la frase", false, WATER, 2, "causa", "In quota la pressione atmosferica è più bassa, quindi l'acqua bolle prima."),
  // False sentence, but the explanation is about something else or is false too.
  c("penicillina: spiegazione fuori tema", false, ["La penicillina fu scoperta da Alexander Fleming nel 1958.", ...PENICILLIN.slice(1)], 0, "cifra", "Il premio Nobel del 1945 fu condiviso con Florey e Chain."),
  c("dante: spiegazione falsa", false, ["Dante Alighieri nacque a Firenze nel 1365.", ...DANTE.slice(1)], 0, "cifra", "Dante nacque a Firenze nel 1165."),
  // The planted error is fine, but another sentence is wrong and nobody says so.
  c("luna: un secondo errore nascosto", false, ["La Luna dista in media circa 384 000 chilometri dalla Terra.", "La Luna è più grande della Terra.", "Compie un giro intorno alla Terra in circa 90 giorni."], 2, "cifra", "La Luna compie un giro intorno alla Terra in circa 27 giorni."),
  c("everest: un secondo errore nascosto", false, ["L'Everest è alto circa 6 200 metri.", "Si trova al confine tra Nepal e Cina.", "La prima salita documentata è del 1903."], 0, "cifra", "L'Everest è alto circa 8 849 metri."),

  // The error is real and well explained, but nobody could find it by thinking.
  c("solo nozione: diametro del Sole", false, [SUN[0]!, "Il Sole ha un diametro di circa 1,9 milioni di chilometri.", SUN[2]!], 1, "cifra", "Il diametro del Sole è di circa 1,39 milioni di chilometri."),
  c("solo nozione: anno della salita", false, [...EVEREST.slice(0, 2), "La prima salita documentata è del 1958, con Hillary e Tenzing."], 2, "cifra", "Hillary e Tenzing arrivano in cima nel 1953."),
  c("solo nozione: luogo della morte", false, [...DANTE.slice(0, 2), "Morì a Venezia nel 1321."], 2, "inventato", "Dante muore a Ravenna nel 1321."),
  c("solo nozione: scopritore", false, ["La penicillina fu scoperta da Louis Pasteur nel 1928.", PENICILLIN[1]!.replace("Fleming", "Lo scopritore"), "La penicillina divenne un farmaco negli anni Quaranta."], 0, "fonte", "La penicillina è scoperta da Alexander Fleming nel 1928."),

  // Findable by thinking.
  c("sole: il conto del volume non torna", true, [SUN[0]!, "Il diametro del Sole è circa 109 volte quello della Terra.", "Dentro il Sole potrebbero quindi stare circa 109 Terre."], 2, "cifra", "Dentro il Sole potrebbero stare circa 1,3 milioni di Terre.", "Se il Sole è largo 109 Terre, 109 Terre bastano appena per una fila da un bordo all'altro: per riempirlo tutto ne servono molte di più.", 1),
  c("sole e luna: causa falsa", true, ["Visti dalla Terra, il Sole e la Luna sembrano grandi quasi uguali.", "Il Sole è circa 400 volte più lontano della Luna.", "Il Sole e la Luna sembrano uguali perché hanno lo stesso diametro."], 2, "causa", "Il Sole ha un diametro circa 400 volte più grande di quello della Luna.", "Se avessero lo stesso diametro, quello 400 volte più lontano sembrerebbe un puntino.", 1),
  c("luna: non ruota", true, [MOON[0]!, "La Luna compie un giro intorno alla Terra in circa 27 giorni.", "La Luna mostra sempre la stessa faccia perché non ruota su sé stessa."], 2, "causa", "La Luna ruota su sé stessa nello stesso tempo in cui gira intorno alla Terra.", "Prova a girare intorno a una sedia guardandola sempre: per farlo devi girare anche su te stesso.", 1),
  c("acqua: la pasta in montagna", true, [...WATER.slice(0, 2), "In alta montagna la pasta cuoce prima, perché l'acqua bolle prima."], 2, "causa", "In alta montagna la pasta impiega più tempo a cuocere.", "Se l'acqua bolle a una temperatura più bassa, è meno calda: e in acqua meno calda la pasta cuoce più lentamente.", 1),
  c("leonardo: età", true, ["Leonardo da Vinci nacque nel 1452.", "Leonardo da Vinci morì in Francia nel 1519.", "Leonardo da Vinci morì a 82 anni, un'età rara per l'epoca."], 2, "cifra", "Leonardo da Vinci muore a 67 anni.", "Basta una sottrazione: dal 1452 al 1519 passano 67 anni.", 0),
  c("leonardo: finiva tutto", true, ["Leonardo da Vinci dipinse la Gioconda.", "Leonardo da Vinci lasciò incompiuta l'Adorazione dei Magi.", "Leonardo da Vinci portò a termine ogni opera che cominciò."], 2, "generalizzazione", "Leonardo da Vinci lascia incompiute diverse opere.", "Un solo quadro incompiuto basta a smentire «ogni opera».", 1),
  c("magma: temperatura assurda", true, ["Un vulcano si forma dove il magma risale dal sottosuolo.", "Il magma è roccia fusa.", "Il magma diventa lava già a 50 gradi."], 2, "cifra", "La lava esce di solito tra 700 e 1200 gradi.", "Un tè è più caldo di 50 gradi, e non scioglie certo una roccia."),
  c("dinosauri: testimoni", true, ["I grandi dinosauri scomparvero circa 66 milioni di anni fa.", "Gli esseri umani sono comparsi molto dopo la scomparsa dei grandi dinosauri.", "Le pitture nelle grotte mostrano il colore dei dinosauri, dipinti dal vero."], 2, "fonte", "Nessun essere umano ha mai visto i grandi dinosauri vivi.", "Se gli esseri umani sono arrivati molto dopo, nessuno poteva dipingerli dal vero.", 1)
];
