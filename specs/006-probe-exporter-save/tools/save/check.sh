#!/usr/bin/env bash
# Looks at the MPC between the steps of run 5 and keeps a copy of everything on the laptop. Reads only.
#   ./check.sh root@<MPC-IP> "<path of the project copy>.xpj" <label>
# The output goes to ~/.cache/mpc-bridge/research/006/<label>/: it holds project names, so it stays out of the repo.
set -euo pipefail
[ $# -eq 3 ] || { sed -n '2,4p' "$0"; exit 2; }
host=$1 copy=$2 out=~/.cache/mpc-bridge/research/006/$3
new="/nvme/MPC Documents/Projects"
[ ! -e "$out" ] || { echo "$out exists, take another label"; exit 2; }
mkdir -p "$out"

# The journal first: it is lost when the MPC restarts
ssh "$host" "journalctl -u acvs --no-pager | grep -F '[probe5]' || true" >"$out/journal.txt"

# Date, size and hash of the copy and of whatever the calls made (busybox: no find -newermt)
ssh "$host" "for f in '$copy' '$new'/probe-save*; do
  if [ -f \"\$f\" ]; then stat -c '%y %s' \"\$f\"; sha256sum \"\$f\"
  elif [ -d \"\$f\" ]; then echo \"folder \$f: \$(find \"\$f\" -type f | wc -l) files, \$(du -sk \"\$f\" | cut -f1) KB\"
  fi
done" >"$out/files.txt"

# The project files themselves, to compare tempo and content on the laptop
ssh "$host" "cat '$copy'" >"$out/copy.xpj"
ssh "$host" "[ ! -f '$new/probe-save.xpj' ] || cat '$new/probe-save.xpj'" >"$out/probe-save.xpj"
[ -s "$out/probe-save.xpj" ] || rm "$out/probe-save.xpj"

cat "$out/journal.txt" "$out/files.txt"
echo "kept in $out"
