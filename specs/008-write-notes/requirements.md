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

Left for the build and its manual test, each marked `unknown` in the output where it shows:

- Other time signatures than 4/4 (D11), other track types than plugin tracks (D12): not tried.
- How many notes one command may carry, and how long writing them takes (4 notes took well under a second). A limit is
  set in the build after measuring.
- What the fifth event in a clip is (the file holds 4 notes and one more; the script counts 4).
- Whether the view switch of D13 is a nuisance in daily use.

## Requirements

_Grill phase 2026-12-20; D1 to D8 decided by the user, D9 to D16 written from the device checks and still to approve._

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
- **D9 One command `write` in the script, with a record of what it did** (changes the list of commands of 007/D2). It
  gets track, scene, length in bars, the notes, optionally a clip to copy, and a name. It checks itself, at the moment
  of writing, that the MPC stands still (D8), that the slot is empty (D4) and that the notes are valid; any failure
  gives `refused <reason>` and writes nothing. — _because_ the laptop only knows the state of the last copy, and the
  user may have changed the matrix since.
- **D10 The assistant speaks in beats and MIDI velocity, not in pulses** (design to decide the exact form). Notes are
  given as note number 0 to 127, start and length in quarter notes counted from the start of the clip, velocity 1 to
  127; the tool turns them into pulses (960 per quarter) and 0 to 1. — _because_ the assistant works from the song in
  these units (003) and a mistake of a factor 960 is not visible to it.
- **D11 The length of the clip is always set explicitly, in whole bars from 1 to 16, and only in 4/4 at first.** The
  default length of the project cannot be read by the API (4 bars here, 2 in the manual), so nothing may depend on it.
  Another time signature is refused with the reason `time signature unknown`. — _because_ one bar is 3840 pulses only
  in 4/4; other signatures were not tried (device check, "Not tried").
- **D12 Plugin tracks only at first**; a drum, keygroup, audio or MIDI track is refused as `track type not tried`
  (unknown stays visible, CONTRIBUTING). Notes must lie in the range 0 to 127. — _because_ only plugin tracks were
  tried on the device, and a drum program has pads where a plugin has notes.
- **D13 The selection and the view are put back** (device check 2026-12-20). The script remembers what was selected (a
  clip slot, or a track without a clip) and selects it again after writing. The view of the MPC may switch when the
  selection goes back to a track; the answer says whether putting back worked. — _because_ every step of writing moves
  the selection to the new slot, and the user should find the device as it was.
- **D14 A copy gets its own name**, given by the assistant or made by the tool from the original (not the same name).
  A new clip gets a name too (or none), so that two clips never carry one name by accident. — _because_ `CopyClip`
  keeps the name of the original (device check).
- **D15 The last write can be taken back by the tool, if that is certain.** The script keeps a record of the last write
  in memory: slot, number of undo steps before and after, number of notes. `take back` goes to the state before it with
  `UndoToIndex` only if `CanRedo` is false, the number of steps is still the one after the write, and the slot holds a
  clip with the number of notes written. Otherwise it refuses and names the reason, and the user undoes it by hand. The
  record is lost when the app restarts (then it refuses with `nothing to take back`). — _because_ the history shows
  only its length and its two ends (device check), so a taking back is sure only right after writing.
- **D16 The MCP tool and the CLI command are marked as writing.** `write_clip` and `mpc-bridge write` are the first
  tools that change the MPC; their descriptions tell the assistant to ask the user first (D1) and name what is changed
  (changes 007/D13: "the tools stay marked as read-only" applies to the others). In the read-only mode of 007/D14 they
  refuse. — _because_ D1 (the assistant offers, it does not write on its own) has to hold in the tool, not only in the
  conversation.

**What the user sees** (wording is for the design)

```text
$ mpc-bridge write --track Lead --scene 2 --bars 2 --name "Lead idea" notes.json
Written: 12 notes into Lead, scene 2 (2 bars, 4/4), clip "Lead idea". Selection put back.
$ mpc-bridge write --track Lead --scene 2 ...
Not written: Lead, scene 2 holds a clip. Free in Lead: scenes 3, 4.
$ mpc-bridge write --track Lead --scene 5 ...      # while playing
Not written: the MPC is playing. Stop playback and ask again.
$ mpc-bridge write --track Bass --scene 3 --copy-of Lead:2 --name "Lead idea v2" notes.json
Written: copy of Lead scene 2 with 4 notes added, in Bass scene 3.
$ mpc-bridge write --take-back
Taken back: the clip Lead, scene 2 is gone, the history is as before.
Not taken back: the history changed since (Undo was pressed).
```

## Rules (ADR 0004, confirmed by D3)

- Write only into **new, empty slots**; a clip of the user is never changed; the variation of a clip is a copy.
- Writing is one undo group in effect: taking back goes to the state before it in one step (D15), or the user undoes it.
- Only the official script API; no patching of MPC code or memory (the Force Link "stepsnap" targeted 3.10.0.49).

## Solution ideas

_Input for the design, not binding._

- [ ] Script: `write` and `take back` next to `ping` and `save`; protocol version 3 (007/D11 refuses an old script)
- [ ] The tool reads the free slots from the copy of 007 and names them in a refusal (D4)
- [ ] CLI `mpc-bridge write` and MCP tool `write_clip`; notes as JSON in beats and velocity (D10)
- [ ] The trial script of the device checks is the starting point: [`tools/probe`](tools/README.md)

## Acceptance criteria

- D1/D16: the tool descriptions say the assistant asks first and name what is changed; in the read-only mode the tool
  refuses with the reason.
- D2/D4: a request like "bassline in scene 2" ends up as a new clip in the named track and scene, audible on the MPC;
  an occupied slot is refused, nothing is changed, and free scenes of the track are named.
- D3: a variation is a copy with the notes added; the original keeps its notes and name.
- D8: while playing, recording or with a dialog open, nothing is written (reason named); the clip length is set before
  the notes.
- D9: an invalid note (outside 0 to 127, velocity outside 1 to 127, length 0), a track that does not exist, or more bars
  than allowed is refused and nothing is written.
- D10: a written note has the start, length and velocity given (read back from a copy).
- D11/D12: another time signature, or a drum, keygroup, audio or MIDI track, is refused with the reason named.
- D13: after writing, the selection is as before (clip slot and track without a clip), and the answer says so.
- D14: the new clip does not carry the name of its original.
- D15: right after writing, `take back` removes it in one step; after Undo, after another change, or after a restart of
  the app it refuses with the reason; the user's own clips are not touched.
- The result of every command names what it did or why it did not; "unknown" cases (open questions) are marked.
- `npm test`, `npm run typecheck` and `npm run format:check` pass.
