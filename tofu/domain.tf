# Cloudflare (DNS) points to Amplify (the site). Porkbun, where the domain was bought, points to Cloudflare:
# that part is in the private "infrastructure" repository, because who controls Porkbun controls the domain.

resource "cloudflare_zone" "site" {
  account = { id = var.cloudflare_account_id }
  name    = var.domain
  type    = "full"

  lifecycle {
    prevent_destroy = true
  }
}

output "name_servers" {
  description = "What Porkbun must point to."
  value       = cloudflare_zone.site.name_servers
}

resource "aws_amplify_domain_association" "site" {
  app_id      = aws_amplify_app.site.id
  domain_name = var.domain

  # Amplify waits for the DNS records below, and they need its answer first.
  wait_for_verification = false

  sub_domain {
    branch_name = aws_amplify_branch.main.branch_name
    prefix      = ""
  }
  sub_domain {
    branch_name = aws_amplify_branch.main.branch_name
    prefix      = "www"
  }
}

locals {
  # Amplify answers with text: "<name>. CNAME <target>." for the certificate, " CNAME <target>" for each address.
  certificate = split(" ", trimspace(aws_amplify_domain_association.site.certificate_verification_dns_record))
  targets = {
    for s in aws_amplify_domain_association.site.sub_domain :
    s.prefix => trimsuffix(element(split(" ", trimspace(s.dns_record)), -1), ".")
  }
}

# "DNS only" (not proxied): Amplify has its own network and certificate.
resource "cloudflare_dns_record" "certificate" {
  zone_id = cloudflare_zone.site.id
  name    = trimsuffix(local.certificate[0], ".")
  type    = "CNAME"
  content = trimsuffix(element(local.certificate, -1), ".")
  ttl     = 1 # automatic
  proxied = false
}

resource "cloudflare_dns_record" "root" {
  zone_id = cloudflare_zone.site.id
  name    = var.domain
  type    = "CNAME"
  content = local.targets[""]
  ttl     = 1
  proxied = false
}

resource "cloudflare_dns_record" "www" {
  zone_id = cloudflare_zone.site.id
  name    = "www.${var.domain}"
  type    = "CNAME"
  content = local.targets["www"]
  ttl     = 1
  proxied = false
}
