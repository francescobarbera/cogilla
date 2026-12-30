# Cogilla in OpenTofu

Everything Cogilla needs, so that it can be rebuilt from code:

| File | What |
|---|---|
| `domain.tf` | Cloudflare zone and records, Porkbun nameservers, the link between the domain and the site |
| `site.tf` | The site on Amplify |
| `api.tf` | The API and the Lambda behind it, with its permissions and logs |
| `data.tf` | The database with its backups, and the key that seals the rounds in progress |
| `sign-in.tf`, `google.tf` | Sign-in with Google |
| `openrouter.tf` | OpenRouter workspace, key and monthly limit |
| `monitoring.tf` | Dashboard and email alarms |
| `deploy.tf` | What GitHub may do: publish the app's code and site, nothing else |

**Not applied yet.** Until the switch, the AWS part is still created by CDK (`infra/`), and every change goes there too.

## Run it

OpenTofu runs from the owner's computer, never from GitHub: its keys can take the site offline. This repository is public, so these stay in the owner's private `infrastructure` repository:

- `cogilla.tfvars`: the values without a default in `variables.tf`
- `cogilla.tfbackend`: `bucket`, the private S3 bucket that keeps OpenTofu's records. The records contain the OpenRouter key and the Google client secret, so they are encrypted with a passphrase

Sign in to the main AWS account as a user, not as root (root cannot enter another account), and set these keys in the terminal, from a password manager:

| Variable | Where to create it | What it needs |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare, My Profile, API Tokens | Zone Edit and DNS Edit, only on this domain |
| `PORKBUN_API_KEY`, `PORKBUN_SECRET_API_KEY` | porkbun.com/account/api | Permissions `read` and `domains`, only on this domain. Turn on API access in the domain's settings |
| `OPENROUTER_MANAGEMENT_KEY` | OpenRouter, the Cogilla workspace, Keys, Management keys | Custom access: Read & Write on API keys and Workspaces. To build from zero there is no workspace yet: create it in the account's settings instead |
| `TF_VAR_google_client_secret` | Google, see "By hand" | |
| `TF_VAR_records_passphrase` | The password manager: a random password | At least 16 characters. Without it the records cannot be read: everything would have to be imported again |

Then, in this folder:

    tofu init -backend-config=<private folder>/cogilla.tfbackend
    tofu plan -var-file=<private folder>/cogilla.tfvars
    tofu apply -var-file=<private folder>/cogilla.tfvars

**The first time on what already exists**, copy the private `imports.tf` into this folder before `plan`: OpenTofu then takes over the existing resources instead of creating them again. The plan must say "will be imported" for each of them.

Read the plan before typing "yes". Stop if it wants to destroy or replace something you did not mean to change.

## By hand

- **Domain:** bought on Porkbun.
- **OpenRouter:** payments and top-ups.
- **Google sign-in:** Google has no way to create the client from code.
  1. In the Google Cloud console, open Google Auth Platform and fill in Branding and Audience.
  2. In Clients, create a client of type "Web application".
  3. Under "Authorized redirect URIs", add `https://<sign_in_prefix>.auth.eu-west-1.amazoncognito.com/oauth2/idpresponse` (later, `tofu output google_redirect_uri` prints it).
  4. Google shows the client secret only once: save it in the password manager.

The server's keys are not on this list: OpenTofu creates them and puts them in Parameter Store, encrypted. Parameter Store is free; Secrets Manager costs $0.40 a month for each secret.

## Rebuild from zero

1. Run `plan` and `apply`, without `imports.tf`.
2. Put `tofu output deploy_role_arn` in the repository's Actions secret `AWS_DEPLOY_ROLE_ARN`, and run the deploy of `main` again.
3. Click the link in the email AWS sends to confirm the alarms.

The players' accounts and progress are data, not code. The table can go back to any moment of the last 7 days, always into a new table. The accounts have no backup, so `sign-in.tf` and `data.tf` refuse to delete either.
