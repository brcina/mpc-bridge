# 035 Faster commands: decisions

One entry per decision, numbered D1, D2, … and never renumbered: other files refer to them (`035/D1`).

## D1 Requests over USB MIDI, bulk data over SSH

- **Decided** (user, 2026-12-20): every request and its response goes over USB MIDI. SSH only moves bulk data: the copy of
  the project and the files of the script. Each task has one way, there is no fallback.
- **Instead of:** every command over both ways, with the tool choosing; or SSH only, with a connection kept open.
- **Because:** 039 measured about 30 ms per request over USB MIDI; `mpc-mate ping` over SSH takes 1 to 2 s. One way per
  task keeps the code small.
- **Consequence:** the command file, the timer that looks for it and the answers read from the journal go away. Without
  the USB cable there are no commands, and the tool says so.

## D2 One script

- **Decided** (user, 2026-12-20): `mpc-mate` stays one script on the MPC.
- **Instead of:** a second small script for USB that hands its requests to `mpc-mate`.
- **Because:** the project is one thing that works as a whole, and it is simpler.

## D3 All commands at once

- **Decided** (user, 2026-12-20): 035 moves all commands, not a part of them.
- **Instead of:** starting with `state` and `ping` only and shipping that.
- **Because:** the user does not want to offer parts; and only then can the old channel be removed (D1).

## D4 Writing a clip needs no copy of the project

- **Decided** (user, 2026-12-20): writing works without a copy. Two checks that need one are dropped: that the project is
  in 4/4 (008/D11), and with `copyOf` that no note goes beyond the end of the copied clip (008/D19, D20).
- **Instead of:** a fresh copy before every write (008/D18).
- **Because:** saving the copy takes 0.9 to 1.3 s and shows a window on the MPC; the API of the script gives neither the
  time signature nor the length of a clip.
- **Consequence:** the assistant gives the length of a new clip in beats instead of bars.

## D5 A DrumSynth track is a plugin track like any other

- **Decided** (user, 2026-12-20): writing no longer refuses plugin tracks with `DrumSynth`. Drum, keygroup, audio and MIDI
  tracks are still refused (008/D12).
- **Instead of:** keeping the refusal of 008/D12, which needs the plugin name from a copy.
- **Because:** DrumSynth is a plugin; and the script sees only the type `Plugin`, not which one (D4).
- **Consequence:** the assistant still treats such a track differently from other synths: the overview marks it
  (FOLLOW-UPS.md, "DrumSynth marked as drum machine").

## D6 Linux only, at first

- **Decided** (user, 2026-12-20): the commands over USB MIDI work on Linux in the first version. macOS and Windows come
  later (FOLLOW-UPS.md, "Commands on macOS and Windows").
- **Instead of:** a native MIDI package for all systems now.
- **Because:** on Linux the MIDI port is a device file that Node reads and writes without a package; that covers the
  laptop and a Raspberry Pi.

## D7 The SSH connection is kept open for a while

- **Decided** (user, 2026-12-20): one SSH connection to the MPC is kept open after a call and used again by the next
  ones, for `sshKeepSeconds` (60 s, set in the configuration; `0` switches it off).
- **Instead of:** a new connection for every call, as today.
- **Because:** measured 2026-12-20 over Wi-Fi: a new connection costs 0.3 to 1.2 s, a call over the open one 0.02 to
  0.04 s. The overview makes two SSH calls (list and fetch).
