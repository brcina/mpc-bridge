#!/usr/bin/env bash
# Watches the sound and the processor time of the MPC app for a while. Reads only.
#   ./measure.sh root@<MPC-IP> <seconds> <label>
# Every second: the state of the sound card streams. At the start and the end: processor time of every thread.
# The raw output goes to ~/.cache/mpc-bridge/research/007/<label>.txt.
set -euo pipefail
[ $# -eq 3 ] || { sed -n '2,5p' "$0"; exit 2; }
out=~/.cache/mpc-bridge/research/007/$3.txt
[ ! -e "$out" ] || { echo "$out exists, take another label"; exit 2; }
mkdir -p "$(dirname "$out")"

ssh "$1" "sh -s $2" >"$out" <<'REMOTE'
pid=$(pidof MPC)
threads() {
  read -r up _ </proc/uptime
  echo "time $1 $up"
  for t in /proc/$pid/task/*; do echo "thread $1 $(cat $t/stat)"; done
}
threads start
i=0
while [ $i -lt $1 ]; do
  for s in p c; do echo "pcm $s $(tr -s '\n ' ' ' </proc/asound/card0/pcm0$s/sub0/status)"; done
  i=$((i + 1)); sleep 1
done
threads end
echo "pid $pid $(pidof MPC)"
grep MemAvailable /proc/meminfo
REMOTE

awk '
  $1 == "time" { up[$2] = $3 }
  $1 == "thread" {
    tid = $3; name = $0; sub(/^[^(]*\(/, "", name); sub(/\) [A-Z] .*$/, "", name)
    rest = $0; sub(/^.*\) /, "", rest); split(rest, f, " ")
    names[tid] = name; ticks[$2, tid] = f[12] + f[13]
  }
  $1 == "pcm" {
    n[$2]++
    for (i = 3; i <= NF; i++) if ($i == "trigger_time:") { if (t[$2] != "" && t[$2] != $(i + 1)) restarts[$2]++; t[$2] = $(i + 1) }
    if ($0 !~ /state: RUNNING/) stopped[$2]++
  }
  $1 == "pid" { print "app", ($2 == $3 ? "ran through" : "RESTARTED") }
  END {
    secs = up["end"] - up["start"]
    printf "%d s\n", secs
    printf "playback: %d restarts, %d of %d samples not running\n", restarts["p"], stopped["p"], n["p"]
    printf "capture:  %d restarts, %d of %d samples not running\n", restarts["c"], stopped["c"], n["c"]
    # 100 ticks are one second; percent of one core
    for (tid in names) {
      p = (ticks["end", tid] - ticks["start", tid]) / secs; all += p
      if (p >= 0.05) printf "%6.2f %%  %s (%s)\n", p, names[tid], tid | "sort -rn"
    }
    close("sort -rn"); printf "%6.2f %%  all threads\n", all
  }' "$out"
echo "raw: $out"
