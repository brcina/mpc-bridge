# 005 Hello World: a signed Lua script runs on the MPC

**Area:** device (MPC restart needed) · **Version:** v2 · **Depends on:** – (001 before travelling with developer
mode on, D3) · **Design:** –

## Goal

Foundation for every Lua path (006, 007, 008, 009): proof that a custom script, signed with the salt of the user's own
MPC, loads and runs on the Live III. A minimal script prints one line to the journal; if that line appears after a
restart, the whole chain (salt, checksum, `.ini`, location, loader) works. Nothing is built into the CLI for this:
the steps are done by hand, so the question is answered before any tool is written. The tools follow in
[025](../025-script-build/requirements.md) (build and sign) and [026](../026-script-deploy/requirements.md) (deploy
and remove). Split on 2026-12-11; the first draft of this spec covered all three.

## Facts (research 2026-12-11, device read-only check)

Akai documents none of this; sources are the community notes in `../refs/mpc-controllers` (`docs/capabilities.md`,
`docs/findings/FINDINGS.md` §1, §10.1, §18, §35, `COMMUNITY.md` C5, C6, C9, C17), device-tested on Live III
3.10.0.49–3.10.1.12. The 3.10 release notes name only "scripted controller integration" for two Akai keyboards.

- The unit under test runs **3.10.1.12** (the newest build the notes cover). Akai's own scripts: `/usr/share/Akai/SME0/Devices/Akai/`
  (`mpkMiniMkIV`, `mpkMiniPlusII`, `.ini` + `.lua`). `/nvme/MPC Documents/Devices` does not exist yet.
- User scripts: `<internal drive>/MPC Documents/Devices/<folder>/` with `.ini` and `.lua`; internal storage only.
- `checksum = sha256(lua bytes ‖ 36-char salt)`, over the `.lua` only. The salt is the same value on 3.10.0.49–3.10.1.12
  (FINDINGS 30, COMMUNITY C9). On 3.10.0.x it sat XOR-obfuscated at a fixed offset in `/usr/bin/MPC`, but on 3.10.1.12
  it is **not** stored as a plain static region there: a full XOR scan of its binary over all eight key phases found no
  36-char window reproducing an Akai checksum (the community's "not located", confirmed here on 2026-12-11). It is,
  however, present as a plain string in the **running MPC's process memory**. Akai's shipped scripts carry valid
  checksums, so any salt candidate can be verified against them.
- `.ini`: first line `[info]`; `device`, `manufacturer`, `script`, `scriptVersion=1.0` (MAJOR.MINOR only), `checksum`,
  optional `input=`/`output=` (ALSA sequencer port names). A refused script is skipped **silently**.
- Scripts are read when the MPC app starts: `systemctl restart acvs`, which **closes the open project**. No reload.
- Without `input=`/`output=` the script's main chunk runs at every start, no controller needed. The loader calls
  `<script name>.OnLoad` anyway (device check (a) below).
- `print()` goes to `journalctl -u acvs`. `io`/`os` are nil; `mpc.project.Save` and `mpc.exporter.*` are listed in
  the API but untested (spec 006).
- Risks: a script can abort the app (project calls with a popup open); no boot block or safe mode reported. Removal:
  delete the files over SSH and restart.

## Open questions

**Device check, done 2026-12-11** (a, b and c):

- (b) A folder `Devices/mpc-bridge-check/` with `check.lua`/`check.ini` and a deliberately wrong checksum: after
  `systemctl restart acvs`, the journal shows no trace of the script (no print line, no error). Confirmed silent.
- (c) The folder removed, `systemctl restart acvs` again: the app comes back active, only the usual boot noise
  (Sentry, an unreachable IPv6 address, a USB gadget setup message), nothing tied to the change.
- (a) **Passed 2026-12-11.** The minimal script [`tools/hello/hello.lua`](tools/hello/hello.lua) with its template
  `hello.ini.in`, built with `mpc-bridge script build` ([025](../025-script-build/requirements.md)) and copied to
  `/nvme/MPC Documents/Devices/mpc-bridge/`: after `systemctl restart acvs` the journal shows
  `[mpc-bridge] hello world, script version 1` three seconds later. The checksum of that build was
  `55b57a13fd1c87df5ff263e5e8cb38e35f4caa6d88f9dade25a0e3c4c77a244d`. The file on the device equalled the build
  (SHA-256 compared). An earlier, minified build of the same script loaded as well (19:59).
- (c) repeated for the valid script **(passed 2026-12-11)**: folder deleted, `systemctl restart acvs`, the app is
  active again and the journal has no trace of the script.
- **Found in (a):** the loader calls `<script name>.OnLoad` even for a script without `input=`/`output=`. It creates
  the global table named like the script file itself (Akai's `mpkMiniMkIV.lua` declares none; its comment: "Device name
  must match filename") and expects the function in it. Without `function hello.OnLoad()` the journal shows
  `lua call failed: hello.OnLoad : Error: attempt to call a nil value`: harmless, the main chunk still ran. A global
  `function OnLoad()` does **not** satisfy it. With `function hello.OnLoad() end` the message is gone.

- Q1 The salt: **resolved 2026-12-11.** The static approaches are dead: `sign_script.py`'s offsets cover only
  3.10.0.23/3.10.0.49, the community never located the 3.10.1.x offset ("not located", deliberately withheld), and
  two home-grown binary scans (printable-run heuristic, then the `saltscan.py` algorithm) plus a full XOR scan over
  all eight phases of the 3.10.1.12 binary found no window reproducing an Akai checksum. An old firmware file was not
  obtainable (JS-rendered Akai pages; the user declined a 3.9.x downgrade), and `/data/az01-update.img` postdates the
  running build. The salt is nonetheless unchanged since 3.10.0.49 (FINDINGS 30, COMMUNITY C9: a 3.10.0.49-salted
  script runs on a Force on 3.10.1.12), so it exists on the device, just not as a static region. **Solution:** read
  it from the **running MPC's process memory**, where it lives as a plain Lua string; the check
  sha256(lua ‖ salt) against Akai's own `checksum=` pins the exact value with no offset table and no XOR key. Proven
  on the 3.10.1.12 unit: verified against both Akai pairs (`mpkMiniMkIV`, `mpkMiniPlusII`). Tool:
  [`tools/find_salt.py`](tools/README.md), strictly read-only on the device.

## Requirements

**Decisions**

- **D1 Scope: prove the chain, build no tool.** One minimal script (no `input=`/`output=`, so it runs without a
  controller) that prints one line with its version in its main chunk, signed and copied by hand, loaded by a restart
  of the MPC app. — _because_ the open question for 006–009 is whether a signed script runs on 3.10.1.12 at all; a
  CLI around an unproven chain would be built on a guess.
- **D2 The salt comes from `tools/find_salt.py`.** It reads the salt from the running MPC's process memory and checks
  it against Akai's shipped scripts (Q1). It writes the salt only to a local file in the user's config folder (mode
  0600), never to the repo, a commit, the output or an error message (ADR 0005). The tool stays in this folder as the
  record of how the salt was found; 026 turns the method into a CLI command. — _because_ it is firmware-independent
  and self-verifying, which a table of offsets is not.
- **D3 001 is not a precondition.** At home the open SSH of developer mode is the accepted state (README); 001 matters
  before travelling with developer mode on. — _because_ 005 adds no new network access, only uses the existing one.
- **D4 Device check, step by step.** On the 3.10.1.12 unit, with a minimal script signed by `script build` (025): (a) it loads and logs after a
  restart, (b) a wrong checksum is skipped silently (done), (c) removing the folder and restarting brings the app back
  cleanly (done for both the wrong-checksum and the valid folder). Every write command (copy, delete,
  restart) is agreed with the user before it runs, and the user saves the open project first. — _because_ a restart
  closes the open project and a script may abort the app.
- **D5 The result is recorded.** The outcome of (a) goes into Facts with the date, together with the minimal script
  and the `.ini` that worked (the checksum may be recorded, the salt never). 025 and 026 start from that
  `.ini`. — _because_ the `.ini` rules are silent-refusal traps (COMMUNITY C5), and a working example is the best guard.

**Non-goals**

- A CLI command: building and signing is [025](../025-script-build/requirements.md), copy and removal with a restart
  is [026](../026-script-deploy/requirements.md), the salt cache per build key is part of 026.
- A controller (MIDI ports), messages from the laptop (007), project or exporter calls (006), native libraries.
- Scripts on SD or USB drives (not read by the MPC).
- Other MPC models; touching other folders in `Devices`.

## Acceptance criteria

- [x] D2: `find_salt.py` finds the salt on 3.10.1.12 and verifies it against both Akai pairs (done 2026-12-11).
- [x] D4 (a): after `systemctl restart acvs`, `journalctl -u acvs --since <restart>` shows the minimal script's line
      with its version.
- [x] D4 (b): a wrong checksum leaves no trace in the journal (done 2026-12-11).
- [x] D4 (c): after deleting the folder and restarting, the app is back and the line does not appear since that
      restart.
- [x] D5: the working minimal script and `.ini` are in the spec folder, the result is under Facts with the date.

## Outcome

A signed script runs on the Live III with firmware 3.10.1.12, and removing it leaves no trace. The whole chain is
proven: the salt read from the running app (`tools/find_salt.py`), `sha256(lua ‖ salt)`, the `.ini` rules, the place
`/nvme/MPC Documents/Devices/<folder>/`, the loader. Both a minified and an unminified build loaded; a wrong
checksum is skipped silently; deleting the folder and restarting is clean.

**For 006 to 009 and 026:** a device script that is a plain `.lua` needs `function <name>.OnLoad() end` (the table is
created by the loader), else the journal shows a harmless error at every start. Nothing was shown about aborts by a
faulty script, `print` inside callbacks or the 36-character salt on other firmware (the method does not depend on an
offset, but it was only run on 3.10.1.12).
