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
it, a script can look once a second for a command file that the laptop writes over SSH. Proven by the short check below. The way back exists: `print` goes to the journal, and the saved copy is a file.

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

Whether looking for a command every second disturbs the device is measured in a spec of its own,
[031](../031-load-test/requirements.md), which is repeated for later changes as well (user, 2026-12-12). 007 is Done
without it.

### Answer of the short check (2026-12-12, firmware 3.10.1.12)

**Yes.** One installation of the trial script ([`tools/mailbox`](tools/README.md)), steps in its
README. What the script did for 008 is recorded [there](../008-write-notes/requirements.md#facts-2026-12-12-firmware-310112).

| Question                                          | Result                                                                                                                |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Does a script read a file the laptop has written? | yes: `loadfile` is there; a second command written over the first was read too, no restart, no MIDI device            |
| How long from sending to the answer?              | about 1.5 s, with one look per second and the answer read from the journal                                            |
| What does a look cost?                            | 0.012 ms without a command file, 0.034 ms with one (average of 1000, nothing playing)                                 |
| Does `Save` accept a path in `/tmp`?              | yes: `true` after 0.9 s for 47 MB with 32 samples; the original and all other files on the drives stayed as they were |
| Is the copy readable?                             | yes, `overview` and `material` read it like any project                                                               |
| A project that was never saved?                   | yes: `true` after 0.8 s; the tool itself finds no open project then, since the MPC names none                         |
| A new project on the MPC?                         | the app ended cleanly and started again, and the script with it; the last command was not repeated                    |

Once a tick came 0.3 s late, in four minutes that included two saves; which of the things done at that time caused it is
not known.

Not tried: a project with hundreds of megabytes of samples; anything during playback; whether a new project restarts the
app without our script as well (the user knows it as normal).

## Open questions

None.

Settled by 006: never on a schedule, not while the MPC plays or records, not while a dialog is open.

## Requirements

_In progress (grill phase)._

**Decisions**

- **D1 The script looks for a command file once a second; nothing else runs on the MPC.** No process of its own, no
  service. The research said yes (2026-12-12); looked at again if the load test (031) fails. — _because_ the other way, a helper program that
  wakes the script through a virtual MIDI port, runs nothing in between but has to be built and maintained, and more
  can break. The user prefers nothing that runs all the time, and accepts the look once a second if it is measured to be
  harmless (2026-12-12).
- **D2 The script knows a short, fixed list of commands** (at first `ping` and saving a copy); everything that needs
  thinking happens on the laptop. — _because_ a fault in the script can take the whole app down, and every change to it
  costs a restart.
- **D3 Every read of the open project asks for a fresh copy first** (user, 2026-12-12; applies to the CLI and the MCP
  tools alike). — _because_ the answer then rests on the unsaved state without the user saving or asking for it. It means
  saving far more often than first planned (1.2 s to the same path with 30 MB of samples, 006); how the MPC copes with
  large projects is not measured, a risk the user accepts until the load test (031).
- **D4 [026](../026-script-deploy/requirements.md) is built before 007** (user, 2026-12-12), in its small form: copy and remove. — _because_ the script of 007 stays
  installed, unlike the probes, and has to be installed again when the salt changes with a firmware (026/D6).
- **D5 A copy younger than 30 s is used again** instead of saving a new one, if it belongs to the same project. The age
  is configurable (user, 2026-12-12). — _because_ one question often reads several times in a row, which would mean
  several saves and possibly different states within one answer. The 30 s are an estimate.
- **D6 Without a new copy, the newest of the last copy, the saved file and the AutoSave is read** (changes 003/D11), and
  the source line says why there is no new one. No new copy while the MPC plays or records or a dialog is open, or when
  the script does not answer. — _because_ reading works over SSH without a script, and a question must get an answer
  even then. The tool is a helper between takes, not a real-time application; asking while playing is the exception
  (user, 2026-12-12).
- **D7 A project that was never saved can be asked about** (user, 2026-12-12; changes 003/D3). It is called
  `unsaved project`. Every question takes a new copy (D5 does not apply), and without one there is no answer (D6 does
  not apply). — _because_ help is wanted while an idea starts, and two unsaved projects cannot be told apart, so an older
  copy may belong to another one.
- **D8 No copy stays on the MPC** (user, 2026-12-12). Project and samples are deleted as soon as the laptop has the
  project file, and leftovers of an interrupted run before the next save. The reuse of D5 and the last copy of D6 are
  the ones on the laptop. — _because_ `/tmp` lies in memory, which the app needs; a copy holds all samples of the
  project (up to 470 MB on this device) and would otherwise stay until the next restart. Saving without reuse of the
  samples costs hardly more (1.3 s against 1.2 s, 006).
- **D9 A copy is taken only if it fits** (user, 2026-12-12). Before saving, the tool looks up the size of the project's
  sample folder and the free memory; if less than 1 GB would stay free (an estimate), D6 applies with the reason
  `project too large`. The size is part of the source line. A never-saved project has no folder to measure and is saved
  without the check. — _because_ the copy lies in memory. The folder shows the saved state, not samples added since,
  hence the wide margin. Other ways to deal with memory come later, once the load test (031) has numbers.

**What the user sees** (proposal, not yet approved)

```text
Source: MPC · Berlin-35 (47 MB) · copy of 14:02 (just now) · drive 1
Source: MPC · Berlin-35 (47 MB) · saved 11:21 (3 h ago) · drive 1 · no copy: MPC is playing
Source: MPC · unsaved project · copy of 14:02 (just now)

$ mpc-bridge ping
The script on the MPC answers, script version 1.
```

- Reasons after `no copy:`: `MPC is playing`, `MPC is recording`, `a dialog is open on the MPC`, `project too large`,
  `script not installed`, `script does not answer`.
- An unsaved project without a copy: `No copy of the unsaved project: <reason>.`, exit 1.
- `ping` without an answer says which of the last two reasons applies, exit 1; MPC not reachable as for every command.
- The age of D5 is `copyMaxAgeSeconds` in the configuration, default 30; `0` saves every time.
- Without the script a question takes no noticeably longer than today. An installed script gets 10 s to answer (an
  estimate).

## Solution ideas

_Input for the design, not binding._

- [ ] The name of the copy carries the size, e.g. `copy-47mb.xpj` (wish of the user, 2026-12-12)
- [ ] First choice: command file in `/tmp`, read with `loadfile` in text mode and an empty
      environment, so that it can hold data but call nothing; each command has an id, so that it runs once
- [ ] Only if the load test fails: small helper on the MPC that opens a virtual ALSA sequencer port ("mpc-bridge"); started over SSH
      (aarch64, statically built, or via `package.loadlib` from the script)
- [ ] With the helper: protocol SysEx with command + data, reply via `SendMIDISysex` (`SetHandleSysex(true)`)
- [ ] Define `OnUnload` as well as `OnLoad`: without it the journal shows an error when the app ends
- [ ] Ping/pong test

## Acceptance criteria

- D9: a project that does not fit is not copied, and the source line says why and names the size.
- D8: after a question, and after one that was interrupted and then repeated, no copy is left on the MPC.
- D7: a project that was never saved is read, and named `unsaved project`.
- `mpc-bridge ping` reaches the script and gets a reply.
- D3: after an unsaved change on the MPC, the next question shows it.
- D5: two reads within the set age save once; the age can be changed in the configuration.
- D6: while the MPC plays, and without the script, the question is answered and the source line says why the state may
  be old.
