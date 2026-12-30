# Consent, daily counters and progress, in one table. "ttl" expires the counters.
resource "aws_dynamodb_table" "players" {
  name                        = var.table_name
  billing_mode                = "PAY_PER_REQUEST"
  hash_key                    = "pk"
  range_key                   = "sk"
  deletion_protection_enabled = true

  attribute {
    name = "pk"
    type = "S"
  }
  attribute {
    name = "sk"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  # The privacy page and the delete dialog state these days: change them together.
  point_in_time_recovery {
    enabled                 = true
    recovery_period_in_days = 7
  }

  server_side_encryption {
    enabled = true
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Seals the rounds in progress. A new key only interrupts the rounds of the last two hours.
ephemeral "random_password" "token_key" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "token_key" {
  name        = "cogilla/token-key"
  description = "Key material for the encrypted exercise token (generated)."
}

resource "aws_secretsmanager_secret_version" "token_key" {
  secret_id                = aws_secretsmanager_secret.token_key.id
  secret_string_wo         = ephemeral.random_password.token_key.result
  secret_string_wo_version = 1 # raise it to make a new key
}
