# One Lambda behind an HTTP API. Every address requires a signed-in player.

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/cogilla-api"
  retention_in_days = 14
}

data "aws_iam_policy_document" "api_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# Least privilege: only the operations the code uses, only on Cogilla's own resources.
data "aws_iam_policy_document" "api" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.api.arn}:*"]
  }
  statement {
    actions   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query", "dynamodb:BatchWriteItem"]
    resources = [aws_dynamodb_table.players.arn]
  }
  statement {
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.token_key.arn, aws_ssm_parameter.openrouter.arn]
  }
  statement {
    actions   = ["cognito-idp:AdminGetUser", "cognito-idp:AdminUserGlobalSignOut", "cognito-idp:AdminDeleteUser", "cognito-idp:DescribeUserPool"]
    resources = [aws_cognito_user_pool.players.arn]
  }
}

resource "aws_iam_role" "api" {
  name               = "cogilla-api"
  assume_role_policy = data.aws_iam_policy_document.api_trust.json

  # The most a role created here can ever do. The limit is set in the private "infrastructure" repository.
  permissions_boundary = "arn:aws:iam::${var.aws_account_id}:policy/cogilla-boundary"
}

resource "aws_iam_role_policy" "api" {
  name   = "cogilla-api"
  role   = aws_iam_role.api.id
  policy = data.aws_iam_policy_document.api.json
}

# Only to create the function. The real code is published by GitHub at every merge.
data "archive_file" "placeholder" {
  type        = "zip"
  output_path = "${path.module}/.terraform/placeholder.zip"
  source {
    filename = "index.mjs"
    content  = "export const handler = async () => ({ statusCode: 503 });"
  }
}

resource "aws_lambda_function" "api" {
  function_name = "cogilla-api"
  role          = aws_iam_role.api.arn
  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handler"
  memory_size   = 512
  timeout       = 29

  filename         = data.archive_file.placeholder.output_path
  source_code_hash = data.archive_file.placeholder.output_base64sha256

  environment {
    variables = {
      TABLE_NAME           = aws_dynamodb_table.players.name
      DAILY_LIMIT          = tostring(var.daily_limit)
      MODEL_DAILY_LIMIT    = tostring(var.model_daily_limit)
      OPENROUTER_MODEL     = var.openrouter_model
      USER_POOL_ID         = aws_cognito_user_pool.players.id
      USER_POOL_CLIENT_IDS = "${aws_cognito_user_pool_client.site.id},${aws_cognito_user_pool_client.iphone.id}"
      NODE_OPTIONS         = "--enable-source-maps"

      # With the version, so that a new key also restarts the Lambda, which keeps the old one in memory.
      OPENROUTER_KEY_PARAMETER = "${aws_ssm_parameter.openrouter.name}:${aws_ssm_parameter.openrouter.version}"
      TOKEN_KEY_PARAMETER      = "${aws_ssm_parameter.token_key.name}:${aws_ssm_parameter.token_key.version}"
    }
  }

  # The metric filters in monitoring.tf read these lines as JSON.
  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.api.name
  }

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }

  depends_on = [aws_iam_role_policy.api]
}

# The site and the iPhone app know this address: a new API means publishing both again.
resource "aws_apigatewayv2_api" "api" {
  name          = "cogilla"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = local.origins
    allow_methods = ["GET", "POST", "DELETE"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 3600
  }

  lifecycle {
    prevent_destroy = true
  }
}

# The daily cap protects each player's questions; this protects everything else.
resource "aws_apigatewayv2_stage" "live" {
  api_id      = aws_apigatewayv2_api.api.id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_rate_limit  = 10
    throttling_burst_limit = 20
  }
}

resource "aws_apigatewayv2_authorizer" "players" {
  api_id           = aws_apigatewayv2_api.api.id
  name             = "Cognito"
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]

  jwt_configuration {
    issuer   = "https://${aws_cognito_user_pool.players.endpoint}"
    audience = [aws_cognito_user_pool_client.site.id, aws_cognito_user_pool_client.iphone.id]
  }
}

resource "aws_apigatewayv2_integration" "api" {
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api.arn
  payload_format_version = "2.0"

  depends_on = [aws_lambda_permission.api]
}

resource "aws_apigatewayv2_route" "api" {
  for_each = toset([
    "GET /me", "POST /consent", "POST /exercise", "POST /contest",
    "POST /insist", "POST /review", "GET /progress", "DELETE /account",
  ])

  api_id             = aws_apigatewayv2_api.api.id
  route_key          = each.key
  target             = "integrations/${aws_apigatewayv2_integration.api.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.players.id
}

resource "aws_lambda_permission" "api" {
  statement_id  = "http-api"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api.execution_arn}/*/*"
}
