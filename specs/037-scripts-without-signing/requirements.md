# 037 Scripts without signing, with a reload command

**Area:** both · **Version:** v2 · **Depends on:** 026 (deploy), 007 (channel), SDK 1.0 / MPC 3.11 · **Design:** –

## Goal

On MPC 3.11 the script no longer needs a signature, and the user no longer needs a restart of the app to load a new
version of it. `script build` and `script deploy` lose the salt; a new command `mpc-mate script reload` (and `deploy`
itself) makes the running app load the files again, with the project staying open. This removes the most fragile part of
the project (the salt, read from the device, changing with firmware) and the most annoying step of every script change
(a restart that closes the open project).

## Facts (device checks of 2026-12-20, MPC Live III, firmware 3.11.0.12)

- With **Enable Enhancements** and **Unverified Controller Scripts** switched on, the script loads from
  `MPC Documents/Devices/mpc-mate/` with an `.ini` **without** `checksum`. The salt is not needed (SDK 1.0, confirmed).
- The port lines of the `.ini` must name **real, connected** MIDI ports: with invented names the script does not load at
  all. `MPC LIVE III DIN-A,MPC LIVE III DIN-B` as `input=` and `output=` loads it. Each of the two names alone loads it as
  well (tested 2026-12-20 with a reload after each; the journal shows unload and `ready` both times). `Virtual MIDI Output 1` and the `f_midi` names do not match.
- **Without ports** the script loads at the start of the app but **not on a rescan**; with ports both work.
- Switching **Unverified Controller Scripts** off calls `OnUnload` and removes the script; switching it on again rescans
  and loads it again (`OnLoad`), with ports in the `.ini`. The app keeps running. The SDK's "turn it off and on" is
  therefore right, but only for a script with ports.
- `mpc.engine.SetUserSetting("Enhancements.UnverifiedControllerScripts", "0")` and then `"1"`, called from a command of the
  script itself, unloads and reloads the script within the same second, and the **new file is read**. Nothing else was
  seen to change (no project was open, nothing played). The setting is stored in `/data/Settings/MPC/MPC.settings`; the
  file is read by the app only through its own interface, writing it from outside does nothing.
- A reload takes **every** unverified script along: a second test script in `Devices/probe-second/` was loaded by the
  same switch, and unloaded by the next one. The reload is not limited to ours.
- Opening another project in the MPC app restarts the app and unloads the script (journal: `script unloaded`, then the
  service restarts, then `ready`). The script is loaded again by itself at the restart.
- The timer of a script does not stop on unload; `OnUnload` has to stop it (SDK, script lifecycle). Done on the branch
  `chore/script-unload` (commit `531b2af`), with all seven callbacks defined.

## Open questions

- **Q1 Drop 3.10?** Without a signature the script needs 3.11 (the enhancement does not exist in 3.10.1). Reading `.xpj`
  files keeps working on 3.10; the script, writing clips and the copy of the open project need 3.11. **Decided: yes.**
  The README says it plainly. A double path for 3.10 would bring the salt back.
- **Q2 Reload while playing or recording, with a project open.** Tried once by hand (2026-12-20): the switch in Preferences
  during playback with a project open unloaded and reloaded the script (`ready` two seconds later) and the user saw
  nothing else change. A single try, from Preferences and not from a script command, no recording, no dialog.
  **Decided:** the script still refuses `reload` while the MPC plays or records or a dialog is open (the same guard as for
  saving), because the refusal costs nothing and one try proves little; the device test of the built command has the
  last word.
- **Q3 Port names on other models.** MPC One, X, Key, XL name their MIDI ports differently; only the Live III is known.
  Both Live III names work alone, so one name per model is enough. **Decided:** Live III only now; the README says the
  port names are in the `.ini` and can be changed, so another model is a configuration matter; other models when someone
  reports their port names (`/proc/asound/seq/clients` shows the ALSA names).
- **Q4 `script deploy` reloads by itself?** **Decided: yes**, if the script answers `ping` with protocol 4 or higher.
  The first deploy over a script of protocol 3 cannot reload (it has no command); it says what to do once (switch the
  enhancement off and on in Preferences, or `--restart`). `--restart` stays.

## Requirements

_Proposal, not approved yet._

**Decisions**

- **D1 No signing.** `script build` writes the `.lua` and an `.ini` without `checksum`; no salt, no `--salt-file`, no
  `MPC_SALT`, no `~/.config/mpc-mate/salt`. The code that signs, reads or finds the salt goes (`src/script.ts` signing,
  `specs/005-script-signing/tools/`), ADR 0005 is marked superseded, 005 and 025 stay as the record, 032 is closed. —
  _because_ the SDK made it unnecessary and the salt was the one thing tied to a firmware.
- **D2 Ports in the `.ini`.** The template names the DIN ports of the Live III for `input=` and `output=`, so that the
  script loads at the start of the app and on a rescan. The build checks the `.ini` the way it does now. — _because_
  without ports a reload does not work (facts).
- **D3 A command `reload`.** The script answers a command `reload` (protocol 4) by writing `0` and then `1` into
  `Enhancements.UnverifiedControllerScripts` through `mpc.engine.SetUserSetting`, and by nothing else. It writes no other
  key and no other value. It answers `reloading` first; after the reload the script is the new one and says `ready`. —
  _because_ it is the only way a program can switch the enhancement; Preferences by hand is too slow for daily work.
  **Side effect:** the switch reloads all unverified scripts of the user, not only ours; README and `reload --help` say so.
- **D4 `mpc-mate script reload`.** Sends the command and waits for the new `ready` line (up to 30 seconds, as `deploy`
  does). Errors say what to do: the script does not answer (not loaded yet: switch the enhancement off and on once, or
  `--restart`), the MPC is busy (Q2).
- **D5 `deploy` ends with a reload** when the script answers (Q4); otherwise it says what to do. `--restart` stays as the
  way for a first install and a script that hangs.
- **D6 Protocol 4.** The script of protocol 3 cannot reload; the tool says "script outdated" and how to update (once by
  restart or by hand), as it does for other protocol changes.

**Non-goals**

- Switching other enhancements or settings from the script or the tool.
- Support of 3.10 for the script (Q1), other models than the Live III (Q3).
- A launcher tile for the reload: the command line does the job for now. A launcher has no Lua interface, but it might
  write the command file the script reads; see the ROADMAP follow-up "Launchers" (not tested).
- Lowering the scan to a fresh reading of files: the app does that itself on the rescan.

User-visible behaviour:

```
$ mpc-mate script deploy build/mpcmate.lua
Copied mpcmate.lua and mpcmate.ini to MPC Documents/Devices/mpc-mate/.
Script reloaded: [mpc-mate] script 4 ready

$ mpc-mate script reload
Script reloaded: [mpc-mate] script 4 ready
```

## Acceptance criteria

- [ ] `script build` needs no salt and writes an `.ini` without `checksum` and with the port lines
- [ ] the signing code, the salt reading and their tests are gone; ADR 0005 says superseded
- [ ] on the device: `script deploy` of a changed script reloads it, the app keeps running, the new text is loaded
- [ ] `script reload` of a running script prints the new `ready` line; for a script that is not running it names what to do
- [ ] the script writes only the one key with `0` and `1` (test in `test/lua`)
- [ ] `OnUnload` stops the timer (already on `chore/script-unload`)
- [ ] the README and `docs/script.md` describe the 3.11 setup (enhancements, ports) and no salt
- [ ] `docs/lua-api/README.md` is updated (the note at its top is removed): no "Akai does not document it", no checksum,
      reload instead of "only at start", ports for `OnLoad`; `reference.md` regenerated with `mpc.filesystem`
- [ ] Q2 settled by a device test with a project open

## Outcome

_After the build: findings, deviations._
