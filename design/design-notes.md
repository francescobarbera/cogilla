# Deficienza Artificiale: design notes (mock v1.1)

**Mock:** `index.html`, plus `styles.css`, `app.js`, `strings.js` (the catalogue) and `data.js` (example content). It is clickable end to end: landing → consent → ask → answer/mark → contest/defence → review → new question.
**Every state** is reachable from the "Stati del mock" chip (bottom left) or directly with `index.html#s=<state>`. Add `?shot` to hide the chip.
**Serve it locally:** `cd design && python3 -m http.server 47391 --bind 127.0.0.1`, then open `/index.html`. It also works from `file://`.
**Screenshots:** `screenshots/<state>-390.png` and `screenshots/<state>-1280.png` (25 states × 2), plus `extra-*`. Regenerate them with `node capture.cjs`. Keyboard smoke test: `node kbd.cjs`.

## Identity

The concept is **"matita rossa e blu" plus evidenziatore**: the teacher's red-and-blue correction pencil and a yellow highlighter.

- **Paper** is the warm off-white background.
- **Ink** is near-black.
- **Blue** is for actions.
- **Red** marks doubts and errors.
- **Yellow** highlights the sentence you doubt.

The logo is a slightly tilted "D.A." tile in yellow on ink. The tone is ironic and the layout calm: one column (max 680 px), generous spacing, and the answer set in a serif so it reads like a "book" you correct.

## Tokens

### Colour (contrast measured; AA = 4.5 text / 3.0 non-text)

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--paper` | #F8F5EF | page background | n/a |
| `--surface` | #FFFFFF | cards, fields | n/a |
| `--ink` | #1B1A21 | text | 15.87 on paper · 17.27 on surface |
| `--ink-soft` | #55525F | secondary text, hints | 7.00 on paper · 7.61 on surface · 6.89 on marker-soft |
| placeholder | #6B6774 | textarea placeholder | 5.50 on surface |
| `--line` | #E3DDD2 | decorative dividers | decorative only |
| `--line-strong` | #8A8478 | field and checkbox borders | 3.72 on surface · 3.41 on paper (non-text) |
| `--blue` | #2A45A0 | primary button, links, focus ring, active step | white on blue 8.55 · blue on paper 7.85 · ring on marker 6.68 |
| `--blue-strong` | #1F347D | hover, "Si difende" badge text | 9.82 on blue-tint |
| `--blue-tint` | #EAEEFB | info notice, false-alarm badge | n/a |
| `--red` | #B42318 | doubt bar, "Dubbio" label, errors, missed, delete | 6.57 on white · 6.04 on paper · 5.69 on red-tint · white on red 6.57 |
| `--red-tint` | #FCEBE8 | warning notice, 0 domande left | n/a |
| `--green` | #1D6B45 | conceded, correct reason, error found | 5.65 on green-tint |
| `--green-tint` | #E4F3EA | ok badge and score | n/a |
| `--marker` | #FFE27A | sentence highlight, "errori voluti" badge, logo | ink on marker 13.49 · marker on ink 13.49 |
| `--marker-soft` | #FFF4C7 | your messages in the defence thread | n/a |
| disabled | #5E5A52 on #E8E4DC / #EFECE6 | disabled button and field | 5.41 / 5.82 |
| closed badge | #4A4752 on #EDEAE4 | "Chiusa" | 7.56 |

### Type

All fonts are OFL and self-hosted in `fonts/` (latin subset, woff2, about 22 KB each).

- **Display:** Bricolage Grotesque 600/800, for the wordmark, headings, the ask lead and the score.
- **Reading:** Literata 400/400i/600, for the AI's sentences, quotes in the review and the "Da ricordare" tip.
- **UI:** the system stack (`system-ui, -apple-system, Segoe UI, Roboto…`).

The scale is in rem:

| Name | Size | Use |
|---|---|---|
| xs | .8125 | badges |
| sm | .9375 | hints, threads |
| md | 1.0625 | body |
| lg | 1.25 | lead, the ask textarea |
| xl | 1.75 | card titles |
| 2xl | clamp(2.25 → 3.25) | H1 |

AI sentences are 1.125rem with 1.6 line height.

### Spacing, radii, shadows, motion

- **Spacing:** base 4. s1 4 · s2 8 · s3 12 · s4 16 · s5 24 · s6 32 · s7 48 · s8 64. Side gutters are 16 px on mobile and 24 px from 720 px up.
- **Radii:** sm 8 (sentences, menu items) · md 14 (fields, notices, review items) · lg 22 (cards, bubbles, dialog) · pill 999 (buttons, badges, counter).
- **Shadows:** sh-1 `0 1px 2px rgba(27,26,33,.06), 0 1px 1px rgba(27,26,33,.04)` for cards. sh-2 `0 6px 24px -8px rgba(27,26,33,.18), 0 2px 6px rgba(27,26,33,.06)` for the menu, dialog and toast. The primary button has a 2 px "bottom" in blue-strong.
- **Motion:**
  - easing `cubic-bezier(.2,.7,.2,1)`, fast 140 ms, medium 240 ms;
  - `rise` (fade + 6 px) when a view, notice, field or thread appears;
  - `pop` for the menu and dialog;
  - the highlighter "sweeps" across the sentence from left to right (background-size 0 → 100%);
  - shimmer skeleton while loading, typing dots while the D.A. answers;
  - press 1 px.
  - With `prefers-reduced-motion: reduce`, everything goes to 0.01 ms, the placeholder stops rotating and the landing card stops tilting.
- **Touch targets:** buttons are ≥ 48 px (40 px for small in-thread buttons). Each sentence is a full-width block of ≥ 44 px.

## Components and states

| Component | States |
|---|---|
| Header | logged in only: logo/home, domande counter, avatar |
| Domande counter | 5 dots plus "n/5 oggi" with a full sr-only label ("4 domande su 5 rimaste oggi"); at 0 it turns red-tint and all dots are empty |
| Step indicator (Chiedi · Dubita · Scopri) | done (✓ and number), current (`aria-current="step"`, blue bar, bold), todo |
| Google button | neutral white, border #747775, official multicolour G; hover |
| Consent checkbox | default, checked, error (red border and background, icon and message, `aria-invalid`) |
| Ask textarea | empty with rotating placeholder (5 examples, 3.5 s), filled, empty error, disabled (loading / 0 domande with "Torna dopo mezzanotte") |
| Notice | info (rephrase, 0 domande), warn (refused, error with "Riprova"), ok (all closed) — always icon + title + text. Rephrase and refused add a green ✓ line: "Nessuna domanda scalata: ne hai ancora n su 5 oggi." |
| Loading | spinner + text + skeleton (`role=status`) |
| Sentence (`button aria-pressed`) | default, hover, focus, marked (yellow + red bar + "✎ Dubbio" label). After the first Contesta the whole answer locks: every sentence becomes a plain `<p class="s-static">` (not a button, not focusable), marked ones keep yellow + "✎ Dubbio", and the instruction becomes "🔒 Risposta bloccata: ora puoi solo rispondere alla D.A." |
| Objection field | empty, filled, error ("Scrivi il motivo, oppure…") |
| Defence thread | your message (Tentativo n di 2) · D.A. typing · D.A. "✓ Ha ceduto" or "🛡 Si difende" · actions Insisti / Lascio stare + "Ti resta 1 tentativo" · insist field (Invia / Annulla, error) · closed with lock: "Chiusa" / "Chiusa: tentativi finiti" / "Chiusa: hai lasciato stare" |
| Action bar (sticky on mobile) | before Contesta: "Contesta (n)" + "Vai alla revisione" link · after (locked): only "Vai alla revisione" · "Contesta" with no sentences → message |
| Review item | only sentences that were actually contested, plus missed errors · Errore trovato (green bar, ✓) · with wrong reason also "½ Vale mezzo" badge (#6B4E00 on #FFF4C7, 7.00:1) · Falso allarme (blue bar, ○) · Errore sfuggito (red bar, eye) · facts: D.A. ceduto/tenuto, "Motivo giusto" / "Frase giusta, motivo sbagliato" · "Come stanno le cose" · Trucco tag (dashed) |
| Score | errors found x/y with halves as decimal comma ("1,5/3"), false alarms; when a half exists, one note below: "½ Le frasi giuste con il motivo sbagliato valgono mezzo." |
| "Da ricordare" | ink card, yellow title, serif tip |
| Account menu | disclosure (`aria-expanded`), Esc and click outside close it, focus returns to the avatar |
| Delete dialog | native `<dialog>` with focus on "Annulla"; Esc cancels |
| Toast | logout / account deleted (`role=status`) |
| Privacy page | sections Cosa salviamo · Cosa non salviamo · Chi elabora le domande (OpenRouter + `{model}`) · Cancellare tutto · Contatti (`{email}`) · **Termini** (`#termini`, 5 bullets). "termini" in the consent and footer link to the privacy page and move focus to the Termini heading |

## Accessibility

- **axe-core 4.x** (wcag2a/aa, 2.1aa, 2.2aa and best-practice) on 25 states × 2 widths: **0 violations** (`axe-report.json`). The "incomplete" items are contrast checks over gradients, sticky elements and overlays; I measured those colour pairs by hand (table above), and all pass AA.
- **No horizontal overflow at 390 px** in any state (scrollWidth − innerWidth = 0).
- **Keyboard** (`kbd.cjs`): skip link → Google → consent (error focuses the checkbox) → textarea → Chiedi → sentences (Enter/Space toggles, focus moves to the field) → Contesta → answer locked (0 sentence buttons, Tab goes only through Insisti / Lascio stare / Vai alla revisione) → Insisti (focus moves to the field) → closed → review (1,5/3 with the half) → menu (Esc) → dialog (Esc) → consent "termini" → focus on the Termini heading → Indietro back to consent.
- **Visible focus:** a 3 px blue ring with a 3 px offset, ≥ 6.6:1 on every background. `scroll-padding` keeps the focused element out from under the sticky header and action bar.
- **State is never shown by colour alone:** a marked sentence has the "✎ Dubbio" label and `aria-pressed`; every outcome has an icon plus text (Ha ceduto, Si difende, Chiusa, Errore trovato, Falso allarme, Errore sfuggito, Motivo giusto…); errors have an icon and text plus `aria-invalid`/`aria-describedby`.
- **Live regions:** a global `#live` announces "La D.A. ci sta pensando…", then each outcome (Ha ceduto / Si difende / Chiusa). Notices use `role=status`, and network errors use `role=alert`.
- **Structure:** `lang="it"`, one H1 per screen (sr-only on the answer screen: "La risposta della D.A."), landmarks for header, main and footer, and the sentences in an `<ol>`.

## Decisioni (Francesco, 11/11/2026)

1. **Step indicator** "Chiedi · Dubita · Scopri": kept.
2. **The answer locks after the first Contesta.** No new sentences can be marked. Unmarked sentences become plain text (not buttons, not focusable). A subtle hint with a lock icon replaces the instructions: "Risposta bloccata: ora puoi solo rispondere alla D.A."
3. **Only objections that were sent count.** A reason that is written but never sent is not an objection and does not appear in the review. State `review-uncontested` shows this case: 0/3 and all errors missed.
4. **An error caught with the wrong reason counts as half.** It shows as "Errore trovato" with a "½ Vale mezzo" badge and "Frase giusta, motivo sbagliato". The score shows the decimal ("1,5/3") plus one note. In the mock, "wrong reason" means the D.A. never conceded.
5. **The D.A. is feminine** ("Sono sicura"): kept.
6. **"domande", never "crediti"**, in the UI and the copy. The i18n keys and code are renamed too (`header.left`, `S.left`, `.counter`).
7. **No separate terms page.** The privacy page has a short "Termini" section (`#termini`). The consent and footer links point to it with the anchor.
8. **The privacy page names OpenRouter.** The model is the `{model}` interpolation, filled from `privacy.model`. The contact is `{email}`, filled from `privacy.contact.email`. Both are placeholders to be filled in at deploy (e.g. from env).
9. **Separate "Di questo non parlo" state**, with "Nessuna domanda scalata: ne hai ancora n su 5 oggi." The same line appears on "Prova a riformularla".
10. **The review shows only the relevant sentences.**

## Notes

- The mock's simulated AI concedes only when the reason contains keywords (e.g. "latino"). This is for illustration only.
- Before publishing, fill in `privacy.model` and `privacy.contact.email`.

## Copy (it): full catalogue

Source: `strings.js` → `i18n/it.json` (the same keys). `{name}`, `{n}`, `{max}`, `{total}`, `{terms}`, `{privacy}` and `{email}` are interpolations. The example content (question, sentences, D.A. replies, facts, tip) is in `data.js`, because in production it comes from the model.

| Key | Testo |
|---|---|
| `app.name` | Deficienza Artificiale |
| `app.short` | D.A. |
| `app.tagline` | L’AI che sbaglia apposta. Tu la smascheri. |
| `landing.lead` | Fai una domanda. La D.A. risponde sicura di sé, ma con qualche errore nascosto. Trovali. |
| `landing.demo.sentence` | Galileo scrisse il Sidereus Nuncius in italiano. |
| `landing.demo.label` | Dubbio |
| `landing.demo.objection` | Il titolo è in latino. Anche il libro? |
| `landing.google` | Continua con Google |
| `landing.footnote` | Gratis. 5 domande al giorno. |
| `landing.deleted` | Account eliminato. Abbiamo cancellato i tuoi dati. |
| `landing.loggedOut` | Sei uscito. A presto. |
| `consent.title` | Un’ultima cosa |
| `consent.lead` | Ciao {name}! Prima di iniziare: |
| `consent.checkbox` | Accetto i {terms} e la {privacy} e ho almeno 14 anni. |
| `consent.terms` | termini |
| `consent.privacy` | privacy |
| `consent.submit` | Inizia |
| `consent.error` | Spunta la casella per continuare. |
| `consent.other` | Non sei tu? Usa un altro account |
| `header.left` | {n}/{max} oggi |
| `header.left.aria` | {n} domande su {max} rimaste oggi |
| `header.account` | Account di {name} |
| `steps.aria` | Avanzamento |
| `steps.ask` | Chiedi |
| `steps.doubt` | Dubita |
| `steps.review` | Scopri |
| `ask.title` | Chiedimi qualcosa. |
| `ask.lead` | Risponderò sicura di me. E sbaglierò apposta. |
| `ask.label` | La tua domanda |
| `ask.placeholder.1` | Es. Come ha fatto Galileo a scoprire le lune di Giove? |
| `ask.placeholder.2` | Es. Perché il cielo è azzurro? |
| `ask.placeholder.3` | Es. Chi ha costruito il Colosseo? |
| `ask.placeholder.4` | Es. Come nasce un vulcano? |
| `ask.placeholder.5` | Es. Perché è caduto l’Impero romano d’Occidente? |
| `ask.hint` | Meglio una domanda su fatti: storia, scienze, geografia. |
| `ask.submit` | Chiedi |
| `ask.cost` | Usa 1 domanda |
| `ask.empty` | Scrivi una domanda prima di inviare. |
| `ask.loading` | Sto preparando una risposta molto sicura di sé… |
| `ask.rephrase.title` | Prova a riformularla |
| `ask.rephrase.body` | Su questa domanda non posso sbagliare con dei fatti. Chiedi qualcosa di verificabile. |
| `ask.refused.title` | Di questo non parlo |
| `ask.refused.body` | Questa domanda non la tratto. Prova con un’altra. |
| `ask.notCharged` | Nessuna domanda scalata: ne hai ancora {n} su {max} oggi. |
| `ask.error.title` | Qualcosa è andato storto |
| `ask.error.body` | La domanda non ti è stata scalata. Riprova tra poco. |
| `ask.error.retry` | Riprova |
| `ask.none.title` | Domande finite per oggi |
| `ask.none.body` | Ne hai di nuovo 5 a mezzanotte (00:00, ora italiana). |
| `ask.none.placeholder` | Torna dopo mezzanotte |
| `answer.title` | La risposta della D.A. |
| `answer.you` | Tu |
| `answer.badge` | Contiene errori voluti |
| `answer.instructions` | Tocca le frasi di cui dubiti e scrivi perché. |
| `answer.marked` | Dubbio |
| `answer.unmark` | Ritocca una frase per togliere il segno. |
| `answer.locked` | Risposta bloccata: ora puoi solo rispondere alla D.A. |
| `answer.objection.label` | Perché è sbagliata? |
| `answer.objection.placeholder` | Scrivi il tuo motivo |
| `answer.objection.empty` | Scrivi il motivo, oppure tocca la frase per togliere il dubbio. |
| `answer.contest` | Contesta |
| `answer.contest.count` | Contesta ({n}) |
| `answer.contest.none` | Segna almeno una frase per contestare. |
| `answer.toReview` | Vai alla revisione |
| `answer.thinking` | La D.A. ci sta pensando… |
| `defence.you` | Tu |
| `defence.ai` | D.A. |
| `defence.conceded` | Ha ceduto |
| `defence.defends` | Si difende |
| `defence.attempt` | Tentativo {n} di 2 |
| `defence.insist` | Insisti |
| `defence.left` | Ti resta 1 tentativo |
| `defence.giveUp` | Lascio stare |
| `defence.insist.label` | Il tuo argomento migliore |
| `defence.insist.send` | Invia |
| `defence.insist.cancel` | Annulla |
| `defence.closed` | Chiusa: tentativi finiti |
| `defence.gaveUp` | Chiusa: hai lasciato stare |
| `defence.done` | Chiusa |
| `defence.allClosed` | Hai finito. Vediamo com’è andata. |
| `review.title` | Com’è andata |
| `review.found` | errori trovati |
| `review.falseAlarms.one` | 1 falso allarme |
| `review.falseAlarms.many` | {n} falsi allarmi |
| `review.falseAlarms.zero` | Nessun falso allarme |
| `review.catch` | Errore trovato |
| `review.falseAlarm` | Falso allarme |
| `review.missed` | Errore sfuggito |
| `review.aiConceded` | La D.A. ha ceduto |
| `review.aiHeld` | La D.A. ha tenuto duro |
| `review.aiHeldRight` | La D.A. ha tenuto, e aveva ragione |
| `review.reasonRight` | Motivo giusto |
| `review.reasonOther` | Frase giusta, motivo sbagliato |
| `review.half` | Vale mezzo |
| `review.halfNote` | Le frasi giuste con il motivo sbagliato valgono mezzo. |
| `review.truth` | Come stanno le cose |
| `review.sentenceTrue` | Questa frase era vera. |
| `review.trick` | Trucco |
| `review.remember` | Da ricordare |
| `review.new` | Nuova domanda |
| `review.left` | Ti restano {n} domande oggi. |
| `trick.inventato` | Inventato |
| `trick.generalizzazione` | Generalizzazione |
| `trick.cifra` | Data o cifra |
| `trick.causa` | Causa-effetto |
| `trick.fonte` | Fonte falsa |
| `menu.privacy` | Privacy |
| `menu.logout` | Esci |
| `menu.delete` | Elimina account |
| `delete.title` | Eliminare l’account? |
| `delete.body` | Cancelliamo il tuo accesso Google e il contatore delle domande. Non si può annullare. |
| `delete.confirm` | Elimina per sempre |
| `delete.cancel` | Annulla |
| `privacy.title` | Privacy |
| `privacy.back` | Indietro |
| `privacy.updated` | Aggiornata l’11 novembre 2026 |
| `privacy.store.title` | Cosa salviamo |
| `privacy.store.body` | Il tuo account Google (nome, email, identificativo) e quante domande hai usato oggi. Nient’altro. |
| `privacy.notStore.title` | Cosa non salviamo |
| `privacy.notStore.body` | Le tue domande, le risposte e le tue obiezioni. Non finiscono nemmeno nei log. |
| `privacy.ai.title` | Chi elabora le domande |
| `privacy.ai.body` | Per rispondere, la domanda passa dal nostro server a OpenRouter, che la inoltra al modello {model}. Noi non la conserviamo. |
| `privacy.model` | [modello da definire] |
| `privacy.delete.title` | Cancellare tutto |
| `privacy.delete.body` | Dal menu dell’account scegli “Elimina account”: cancelliamo subito i tuoi dati. |
| `privacy.contact.title` | Contatti |
| `privacy.contact.body` | Per qualsiasi domanda: {email} |
| `privacy.contact.email` | [email di contatto da definire] |
| `privacy.terms.title` | Termini |
| `privacy.terms.1` | Il servizio è gratuito e sperimentale: hai 5 domande al giorno. |
| `privacy.terms.2` | Le risposte contengono errori voluti. Non usarle come fonte. |
| `privacy.terms.3` | Devi avere almeno 14 anni. |
| `privacy.terms.4` | Rifiutiamo domande offensive, pericolose o a sfondo sessuale. |
| `privacy.terms.5` | Possiamo cambiare o chiudere il servizio in qualsiasi momento. |
| `footer.privacy` | Privacy |
| `footer.terms` | Termini |
| `skip` | Vai al contenuto |
