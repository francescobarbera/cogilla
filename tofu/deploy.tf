# Lets GitHub publish the app's code and site at every merge, without a stored key.
# It cannot change anything else: infrastructure is applied by hand.

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "deploy_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Only jobs on this repository's main branch. The numeric ids are GitHub's immutable subject format:
    # a repository re-created with the same name would not match, and pull requests get another subject.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:francescobarbera@2471086/cogilla@1454540584:ref:refs/heads/main"]
    }
  }
}

data "aws_iam_policy_document" "deploy" {
  statement {
    actions   = ["lambda:UpdateFunctionCode", "lambda:GetFunctionConfiguration"]
    resources = [aws_lambda_function.api.arn]
  }
  statement {
    actions   = ["amplify:GetBranch", "amplify:CreateDeployment", "amplify:StartDeployment", "amplify:GetJob"]
    resources = [aws_amplify_branch.main.arn, "${aws_amplify_branch.main.arn}/*"]
  }
  statement {
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.amplify_app.arn]
  }
}

resource "aws_iam_role" "deploy" {
  name               = "cogilla-deploy"
  description        = "GitHub Actions deploys of the main branch."
  assume_role_policy = data.aws_iam_policy_document.deploy_trust.json
}

resource "aws_iam_role_policy" "deploy" {
  name   = "cogilla-deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

# How the deploy script finds the site.
resource "aws_ssm_parameter" "amplify_app" {
  name  = "/cogilla/amplify-app-id"
  type  = "String"
  value = aws_amplify_app.site.id
}

output "deploy_role_arn" {
  description = "Goes in the repository's Actions secret AWS_DEPLOY_ROLE_ARN."
  value       = aws_iam_role.deploy.arn
}
