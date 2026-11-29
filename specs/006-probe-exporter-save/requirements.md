# 006 Probe: `mpc.exporter` and `project.Save`

**Area:** both · **Version:** v2 · **Depends on:** 005

## Goal

"Live without saving": on request the script exports the sequence as MIDI (preferred) or saves the project, and the
result is read over SSH.

## Open questions

- …

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Try `ExportSequence` / `ExportClip` / `ExportSong` with `pcall` and different parameters, results to the journal
- [ ] Where does the export go? Is a temp folder possible?
- [ ] Fallback `project.Save`: does it save without a dialog?
- [ ] Decide the trigger (MIDI message, see 007)

## Acceptance criteria

- One command from the laptop delivers the current state without saving by hand.
