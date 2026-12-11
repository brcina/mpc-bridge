# 017 Sample length and pad settings

**Area:** code (+ one read on the device for sample rates) · **Version:** v1.1 · **Depends on:** 012, 004 (built
after 016: same drum output) · **Design:** [design.md](design.md)

## Goal

The assistant gives advice on timing ("the loop still runs under the double kick") from how long a pad **sounds**: how
long its sample plays, and whether the next note, a mute group or another pad cuts it off. It also sees the key and
tempo stored with the sample. Today it only sees when a pad starts and how loud.

From daily use (2026-12-04): a loop on a drum pad (134 BPM, warped) is triggered once in bar 5. Whether it runs for 4
bars, is cut off by the next note or by a mute group, the assistant cannot tell.

Split off from [015](../015-sounding-pitch/) on 2026-12-05.

## Open questions

- None.

## Requirements

**Facts from the project file** (Berlin-28, -32, -34, -35 and the 72 of 76 projects shipped with the MPC Bible 3 rev 7
that decode, firmware 3.4–3.10; the 4 projects in D03 are MPC2 files and do not decode; the Bible projects come with
their WAVs)

- Every layer stores the played part of its sample in `sliceInfo.Start` and `sliceInfo.End`, in frames. `End` is the
  index of the last frame, so the played part has `End` − `Start` + 1 frames: keys loop `End` 687760, WAV 687761 frames;
  Bible B02 Final: 10 of 12 layers `End` = frames − 1, one `End` = frames (one frame off, too small to matter), one
  trimmed (found while designing, 2026-12-11). Berlin-34, all 80 samples: file size = (`End` + 1) × bytes per frame + a
  header of 684–712 bytes (checked on the device 2026-12-06). Trimmed, `End` is the trimmed end: B02 Final, "Shaker-DKV
  shk 008" `Start` 0, `End` 12628, WAV 24974 frames; "Hat-DKV closed 026" `Start` 421, `End` 28777. The first review
  counted 1050 of 1546 Bible layers untrimmed.
- `End` is 0 on some layers with `sliceIndex` 128 (Section A projects, e.g. "Acoustic-Kick-dd2 dk k_f1"); the length
  then has to come from the WAV.
- `sampleStart` and `sampleEnd` are 0 on every layer of all these projects. Whether the MPC stores a trim there in any
  case is not known.
- `sliceIndex` 129 is the Slice setting "Pad", 128 is "All" (device checks below). Below 128 it is a slice from Chop
  Mode (207 layers in the Bible projects, none in our own).
- The sample rate is not in the project file. Berlin-34 mixes 44.1 kHz (68 samples) and 48 kHz (12); the rate is in
  the WAV header of each file under `<project>_[ProjectData]/`. Keys loop: 687760 frames at 48 kHz = 14.33 s = 8 bars
  at 134 BPM; at 44.1 kHz it would read 8.7 bars. The Bible WAVs include 32-bit float files.
- Per pad: `triggerMode`, `whichMuteGroup`, `muteTargets` (four values), `simultPlayTargets` (four values),
  `warpEnable`, `bpmLock` (BPM Sync), pad `tempo`, `stretchPercentage`, `monophonic`/`polyphony`, pad `coarseTune` and
  `fineTune`. Berlin-34 TrapSoul: all 16 pads mono, polyphony 1; Berlin-34 Orch Snares: `monophonic` false,
  polyphony 0. Bible: 897 pads mono or polyphony 1, 698 polyphony 0, 116 polyphony 16; polyphony 2–4 only in the
  Berlin projects (32 pads). `bpmLock` is true and `stretchPercentage` 100 on every pad in the projects. A kit lists
  up to 128 pads (21 in Bible D04 "The Ocean", track "Bass"); a `muteTargets` value above 16 was never seen.
- Sample loop per layer: `sliceInfo.LoopMode` (0 = Pad Loop off, 1–3 a direction; 1 on 243 Bible layers),
  `LoopStart`, `NumLoopRepeats` (Repeats), and on the layer `loop`, `loopMode`, `layerLoopModeOverridesSliceLoopMode`.
- Tune per layer: `coarseTune`, `fineTune`, `pitch` (not 0 on 351 Bible layers); per pad (not 0 on 26 Bible pads).
- Layers: up to 8 per pad, chosen by velocity or in turn/at random (`zonePlayTime`).
- Every sample has `metadata` with `key` and `tempo`:
  `{ "tempo": 134, "rootNote": 60, "tune": 0, "key": "D# Natural Minor" }`. It sits in the program's `samples[]` and
  in the project's `data.samples`; many Bible drum programs have no `samples[]` at all (B02 Final, C01 Loop Trigger
  Types), so only the project list has it. Sample names link the two.
- `key` is set for percussion one-shots too and varies between near-identical hits ("Snare Dyna Drag 1/2/3": D#, F#,
  A# minor). `C Major` with tempo 20 is the default (Berlin-34 TrapSoul kick, snare, hats; 234 Bible samples C Major).
  `tempo` is right for loops; one-shots mostly have 20 (434 samples) or 0 (355). `rootNote` 60 and `tune` 0
  everywhere: defaults. 160 samples have no `key`, 2 an empty one. The overview already lists "key in sample metadata"
  for the whole project by the stored name (`D# Natural Minor`), without `C Major`.

**Facts from the manuals** (MPC Live III / MPC XL User Guide v3.10.1, MPC Bible 3 rev 7)

- Sample Play: One Shot plays the whole sample, Note On plays as long as the note is held, Note Off plays the whole
  sample after release (User Guide p. 216). Toggle: each note switches the pad on or off; the note length plays no
  part, the next note on the pad stops it, and a looping toggle pad keeps playing after Stop (Bible C01 "Toggle
  Loops", pp. 841–845). In the Bible's example C01 "Loop Trigger Types" (all pads sample loop on) the note on pad
  loops while the note is held, the toggle pad until the next note, the one shot pad plays once.
- Pad Loop (Samples/Oscs, a button cycling Off, Forward, Reverse, Alternating): loops only with Sample Play Note On
  and Slice Pad; Forward repeats from the loop position to the end while the pad is held. Repeats sets how many times
  the loop plays, 0 = endless (User Guide pp. 219–220). Toggle is not named there, but loops (Bible C01, device).
- Mute group: 32 groups; the last pad played silences the other pads of its group, within one track. Mute targets:
  up to 4 pads that a pad silences, one way. Simultaneous Play: a pad also plays up to 4 other pads (p. 216).
- Mono: the manual says a mono pad mutes the other playing pads of the track (pp. 215–216). The device check below
  shows otherwise; the device counts.
- Key and BPM of a sample are detected by the MPC in Sample Edit and can be changed there (pp. 303–304).
- Nothing about the internal sample rate or about converting samples on load.

**Device checks** (grill phase)

- 2026-12-06, Berlin-34 copy, trigger modes set on A01–A03 and saved: Note On = 2, Note Off = 1, Toggle = 3; One Shot
  = 0 (every untouched pad).
- 2026-12-06, mute group: setting A15 and A16 to group 7 did not reach the file (`whichMuteGroup` stayed 0); the
  behaviour is taken from the manual, value 0 = off from the files (hats in group 1).
- 2026-12-06, mono: with A16 (`monophonic: true`) playing, hitting A01 does not stop A16. Mono acts on the pad
  itself only.
- 2026-12-06, warp: sequence tempo 134 → 100 with the 134 BPM keys loop (`warpEnable` and `bpmLock` on): the loop was
  not stretched; it played about 6 bars at its own speed (14.33 s at 100 BPM = 5.97 bars). Superseded by the check of
  2026-12-11; why it did not stretch here is not known (perhaps the tempo was changed while the sequence ran).
- 2026-12-09, mute target: A01 set to target A16 and saved → `muteTargets` `{ value0: 16, value1: 0, … }`. A value
  is the pad number counted from 1 (A01 = 1, A16 = 16); 0 means no target. Matches value 4 on pad A03 in the Bible
  projects (A04).
- 2026-12-09, slice: the Slice field of A13 shows "Pad", the file has `sliceIndex` 129. So 129 = Pad and, as the only
  other value seen, 128 = All (expansion kits, Berlin-32). 128 was not read on the device; any other value above 127
  is shown as unknown (D9).
- 2026-12-11, warp again: A16 in Track Edit, tab Samples/Oscs: Warp on, BPM Sync on, BPM 134, Algorithm Default
  (Super); in the file `warpEnable`, `bpmLock` true, pad `tempo` 134, `stretchPercentage` 100. Sequence tempo 100,
  pad hit with the sequence stopped: the loop played about 8 bars, pitch unchanged. Warp with BPM Sync stretches to
  the sequence tempo (as User Guide p. 221 and Bible p. 847 say). The manual places these fields per layer; the file
  stores them per pad.
- 2026-12-11, mute group again: A15 and A16 set to group 7; A15 playing, hitting A16 stops A15. Saved:
  `whichMuteGroup` 7 on both. The value is the group number, 0 = off. Why the save of 2026-12-06 did not keep it is
  not known.
- 2026-12-11, sample loop: switching the loop on for A03 in Samples/Oscs sets `sliceInfo.LoopMode` 0 → 1 (nothing
  else on the layer). With trigger mode toggle (3): one short tap loops on after release, the next tap stops it. With
  one shot: one tap plays the sample once, no loop. Both as in Bible C01. (A first try with toggle read as "loops while
  held" was a mistake in the test: A03 was taken to be one shot.) After that save `LoopMode` read 2, and the
  loop field showed an icon with arrows at both ends: Pad Loop has four modes (manual above), so 0 is off and 1–3 are
  directions, by the manual's order probably 1 Forward, 2 Reverse, 3 Alternating (not checked; the direction does
  not change the length).
- 2026-12-11, BPM Sync off on A16 and saved: `bpmLock` true → false. `bpmLock` is the BPM Sync switch.
- 2026-12-11, polyphony: Berlin-34 Orch Snares A01 (`monophonic` false, `polyphony` 0) shows "Poly".

**Decisions**

- **D1** Scope: how long a pad sounds and what cuts it off, plus the key and tempo stored with the sample. Envelope,
  filter, level, pan and automation stay out; automation is a follow-up. Pad tune belongs to 015 (its further levels);
  017 only marks that tune changes the length (D11). — _because_ that is the question from daily use (F1); the rest is
  a different question each.
- **D2** Shown in `get_sequence` and `get_material` only, in a block "Pad sound" under the drum grid, one line per pad
  that has a note in the shown range, sounds into it from an earlier note, or is selected with `pads` (016; with `pads` only the selected pads are in the result, so
  only they get a line). A kit
  with a pad that only sounds into the range is shown with its header and the block, not put on the line
  `No notes in this range: …`. Not in `get_overview`. — _because_ the line answers a question about these notes: in
  F1 the loop starts in bar 5 and the question is about bar 8, so a pad without notes in the range must show up when
  it still sounds there. A line per pad in the overview would cost space for every question; in a narrow call (016)
  the block is small, and a wide call shows the grid of all pads anyway.
- **D3** The line (examples, Berlin-34, Sequence 1 "Sequence 01", 8 bars, A16 note in bar 5, range bar 8):

  ```
  Pad sound:
  A16 Music Keys Lp 134 D# · 8 bars (14.3 s) · from bar 5, sounds into bar 8, runs 4 bars past the end · warp 134 BPM · one shot · mono · sample key D# Natural Minor, sample tempo 134
  A01 Kick · 0.17 s · one shot · mono
  ```

  The separator `·` keeps it apart from 016's `A01 Kick: no notes in bars 4–8`, which stays as it is. Pad names as
  in the grid.
  - **Length** of the played part (`End` − `Start` + 1; `End` 0 → the WAV's length) and the sample rate, in seconds;
    from one beat on also in bars and beats at the tempo of the sequence. With warp and BPM Sync on, the bars come
    from the pad tempo (`8 bars` for the keys loop at any sequence tempo) and the seconds from the sequence tempo.
    Warp on with BPM Sync off (stretch by `stretchPercentage`) is not checked: `length unknown (stretch)`. With
    layers that differ by more than a tenth the range (`0.20–0.80 s`), otherwise one value.
  - **Sounds into** whenever a note before the range still sounds at its start (D5), also when the pad has notes in
    the range. With layers of different length the longest counts and the line says `may sound into`.
  - **Past the end**: when a sound runs past the end of the sequence or of a clip, `runs 4 bars past the end`. Whether
    the MPC cuts it there or it carries into the next pass is not known and not worked out.
  - **Warp** with the pad tempo, only when on.
  - **Trigger mode**: `one shot`, `note on`, `note off`, `toggle`.
  - **Sample loop**: `loops` when `LoopMode` is not 0 and the pad can loop (note on or toggle, Slice Pad);
    `loops 4×` when Repeats is set.
  - **Voices**: `mono` (the next note on this pad cuts it), `poly` for polyphony 0, `poly 4` for a number.
  - **Mute group** with the other pads of the group (`mute group 1 with A03 Hat, A04 Hat 2`), **mute targets** and
    **simultaneous play** both ways (`cuts A16 Keys Lp`, `cut by A01 Kick`, `also plays A13 Bass (not counted)`,
    `played by A01 Kick`), only when set. Pads played through simultaneous play are not counted in "sounds into".
  - **Sample key** and **sample tempo** from the metadata, named as such (`sample key`), not as a finding of the
    output, with the stored name as in the overview (`D# Natural Minor`). `C Major`, an empty or missing key, tempo 0
    and tempo 20 are defaults and left out.

  — _because_ the assistant needs length, what ends it and what cuts it in one place; naming the source keeps a guess
  by the MPC from reading as a fact.

- **D4** The sample rate and, where `End` is 0, the length come from each sample's WAV file: on the device, or for a
  local project from `<project>_[ProjectData]/` next to it. Each file is read once and kept until it changes, so a
  call stays as fast as today (004/D4). A sample whose file is not found or not readable shows
  `length unknown (sample file not found)` and the rest of the line. A project fetched with `fetch` (only the `.xpj`)
  says once why lengths are missing. — _because_ the rate is not in the project and differs between samples; a fixed
  rate would be 9 % off for the samples that matter most (loops). The Lua API has `mpc.samples.GetSampleMetadata`;
  what it returns is not known (to check in [006](../006-probe-exporter-save/)).
- **D5** How long one note sounds, by trigger mode:
  - **one shot**: the length, also with sample loop on (device check 2026-12-11).
  - **note on**: the note length, at most the length; with sample loop on, the note length (with Repeats set, at
    most that many passes; how a pass is counted is not checked, so the line names `loops 4×` and leaves it there).
  - **note off**: the sound starts at the note's end and plays the length (`starts at note end`). With sample loop on
    nothing was known: `loops after note end, length unknown` (D9). Superseded by 023/D6: the MPC plays it once
    (device session 022), so the line says `starts at note end` either way.
  - **toggle**: every second note stops the pad, so whether it plays at a given point depends on the notes since the
    start. This is not worked out: `sounds into: unknown (toggle)`.
  - **mono** cuts at the next note on the same pad; with poly, every earlier note still sounding counts.

  For note on the line gives the range of note lengths in the shown notes (`notes 1/16–1/4 long`). "Sounds into"
  (D3) is worked out from these rules; mute groups, mute targets, simultaneous play and the envelope are not counted
  in, the line names them for the assistant to judge. The grid stays as it is (starts only). — _because_ the trigger
  mode decides whether the note length matters at all (Bible C01, User Guide p. 216); toggle and the next pass need
  counting over the whole song for a case not seen in the user's projects.

- **D6** Samples do not go into the key estimate; no rule in the code decides what a loop is. — _because_ a rule
  (warp, length, name) is wrong for the user's own recordings and other packs, silently; the assistant sees name,
  length, warp and sample key per pad and judges in the conversation, where a mistake can be corrected.
- **D7** Sample key is a hint: the tool descriptions say the stored key is detected by the MPC and is unreliable for
  percussion one-shots. The octave of a sample is not known (`rootNote` is the default 60) and is not shown. Metadata
  is looked up by sample name in the program's `samples[]`, then in the project's `data.samples`. — _because_ tonal
  one-shots (808, stabs, chops) need the key most, and the assistant judges from the name better than a fixed rule.
- **D8** No override of a sample's key in `mpc-bridge`. A lasting correction is made on the device in Sample Edit, in
  the sample name or in [018 Song notes](../018-song-notes/). — _because_ the MPC can change it itself.
- **D9** What 017 does not resolve is shown as unknown, not left out: a chop slice (`length unknown (slice 3)`), a
  trigger mode or `sliceIndex` value not seen before (`trigger mode 5 unknown`). Each is a follow-up in `ROADMAP.md`.
  — _because_ a missing field reads as "nothing there"; marked, the assistant can say it does not know.
- **D10** The tool descriptions say the length is the sample's, without envelope: an amp envelope may end the sound
  earlier. — _because_ the envelope is out of scope (D1), and the assistant must not read the length as the exact
  sound.
- **D11** A pad or layer with tune not 0 and warp off shows `tuned, length not adjusted`; a follow-up in
  `ROADMAP.md`. — _because_ a sample tuned down an octave plays twice as long, and 015 defers pad and layer tune.
  Replaced by [021/D1, D2](../021-tune-and-chop-length/requirements.md): the tune is worked into the length.

**Non-goals**

- Envelope, filter, level, pan, pad tune as pitch; automation (follow-up).
- Length of chop slices (follow-up, D9; done in [021/D3](../021-tune-and-chop-length/requirements.md)).
- Keygroup and plugin tracks: no pads.

**User-visible behaviour** (Berlin-34, Sequence 1 "Sequence 01", A16 triggered in bar 5)

```
get_sequence { "tracks": ["TrapSoul"], "pads": ["A16"], "bars": "8" }

### TrapSoul-Kit-JS Surreal 134 D#m · Drum kit, 16 pads · pads A16 Music Keys Lp 134 D# · 0 notes
A16 Music Keys Lp 134 D#: no notes in bar 8
Pad sound:
A16 Music Keys Lp 134 D# · 8 bars (14.3 s) · from bar 5, sounds into bar 8, runs 4 bars past the end · warp 134 BPM · one shot · mono · sample key D# Natural Minor, sample tempo 134
```

## Acceptance criteria

Tests in CI use the project files in the repo and made-up WAV headers; criteria marked _(local)_ use the Bible projects
and WAVs, which are not in the repo, _(device)_ the MPC.

- [x] The "Pad sound" block lists each pad with notes in the range, each pad sounding into it, and each selected pad;
      none in `get_overview` (D2).
- [x] Without `pads`, a kit whose only sound in the range comes from an earlier note is shown with header and block,
      not on the "no notes" line (D2).
- [x] Berlin-34, A16 note in bar 5, `bars: "8"`: `sounds into bar 8, runs 4 bars past the end`, with and without
      `pads` (D2, D3, D5).
- [x] Length from made-up headers: 48 kHz, 44.1 kHz, 32-bit float (extensible format); `End` − `Start` + 1; `End` 0
      from the WAV; layers that differ as a range; warp with BPM Sync in bars from the pad tempo, without BPM Sync
      `length unknown (stretch)` (D3, D4).
- [x] _(local)_ Bible B02 Final: shaker 12629 frames, hat `End` − `Start` + 1; metadata found in the project list (D3,
      D7).
- [x] _(device)_ Berlin-34 keys loop `8 bars (14.3 s)` at 134 BPM, rate read on the MPC (D3, D4).
- [x] A missing or broken WAV shows `length unknown (sample file not found)` and the rest; a fetched `.xpj` says why
      lengths are missing; each WAV is read once until it changes (D4).
- [x] Trigger mode named for the four values; an unseen value marked unknown (D3, D9).
- [x] Note lengths for note on; note off `starts at note end`, with loop unknown; toggle `sounds into: unknown` (D5).
- [x] Mono cuts at the next note on the pad; with poly earlier notes still count; `poly` for 0 (D3, D5).
- [x] Sample loop, mute group with members, mute targets and simultaneous play (`not counted`) shown, only when set
      (D3).
- [x] Sample key by its stored name and sample tempo named as sample metadata; C Major, empty or missing key, tempo 0
      and 20 left out; key estimate unchanged (D3, D6, D7).
- [x] A tuned pad or layer without warp shows `tuned, length not adjusted` (D11).
- [x] Tool descriptions: sample key detected by the MPC and unreliable for percussion; length without envelope (D7,
      D10).
- [x] A chop slice shows `length unknown`; follow-ups for chop slices, automation, tune and note off with loop in
      `ROADMAP.md` (D5, D9, D11).

## Outcome

- Built as designed. Spec check: 29 findings, 27 real. Build review (Opus, fresh context): two rounds, 13 findings, all
  real (among them: pads with an unknown end missing from the block, beat ranges like `0–2 beats`, a damaged header
  stream cached until the next save, hits shifted twice by the clip start).
- Decision after the build review (user): a missing sample folder is stated once; pad lines then show only what is
  known, without a carry-over line for every pad.
- Manual test passed on 2026-12-11 (second run; the first used the old code). Device: Berlin-34 keys loop
  `8 bars (14.3 s)`, A08 4 bars at 100 and 134 BPM; local: Bible B02 shaker 0.29 s (12629 frames).
- Follow-ups: polyphony 1 (does one voice cut like mono?), chop slices, automation, tuned pads, note off with Pad Loop.
