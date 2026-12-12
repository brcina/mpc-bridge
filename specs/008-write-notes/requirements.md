# 008 Write notes into clips

**Area:** both · **Version:** v2 · **Depends on:** 007, 004

## Goal

The AI assistant writes suggestions (bassline, chords, drum variation) straight into a clip; they are audible
immediately and can be iterated on.

## Facts (2026-12-12, firmware 3.10.1.12)

Tried with the script of the short check of [007](../007-message-channel-to-script/requirements.md), in a new project that
was never saved, on a plugin track with a piano, nothing playing.

- **A script can make a clip and write notes into it.** `CreateClip(column, row)` with the selected slot made a clip of
  four bars. Four calls of `CreateNoteEvent(note, pulse, velocity, length, probability)` wrote four notes. The user saw
  and heard them, and a saved copy holds exactly the values given.
- **Velocity is 0 to 1** (0.25, 0.5, 0.75, 1.0 are stored as such and shown as 32, 64, 95, 127). Positions and lengths are
  in pulses, 960 per quarter note. Probability 100 is stored as 100.
- **Every note is an undo step of its own.** One press of Undo removed the last note only (seen by the user, confirmed in a
  copy). A bassline with 16 notes would need 16 presses. `mpc.commandManager` has `NumCommands` and `UndoToIndex` (not
  tried), and `DeleteClip` removes a clip of our own as a whole (used by the community).
- **Notes go only into the selected clip.** There is no function that takes another clip as its target. The way around is to
  select the slot first with `clipMatrix.SelectClip(column, row)`, which community scripts use (not tried by us). Then the
  selection on the MPC moves as well.

## Open questions

- To try on the device: `SelectClip` on a slot of another track, then `CreateClip` and notes. Is the selection there at once,
  does the screen jump, and can the script put the old selection back? Before every note run the script has to check that
  the selected slot is the one it wants and that the clip is empty.
- How does the user get rid of a suggestion in one go, when Undo takes one note at a time?

- Where do suggestions go: new clip in a new scene, a dedicated "AI" track, or freely selectable?
- How much may be written at once: one clip, several tracks, a whole scene?
- How does feedback come back: in the conversation, or also on the device (e.g. a "keep/discard" pad)?
- May existing clips be changed later on (with a copy first)?
- Settings too, not only notes? The API has `SetTrackTransposition` and audio-event `SetAudioCoarseTune`/`SetAudioFineTune`;
  sample metadata (`key`) has only `GetSampleMetadata`, no setter (from the function list in `../refs/mpc-controllers`,
  not tried on the device). From the grill phase of 015/017 (2026-12-05).

## Requirements

_In progress (grill phase not started)._

**Decisions**

- **D1 The assistant always writes into a new clip of its own**, never into one that exists (user, 2026-12-12; confirms
  the first rule of [ADR 0004](../../docs/adr/0004-write-only-to-new-clips.md)). — _because_ nothing of the user's can get
  lost, and a suggestion goes away as a whole by deleting its clip, while Undo takes one note at a time.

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
