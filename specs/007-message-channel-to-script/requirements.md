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

**What can be measured on the MPC** (seen with the app running, real-time kernel `6.18.44-rt6`, 8 cores). The sound is made
in threads of its own (`Audio Processin…`, `AudioWorker0` to `3`) with real-time priority 20; the main thread and the
thread called `scripting` have normal priority. So a script competes with the screen rather than with the sound, unless
both wait for the same lock. The sound card works in blocks of 128 frames (2.9 ms) and holds 384 for playback (8.7 ms).
`/proc/asound/card0/pcm0p/sub0/status` shows `trigger_time`, the start of the stream, and `hw_ptr`, which counts on.
A stream that had to be restarted after a dropout gets a new `trigger_time` (concluded from how ALSA works, not yet
seen on the device). `/proc/<pid>/task/` gives the processor time of each thread.

## Research question

Can a script on the Live III read a file that the laptop has just written, again and again, without a MIDI device?

- **Yes** is: the script logs the content of a command file written over SSH while the app runs, and of a second one
  written over the first, without a restart of the app in between.
- **No** is: `loadfile` is nil, returns an error for a file that exists, or keeps giving the first content. Then the helper
  program with a virtual MIDI port (below) is next.

### Load test

**Moved to the end of the build, as part of the manual test** (user, 2026-12-12: two hours are too much before anything
is built, and the signs are good). Without it 007 is not Done. Scripts for it: `measure.sh` and `send.sh` on the branch
`research/007-command-file`; they move to `tools/` when the research ends.

The second question: does looking for a command every second disturb the device? Measured like other real-time systems:
the same situation without and with the change, the worst case instead of the average, more load than planned, and a
long run at the end.

| Run | What runs                                                              | Length |
| --- | ---------------------------------------------------------------------- | ------ |
| 1   | Without the script: a demanding project plays                          | 10 min |
| 2   | With the script, one look per second: the same project plays           | 10 min |
| 3   | With the script, ten looks per second: the same project plays          | 10 min |
| 4   | With the script, one look per second: the user works as they always do | 1 h    |

Passed when all of this holds:

- no restart of the audio stream in runs 2 to 4, and the user hears no dropout;
- the processor time of the audio threads in run 2 is not higher than in run 1 by more than one percentage point of a core;
- the main thread needs less than one percentage point of a core more in run 2 than in run 1;
- a single look takes less than 1 ms on average.

If it fails: first look less often or not at all during playback, then the helper program that wakes the script (solution
ideas). The limits are a proposal, not from a standard.

### Before the build: the short check

About ten minutes and one restart of the app. It answers the research question and, with the script installed anyway, the
first two open questions on `Save` below. Without it the whole build would rest on a function that no script has called
yet.

## Open questions

For the device:

- Does `Save` accept a path in `/tmp`?
- Does saving a copy work for a project that was never saved? There it would help most, since it has no AutoSave.
- How long does it take for a large project?
- Do samples of another project stay behind when the same path is used again? Does not matter if the laptop empties the
  folder first.

Settled by 006: never on a schedule, not while the MPC plays or records, not while a dialog is open.

## Requirements

_In progress (grill phase)._

**Decisions**

- **D1 The script looks for a command file once a second; nothing else runs on the MPC.** No process of its own, no
  service. Holds only if the research says yes (before the build) and the load test passes (at its end). — _because_ the other way, a helper program that
  wakes the script through a virtual MIDI port, runs nothing in between but has to be built and maintained, and more
  can break. The user prefers nothing that runs all the time, and accepts the look once a second if it is measured to be
  harmless (2026-12-12).
- **D2 The script knows a short, fixed list of commands** (at first `ping` and saving a copy); everything that needs
  thinking happens on the laptop. — _because_ a fault in the script can take the whole app down, and every change to it
  costs a restart.

- **D3 (proposed) The assistant saves a copy only when the user asks for the current state** ("look again", "I changed the
  bass"), not on its own for every question. — _because_ saving is heavy work (1.3 s for 30 MB of samples, 006), and the
  saved file or AutoSave is enough for most questions.
- **D4 (proposed) [026](../026-script-deploy/requirements.md) is built before 007.** — _because_ the script of 007 stays
  installed, unlike the probes, and has to be installed again when the salt changes with a firmware (026/D6).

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
- The load test above passed on the device, with its numbers recorded here.
