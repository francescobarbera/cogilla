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

  # When the key is replaced, the old one works until the server has the new one.
  lifecycle {
    create_before_destroy = true
  }
}

# Where the server reads the key.
resource "aws_ssm_parameter" "openrouter" {
  name  = "/cogilla/openrouter"
  type  = "SecureString" # encrypted
  value = openrouter_api_key.cogilla.key
}
