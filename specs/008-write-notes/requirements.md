# 008 Write notes into clips

**Area:** both · **Version:** v2 · **Depends on:** 007, 004

## Goal

The AI assistant writes suggestions (bassline, chords, drum variation) straight into a clip; they are audible
immediately and can be iterated on.

## Open questions

- Where do suggestions go: new clip in a new scene, a dedicated "AI" track, or freely selectable?
- How much may be written at once: one clip, several tracks, a whole scene?
- How does feedback come back: in the conversation, or also on the device (e.g. a "keep/discard" pad)?
- May existing clips be changed later on (with a copy first)?
- Settings too, not only notes? The API has `SetTrackTransposition` and audio-event `SetAudioCoarseTune`/`SetAudioFineTune`;
  sample metadata (`key`) has only `GetSampleMetadata`, no setter (from the function list in `../refs/mpc-controllers`,
  not tried on the device). From the grill phase of 015/017 (2026-12-05).

## Requirements

_Open: outcome of the grill phase._

## API (from `../refs/mpc-controllers`)

- `mpc.clipMatrix.selectedClip.events.CreateNoteEvent(note, tick, velocity, length, probability)` — time is clip-relative
- `clipMatrix.CreateClip`, `SelectClip`, `CopyClip`; `commandManager.Undo/Redo`
- Reading is not possible from Lua → read the `.xpj` first (003)
- `DeleteEvent` only accepts the string returned by `CreateNoteEvent` → only the script's own notes can be deleted, otherwise undo

## Rules (proposed in ADR 0004)

- Write only to **new or empty clips**; existing clips stay untouched
- Every change can be undone
- No memory patching (the Force Link "stepsnap" targeted 3.10.0.49)

## Solution ideas

_Input for the design, not binding._

- [ ] Probe: 4 fixed notes into the selected clip, check the velocity scale (0–1 or 0–127?)
- [ ] Create and select a clip on a track/scene
- [ ] CLI `mpc-bridge write <track> <scene> <notes.json>` and MCP tool `write_clip`
- [ ] Remember the script's own note strings → targeted delete/replace

## Acceptance criteria

- A request like "bassline in scene 2" ends up audible on the MPC.
