#!/bin/bash
# Stage HTTPS from the EC2 release timer. Changing the payment callback requires --activate.
set -euo pipefail
umask 077
cd /opt/mobigo
mode=${1:-stage}
[[ $# -le 1 && ( "$mode" = stage || "$mode" = --activate ) ]] || exit 2
domain=mobigo.10b26924.nip.io
first=$(head -1 Caddyfile)
first_host=${first%%[ ,]*}
[[ "$first_host" =~ ^mobigo\.([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)\.sslip\.io$ ]] || exit 1
old=${BASH_REMATCH[1]}
original="mobigo.$old.sslip.io"
addresses=$(getent ahostsv4 "$domain" | awk '{print $1}' | sort -u) || addresses=''
if [[ "$addresses" != "$old" ]]; then
  [[ "$mode" = stage ]] && exit 0
  echo 'The short hostname does not resolve exclusively to the EC2 address' >&2
  exit 1
fi
if [[ "$first" = "$original {" ]]; then
  cp -p Caddyfile Caddyfile.before-short-domain
  # Keep the inode of the file bind-mounted into the existing Caddy container.
  sed "1s/ {$/, $domain {/" Caddyfile.before-short-domain > Caddyfile
  if ! docker exec tls caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
    cat Caddyfile.before-short-domain > Caddyfile
    exit 1
  fi
fi
[[ "$(head -1 Caddyfile)" = "$original, $domain {" ]] || exit 1
[[ "$mode" = --activate ]] || exit 0

# Keep the working callback until both exact HTTPS origins return the running revision.
read -r revision _ < active
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || exit 1
for host in "$original" "$domain"; do
  reply=$(curl --max-time 6 --noproxy '*' --silent --show-error --fail --write-out '\n%{http_code}' \
    --resolve "$host:443:$old" "https://$host/api/health")
  [[ "${reply##*$'\n'}" = 200 ]] || exit 1
  grep -Eq '"revision"[[:space:]]*:[[:space:]]*"'"$revision"'"' <<< "$reply" || exit 1
done
if grep -Fxq "MOBIGO_PUBLIC_URL=https://$domain" service.env; then exit 0; fi
grep -Fxq "MOBIGO_PUBLIC_URL=https://$original" service.env
cp -p service.env service.env.before-short-domain
sed "s|^MOBIGO_PUBLIC_URL=.*|MOBIGO_PUBLIC_URL=https://$domain|" service.env > service.env.next
chmod 600 service.env.next
mv service.env.next service.env
echo 'Verified HTTPS hostname and staged the new payment callback for the next service restart'
