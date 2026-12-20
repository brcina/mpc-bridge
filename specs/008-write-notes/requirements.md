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
- Whether `SetClipName` works (D14), and whether a new clip follows the time signature of the project (D11): neither tried.

## Requirements

_Grill phase 2026-12-20; D1 to D8 decided by the user, D9 to D21 written from the device checks and the requirements review (35 findings, 20 real) and still to approve._

**Decisions**

- **D1 The assistant offers to write, it does not write on its own** (user, 2026-12-12). It shows the idea in the
  conversation as today and writes only after a yes. — _because_ most ideas are only talked about.
- **D2 A whole new part goes into a new clip** (user, 2026-12-12). — _because_ nothing of the user's can get lost, and the
  part goes away as a whole by deleting its clip, while Undo takes one note at a time.
- **D3 A variation of an existing clip is a copy with the new notes added** (user, 2026-12-20; replaces the wish of
  2026-12-12 to write into the selected clip; keeps [ADR 0004](../../docs/adr/0004-write-only-to-new-clips.md)). The
  clip of the user is never changed. — _because_ the script cannot read notes, so it could not tell what is already
  there, and notes of the user cannot be taken back or changed by it.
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
  of writing, that the MPC stands still (D8), that the slot is empty (D4), that the track is the one meant (D18) and that
  the notes are valid (D20); any failure before the first change gives `refused <reason>` and writes nothing. The answer
  says: written or refused and why, the slot, the number of notes, whether the selection was put back (D13), whether the
  name was set (D14). — _because_ the laptop only knows the state of the last copy, and the user may have changed the
  matrix since.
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
  tried on the device, and a drum program has pads where a plugin has notes. The type of a track is read from the copy
  of the project by the tool, not by the script (the Lua API names none).
- **D13 The selection and the view are put back** (device check 2026-12-20). The script remembers what was selected (a
  clip slot, or a track without a clip) and selects it again after writing. The view of the MPC may switch when the
  selection goes back to a track; the answer says whether putting back worked. — _because_ every step of writing moves
  the selection to the new slot, and the user should find the device as it was. Only column and row are promised; the
  switch of the view is reported, not prevented.
- **D14 Every new clip gets a name of its own** (not tried: `SetClipName` is only known from the program text). A copy
  never keeps the name of its original: the assistant gives one, otherwise the tool makes "<original> copy". A new clip
  gets the given name, otherwise it keeps the one the MPC gives. If setting the name fails, the clip stays and the answer
  says that the name was not set. — _because_ `CopyClip` keeps the name of the original (device check), and two clips
  with one name look like one.
- **D15 The last write can be taken back by the tool, as far as it can be told** (best effort, not a guarantee). The
  script keeps a record of the last write only, in memory: slot, undo steps before and after, and the number of events it
  found in the clip right after writing. `take back` goes to the state before it only if `CanRedo` is false, the number
  of steps is still the one after the write, and the slot holds a clip with that number of events. Otherwise it refuses
  and names the reason, and the user undoes it by hand. The record is lost when the app restarts (then: `nothing to take
back`). Known gap: if the user presses Undo once and then makes exactly one new change, the numbers look as if nothing
  happened (device check; a count cannot show that nothing changed, 033), and taking back would also undo that change.
  Taking back is itself a step the user can redo. — _because_ the history shows only its length and its two ends, so a
  taking back is sure only right after writing.
- **D16 The tools that write are marked as writing, and the assistant is told so.** `write_clip` and a tool of its own
  for taking back (not a parameter) are the first tools that change the MPC: they are not marked read-only (the client
  can then ask the user before it runs them), their descriptions tell the assistant to ask first (D1) and name what is
  changed, and the instructions of the MCP server are changed: they no longer say that the user enters ideas by hand or
  that clips cannot be written (changes 007/D13 and 004; the other tools stay read-only). In the read-only mode of
  007/D14 the writing tools refuse. The command line has `write` and `take-back` likewise. — _because_ a description
  does not force anything, but the mark lets the client ask, and the assistant must not be told two opposite things.
- **D17 Time limits and what a running command does** (like 007/D10, estimates): the script has 10 s to take a command;
  writing then runs to its end, it is a matter of well under a second, and the answer may come late but is never lost.
  The tool waits 60 s for the answer. A command that was given up before it was taken never runs later. If something
  fails after the clip was made, the script goes back to the state before the write (`UndoToIndex`, otherwise
  `DeleteClip` of the slot) and says so. A restart of the app in the middle of writing is not covered: the user deletes
  the clip.
- **D18 Track and scene are resolved by the tool, checked by the script.** A track is meant by its exact name in the
  copy; an unknown name is refused (`track unknown`; the MPC gives every track its own name, so a name is never twice in a project). A scene is meant by its
  number as the MPC shows it (row 1 is scene 1); scene 0 and scenes beyond the matrix are refused (no rows are added).
  Every `write` takes a **fresh copy** (007/D5 does not apply), so that free scenes are true. The script gets column,
  row and the name of the track and refuses when that column holds another track (`track changed`). The reasons of
  007/D6 (playing, recording, dialog, script missing, outdated, not answering) apply to writing as well: without a copy
  nothing is written. — _because_ the matrix may have changed since the last copy, and a track may have moved.
- **D19 A copy has its own rules.** The source must be an existing clip on a plugin track; the copy keeps its length
  (no bars are given) and the notes are added to it; an empty or missing source, or one on another track type, is
  refused. The target follows D4 and D12. — _because_ the length belongs to the original, and `CopyClip` copies it.
- **D20 What a note may be.** Note 0 to 127; start from 0 and **inside** the clip; length at least one pulse and not
  beyond the end of the clip (otherwise refused, not cut); velocity 1 to 127; at least one note; positions in quarter
  notes are rounded to whole pulses (a triplet eighth is 320). Probability is always 100. The most notes per command
  is set in the build after measuring (open question). Anything else is refused with the reason, and nothing is written.
- **D21 A refusal for an occupied slot says whose clip it is.** If the clip is the last one the script wrote (the record
  of D15), the answer says so, so that a repeated command after a lost answer is understood.
- **D22 The overview names every track of the project** (user, 2026-12-20, after the manual test: the assistant could
  not know that a track `Bass` exists, because the overview lists only tracks with notes and the material only occupied
  slots). A block `Tracks:` with one line per track, empty ones too: the name, what is loaded (plugin with its preset, as
  the material shows it; keygroup with the name of its program; drum kit with the number of pads; audio, MIDI) and the
  mark `drum machine` for a plugin that D12 counts as drums (user, 2026-12-20: the name alone does not tell the
  assistant which track fits a bassline). So the assistant can name the exact track of D18 and sees at once where D12
  forbids writing. Nothing more per track (free scenes come with a refusal; no volumes, no notes) — _because_ the block
  is read once per conversation and costs some ten tokens a track, against several calls and a question to the user
  without it.

**What the user sees** (wording is for the design)

```text
$ mpc-bridge write --track Lead --scene 2 --bars 2 --name "Lead idea" notes.json   # syntax is an example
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

## Out of scope

Several tracks or a whole scene in one command (D5), a pad on the device for keep or discard (D6), writing settings such
as transposition or tuning (D7), changing or deleting notes of the user, writing while the MPC plays (D8).

## Rules (ADR 0004, confirmed by D3)

- Write only into **new, empty slots**; a clip of the user is never changed; the variation of a clip is a copy.
- For the tool, a write is one undo group: it takes it back in one step (D15, best effort); by hand the user needs one Undo per step.
- Only the official script API; no patching of MPC code or memory (the Force Link "stepsnap" targeted 3.10.0.49).

## Solution ideas

_Input for the design, not binding._

- [ ] Script: `write` and `take back` next to `ping` and `save`; protocol version 3 (007/D11 refuses an old script)
- [ ] The tool reads the free slots from the copy of 007 and names them in a refusal (D4)
- [ ] CLI `mpc-bridge write` and MCP tool `write_clip`; notes as JSON in beats and velocity (D10)
- [ ] The trial script of the device checks is the starting point: [`tools/probe`](tools/README.md)

## Acceptance criteria

- D1/D16: the tools that write are not marked read-only; their descriptions and the instructions of the server say that
  the assistant asks first and name what is changed, and no longer say that the user enters ideas by hand; in the
  read-only mode they refuse with the reason. (That the assistant asks is checked in the manual test, not by a test.)
- D2/D4: a request like "bassline in scene 2" ends up as a new clip in the named track and scene, audible on the MPC;
  an occupied slot is refused, nothing is changed, and free scenes of the track are named; D21: if it was our last
  write, the answer says so.
- D3/D19: a variation is a copy with the notes added, with the length of the original; the original keeps its notes and
  name; an empty, missing or non-plugin source is refused.
- D8: while playing, recording or with a dialog open, nothing is written (reason named); the clip length is set before
  the notes.
- D9: the answer carries the fields named there; a failure before the first change writes nothing.
- D11: bars from 1 to 16; another number, or another time signature than 4/4, is refused with the reason.
- D12: a drum, keygroup, audio or MIDI track is refused with the reason named.
- D17: a failure after the clip was made leaves the state as before the write; without a copy (playing, script
  missing, outdated) nothing is written.
- D22: the overview of a project with empty tracks lists all of them with name and what is loaded (plugin and preset,
  keygroup program, drum kit), drum machine plugins marked; a project without notes shows the block too.
- D18: an unknown track, scene 0 and a scene beyond the matrix are refused with the reasons named; a
  column that holds another track than the one named is refused.
- D10/D20: invalid notes (outside 0 to 127, velocity outside 1 to 127, length 0, start outside the clip, end beyond the
  clip, no notes) are refused and nothing is written; a written note has the start, length and velocity given (read
  back from a copy: pulses exactly, velocity to within 1/127).
- D13: after writing, column and row of the selection are as before (clip slot and track without a clip), and the
  answer says so.
- D14: the new clip does not carry the name of its original; a failed naming is reported.
- D15: right after writing, `take back` removes it in one step; after Undo, after a change that raised the number of
  steps, or after a restart of the app it refuses with the reason; the user's own clips are not touched.
- The result of every command names what it did or why it did not; "unknown" cases (open questions) are marked.
- The manual test `manual-test.md` passes on the device; `npm test`, `npm run typecheck` and `npm run format:check`
  pass.

## Outcome

_Built on `spec/008-write-notes`; tried on the MPC Live III, firmware 3.10.1.12, on 2026-12-20 with the script of
protocol 3 (`script deploy --restart`), in a project that was never saved. Two AI reviews of the build (17 and 6
findings) are worked in._

- **Shown on the device:**
  - A new clip with 8 notes in `Lead 2`, scene 1 (test 1): notes, starts and velocities as given, 2 bars, loop end the
    same, 11 steps (1 clip, 2 length, 8 notes). The user heard it and found it right. The same for 4, 16, 64 and 200 notes
    in `Lead` and for 4 notes elsewhere.
  - An occupied slot is refused and says it is the clip of the last write, with the free scenes (test 2, D21).
  - A copy of `Lead`, scene 1 with 2 notes added went to `Lead 2`, scene 2 as "Lead idea": 6 notes, original unchanged
    (test 3, plugin to plugin).
  - Refused with the reason and nothing changed (test 4): playing, a dialog open, the drum kit, `DrmSynth` and `Cuts`
    (not plugin tracks or drum machines), scene 0 and 9, bars 0 and 17, note 128, velocity 0, a start after the end, an
    end beyond the clip, no notes; a scene "two" is refused by the command line (exit 2).
  - Taking back (test 5): right after a write the clip is gone in one step and Redo brings all of it back; after the
    user's Undo, after a change of the user, and after a restart of the app it refuses and removes nothing.
  - The selection is put back (test 6), also a track without a clip (an empty cell of `Bass` was selected), and the view
    did not change in any run. The read-only mode refuses both commands (test 7).
  - A conversation (test 8): the assistant said what it would write and asked, wrote after the yes, took the clip back on
    request and wrote a changed version into the free slot again.
- **Measured:** `GetTrackName` counts columns from 0 (as assumed); `SetClipName` works; 200 notes were written without a
  problem, `MAX_NOTES = 256` stays a guess above that. Writing inside the script takes 0.07 s for 16 notes and 0.25 s for
  200, the whole call 3.5 to 5 s: the rest is copy, timer and answer, kept as idea [035](../035-faster-commands/requirements.md).
- **Found in the manual test:** the assistant could not know that a track `Bass` exists (the overview listed only tracks
  with notes), so D22 was added and built: the overview names every track with what is loaded, drum machines marked. The
  user asked for the preset category too: not in the project file, only in the file names of factory presets of some
  plugins (ROADMAP, preset categories).
- **Deviations from the design:** no refusal for two tracks with the same name (the MPC numbers equal names, found in the manual test); the script answers `refused invalid` for a request it finds malformed before changing
  anything; `before` of the record is corrected after the first step if a Redo was pending; the source column of a copy is
  checked by track name (`from.track`); `ours=yes` needs an unchanged history; a command that was not taken is removed
  before giving up; a cut connection counts as `late`; more than 256 notes are refused by the tool; `scriptVersion` is 1.0
  (the build accepts no other). An occupied slot is still sent to the script so that it can say whose clip it is.
- **Not tried on the device, only by automated tests:** a write refused by the script itself (playing, recording, dialog
  are caught earlier when the copy is taken), `track-changed`, `rows`, the retry with a fresh copy, `failed`
  with and without rollback, a lost connection, the fifth event in the file of the device checks (unexplained, not looked at again).
- **Not confirmed:** whether the client asks for permission before `write_clip`. The conversation window ran in
  automatic mode (user), where no one is asked; the tools are not marked read-only, but the prompt in the normal mode was
  not seen.
- **Mistakes in the test run:** two names that I took for unknown tracks (`Bass`, `Pad`) were real plugin tracks and got a
  clip of 4 notes each; both were taken back at once with `take-back` and the matrix was empty again.
