# 007 Message channel laptop → Lua script

**Area:** both · **Version:** v2 · **Depends on:** 005

## Goal

A script only receives MIDI from its own `input=` port. Commands from the laptop (export, write notes) need a way
there, and a reply back.

First command, from the outcome of [006](../006-probe-exporter-save/requirements.md) (recommendation there): save a copy
of the open project with `mpc.project.Save(filepath)` and report when it is done, so that the assistant reads the current
state without the user saving. A tried script to start from: [`tools/save`](../006-probe-exporter-save/tools/save/).

## Open questions

- Where does the copy live, so that it does not get in the way among the projects? Do samples of another project stay
  behind when the same path is used again?
- Does saving a copy work for a project that was never saved? There it would help most, since it has no AutoSave.
- How long does it take for a large project?

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Check on the MPC: `cat /proc/asound/seq/clients`; are `amidi`, `aseqsend`, `aconnect` available?
- [ ] Small helper on the MPC that opens a virtual ALSA sequencer port ("mpc-bridge"); started over SSH
      (aarch64, statically built, or via `package.loadlib` from the script)
- [ ] Protocol: SysEx with command + data, reply via `SendMIDISysex` (`SetHandleSysex(true)`)
- [ ] Ping/pong test

## Acceptance criteria

- `mpc-bridge ping` reaches the script and gets a reply.
