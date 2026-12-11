# 005 Sign and install a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** – (001 before travelling with developer
mode on, D4)

## Goal

Foundation for every Lua path (006, 007, 008, 009): a custom controller script runs on the Live III. Afterwards
`mpc-bridge` signs its own minimal script with the salt of the user's own MPC, copies it to the device, and removes it again; a
minimal script proves it ran by a line in the journal.

## Facts (research 2026-12-11, device read-only check)

Akai documents none of this; sources are the community notes in `../refs/mpc-controllers` (`docs/capabilities.md`,
`docs/findings/FINDINGS.md` §1, §10.1, §18, §35, `COMMUNITY.md` C5, C6, C9, C17), device-tested on Live III
3.10.0.49–3.10.1.12. The 3.10 release notes name only "scripted controller integration" for two Akai keyboards.

- Our unit runs **3.10.1.12** (the newest build the notes cover). Akai's own scripts: `/usr/share/Akai/SME0/Devices/Akai/`
  (`mpkMiniMkIV`, `mpkMiniPlusII`, `.ini` + `.lua`). `/nvme/MPC Documents/Devices` does not exist yet.
- User scripts: `<internal drive>/MPC Documents/Devices/<folder>/` with `.ini` and `.lua`; internal storage only.
- `checksum = sha256(lua bytes ‖ 36-char salt)`, over the `.lua` only. The salt sits XOR-obfuscated in `/usr/bin/MPC`
  at an offset that changes per build; it was the same value on 3.10.0.49–3.10.1.12. Akai's shipped scripts carry
  valid checksums, so a salt can be verified against them.
- `.ini`: first line `[info]`; `device`, `manufacturer`, `script`, `scriptVersion=1.0` (MAJOR.MINOR only), `checksum`,
  optional `input=`/`output=` (ALSA sequencer port names). A refused script is skipped **silently**.
- Scripts are read when the MPC app starts: `systemctl restart acvs`, which **closes the open project**. No reload.
- Without `input=`/`output=` the script's main chunk runs at every start, no controller needed.
- `print()` goes to `journalctl -u acvs`. `io`/`os` are nil; `mpc.project.Save` and `mpc.exporter.*` are listed in
  the API but untested (spec 006).
- Risks: a script can abort the app (project calls with a popup open); no boot block or safe mode reported. Removal:
  delete the files over SSH and restart (not device-tested).

## Open questions

**Device check D5, done 2026-12-11** (b and c; a still blocked, see below):

- (b) A folder `Devices/mpc-bridge-check/` with `check.lua`/`check.ini` and a deliberately wrong checksum: after
  `systemctl restart acvs`, the journal shows no trace of the script (no print line, no error). Confirmed silent.
- (c) The folder removed, `systemctl restart acvs` again: the app comes back active, only the usual boot noise
  (Sentry, an unreachable IPv6 address, a USB gadget setup message), nothing tied to the change.
- (a) not done: needs a correctly signed script, which needs the salt (see Open questions, Q6).

Settled with the user on 2026-12-11 (Q1–Q4, below as D1–D4). Open: Q5, the device check of the write steps
(D5), agreed step by step before it runs.

Open since the device check (2026-12-11):

- Q6 The salt. `sign_script.py` only has offsets for builds 3.10.0.23/3.10.0.49; ours is 3.10.1.12. The salt value
  is unchanged since 3.10.0.49 (FINDINGS 30, COMMUNITY C9), but even the community's own research did not locate
  the new offset for 3.10.1.8 ("not located") and deliberately withholds it (`docs/findings/README.md`). Two
  home-grown scans of our binary (plain printable-run heuristic, then one adapted from the already-published,
  device-tested `saltscan.py` algorithm for a different Akai secret) found 110-113809 candidates, none verified
  against Akai's own shipped-script checksum. An official old firmware file (3.10.0.49) was not found on Akai's
  current (JS-rendered) download pages; the user declined a firmware downgrade to 3.9.x, which would avoid
  signing entirely (device-script loader is unsigned on 3.9.1, FINDINGS §8) but loses 3.10 features. A cached
  `/data/az01-update.img` on the device postdates the running binary (pending/newer, not an old build) and would
  not carry a known offset either. Two other community repos with their own `sign_script.py`
  (`refs/mpc-launchpad-pro-mk3`) add an `MPC_SALT` env-var escape hatch and a `verify_salt.py`, but both still only
  cover 3.10.0.49/3.10.1.8 from the maintainer's own locally-extracted "kit dir", not a downloadable source. No
  already-extracted salt value was found anywhere in `refs/` either (one test fixture uses an obvious fake
  placeholder). **Blocked** until an old firmware file, a published offset for 3.10.1.x, or a working scan turns
  up; D2 (the device finds and caches the salt itself) is not yet proven possible. Options going forward: ask in
  the `mpc-controllers` community (an issue, or the MPC forum) whether a newer offset has surfaced since
  2026-11-05; keep 005 parked and work on something else meanwhile; reconsider a firmware downgrade (declined
  2026-12-11, loses 3.10 features).

## Requirements

- **D1 Scope.** Signing, `mpc-bridge script deploy` and `mpc-bridge script remove`, and one minimal script shipped
  with the tool: no `input=`/`output=` (runs without a controller), prints one line with its version to the journal
  when the MPC app starts. — _because_ a refused script is skipped silently, so a script that cannot be removed with
  one command is a trap; the journal line is the only proof it loaded.
- **D2 Salt cached locally, verified.** The build key is the `sha256sum` of `/usr/bin/MPC`, computed on the device.
  For a build without a cached salt, deploy first reads one Akai script shipped on the device (the first `.ini`/`.lua`
  pair in `/usr/share/Akai/SME0/Devices/Akai/` that has a `checksum=`); if there is none, it stops before transferring
  anything. Then it copies `/usr/bin/MPC` (134 MB on 3.10.1.12) into a temporary folder outside the repo, finds the
  salt, and accepts it only if it reproduces that script's checksum. The copy is deleted in every case, also on an
  error or an interrupted transfer. The salt is cached in the user's config folder (`~/.config/mpc-bridge/`, mode 0600) under the build key; a cached salt that no longer reproduces the Akai checksum is read anew. No salt found:
  error `salt not found for this MPC build`, nothing cached. The salt is never in the repo, a commit, the output or an
  error message (ADR 0005). — _because_ the salt's offset changes per build, and a check against Akai's own script
  needs no table of offsets.
- **D3 No restart without asking.** `deploy` and `remove` copy or delete the files and say that the MPC app must
  restart to load them, which closes the open project. Only with `--restart` they run `systemctl restart acvs`; a
  failing restart is an error of its own.
  — _because_ a restart loses unsaved work on the MPC, and the bridge cannot see whether there is any.
- **D4 001 is not a precondition.** At home the open SSH of developer mode is the accepted state (README); 001 matters
  before travelling with developer mode on. — _because_ 005 adds no new network access, only uses the existing one.
- **D6 Place and repeats.** The script goes to `/nvme/MPC Documents/Devices/mpc-bridge/` (the internal drive of
  the Live III; scripts elsewhere are not read). `deploy` creates the folders it needs and overwrites an installed
  version; `remove` deletes only `Devices/mpc-bridge/` and says so when it was not there. — _because_ the folder does
  not exist on a fresh unit, and repeating a command must be safe.
- **D7 After a firmware update** the salt may change, and an installed script would then be skipped silently: the
  README says to run `deploy` again after an update; the new build key makes it read the salt anew.
- **D5 Device check before the design** (Q5): with a hand-signed copy of the minimal script, check on our 3.10.1.12
  that (a) it loads and logs after a restart, (b) a wrong checksum is skipped silently, (c) removing the folder and
  restarting brings the app back cleanly. Every write command agreed with the user before it runs.

**Non-goals**

- A controller (MIDI ports), messages from the laptop (007), project or exporter calls (006), native libraries.
- Scripts on SD or USB drives (not read by the MPC).
- Signing scripts other than the shipped one, several scripts, other MPC models; touching other folders in `Devices`.
- Detecting a firmware update by itself (D7).

## Solution ideas

_Input for the design, not binding._

- [ ] Read the salt from the user's own MPC (local only, **never publish or commit**, ADR 0005)
- [ ] `checksum = sha256(lua ‖ salt)`, correct `.ini` (`[info]` first line, `scriptVersion=1.0`) — see `../refs/mpc-controllers/docs/capabilities.md`
- [ ] Location: `<user root>/MPC Documents/Devices`, restart needed
- [ ] Minimal script that `print`s in its main chunk (no controller, so `OnLoad` never fires), `journalctl -u acvs`
- [ ] Deploy command in the CLI (`mpc-bridge script deploy`)
- [ ] Finding the salt without an offset table: slide over the binary, XOR-decode 36 bytes with the known key, keep
      candidates that look like the salt's character set, test each against the Akai script's checksum

## Acceptance criteria

Before approval of these requirements: the device check D5 is done and its result is under Facts, with the date.

- [ ] D1: after `deploy --restart`, `journalctl -u acvs --since <restart>` shows the minimal script's line with its
      version; after `remove --restart` the folder is gone and the line does not appear since that restart.
- [ ] D2: with a fake binary holding a known test salt and a fake Akai script, the salt is found and verified; the
      test salt is in no output, no error and no file outside the config folder; a second deploy on the same build
      key does not transfer the binary; no Akai script → error before the transfer; no matching salt → error, nothing
      cached; an interrupted transfer leaves no copy behind (tests).
- [ ] D2 on the device: the salt is found for 3.10.1.12.
- [ ] D3: without `--restart` nothing restarts and the output says what a restart does; a failing restart is
      reported (tests).
- [ ] D6: deploy creates missing folders and overwrites; remove on a missing folder says so (tests).
- [ ] D7: README section on scripts, with the note on firmware updates.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Solution ideas

_Input for the design, not binding._

- [ ] Read the salt from the user's own MPC (local only, **never publish or commit**, ADR 0005)
- [ ] `checksum = sha256(lua ‖ salt)`, correct `.ini` (`[info]` first line, `scriptVersion=1.0`) — see `../refs/mpc-controllers/docs/capabilities.md`
- [ ] Location: `<user root>/MPC Documents/Devices`, restart needed
- [ ] Minimal script that `print`s in its main chunk (no controller, so `OnLoad` never fires), `journalctl -u acvs`
- [ ] Deploy command in the CLI (`mpc-bridge script deploy`)
- [ ] Finding the salt without an offset table: slide over the binary, XOR-decode 36 bytes with the known key, keep
      candidates that look like the salt's character set, test each against the Akai script's checksum

## Acceptance criteria

- [ ] D1: after `deploy --restart`, the journal shows the minimal script's line with its version; after
      `remove --restart` the folder is gone and the line no longer appears.
- [ ] D2: the salt is found for 3.10.1.12 and verified against an Akai script; it appears in no file of the repo,
      no output and no error (test with a fake binary); a second deploy on the same build does not read the binary.
- [ ] D3: without `--restart` nothing restarts and the output says what a restart does.
- [ ] D5: device check done and recorded before the design.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.
