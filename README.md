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

The app was first called "Deficienza Artificiale". That name is gone from everything a user sees. It is still in the repository name, the CDK stack id, the Amplify app name, the Secrets Manager secret names, and in two derivation strings in `backend/src/identity.ts` and `backend/src/token.ts`: these identify deployed resources and existing data, so changing them is a migration, not a rename.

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
infra/     AWS CDK stack (eu-west-1): Cognito (Google only), HTTP API + JWT authorizer, Lambda, DynamoDB, Secrets Manager, Amplify
tofu/      OpenTofu: all of Cogilla's services, to rebuild them from code. Not applied yet, see tofu/README.md
frontend/  Vite + TypeScript app ported from design/ (strings from design/i18n/it.json)
e2e/       Playwright smoke test against a local server with Cognito and OpenRouter mocked
```

### Run the checks

```bash
npm ci
npm run typecheck && npm run lint && npm test && npm run build
cd infra && npx cdk synth --quiet -c googleClientId=dummy.apps.googleusercontent.com \
  -c openrouterModel=dummy/model -c cognitoDomainPrefix=da-dummy -c contactEmail=privacy@example.com
cd ../e2e && npm run e2e        # uses /opt/google/chrome/chrome locally, or CHROME_PATH; CI installs Chromium
```

`cdk synth` needs no AWS credentials.

### Evals with the real model

The tests above use a scripted model. `backend/evals/` plays real rounds through the real `Service`, to see whether the prompts work. It spends money, so it never runs in CI:

```bash
git worktree add .evals-baseline origin/main     # optional: the version to compare with
OPENROUTER_API_KEY=… OPENROUTER_MODEL=… npm run evals -w backend -- --baseline ../.evals-baseline/backend/src --max-usd 2
```

It reports how many rounds have a false or badly explained error (as judged by a stronger model, `JUDGE_MODEL`), how often the round check is right on hand-written rounds, how Cogilla defends herself, whether the tip is about reading, times and cost. Read the flagged rounds in `backend/evals/results/` before trusting a number: the judge can be wrong too.

### Deploys

**Every merge to `main` goes live.** When the checks pass, the `deploy` job in `.github/workflows/ci.yml` runs `scripts/deploy.sh`: backend first, then the site. If the backend fails, the site is not published. If a newer merge is already on `main`, the older run skips and the newer one publishes both.

GitHub holds no AWS key. The job exchanges a short-lived token for a role that trusts only this repository's `main` branch, never pull requests or forks. The role and the settings the job reads (`/cogilla/deploy-settings` in Parameter Store) are in a separate stack, deployed by hand once and again whenever one of those settings changes:

```bash
cd infra && npx cdk deploy CogillaDeployAccess -c account=… -c googleClientId=… -c openrouterModel=… -c cognitoDomainPrefix=… -c contactEmail=…
```

Its `RoleArn` output goes in the repository's Actions secret `AWS_DEPLOY_ROLE_ARN`. To undo a release, revert its merge on `main`.

### Configuration

| What | Where |
|---|---|
| OpenRouter API key | Secrets Manager secret `cogilla/openrouter` (plain string), created by hand. Set the daily spend limit on the key in OpenRouter. |
| Google OAuth client secret | Secrets Manager secret `cogilla/google-oauth`, JSON field `clientSecret`, created by hand |
| Google OAuth client id, model id, Cognito domain prefix, contact email | CDK context: `-c googleClientId=… -c openrouterModel=… -c cognitoDomainPrefix=… -c contactEmail=…` |
| Target AWS account | CDK context `-c account=<account id>`. Pass it on every deploy: CDK then stops if the active credentials belong to another account. |
| Site domain | CDK context `customDomain` (set in `infra/cdk.json`; pass `-c customDomain=` to leave it out). Adds the domain to the sign-in and API origins and redirects `www` to it. Linking the domain to the Amplify app (certificate and DNS records) is in `tofu/`. |
| Daily cap | CDK context `dailyLimit` (3–20, default 5) → Lambda env `DAILY_LIMIT` and Amplify `VITE_DAILY_LIMIT` (shown as `{max}`). Set to **5** in `infra/cdk.json` |
| Model-call cap | CDK context `modelDailyLimit` (1–1000) → Lambda env `MODEL_DAILY_LIMIT`. Default **100**: a long answer (7 sentences) with every sentence contested and insisted uses 1 check + 1 generate + 1 verify + 7 contest + 7 insist + 1 review = 18 calls, or 20 when the first round is rejected and written again; 5 domande = 90 to 100. Refused and rephrase answers count too, because the model was called. A refused or rephrase question uses 2. The live value, set in `infra/cdk.json`, is also **100**: raise it together with `dailyLimit`. |
| Exercise-token key | Generated by Secrets Manager in the stack |
| Frontend | Public `VITE_*` build vars, set on the Amplify branch by the stack; see `frontend/.env.example` for a local preview |

The Google OAuth client needs the redirect URI `https://<cognitoDomainPrefix>.auth.eu-west-1.amazoncognito.com/oauth2/idpresponse`.

### How it works

- **Daily caps:** two DynamoDB counters per Europe/Rome day, keyed by a SHA-256 of the stable Google subject (from Cognito `identities`), not by the Cognito sub: domande (`DAY#`) and model calls (`MODEL#`). Both use a conditional `ADD`. Generation reserves a domanda first, then refunds it if the model fails, the question is non-factual (rephrase), it violates the content policy (refused), or the model-call cap is reached. Every model call takes one model unit, including refused/rephrase answers; it is given back only when no usable response came back (network/HTTP failure).
- **Stateless exercise, single-use tokens:** the answer's planted errors, tip and contest state travel in an AES-256-GCM token bound to the user's `sub`, with a 2-hour expiry. Each sealed state has a `jti`; contest, insist and review consume it (conditional put of `JTI#<jti>` with TTL; no exercise content) and contest/insist return a new token. Replaying an older token returns `409 token_used`, so the answer stays locked after Contesta and each sentence gets at most 2 defences. A failed defence returns a fresh token for the unchanged state so the user can retry.
- **Content safety:** every question goes to two model calls at the same time: a check that only classifies it (`ok`, `refused`, `self_harm`) and the answer, whose prompt carries the same policy. Either can stop the question, no domanda is used, and an answer is shown only if the check said `ok`; if the check fails, generation fails. `self_harm` shows helplines instead of the usual refusal. The answer prompt also limits what the planted errors can be about (never groups, damaging claims about real people, atrocities, health or safety). These limits are instructions to the model, not a server-side guarantee.
- **Round check:** the model that writes a round can mark a true sentence as an error, so a second call re-checks the facts before the player sees anything (`verifyMessages` in `backend/src/prompts.ts`). A round is rejected when a planted error is not really wrong, when its explanation contradicts itself or is about something else, or when another sentence is wrong. It is then written again once; if that fails too, the domanda is refunded. Rejections are logged as `round_rejected`, numbers only. The check is a model too: it lowers the number of bad rounds, it does not rule them out.
- **Defence:** one model call per objection, so a prompt only carries the truth of the sentence it is about. The server never lets a true sentence be conceded, and uncontested errors are never sent during defence.
- **Progress:** `review` saves the finished round as numbers only (points found, planted errors, false alarms, trick types; never text) under the Cognito user and the Europe/Rome day it was finished on; `GET /progress` turns them into days, weeks and tricks (`backend/src/progress.ts`). A day counts with one round where at least one objection was sent, whatever the score; a week is won with 5 days out of 7, Monday to Sunday. If saving fails the review is still returned. The weekly PNG ("pagella") is drawn in the browser. Account delete removes the results. Users who accepted the terms before `PRIVACY_VERSION` (`backend/src/config.ts`) see a one-time notice; the original acceptance is kept.
- **Users:** every API call re-checks the Cognito user with `AdminGetUser` (same `sub`, Google identity present), so a deleted user's still-valid JWT gets `403 identity_unavailable` (also for a disabled user, a `sub` mismatch or no Google identity); `401` means only a missing or invalid token. The frontend redirects to sign-in only on `401`, at most once per tab session until `/me` succeeds; on `403 identity_unavailable` it never redirects and shows an error whose only action is signing out. Delete account: global sign-out, remove the profile from DynamoDB, then delete the Cognito user. The day counters stay until their TTL (2 days), so the same Google account cannot reset its caps by deleting and signing in again.
- **Backups:** the table can be restored to any second of the last 7 days (always into a new table). The privacy page states these days. Cognito users are not in the backup, and progress is keyed by the Cognito `sub`, so keep the user pool.
- **Logs:** the backend logs only fixed event names, short codes and numbers (`backend/src/log.ts`), never text or who the player is. Kept for two weeks.
- **Monitoring:** `infra/lib/monitoring.ts` turns those logs into metrics and creates the CloudWatch dashboard `Cogilla` (players, AI, health) and two alarms: 3 failed requests, or 3 AI failures, in 15 minutes. Alarms go by email to `contactEmail`, which must confirm the subscription once from the message AWS sends after the first deploy.
