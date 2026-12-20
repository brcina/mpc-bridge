# 0011 Scripts without signature, reloaded through a setting

**Status:** Accepted · **Date:** 2026-12-20 · **Spec:** 037

## Context

Up to MPC 3.10 a controller script needed `checksum = sha256(lua ‖ salt)` with a salt that lives in the firmware
(ADR 0005). It changed with firmware and was the most fragile part of the project. The official SDK for MPC 3.11 lets
a script load without a checksum when "Enable Enhancements" and "Unverified Controller Scripts" are on. A change of the
script was loaded only at the start of the app, which closes the open project.

## Decision

- Scripts are not signed. `script build` writes no checksum, and the salt, its reading and `find_salt.py` are gone.
- The `.ini` names the DIN ports of the MPC Live III, because without ports a script does not load on a rescan.
- The script has a command `reload` that writes the setting `Enhancements.UnverifiedControllerScripts` to `0` and
  then `1`, and nothing else. The app then loads the files again and the project stays open. `deploy` does this by
  itself after the copy; `--no-reload` and `--restart` remain.
- The script says an identifier of its source in the `ready` line, so the tool can tell the new script from the old.
- MPC 3.10 is not supported for the script (reading `.xpj` files works there as before).

## Consequences

- No secret is kept on the user's machine for the script. A firmware update cannot make it unloadable by changing a salt.
- A reload loads every unsigned script of the user, not only ours.
- The setting key is only measured, the SDK does not list it: a firmware update may rename it, and `reload` then
  reports that the new script did not come up.
- Port names are those of the Live III; other models need their names in the `.ini`.
