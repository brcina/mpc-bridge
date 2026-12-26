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
  well (tested 2026-12-20 with a reload after each; the journal shows unload and `ready` both times). `Virtual MIDI
Output 1` and the `f_midi` names did not match (Live III, no other model tried).
- **Without ports** the script loads at the start of the app but **not on a rescan**; with ports both work (measured;
  the SDK says nothing about the rescan).
- Switching **Unverified Controller Scripts** off calls `OnUnload` and removes the script; switching it on again rescans
  and loads it again (`OnLoad`), with ports in the `.ini`. The app keeps running. The SDK's "turn it off and on" is
  therefore right, but only for a script with ports.
- `mpc.engine.SetUserSetting("Enhancements.UnverifiedControllerScripts", "0")` and then `"1"`, called from a command of the
  script itself, unloads and reloads the script within the same second, and the **new file is read**. Nothing else was
  seen to change (no project was open, nothing played). Only measured: the SDK names `SetUserSetting` but not this key
  (`reference.md`: "the keys are not known"), so a firmware update may rename it. The setting is stored in `/data/Settings/MPC/MPC.settings`; the
  file is read by the app only through its own interface, writing it from outside does nothing.
- A reload takes **every** unverified script along: a second test script in `Devices/probe-second/` was loaded by the
  same switch, and unloaded by the next one. The reload is not limited to ours.
- Opening another project in the MPC app restarts the app and unloads the script (journal: `script unloaded`, then the
  service restarts, then `ready`). The script is loaded again by itself at the restart.
- The timer of a script does not stop when the script is unloaded (SDK: call `timer.Stop()` in `OnUnload`); done and on `main`
  (2026-12-20), with all seven callbacks defined.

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
- **Q4 `script deploy` reloads by itself?** **Decided: yes**, with `--no-reload` to leave it out. The tool pings the
  running script _before_ it copies; after the copy it sends `reload`. A script of protocol 3 does not know the command
  and answers `refused outdated`: then the tool says what to do once (switch the enhancement off and on in Preferences,
  or `--restart`). `--restart` stays.
- **Q5 Raise the protocol?** **Decided: no.** The script keeps protocol 3. A new command needs no new number: an old
  script answers `refused outdated` to it, and a raise would break `ping`, `save` and `write` of every old script for
  nothing. (Review finding 11.)

## Requirements

_Approved 2026-12-20 (in words), after the requirements review._

**Decisions**

- **D1 No signing.** `script build` writes the `.lua` and an `.ini` without `checksum`; no salt, no `--salt-file`, no
  `MPC_SALT`, no `~/.config/mpc-mate/salt`. All code, tests, texts and files that sign, read, find or mention the salt go
  or are rewritten (the list is the last acceptance criterion); ADR 0005 is marked superseded, and so is the part of
  ADR 0009 that hangs on the salt; the texts of 005 and 025 stay as the record (their `tools/` folders, with `find_salt.py`, go), 032 is closed. — _because_ the SDK made it
  unnecessary and the salt was the one thing tied to a firmware.
- **D2 Ports in the `.ini`.** The template names the DIN ports of the Live III for `input=` and `output=`, so that the
  script loads at the start of the app and on a rescan. The build check changes: `checksum` is no longer required; a
  `checksum=` line in the `.ini` is refused (the file would not be unsigned); missing port lines give a warning, because
  such a script loads at the start but not on a rescan. — _because_ without ports a reload does not work (facts).
- **D3 A command `reload`** (protocol 3, as before). The script answers it by writing `0` and then `1` into
  `Enhancements.UnverifiedControllerScripts`, and by nothing else: no other key, no other value. The order is fixed:
  first the answer `reloading` in the journal, then the two writes, then no access to `mpc` any more. After the reload
  the script is the new one and says `ready`. If a write fails, the journal says so (the answer is already given); after a failure of the
  second write the script is gone and the setting stays `0`, and only Preferences (switch on again) repairs it. A
  `takeback` after a reload is no longer possible (the record is gone with the script). — _because_ it is the only way a
  program can switch the enhancement; Preferences by hand is too slow for daily work. **Side effect:** the switch
  reloads all unverified scripts of the user, not only ours; README and `reload --help` say so.
- **D3a Guard.** The script refuses `reload` while the MPC plays or records or a dialog is open (as for saving), with
  the reason in the answer. It also refuses when it cannot read that state.
- **D4 `mpc-mate script reload`.** Sends the command and waits for the new `ready` line (up to 30 seconds, as `deploy`
  does). Errors say what to do, one message each: not installed or not loaded (switch the enhancement off and on once, or
  `--restart`); busy (D3a); script of protocol 3 without the command (once by hand or `--restart`); `reloading` but no
  `ready` in time (the key may have been renamed by a firmware update; look at the journal; check **Enable Enhancements**, **Unverified Controller Scripts** and the ports in
  the `.ini`; if the setting stayed off, switch it on in Preferences). The text of `deploy --restart` for a silent
  script changes as well: it no longer asks about the salt, it names these causes.
- **D5 `deploy` ends with a reload** (Q4). Before the copy it pings; a missing script gives no waiting for a reload: the files are copied and the text says
  "install once with `--restart`". After the reload it prints the `ready` line and, if other folders lie in
  `Devices/`, one line that their scripts were reloaded too. `--no-reload` copies only. This changes 026/D3 ("no restart
  without asking"): a reload, unlike a restart, does not close the project; 026 gets a note.
- **D6 `remove` does not reload.** `script remove` stays as it is. The script keeps running until the app starts again
  and no longer answers, because without its file the channel reports "not installed"; the message says so.
- **D7 The loaded text is checkable.** `script build` puts an identifier of the source (a short hash) into the built
  `.lua`; the `ready` line carries it. `deploy` compares it with the file it copied and says if they differ; `reload` copies nothing and only prints the identifier.
  Only a `ready` line that appeared after the command counts. — _because_ a `ready` line alone cannot tell the new script
  from the old one, and a failed copy or reload must not look like success. Consequence: the journal line of `ready`
  changes and the channel reads the new form.
- **D8 Other models.** Other models than the Live III are not supported (Q3). If the script does not answer after a
  reload, the message of D4 names the port names in the `.ini` as a cause; the tool does not detect the model.

**Non-goals**

- Switching other enhancements or settings from the script or the tool.
- Support of 3.10 for the script (Q1), other models than the Live III (Q3, D8).
- A launcher tile for the reload: the command line does the job for now. A launcher has no Lua interface, but it might
  write the command file the script reads; see the ROADMAP follow-up "Launchers" (not tested).
- Lowering the scan to a fresh reading of files: the app does that itself on the rescan.
- A new protocol number (Q5).

User-visible behaviour:

```
$ mpc-mate script deploy build/mpcmate.lua
Copied mpcmate.lua and mpcmate.ini to MPC Documents/Devices/mpc-mate/.
Script reloaded: [mpc-mate] script 3 ready a1b2c3d4

$ mpc-mate script reload
Script reloaded: [mpc-mate] script 3 ready a1b2c3d4
```

## Acceptance criteria

- [x] `script build` needs no salt, writes an `.ini` without `checksum` and with the port lines, refuses a `checksum=` line
      and warns about missing ports (D2); the built `.lua` carries its identifier (D7)
- [x] the signing code, the salt reading and their tests are gone; ADR 0005 and the salt part of ADR 0009 say superseded
- [x] on the device: `script deploy` of a changed script reloads it, the app keeps running, `deploy` confirms the
      identifier of the new text (D7)
- [x] on the device: `script reload` with a project open that has unsaved changes keeps the project and the changes
- [x] on the device: `reload` while playing is refused with the reason; the refusal is tested in `test/lua` too (D3a)
- [x] `script reload` of a running script prints the new `ready` line; each error case of D4 has its own message
- [x] the script writes only the one key with `0` and `1` (test in `test/lua`), the answer `reloading` stands in the
      journal before the first write (test), and a failing write is answered and does not stop the script (test)
- [x] `deploy` without a running script says "install once with `--restart`" without waiting; `--no-reload` copies only;
      a script of protocol 3 gives the "by hand" message (D5, Q4)
- [x] `OnUnload` stops the timer (already on `main`)
- [x] the README and `docs/script.md` describe the 3.11 setup (enhancements, ports, side effect on other scripts, 3.10
      dropped, Live III only) and no salt
- [x] `docs/lua-api/README.md` is updated (the note at its top is removed): no "Akai does not document it", no checksum,
      reload instead of "only at start", ports for `OnLoad`. `reference.md` is **not** regenerated for 3.11
      (`mpc.filesystem` is new there): it needs the names of 3.11 and goes to the ROADMAP follow-ups
- [x] no hit for `salt`, `MPC_SALT` or `find_salt` outside the archived specs and ADRs. Places that touched it:
      `src/cli.ts` (`--salt-file`, help texts), `src/deploy.ts` (comment, text for a silent script), `src/script.ts`,
      `src/mpc/mpcmate.ini.in`, `test/script.test.ts`, `test/deploy.test.ts`, `test/lua-api.test.ts`, README, `docs/usage.md`,
      `docs/script.md`, `docs/research.md`, `docs/lua-api/README.md`, `GLOSSARY.md`, `CONTRIBUTING.md`, ADR 0009 and the ADR
      index, `.gitignore`, ROADMAP (032 and the 3.11 follow-ups)

## Outcome

Built and tried on the MPC Live III, firmware 3.11.0.12 (2026-12-20), manual test of [manual-test.md](manual-test.md):

- **Reload works from a command.** The journal shows `answer … reloading`, `script unloaded`, `script 3 ready <id>` within the
  same second, the app keeps its process (same invocation id), and `ping` answers afterwards. `deploy` of a changed
  script reloads it and confirms the identifier of the new text; a copy of the open project after a reload is read as
  before and the user saw the project, the notes and the unsaved state unchanged (Test 2).
- **The guard holds.** `reload` and `deploy` are refused with the reason while a clip plays and while Preferences is open (a
  dialog); the files stay copied (Test 4).
- **Other scripts go with it** (Test 5): a second unsigned script was unloaded and loaded by the same reload; the tool says so.
- **A script of protocol 3 from before** (without the command) answers `refused outdated`; the tool says what to do
  once (Test 6.4). **Not installed** and **first install** give the texts of D4/D5 without waiting (Tests 6.5, 7).
  **Unverified Controller Scripts off:** after 10 s `does not answer` with the switch named (Test 6.1).
- **Not tried on the device:** Test 6.2 (Enable Enhancements off) and 6.3 (wrong ports) go through the same
  "does not answer" path as 6.1 and name their causes in its text; the silent-script text of `deploy --restart` is tested
  with a fake only. A failing `SetUserSetting` (D3, failed first or second write) is tested only against the made-up MPC.
- **Deviations from the design:** the `BUILD_ID` line may carry a comment (the build matches the start of the line). `deploy`
  exits 0 when the files are copied but the reload was refused or not possible; `reload` exits 1. The reload path of
  `deploy` against a fake journal is covered by the channel tests (`sendReload`) and not by `deploy.test.ts`.
- **Left out:** the regeneration of `reference.md` with the names of 3.11 (`api.json` comes from the 3.10 binary);
  ROADMAP follow-up.
- **More deviations (review):** the texts of D4/D5/D6/D8 stand in `deploy.ts` and `cli.ts`, not in `messages.ts`; `deploy`
  prints `Copied <name> to the MPC.` and not the file names of the example. `deploy` exits 1 when the reload failed
  (`no ready`, `reload failed`, no answer) because the script may be gone then; exit 0 for a busy MPC, a first install and
  a script that is not running, where the files are in place and nothing is lost. The BUILD_ID line is replaced byte for
  byte (latin1), so a source that is no UTF-8 is not changed.
- **Time of a reload:** about 1 s from command to `ready`; with the 10 s wait for an answer a missing script costs about 13 s in `deploy`.
