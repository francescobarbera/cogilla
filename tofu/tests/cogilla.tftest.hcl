# Checks on the code alone: every provider is simulated, so no keys and no real services. Run with "tofu test".

mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{}" }
  }

  # The provider checks the shape of these even when AWS is simulated.
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::000000000000:role/dummy" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:eu-west-1:000000000000:dummy" }
  }
  mock_resource "aws_apigatewayv2_api" {
    defaults = { execution_arn = "arn:aws:execute-api:eu-west-1:000000000000:dummy" }
  }
  mock_resource "aws_amplify_domain_association" {
    defaults = { certificate_verification_dns_record = "_dummy.cogilla.fun. CNAME _dummy.acm-validations.aws." }
  }
}
mock_provider "cloudflare" {}
mock_provider "porkbun" {}
mock_provider "openrouter" {}

variables {
  read_keys             = false
  aws_account_id        = "000000000000"
  cloudflare_account_id = "dummy"
  google_client_id      = "dummy.apps.googleusercontent.com"
  openrouter_model      = "vendor/model"
  contact_email         = "privacy@example.com"
}

run "safe_by_default" {
  command = plan

  assert {
    condition     = toset([for r in aws_apigatewayv2_route.api : r.route_key]) == toset(["DELETE /account", "GET /me", "GET /progress", "POST /consent", "POST /contest", "POST /exercise", "POST /insist", "POST /review"])
    error_message = "The API must have exactly the routes the backend answers."
  }
  assert {
    condition     = alltrue([for r in aws_apigatewayv2_route.api : r.authorization_type == "JWT"])
    error_message = "Every route must require a signed-in player."
  }
  assert {
    condition     = alltrue([for c in [aws_cognito_user_pool_client.site, aws_cognito_user_pool_client.iphone] : c.supported_identity_providers == toset(["Google"]) && c.allowed_oauth_flows == toset(["code"])])
    error_message = "Google must be the only way in."
  }
  assert {
    condition     = aws_cognito_user_pool_client.iphone.callback_urls == toset(["cogilla://signin"])
    error_message = "The iPhone client must come back only to the app."
  }

  # Losing data
  assert {
    condition     = aws_cognito_user_pool.players.deletion_protection == "ACTIVE" && aws_dynamodb_table.players.deletion_protection_enabled
    error_message = "Accounts and database must be protected from deletion."
  }
  assert {
    condition     = one(aws_dynamodb_table.players.point_in_time_recovery).enabled && one(aws_dynamodb_table.players.point_in_time_recovery).recovery_period_in_days == 7
    error_message = "Backups must cover 7 days, as the privacy page says."
  }

  # Keys
  assert {
    condition     = alltrue([for p in [aws_ssm_parameter.openrouter, aws_ssm_parameter.token_key] : p.type == "SecureString"])
    error_message = "Keys must be stored encrypted."
  }

  # Permissions
  assert {
    condition     = !anytrue([for a in flatten([for d in [data.aws_iam_policy_document.api, data.aws_iam_policy_document.deploy] : [for s in d.statement : tolist(s.actions)]]) : strcontains(a, "*")])
    error_message = "No wildcard actions."
  }
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.deploy_trust.statement : { for c in s.condition : c.variable => [c.test, tolist(c.values)] }]) == jsonencode([{
      "token.actions.githubusercontent.com:aud" = ["StringEquals", ["sts.amazonaws.com"]]
      "token.actions.githubusercontent.com:sub" = ["StringEquals", ["repo:francescobarbera@2471086/cogilla@1454540584:ref:refs/heads/main"]]
    }])
    error_message = "Only this repository's main branch may deploy, by exact match."
  }

  # The site's settings are public
  assert {
    condition     = toset(keys(aws_amplify_branch.main.environment_variables)) == toset(["VITE_API_URL", "VITE_COGNITO_CLIENT_ID", "VITE_COGNITO_DOMAIN", "VITE_CONTACT_EMAIL", "VITE_DAILY_LIMIT", "VITE_PRIVACY_MODEL"])
    error_message = "Only these settings may reach the public site."
  }

  assert {
    condition     = aws_lambda_function.api.environment[0].variables["DAILY_LIMIT"] == "5" && aws_lambda_function.api.environment[0].variables["MODEL_DAILY_LIMIT"] == "100"
    error_message = "Default limits are 5 questions and 100 AI calls a day."
  }
  assert {
    condition     = length(aws_cloudwatch_log_metric_filter.cogilla) <= 10
    error_message = "CloudWatch's free tier has 10 custom metrics."
  }
}

run "rejects_a_wrong_daily_limit" {
  command = plan
  variables {
    daily_limit = 21
  }
  expect_failures = [var.daily_limit]
}

run "rejects_limits_that_are_not_whole" {
  command = plan
  variables {
    daily_limit       = 3.5
    model_daily_limit = 1.5
  }
  expect_failures = [var.daily_limit, var.model_daily_limit]
}
