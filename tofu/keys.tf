# The keys created by hand. AWS keeps them, in Parameter Store: "save-keys.sh" writes them, OpenTofu only reads them.

# These open the other services. They are read at every run and never saved in OpenTofu's records.
ephemeral "aws_ssm_parameter" "key" {
  for_each = var.read_keys ? toset(["cloudflare", "openrouter", "porkbun-api-key", "porkbun-secret-key"]) : []

  arn = "arn:aws:ssm:eu-west-1:${var.aws_account_id}:parameter/cogilla/keys/${each.key}"
}

locals {
  keys = { for name in ["cloudflare", "openrouter", "porkbun-api-key", "porkbun-secret-key"] :
    name => try(ephemeral.aws_ssm_parameter.key[name].value, null)
  }
}

# Cognito needs this one, and the AWS provider can only pass it on by saving it in the records too.
data "aws_ssm_parameter" "google" {
  name = "/cogilla/keys/google-client-secret"
}
