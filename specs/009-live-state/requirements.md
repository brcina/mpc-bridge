# 009 Live state via Lua (v3)

**Area:** both · **Version:** v3 · **Depends on:** 007, 037 · **Design:** –

## Goal

The assistant knows what the user has in front of them without asking: the selected clip and track, whether the MPC
plays, which clips run, which screen is open. Today every question needs "the clip I have open", and a copy of the
project does not say it (finding F6, 2026-12-20; extends F5). It matters for [008](../008-write-notes/requirements.md)
too: a write names its clip, and the assistant should be able to offer the selected one.

## Facts (device checks of 2026-12-20, MPC Live III, firmware 3.11.0.12)

Probe `tools/probe/probelive.lua` on the branch `research/009-live-state` (raw output there). It reads and changes nothing.

- **Names a script sees** (`pairs`): `mpc.currentSequence` has `GetBPM`, `SetBPM`, `SetCurrentSequence`, `events` and `Help`;
  `mpc.song` has only writing functions. **There is no getter for the selected sequence, and no list of sequences**. The
  SDK and the list taken from the program say the same. The sequence is known from a copy of the project
  (`currentSequence` in the file), which does not exist while the MPC plays.
- **Selected clip:** `mpc.clipMatrix.GetSelectedClipColumn()` and `GetSelectedClipRow()` give the slot; the column is the
  index of the track (column 4 was the track `Lead 2`, as in 008), the row is the scene. An **empty slot** is selected too
  (`HasClip` false, name empty, coordinates given), and the selected track follows it. After a click on another clip the
  value changed within the half second of the probe.
- **Selected clip in other screens:** in `Clip Editor`, `Track Edit`, `Grid View`, `Arrange` and `Main Mode` the selected clip
  stayed the one last chosen in the matrix.
- **Screens** (`mpc.engineMode.CurrentMode`): `Clip Matrix`, `Clip Editor`, `Main Mode`, `Track Edit`, `Grid View`, `Arrange`
  were seen. Popup (`CurrentPopup`): `No Popup`, and `Save` with the save dialog open.
- **Transport:** `mpc.sequencer.Playing` is true when a clip or the sequence plays and false after stop; `RecordState` 0.
  `PlayheadPosition()` runs from 0 to the end (`GetEndOrLoop()`, 15360 pulses in this project) and keeps its last value
  when stopped. `mpc.project.BPM` gave 130.
- **Not needed or not usable:** `mpc.tracks.Count` gave 37: the count of the whole pool (tracks, sub tracks, sends, master;
  user, 2026-12-20), not of the tracks of the matrix; `mpc.currentSequence.BPM` is not a property (error);
  `mpc.masterClipMatrix` selection stayed -1,-1.
- **Cost:** one snapshot of about 20 reads plus `ClipIsPlaying` for 16 × 16 slots took 9 to 13 ms.
- `ClipIsPlaying(column, row)` was true for a clip that was started and **stayed true after the transport stopped**
  (clips 2,3 and 5,3 in the output); the meaning is open (Q1).

## Open questions

- **Q1 What does `ClipIsPlaying` say after Stop?** The probe showed the clip as playing while `Playing` was false. Either
  the clip stays armed until it is stopped by its own pad, or the check does not see the stop. One more device check:
  start a clip, stop with the transport Stop, read; then stop the clip itself, read.
- **Q2 Time of `state` for an overview.** A command costs 3 to 5 s today ([035](../035-faster-commands/requirements.md));
  whether the overview may wait for it, or shows the line only when the script answers fast, is decided with a
  measurement in the build.

## Requirements

_Open: requirements review, then approval by the user._

**Decisions** (all agreed with the user, 2026-12-20)

- **D1 A command `state`, on request only.** The script answers one line with what it reads at that moment; it sends
  nothing by itself and keeps no listeners. Protocol stays 3 (an old script answers `refused outdated`). — _because_ the
  selected clip has no listener and a poll in the UI thread costs the MPC for nothing; one reading costs about 12 ms.
- **D2 Content.** The selected clip (column, row, whether a clip is there, its name), the selected track (index, name, type,
  preset), the screen and the open popup, transport (plays, records, tempo), the clips that play (list of slots), the pad
  bank. Not in it: position of the playhead, Q-Links, mixer, selected pad, selected sequence (see the non-goals).
- **D3 No guard.** `state` is answered while the MPC plays or records and while a dialog is open, and says so in the
  answer (`playing`, `popup`). — _because_ reading changes nothing, and the moments with a copy refused are the
  interesting ones. A value that cannot be read is named `unknown`, never guessed.
- **D4 Where the assistant sees it.** A line at the head of the overview ("in front of you: …", with the time of the
  reading) and a tool `get_live_state` with a CLI `mpc-mate state`. Names come from the script (track, clip); the scene is
  the row. If the script does not answer or is outdated, the line is left out and the reason is named; the overview is
  never held up by it (Q2).
- **D5 The sequence stays with the copy.** The assistant says which sequence is selected only from a copy; while the MPC
  plays it says it does not know and asks to stop. A guess from tempo or length is not made.

**Non-goals**

- The position of the playhead (it is a position inside the selected sequence, useless without the sequence; revisit when
  the sequence is known), Q-Links, the mixer, the selected pad, the pad bank as a setting to change.
- Changing anything on the device: `state` only reads.
- Listeners and pushing changes to the laptop.
- Finding the sequence from tempo or length (ambiguous for equal sequences).

## Acceptance criteria

- [ ] `state` answers with the fields of D2, with and without a clip selected, in the screens seen above
- [ ] `state` answers while the MPC plays, records or a dialog is open and names that state
- [ ] a value that cannot be read is `unknown`; a failing read does not stop the answer (test in `test/lua`)
- [ ] `get_live_state` and `mpc-mate state` show it in plain words; the overview shows the line when the script answers
- [ ] an old script or no answer leaves the line out and names the reason; the overview still works
- [ ] the tool and the instructions say that the sequence is not known live (D5)
- [ ] Q1 settled by a device check; Q2 settled by a measurement

## Outcome

_After the build: findings, deviations._
