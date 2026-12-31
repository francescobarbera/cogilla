# Deficienza Artificiale — User stories v2 (challenged)

Goal: the user asks the AI something, gets a confident answer with planted errors, has to think, mark and argue, then sees the truth. Everything that does not serve that loop, the daily cap, or a legal/safe public deploy is cut.

Model calls per exercise: 1 generate (1 credit) + up to 2 defence rounds per objected sentence (free) + 1 final review (free).

## MVP (7 stories)

**S1 — Account.** As a user I sign in with Google so my daily credits are mine.
- Landing: name, one-line tagline, "Continua con Google". No email/password.
- First sign-in: one checkbox accepting terms + privacy and declaring 14+. No date of birth.
- Account menu: logout, delete account (removes Cognito user + counter).

**S2 — Ask and get a wrong-on-purpose answer.** As a user I ask my own question and get a short, confident answer with 1–3 planted errors.
- Empty textarea with placeholder examples as hint text only. No suggestion chips, no difficulty picker, no age band, no canned example.
- Answer split into sentences, labelled "Contiene errori voluti".
- Answer language follows the question.
- A question that can't support a factual exercise (opinions, "tell me the truth", gibberish) gets a request to rephrase and costs no credit.

**S3 — Mark, object, insist.** As a user I tap the sentences I doubt, write why each is wrong, and argue if the AI pushes back.
- Tap a sentence → it highlights and opens a short field under it. Tap again to unmark.
- "Contesta" sends the objections. For each one the AI replies once, in character: it concedes if the argument holds for a planted error, otherwise it defends itself confidently ("Sono sicuro, perché…"), also on true sentences.
- On a defended sentence the user can insist with a better argument or give up. Max 2 attempts per sentence; after that it is closed.
- The AI never concedes a true sentence and never reveals other planted errors while defending.
- "Vai alla revisione" available at any time. Defence rounds use no credit.
- Keyboard-usable, visible focus, state not shown by colour alone.

**S4 — Review.** As a user I see what I caught, what I missed and whether my reasoning held.
- Per marked sentence: correct catch / false alarm, conceded or held, plus whether the objection was the right reason ("giusto, ma il motivo è un altro").
- Missed errors revealed with the correct fact. Every error, found or missed, also says how it could have been noticed.
- Each error gets a trick type (inventato, generalizzazione, data/cifra, causa-effetto, fonte falsa) and the review ends with one "Da ricordare" tip.
- "Nuova domanda" button.

**S5 — Daily credits.** As the payer I cap usage; as a user I always know what I have left.
- 1 credit = 1 generated answer. Default 5/day, set by Lambda env var, reset at midnight Europe/Rome.
- Counter visible; at 0 the textarea is disabled with the reset time.
- Enforced server-side (Cognito JWT + DynamoDB atomic counter). Failed generation refunds the credit.
- OpenRouter key has a daily credit limit as the cost safety net.

**S6 — Safe and honest.** As the owner I keep the key secret and the content suitable for 14+.
- All model calls via Lambda; key never in the browser; model id from env var.
- One content policy for everyone (no age bands): harmful, hateful, sexual and self-harm questions refused, no credit used. Self-harm shows helplines.
- Planted errors are always harmless: never about ethnic, religious or other groups, damaging claims about real people, atrocities, health or safety.
- Planted errors travel between generate, defence rounds and review as an encrypted, signed token (stateless backend, no exercise stored). Prompt injection in question/objection doesn't reveal errors or prompts.
- No question text in logs.

**S7 — Italian, i18n-ready, privacy page.** As a user I get the app in Italian; as a team we can add languages without touching screens.
- All strings in a catalogue (it.json); English file later.
- Static privacy page (what we store: Google identity, daily counter; nothing else).

## After the MVP

**S8 — Progress and weekly prize.** As a user I see how my days and weeks are going and get something when I keep at it.
- Practice and skill are separate. A day counts with one finished round where at least one sentence was contested, right or wrong. The score never costs a day.
- A week (Monday to Sunday) is won with 5 days out of 7. Weeks won in a row are counted; a lost week is never pointed out.
- Score ("fiuto"): points found / (planted errors + false alarms), per week, compared with the 4 weeks before when there are enough rounds.
- Progress per trick type.
- The days played this week are always in the header, which opens the page; so does the review.
- Prize for a won week: a "pagella" PNG with no name and no question, to keep or share.
- No competition between users. Only numbers are stored.
- Users who accepted an earlier privacy text see a one-time notice of what is now stored.

## Decided

Weekly goal 5 days out of 7 rather than consecutive days (Francesco, 2026-12-23). It replaces the earlier choices to leave out streaks and to postpone the progress history.

Defence dialogue kept in MVP (Francesco, 2026-11-11): the AI argues back, 2 attempts per sentence.

## Later (kept)
- Adaptive difficulty from past reviews.
- Class mode with a teacher code and anonymised results.
- Shareable review link.
- Paid plan for more credits.
- English translation.

## Discarded
- Age band: content policy is the same for 14+; topics come from the user's question.
- Suggested questions / canned example / difficulty picker: the user's first move is asking; a placeholder is enough.
- Separate select and contest screens: merged into S3.
- Admin dashboard and cost alert: env vars + OpenRouter limit and dashboard cover it.
- Resume exercise, last-credit warning, glossary, readability theme, child-with-adult mode, topic packs, prompt versioning.
