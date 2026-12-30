# The AI service. Payments and top-ups are only on openrouter.ai.

resource "openrouter_workspace" "cogilla" {
  name = "Cogilla"
  slug = "cogilla"
}

resource "openrouter_api_key" "cogilla" {
  name         = "Cogilla"
  workspace_id = openrouter_workspace.cogilla.id
  limit        = var.openrouter_monthly_usd
  limit_reset  = "monthly"

  # A new key would leave the server with the old one.
  lifecycle {
    prevent_destroy = true
  }
}

# Where the server reads the key.
resource "aws_secretsmanager_secret" "openrouter" {
  name = "cogilla/openrouter"

  lifecycle {
    prevent_destroy = true
  }
}

# OpenRouter shows a key only when it is created, so this is possible only for a new one.
resource "aws_secretsmanager_secret_version" "openrouter" {
  count = var.from_zero ? 1 : 0

  secret_id                = aws_secretsmanager_secret.openrouter.id
  secret_string_wo         = openrouter_api_key.cogilla.key
  secret_string_wo_version = 1
}
