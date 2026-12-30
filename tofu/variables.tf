variable "records_passphrase" {
  description = "Encrypts OpenTofu's records. Given as TF_VAR_records_passphrase, never in a file."
  type        = string
  sensitive   = true
}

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

variable "google_client_id" {
  description = "The Google sign-in client."
  type        = string
}

variable "google_client_secret" {
  description = "The secret of the Google sign-in client. Given as TF_VAR_google_client_secret, never in a file."
  type        = string
  sensitive   = true
}

variable "openrouter_model" {
  description = "The AI model that writes and checks the answers, as OpenRouter names it."
  type        = string
}

variable "contact_email" {
  description = "Shown on the privacy page. Alarms are sent here."
  type        = string
}

variable "daily_limit" {
  description = "Questions a player can ask in a day."
  type        = number
  default     = 5

  validation {
    condition     = var.daily_limit >= 3 && var.daily_limit <= 20
    error_message = "daily_limit must be 3-20."
  }
}

variable "model_daily_limit" {
  description = "AI calls a player can cause in a day (see README.md in the main folder)."
  type        = number
  default     = 100

  validation {
    condition     = var.model_daily_limit >= 1 && var.model_daily_limit <= 1000
    error_message = "model_daily_limit must be 1-1000."
  }
}

# AWS cannot rename these two without recreating them, so the ones created by CDK keep their old names.
variable "table_name" {
  description = "The database table."
  type        = string
  default     = "cogilla"
}

variable "user_pool_name" {
  description = "The players' sign-in pool."
  type        = string
  default     = "cogilla"
}
