#!/usr/bin/env bash
# Disposable Linux CI runner and MySQL service only. No AWS or payOS secrets.
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted ]]
bash scripts/test-domain.sh
dir=/opt/mobigo-smoke
unit=mobigo-smoke
group=$(id -gn nobody)
sudo install -d -g "$group" -m 0750 "$dir"
sudo install -g "$group" -m 0640 target/mobigo-*.jar "$dir/app.jar"
cat <<'ENV' | sudo tee "$dir/test.env" >/dev/null
SPRING_DATASOURCE_URL=jdbc:mysql://127.0.0.1:33317/mobigo_test?characterEncoding=UTF-8&connectionTimeZone=Asia/Ho_Chi_Minh
SPRING_DATASOURCE_PASSWORD=test-db-only
MOBIGO_SEED_PASSWORD=ci-fixture-only
MOBIGO_PUBLIC_URL=https://example.test
SPRING_APPLICATION_JSON='{"payos.client-id":"test","payos.api-key":"test","payos.checksum-key":"test"}'
MOBIGO_REVISION=smoke
MOBIGO_SKIP_REGISTRATION=true
SERVER_SERVLET_SESSION_COOKIE_SECURE=true
SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=5
ENV
sudo chmod 0600 "$dir/test.env"
sudo systemd-run --unit "$unit" --uid=nobody --working-directory="$dir" \
  -p "EnvironmentFile=$dir/test.env" -p PrivateTmp=yes -p ProtectSystem=strict \
  -p NoNewPrivileges=yes -p ProtectHome=yes -p IPAddressDeny=169.254.169.254 \
  "$JAVA_HOME/bin/java" -Xmx272m -Xss512k -XX:+UseSerialGC -Duser.timezone=Asia/Ho_Chi_Minh -jar app.jar
trap 'sudo systemctl stop "$unit" || true' EXIT
shop() {
  curl --max-time 5 -fsS -H 'Host: example.test' "http://127.0.0.1:8080$1"
}
for attempt in {1..45}; do
  if curl -fsS --max-time 3 http://127.0.0.1:8080/api/health 2>/dev/null | jq -e '.revision=="smoke" and .payos==true and .webhook==false and .orderDeskReady==true'; then
    shop / | grep -q 'MobiGo'
    shop /inventory-xlsx.js >/dev/null
    for path in /api/inventory/imports /api/inventory /api/staff '/api/orders?sales=true'; do
      test "$(curl -sS -H 'Host: example.test' -o /dev/null -w '%{http_code}' "http://127.0.0.1:8080$path")" = 401
    done
    node frontend/test-inventory.mjs
    shop /trade-in.webp >/dev/null
    shop /hero-phones.webp >/dev/null
    for photo in hero-galaxy-s25-ultra hero-iphone-17-pro-max hero-iphone-17; do
      shop "/$photo.webp" >/dev/null
    done
    for host in mobigo.10b26924.nip.io mobigo.16.178.105.36.sslip.io; do
      for path in / /api/health /main.js; do
        test "$(curl -sS --max-time 5 -H "Host: $host" -o /dev/null -w '%{http_code}:%{redirect_url}' "http://127.0.0.1:8080$path")" = '410:'
      done
    done
    test "$(curl -sS -H 'Host: example.test' -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/api/trade-ins)" = 401
    test "$(curl -sS -H 'Host: example.test' -o /dev/null -w '%{http_code}' 'http://127.0.0.1:8080/api/preorders?sales=true')" = 401
    shop '/api/pickup-locations?appointments=true' | jq -e 'length == 3 and all(.appointment == true)'
    shop /api/store | jq -e '.business.name == "MobiGo Online" and .live == true and .open == true and .samples == false and .stockSales == true'
    shop /api/pickup-locations | jq -e 'length == 3'
    shop /api/catalog | jq -e '
      (.offers | all(.price > 0 and .original == .price and .onlineStock == null)) and
      (.offers | all(.stock > 0 and (.openingStock == 1 or .openingStock == true))) and
      (.offers | all(.samplePrice == null and .sampleStock == null and .sampleOriginal == null)) and
      (.models | length >= 115) and (.offers | length >= 476) and
      (.offers | all(has("seller")==false and has("shop")==false)) and
      ((.offers | unique_by(.model,.storage,.color) | length) == (.offers | length))'
    exit 0
  fi
  sudo systemctl is-active --quiet "$unit" || break
  sleep 1
done
sudo journalctl --no-pager -u "$unit" -n 80
exit 1
