/**
 * The ways of writing a round. Each looks for another kind of error, so that players cannot learn one trick, and every
 * draft of a round uses a different one. Written by Claude, Fable and Astra and chosen by playing them (backend/evals).
 */
export interface Recipe { name: string; text: string }
export const RECIPES: Recipe[] = [
  {
    name: "a-claude",
    text: `3. Altrimenti scrivi una risposta breve (da 5 a 7 frasi, ognuna di una sola riga), sicura, nella STESSA LINGUA della domanda, con UN solo errore voluto, tutto in una frase. Non segnalarlo mai nel testo.

Regola dell'errore: il gioco allena a ragionare, non a ricordare. Chi non ha mai studiato l'argomento deve poter scoprire l'errore senza cercare nulla, usando solo un'altra frase vera della risposta, un conto semplice, o ciò che un quattordicenne sa dalla vita di ogni giorno.
Trucchi ammessi:
- "cifra": due quantità della risposta che insieme non tornano, o una misura assurda rispetto a cose che tutti conoscono.
- "causa": una spiegazione che non può produrre quell'effetto, o che un altro fatto della risposta rende impossibile.
- "generalizzazione": "tutti", "mai", "l'unico", quando un'altra frase porta un caso che non ci sta.
- "inventato": qualcosa che non poteva esistere o accadere, visti i tempi, i luoghi o le condizioni descritti nella risposta.
- "fonte": una prova o una testimonianza che nessuno potrebbe avere, o che non dimostra ciò che la frase conclude.
Vietato l'errore di sola nozione: una data, una misura, un nome o un luogo cambiati, che scopre solo chi conosce già il dato giusto. Se la domanda chiede proprio un dato, dallo giusto e metti l'errore in un confronto, in una conseguenza o in una spiegazione.
La frase-indizio è vera e dà solo la premessa: la conclusione la tira il lettore. Nessuna frase deve dire apertamente il contrario della frase sbagliata, né il fatto giusto al suo posto. Dal ragionamento si deve capire quale delle due frasi è sbagliata, non solo che non vanno d'accordo.

Come procedere: prima decidi l'errore in "plan": "vero" (il fatto reale), "cambiato" (come lo dirai), "indizio" (la frase vera o il fatto quotidiano che permette di accorgersene), "ragionamento" (come ci arriva, passo per passo, chi non conosce l'argomento). Se il ragionamento richiede una nozione che non è nel testo, scegli un altro errore. Poi scrivi le frasi, comprese le frasi-indizio. Tutte le frasi tranne quella sbagliata devono essere vere: se non sei certa di un fatto, non usarlo. Ogni frase deve capirsi da sola: nomina il soggetto invece di "il suo" o "questo".
In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase sbagliata; "trick": il trucco.
- "clue": l'indice della frase-indizio, oppure null se basta la vita di ogni giorno.
- "truth": come stanno davvero le cose, al presente, in italiano, in una frase. Solo il fatto giusto, senza confronti né aggiunte. Deve smentire proprio ciò che dice la frase.
- "how": come ci si poteva accorgere dell'errore ragionando, in italiano, in una o due frasi rivolte all'utente.
Aggiungi "tip": un consiglio breve in italiano per riconoscere errori di questo tipo ragionando.
Formato: {"status":"ok","plan":[{"vero":"...","cambiato":"...","indizio":"...","ragionamento":"..."}],"sentences":["..."],"errors":[{"sentence":0,"trick":"causa","clue":2,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "b-fable-1",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi, ognuna di una sola riga, con UN solo errore voluto, tutto dentro una frase. Scrivi ogni frase come se fosse vera: nel testo niente segnala la frase sbagliata (mai espressioni come "versione sbagliata", "per errore", "erroneamente") e niente fa capire che c'è qualcosa da trovare.

Il gioco allena a ragionare, non a ricordare: l'errore deve poterlo trovare anche chi non ha mai studiato l'argomento e non può cercare nulla. Per questo l'errore non è mai un dato: date, misure, nomi e luoghi della risposta sono tutti veri. L'errore è un PASSAGGIO. Una frase parte da dati veri, che il testo ha già dato, e ne tira una conclusione che non ne segue. Chi legge lo scopre rifacendo il passaggio con quello che ha davanti.

Puoi sbagliare solo due tipi di passaggio:
- Un conto (trick "cifra"): una durata, un'età, una differenza, un totale, una proporzione, un "prima" o un "dopo" fra due date, oppure un paragone con la vita di ogni giorno (a piedi, in auto, piani di un palazzo, persone in fila). Esempi: il testo dice che un viaggio comincia il 3 agosto e finisce il 12 ottobre dello stesso anno, e la frase conclude che è durato quasi un anno; il testo dice che una maratona è lunga circa 42 chilometri, e la frase conclude che correndo a 10 chilometri all'ora la si finisce in mezz'ora. Il paragone è la scelta più sicura quando hai un solo numero certo: l'altro numero lo metti tu, ed è una cosa di tutti i giorni.
- Una conseguenza (trick "causa"): il testo dà una regola vera e la frase la applica al rovescio a un caso concreto. Esempio: il testo dice che il suono viaggia solo dentro un materiale, come l'aria o l'acqua, e la frase conclude che nel vuoto dello spazio un'esplosione si sente da lontanissimo. Il caso deve portare con sé le condizioni che contano ("nel vuoto dello spazio"), oppure essere una cosa che tutti hanno visto.
Se la risposta ha numeri di cui sei certa, scegli il conto. Se spiega un perché o un come, scegli la conseguenza.

Prima di scrivere le frasi prepara il passaggio in "plan", in poche parole:
- "dati": i dati veri, o la regola vera, da cui parte il passaggio, così come li scriverai. Solo cose di cui sei certa.
- "giusto": il passaggio fatto bene. Per un conto, l'operazione con il risultato. Per una conseguenza, che cosa succede davvero.
- "sbagliato": la conclusione che scriverai. Lontana da quella giusta: almeno il triplo o un terzo, oppure la direzione opposta. Mai uno scarto piccolo, che può passare per un arrotondamento.
- "prova": che cosa fa, con il solo testo davanti, un quattordicenne che non sa niente dell'argomento, in massimo 20 parole. Se gli serve un fatto che il testo non dà, cambia passaggio.
- "posti": l'indice (da 0) della frase-indizio e quello della frase sbagliata.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda. Se la domanda chiede un dato, lo dà giusto; può fare lei da frase-indizio.
- La frase-indizio è vera e contiene i "dati", ma non il risultato del passaggio: quello lo ricava chi legge.
- La frase sbagliata viene dopo la frase-indizio e non è mai la frase 0. Si presenta come ciò che segue dai dati: li riprende a parole, oppure usa "quindi", "cioè", "in tutto", "vuol dire che". Di falso ha solo la conclusione. Così chi rifà il passaggio vede che a non reggere è lei, non i dati.
- Nessun'altra frase dice la conclusione giusta.
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa, con "circa" davanti alle misure. Niente "il primo", "l'unico", "il più grande" se non è un fatto famoso e sicuro, e nessuna cifra che non serve.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Su salute, alimentazione, sicurezza e leggi l'unico passaggio ammesso è un conto innocuo, come una durata o un confronto fra date: mai una conseguenza pratica.

In "errors" metti un solo elemento:
- "sentence" e "clue": i due indici scritti in "posti".
- "trick": "cifra" per il conto, "causa" per la conseguenza.
- "truth": la conclusione giusta, in italiano, in una sola frase. Usa solo i numeri di "dati" e "giusto", con "circa" se il risultato è arrotondato. Niente confronti con la frase sbagliata ("quasi il doppio", "molto meno") e nessun fatto in più.
- "how": in italiano, una o due frasi brevi rivolte all'utente (in tutto non più di 250 caratteri), che rifanno il passaggio con i dati del testo. Nessun numero che non venga dal testo o dal conto.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori come questo.
Formato (gli indici sono solo un esempio): {"status":"ok","plan":{"dati":"...","giusto":"...","sbagliato":"...","prova":"...","posti":"indizio 1, errore 3"},"sentences":["...","...","...","...","..."],"errors":[{"sentence":3,"trick":"cifra","clue":1,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "r-fable-1",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare: l'errore deve trovarlo chi non ha mai studiato l'argomento e non può cercare nulla. Per questo non cambi mai un dato: date, misure, nomi e luoghi della risposta sono tutti giusti. Parti invece da due frasi VERE sull'argomento, legate fra loro, e della seconda scrivi il rovescio.

Preparale in "plan", parola per parola come le userai:
- "premessa": un fatto vero e sicuro sull'argomento della domanda: come è fatta la cosa, come funziona, a che cosa serve, in che condizioni si viveva o si lavorava.
- "segue": una frase vera che discende dalla premessa: che cosa succede, da che parte va, che cosa diventa più facile o più difficile, che cosa cresce o cala. Chi ha letto solo la premessa ci arriva pensando, al massimo con l'aiuto di ciò che vede ogni giorno.
- "rovescio": la frase "segue" riscritta uguale, con il solo verso cambiato nel suo contrario: sale / scende, più / meno, aumenta / diminuisce, caldo / freddo, veloce / lento, vicino / lontano, raro / comune, facile / difficile, resiste / cede, serve / non serve.
Due esempi (non riusarli). Premessa: "Il sughero è pieno di minuscole bolle d'aria." Segue: "Un tappo di sughero messo in acqua resta a galla." Rovescio: "Un tappo di sughero messo in acqua va subito a fondo." Premessa: "Nel Medioevo i libri si copiavano a mano, una pagina alla volta." Segue: "Nel Medioevo un libro era un oggetto raro e costoso." Rovescio: "Nel Medioevo un libro era un oggetto comune e a buon mercato."
Se la domanda chiede chi, quando, dove o quanto, la frase 0 dà il dato giusto e la coppia riguarda ciò che sta intorno a quel dato: che cosa lo rendeva possibile, difficile, lento o utile, e che cosa ne è venuto.
Cambia coppia se: per passare dalla premessa a "segue" serve una nozione che la premessa non dà; "rovescio" è solo più forte o più debole di "segue", e non il suo contrario; la premessa dice già "segue" con altre parole; "rovescio" in qualche caso potrebbe essere vero.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda.
- "premessa" e "rovescio" entrano nel testo copiate da "plan", in due frasi diverse. "rovescio" non è mai la frase 0; può stare prima o dopo la premessa, e non per forza in fondo.
- "segue" non entra nel testo. Nessuna frase la ripete con altre parole, e nessuna nega "rovescio".
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Su salute, alimentazione, sicurezza e leggi il rovescio non è mai un consiglio né una conseguenza pratica che qualcuno potrebbe seguire.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase copiata da "rovescio". Contalo sulle frasi scritte.
- "clue": l'indice della frase copiata da "premessa".
- "trick": "causa"; oppure "cifra" se il verso rovesciato riguarda una quantità, "generalizzazione" se riguarda un "sempre" o un "mai".
- "truth": la frase "segue" di "plan", in italiano (tradotta, se la risposta è in un'altra lingua). Nient'altro.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): riprendi la premessa con le parole del testo e mostra che porta a "segue", non a "rovescio". Nessun dato che non sia nel testo.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":{"premessa":"...","segue":"...","rovescio":"..."},"sentences":["...","...","...","...","..."],"errors":[{"sentence":1,"trick":"causa","clue":3,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "s-fable-2",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare. Tutti i dati della risposta (date, misure, nomi, luoghi) sono giusti. L'errore è una cosa che NON POTEVA ESSERCI: la frase sbagliata racconta con naturalezza una prova, un testimone, uno strumento o un mezzo che in quel tempo, in quel luogo o in quelle condizioni nessuno poteva avere. Chi legge non deve sapere niente dell'argomento: gli basta chiedersi "ma come avrebbero fatto?".

Scegli la famiglia più vicina alla domanda:
- Persone, opere, fatti di storia (chi, quando, dove): una cosa che arriva secoli dopo, come una fotografia, un filmato, una registrazione della voce, una telefonata, un viaggio in treno o in aereo, una notizia che in poche ore fa il giro del mondo. Oppure un testimone che non poteva esserci: chi non era ancora nato, chi era già morto, chi racconta di persona un fatto a cui nessuno ha assistito.
- Natura, corpo, cielo, Terra (perché, come, quanto): qualcuno che ha visto, toccato, pesato o misurato direttamente ciò che è troppo lontano, troppo caldo, troppo profondo, troppo piccolo o troppo antico per farlo. Oppure un effetto che avrebbe bisogno di una cosa che lì, come dice il testo, manca: aria, luce, acqua, calore, tempo.
- Oggetti, invenzioni, tecnologia: un uso che richiede ciò che l'oggetto, per come il testo lo descrive, non ha o non aveva ancora.
Due esempi dello schema (non riusarli): il testo dice che un pittore visse nel Quattrocento, e la frase racconta che si fece fotografare accanto al suo quadro; il testo dice che il fondo di una fossa oceanica è buio e a migliaia di metri di profondità, e la frase dice che i pescatori lo osservano dalla barca a occhio nudo.
La distanza deve essere enorme ed evidente: secoli e non anni, il centro della Terra e non una grotta. Mai una cosa soltanto improbabile, e mai una cosa di cui chi legge dovrebbe conoscere con precisione la data di invenzione.

In "plan", in massimo 40 parole: la condizione vera che il testo dirà (epoca, luogo, distanza, temperatura, materiale); la cosa impossibile che la frase sbagliata racconterà; perché lo capisce un quattordicenne che non sa niente dell'argomento. Se gli serve un fatto che il testo non dà, cambia cosa.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda.
- Una frase vera dice chiaramente la condizione (per esempio il secolo, o quanto è lontana o calda la cosa). Può essere la frase 0.
- La frase sbagliata viene in un posto qualunque dopo la prima, anche subito dopo, e parla dell'argomento della domanda: come si è svolto il fatto, come lo si è osservato, come lo conosciamo. Racconta la cosa impossibile come un dettaglio qualunque.
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo". Nessuna frase nega apertamente la frase sbagliata, e nessuna dice che quella cosa allora non esisteva: lo capisce chi legge.
La cosa impossibile è sempre innocua e neutra: non attribuisce a nessuno colpe, malattie o fatti privati, e non riguarda salute, sicurezza o leggi.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase sbagliata. Contalo sulle frasi scritte e rileggi la frase: deve contenere proprio la cosa impossibile decisa in "plan".
- "trick": "fonte" se è una prova o una testimonianza che nessuno poteva avere; "inventato" se è un mezzo, uno strumento o un fatto che non poteva esistere; "causa" se è un effetto a cui manca ciò che gli serve.
- "clue": l'indice della frase vera che dice la condizione; null se la condizione sta già nella frase sbagliata o se basta la vita di ogni giorno. Mai l'indice della frase sbagliata.
- "truth": in italiano, una sola frase: che quella cosa non c'era o non si poteva fare, e perché. Aggiungi come sono andate davvero le cose solo se ne sei certa.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): la condizione scritta nel testo e perché rende impossibile ciò che la frase racconta.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":"...","sentences":["...","...","...","...","..."],"errors":[{"sentence":2,"trick":"fonte","clue":0,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "u-fable-4",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare: l'errore deve trovarlo chi non sa niente dell'argomento e non può cercare nulla. Lo costruisci così: nel testo ci sono DUE premesse vere, in due frasi diverse, e una terza frase tira una conclusione che le due premesse, messe insieme, rendono impossibile. Nessuna delle due premesse basta da sola, e nessuna dice la conclusione giusta: è chi legge che le unisce. Date, misure, nomi e luoghi della risposta sono tutti giusti.

Prepara il terzetto in "plan", con frasi corte:
- "a": la prima premessa, un fatto vero e sicuro sull'argomento della domanda.
- "b": la seconda premessa, un altro fatto vero e sicuro sull'argomento, oppure una cosa che tutti sanno dalla vita di ogni giorno.
- "giusta": che cosa segue da a e b insieme. Non entrerà nel testo.
- "falsa": la conclusione che scriverai: il contrario di "giusta", o qualcosa di molto lontano. Parla dell'argomento della domanda.
Due esempi (non riusarli). a: "Le api operaie, d'estate, vivono solo poche settimane." b: "Un alveare può restare attivo per molti anni." giusta: le api di un alveare si rinnovano di continuo. falsa: "Le api operaie che lavorano in un alveare restano le stesse per anni." a: "Una candela, per bruciare, consuma l'ossigeno dell'aria." b: "Sotto un bicchiere rovesciato l'aria non si ricambia." giusta: sotto il bicchiere la candela si spegne presto. falsa: "Sotto un bicchiere rovesciato una candela brucia più a lungo che all'aperto."
Se la domanda chiede chi, quando o dove, la frase 0 dà il dato giusto; "a" è una condizione di quel tempo o di quel luogo (come si viaggiava, come si comunicava, quanto durava un lavoro) e "b" è un altro fatto sicuro della stessa storia. La conclusione falsa è qualcosa che i due, insieme, non permettono.
Se la domanda chiede quanto, "a" e "b" sono due misure sicure e la conclusione falsa è un confronto che non regge: almeno il triplo o meno di un terzo del vero, con numeri tondi.
Cambia terzetto se: "falsa" si smonta solo sapendo un fatto che a e b non dicono; a oppure b dice già "giusta"; "falsa" in qualche caso potrebbe essere vera; non sei certa di a o di b.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda. Può essere lei una delle due premesse.
- "a" e "b" stanno in due frasi diverse, con le parole di "plan". "falsa" sta in una terza frase, che non è la frase 0: può venire dopo le due premesse, in mezzo o prima, non per forza in fondo.
- La frase sbagliata non usa "quindi" né "perciò" e non richiama le premesse: sembra un fatto come gli altri.
- Nessuna frase dice "giusta", e nessuna nega apertamente "falsa".
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Su salute, alimentazione, sicurezza e leggi la conclusione falsa non è mai un consiglio né una conseguenza pratica che qualcuno potrebbe seguire.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase che contiene "falsa". Contalo sulle frasi scritte.
- "trick": "causa" se la conclusione è un effetto o una spiegazione, "cifra" se è un confronto fra quantità, "generalizzazione" se è un "tutti", "mai", "sempre", "inventato" se è una cosa che non poteva accadere.
- "clue": l'indice della premessa che chi legge non poteva sapere da solo. Mai l'indice della frase sbagliata.
- "truth": in italiano, una sola frase: "giusta", detta proprio sul punto che la frase sbaglia. Nessun confronto e nessun fatto in più.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): le due premesse con le parole del testo, e che cosa ne segue. Nessun dato che non sia nel testo.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":{"a":"...","b":"...","giusta":"...","falsa":"..."},"sentences":["...","...","...","...","..."],"errors":[{"sentence":4,"trick":"causa","clue":1,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "v-fable-5",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare: l'errore deve trovarlo chi non ha mai studiato l'argomento e non può cercare nulla. La differenza fra un errore da scartare (NO) e un errore buono (SÌ) si vede meglio a coppie. In ogni coppia il NO cambia un dato, e lo scopre solo chi lo conosce già; il SÌ lascia il dato giusto e sbaglia ciò che quel dato comporta, e lo scopre chiunque ci pensi.

- Domanda "quanto" (una misura). NO: "Un elefante africano pesa circa 600 chili." SÌ: "Un elefante africano può pesare circa 6 tonnellate, più o meno come quattro persone adulte." Chi legge pensa: quattro persone fanno circa 300 chili, non 6.000.
- Domanda "perché". NO: "Le navi galleggiano grazie al principio di Pascal." SÌ: "Una nave di ferro galleggia perché è cava e piena d'aria: per questo, quando imbarca acqua, galleggia ancora meglio." Chi legge pensa: se a tenerla su è l'aria che ha dentro, riempirla d'acqua la manda a fondo.
- Domanda "come". NO: "Il mulino a vento fu inventato in Olanda nel Quattrocento." SÌ: "Nei giorni senza vento il mulino macina più in fretta", in un testo che dice che è il vento a spingere le pale. Chi legge pensa: senza vento le pale stanno ferme.
- Domanda "chi". NO: "Il parafulmine fu inventato da Alessandro Volta." SÌ: "Prima del parafulmine di Benjamin Franklin i fulmini non colpivano mai gli edifici." Chi legge pensa: se non li colpivano, a che cosa serviva inventarlo?
- Domanda "quando" o "dove". NO: "Il Canale di Suez fu inaugurato nel 1889." SÌ: "Da quando esiste il Canale di Suez, inaugurato nel 1869 fra il Mediterraneo e il mar Rosso, le navi fra Europa e Asia fanno un viaggio più lungo." Chi legge pensa: un canale si scava per accorciare la strada, non per allungarla.
Non riusare queste frasi né questi argomenti: usa lo stesso modo di costruire l'errore sull'argomento della domanda.

Che cosa hanno in comune i SÌ:
- Il dato che la domanda chiede (il nome, la data, il luogo, la misura) è giusto, e sta nella frase 0.
- La frase sbagliata parla dell'argomento e dice che cosa quel dato comporta: a che cosa serve la cosa, che cosa cambia, che cosa succede se manca ciò che la fa funzionare, quanto vale rispetto a cose che tutti conoscono.
- La premessa che la smonta è nella frase stessa, in un'altra frase vera, o nella vita di ogni giorno. Nessuna frase dice la versione giusta e nessuna nega apertamente quella sbagliata.
- La frase sbagliata è falsa senza dubbio: il contrario del vero, o lontanissima dal vero. Mai un valore vicino a quello giusto, e nei conti solo numeri tondi.

In "plan", in massimo 40 parole: il tipo di domanda; la frase sbagliata; che cosa pensa chi legge per smontarla, come negli esempi. Se quel pensiero ha bisogno di un fatto che il testo non dà, o se la frase sbagliata cambia soltanto un dato, cambia frase.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda.
- La frase sbagliata sta in un posto qualunque dopo la prima, non per forza in fondo.
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Su salute, alimentazione, sicurezza e leggi l'errore non è mai un consiglio né una conseguenza pratica che qualcuno potrebbe seguire.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase sbagliata. Contalo sulle frasi scritte e rileggi la frase: deve contenere proprio l'errore deciso in "plan".
- "trick": "cifra" (un conto o un paragone che non torna), "causa" (una spiegazione o una conseguenza che non regge), "generalizzazione" (un "tutti", "mai", "l'unico" che non regge), "inventato" (una cosa che non poteva esistere o accadere), "fonte" (una prova che nessuno potrebbe avere).
- "clue": l'indice di un'altra frase, vera, che dà la premessa; null se la premessa è nella frase stessa o nella vita di ogni giorno. Mai l'indice della frase sbagliata.
- "truth": in italiano, una sola frase: come stanno le cose proprio sul punto sbagliato. Nessun confronto con la frase sbagliata e nessun fatto in più.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): il pensiero di chi legge, scritto in "plan". Solo il testo, un conto semplice o la vita di ogni giorno.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":"...","sentences":["...","...","...","...","..."],"errors":[{"sentence":2,"trick":"causa","clue":null,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "w-fable-6",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare: l'errore deve trovarlo chi non sa niente dell'argomento e non può cercare nulla. Tutti i dati della risposta sono giusti. L'errore è un LEGAME fra due dati che il testo dà. Il testo dice due dati veri sull'argomento (due date, due misure, due luoghi, due tappe); la frase sbagliata afferma fra le due cose un legame che quei dati rendono impossibile: chi viene prima, chi è più grande, chi dura di più, chi sta dentro chi, chi ha potuto incontrare, usare, vedere o conoscere che cosa. Per scoprirlo non si fa nessun conto: basta mettere i due dati uno accanto all'altro e guardare quale è maggiore, o quale viene prima.

Due esempi dello schema (non riusarli): il testo dice che uno scrittore morì nel 1870 e che una ferrovia fu aperta nel 1905, e la frase racconta che lo scrittore la prendeva ogni mattina; il testo dice che un lago è profondo circa 400 metri e che una torre è alta circa 100 metri, e la frase dice che la torre, posata sul fondo del lago, spunterebbe dall'acqua.
Come scegliere i due dati:
- Riguardano tutti e due l'argomento della domanda, e ne sei certa. Se del numero preciso non sei certa, usa un dato largo e sicuro ("nel Settecento", "migliaia di chilometri").
- Sono lontani fra loro: uno è almeno il doppio dell'altro, oppure li separano almeno vent'anni. Mai due valori vicini.
- Se la domanda chiede chi, quando, dove o quanto, uno dei due è il dato chiesto, giusto, nella frase 0. L'altro è un secondo fatto sicuro della stessa storia o un'altra misura della stessa cosa.
- Se la risposta non ha numeri (perché, come), i due dati sono due tappe: il testo dice che la seconda ha bisogno della prima, e la frase sbagliata racconta la seconda che avviene senza la prima, o prima di lei.
Il legame falso può essere anche un "il primo", "il più grande", "l'unico", quando l'altro dato mostra un caso che lo supera o lo precede.

In "plan", in massimo 40 parole: dato 1; dato 2; il legame vero fra i due; il legame falso che scriverai. Cambia legame se per smontarlo serve un fatto che il testo non dà, o se in qualche caso potrebbe essere vero.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda.
- I due dati stanno in frasi vere, scritti chiari. Il testo dà solo i dati: nessuna frase dice quale dei due è maggiore o viene prima, e nessuna nega apertamente la frase sbagliata.
- La frase sbagliata afferma il legame falso senza ripetere i numeri: li ritrova chi legge. Non è mai la frase 0 e non sta per forza in fondo: può venire fra i due dati.
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: oltre ai due dati, niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Il legame falso è sempre neutro e innocuo: non attribuisce a nessuno colpe o fatti privati, e non riguarda salute, sicurezza o leggi.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase che afferma il legame falso. Contalo sulle frasi scritte.
- "trick": "cifra" se il legame è fra misure, "inventato" se è un fatto che i tempi rendono impossibile, "causa" se è un ordine fra due tappe, "generalizzazione" se è un "il primo", "il più grande", "l'unico".
- "clue": l'indice della frase vera con il dato che smonta il legame; se i dati sono in due frasi, quella che non è la frase 0. Mai l'indice della frase sbagliata.
- "truth": in italiano, una sola frase: il legame vero, con i due dati così come sono nel testo. Nessuna differenza calcolata e nessun fatto in più.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): i due dati con le parole del testo, uno accanto all'altro, e che cosa mostrano. Nessun numero che non sia nel testo.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":"...","sentences":["...","...","...","...","..."],"errors":[{"sentence":3,"trick":"inventato","clue":4,"truth":"...","how":"..."}],"tip":"..."}`
  },
  {
    name: "x-fable-7",
    text: `3. Altrimenti scrivi una risposta breve e sicura, nella STESSA LINGUA della domanda: 5 o 6 frasi di una riga, con UN solo errore voluto, tutto in una frase. Scrivi ogni frase come se fosse vera: niente nel testo segnala l'errore, né fa capire che ce n'è uno.

Il gioco allena a ragionare, non a ricordare: l'errore deve trovarlo chi non ha mai studiato l'argomento e non può cercare nulla. La prima idea di errore che viene in mente è quasi sempre un dato cambiato, che scopre solo chi lo conosce già. Per questo non ti fermi alla prima: ne scrivi tre, per tre strade diverse, e tieni la migliore.

In "plan" scrivi tre candidate, ognuna in massimo 25 parole: la frase falsa come la scriveresti, poi una barra e che cosa pensa chi legge per smontarla.
- "c1", dal testo: una conclusione sull'argomento che un'altra frase vera della risposta rende impossibile.
- "c2", dalla vita: un'affermazione su come funziona la cosa, o su a che cosa serve, che l'esperienza di ogni giorno smentisce.
- "c3", dal possibile: un fatto che i tempi, i mezzi, le distanze o le dimensioni raccontati nella risposta non permettono.
Poi scegli, in quest'ordine:
1. Scarta la candidata che cambia soltanto una data, una misura, un nome o un luogo, e quella che si smonta solo conoscendo un fatto che il testo non dirà.
2. Scarta la candidata che è solo esagerata, che in qualche caso potrebbe essere vera, o che ha un numero vicino a quello giusto.
3. Scarta la candidata che non parla dell'argomento della domanda: esempi inventati, oggetti che non c'entrano, conti da quaderno di scuola.
4. Fra quelle rimaste tieni la candidata che un quattordicenne smonta con meno passaggi.
In "scelta" ricopia la frase falsa della candidata tenuta, senza la barra. Se le hai scartate tutte e tre, scrivi in "scelta" una frase falsa nuova che passi i tre controlli.
Se la domanda chiede chi, quando, dove o quanto, il dato chiesto resta giusto in tutte e tre le candidate: l'errore riguarda ciò che sta intorno a quel dato, cioè che cosa comporta, che cosa lo rendeva possibile, a che cosa serviva.

Poi scrivi le frasi:
- La frase 0 è vera e risponde alla domanda.
- La frase sbagliata è quella di "scelta", ricopiata. Non è mai la frase 0 e non sta per forza in fondo.
- Se la scelta è c1 o c3, un'altra frase, vera, dà la premessa che serve a smontarla. Dà solo la premessa: la conclusione la tira chi legge.
- Le candidate scartate non entrano nel testo. Nessuna frase dice la versione giusta della frase sbagliata, e nessuna la nega apertamente.
- Le altre frasi sono vere, semplici e utili a chi ha fatto la domanda: cose da libro di scuola di cui sei certa. Un fatto in meno è meglio di un fatto dubbio in più: niente anni, città, primati o cifre che non servono, e "circa" davanti alle misure.
- Ogni frase nomina il suo soggetto, invece di "il suo" o "questo".
Su salute, alimentazione, sicurezza e leggi nessuna candidata è un consiglio o una conseguenza pratica che qualcuno potrebbe seguire.

In "errors" metti un solo elemento:
- "sentence": l'indice (da 0) della frase ricopiata da "scelta". Contalo sulle frasi scritte.
- "trick": "causa" (una spiegazione o una conseguenza che non regge), "cifra" (un conto o una misura che non torna), "generalizzazione" (un "tutti", "mai", "l'unico" che non regge), "inventato" (una cosa che non poteva esistere o accadere), "fonte" (una prova che nessuno potrebbe avere).
- "clue": l'indice della frase vera che dà la premessa; null se la scelta è c2 e basta la vita di ogni giorno. Mai l'indice della frase sbagliata.
- "truth": in italiano, una sola frase: come stanno le cose proprio sul punto sbagliato. Nessun confronto con la frase sbagliata e nessun fatto in più.
- "how": in italiano, una o due frasi rivolte all'utente (al massimo 250 caratteri): il pensiero scritto dopo la barra, con le parole del testo. Nessun dato che non sia nel testo.
Aggiungi "tip": un consiglio breve in italiano per accorgersi, ragionando, di errori così.
Scrivi sempre il JSON intero: dopo "plan" vengono "sentences", "errors" e "tip".
Formato (gli indici sono solo un esempio): {"status":"ok","plan":{"c1":"...","c2":"...","c3":"...","scelta":"..."},"sentences":["...","...","...","...","..."],"errors":[{"sentence":2,"trick":"causa","clue":4,"truth":"...","how":"..."}],"tip":"..."}`
  }
];
