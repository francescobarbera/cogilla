#!/usr/bin/env bash
# Publishes the code of main: backend first, then the site, so the site never calls an API that is not there yet.
# The infrastructure is not touched here: it is in tofu/, applied by hand.
# Runs in the "deploy" job of .github/workflows/ci.yml. The logs are public: print no settings or upload URLs.
set -euo pipefail
cd "$(dirname "$0")/.."

# Two merges close together: if a newer one is already on main, its own run publishes both.
if [ -n "${GITHUB_SHA:-}" ]; then
  tip=$(git ls-remote origin refs/heads/main | cut -f1)
  if [ "$tip" != "$GITHUB_SHA" ]; then echo "Skipped: main has moved on to $tip"; exit 0; fi
fi

mask() { if [ -n "${GITHUB_ACTIONS:-}" ] && [ -n "$1" ]; then echo "::add-mask::$1"; fi; }

mask "$(aws sts get-caller-identity --query Account --output text)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

echo "== Backend"
npm run build --workspace backend
(cd backend/dist && zip -qr "$tmp/api.zip" .)
aws lambda update-function-code --function-name cogilla-api --zip-file "fileb://$tmp/api.zip" >/dev/null
aws lambda wait function-updated --function-name cogilla-api

echo "== Site"
app=$(aws ssm get-parameter --name /cogilla/amplify-app-id --query Parameter.Value --output text)
vars=$(aws amplify get-branch --app-id "$app" --branch-name main --query branch.environmentVariables --output json)
while IFS= read -r pair; do export "${pair?}"; done < <(jq -r 'to_entries[] | select(.key | startswith("VITE_")) | "\(.key)=\(.value)"' <<<"$vars")
: "${VITE_API_URL:?missing on the Amplify branch}" "${VITE_COGNITO_DOMAIN:?missing on the Amplify branch}" "${VITE_COGNITO_CLIENT_ID:?missing on the Amplify branch}"
mask "${VITE_CONTACT_EMAIL:-}"
npm run build --workspace frontend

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
