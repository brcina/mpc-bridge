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

## Questions

- Q1 Which port name does the script need? **Answered:** `USB MIDI Port 1` and `USB MIDI Port 2`.
- Q2 Does SysEx reach the script, and the answer the laptop? How long does it take? **Answered:** yes, about 30 ms.
- Q3 How long may a message be, and does every one arrive? **Answered** for an MPC that stands still or plays; **open** while it records, or with a dialog open.
- Q4 What happens to the script when the cable is pulled? It must stay reachable over SSH. **Answered:** nothing, it stays loaded; **open** whether it also loads when the cable is out.
- Q5 Does the SysEx disturb anything: a recording, a track with this port as input, devices on the DIN ports? **Open.**
- Q6 What still needs SSH? **Decided by the user (2026-12-20): both ways are used.** MIDI carries the fast requests; the
  copy of the project (so the notes) and installing the script stay on SSH.

## Trial (2026-12-20, agreed with the user)

Six small scripts in `Devices/probe-usb`, one per spelling of the port name, that answer each SysEx message with its
content or its length and sum; a Python program on the laptop sent and timed. Loaded with `script reload`, removed
afterwards with a second reload; the app was not restarted and the open project stayed open. The MPC stood still.

## Outcome

**It works, and it is fast enough for requests.** Measured on the MPC Live III, firmware 3.11.0.12:

- **Port names:** `USB MIDI Port 1` and `USB MIDI Port 2` load, on the laptop they are `MPC Live III MIDI 1` and `2`.
  `USB MIDI Port 3`, `USB MIDI Port`, `f_midi-0` and `f_midi` do not load.
- **Time:** 500 messages with random pauses: median 29 ms, 95 % under 54 ms, longest 65 ms. Sent one right after the
  other it is 52 ms each, so the app seems to collect messages about every 50 ms (guess). For comparison, `mpc-mate ping`
  over SSH took 1.1 to 1.9 s (whole command, 5 runs).
- **Nothing lost:** 1000 of 1000 answered, also 100 messages at once (all answers after 55 ms, order kept).
- **Forbidden bytes:** a message with `0x0A`, `0x0D`, `0x27` or `0x5C` in it does not arrive; the app logs a Lua syntax
  error and goes on. The SDK says why: the app pastes the message into Lua source text. The encoding must never produce
  these four bytes.
- **Length:** to the script 16 KB arrived whole (longest tried). From the script a message is cut after 4096 bytes
  including `F0` and `F7`, without an error; longer answers must be split.

- **While the MPC plays:** 76 of 76 answered in 16 s, median 36 ms, longest 75 ms.
- **Cable pulled for 37 s:** the script was **not** unloaded, against what the SDK says about ports that disconnect. The
  port `f_midi` belongs to the MPC itself and probably stays there without a cable (guess). `mpc-mate` answered over SSH
  meanwhile, and the first answer over USB came 0.1 s after the MPC was back on the laptop.
- **Two scripts share their global tables:** the probe saw the table `mpcmate` of the other script. A small script for USB
  could hand its requests to `mpc-mate`.

**Not tried, belongs to the device test of 035:**

- Recording (Q5): do the messages arrive, and does anything of them end up in the recording or on the DIN ports?
- A start of the app and a reload **with the cable out**: does a script with the USB ports load? If yes, the ports can go
  into the `.ini` of `mpc-mate`; if no, the USB part needs a script of its own, so that SSH keeps working without a cable.
- An open dialog (Q3).
