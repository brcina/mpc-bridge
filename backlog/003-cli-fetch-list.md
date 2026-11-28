# 003 CLI: `fetch` and `list` over SSH

**Area:** code · **Version:** v1 · **Depends on:** – (002 improves the selection) · **Spec:** –

## Goal
The current project comes straight from the MPC with one command, without copying files by hand.

## Open questions (for the grill phase)
- **Fact, on the device:** how can the currently open project be detected? Candidates: MPC log (`journalctl -u acvs`),
  a recent-projects list in the MPC preferences, files held open by the MPC process, the most recently written AutoSave.
- **Fact, on the device:** does mDNS run on the MPC (`mpc-live-iii.local`)?

## Shared understanding
*Grill phase 2026-11-29; open: the two device facts above.*

**Decisions**
- **D1** The CLI only reads on the MPC; it never writes, deletes or moves anything. — *because* writing on the device
  belongs to v2 and the official script API (005/008).
- **D2** "The current project" is the project **currently open** on the MPC. — *because* that is what is being worked on.
- **D3** If the open project cannot be detected, the most recently modified `.xpj` is used, with a notice
  ("open project not detectable, most recently modified: …").
- **D4** Search locations: `Projects/` on every mounted drive (`/media/*`) and `/nvme/MPC Documents`; additional
  folders are configurable.
- **D5** Host: from the config file, overridable with `MPC_HOST`; no network scan in v1. Default `mpc-live-iii.local`
  if mDNS works on the device (see open question), so a new IP does not break anything.
- **D6** SSH via the system `ssh` binary, not a Node library. — *because* `~/.ssh/config`, keys and known hosts apply
  automatically and there is no extra dependency (ADR 0002).
- **D7** Only the `.xpj` is transferred (~200 KB), no samples or `[ProjectData]`. — *because* samples are only needed for v4.
- **D8** Local cache with history: every fetched state is kept, unchanged states are not stored twice, the last 20 per
  project are kept. — *because* it enables "what changed since yesterday?" later (004).
- **D9** CLI usage: `overview`/`track`/`tracks` take a file path (local) or a project name (from the MPC); without an
  argument the current project from the MPC is used. New commands: `list`, and `fetch [name]` (downloads only, prints
  the local path). No `--live` flag.
- **D10** MPC unreachable: fall back to the newest cached state with a clear notice ("MPC not reachable, state from …")
  and the guest Wi-Fi hint; without a cache, exit with an error.
- **D11** Saved file vs. AutoSave: the newer one wins; the output always says which one (decision taken for 002).
- **D12** Every output states source and age ("AutoSave from 14:02, 6 min ago"), because unsaved changes are never visible.
- **D13** Config in `~/.config/mpc-bridge/config.json`, cache in `~/.cache/mpc-bridge/` (XDG). — *because* the tool
  works from any directory and personal data can never end up in the repo.
- **D14** Name matching: an exact match wins over a partial match; if ambiguous, list the matches and exit instead of guessing.
- **D15** Same project name on several drives: `list` shows all with their drive; without more detail the most recently
  modified one is used.

**Non-goals**
- Writing on the MPC, network discovery beyond mDNS, transferring samples.

## Tasks
- [ ] Configuration: host (`root@<MPC-IP>`), project folders (`/media/<drive>/Projects`, `/nvme/MPC Documents`)
- [ ] `list`: projects on the MPC, newest first, with modification time, AutoSave copies marked (BusyBox: `stat -c %Y`)
- [ ] `fetch [name]`: fetch the newest `.xpj` (incl. AutoSave if newer), cache locally (`.cache/`)
- [ ] `overview`/`track` directly against the device: `mpc-bridge overview --live`
- [ ] Clear error message when the MPC is unreachable (hint about guest Wi-Fi)
- [ ] Tests with mocked SSH

## Done when
- `mpc-bridge overview --live` shows the most recently saved project from the MPC.
