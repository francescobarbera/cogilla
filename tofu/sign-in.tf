# Players' sign-in: Cognito, with Google as the only way in.
# Progress is linked to each player's account in this pool: losing the pool means losing everyone's progress.

resource "aws_cognito_user_pool" "players" {
  name                     = var.user_pool_name
  deletion_protection      = "ACTIVE"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }

  dynamic "schema" {
    for_each = toset(["email", "given_name", "name"])
    content {
      name                = schema.value
      attribute_data_type = "String"
      mutable             = true
      required            = false
      string_attribute_constraints {
        min_length = "0"
        max_length = "2048"
      }
    }
  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [schema] # AWS cannot change it on an existing pool
  }
}

resource "aws_cognito_user_pool_domain" "players" {
  user_pool_id = aws_cognito_user_pool.players.id
  domain       = var.sign_in_prefix
}

data "aws_secretsmanager_secret_version" "google" {
  secret_id = aws_secretsmanager_secret.google.id
}

resource "aws_cognito_identity_provider" "google" {
  user_pool_id  = aws_cognito_user_pool.players.id
  provider_name = "Google"
  provider_type = "Google"

  provider_details = {
    client_id        = var.google_client_id
    client_secret    = jsondecode(data.aws_secretsmanager_secret_version.google.secret_string)["clientSecret"]
    authorize_scopes = "openid email profile"
  }

  attribute_mapping = {
    email      = "email"
    given_name = "given_name"
    name       = "name"
  }

  lifecycle {
    # AWS adds Google's own addresses to provider_details by itself.
    ignore_changes = [
      provider_details["attributes_url"], provider_details["attributes_url_add_attributes"], provider_details["authorize_url"],
      provider_details["oidc_issuer"], provider_details["token_request_method"], provider_details["token_url"],
      attribute_mapping["username"],
    ]
  }
}

locals {
  # The Amplify address keeps working next to the domain.
  origins = ["https://${var.domain}", "https://main.${aws_amplify_app.site.default_domain}"]
}

resource "aws_cognito_user_pool_client" "site" {
  name         = "site"
  user_pool_id = aws_cognito_user_pool.players.id

  supported_identity_providers         = [aws_cognito_identity_provider.google.provider_name]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  callback_urls                        = [for o in local.origins : "${o}/"]
  logout_urls                          = [for o in local.origins : "${o}/"]
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true

  id_token_validity      = 60
  access_token_validity  = 60
  refresh_token_validity = 24 * 60
  token_validity_units {
    id_token      = "minutes"
    access_token  = "minutes"
    refresh_token = "minutes"
  }
}

# The iPhone app keeps its refresh token in the Keychain, so it stays signed in for longer.
resource "aws_cognito_user_pool_client" "iphone" {
  name         = "iphone"
  user_pool_id = aws_cognito_user_pool.players.id

  supported_identity_providers         = [aws_cognito_identity_provider.google.provider_name]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = ["code"]
  allowed_oauth_scopes                 = ["openid", "email", "profile"]
  callback_urls                        = ["cogilla://signin"] # same value in ios/Cogilla/Auth.swift
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true

  id_token_validity      = 60
  access_token_validity  = 60
  refresh_token_validity = 90 * 24 * 60
  token_validity_units {
    id_token      = "minutes"
    access_token  = "minutes"
    refresh_token = "minutes"
  }
}
