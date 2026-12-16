#!/bin/bash
# In-place migration for the original MobiGo EC2 boot script, run on the host as root.
# No database, network, IAM or credential changes.
set -euo pipefail
test "$(id -u)" -eq 0
cd /opt/mobigo
test "$(pwd -P)" = /opt/mobigo
test -f sync
test "$(stat -c %U sync)" = root
test "$(systemctl show --property=User --value mobigo)" = mobigo
test -f service.env
test -f db.env
test -f installed
group=$(id -gn mobigo)
test "$group" = mobigo
systemctl stop mobigo-sync.timer
trap 'systemctl start mobigo-sync.timer' EXIT
# Let any pending release finish before replacing its script.
for i in {1..90}; do
  state=$(systemctl show --property=ActiveState --value mobigo-sync.service)
  if [[ "$state" = inactive || "$state" = failed ]]; then break; fi
  sleep 3
done
[[ "$state" = inactive || "$state" = failed ]]
umask 077
chgrp mobigo /opt/mobigo
chmod 0750 /opt/mobigo
for f in app.jar previous.jar; do
  if test -f "$f"; then
    chgrp mobigo "$f"
    chmod 0640 "$f"
  fi
done
for f in db.env service.env release.env previous.env; do
  if test -f "$f"; then
    test "$(stat -c %U "$f")" = root
    chmod 0600 "$f"
  fi
done
sed -e 's|^  chmod 711 /opt/mobigo$|  chgrp mobigo /opt/mobigo\n  chmod 750 /opt/mobigo|' \
    -e 's/^chmod 644 incoming.jar$/chgrp mobigo incoming.jar\nchmod 640 incoming.jar/' \
    -e 's/^  cp app.jar previous.jar$/  cp -p app.jar previous.jar/' sync > sync.next
bash -n sync.next
grep -qx 'chmod 640 incoming.jar' sync.next
grep -qx '  cp -p app.jar previous.jar' sync.next
chmod 0700 sync.next
mv sync.next sync
if test -f rejected; then mv rejected rejected.before-migration; fi
systemctl reset-failed mobigo.service mobigo-sync.service || true
systemctl start mobigo-sync.service
curl --max-time 5 --fail --silent --show-error http://127.0.0.1:8080/api/health
