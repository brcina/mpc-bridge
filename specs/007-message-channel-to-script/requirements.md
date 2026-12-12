# 007 Message channel laptop → Lua script

**Area:** both · **Version:** v2 · **Depends on:** 005

## Goal

A script only receives MIDI from its own `input=` port. Commands from the laptop (export, write notes) need a way
there, and a reply back.

First command, from the outcome of [006](../006-probe-exporter-save/requirements.md) (recommendation there): save a copy
of the open project with `mpc.project.Save(filepath)` and report when it is done, so that the assistant reads the current
state without the user saving. A tried script to start from: [`tools/save`](../006-probe-exporter-save/tools/save/).

## Facts (2026-12-12, firmware 3.10.1.12, read only)

**MIDI needs a helper program of our own.** A script gets MIDI only from the port in its `input=` line, and a keyboard on
a DIN socket never reached it (006). To send from the laptop, the MPC would need a virtual port, and nothing on it makes
one: `aseqsend` and `aconnect` are missing (only `amidi`, `aplaymidi`, `arecordmidi` are there), and the kernel is built
without `snd-virmidi`. SysEx would also lose messages with certain bytes (`docs/lua-api/README.md`, "Traps").

**A file may be enough.** `io` and `os` are nil in a script, but `loadfile` belongs to the basic functions of Lua, like
`print` and `pcall`, which work. It is in the program file, and nothing was found that takes it away from scripts. With
it, a script could look once a second for a command file that the laptop writes over SSH. **Not proven:** no script has
called it yet. The way back exists: `print` goes to the journal, and the saved copy is a file.

**Room for the copy.** `/tmp` lies in memory (3.9 GB, empty; 5.8 GB of memory available with the app running) and is
emptied by a restart of the MPC. The sample folders of the largest projects on the device have 470 MB, most have under
100 MB. `list` and the project search look only into `Projects/` on the drives (003/D4), so a copy in `/tmp` would not
show up there.

## Research question

Can a script on the Live III read a file that the laptop has just written, again and again, without a MIDI device?

- **Yes** is: the script logs the content of a command file written over SSH while the app runs, and of a second one
  written over the first, without a restart of the app in between.
- **No** is: `loadfile` is nil, returns an error for a file that exists, or keeps giving the first content. Then the helper
  program with a virtual MIDI port (below) is next.

In the same session, since every installation costs a restart: the open questions on `Save` below.

## Open questions

For the device:

- Does `Save` accept a path in `/tmp`?
- Does saving a copy work for a project that was never saved? There it would help most, since it has no AutoSave.
- How long does it take for a large project?
- Do samples of another project stay behind when the same path is used again? Does not matter if the laptop empties the
  folder first.

For the user:

- When may the assistant save a copy: on its own when it needs the state, or only when the user asks for it?
- Is 026 (install and remove with a command) built before 007? The script of 007 stays installed, unlike the probes.

Settled by 006: never on a schedule, not while the MPC plays or records, not while a dialog is open.

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] First choice, if the research says yes: command file in `/tmp`, read with `loadfile` in text mode and an empty
      environment, so that it can hold data but call nothing; each command has an id, so that it runs once
- [ ] Otherwise: small helper on the MPC that opens a virtual ALSA sequencer port ("mpc-bridge"); started over SSH
      (aarch64, statically built, or via `package.loadlib` from the script)
- [ ] With the helper: protocol SysEx with command + data, reply via `SendMIDISysex` (`SetHandleSysex(true)`)
- [ ] Ping/pong test

## Acceptance criteria

- `mpc-bridge ping` reaches the script and gets a reply.
