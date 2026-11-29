# 002 Clarify AutoSave behaviour

**Area:** both · **Version:** v1 · **Depends on:** –

## Goal
The MPC writes `NAME_[AutoSave]/NAME.xpj`. If that happens regularly, v1 already gets a near-current state without
saving by hand.

## Open questions
- How often is the project saved by hand in practice? Is "save, then ask" good enough, or should it work without saving?
- When the AutoSave is newer than the saved file: always use the AutoSave, or ask?

## Findings (device, 2026-11-29)
- AutoSave is a preference: `AutoSaveEnabled=1`, `AutoSaveTimeout=300` (seconds) in `/data/Settings/MPC/MPC.settings`;
  set under Menu → Preferences.
- A **new, never-saved project gets no AutoSave**. The MPC log (`journalctl -u acvs`) shows every 5 minutes
  `*** Autosave for project with no file path`, and no file is written anywhere. `CurrentProject` stays `val=""`.
  → confirms 003/D3: there is nothing to read for such a project.
- `temporaryFileLocation` only holds temporary recordings and samples, no project copies. Moving it from the internal
  drive to the external SSD (as Akai recommends) changes nothing: the log still says `no file path`, the folder
  stays empty.
- The project template is a preference too (`template=…/Projects/<name>.xpj`).

## Requirements
*Open: outcome of the grill phase.*

## Solution ideas
*Input for the design, not binding.*
- [ ] Preferences: is there an AutoSave setting / interval? (on the device)
- [ ] Watch over SSH: timestamp of the AutoSave file while working (`stat -c %Y`); when does it change?
- [ ] Check whether a normal save deletes/replaces the AutoSave

## Acceptance criteria
- It is clear when AutoSave is written, and `fetch` (003) picks the right file accordingly.
