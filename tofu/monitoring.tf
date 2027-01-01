# One dashboard and two email alarms, inside CloudWatch's free tier: 10 custom metrics, 3 dashboards, 10 alarms.
# The Cogilla metrics are read from the numbers and codes the backend logs (backend/src/log.ts).

locals {
  metrics = {
    RoundsStarted = { pattern = "{ $.message.event = \"round_started\" }", value = "1" }
    # Once per player and day (the Italian one): the server knows when a round is the first.
    DailyPlayers    = { pattern = "{ $.message.event = \"round_started\" && $.message.firstToday = 1 }", value = "1" }
    RegisteredUsers = { pattern = "{ $.message.event = \"registered_users\" && $.message.count >= 0 }", value = "$.message.count" }
    RoundsFinished  = { pattern = "{ $.message.event = \"round_finished\" }", value = "1" }
    AiDuration      = { pattern = "{ $.message.event = \"ai_call\" }", value = "$.message.ms" }
    AiTokensIn      = { pattern = "{ $.message.event = \"ai_call\" && $.message.tokensIn >= 0 }", value = "$.message.tokensIn" }
    AiTokensOut     = { pattern = "{ $.message.event = \"ai_call\" && $.message.tokensOut >= 0 }", value = "$.message.tokensOut" }
    # A player reaching the daily cap (model_limit) is not a failure of the AI.
    AiFailures = { pattern = "{ ($.message.event = \"llm_failed\" || $.message.event = \"llm_invalid_output\") && $.message.code != \"model_limit\" }", value = "1" }
  }
}

resource "aws_cloudwatch_log_metric_filter" "cogilla" {
  for_each = local.metrics

  name           = each.key
  log_group_name = aws_cloudwatch_log_group.api.name
  pattern        = each.value.pattern
  metric_transformation {
    name      = each.key
    namespace = "Cogilla"
    value     = each.value.value
  }
}

# Every hour the server logs how many accounts exist, also when nobody plays.
resource "aws_cloudwatch_event_rule" "count_users" {
  name                = "cogilla-count-users"
  schedule_expression = "rate(1 hour)"
}

resource "aws_cloudwatch_event_target" "count_users" {
  rule  = aws_cloudwatch_event_rule.count_users.name
  arn   = aws_lambda_function.api.arn
  input = jsonencode({ task = "count_users" }) # read in backend/src/handler.ts
}

resource "aws_lambda_permission" "count_users" {
  statement_id  = "count-users"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.count_users.arn
}

resource "aws_sns_topic" "alarms" {
  name = "cogilla-alarms"
}

# AWS sends a confirmation email: until someone confirms it, alarms reach nobody.
resource "aws_sns_topic_subscription" "alarms" {
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.contact_email
}

resource "aws_cloudwatch_metric_alarm" "server_errors" {
  alarm_name          = "cogilla-server-errors"
  alarm_description   = "Cogilla: 3 or more requests failed on the server in 15 minutes."
  namespace           = "AWS/ApiGateway"
  metric_name         = "5xx"
  dimensions          = { ApiId = aws_apigatewayv2_api.api.id }
  statistic           = "Sum"
  period              = 900
  evaluation_periods  = 1
  threshold           = 3
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

resource "aws_cloudwatch_metric_alarm" "ai_not_answering" {
  alarm_name          = "cogilla-ai-not-answering"
  alarm_description   = "Cogilla: the AI failed 3 or more steps (question, defence or tip) in 15 minutes. Check OpenRouter's status, credit and key."
  namespace           = "Cogilla"
  metric_name         = "AiFailures"
  statistic           = "Sum"
  period              = 900
  evaluation_periods  = 1
  threshold           = 3
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]
}

locals {
  hour = 3600
  day  = 86400

  count_axis = { min = 0, showUnits = false }
  time_axis  = { min = 0, showUnits = false, label = "ms" }

  # One row per heading: two or three graphs, each with its lines as [namespace, metric, dimensions..., options].
  api_metric    = { for m in ["Count", "5xx", "4xx", "Latency"] : m => ["AWS/ApiGateway", m, "ApiId", aws_apigatewayv2_api.api.id] }
  lambda_metric = { for m in ["Errors", "Throttles"] : m => ["AWS/Lambda", m, "FunctionName", aws_lambda_function.api.function_name] }
  dashboard = [
    {
      title = "Players"
      graphs = [
        { title = "Registered users", axis = local.count_axis, lines = [
          ["Cogilla", "RegisteredUsers", { label = "Accounts", period = local.hour, stat = "Maximum" }],
        ] },
        { title = "People who played per day", axis = local.count_axis, lines = [
          ["Cogilla", "DailyPlayers", { label = "Players", period = local.day, stat = "Sum" }],
        ] },
        { title = "Rounds per day", axis = local.count_axis, lines = [
          ["Cogilla", "RoundsStarted", { label = "Started", period = local.day, stat = "Sum" }],
          ["Cogilla", "RoundsFinished", { label = "Finished", period = local.day, stat = "Sum" }],
        ] },
      ]
    },
    {
      title = "Activity"
      graphs = [
        { title = "Rounds per hour", axis = local.count_axis, lines = [
          ["Cogilla", "RoundsStarted", { label = "Started", period = local.hour, stat = "Sum" }],
          ["Cogilla", "RoundsFinished", { label = "Finished", period = local.hour, stat = "Sum" }],
        ] },
        { title = "Requests per hour", axis = local.count_axis, lines = [
          concat(local.api_metric["Count"], [{ label = "Requests", period = local.hour, stat = "Sum" }]),
        ] },
      ]
    },
    {
      title = "AI"
      graphs = [
        { title = "AI calls and failed steps per hour", axis = local.count_axis, lines = [
          ["Cogilla", "AiDuration", { label = "Calls", period = local.hour, stat = "SampleCount" }],
          ["Cogilla", "AiFailures", { label = "Failed steps (question, defence, tip)", period = local.hour, stat = "Sum" }],
        ] },
        { title = "AI answer time", axis = local.time_axis, lines = [
          ["Cogilla", "AiDuration", { label = "Typical", period = local.hour, stat = "p50" }],
          ["Cogilla", "AiDuration", { label = "Slowest 5%", period = local.hour, stat = "p95" }],
        ] },
        { title = "AI tokens per day", axis = local.count_axis, lines = [
          ["Cogilla", "AiTokensIn", { label = "Sent", period = local.day, stat = "Sum" }],
          ["Cogilla", "AiTokensOut", { label = "Received", period = local.day, stat = "Sum" }],
        ] },
      ]
    },
    {
      title = "Health"
      graphs = [
        { title = "Failed requests per hour", axis = local.count_axis, lines = [
          concat(local.api_metric["5xx"], [{ label = "Server errors (5xx)", period = local.hour, stat = "Sum" }]),
          concat(local.api_metric["4xx"], [{ label = "Refused requests (4xx)", period = local.hour, stat = "Sum" }]),
        ] },
        { title = "Response time", axis = local.time_axis, lines = [
          concat(local.api_metric["Latency"], [{ label = "Typical", period = local.hour, stat = "p50" }]),
          concat(local.api_metric["Latency"], [{ label = "Slowest 5%", period = local.hour, stat = "p95" }]),
        ] },
        { title = "Lambda crashes and throttles per hour", axis = local.count_axis, lines = [
          concat(local.lambda_metric["Errors"], [{ label = "Crashes", period = local.hour, stat = "Sum" }]),
          concat(local.lambda_metric["Throttles"], [{ label = "Throttles", period = local.hour, stat = "Sum" }]),
        ] },
      ]
    },
  ]
}

resource "aws_cloudwatch_dashboard" "cogilla" {
  dashboard_name = "Cogilla"
  dashboard_body = jsonencode({
    start          = "-P7D"
    periodOverride = "inherit"
    widgets = concat(
      flatten([for r, row in local.dashboard : concat(
        [{ type = "text", x = 0, y = r * 7, width = 24, height = 1, properties = { markdown = "## ${row.title}", background = "transparent" } }],
        [for g, graph in row.graphs : {
          type = "metric", x = g * 24 / length(row.graphs), y = r * 7 + 1, width = 24 / length(row.graphs), height = 6
          properties = {
            view    = "timeSeries"
            title   = graph.title
            region  = "eu-west-1"
            metrics = graph.lines
            yAxis   = { left = graph.axis }
          }
        }]
      )]),
      [{
        type = "log", x = 0, y = length(local.dashboard) * 7, width = 24, height = 6
        properties = {
          view   = "table"
          title  = "Latest errors"
          region = "eu-west-1"
          query  = "SOURCE '${aws_cloudwatch_log_group.api.name}' | fields @timestamp, message.event, message.code\n| filter level = \"ERROR\"\n| sort @timestamp desc\n| limit 20"
        }
      }]
    )
  })
}
