# 002 Clarify AutoSave behaviour

**Area:** both · **Version:** v1 · **Depends on:** –

## Goal

The MPC writes `NAME_[AutoSave]/NAME.xpj`. If that happens regularly, v1 already gets a near-current state without
saving by hand.

## Open questions

- None (see Requirements and Outcome).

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

_Clarified 2026-11-29 through device tests and decisions in 003/004._

**Decisions**

- **D1** The newer of saved file and AutoSave is used, and the output says which one (003/D11, D12).
- **D2** A new, never-saved project has no file at all; `mpc-bridge` says so instead of showing another project
  (003/D3, 004/D5). Saving a new project once under a name is enough: from then on AutoSave keeps a near-current
  state, and `CurrentProject` follows "Save As" immediately (003/D2).
- **D3** No extra mechanism to get unsaved changes (e.g. triggering a save) in v1: the AutoSave interval (5 min) is
  close enough. Triggering saves from a script is v2 (005/006).

## Acceptance criteria

- [x] It is clear when AutoSave is written, and `fetch` (003) picks the right file accordingly.

## Outcome

Findings above. Not checked, not needed for 003 (which compares timestamps): whether a normal save deletes or replaces
the AutoSave, and whether AutoSave writes only after changes. The unsaved-project gap is a candidate for a feature
request to Akai (log line `*** Autosave for project with no file path`).
