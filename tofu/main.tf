# Cogilla's whole infrastructure: domain, site, API, data, sign-in, AI and alarms.
# How to run it: README.md in this folder. Nothing private goes in these files: the repository is public.

terraform {
  required_version = ">= 1.11"

  # A private bucket in Cogilla's own account: the records contain two keys (see README.md).
  # Its name is given at "tofu init", because it contains the account number.
  backend "s3" {
    key          = "cogilla.tfstate"
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true
  }

  required_providers {
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.7"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
    # The next two can take the domain or the AI budget away, and are young or unofficial: exact versions only.
    porkbun = {
      source  = "marcfrederick/porkbun"
      version = "1.4.0"
    }
    openrouter = {
      source  = "OpenRouterTeam/openrouter"
      version = "0.3.521"
    }
  }
}

# Uses the AWS sign-in of whoever runs it, a person or GitHub, and refuses any account but Cogilla's.
provider "aws" {
  region              = "eu-west-1"
  allowed_account_ids = [var.aws_account_id]
}

provider "cloudflare" {
  api_token = local.keys["cloudflare"]
}

provider "porkbun" {
  api_key        = local.keys["porkbun-api-key"]
  secret_api_key = local.keys["porkbun-secret-key"]
}

provider "openrouter" {
  api_key = local.keys["openrouter"]
}
