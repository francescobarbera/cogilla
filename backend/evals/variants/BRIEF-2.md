# Generation 2: write new competing prompts

Read first the rules of generation 1 (brief-varianti.md, or the brief you had before): fixed rules, JSON format and score are the same. Goal of the owner: at least 95 questions out of 100 with a round that is right and has an error to find BY THINKING, about the subject, without knowing the fact. We are at 8 out of 12.

## What generation 1 taught
Good rounds out of 12: Passo falso (b) 8, Conto chiuso (c) 8, current (a) 7, Esempi svolti (e) 6, Caso limite (d) 5, old version 1.
- Invented examples and school sums unrelated to the subject (c: red and green apples for the planets) now count as a FAILURE. So does an error that another sentence flatly denies or whose truth another sentence states ("Il compositore è Bach" next to "Vivaldi è il compositore").
- Best errors: about how the thing works, disproved by daily life or by a true premise. "Il DNS è un database installato solo sul tuo computer" (how would you reach a site never visited?). "La diffusione è più forte per il rosso" when the text says that at sunset the blue is already scattered away. "Regnò circa 81 anni, dal 51 al 30 a.C."
- Failures of the arithmetic kind: the wrong value is too close to the right one ("poco più di due giorni e mezzo" for 66 hours; 1000 Earths for 1300); Haiku gets its own sum wrong in the explanation (1889 to 1900 = "110 anni"); needs units nobody knows (bits, giga); the explanation is about another quantity than the sentence.
- Failures of the other kind: the planned error never reaches the sentence marked wrong, which is then true (e, often); the clue is the wrong sentence itself; the round needs a fact missing from the text (start of the reign); pure biography or a rule by decree (Pluto) that no thinking can find; a wrong extra "true" fact the text did not need (Meucci in Florence in 1849).
- Haiku sometimes stops after the plan or forgets a bracket: keep "plan" short and flat, the JSON simple. The server now repairs brackets and writes an unusable round again, up to three times, so a prompt that is strict and sometimes fails loses less than one that lets weak rounds through.
- c and d always put the error in the same place and of the same kind: players would learn where to look. Vary place and kind.

## What to write
Each prompt must be a real bet, different from the others: cross two parents, or fix one parent's failures, or a new idea (choose the error from a short menu by type of question: how much, why, how, who, when; claim that would have an absurd visible consequence; reversed cause and effect; wrong because of what was possible at that time as told in the text; two true premises and a false conclusion; Haiku must write the sentence of the reader who finds the error before writing the error). Length is free: shorter can win.
They must work on every type of question, the hardest being "who / when / where", where the easy error is a bare notion.
Do not read questions.ts or questions-final.ts in the evals folder, and do not use their questions as examples.
