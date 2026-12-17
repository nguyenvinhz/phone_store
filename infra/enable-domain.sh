#!/bin/bash
# Run from the existing EC2 release timer. Never request a certificate before DNS is ready.
set -euo pipefail
umask 077
cd /opt/mobigo
domain=craveshop.id.vn
old=$(sed -n 's/^MOBIGO_PUBLIC_URL=https:\/\/mobigo\.\([0-9.]*\)\.sslip\.io$/\1/p' service.env)
[[ "$old" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 0
[[ "$(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u)" = "$old" ]] || exit 0
original="mobigo.$old.sslip.io"
if [[ "$(head -1 Caddyfile)" = "$original {" ]]; then
  cp -p Caddyfile Caddyfile.before-domain
  # Keep the inode of the file bind-mounted into the existing Caddy container.
  sed "1s/ {$/, $domain {/" Caddyfile.before-domain > Caddyfile
  if ! docker exec tls caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
    cat Caddyfile.before-domain > Caddyfile
    exit 1
  fi
fi
[[ "$(head -1 Caddyfile)" = "$original, $domain {" ]] || exit 1
# Keep the working callback until a live TLS request reaches this exact server.
curl --max-time 5 --silent --fail --resolve "$domain:443:$old" "https://$domain/api/health" |
  grep -Eq '"revision"[[:space:]]*:[[:space:]]*"[a-f0-9]{40}"' || exit 0
sed "s|^MOBIGO_PUBLIC_URL=.*|MOBIGO_PUBLIC_URL=https://$domain|" service.env > service.env.next
chmod 600 service.env.next
mv service.env.next service.env
echo 'Verified HTTPS domain ready for the next release'
