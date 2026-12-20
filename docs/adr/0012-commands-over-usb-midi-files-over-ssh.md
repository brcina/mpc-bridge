# 0012 Commands over USB MIDI, files over SSH

**Status:** Accepted · **Date:** 2026-12-20 · **Spec:** 035

## Context

Commands went to the script as a file over SSH; it looked once a second and answered in the journal, read over SSH
again. A command took one to two seconds. Spec 039 measured SysEx over the USB cable: about 30 ms, also while the MPC
plays. SSH remains the only way to move files.

## Decision

- Requests and answers go over USB MIDI as SysEx (manufacturer id `7D`), protocol 4. Request text is a percent-encoded
  Lua table (at most 16384 bytes); an answer comes in parts of at most 4000 bytes.
- SSH only moves files: reading the `.xpj`, fetching the copy, sample headers, deploy, remove, restart. One shared
  connection (`ControlMaster`/`ControlPersist`); every call has a time limit.
- Linux only, no new dependency: the port is the first `/proc/asound/card*/midi0` of an `MPC`, opened as `/dev/snd/midiC*D0`.
  A lock by owner check and in-process turn-taking keep one command at a time.
- Without the cable there are no commands. The shell channel, the command file and the journal as an answer channel are removed.
- A write names the track by name; the script finds the column and refuses with a reason. `bars` become `beats`.
- Five time limits are configuration keys: `answerSeconds`, `saveSeconds`, `reloadSeconds`, `sshSeconds`, `sshKeepSeconds`.

## Consequences

- Commands take well under a second; a write needs no copy first.
- macOS and Windows can read saved projects only, until another way to reach the port exists.
- The owner check reads `/proc/asound` of the kernel of this computer, not of the MPC; its format is based on ALSA and was tried on one laptop only.
- Two MPCs on one computer are not supported.
- A copy has an unknown length to the tool (the script cannot read it), so notes after its end are not heard.
