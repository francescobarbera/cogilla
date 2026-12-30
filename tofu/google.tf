# Google has no way to create a sign-in client from code: README.md lists the steps.

output "google_redirect_uri" {
  description = "The address to authorize in the Google sign-in client."
  value       = "https://${var.sign_in_prefix}.auth.eu-west-1.amazoncognito.com/oauth2/idpresponse"
}
