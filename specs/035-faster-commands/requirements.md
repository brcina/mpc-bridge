# 035 Faster commands

**Area:** both · **Version:** v2 · **Depends on:** 007, 008, 009, 037, 039 · **Design:** [design.md](design.md)

## Goal

A command to the MPC (a read of the open project, a write of a clip) answers in well under the 3 to 5 seconds it takes
today. The wait disturbs the user (2026-12-20, during the manual test of 008): ideas should land on the MPC without the
conversation stalling. The way is USB MIDI, tried in [039](../039-script-over-usb-midi/requirements.md).

## What is known

Measured on the device during the manual test of 008 (firmware 3.10.1.12, journal time stamps, 2026-12-20):

| Notes in the clip | Writing inside the script | Whole `mpc-mate write` call |
| ----------------- | ------------------------- | --------------------------- |
| 4 and 16          | 0.07 s                    | 3.5 to 3.7 s                |
| 64                | 0.13 s                    | 5.0 s                       |
| 200               | 0.25 s                    | 4.3 s                       |

So the clip is not the bottleneck: about 1 ms per note. The rest of the call is communication. Parts that can add up
(not yet measured one by one):

- **Fresh copy before each write** (008/D18): `mpc.project.Save` of the whole project and its transfer over SSH, plus
  the sample headers; it also shows a short modal on the MPC.
- **The script looks only once a second** for a command file (`HandleTimer`): on average half a second of waiting, up to
  one, for the command and again for each step that needs the script (`save`, then `write`).
- **Waiting for the answer** polls the journal (`journalctl`) every 0.5 s over a single SSH call.
- **SSH set-up and flock** per call; one connection per command, none kept open.

Measured on 2026-12-20 (firmware 3.11.0.12, Wi-Fi, a few runs each):

- Setting up one SSH connection: 0.5 to 0.9 s, so probably the largest fixed part; an overview needs several of them.
- `mpc-mate state` (one round of the channel): 1.0 to 1.9 s. One `journalctl` call on the MPC takes 10 to 20 ms, so the
  answer can be looked for far more often than every 0.5 s.

**Parsing the project on the MPC** (question of the user, 2026-12-20): not worth it. Measured with the largest project
(377 KB packed, 11.6 MB unpacked, Wi-Fi):

- The script needs 0.9 to 1.3 s to save the copy (3 saves in the journal). Parsing on the MPC needs that copy as well.
- Transferring the file takes 0.14 s on top of the SSH connection (0.29 s), unpacking and parsing on the laptop 0.1 s. That
  is all a smaller file could save.
- The MPC has `gzip` and `awk`, but no Python, `jq` or `perl`; the script itself has no `io`.

**What the API gives for writing:** the names and types of the tracks (`normalTracks[i].Name`, `Type`), whether a slot
holds a clip (`HasClip`) and the number of rows. It does not give the time signature, the length of a clip, the notes, or
which plugin is on a track (only the preset name of the selected track).

## Open questions

- Q1 Drum machine plugins: answered, D5. Q2 Linux only: answered, D6.
- Q3 Does a message over USB MIDI end up in a recording, or go out on the DIN ports? The SDK says SysEx always goes on
  into the MIDI pipeline of the MPC. Not tried (039); device test of this spec. If it does, `state` is the only command
  that is answered while recording, and that is said in the docs.
- Q4 Does the script load without the cable? **Answered** (2026-12-20, firmware 3.11.0.12): a reload of the scripts
  with the cable out loaded a script with `USB MIDI Port 1` and `2` in its `.ini`; after plugging the cable in it
  answered at once, without a reload. The USB ports belong to the MPC itself and are there without a cable. A start of
  the app without the cable was not tried; by the SDK the check at start is looser than on a reload.

## Requirements

_Requirements review done (2026-12-20, 25 findings, 23 real); approved by the user 2026-12-20. Decisions with reasons:
[decisions.md](decisions.md)._

**Commands and queries.** A **command** changes something on the MPC (`save`, `write`, `take-back`, `reload`); a
**query** only reads (`ping`, `state`). Both get an answer: a command says whether it was done or why not.

**One way per task** (D1, D2, D3). Every command and query and its answer goes over USB MIDI between the tool and the one
script.
SSH only moves files: the copy of the project, the saved `.xpj`, sample headers, and the files of the script on deploy.

| Command                   | Over USB MIDI                                   | Over SSH                    | Needs the cable |
| ------------------------- | ----------------------------------------------- | --------------------------- | --------------- |
| `ping`, `state`           | request and answer                              | –                           | yes             |
| overview with notes       | `state`, then `save`                            | fetch the copy and samples  | yes             |
| overview of a saved file  | –                                               | read the `.xpj`             | no              |
| `write`, `take-back`      | request and answer                              | –                           | yes             |
| `script reload`           | request, answer, then `ready` of the new script | –                           | yes             |
| `script deploy`           | `reload` as above                               | copy the files              | yes             |
| `script deploy --restart` | `ready` of the new script                       | copy the files, restart app | yes             |
| `script remove`           | –                                               | delete the files            | no              |
| `script build`            | –                                               | –                           | no              |

**Without the cable** a command that needs it fails within 1 s and says so (the overview of the open project too, even when a young copy exists; a saved project that is named is read without it): `No USB MIDI connection to the MPC: plug in
the USB cable (MPC Live III MIDI 1 not found).` Reading saved projects and `script remove` work as before. With the cable
but no answer (app not running, script not loaded or older than protocol 4), the message names these causes and
`script deploy --restart`. The protocol number goes up to 4; an older script never answers over MIDI.

**The port** is found by the name of the MPC's sound card, not by its card number. Permission denied names the group
`audio`. Two MPCs on one computer are not supported: the first one found is used, and the docs say so. The `.ini` of the
script names `USB MIDI Port 1` instead of the DIN ports (039: the only names that load).

**One command at a time.** Every request carries an id, and an answer counts only with its id. A second program waits
until the first command is done, up to `saveSeconds` plus 10 s (design). A port held by another program (a DAW) is
named in the message.

**Limits** (039). No message **to the script** contains the bytes `0x0A`, `0x0D`, `0x27` or `0x5C`, and names with any character arrive
whole. An answer longer than 4096 bytes is split and put back together; an answer that arrives cut is reported as an
error, never used. A request too large for one message (16 KB, 039) is not sent: the tool says so at once, with the size and the limit.

**Time limits**, each set in the configuration, without a change of code (user, 2026-12-20); every SSH call has one
as well (30 s), not only the connect timeout of today. `ping`, `state`, `write`, `take-back`: an answer within 2 s. `save`: as today (007/D10, 60 s).
`reload`: `ready` within 30 s (037). A command without an answer in time is not sent again; a `state` without an answer says "no answer in time" and that asking again may help, a `save` says "saving failed"; for `write` the tool says
that it may have been written (as 008/D17 "late"), and a repeat is refused as `occupied` with `ours=yes` (008/D21).

**Writing** (D4, D5). One request: name of the track, scene, length in beats (1 to 64) or the clip to copy, name, notes.
The script checks and writes, or refuses with a reason. What changes against 008:

| Check of 008                                    | Now                                                                                     |
| ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| track unknown (D18), with the known names       | the script, from the names of the tracks                                                |
| scene 0 or beyond the matrix (D18)              | the script, from the number of rows                                                     |
| slot occupied (D4, D21), with the free scenes   | the script, from `HasClip` over the column                                              |
| track not a plugin track (D12)                  | the script, from the type of the track                                                  |
| DrumSynth plugin (D12)                          | dropped (D5)                                                                            |
| 4/4 only, whole bars 1 to 16 (D11)              | dropped; length in beats 1 to 64                                                        |
| copy source missing or not a plugin track (D19) | the script                                                                              |
| note ends after the end of a copied clip (D20)  | dropped; the answer of a copy says `length of the copy unknown` (unknown stays visible) |
| playing, recording, dialog (D8)                 | the script, as today                                                                    |

The second attempt of 008 after a changed matrix goes away: there is no copy that could be old. The record of the last
write, take-back and the roll-back after a failure stay as in 008 (D9, D13, D15, D17, D21). The assistant still reads the
overview before writing to know the tracks; that overview may be older than the matrix, and the script has the last word.

**The overview** keeps its order and texts of 009: `state` first, then the copy; when the copy is refused, the line of
`state` is still shown (009/D7). The time of `state` is the clock of the computer when the answer arrives. The copy is
saved and fetched as today, one at a time (007/D12), and used again within `copyMaxAgeSeconds` (007/D5).

**SSH stays open** (D7): after a call the connection is kept for `sshKeepSeconds` (60 s) and the next call uses it;
`0` in the configuration opens a new one every time, as today.

**Read-only mode** (007/D14): as today. `write` and `take-back` refuse; the rest reads.

**The script** keeps logging to the journal for debugging; the tool no longer reads it. The command file and the timer
that looks for it go away.

**Changes in other specs:** 007 D1, D2 (the way of a command), D10 (time to take a command); 008 D11, D12, D17 (taking
time), D18, D19, D20; 009 D4 (time from the journal); 037 D2 (ports in the `.ini`), D3 and D4 (`ready` comes over MIDI).
039/Q6 is answered by D1. 008 says the API names no track type: it does (`normalTracks[i].Type`).

**Non-goals**

- Commands without the USB cable, and on macOS and Windows (D6): there the tool reads saved projects only, which is
  less than today (the commands over SSH go away).
- Faster saving of the copy; reading notes without a copy (the API gives none).
- Two MPCs at once.

## Acceptance criteria

Measured on the MPC Live III with the cable, at rest, 50 runs each, from sending the request to the whole answer
(without the start of the program).

- [x] D1: `ping` and `state` median under 0.1 s, 95 % under 0.2 s.
- [x] D4: a write of 64 notes and of 256 notes answers in under 0.5 s; no copy is saved and no window shows on the MPC.
- [x] D4: every refusal of the table above comes back with its reason; an occupied slot names the free scenes.
- [x] D5: a DrumSynth track is written; a drum, keygroup, audio and MIDI track is refused.
- [x] D1: the overview with notes of the largest project (Berlin-28, 377 KB) takes under 3 s over Wi-Fi.
- [x] D7: a second overview within a minute makes no new SSH connection, and `sshKeepSeconds: 0` does.
- [x] D1: without the cable, each command of the table that needs it names the missing cable within 1 s; after
      plugging it in, the next one works; `script remove` and reading saved files work without it.
- [x] D1: `script reload` and `script deploy` show the `ready` line of the new script, over MIDI.
- [x] Limits: a track or clip name with `'`, `\` and a line break arrives whole in `state`; an answer of more than 4096
      bytes is put together; a cut answer is reported. A request over 16 KB is refused before sending, with its size.
- [x] Two programs send at the same time: both get their own answer.
- [x] An older script (protocol 3) is named as a cause, with `script deploy --restart`.
- [ ] Q3: while the MPC records, `state` answers; whether anything of the messages is in the recording or on the DIN
      ports is written down, and the docs say it.
- [x] Q4: the scripts are reloaded without the cable, the cable is plugged in, `ping` answers (tried with a probe
      in 039, again with the real script).
- [x] The tool reads no journal and writes no command file any more.

## Outcome

Built 2026-12-20, tested by hand on 2026-12-20 and 2026-12-25 (MPC Live III, script `82057d78`, protocol 4), together
with the user.

- **Test 1:** 50 runs each, from sending to the whole answer: `ping` median 49 ms, 95 % under 53 ms; `state` median 49 ms,
  95 % under 52 ms; no run failed.
- **Test 2:** 64 notes in 0.15 s, 256 notes in 0.37 s, without a copy and without a window on the MPC.
- **Test 3:** every refusal came with its reason; a DrumSynth track and a copy of a clip were written. Of the refused track
  types only the drum track was tried on the device, the others are covered by tests.
- **Test 4:** Berlin-28 open: 1.9 s for the first overview, then 0.4 s over the kept connection. With `sshKeepSeconds: 0`
  2.2, 0.7 and 1.5 s, and no connection stays. The notes of one scene took 0.9 s. In another large project the first overview
  took 7.1 s (2026-12-20); why was not looked into.
- **Test 5:** the MPC does not let `'` and `\` into a name; the message now says what the MPC said. Such names are covered
  by tests only.
- **Test 6:** `state` answered 67 of 67 times and told the recording. The clip held the 38 notes played and the aftertouch of
  the pads, no SysEx; nothing kept sounding. The DIN ports were not checked.
- **Test 7:** without the cable seven commands named it within 0.2 s, a saved project was read in 0.8 s. The script loaded
  without the cable and answered as soon as it was back. `script remove` was not tried without the cable; it does not use
  the port.
- **Test 8:** reload in 1.2 s with the project open; with Preferences open it is refused. Three times two `state` at once:
  both got their own answer. With the script of protocol 3 `state` named the version and `script deploy --restart`, `ping` did
  not. Fixed after the test and covered by a test, not tried again with the old script.

Not checked: the DIN ports (Q3), on the [radar](../../FOLLOW-UPS.md#messages-to-the-script-on-the-din-ports).
