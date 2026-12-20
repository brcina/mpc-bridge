# 039 Research: talk to the script over USB MIDI

**Area:** script, channel · **Version:** later · **Depends on:** 007, 037 · **Design:** –

## Goal

Find out whether `mpc-mate` can talk to its script over the USB cable as MIDI, the way controllers use the Lua API,
instead of SSH, a command file and the journal. Wish of the user (2026-12-20). The answer decides how 035 (faster
commands) is built and whether a small computer next to the MPC (Raspberry Pi, ROADMAP) makes sense.

**Answered when** a SysEx message sent on the laptop reaches the script and its answer comes back, with the time
measured, or when it is clear why not.

## Facts (2026-12-20, MPC Live III, firmware 3.11.0.12, only read, nothing sent)

- The MPC is a USB MIDI device (gadget `f_midi`, 3 ports in and out, message buffer 512 bytes). Connected to a Linux
  laptop it shows up there as `MPC Live III MIDI 1` to `3` without a driver; `amidi` can send SysEx to it. So the
  computer is the USB host and does not have to register as a MIDI device.
- The app is connected to all three ports; ALSA shows them in its client `MPC 3` as `f_midi-0` to `f_midi-2`.
- The program of the app holds the texts `USB MIDI Port 1`, `USB MIDI Port 2` and `USB MIDI Port` next to `f_midi-0`,
  `f_midi-1` and `f_midi`. Guess: the app renames the ports, and a script must name them that way.
  037 found that "the `f_midi` names did not match"; which spellings were tried is not noted.
- SDK: a script is tied to ports by the names in its `.ini`, exactly equal. `OnLoad` runs when **every** listed port is
  connected, `OnUnload` as soon as one disconnects. At most 8 lines each; the names on one line are alternatives.
- SDK: `SetHandleSysex(true)` hands SysEx to `HandleMIDISysex`; the script answers with `midiOut.SendMIDISysex(bytes, port)`.
  SysEx also goes on into the normal MIDI pipeline of the MPC. The bytes `0x27`, `0x5C`, `0x0A` and `0x0D` can break a
  message, data is 7 bit: the text needs an encoding.
- SDK: the handler runs on the main thread, as the timer does, but only when a message comes.

## Open questions

- Q1 Which port name does the script need (`USB MIDI Port 1`, `f_midi-0`, …)?
- Q2 Does a SysEx message from the laptop reach the script, and the answer the laptop? How long does it take?
- Q3 How long may a message be (buffer 512 bytes), and does every one arrive, also while the MPC plays or a dialog is open?
- Q4 What happens to the script when the cable is pulled? It must stay reachable over SSH.
- Q5 Does the SysEx disturb anything: a recording, a track with this port as input, devices on the DIN ports?
- Q6 What still needs SSH: the copy of the project (so the notes), installing the script. Is a second way worth keeping up?

## Trial (proposal, writes on the device, to be agreed with the user first)

A small script of its own next to `mpc-mate` (`Devices/probe-usb`), with the USB ports in its `.ini`, that answers each
SysEx message with the same text; `amidi` on the laptop sends and listens. Removed afterwards.

## Outcome

_After the research._
