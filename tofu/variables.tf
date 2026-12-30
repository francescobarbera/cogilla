variable "aws_account_id" {
  description = "Cogilla's AWS account."
  type        = string
}

variable "cloudflare_account_id" {
  description = "The Cloudflare account that holds the domain."
  type        = string
}

variable "domain" {
  description = "The site's domain, bought by hand on Porkbun. Same value as customDomain in infra/cdk.json."
  type        = string
  default     = "cogilla.fun"
}

variable "sign_in_prefix" {
  description = "First part of the sign-in address, <prefix>.auth.eu-west-1.amazoncognito.com."
  type        = string
  default     = "cogilla"
}

variable "openrouter_monthly_usd" {
  description = "The most the app can spend on AI in a month."
  type        = number
  default     = 10
}

variable "from_zero" {
  description = "True when building everything anew: the new OpenRouter key is put in its secret. False when the key already exists."
  type        = bool
  default     = false
}
