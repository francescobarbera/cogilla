# The site, on Amplify. Files are published by GitHub at every merge: no repository is connected here.

resource "aws_amplify_app" "site" {
  name     = "cogilla"
  platform = "WEB"

  # Must come before the catch-all: Amplify applies the first rule that matches.
  custom_rule {
    source = "https://www.${var.domain}"
    target = "https://${var.domain}"
    status = "301"
  }
  custom_rule {
    source = "/<*>"
    target = "/index.html"
    status = "404-200"
  }

  # Amplify gives the headers back as JSON with "pattern" first. Written in any other way, every plan would show a change.
  custom_headers = "[{\"pattern\":\"**\",\"headers\":${jsonencode([
    { key = "Strict-Transport-Security", value = "max-age=31536000; includeSubDomains" },
    { key = "X-Content-Type-Options", value = "nosniff" },
    { key = "Referrer-Policy", value = "no-referrer" },
    { key = "X-Frame-Options", value = "DENY" },
  ])}}]"

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_amplify_branch" "main" {
  app_id            = aws_amplify_app.site.id
  branch_name       = "main"
  stage             = "DEVELOPMENT"
  enable_auto_build = false

  # Public settings, read by the build. No secrets.
  environment_variables = {
    VITE_API_URL           = aws_apigatewayv2_api.api.api_endpoint
    VITE_COGNITO_DOMAIN    = "https://${aws_cognito_user_pool_domain.players.domain}.auth.eu-west-1.amazoncognito.com"
    VITE_COGNITO_CLIENT_ID = aws_cognito_user_pool_client.site.id
    VITE_PRIVACY_MODEL     = var.openrouter_model
    VITE_CONTACT_EMAIL     = var.contact_email
    VITE_DAILY_LIMIT       = tostring(var.daily_limit)
  }
}

# How the deploy script finds the site.
resource "aws_ssm_parameter" "amplify_app" {
  name  = "/cogilla/amplify-app-id"
  type  = "String"
  value = aws_amplify_app.site.id
}
