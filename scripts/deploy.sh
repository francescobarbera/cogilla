#!/usr/bin/env bash
# Deploys main: backend first, then the site, so the site never calls an API that is not there yet.
# Runs in the "deploy" job of .github/workflows/ci.yml. The logs are public: print no settings or upload URLs.
set -euo pipefail
cd "$(dirname "$0")/.."

# Two merges close together: if a newer one is already on main, its own run publishes both.
if [ -n "${GITHUB_SHA:-}" ]; then
  tip=$(git ls-remote origin refs/heads/main | cut -f1)
  if [ "$tip" != "$GITHUB_SHA" ]; then echo "Skipped: main has moved on to $tip"; exit 0; fi
fi

mask() { if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::add-mask::$1"; fi; }

account=$(aws sts get-caller-identity --query Account --output text)
mask "$account"
settings=$(aws ssm get-parameter --name /cogilla/deploy-settings --query Parameter.Value --output text)
context=(-c "account=$account")
for key in googleClientId openrouterModel cognitoDomainPrefix contactEmail; do
  value=$(jq -er --arg k "$key" '.[$k]' <<<"$settings")
  if [ "$key" = contactEmail ]; then mask "$value"; fi
  context+=(-c "$key=$value")
done

echo "== Backend"
(cd infra && npx cdk deploy Cogilla --exclusively --require-approval never "${context[@]}")

echo "== Site"
app=$(aws cloudformation describe-stacks --stack-name Cogilla --query "Stacks[0].Outputs[?OutputKey=='AmplifyAppId'].OutputValue" --output text)
vars=$(aws amplify get-branch --app-id "$app" --branch-name main --query branch.environmentVariables --output json)
while IFS= read -r pair; do export "${pair?}"; done < <(jq -r 'to_entries[] | select(.key | startswith("VITE_")) | "\(.key)=\(.value)"' <<<"$vars")
: "${VITE_API_URL:?missing on the Amplify branch}" "${VITE_COGNITO_DOMAIN:?missing on the Amplify branch}" "${VITE_COGNITO_CLIENT_ID:?missing on the Amplify branch}"
npm run build --workspace frontend

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
test -f frontend/dist/index.html
(cd frontend/dist && zip -qr "$tmp/site.zip" .)
deployment=$(aws amplify create-deployment --app-id "$app" --branch-name main --output json)
job=$(jq -er .jobId <<<"$deployment")
curl --fail --silent --show-error --retry 3 --upload-file "$tmp/site.zip" "$(jq -er .zipUploadUrl <<<"$deployment")" >/dev/null
aws amplify start-deployment --app-id "$app" --branch-name main --job-id "$job" >/dev/null

for _ in $(seq 60); do
  status=$(aws amplify get-job --app-id "$app" --branch-name main --job-id "$job" --query job.summary.status --output text)
  case "$status" in
    SUCCEED) echo "Site published (Amplify job $job)"; exit 0 ;;
    FAILED | CANCELLED) echo "Site not published: Amplify job $job ended as $status" >&2; exit 1 ;;
  esac
  sleep 5
done
echo "Site not published: Amplify job $job still $status after 5 minutes" >&2
exit 1
