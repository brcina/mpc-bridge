# 005 Sign and install a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** 001 (SSH)

## Goal

Foundation for every Lua path (006, 007, 008, 009): a custom controller script runs on the Live III.

## Open questions

- …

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
