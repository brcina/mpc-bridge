# 009 Current state via Lua (v3)

**Area:** both · **Version:** v3 · **Depends on:** 007, 037 · **Related:** 008, 035 · **Design:** [design.md](design.md)

## Goal

The assistant knows what the user has in front of them without asking: the selected clip and track, whether the MPC
plays, which clips run, which screen is open. Today every question needs "the clip I have open", and a copy of the
project does not say it (finding F6, 2026-12-20; extends F5). It matters for [008](../008-write-notes/requirements.md)
too: a write names its clip, and the assistant should be able to offer the selected one (it only offers it; a write
never takes it silently).

## Facts (device checks of 2026-12-20, MPC Live III, firmware 3.11.0.12)

Read with a small probe script that changed nothing. The script and its raw output are not kept: the facts are below, and
the command `state` replaced the probe.

- **Names a script sees** (`pairs`): `mpc.currentSequence` has `GetBPM`, `SetBPM`, `SetCurrentSequence`, `events` and `Help`;
  `mpc.song` has only writing functions. **There is no getter for the selected sequence, and no list of sequences**. The
  SDK and the list taken from the program say the same. The sequence is known from a copy of the project
  (`currentSequence` in the file), which does not exist while the MPC plays.
- **Selected clip:** `mpc.clipMatrix.GetSelectedClipColumn()` and `GetSelectedClipRow()` give the slot; the column is the
  index of the track (column 4 was the track `Lead 2`, as in 008; six clicks in the matrix, not checked for a master or sub
  track, nor after a track change in Track Edit or Grid View), the row is the scene; **row 0 is the arrangement of the
  track**, clips start at row 1 ([reference](../../docs/lua-api/reference.md), 2026-12 device checks of 008). An **empty slot** is selected too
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
  user, 2026-12-20), not of the tracks of the matrix; `mpc.currentSequence.BPM` is not a property (error; `GetBPM` of `currentSequence` and `sequencer` exist but were not
  called, so it is open whether `project.BPM` (130) is the project or the sequence tempo);
  `mpc.masterClipMatrix` selection stayed -1,-1.
- **Cost:** one snapshot of about 20 reads plus `ClipIsPlaying` for 16 × 16 slots took 9 to 13 ms.
- `ClipIsPlaying(column, row)` means **launched**: it stayed true after the Stop key of the transport and went false only when
  the clip was stopped itself, here by starting an empty slot in the same track (clip 5,3 at 15:27:40; clip 2,3 stayed in
  the list after Stop; user, 2026-12-20). `Playing` is the transport and says whether something sounds. **It flickers:** at 15:27:36 clip 5,3 was missing from the
  list for one reading while `Playing` was true and nobody had stopped it (back at 15:27:37); a single reading can miss a
  started clip. Clips that wait to start or stop and clips that record are not told apart by `ClipIsPlaying`.
- The matrix is shared by all sequences of a project (xpj format, `sharedClipMatrixData`): column and row do not depend on
  the selected sequence; only row 0 (the arrangement) does.
- `RecordState` is 0 off, 1 waiting, 2 running. Hand test of 2026-12-20: 1 during the count-in (`Playing` is true then),
  then 2. `ClipIsPlaying` says no for every clip during the count-in and in the first moment after Play; two seconds later
  the started clips are back.
- Not checked: no project open (`New Project` popup), a master or sub track selected, the pad bank (value 2, meaning
  unknown), `GetBPM`.

## Open questions

- **Q1 Tempo.** Is `project.BPM` the tempo of the selected sequence? One reading of `GetBPM` of `currentSequence` and
  `sequencer` on a project whose sequences differ in tempo answers it; until then D2 says "project tempo".

## Requirements

_Requirements review done (2026-12-20, 18 findings, worked in); D6 and D7 agreed with the user; approved 2026-12-20._

**Decisions** (agreed with the user, 2026-12-20)

- **D1 A command `state`, on request only.** The script answers one line with what it reads at that moment; it sends
  nothing by itself. Protocol stays 3: an old script answers `refused outdated`, which the tool reports as an outdated
  script like in [037](../037-scripts-without-signing/requirements.md) (Q5). The command only reads: it changes no
  selection. Names of tracks and clips are free text of the user, so the answer carries them in a form that cannot be
  mistaken for the answer's own structure; an empty name is empty, not `unknown`. — _because_ the selected clip has no
  listener and a poll costs the MPC for nothing; one reading costs about 12 ms.
- **D2 Content.** The selected clip (column, row, whether a clip is there, its name), the selected track (index, name, type,
  preset), the screen and the open popup, transport (plays; record off, waiting or running; the project tempo), the clips that are
  started (track by name and scene, user 2026-12-20; they stay started after the Stop key until stopped themselves, so "started" is not "sounds now",
  `playing` says that, and one reading can miss a clip, see the facts). Row 0 is named "arrangement", row n from 1
  "scene n"; columns and rows are counted like in [008](../008-write-notes/requirements.md) (D18). The track is named by
  its name and type; for a master or sub track the column and row are `unknown`. Not in it: position of the playhead, Q-Links, mixer, selected pad, selected sequence (see the non-goals).
- **D3 No guard.** `state` is answered while the MPC plays or records and while a dialog is open, and says so in the
  answer (`playing`, `popup`). — _because_ reading changes nothing, and the moments in which a copy is refused are the
  interesting ones. A value that cannot be read is named `unknown`, never guessed.
- **D4 Where the assistant sees it.** A line at the head of the overview ("in front of you: …") and a tool
  `get_current_state` with a CLI `mpc-mate state`. Names come from the script
  (track, clip). The line carries the time of the answer (the time of its journal line; the script has no clock) and,
  next to it, the time of the copy the overview rests on. If the live line and the copy disagree (a clip renamed since
  the copy), the live line is right, and the instructions say so. If the script does not answer or is outdated, the
  line is left out and the reason is named. The instructions tell the assistant when to call `get_current_state` itself:
  when the user says "this clip", "here", "what I have open", and always when the overview was refused. The tool does not
  say "live": that reads like the name of the device (MPC Live III) (user, 2026-12-20).
- **D5 The sequence stays with the copy.** The assistant says which sequence is selected only from a copy; while the MPC
  plays it says it does not know and asks to stop. A guess from tempo or length is not made. Column and row do not
  depend on the sequence (see the facts), so a clip is found without it; the selected sequence only matters for row 0.

- **D6 Time.** The line costs the overview at most 3 s more than it takes today; if `state` is later than that, the
  line is left out. The way (one call with the copy, or a path of its own for `state`) is left to the design. — _because_
  the overview must not become slow for a line; the 3 s are a first number to be measured in the build.
- **D7 Overview refused.** When the copy is refused (play, record, dialog; [007](../007-message-channel-to-script/requirements.md) D6),
  the answer is the refusal plus the live line, because these are the moments `state` is for. Without the script
  (read-only mode, 007 D14) there is no line, and the hint comes first.
- **D8 No pad bank.** It was never part of the scope (the user named Q-Links, mixer and pad bank as left out); the
  value read in the probe (2) is unexplained.

**Non-goals**

- The position of the playhead (it is a position inside the selected sequence, useless without the sequence; revisit when
  the sequence is known), Q-Links, the mixer, the selected pad, the pad bank.
- Changing anything on the device: `state` only reads.
- Listeners and pushing changes to the laptop.
- Finding the sequence from tempo or length (ambiguous for equal sequences).
- Fewer copies or the selection read from the file: the selected track and row also stand in a copy (F5); that stays as it is.
- Clips that wait to start or stop or that record (`ClipIsPlaying` does not tell them apart).

## Acceptance criteria

Checked by tests (script and tool):

- [x] `state` answers with the fields of D2, with a clip, with an empty slot and with row 0 selected
- [x] `state` changes nothing on the device (no selection, no transport, no write)
- [x] a value that cannot be read is `unknown`, an empty name is empty; a failing read does not stop the answer
- [x] names with spaces, quotes, semicolons or a line break come through unchanged or are shown as cut, and never
      produce a second answer
- [x] an old script answers as outdated and the tool names that; no answer leaves the line out with the reason
- [x] `get_current_state` and `mpc-mate state` show it in plain words with the time of the answer
- [x] the overview shows the line when the script answers and also when the copy is refused (D7); the overview still
      works without it
- [x] the tool descriptions and the instructions say when to call `get_current_state` and that the sequence is not known
      live (D5)

Checked on the device (hand test):

- [x] the screens `Clip Matrix`, `Clip Editor`, `Track Edit`, `Grid View`, `Arrange`, `Main Mode`
- [x] while the MPC plays, records and with the `Save` dialog open
- [x] with a master or sub track selected, and with no project open
- [x] the extra time of the overview is at most 3 s (D6)

## Outcome

Built and tested by hand on 2026-12-20 (MPC Live III, firmware 3.11.0.12, script `df7eb6e5`), together with the user.

- **T1, T2:** clips on two tracks, an empty slot and the arrangement row were read as selected; `Clip Editor`, `Main Mode`,
  `Track Edit`, `Grid View`, `Arrange` and `Clip Matrix` by name, the selected clip stayed. Other screens give their name as
  well (`Track Mixer`, `Pad Mixer`, `Browser`).
- **T3:** answered while playing, in the count-in ("recording is armed"), while recording and with dialogs open (`Save`,
  `Track Select`, `Track Settings`, `Mode Select`, `Progress`). A started clip stays in the list after Stop and goes when an
  empty slot of its track is started. In the count-in and just after Play the list is empty for a moment.
- **T4:** `Submix` and `Output` tracks are told as such, without a slot; a `Send` was not tried. With the new-project
  dialog open and no project the script answers: a track without a name, the selected clip unknown.
- **T5:** stopped, the line adds about 0.7 s to an overview with a new copy (3.1 and 3.7 s without, 3.6 and 4.6 s with it) and
  about 1.4 s to one on a young copy (0.6 and 1.0 s, 2.1 and 2.4 s); two runs each over Wi-Fi. `state` alone took 1.0 to
  1.9 s. While playing and in the save dialog the overview was refused with the line (1.9 to 3.3 s in all).
- **T6:** with the script from before this spec the overview works and says "script is outdated". Renamed tracks and clips
  showed up at once. Names with `;`, quotes or umlauts could not be typed on the MPC and are covered by tests only.

Changed after the first round of the hand test (user): started clips are told by the name of their track; the number
alone meant counting, as the overview shows no track numbers.

Seen on the way: a project opened from the browser did not restart the app (same process), a new project did. The MPC was
off the Wi-Fi for 26 minutes during the test; the app ran on and its journal shows no error, the cause is unknown.

Open: Q1 (tempo of the sequence) and two small points of the review are in the Follow-ups of the
[ROADMAP](../../ROADMAP.md). The limit of 2048 slots is an estimate from 256 slots, not measured on a large project.

Reviews: requirements review 18 findings; spec check 14 (8 real); code review 10 (7 fixed, 2 deferred, 1 dropped); short
review of the fixes 4 (all real, small).
