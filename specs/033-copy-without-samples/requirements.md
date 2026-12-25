# 033 Copy without samples

**Area:** device · **Version:** v2 · **Depends on:** [007](../007-message-channel-to-script/requirements.md) · **Design:** –

## Goal

The copy that [007](../007-message-channel-to-script/requirements.md) takes of the open project holds all samples of the
project, though the tool reads only the `.xpj` (about 250 KB) and the headers of the WAV files. For large projects this
costs time (the screen is blocked while `Save` copies) and memory (`/tmp` lies in memory, and the app already holds the
samples of the project there). The aim is a copy that does not copy the samples, or only once. Raised by the user
during the manual test of 007 (2026-12-13, 2026-12-20): the system should not be burdened, or not at all.

## Facts (2026-12-20, firmware 3.10.1.12)

- `project.Save(path)` saves "with its samples"; no option leaves them out
  ([Lua API](../../docs/lua-api/reference.md#mpcproject)). Samples go into `<name>_[ProjectData]` next to the target file.
- A second `Save` to the same path did not write the samples again, their dates stayed (006, on the SSD). Whether the app
  looks at the file system or remembers the path was not tried. In 007 the folder was deleted between two saves, and the
  samples were written again each time (32 of 32).
- SDK (`docs/project-structure-and-file-types.md`, 1.5, read 2026-12-25): on a save the MPC moves the old file and data
  folder aside, and "sample files that did not need re-saving are moved back". That fits the finding of 006: a second save
  to the same place does not write the samples again.
- `/tmp` is a RAM disk of 3.9 GB, 5.8 GB of memory were free with the app running. The internal SSD (`/nvme`, ext4) has
  70 GB free; the external drive is exFAT mounted with `nosymfollow`, so links on it are not followed.
- Sizes (the user's projects): sample folders of 100 to 470 MB. From the forums (anecdotal): 250 MB to several GB, long
  audio tracks add a lot, and the MPC keeps the samples of the project in memory. There is no statistic. The user has no
  large project, see [031](../031-load-test/requirements.md).
- `SaveTrack(track, path)` saves one track; whether that holds the notes without samples is not known, and its format
  is not known either.

## Open questions

- Does `Save` skip samples that are already in the target folder, tested with a folder that stays between two saves?
- Does it skip them when the folder is a link to the original sample folder, and does it write through the link into
  the original? To try only with a throwaway copy of a sample folder, never with the user's own samples. The link would
  lie on `/nvme`, so the exFAT limit does not matter.
- Where does a folder that stays belong, and what cleans it up when the project changes, and how large may it grow?
- Does `SaveTrack` give the notes of a track without its samples, in a format that can be read?
- MIDI export instead of a copy (user, 2026-12-20): a clip can be saved as a MIDI pattern, and all clips too, but there
  seems to be no such function for a whole sequence. That would give notes without samples. Is there a way to start it
  without the screen (script, command, a file the app writes)? What does a MIDI file lack against the `.xpj` (pad
  mapping, probability, ratchet, modifiers)? Asked of the manuals; an own spec only if a way to start it exists.
  Manual research (2026-12-20, from the manuals; the forum claims are weak): on the hardware (Live III guide v3.10.1,
  p. 69) there are _Clip as MIDI/Pattern_ and _All Clips_ (Menu > Save, field "Export MIDI As": MIDI file or
  `.mpcpattern`), and per the MPC Bible _Track as MIDI/Pattern_ (current sequence only). No export of a whole sequence
  on the hardware; the desktop software has it (File > Export > As MIDI Sequence File). The Lua API has nothing for it
  (`mpc.exporter` renders audio only and crashed the app); whether the Save dialog can be driven by `save.Press()` and
  the buttons is untested. What a `.mid` or `.mpcpattern` keeps (probability, ratchet, modifiers, pad mapping) is not
  documented, and a forum report says a `.mid` from a Live 3 on 3.7 came out empty. Result: no known way to start it
  from outside, so no own spec for now; it needs a device test with a clip that has probability, ratchet, pitch bend and CC.
- Can the undo history tell that nothing changed, so that a question needs no new copy (user, 2026-12-20)?
  `commandManager.NumCommands()` counts the steps; `Save` leaves it alone. To measure: whether every edit (mixer,
  program, sample load) is a step, whether the history has a limit at which the count stays the same, and whether undo
  followed by a new edit gives the same count as before. With `CanRedo` it can only save copies, never prove that
  nothing changed; the API gives no name or content of a step.
  Measured in the device checks of [008](../008-write-notes/requirements.md#device-checks-2026-12-20-firmware-310112)
  (2026-12-20, firmware 3.10.1.12, a new project, only clip steps tried): `NumCommands` is the length of the whole list,
  **including steps that were undone**; Undo does not lower it, `UndoToIndex(n)` does not either (17 stayed 17), and
  the next new step cuts the undone tail off (17 became 9, that is the position plus one). `CanUndo` and `CanRedo` show
  the two ends and were right after the user pressed Undo (`CanUndo` false, `CanRedo` true). So an undo followed by one
  new edit gives the **same count as before** (deduced from the 17 to 9 step, not measured as such): the count can show
  that something changed, never that nothing did. Not measured: whether mixer, program and sample edits are steps, and
  whether the list has a limit.
- A first save at the start of the app, so that the samples are there before the first question (user, 2026-12-20, later).

## Requirements

_Open: research first (CONTRIBUTING.md, "Research"). The following is set already._

**Decisions**

- **D1 The copy does not lie in memory** (user, 2026-12-20). It goes to a drive, not to `/tmp`; the internal SSD is the
  first choice, the external drive is left alone, and it does not matter if the copy takes room there, it is only a
  copy. — _because_ the app already holds the samples of the project in memory, and a second set in `/tmp` costs memory
  exactly when a project is large. 007 takes it over for its short-lived copy (007/D8: `/nvme/mpc-mate/`, deleted after each question); here the copy is the one that stays, without the samples written again.
- **D2 The first save may copy all samples** (user, 2026-12-20); a save at the start of the app comes later.

## Acceptance criteria

_Open._
