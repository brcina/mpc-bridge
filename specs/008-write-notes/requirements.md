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
- **Only notes the script has written can be deleted** (not tried by us): `DeleteEvent` wants the string that
  `CreateNoteEvent` returned, so the script has to keep it, and loses it when the app starts again. Notes of the user cannot
  be deleted or changed, since no function returns their strings.
- **Notes go only into the selected clip.** There is no function that takes another clip as its target. The way around is to
  select the slot first with `clipMatrix.SelectClip(column, row)`, which community scripts use (not tried by us). Then the
  selection on the MPC moves as well.

## Open questions

- To try on the device: `SelectClip` on a slot of another track, then `CreateClip` and notes. Is the selection there at once,
  does the screen jump, and can the script put the old selection back? Before every note run the script has to check that
  the selected slot is the one it wants and that the clip is empty.
- Writing into the selected clip (D3): a command "take the last suggestion back" that deletes the notes of the script with
  the strings it kept. To try: does it work after the user has moved or changed such a note, and after a save?
- Or a copy of the clip (`CopyClip`) with the new notes added, so that the original stays as it is? The user likes this
  (2026-12-12).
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

- **D1 The assistant offers to write, it does not write on its own** (user, 2026-12-12). It shows the idea in the
  conversation as today and writes only after a yes. — _because_ most ideas are only talked about.
- **D2 A whole new part goes into a new clip** (user, 2026-12-12). — _because_ nothing of the user's can get lost, and the
  part goes away as a whole by deleting its clip, while Undo takes one note at a time.
- **D3 (wish of the user, 2026-12-12, details open) Sometimes the assistant writes into the selected clip**, when the user
  wants that. It knows that many notes are a problem there because of Undo, and says so. Goes further than
  [ADR 0004](../../docs/adr/0004-write-only-to-new-clips.md) (proposed: existing clips are never modified), which is
  adjusted when this is settled.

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
