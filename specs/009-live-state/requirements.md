# 009 Live state via Lua (v3)

**Area:** both · **Version:** v3 · **Depends on:** 005, 007

## Goal

The assistant knows what is happening without asking: selected track, playing clips, tempo, transport, Q-Link values.

Moved to [007](../007-message-channel-to-script/requirements.md) after 006 (2026-12-12), asked for in daily use
(2026-12-04): read the current state of the song without saving on the MPC first. Every
"look again" needs a save today, otherwise the assistant sees the old state.

## Open questions

- Which of the user's selection can the Lua API read live (selected clip: `clipMatrix.GetSelectedClipColumn()` and
  `GetSelectedClipRow()`; track, scene, sequence, pad, bank, mode, play position)? Check `docs/lua-api/` first, then the
  device for what is not documented. What stays only in the project file (stale until saved) is the notes and the pad
  settings.
- Finding F6 (user, 2026-12-20): the assistant does not know what the user has in front of them (current clip, active
  track, selected scene or sequence, chosen pad, bank, mode, play position), so every question needs "the clip I have
  open". It matters for [008](../008-write-notes/requirements.md) too: `CreateNoteEvent` writes into the selected clip,
  so the tool has to know which one that is. Extends F5 (clip and track in the overview).
- Order (user, 2026-12-20): 008 comes first, then this spec. 008 should name the clip it writes into and refuse when none
  is selected or the clip is not empty, so it does not wait for this spec.

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Script reports changes (listeners on `clipProperties`, `currentTrack`, `sequencer`) via SysEx to the helper
- [ ] MCP server holds the live state and shows it in the overview

## Notes

- Function calls cost ~2.9 ms each, property reads are free: query sparingly.
