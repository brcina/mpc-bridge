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

## Device checks (2026-12-20, firmware 3.10.1.12)

Trial script [`tools/probe`](tools/README.md) (on the research branch `research/008-write-notes`), new project that was never
saved, plugin tracks "Lead" (column 3) and "Lead 2" (column 4), nothing playing. The user watched the device; a saved
copy was read after each group.

| Question                                                   | Result                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SelectClip` on a slot of another track, then `CreateClip` | works. The selection jumps to that slot with **every** step (create, write, copy, delete); the screen stays as it was. `CreateClip` is one undo step                                                                                                                               |
| Length of a new clip                                       | 4 bars here, the manual (MPC Bible) says 2: it is a project setting "Default Length" that the API cannot read. So the length is always set explicitly                                                                                                                              |
| Set the length before the notes                            | `SetClipEnd` and `SetClipLoopEnd` both work, 2 undo steps; the file holds `endPulses` and `loopEndPulses` 7680 (2 bars)                                                                                                                                                            |
| Write notes into the empty selected clip                   | works, one undo step per note; the file holds 5 events (4 notes and one more, not yet identified)                                                                                                                                                                                  |
| `CopyClip` to another track                                | works (plugin track to plugin track); notes, length, loop and **name** are copied, so the name of the original stays ("Lead 1" in the track "Lead 2"). Other track types not tried                                                                                                 |
| `DeleteClip`                                               | works, one undo step; Undo brings the clip back                                                                                                                                                                                                                                    |
| Take back many steps at once                               | `commandManager.UndoToIndex(n)` took back create, length, notes, copy and delete in one call; matrix and track empty as before                                                                                                                                                     |
| `NumCommands`                                              | counts the whole list including steps that were undone: 17 after `UndoToIndex(8)`, 9 after the next new step cut the undone tail off; **pressing Undo does not lower it**. It does not tell where the history stands                                                               |
| `CanUndo` and `CanRedo`                                    | read correctly: after a new project and one `CreateClip` both are false and `CanUndo` is true; after the user pressed Undo once `CanUndo` is false, `CanRedo` is true and `NumCommands` still 1. A script can tell that the user went back in the history (second run, 2026-12-20) |
| Put the selection back to a track without a clip           | `SelectClip(4, 0)` took the selection from the new clip back to column 4, row 0: the user saw the track "Lead 2" selected again, as at the start. **The view switched too** (to the one before the writing); with a clip slot the screen had stayed as it was                      |
| "Launch selected clip during playback"                     | `true` in this project (`launchSelectedClipDuringPlayback` in the file): `SelectClip` while playing may start a clip, hence D8                                                                                                                                                     |

Not tried: a drum, keygroup or audio track as target, writing while playing, notes outside the range of the sound.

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

_In progress (grill phase; D1 to D8 decided by the user 2026-12-20, device checks open)._

**Decisions**

- **D1 The assistant offers to write, it does not write on its own** (user, 2026-12-12). It shows the idea in the
  conversation as today and writes only after a yes. — _because_ most ideas are only talked about.
- **D2 A whole new part goes into a new clip** (user, 2026-12-12). — _because_ nothing of the user's can get lost, and the
  part goes away as a whole by deleting its clip, while Undo takes one note at a time.
- **D3 A variation of an existing clip is a copy with the new notes added** (user, 2026-12-20; replaces the wish of
  2026-12-12 to write into the selected clip; keeps [ADR 0004](../../docs/adr/0004-write-only-to-new-clips.md)). The
  clip of the user is never changed. — _because_ the script cannot read notes, so it could not tell what is already
  there, doubled notes could not be taken back one by one, and Undo takes one note at a time.
- **D4 The target is named by track and scene; an occupied slot is refused** (user, 2026-12-20). The tool reads the
  matrix from the copy of [007](../007-message-channel-to-script/requirements.md), never overwrites and never picks
  another slot by itself; it suggests a free one. — _because_ "bass, scene 2" is how the user speaks, and nothing of the
  user's may get lost.
- **D5 One clip on one track per command** (user, 2026-12-20). Several tracks or a whole scene are several commands, or a
  later spec. — _because_ it keeps the first build small.
- **D6 No keep/discard pad on the device** (user, 2026-12-20). Feedback comes in the conversation; taking a part back is
  a command of its own. — _because_ a pad needs a MIDI device for the script (007/D1).
- **D7 Writing settings (transposition, tuning) is not part of 008** (user, 2026-12-20); goes to `ROADMAP.md` as an idea.
- **D8 Notes are written only while the MPC stands still** (no playback, no recording, no dialog; same check as the copy
  of 007), and the length of the clip is set before the notes. — _because_ with "Launch selected clip during playback"
  (manual, UG p.131) `SelectClip` would start the clip, and a clip that gets shorter after the notes may keep or lose
  notes behind its end (manual unclear). To be confirmed on the device.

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
