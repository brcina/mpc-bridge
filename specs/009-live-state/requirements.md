# 009 Live state via Lua (v3)

**Area:** both · **Version:** v3 · **Depends on:** 005, 007

## Goal

The assistant knows what is happening without asking: selected track, playing clips, tempo, transport, Q-Link values.

Moved to [007](../007-message-channel-to-script/requirements.md) after 006 (2026-12-12), asked for in daily use
(2026-12-04): read the current state of the song without saving on the MPC first. Every
"look again" needs a save today, otherwise the assistant sees the old state.

## Open questions

- …

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Script reports changes (listeners on `clipProperties`, `currentTrack`, `sequencer`) via SysEx to the helper
- [ ] MCP server holds the live state and shows it in the overview

## Notes

- Function calls cost ~2.9 ms each, property reads are free: query sparingly.
