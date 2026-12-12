# 026 Deploy and remove a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** 005 (Hello World proven on the device), 025
(build) · **Design:** –

## Goal

`mpc-bridge script deploy` copies a built, signed script (025) to the Live III and `mpc-bridge script remove` takes it
off again, so that the Lua paths 006–009 do not need hand copying. Split off from 005 on 2026-12-11: 005 only proves
that a signed script loads at all; this spec turns the hand steps of that proof into commands.

## Open questions

- Q1 What `deploy` takes as input: a built pair from 025 (`build/<name>.lua` + `.ini`), or a source it builds itself?
  Leaning on the built pair, so that `deploy` stays a transfer and 025 stays the only place that signs.
- Q2 The minimal script of 005 (prints one line with its version): shipped with the tool as a ready-made built pair, or
  only as a source that is built once? Settled with the design.
- Q3 Several scripts in `Devices/mpc-bridge/`, or one folder per script? 005 fixed one folder `mpc-bridge`; the shipped
  scripts of 006–009 may need more. Open until the first of them is designed.
- Q4 Where the salt is cached (D2) and how 025's `build` finds it: the same file, or `build` keeps `--salt-file` and
  `deploy` only reads the cache?

## Requirements

_Carried over from the first draft of 005 (settled with the user on 2026-12-11 as D1–D4, D6, D7 there); to be re-checked
in the grill phase of this spec, since it was written before the split._

**Decisions**

- **D1 Scope.** `mpc-bridge script deploy` and `mpc-bridge script remove`, plus the salt handling of D2. — _because_ a
  refused script is skipped silently, so a script that cannot be removed with one command is a trap; the journal line of
  the minimal script is the only proof that a deployed script loaded.
- **D2 Salt from process memory, cached locally, verified.** The build key is the `sha256sum` of `/usr/bin/MPC`,
  computed on the device. For a build without a cached salt, the salt is read from the **running MPC's process memory**:
  read Akai's shipped reference scripts on the device (every `.ini`/`.lua` pair under `/usr/share/Akai` with a
  `checksum=`; if there is none, or MPC is not running, stop before anything else), read the writable and heap regions
  of `/proc/<pid-of-MPC>/mem`, and accept the one 36-char ASCII window that reproduces the `checksum=` of every
  reference pair. The device step is strictly read-only: no file is written on the device and data is streamed out
  hex-encoded; the 134 MB binary is never copied off, only the small reference scripts and the ~14 MB of memory regions.
  The salt is cached in the user's config folder (`~/.config/mpc-bridge/`, mode 0600) under the build key; a cached salt
  that no longer reproduces the Akai checksum is read anew. No matching window: error
  `salt not found for this MPC build`, nothing cached. The salt is never in the repo, a commit, the output or an error
  message (ADR 0005). — _because_ the salt is no longer at a static offset on 3.10.1.x (proven in 005, Q6), the running
  process is the one place it is always present in clear text, and a check against Akai's own scripts needs no offset
  table and no XOR key. The method is the one of `../005-script-signing/tools/find_salt.py`.
- **D3 No restart without asking.** `deploy` and `remove` copy or delete the files and say that the MPC app must restart
  to load them, which closes the open project. Only with `--restart` they run `systemctl restart acvs`; a failing
  restart is an error of its own. — _because_ a restart loses unsaved work on the MPC, and the bridge cannot see whether
  there is any.
- **D4 001 is not a precondition.** At home the open SSH of developer mode is the accepted state (README); 001 matters
  before travelling with developer mode on. — _because_ 026 adds no new network access, only uses the existing one.
- **D5 Place and repeats.** The script goes to `/nvme/MPC Documents/Devices/mpc-bridge/` (the internal drive of the Live
  III; scripts elsewhere are not read). `deploy` creates the folders it needs and overwrites an installed version;
  `remove` deletes only `Devices/mpc-bridge/` and says so when it was not there. — _because_ the folder does not exist
  on a fresh unit, and repeating a command must be safe.
- **D6 After a firmware update** the salt may change, and an installed script would then be skipped silently: the README
  says to run `deploy` again after an update; the new build key makes it read the salt anew.

**Non-goals**

- Building or signing (025), proving that a signed script loads (005).
- A controller (MIDI ports), messages from the laptop (007), project or exporter calls (006), native libraries.
- Scripts on SD or USB drives (not read by the MPC).
- Other MPC models; touching other folders in `Devices`.
- Detecting a firmware update by itself (D6).

## Acceptance criteria

- [ ] D1: after `deploy --restart`, `journalctl -u acvs --since <restart>` shows the minimal script's line with its
      version; after `remove --restart` the folder is gone and the line does not appear since that restart.
- [ ] D2: with a fake memory dump holding a known test salt and a fake Akai script, the salt is found and verified; the
      test salt is in no output, no error and no file outside the config folder; a second `deploy` on the same build key
      does not re-read the device; no Akai reference script → error, nothing cached; no matching window → error, nothing
      cached (tests).
- [ ] D2 on the device: the salt is found for 3.10.1.12 from process memory and verified against an Akai script.
- [ ] D3: without `--restart` nothing restarts and the output says what a restart does; a failing restart is reported
      (tests).
- [ ] D5: `deploy` creates missing folders and overwrites; `remove` on a missing folder says so (tests).
- [ ] D6: README section on scripts, with the note on firmware updates.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.
