# 0001 Read the song from the saved `.xpj` over SSH

**Status:** Accepted, extended 2026-12-12 ([0009](0009-read-the-open-project-from-a-copy.md)) · **Date:** 2026-11-28 ·
**Spec:** 003

## Context

An AI assistant needs the song's notes to talk about composition. Options examined (details in `../research.md`):

- Lua controller script: sees tracks, clips and Q-Links, but **no notes**, and receives no sequencer MIDI.
- Instrument/effect plugin: replaces the track's instrument, or receives no MIDI.
- `mpc.exporter.ExportSequence`: promising, but undocumented and only testable with a signed script.
- `.xpj` (OS 3.x) is gzip + JSON and fully readable; developer mode provides SSH access.

## Decision

v1: the project is saved on the MPC, `mpc-bridge` fetches the `.xpj` over SSH and reads it. The Lua export
(`ExportSequence`/`ExportClip`) stays on the roadmap as v2 (spec 006) so that saving by hand can go away later.

## Consequences

- Works right away, without signing or touching the MPC.
- The assistant only sees the most recently saved state (AutoSave may help, spec 002).
- Developer mode with password-less root SSH must be secured (spec 001).
- SSH access is for reading: `.xpj` files are never modified directly over SSH, because the MPC overwrites or corrupts
  a project that is changed behind its back (spec 003, D1).
