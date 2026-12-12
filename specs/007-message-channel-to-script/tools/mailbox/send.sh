#!/usr/bin/env bash
# Sends one command to probe.lua on the MPC and waits for its answer.
#   ./send.sh root@<MPC-IP> 'cmd = "ping"' [seconds to wait, default 10]
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,3p' "$0"; exit 2; }
id=$(date +%s%N)
# Written next to it and renamed, so the script never sees half a file; removed after the answer
ssh "$1" "mkdir -p /tmp/mpc-bridge && cd /tmp/mpc-bridge && cat > command.new && mv command.new command.lua
i=0
while [ \$i -lt ${3:-10} ]; do
  line=\$(journalctl -u acvs --no-pager -n 400 | grep -F '[probe7] answer $id ') && break
  i=\$((i + 1)); sleep 1
done
rm -f command.lua
echo \"\${line:-no answer}\"" <<<"return { id = \"$id\", $2 }"
