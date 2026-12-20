# 035 Faster commands

**Area:** both · **Version:** v2 · **Depends on:** 007, 008, 039 · **Design:** –

## Goal

A command to the MPC (a read of the open project, a write of a clip) answers in well under the 3 to 5 seconds it takes
today. The wait disturbs the user (2026-12-20, during the manual test of 008): ideas should land on the MPC without the
conversation stalling. Not urgent; this spec only keeps what is known so that it can be worked on later.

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

**Waking the script without a timer** (idea of the user, 2026-12-20; looked up, not tried):

- Whatever wakes a script, its code runs on the main thread of the app, which also draws the screen (SDK, "Threading and
  timing"). Without a timer it runs only when there is a command, not every second for nothing.
- A script can be woken by MIDI: `HandleMIDISysex` gets SysEx from the ports named in its `.ini` (DIN-A, DIN-B).
- The MPC has `aplaymidi`, and the app offers writable ALSA ports with the names of its inputs (`MPC 3`, port
  `MPC LIVE III DIN-A`, 129:0 on that day). So the shell part of the channel could write the command file as today and then
  send a short SysEx to that port as a bell. No cable and no MIDI on the laptop needed.
- Open: does the app take such a message for input of DIN-A and hand it to the script; does it disturb what hangs on the
  DIN port, or a recording; are the port numbers stable (look them up by name each time); does it work while a dialog is
  open; is a slow timer still needed as a fallback?

**Parsing the project on the MPC** (question of the user, 2026-12-20): not worth it. Measured with the largest project
(377 KB packed, 11.6 MB unpacked, Wi-Fi):

- The script needs 0.9 to 1.3 s to save the copy (3 saves in the journal). Parsing on the MPC needs that copy as well.
- Transferring the file takes 0.14 s on top of the SSH connection (0.29 s), unpacking and parsing on the laptop 0.1 s. That
  is all a smaller file could save.
- The MPC has `gzip` and `awk`, but no Python, `jq` or `perl`; the script itself has no `io`.

**What the API gives for writing:** the names and types of the tracks (`normalTracks[i].Name`, `Type`), whether a slot
holds a clip (`HasClip`) and the number of rows. It does not give the time signature, the length of a clip, the notes, or
which plugin is on a track.

## Open questions

- **Q1 Drum machine plugins.** 008/D12 refuses tracks with a drum plugin (`DrumSynth:*`). The script only sees the type
  `Plugin`, so this check goes away with the copy as well. Proposal: drop it; the overview marks such tracks as
  `drum machine`, so the assistant knows. Drum, keygroup, audio and MIDI tracks are still refused.
- **Q2 Linux only?** On Linux the MIDI port is a device file, which Node can read and write without a package. macOS and
  Windows would need a native MIDI package. Proposal: Linux only for the commands; it covers the laptop and a Raspberry Pi.

For the design: how a reload answers before the script goes away, what a second program does while the port is in use,
how long answers are split (4096 bytes, 039), and which bytes the encoding avoids.

## Requirements

_Draft, not approved. Decisions with reasons: [decisions.md](decisions.md)._

- **All commands** (`ping`, `state`, `save`, `write`, `take-back`, `reload`) go over USB MIDI to the one script, and their
  answers come back the same way (D1, D2, D3).
- **Writing is one request.** The tool sends the name of the track, the scene, the length in beats and the notes. The script
  finds the track, checks and writes, or refuses with the reason; for an occupied slot it names the free scenes (D4).
  Nothing is read beforehand, and the second attempt of 008 is no longer needed.
- **Reading notes** stays: the script saves the copy on request, the tool fetches it over SSH.
- **Without the cable** a command fails at once and says that the USB cable is missing. Reading saved projects still works.
- **Removed:** the command file, the timer that looks for it, and reading answers from the journal. The script still logs
  for debugging.
- What the script refuses today (playing, recording, dialog, outdated script) stays as it is.

**Non-goals**

- Commands without the USB cable.
- Faster saving of the copy.

## Acceptance criteria

- [ ] `ping` and `state` answer in under 0.1 s, measured from sending to the answer (without the start of the program).
- [ ] Writing a clip with 64 notes answers in under 0.5 s; no copy is saved and no window shows on the MPC.
- [ ] Reading the open project with its notes takes under 2 s.
- [ ] Without the cable each command names the missing cable within 1 s; after plugging it in, the next one works.
- [ ] A start of the app without the cable, then plugging it in: `ping` answers.
- [ ] While the MPC records, `state` answers, and nothing of the messages is in the recording.
- [ ] The code of the old channel is gone.

## Outcome

_After the build: findings, deviations._
