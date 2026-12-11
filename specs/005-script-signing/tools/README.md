# Salt recovery tool

`find_salt.py` recovers the MPC Lua device-script signing salt from a running
MPC or Force over developer-mode SSH. It reads the salt as a plain string from
process memory instead of from a build-specific offset in `/usr/bin/MPC`, so it
needs no offset table. It was run on firmware 3.10.1.12 only.

## Prerequisites

- Developer mode on, SSH reachable as `root` (see the device access notes).
- MPC is running on the device.

## Usage

```sh
./find_salt.py root@<device-ip>
# salt is written to ~/.config/mpc-bridge/salt (mode 0600), not printed
```

`mpc-bridge script build` reads that file by default; to sign a script, see
[spec 025](../../025-script-build/requirements.md):

```sh
mpc-bridge script build myscript.lua   # needs myscript.ini.in next to it
```

## How it works

1. It reads Akai's own shipped, signed scripts under `/usr/share/Akai` as
   verification pairs (`.ini` with a `checksum=` line, plus its `.lua`).
2. It reads the writable and heap regions of `/proc/<pid-of-MPC>/mem`.
3. It keeps the single 36-byte ASCII window whose `sha256(lua || window)`
   matches the `checksum=` of every reference pair. That is the salt.

The tool is strictly read-only on the device: it creates no files there and
streams data out as hex over stdout. The salt is an Akai secret — it is never
printed and must not be committed or shared.
