# 032 Read the signing salt from the MPC with a command

**Area:** both (read only on the device) · **Version:** v2 · **Depends on:** 005 (the method), 025 (build) ·
**Design:** –

## Goal

After a firmware update our scripts can be signed again without hand work. Today the salt is read with
[`find_salt.py`](../005-script-signing/tools/find_salt.py) from 005 and put into `~/.config/mpc-bridge/salt` by hand.
Split off from [026](../026-script-deploy/requirements.md) on 2026-12-12 (user), so that copying and removing a script can
be built first. Needed at the latest when a firmware changes the salt.

## Open questions

- A command of its own (`mpc-bridge script salt`), or does `build` read the salt when it is missing?
- Where the salt is cached and how `build` finds it: today one file, below one per build key.
- How does the user notice that the salt no longer fits? The MPC skips the script without a message.

## Requirements

_Carried over from the draft of 026 (D2 there, settled with the user on 2026-12-11); to be re-checked in the grill phase._

**Decisions**

- **D1 Salt from process memory, cached locally, verified.** The build key is the `sha256sum` of `/usr/bin/MPC`,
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

## Acceptance criteria

- [ ] D1: with a fake memory dump holding a known test salt and a fake Akai script, the salt is found and verified; the
      test salt is in no output, no error and no file outside the config folder; a second run on the same build key
      does not re-read the device; no Akai reference script → error, nothing cached; no matching window → error, nothing
      cached (tests).
- [ ] D1 on the device: the salt is found for 3.10.1.12 from process memory and verified against an Akai script.
