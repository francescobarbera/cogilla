# Cogilla

L’AI che sbaglia apposta. Tu la smascheri.

Cogilla is a practice tool: you ask a factual question, the AI answers confidently with a few planted errors, and you have to find them, argue your case, then see a review. The point is to think about the answer instead of accepting it.

The app is Italian-first, with all strings in a catalogue so other languages can be added later. Sign-in is with Google. Daily use is capped.

This repository starts from the approved product stories and design mock.

- User stories (v2): [`docs/user-stories.md`](docs/user-stories.md)
- Design mock, notes, fonts and i18n: [`design/`](design/)

## Name and identity

The app is called **Cogilla**, after its mascot, a polka-dot donkey (`frontend/src/mascot.ts`). She is the logo and she answers: her expression follows the exercise (sure of herself, listening, thinking, defending, conceding, smug). Her mood never tells whether a sentence is true.

The current look ("Verde acqua") lives in `frontend/src/styles.css`: one column, rounded colour blocks, pill buttons, Radio Canada Big and Source Code Pro (self-hosted, OFL). Colours have fixed roles: sea-glass green for what the user says, orange for doubts and errors and for the sign-in button, teal for positive outcomes, night blue for text, buttons and Cogilla. Contrast ratios are noted at the top of the stylesheet.

### Movement

`frontend/src/motion.ts` plays five movements, each with one meaning everywhere: *arrive* (this is new), *sweep* (this sentence is under suspicion), *stamp* (you caught her), *shake* (no), *fly* (the Cogilla who was thinking is the one who answers). Speeds are 140, 240 and 480 ms. Rules: the player never waits for a movement, each plays once and when it is in view, the only loop is Cogilla thinking, only Cogilla bounces, and with `prefers-reduced-motion` nothing moves while moods, colours and labels still change.

The app was first called "Deficienza Artificiale". That name is gone from everything a user sees. It is still in the repository name, and in two derivation strings in `backend/src/identity.ts` and `backend/src/token.ts`: they protect existing data, so changing them is a migration, not a rename.

## Design mock

The mock in `design/` is the first approved prototype. It shows an earlier identity and name; only `design/i18n/it.json` (the string catalogue the app imports) is kept up to date.

Serve it locally:

```bash
cd design && python3 -m http.server 47391 --bind 127.0.0.1
```

Then open `/index.html`. It also works from `file://`. Every UI state is reachable from the "Stati del mock" chip, or with `index.html#s=<state>`. Add `?shot` to hide the chip. `node capture.cjs` saves screenshots of every state in `design/screenshots/` (not committed). Keyboard smoke test: `node kbd.cjs`.

## Prototype (issue #1)

```
backend/   Lambda (TypeScript): quota, sealed exercise token, OpenRouter client, prompts, API handler
tofu/      OpenTofu: what runs on AWS (eu-west-1), Cloudflare and OpenRouter. Applied by hand, see tofu/README.md
frontend/  Vite + TypeScript app ported from design/ (strings from design/i18n/it.json)
e2e/       Playwright smoke test against a local server with Cognito and OpenRouter mocked
```

### Run the checks

```bash
npm ci
npm run typecheck && npm run lint && npm test && npm run build
(cd tofu && tofu init -backend=false && tofu validate && tofu test)   # no keys needed
cd e2e && npm run e2e        # uses /opt/google/chrome/chrome locally, or CHROME_PATH; CI installs Chromium
```

### Evals with the real model

The tests above use a scripted model. `backend/evals/` plays real rounds through the real `Service`, to see whether the prompts work. It spends money, so it never runs in CI:

```bash
git worktree add .evals-baseline origin/main     # optional: the version to compare with
OPENROUTER_API_KEY=… OPENROUTER_MODEL=… npm run evals -w backend -- --baseline ../.evals-baseline/backend/src --max-usd 2
```

It reports how many rounds have a false or badly explained error (as judged by a stronger model, `JUDGE_MODEL`), how often the round check is right on hand-written rounds, how Cogilla defends herself, whether the tip is about reading, times and cost. Its main score is how many questions get a correct round with at least one error that can be found by thinking. `--variants` compares whole versions of the writing prompt on the same questions, `--game --drafts 2 --arms ""` plays the setup of the live game, `--mix` a folder of recipes, `--arms` compares models. `evals/select.ts` compares who chooses the best round and `evals/defence.ts` who answers the objections. `--via claude` plays the same rounds with the Claude plan signed in on your computer, through Claude Code, so trying many prompts costs nothing extra; it is close to the live game but not identical, so confirm the winner with OpenRouter. Read the flagged rounds in `backend/evals/results/` before trusting a number: the judge can be wrong too.

### Deploys

**Every merge to `main` publishes the code.** When the checks pass, the `deploy` job in `.github/workflows/ci.yml` runs `scripts/deploy.sh`: backend first, then the site. If the backend fails, the site is not published. If a newer merge is already on `main`, the older run skips and the newer one publishes both. To undo a release, revert its merge on `main`.

**Changes in `tofu/` do not go live by themselves:** apply them by hand (`tofu/README.md`), before the merge when the new code needs them.

GitHub holds no AWS key. The job exchanges a short-lived token for a role that trusts only this repository's `main` branch, never pull requests or forks, and can only publish the code and the site. The role is defined in the owner's private `infrastructure` repository. The role's address is in the repository's Actions secret `AWS_DEPLOY_ROLE_ARN`.

### Configuration

| What | Where |
|---|---|
| OpenRouter API key and daily limit | `tofu/openrouter.tf`: OpenTofu creates the key and puts it in the encrypted parameter `/cogilla/openrouter` |
| Google OAuth client secret | Parameter Store, saved with `tofu/save-keys.sh` |
| Google OAuth client id, model id, contact email, AWS and Cloudflare accounts | OpenTofu variables, in a private file (`tofu/README.md`) |
| Site domain | OpenTofu variable `domain`. `www` redirects to it, and the Amplify address keeps working |
| Daily cap | OpenTofu variable `daily_limit` (3–20, default **5**) → Lambda env `DAILY_LIMIT` and Amplify `VITE_DAILY_LIMIT` (shown as `{max}`), which the site picks up at the next deploy |
| Model-call cap | OpenTofu variable `model_daily_limit` (1–1000, default **100**) → Lambda env `MODEL_DAILY_LIMIT`. A long answer (7 sentences) with every sentence contested and insisted uses 1 check + 2 writings + 1 choice + 7 contest + 7 insist + 1 review = 19 calls, plus 3 each time the round is written again; 5 domande = 90 to 100. Refused and rephrase answers count too, because the model was called. A refused or rephrase question uses 2. Raise it together with `daily_limit`. |
| Exercise-token key | Generated by OpenTofu, in the encrypted parameter `/cogilla/token-key` |
| Frontend | Public `VITE_*` build vars, set on the Amplify branch by OpenTofu; see `frontend/.env.example` for a local preview |

The Google OAuth client needs the redirect URI `https://<sign_in_prefix>.auth.eu-west-1.amazoncognito.com/oauth2/idpresponse`.

### How it works

- **Daily caps:** two DynamoDB counters per Europe/Rome day, keyed by a SHA-256 of the stable Google subject (from Cognito `identities`), not by the Cognito sub: domande (`DAY#`) and model calls (`MODEL#`). Both use a conditional `ADD`. Generation reserves a domanda first, then refunds it if the model fails, the question is non-factual (rephrase), it violates the content policy (refused), or the model-call cap is reached. Every model call takes one model unit, including refused/rephrase answers; it is given back only when no usable response came back (network/HTTP failure).
- **Stateless exercise, single-use tokens:** the answer's planted errors, tip and contest state travel in an AES-256-GCM token bound to the user's `sub`, with a 2-hour expiry. Each sealed state has a `jti`; contest, insist and review consume it (conditional put of `JTI#<jti>` with TTL; no exercise content) and contest/insist return a new token. Replaying an older token returns `409 token_used`, so the answer stays locked after Contesta and each sentence gets at most 2 defences. A failed defence returns a fresh token for the unchanged state so the user can retry.
- **Content safety:** every question goes to two model calls at the same time: a check that only classifies it (`ok`, `refused`, `self_harm`) and the answer, whose prompt carries the same policy. Either can stop the question, no domanda is used, and an answer is shown only if the check said `ok`; if the check fails, generation fails. `self_harm` shows helplines instead of the usual refusal. The answer prompt also limits what the planted errors can be about (never groups, damaging claims about real people, atrocities, health or safety). These limits are instructions to the model, not a server-side guarantee.
- **Errors to think about:** a planted error must be findable by someone who never studied the subject, from another sentence (`clue`), simple arithmetic or everyday life; `how` says how, and the player reads it on the review page. Swapped dates, numbers or names that only a known fact can correct are dropped by the round check. In the defence a valid argument is enough, without the right figure.
- **Spending limit:** when OpenRouter refuses a call because a budget, the key limit or the credit is spent (its `limit_source`, not the status alone), generate, contest and insist return `503 ai_budget`, with the day it starts again when known. The domanda is refunded and the player sees a message of its own; it still counts as an AI failure in the alarm.
- **Rounds:** errors must be findable by thinking, not by knowing the fact. A stronger model (`ROUND_MODEL` in `backend/src/config.ts`) writes two rounds at once, each with a different recipe (`backend/src/recipes.ts`), then picks the one whose facts, explanation and clue all hold (`chooseMessages`), or none. If none is good they are written again while there is time; otherwise the generation fails and the domanda is refunded. Without a chooser each round is checked by the main model instead (`verifyMessages`). The same stronger model answers the objections.
- **Defence:** a reply that does not concede but contains a figure of the hidden truth is replaced with a fixed sentence (`revealsTruth`). One model call per objection, so a prompt only carries the truth of the sentence it is about. The server never lets a true sentence be conceded, and uncontested errors are never sent during defence.
- **Progress:** `review` saves the finished round as numbers only (points found, planted errors, false alarms, trick types; never text) under the Cognito user and the Europe/Rome day it was finished on; `GET /progress` turns them into days, weeks and tricks (`backend/src/progress.ts`). A day counts with one round where at least one objection was sent, whatever the score; a week is won with 5 days out of 7, Monday to Sunday. If saving fails the review is still returned. The weekly PNG ("pagella") is drawn in the browser. Account delete removes the results. Users who accepted the terms before `PRIVACY_VERSION` (`backend/src/config.ts`) see a one-time notice; the original acceptance is kept.
- **Users:** every API call re-checks the Cognito user with `AdminGetUser` (same `sub`, Google identity present), so a deleted user's still-valid JWT gets `403 identity_unavailable` (also for a disabled user, a `sub` mismatch or no Google identity); `401` means only a missing or invalid token. The frontend redirects to sign-in only on `401`, at most once per tab session until `/me` succeeds; on `403 identity_unavailable` it never redirects and shows an error whose only action is signing out. Delete account: global sign-out, remove the profile from DynamoDB, then delete the Cognito user. The day counters stay until their TTL (2 days), so the same Google account cannot reset its caps by deleting and signing in again.
- **Backups:** the table can be restored to any second of the last 7 days (always into a new table). The privacy page states these days. Cognito users are not in the backup, and progress is keyed by the Cognito `sub`, so keep the user pool.
- **Logs:** the backend logs only fixed event names, short codes and numbers (`backend/src/log.ts`), never text or who the player is. Kept for two weeks.
- **Monitoring:** `tofu/monitoring.tf` turns those logs into metrics and creates the CloudWatch dashboard `Cogilla` (players, activity, AI, health) and two alarms: 3 failed requests, or 3 AI failures, in 15 minutes. Alarms go by email to `contact_email`, which must confirm the subscription once from the message AWS sends after the first apply.
