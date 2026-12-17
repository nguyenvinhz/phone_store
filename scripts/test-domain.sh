#!/usr/bin/env bash
# Exercise the EC2 domain transition without external DNS, Docker, or a network request.
set -euo pipefail
scratch=$(mktemp -d)
trap 'rm -f "$scratch"/{activate,Caddyfile,Caddyfile.before-domain,service.env,service.env.next}; rmdir "$scratch"' EXIT
sed 's|^cd /opt/mobigo$|cd "$scratch"|' infra/enable-domain.sh > "$scratch/activate"
grep -qx 'cd "$scratch"' "$scratch/activate"
getent() { echo "$IP STREAM"; }
docker() { return "$FAIL"; }
curl() { echo "$ANSWER"; }
export -f getent docker curl
export scratch IP=192.0.2.2 FAIL=1 ANSWER=invalid
echo 'MOBIGO_PUBLIC_URL=https://mobigo.192.0.2.1.sslip.io' > "$scratch/service.env"
echo 'mobigo.192.0.2.1.sslip.io {' > "$scratch/Caddyfile"
bash "$scratch/activate"
grep -Fxq 'mobigo.192.0.2.1.sslip.io {' "$scratch/Caddyfile"
IP=192.0.2.1
if bash "$scratch/activate"; then echo 'Missing reload failure'; exit 1; fi
grep -Fxq 'mobigo.192.0.2.1.sslip.io {' "$scratch/Caddyfile"
FAIL=0
bash "$scratch/activate"
grep -Fxq 'mobigo.192.0.2.1.sslip.io, craveshop.id.vn {' "$scratch/Caddyfile"
grep -Fq 'sslip.io' "$scratch/service.env"
ANSWER='{"revision":"1111111111111111111111111111111111111111"}'
bash "$scratch/activate"
bash "$scratch/activate"
grep -Fxq 'MOBIGO_PUBLIC_URL=https://craveshop.id.vn' "$scratch/service.env"
