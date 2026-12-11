# 005 Sign and install a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** – (001 before travelling with developer
mode on, D4)

## Goal

Foundation for every Lua path (006, 007, 008, 009): a custom controller script runs on the Live III. Afterwards
`mpc-bridge` signs a script with the salt of the user's own MPC, copies it to the device, and removes it again; a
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

Settled with the user on 2026-12-11 (Q1–Q4, below as D1–D4). Open: Q5, the device check of the write steps
(D5), agreed step by step before it runs.

## Requirements

- **D1 Scope.** Signing, `mpc-bridge script deploy` and `mpc-bridge script remove`, and one minimal script shipped
  with the tool: no `input=`/`output=` (runs without a controller), prints one line with its version to the journal
  when the MPC app starts. — _because_ a refused script is skipped silently, so a script that cannot be removed with
  one command is a trap; the journal line is the only proof it loaded.
- **D2 Salt cached locally, verified.** The first deploy on a build reads `/usr/bin/MPC` (134 MB on 3.10.1.12) from the
  device, finds the salt, and accepts it only if it reproduces the checksum of an Akai script shipped on the device
  (`/usr/share/Akai/SME0/Devices/Akai/*.ini`). It is cached in the user's config folder
  (`~/.config/mpc-bridge/`, mode 0600), keyed by the MPC build; the binary copy is deleted after use. A different
  build reads it anew. Never in the repo, a commit, the output or an error message (ADR 0005). — _because_ the salt's
  offset changes per build, and a check against Akai's own script needs no table of offsets.
- **D3 No restart without asking.** `deploy` and `remove` copy or delete the files and say that the MPC app must
  restart to load them, which closes the open project. Only with `--restart` they run `systemctl restart acvs`.
  — _because_ a restart loses unsaved work on the MPC, and the bridge cannot see whether there is any.
- **D4 001 is not a precondition.** At home the open SSH of developer mode is the accepted state (README); 001 matters
  before travelling with developer mode on. — _because_ 005 adds no new network access, only uses the existing one.
- **D5 Device check before the design** (Q5): with a hand-signed copy of the minimal script, check on our 3.10.1.12
  that (a) it loads and logs after a restart, (b) a wrong checksum is skipped silently, (c) removing the folder and
  restarting brings the app back cleanly. Every write command agreed with the user before it runs.

**Non-goals**

- A controller (MIDI ports), messages from the laptop (007), project or exporter calls (006), native libraries.
- Scripts on SD or USB drives (not read by the MPC).

## Solution ideas

_Input for the design, not binding._

- [ ] Read the salt from the user's own MPC (local only, **never publish or commit**, ADR 0005)
- [ ] `checksum = sha256(lua ‖ salt)`, correct `.ini` (`[info]` first line, `scriptVersion=1.0`) — see `../refs/mpc-controllers/docs/capabilities.md`
- [ ] Location: `<user root>/MPC Documents/Devices`, restart needed
- [ ] Minimal script that `print`s in its main chunk (no controller, so `OnLoad` never fires), `journalctl -u acvs`
- [ ] Deploy command in the CLI (`mpc-bridge script deploy`)
- [ ] Finding the salt without an offset table: slide over the binary, XOR-decode 36 bytes with the known key, keep
      candidates that look like the salt's character set, test each against the Akai script's checksum
- [ ] The build key: the version string in the binary (`3.10.1.12`) or a hash of `/usr/bin/MPC` (`sha256sum` exists on
      the device), read without transferring the binary

## Acceptance criteria

- [ ] D1: after `deploy --restart`, the journal shows the minimal script's line with its version; after
      `remove --restart` the folder is gone and the line no longer appears.
- [ ] D2: the salt is found for 3.10.1.12 and verified against an Akai script; it appears in no file of the repo,
      no output and no error (test with a fake binary); a second deploy on the same build does not read the binary.
- [ ] D3: without `--restart` nothing restarts and the output says what a restart does.
- [ ] D5: device check done and recorded before the design.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.
