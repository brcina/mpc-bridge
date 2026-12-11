# 005 Sign and install a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** 001 (SSH)

## Goal

Foundation for every Lua path (006, 007, 008, 009): a custom controller script runs on the Live III.

## Facts (research 2026-12-11, device read-only check)

Akai documents none of this; sources are the community notes in `../refs/mpc-controllers` (`docs/capabilities.md`,
`docs/findings/FINDINGS.md` §1, §10.1, §18, §35, `COMMUNITY.md` C5, C6, C9, C17), device-tested on Live III
3.10.0.49–3.10.1.12. The 3.10 release notes name only "scripted controller integration" for two Akai keyboards.

- Our unit runs **3.10.1.12** (the newest build the notes cover). Akai's own scripts: `/usr/share/Akai/SME0/Devices/Akai/`
  (`mpkMiniMkIV`, `mpkMiniPlusII`, `.ini` + `.lua`). `/nvme/MPC Documents/Devices` does not exist yet.
- User scripts: `<internal drive>/MPC Documents/Devices/<folder>/` with `.ini` and `.lua`; internal storage only.
- `checksum = sha256(lua bytes ‖ 36-char salt)`, over the `.lua` only. The salt sits XOR-obfuscated in `/usr/bin/MPC`
  at an offset that changes per build; it was the same value on 3.10.0.49–3.10.1.12. Akai's shipped scripts carry
  valid checksums, so a salt can be verified against them.
- `.ini`: first line `[info]`; `device`, `manufacturer`, `script`, `scriptVersion=1.0` (MAJOR.MINOR only), `checksum`,
  optional `input=`/`output=` (ALSA sequencer port names). A refused script is skipped **silently**.
- Scripts are read when the MPC app starts: `systemctl restart acvs`, which **closes the open project**. No reload.
- Without `input=`/`output=` the script's main chunk runs at every start, no controller needed.
- `print()` goes to `journalctl -u acvs`. `io`/`os` are nil; `mpc.project.Save` and `mpc.exporter.*` are listed in
  the API but untested (spec 006).
- Risks: a script can abort the app (project calls with a popup open); no boot block or safe mode reported. Removal:
  delete the files over SSH and restart (not device-tested).

## Open questions

- Q1 Scope: signing, deploy and a minimal script without a controller that logs at start; also a remove command?
- Q2 Salt: where it is found (binary on the device each time, or a local cache outside the repo), verified how?
- Q3 Restart: does deploy restart the MPC app (closes the project, unsaved changes lost) or only say so?
- Q4 Dependency on 001: needed for home use?
- Q5 Device test: the write steps, agreed before.

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Read the salt from the user's own MPC (local only, **never publish or commit**, ADR 0005)
- [ ] `checksum = sha256(lua ‖ salt)`, correct `.ini` (`[info]` first line, `scriptVersion=1.0`) — see `../refs/mpc-controllers/docs/capabilities.md`
- [ ] Location: `<user root>/MPC Documents/Devices`, restart needed
- [ ] Minimal script that writes to the journal in `OnLoad` (`journalctl -u acvs`)
- [ ] Deploy command in the CLI (`mpc-bridge script deploy`)

## Acceptance criteria

- The custom script loads after a restart and its log line shows up in the journal.
