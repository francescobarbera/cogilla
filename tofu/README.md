# Cogilla in OpenTofu

What Cogilla needs outside its CDK stack (`infra/`), so that it can be rebuilt from code:

| File | What |
|---|---|
| `domain.tf` | Cloudflare zone and records, Porkbun nameservers, the link between the domain and the site |
| `openrouter.tf` | OpenRouter workspace, key and monthly limit, and the AWS secret that holds the key |
| `google.tf` | The AWS secret for Google sign-in, and the address to authorize at Google |

The rest of the app is still created by CDK. It moves here next.

## Run it

OpenTofu runs from the owner's computer, never from GitHub: its keys can take the site offline. This repository is public, so these stay in the owner's private `infrastructure` repository:

- `cogilla.tfvars`: `aws_account_id` and `cloudflare_account_id`
- `cogilla.tfbackend`: `bucket`, the private S3 bucket that keeps OpenTofu's records

Sign in to the main AWS account as a user, not as root (root cannot enter another account), and set these keys in the terminal:

| Variable | Where to create it | What it needs |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare, My Profile, API Tokens | Zone Edit and DNS Edit, only on this domain |
| `PORKBUN_API_KEY`, `PORKBUN_SECRET_API_KEY` | porkbun.com/account/api | Permissions `read` and `domains`, only on this domain. Turn on API access in the domain's settings |
| `OPENROUTER_MANAGEMENT_KEY` | OpenRouter, the Cogilla workspace, Keys, Management keys | Custom access: Read & Write on API keys and Workspaces. To build from zero there is no workspace yet: create it in the account's settings instead |

Then, in this folder:

    tofu init -backend-config=<private folder>/cogilla.tfbackend
    tofu plan -var-file=<private folder>/cogilla.tfvars
    tofu apply -var-file=<private folder>/cogilla.tfvars

Read the plan before typing "yes". Stop if it wants to destroy or replace something you did not mean to change.

## By hand

- **Domain:** bought on Porkbun.
- **OpenRouter:** payments and top-ups.
- **Google sign-in:** Google has no way to create the client from code.
  1. In the Google Cloud console, open Google Auth Platform and fill in Branding and Audience.
  2. In Clients, create a client of type "Web application".
  3. Under "Authorized redirect URIs", add the address printed by `tofu output google_redirect_uri`.
  4. Google shows the client secret only once. Save it in the AWS secret `cogilla/google-oauth` as `{"clientSecret": "..."}` and in a password manager.

## Rebuild from zero

Add `-var from_zero=true` to `plan` and `apply`: the new OpenRouter key then goes into its AWS secret by itself.
