# 034 Write sequences

**Area:** both · **Version:** v2 · **Depends on:** 008 · **Design:** –

## Goal

The assistant writes into sequences, the arrangement of the song, and changes what is there, not only into clips of the
matrix as [008](../008-write-notes/requirements.md) does. Idea of the user (2026-12-20): later the script should be able
to write into sequences and to manipulate them.

## Open questions

Only collected, nothing tried yet (2026-12-20):

- `mpc.currentSequence.events` has the same functions as the events of a clip (`CreateNoteEvent`, `MoveEvent`,
  `SetNoteVelocity`, `DeleteEvent`, `SplitEvents`, …). Does `CreateNoteEvent` insert there as well, and into which
  track? Events of a sequence are not tied to one track in the function list.
- Which sequence does it reach: only the selected one (`SetCurrentSequence`)? Selecting another sequence moves what
  the user sees, like `SelectClip` in 008.
- **Changing notes of the user is the hard part:** the functions take the string that `Create…` returned, and no
  function returns the notes that are already there (Lua API reference, "Notes can be written, but not read"). So the
  script could manipulate only what it wrote itself, unless the strings can be had another way (029: native code, a
  risk). Without that, "manipulate" means: write a changed copy next to it (008/D3).
- Row 0 of the clip matrix is the arrangement of a track (`TriggerClip(1, 0)` switched to it). Is writing there a way
  to reach the arrangement, or can clips only be placed (`CopyClip` into row 0)?
- Locators, tempo changes (`CreateSequenceTempoChangeEvent`), automation: part of this or later?
- Undo, selection and the rules of 008 (empty slots only, copy for variations, one undo step by the tool) carry over
  or not?

## Requirements

_Idea only; the grill phase has not started. Starts after 008 is built and tried._

_Outcome of the grill phase. What and why, no implementation._

**Decisions**

- **D1** … — _because_ …

**Non-goals**

- …

User-visible behaviour: commands, output examples, messages, configuration.

## Acceptance criteria

- [ ] …

## Outcome

_After the build: findings, deviations._
