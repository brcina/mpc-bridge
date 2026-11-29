# 002 Clarify AutoSave behaviour

**Area:** both · **Version:** v1 · **Depends on:** –

## Goal
The MPC writes `NAME_[AutoSave]/NAME.xpj`. If that happens regularly, v1 already gets a near-current state without
saving by hand.

## Open questions
- How often is the project saved by hand in practice? Is "save, then ask" good enough, or should it work without saving?
- When the AutoSave is newer than the saved file: always use the AutoSave, or ask?

## Requirements
*Open: outcome of the grill phase.*

## Solution ideas
*Input for the design, not binding.*
- [ ] Preferences: is there an AutoSave setting / interval? (on the device)
- [ ] Watch over SSH: timestamp of the AutoSave file while working (`stat -c %Y`); when does it change?
- [ ] Check whether a normal save deletes/replaces the AutoSave

## Acceptance criteria
- It is clear when AutoSave is written, and `fetch` (003) picks the right file accordingly.
