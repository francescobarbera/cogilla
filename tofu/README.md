# Cogilla in OpenTofu

Everything Cogilla needs, so that it can be rebuilt from code:

| File | What |
|---|---|
| `domain.tf` | Cloudflare zone and records, Porkbun nameservers, the link between the domain and the site |
| `site.tf` | The site on Amplify |
| `api.tf` | The API and the Lambda behind it, with its permissions and logs |
| `keys.tf`, `save-keys.sh` | The keys created by hand: where they are kept and how they are read |
| `data.tf` | The database with its backups, and the key that seals the rounds in progress |
| `sign-in.tf`, `google.tf` | Sign-in with Google |
| `openrouter.tf` | OpenRouter workspace, key and monthly limit |
| `monitoring.tf` | Dashboard and email alarms |
| `deploy.tf` | What GitHub may do: publish the app's code and site, nothing else |

**Not applied yet.** Until the switch, the AWS part is still created by CDK (`infra/`), and every change goes there too.

## Run it

For now OpenTofu runs from the owner's computer. This repository is public, so these stay in the owner's private `infrastructure` repository:

- `cogilla.tfvars`: the values without a default in `variables.tf`
- `cogilla.tfbackend`: `bucket`, the private S3 bucket in Cogilla's account that keeps OpenTofu's records. Treat it like a key: the records contain the app's OpenRouter key and the Google client secret

Sign in to Cogilla's AWS account in the terminal, for example with `aws sso login` and `AWS_PROFILE`. That is the only sign-in needed: OpenTofu finds the other keys in AWS.

Then, in this folder:

    tofu init -backend-config=<private folder>/cogilla.tfbackend
    tofu plan -var-file=<private folder>/cogilla.tfvars
    tofu apply -var-file=<private folder>/cogilla.tfvars

**The first time on what already exists**, copy the private `imports.tf` into this folder before `plan`: OpenTofu then takes over the existing resources instead of creating them again. The plan must say "will be imported" for each of them.

Read the plan before typing "yes". Stop if it wants to destroy or replace something you did not mean to change.

## The keys

AWS Parameter Store, in Cogilla's account, keeps every key, encrypted. It is free; Secrets Manager costs $0.40 a month for each secret.

These are created by hand, then saved with `./save-keys.sh` under `/cogilla/keys/`:

| Name | Where to create it | What it needs |
|---|---|---|
| `cloudflare` | Cloudflare, My Profile, API Tokens | Zone Edit and DNS Edit, only on this domain |
| `porkbun-api-key`, `porkbun-secret-key` | porkbun.com/account/api | Permissions `read` and `domains`, only on this domain. Turn on API access in the domain's settings |
| `openrouter` | OpenRouter, the Cogilla workspace, Keys, Management keys | Custom access: Read & Write on API keys and Workspaces. To build from zero there is no workspace yet: create it in the account's settings instead |
| `google-client-secret` | Google, see "By hand" | |

Keep a copy in a password manager: it is needed if the AWS account is lost. To replace a key, create the new one, save it in both places, run OpenTofu, then delete the old one.

OpenTofu creates the other two by itself, for the server: `/cogilla/openrouter` and `/cogilla/token-key`.

## By hand

- **Domain:** bought on Porkbun.
- **OpenRouter:** payments and top-ups.
- **Google sign-in:** Google has no way to create the client from code.
  1. In the Google Cloud console, open Google Auth Platform and fill in Branding and Audience.
  2. In Clients, create a client of type "Web application".
  3. Under "Authorized redirect URIs", add `https://<sign_in_prefix>.auth.eu-west-1.amazoncognito.com/oauth2/idpresponse` (later, `tofu output google_redirect_uri` prints it).
  4. Google shows the client secret only once: save it with `./save-keys.sh` and in the password manager.

## Rebuild from zero

1. Create the account and the bucket for the records (private `infrastructure` repository), and save the keys with `./save-keys.sh`.
2. Run `plan` and `apply`, without `imports.tf`.
3. Put `tofu output deploy_role_arn` in the repository's Actions secret `AWS_DEPLOY_ROLE_ARN`, and run the deploy of `main` again. This needs the deploy without CDK (#27).
4. Click the link in the email AWS sends to confirm the alarms.

The players' accounts and progress are data, not code. The table can go back to any moment of the last 7 days, always into a new table. The accounts have no backup, so `sign-in.tf` and `data.tf` refuse to delete either.
