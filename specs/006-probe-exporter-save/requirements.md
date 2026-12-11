# 006 Probe: `mpc.exporter` and `project.Save`

**Area:** both · **Version:** v2 · **Depends on:** 005

## Goal

"Live without saving": on request the script exports the sequence as MIDI (preferred) or saves the project, and the
result is read over SSH.

## Open questions

- **Can a script read notes?** `selectedClip.events` has only create, change and delete functions; no way to list
  events is known (mpc-controllers docs, 3.10.1.8; the list is reverse-engineered and may miss properties). If events
  can be read, notes could come live from the script instead of from the saved project file. Probe the properties of
  `selectedClip.events` and of a single event. (Question of the user, 2026-12-11)
- **Can `project.Save` save without overwriting the user's project?** Saving over the open project on every request
  would change the user's state without being asked. Is there a "save as" path, a parameter for the target, or only
  the export (`mpc.exporter`)? (2026-12-11)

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
