#!/usr/bin/env python3
"""Recover the MPC Lua device-script signing salt from a running MPC/Force.

The checksum of a device script is sha256(lua_bytes || salt), where salt is a
36-char ASCII string. On MPC 3.10.0.x the salt sat XOR-obfuscated at a fixed
offset in /usr/bin/MPC, but that offset moves per build and on 3.10.1.x the salt
is no longer stored as a plain static region at all. This tool sidesteps that:
the running MPC keeps the salt as a plain Lua string in process memory, so it is
read there instead. That needs no offset table and no XOR key; it was run on
firmware 3.10.1.12 only.

Method (strictly read-only on the device; needs developer-mode SSH as root):
  1. Collect Akai's own shipped, signed scripts as verification pairs: every
     *.ini under /usr/share/Akai that carries a checksum= line, plus its .lua.
  2. Read the writable/heap regions of /proc/<pid-of-MPC>/mem.
  3. Scan every 36-byte ASCII window and keep the one for which
     sha256(lua || window) == checksum for ALL collected pairs. That is the salt.

Nothing is written on the device (data is base64-streamed over stdout). The salt
is written only to the local output file (0600) and is never printed. It is an
Akai secret: do not commit it or paste it anywhere.

usage: find_salt.py <ssh-target> [-o OUTFILE]
  <ssh-target>   e.g. root@192.168.1.55
  -o OUTFILE     where to store the salt (default: ~/.config/mpc-bridge/salt)
"""
import argparse
import hashlib
import os
import re
import subprocess
import sys

# Shell run on the device. BusyBox-safe (no awk strtonum, no GNU dd flags, no
# base64 applet -> hex via hexdump) and strictly read-only: it creates no files
# on the device. Each artifact is framed as "@@@TAG index" + one hex line +
# "@@@END"; hex lines never start with '@', so the markers are unambiguous.
# Human notes go to stderr.
HEX = r"""hexdump -v -e '1/1 "%02x"'"""
REMOTE_SH = r"""
PID=$(pidof MPC 2>/dev/null || true)
if [ -z "$PID" ]; then echo "MPC process not running" >&2; exit 3; fi

# 1. Akai's shipped signed pairs: every .ini with a checksum= line, plus its .lua.
idx=0
# split the file list at newlines only and do not expand globs (paths may hold spaces)
OLDIFS=$IFS; IFS='
'; set -f
for ini in $(find /usr/share/Akai -name '*.ini' 2>/dev/null); do
  IFS=$OLDIFS; set +f
  grep -qiE '^checksum=' "$ini" || continue
  dir=$(dirname "$ini")
  lua=$(sed -n 's/^script=//p' "$ini" | tr -d '\r' | head -n 1)
  [ -n "$lua" ] || continue
  [ -f "$dir/$lua" ] || continue
  idx=$((idx + 1))
  echo "@@@INI $idx"; __HEX__ "$ini"; echo; echo "@@@END"
  echo "@@@LUA $idx"; __HEX__ "$dir/$lua"; echo; echo "@@@END"
done
IFS=$OLDIFS; set +f
if [ "$idx" -eq 0 ]; then
  echo "no signed Akai reference pairs found under /usr/share/Akai" >&2; exit 4
fi

# 2. Read writable + heap regions of the MPC process memory (nothing written).
i=0
grep -E ' rw-p |\[heap\]' /proc/$PID/maps | while read range perms rest; do
  st=${range%-*}; en=${range#*-}
  s=$((0x$st)); e=$((0x$en)); len=$((e - s))
  pg=$((s / 4096)); cnt=$(( (len + 4095) / 4096 ))
  i=$((i + 1))
  echo "@@@MEM $i"
  dd if=/proc/$PID/mem bs=4096 skip=$pg count=$cnt 2>/dev/null | __HEX__; echo
  echo "@@@END"
done
""".replace("__HEX__", HEX)


def stream_from_device(ssh_target: str) -> bytes:
    try:
        proc = subprocess.run(
            ["ssh", "-o", "StrictHostKeyChecking=no", "-o", "ConnectTimeout=10",
             "--", ssh_target, "sh -s"],
            input=REMOTE_SH.encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            timeout=300,
        )
    except subprocess.TimeoutExpired:
        sys.exit("device step timed out after 300 s")
    if proc.returncode != 0:
        sys.exit(f"device step failed: {proc.stderr.decode(errors='replace').strip()}")
    return proc.stdout


def parse_frames(stream: bytes):
    """Yield (tag, index, decoded_bytes) for each @@@TAG .. @@@END frame."""
    tag = index = None
    buf = []
    for line in stream.split(b"\n"):
        if line.startswith(b"@@@END"):
            if tag is not None:
                yield tag, index, bytes.fromhex(b"".join(buf).decode("ascii"))
            tag, index, buf = None, None, []
        elif line.startswith(b"@@@"):
            parts = line[3:].split()
            tag = parts[0].decode()
            index = int(parts[1]) if len(parts) > 1 else 0
        elif tag is not None:
            buf.append(line)


def collect(stream: bytes):
    """Return (pairs, mem_blobs): pairs=[(checksum_hex, lua_bytes)], mem_blobs=[bytes]."""
    inis, luas, mems = {}, {}, []
    for tag, index, data in parse_frames(stream):
        if tag == "INI":
            inis[index] = data
        elif tag == "LUA":
            luas[index] = data
        elif tag == "MEM":
            mems.append(data)
    pairs = []
    for index, ini in inis.items():
        if index not in luas:
            continue
        checksum = None
        for line in ini.decode("utf-8", "replace").splitlines():
            if line.lower().startswith("checksum="):
                checksum = line.split("=", 1)[1].strip().lower()
        if checksum:
            pairs.append((checksum, luas[index]))
    return pairs, mems


def find_salt(mems, pairs) -> bytes:
    run = re.compile(rb"[\x20-\x7e]{36,}")
    # hash each script once; a candidate then only costs the 36 bytes appended to a copy of that state
    prefixes = [(hashlib.sha256(lua), cs) for cs, lua in pairs]

    def matches(cand: bytes) -> bool:
        for state, cs in prefixes:
            h = state.copy()
            h.update(cand)
            if h.hexdigest() != cs:
                return False
        return True

    tested = 0
    for data in mems:
        for m in run.finditer(data):
            s, e = m.span()
            for start in range(s, e - 36 + 1):
                cand = data[start:start + 36]
                tested += 1
                if matches(cand):
                    print(f"verified against {len(pairs)} Akai reference pair(s) "
                          f"after {tested} windows.", file=sys.stderr)
                    return cand
    sys.exit(f"salt not found after {tested} windows "
             "(is this stock firmware with developer mode?)")


def main() -> None:
    ap = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("ssh_target", help="e.g. root@192.168.1.55")
    ap.add_argument("-o", "--out",
                    default=os.path.expanduser("~/.config/mpc-bridge/salt"),
                    help="salt output file (0600); default ~/.config/mpc-bridge/salt")
    args = ap.parse_args()

    print(f"reading reference pairs and process memory from {args.ssh_target} ...",
          file=sys.stderr)
    stream = stream_from_device(args.ssh_target)
    pairs, mems = collect(stream)
    if not pairs:
        sys.exit("no usable verification pairs came back from the device")
    if not mems:
        sys.exit("no memory regions came back from the device")
    salt = find_salt(mems, pairs)

    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    # The mode of os.open applies to a new file only: tighten an old one before it is emptied and written, and
    # keep the old content if that fails.
    fd = os.open(args.out, os.O_WRONLY | os.O_CREAT, 0o600)
    try:
        os.fchmod(fd, 0o600)
        os.ftruncate(fd, 0)
    except OSError as err:
        os.close(fd)
        sys.exit(f"cannot set mode 0600 on {args.out}: {err.strerror}")
    with os.fdopen(fd, "wb") as fh:
        fh.write(salt)
    print(f"salt ({len(salt)} chars) written to {args.out} (value not printed).",
          file=sys.stderr)
    print(f"use it with:  mpc-bridge script build <source.lua> --salt-file {args.out}",
          file=sys.stderr)


if __name__ == "__main__":
    main()
