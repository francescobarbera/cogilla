# Write two competing prompts

Cogilla is a web game in Italian (14+). The player asks a factual question; the AI answers in a few confident sentences with 1 or 2 errors planted on purpose; the player finds them and argues. New goal: someone who has NEVER studied the subject must be able to find the error by thinking, without looking anything up. A swapped date, number or name that only a known fact can correct is a failure.

Write two different versions of the text that tells the model how to write a round: the constant WRITE_ROUND in https://github.com/francescobarbera/cogilla/blob/feature/errori-da-ragionare/backend/src/prompts.ts (current version, one of the competitors). Read also generateMessages (what surrounds it), parseGenerated (what the server accepts) and verifyMessages (the check that drops bad sentences) in the same file. The two versions must bet on really different ideas, not on different wording. For example: fewer kinds of error, worked examples, building the clue first and the error after, one error only, a fixed sequence of steps, a much shorter prompt. Choose your own.

Fixed rules
- In Italian. It starts with "3. Altrimenti scrivi una risposta" and replaces the whole constant. Plain text, no backticks and no ${ }.
- The model is Claude Haiku 5.5, reasoning off, one call, at most 1800 output tokens in all. Working notes go in "plan", which comes first in the JSON and which the server ignores: its shape is yours.
- After "plan" the JSON stays exactly: "status":"ok", "sentences" (4 to 7 strings), "errors" (1 or 2 objects with "sentence", "trick", "clue", "truth", "how"), "tip". "trick" is one of inventato, generalizzazione, cifra, causa, fonte. "clue" is the index of a true sentence that is not itself an error, or null. "truth" and "how" are in Italian. Show the format in the prompt.
- The answer is in the language of the question. The text never says that a sentence is wrong or that a version is "wrong".
- Do not use the eval questions as examples (backend/evals/questions.ts).

Score, on the same 12 questions for everyone: how many questions get a round where every sentence that is not planted is true, every planted one is really false and well explained, and at least one error can be found with only the text, simple arithmetic or everyday life. A judge decides without knowing the author. Rounds dropped by the check count as zero.
Failures seen so far: true sentences called errors; wrong remarks added to explanations ("almost twice as much"); wrong "facts" nobody planted; a sentence that states the right answer outright; two sentences that clash without showing which one is wrong.

Answer with two blocks, each: a name of one or two words, one line with the idea, the full prompt text.
