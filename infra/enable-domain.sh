#!/bin/bash
# Stage HTTPS from the EC2 release timer. Changing the payment callback requires --activate.
set -euo pipefail
umask 077
cd /opt/mobigo
mode=${1:-stage}
[[ $# -le 1 && ( "$mode" = stage || "$mode" = --activate ) ]] || exit 2
domain=mobigo.duckdns.org
nip=mobigo.10b26924.nip.io
first=$(head -1 Caddyfile)
if [[ "$first" = "$domain {" ]]; then
  grep -Fxq "MOBIGO_PUBLIC_URL=https://$domain" service.env
  exit 0
fi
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
case "$first" in
  "$original {"|"$original, $nip {")
    cp -p Caddyfile Caddyfile.before-duckdns
    # Keep the inode of the file bind-mounted into the existing Caddy container.
    sed "1s/ {$/, $domain {/" Caddyfile.before-duckdns > Caddyfile
    if ! docker exec tls caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile; then
      cat Caddyfile.before-duckdns > Caddyfile
      exit 1
    fi
    ;;
  "$original, $domain {"|"$original, $nip, $domain {") ;;
  *) exit 1 ;;
esac
[[ "$mode" = --activate ]] || exit 0

# Keep the working callback until the old and new HTTPS origins return the running revision.
current=$(sed -n 's|^MOBIGO_PUBLIC_URL=https://||p' service.env)
case "$current" in
  "$original"|"$domain") ;;
  "$nip") [[ "$(head -1 Caddyfile)" = "$original, $nip, $domain {" ]] || exit 1 ;;
  *) exit 1 ;;
esac
read -r revision _ < active
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || exit 1
for host in "$current" "$domain"; do
  reply=$(curl --max-time 6 --noproxy '*' --silent --show-error --fail --write-out '\n%{http_code}' \
    --location --max-redirs 1 --proto-redir =https --resolve "$host:443:$old" \
    --resolve "$current:443:$old" "https://$host/api/health")
  [[ "${reply##*$'\n'}" = 200 ]] || exit 1
  grep -Eq '"revision"[[:space:]]*:[[:space:]]*"'"$revision"'"' <<< "$reply" || exit 1
done
if [[ "$current" = "$domain" ]]; then exit 0; fi
cp -p service.env service.env.before-duckdns
sed "s|^MOBIGO_PUBLIC_URL=.*|MOBIGO_PUBLIC_URL=https://$domain|" service.env > service.env.next
chmod 600 service.env.next
mv service.env.next service.env
echo 'Verified HTTPS hostname and staged the new payment callback for the next service restart'
