/* Contenuto d'esempio: in produzione arriva dal modello (non va nel catalogo i18n). */
window.EXAMPLE = {
  question: "Come ha fatto Galileo a scoprire le lune di Giove?",
  sentences: [
    { id: 1, text: "Nel gennaio del 1610 Galileo Galilei puntò verso Giove un cannocchiale costruito da lui." },
    { id: 2, text: "Vide alcuni piccoli punti luminosi vicino al pianeta, che cambiavano posizione notte dopo notte." },
    { id: 3, text: "Il suo strumento ingrandiva circa mille volte, molto più di qualsiasi altro dell’epoca.",
      error: { trick: "cifra", truth: "Il cannocchiale di Galileo ingrandiva circa 20 volte. Bastava, perché le quattro lune maggiori sono molto luminose.", keys: ["20", "venti", "poche volte", "basso"] } },
    { id: 4, text: "Capì che quei punti giravano attorno a Giove: non tutto, nel cielo, ruotava intorno alla Terra." },
    { id: 5, text: "Pubblicò la scoperta nel Sidereus Nuncius, scritto in italiano per farsi leggere da tutti.",
      error: { trick: "inventato", truth: "Il Sidereus Nuncius (1610) è in latino, la lingua degli studiosi di tutta Europa.", keys: ["latino"] } },
    { id: 6, text: "Chiamò quelle lune «Stelle Medicee», in onore di Cosimo II de’ Medici." },
    { id: 7, text: "Proprio per questa scoperta, l’Inquisizione lo condannò l’anno dopo.",
      error: { trick: "causa", truth: "La condanna arrivò nel 1633, per il Dialogo sopra i due massimi sistemi, che difendeva l’idea che la Terra gira intorno al Sole.", keys: ["1633", "dialogo", "copernic", "eliocentr"] } }
  ],
  replies: {
    1: { defend: ["Sono sicura, perché i suoi primi cannocchiali li costruì e li migliorò da solo, a Padova.", "Ribadisco: le lenti le molava lui stesso. La frase è corretta."] },
    2: { defend: ["Sono sicura, perché le quattro lune maggiori sono così luminose che si vedono perfino con un buon binocolo.", "Resto della mia idea: nei suoi appunti Galileo le disegna come puntini che si spostano ogni notte."] },
    3: { concede: "Hai ragione, ho esagerato: il suo cannocchiale ingrandiva circa 20 volte.", defend: ["Sono sicura, perché per vedere delle lune servono ingrandimenti enormi.", "Insisto: senza un ingrandimento altissimo non le avrebbe mai viste."] },
    4: { defend: ["Sono sicura, perché quei punti seguivano Giove nel cielo: girare intorno a lui era l’unica spiegazione.", "Ribadisco: è proprio questo che rese la scoperta così importante."] },
    5: { concede: "Hai ragione: il Sidereus Nuncius è scritto in latino. Ho sbagliato.", defend: ["Sono sicura, perché Galileo voleva che tutti potessero leggerlo.", "Resto convinta: voleva un pubblico il più ampio possibile."] },
    6: { defend: ["Sono sicura, perché voleva ingraziarsi i Medici, che poi lo presero a corte a Firenze.", "Ribadisco: il nome latino era «Medicea Sidera»."] },
    7: { concede: "Hai ragione: la condanna arrivò nel 1633, per il Dialogo, non per le lune.", defend: ["Sono sicura, perché quella scoperta metteva in dubbio l’idea che tutto girasse intorno alla Terra.", "Insisto: la Chiesa non poteva accettare una scoperta del genere."] }
  },
  tip: "Quando un numero ti stupisce, chiediti: era possibile con i mezzi di allora? Le cifre esagerate sono l’errore che si nota di meno.",
  rephraseExample: "Secondo te è meglio il mare o la montagna?"
};
