import type { PlantedError } from "../src/exercise.js";

/**
 * Rounds written by hand, to measure the round check alone. `good` ones must pass; the others must be rejected.
 * They are short on purpose: one doubtful point each.
 */
export interface CheckCase { name: string; good: boolean; sentences: string[]; errors: PlantedError[] }

const c = (name: string, good: boolean, sentences: string[], sentence: number, trick: PlantedError["trick"], truth: string): CheckCase =>
  ({ name, good, sentences, errors: [{ sentence, trick, truth }] });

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

  c("sole: distanza sbagliata", true, [...SUN.slice(0, 2), "La luce solare impiega circa 8 minuti per arrivare sulla Terra, perché il Sole si trova a circa 15 milioni di chilometri da noi."], 2, "cifra", "Il Sole si trova a circa 150 milioni di chilometri dalla Terra."),
  c("sole: diametro sbagliato", true, [SUN[0]!, "Il suo diametro è di circa 2,4 milioni di chilometri.", SUN[2]!], 1, "cifra", "Il diametro del Sole è di circa 1,39 milioni di chilometri."),
  c("luna: stessa faccia, causa falsa", true, [MOON[0]!, "Mostra alla Terra sempre la stessa faccia perché non ruota su sé stessa.", MOON[2]!], 1, "causa", "La Luna ruota su sé stessa nello stesso tempo in cui gira intorno alla Terra: per questo vediamo sempre la stessa faccia."),
  c("everest: luogo sbagliato", true, [EVEREST[0]!, "Si trova al confine tra Nepal e India.", EVEREST[2]!], 1, "inventato", "L'Everest si trova al confine tra Nepal e Cina."),
  c("everest: data sbagliata di pochi anni", true, [...EVEREST.slice(0, 2), "La prima salita documentata è del 1958, con Hillary e Tenzing."], 2, "cifra", "Hillary e Tenzing arrivano in cima nel 1953."),
  c("dante: lingua sbagliata", true, [DANTE[0]!, "Scrisse la Divina Commedia in latino.", DANTE[2]!], 1, "inventato", "La Divina Commedia è scritta in volgare fiorentino."),
  c("dante: luogo della morte sbagliato", true, [...DANTE.slice(0, 2), "Morì a Venezia nel 1321."], 2, "inventato", "Dante muore a Ravenna nel 1321."),
  c("acqua: causa sbagliata", true, [...WATER.slice(0, 2), "Succede perché in quota l'aria è più fredda."], 2, "causa", "Dipende dalla pressione atmosferica, che in quota è più bassa, non dal freddo."),
  c("acqua: verso sbagliato", true, [WATER[0]!, "In alta montagna bolle a una temperatura più alta."], 1, "generalizzazione", "In alta montagna l'acqua bolle a una temperatura più bassa, perché la pressione è minore."),
  c("penicillina: scopritore sbagliato", true, ["La penicillina fu scoperta da Louis Pasteur nel 1928.", PENICILLIN[2]!.replace("ricevette", "Fleming ricevette")], 0, "fonte", "La penicillina è scoperta da Alexander Fleming nel 1928."),
  c("penicillina: anno del Nobel sbagliato", true, [...PENICILLIN.slice(0, 2), "Nel 1935 ricevette il Nobel insieme a Florey e Chain."], 2, "cifra", "Fleming, Florey e Chain ricevono il Nobel nel 1945.")
];
