# Cogilla's whole infrastructure: domain, site, API, data, sign-in, AI and alarms.
# How to run it: README.md in this folder. Nothing private goes in these files: the repository is public.

terraform {
  required_version = ">= 1.11"

  # The bucket is given at "tofu init", because its name contains an account number.
  backend "s3" {
    key          = "cogilla.tfstate"
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true
  }

  # The records contain keys. Encrypted here, before they leave the computer: who can read the bucket cannot read them.
  encryption {
    key_provider "pbkdf2" "passphrase" {
      passphrase = var.records_passphrase
    }
    method "aes_gcm" "records" {
      keys = key_provider.pbkdf2.passphrase
    }
    state {
      method   = method.aes_gcm.records
      enforced = true
    }
    plan {
      method   = method.aes_gcm.records
      enforced = true
    }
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

# One sign-in, to the main account. From there it enters Cogilla's account, and refuses any other.
provider "aws" {
  region              = "eu-west-1"
  allowed_account_ids = [var.aws_account_id]
  assume_role {
    role_arn = "arn:aws:iam::${var.aws_account_id}:role/OrganizationAccountAccessRole"
  }
}

# These three read their keys from the environment (see README.md), never from a file here.
provider "cloudflare" {}
provider "porkbun" {}
provider "openrouter" {}
