# Salt recovery tool

`find_salt.py` recovers the MPC Lua device-script signing salt from a running
MPC or Force over developer-mode SSH. It works on any firmware build because it
reads the salt as a plain string from process memory instead of from a
build-specific offset in `/usr/bin/MPC`.

## Prerequisites

- Developer mode on, SSH reachable as `root` (see the device access notes).
- MPC is running on the device.

## Usage

```sh
./find_salt.py root@<device-ip>
# salt is written to ~/.config/mpc-bridge/salt (mode 0600), not printed
```

Then sign a script with the salt:

```sh
MPC_SALT="$(cat ~/.config/mpc-bridge/salt)" \
  sign_script.py /dev/null myscript.lua myscript.ini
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
