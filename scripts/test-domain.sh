#!/usr/bin/env bash
# Exercise the EC2 domain transition without external DNS, Docker, or a network request.
set -euo pipefail
scratch=$(mktemp -d)
trap 'rm -f "$scratch"/{activate,active,Caddyfile,Caddyfile.before-duckdns,service.env,service.env.before-duckdns,service.env.next}; rmdir "$scratch"' EXIT
sed 's|^cd /opt/mobigo$|cd "$scratch"|' infra/enable-domain.sh > "$scratch/activate"
grep -qx 'cd "$scratch"' "$scratch/activate"
getent() { [[ -n "$IP" ]] && echo "$IP STREAM"; }
docker() { return "$FAIL"; }
curl() { printf '%s\n%s' "$ANSWER" "$HTTP_STATUS"; }
export -f getent docker curl
export scratch IP= FAIL=1 ANSWER=invalid HTTP_STATUS=200
echo '1111111111111111111111111111111111111111 artifact' > "$scratch/active"
echo 'MOBIGO_PUBLIC_URL=https://mobigo.192.0.2.1.sslip.io' > "$scratch/service.env"
echo 'mobigo.192.0.2.1.sslip.io {' > "$scratch/Caddyfile"
bash "$scratch/activate"
grep -Fxq 'mobigo.192.0.2.1.sslip.io {' "$scratch/Caddyfile"
IP=192.0.2.2
if bash "$scratch/activate" --activate; then echo 'Unexpected activation with the wrong address'; exit 1; fi
IP=192.0.2.1
if bash "$scratch/activate"; then echo 'Missing reload failure'; exit 1; fi
grep -Fxq 'mobigo.192.0.2.1.sslip.io {' "$scratch/Caddyfile"
FAIL=0
bash "$scratch/activate"
grep -Fxq 'mobigo.192.0.2.1.sslip.io, mobigo.duckdns.org {' "$scratch/Caddyfile"
grep -Fq 'sslip.io' "$scratch/service.env"
if bash "$scratch/activate" --activate; then echo 'Unexpected activation with an invalid health response'; exit 1; fi
ANSWER='{"revision":"2222222222222222222222222222222222222222"}'
if bash "$scratch/activate" --activate; then echo 'Unexpected activation with the wrong revision'; exit 1; fi
ANSWER='{"revision":"1111111111111111111111111111111111111111"}'
HTTP_STATUS=301
if bash "$scratch/activate" --activate; then echo 'Unexpected activation with an HTTPS redirect'; exit 1; fi
HTTP_STATUS=200
bash "$scratch/activate"
grep -Fq 'sslip.io' "$scratch/service.env"
bash "$scratch/activate" --activate
bash "$scratch/activate" --activate
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.duckdns.org' "$scratch/service.env"
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.192.0.2.1.sslip.io' "$scratch/service.env.before-duckdns"

echo 'mobigo.192.0.2.1.sslip.io, mobigo.10b26924.nip.io {' > "$scratch/Caddyfile"
echo 'MOBIGO_PUBLIC_URL=https://mobigo.10b26924.nip.io' > "$scratch/service.env"
bash "$scratch/activate"
grep -Fxq 'mobigo.192.0.2.1.sslip.io, mobigo.10b26924.nip.io, mobigo.duckdns.org {' "$scratch/Caddyfile"
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.10b26924.nip.io' "$scratch/service.env"
bash "$scratch/activate" --activate
bash "$scratch/activate" --activate
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.duckdns.org' "$scratch/service.env"
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.10b26924.nip.io' "$scratch/service.env.before-duckdns"

# A freshly provisioned host already has a single public origin.
echo 'mobigo.duckdns.org {' > "$scratch/Caddyfile"
bash "$scratch/activate"
bash "$scratch/activate" --activate
grep -Fxq 'mobigo.duckdns.org {' "$scratch/Caddyfile"
grep -Fxq 'MOBIGO_PUBLIC_URL=https://mobigo.duckdns.org' "$scratch/service.env"
