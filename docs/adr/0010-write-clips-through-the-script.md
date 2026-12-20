# 0010 Write clips through the script

**Status:** Accepted, amended by ADR 0012 (the command file and the journal are replaced by USB MIDI) · **Date:** 2026-12-20 · **Spec:** 008

## Context

ADR 0001 reads over SSH only, and ADR 0009 added a script on the MPC that saves a copy on request. The Lua API can also
make clips and notes, and the user wants the assistant to put its ideas on the MPC. No function reads notes, but a note
the script wrote can be deleted, and the undo history shows its length and its two ends (device checks of spec 008).

## Decision

The same channel as for the copy (a command file, the answer in the journal) carries a `write` command: track, scene,
length and the whole list of notes in one command. The script checks the state of the MPC and the slot again at the
moment of writing, makes the clip, sets its length before the notes, writes the notes, puts the selection back and
keeps a record of the last write. A second command takes that write back with `UndoToIndex`, only if the history shows
that nothing else happened since. The tool decides which slot is meant from a fresh copy; it never writes into an
occupied slot (ADR 0004). Nothing is patched in the MPC; only the documented API is used.

## Consequences

- SSH is used to write as well, but only to the command file in `/tmp`; project files on the drives are not touched.
- A write is one command, so it either happens as a whole or is rolled back, and one Undo-group in effect can take it
  back; by hand the user needs one Undo per step.
- Taking back is best effort: the history exposes no position, so "Undo once, then exactly one new change" looks like
  nothing happened (spec 008/D15, spec 033).
- The script and the tool must speak the same protocol; a change of it means installing the script again.
- Writing needs the script. Without it the read-only mode stays read-only.
