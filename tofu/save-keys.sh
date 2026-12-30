#!/usr/bin/env bash
# Saves the keys created by hand in AWS Parameter Store, encrypted. Run it again to replace one.
#   ./save-keys.sh                          asks for each key, without showing it; Enter skips it
#   ./save-keys.sh "op://<vault>/<item>"    reads them from the fields of a 1Password item
set -euo pipefail

item="${1:-}"
region=eu-west-1
# "keys" are read by the code in this folder, "owner" only by the private "infrastructure" repository.
names=(keys/cloudflare keys/openrouter keys/google-client-secret owner/porkbun-api-key owner/porkbun-secret-key)

account=$(aws sts get-caller-identity --query Account --output text)
read -rp "Save the keys in AWS account $account? Type yes: " answer
[[ $answer == yes ]] || exit 1

for path in "${names[@]}"; do
  name=${path#*/}
  if [[ -n $item ]]; then
    value=$(op read --no-newline "$item/$name")
  else
    read -rsp "$name: " value
    echo
  fi
  if [[ -z $value ]]; then
    echo "$name: skipped"
    continue
  fi
  # Through standard input: a value written on the command line would be visible to other programs.
  printf '%s' "$value" |
    jq -Rs --arg name "/cogilla/$path" '{Name: $name, Value: ., Type: "SecureString", Overwrite: true}' |
    aws ssm put-parameter --region "$region" --cli-input-json file:///dev/stdin >/dev/null
  echo "$name: saved"
done
