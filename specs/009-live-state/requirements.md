# 009 Live state via Lua (v3)

**Area:** both · **Version:** v3 · **Depends on:** 005, 007

## Goal
The assistant knows what is happening without asking: selected track, playing clips, tempo, transport, Q-Link values.

## Open questions
- …

## Requirements
*Open: outcome of the grill phase.*

## Solution ideas
*Input for the design, not binding.*
- [ ] Script reports changes (listeners on `clipProperties`, `currentTrack`, `sequencer`) via SysEx to the helper
- [ ] MCP server holds the live state and shows it in the overview

## Notes
- Function calls cost ~2.9 ms each, property reads are free: query sparingly.
