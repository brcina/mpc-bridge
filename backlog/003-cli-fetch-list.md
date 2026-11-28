# 003 CLI: `fetch` and `list` over SSH

**Area:** code · **Version:** v1 · **Depends on:** – (002 improves the selection) · **Spec:** –

## Goal
The current project comes straight from the MPC with one command, without copying files by hand.

## Open questions (for the grill phase)
- Which project is "the current one": last modified, or the one currently open on the MPC (if detectable)?
- Only the external drive (`/media/<drive>/Projects`) or also internal storage and USB sticks?
- Fixed IP in the configuration or discovery on the network (mDNS/scan)? What if the MPC gets a new IP?
- Local cache: keep old states (history, "what changed since yesterday?") or only the newest?
- May the CLI write anything on the MPC, or strictly read only?

## Shared understanding
*Open — outcome of the grill phase.*

## Tasks
- [ ] Configuration: host (`root@<MPC-IP>`), project folders (`/media/<drive>/Projects`, `/nvme/MPC Documents`)
- [ ] `list`: projects on the MPC, newest first, with modification time, AutoSave copies marked (BusyBox: `stat -c %Y`)
- [ ] `fetch [name]`: fetch the newest `.xpj` (incl. AutoSave if newer), cache locally (`.cache/`)
- [ ] `overview`/`track` directly against the device: `mpc-bridge overview --live`
- [ ] Clear error message when the MPC is unreachable (hint about guest Wi-Fi)
- [ ] Tests with mocked SSH

## Done when
- `mpc-bridge overview --live` shows the most recently saved project from the MPC.
