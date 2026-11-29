# 007 Message channel laptop → Lua script

**Area:** both · **Version:** v2 · **Depends on:** 005

## Goal

A script only receives MIDI from its own `input=` port. Commands from the laptop (export, write notes) need a way
there, and a reply back.

## Open questions

- …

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
