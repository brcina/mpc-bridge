# 017 Sample length and pad settings

**Area:** code (+ one read on the device for sample rates) · **Version:** v1.1 · **Depends on:** 012, 004 (built
after 016: same drum output) · **Design:** –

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

**Facts from the project file** (Berlin-28, -32, -34, -35 and 76 projects shipped with the MPC Bible 3 rev 7,
firmware 3.4–3.10)

- Every layer stores its sample's length in frames in `sliceInfo.End` (Berlin-34: for all 80 samples, file size =
  `End` × bytes per frame + a header of 684–712 bytes, checked on the device 2026-12-06).
- The sample rate is not in the project file. Berlin-34 mixes 44.1 kHz (68 samples) and 48 kHz (12); the rate is in
  the WAV header of each file under `<project>_[ProjectData]/`. Keys loop: 687760 frames at 48 kHz = 14.33 s = 8 bars
  at 134 BPM; at 44.1 kHz it would read 8.7 bars.
- A trimmed start is stored in one of two places, depending on the layer's `sliceIndex`: `sliceInfo.Start` (129,
  Slice "Pad"; Berlin-34 test 2026-12-06: start of A13 moved to the middle in Program Edit → 0 → 343850) or
  `sampleStart` (128, Slice "All"; Berlin-32, 44 layers in the Bible projects). Below 128, `sliceIndex` is a slice from Chop Mode (251 layers in the
  Bible projects, none in our own). `sampleEnd: 0` means "to the end".
- Per pad: `triggerMode`, `whichMuteGroup`, `muteTargets` (four values), `warpEnable`, `bpmLock`, pad `tempo`,
  `monophonic`/`polyphony`.
- Every sample in `program.samples[]` has `metadata` with `key` and `tempo` (Berlin-34, all 80 samples):
  `{ "tempo": 134, "rootNote": 60, "tune": 0, "key": "D# Natural Minor" }`. `key` is set for percussion one-shots too
  and varies between near-identical hits ("Snare Dyna Drag 1/2/3": D#, F#, A# minor). `tempo` is right for loops,
  mostly 0 or a default for one-shots ("Snare Dyna Drag 1": 154). `rootNote` 60 and `tune` 0 everywhere: defaults.
  The overview already lists "key in sample metadata" for the whole project, without `C Major`.

**Facts from the manual** (MPC Live III / MPC XL User Guide v3.10.1, MPC Bible 3 rev 7)

- Sample Play: One Shot plays the whole sample, Note On plays as long as the note is held, Note Off plays the whole
  sample after release (p. 216). The device (3.10.1.12) offers a fourth mode, Toggle, that the manual does not name.
- Mute group: 32 groups; the last pad played silences the other pads of its group, within one track. Mute targets:
  up to 4 pads that a pad silences, one way (p. 216).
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
  not stretched; it played about 6 bars at its own speed (14.33 s at 100 BPM = 5.97 bars). Why BPM Sync did not act is
  not known.
- 2026-12-09, mute target: A01 set to target A16 and saved → `muteTargets` `{ value0: 16, value1: 0, … }`. A value
  is the pad number counted from 1 (A01 = 1, A16 = 16); 0 means no target. Matches value 4 on pad A03 in the Bible
  projects (A04).
- 2026-12-09, slice: the Slice field of A13 shows "Pad", the file has `sliceIndex` 129. So 129 = Pad and, as the only
  other value seen, 128 = All (expansion kits, Berlin-32). 128 was not read on the device; any other value above 127
  is shown as unknown (D9).

**Decisions**

- **D1** Scope: how long a pad sounds and what cuts it off, plus the key and tempo stored with the sample. Envelope,
  filter, level, pan and automation stay out; automation is a follow-up. Pad tune belongs to 015 (its further levels).
  — _because_ that is the question from daily use (F1); the rest is a different question each.
- **D2** Shown in `get_sequence` and `get_material` only, one line per pad that has notes in the shown range, under the
  drum grid. Not in `get_overview`. — _because_ the line answers a question about these notes; 16 lines per kit in
  the overview would cost space for every question, and 016 narrows to the pads asked about.
- **D3** The line (examples, Berlin-34):

  ```
  A16 Keys Lp 134 D#: 8 bars (14.3 s), warp 134 BPM, one shot, sample key D# minor
  A01 Kick: 0.17 s, one shot, sample key D# minor
  ```

  - **Length** from the frames and the sample rate, minus a trimmed start or end, in seconds; from one beat on also in
    bars and beats at the tempo of the sequence. Warp does not change it (device check). With several layers the
    longest counts.
  - **Warp** with the pad tempo, only when on.
  - **Trigger mode**: `one shot`, `note on`, `note off`, `toggle`.
  - **Mute group** (`mute group 1`) and **mute targets** both ways (`cuts A16 Keys Lp`, `cut by A01 Kick`), only when
    set.
  - **Sample key** and **sample tempo** from the metadata, named as such (`sample key`), not as a finding of the
    output. Tempo only when not 0.

  — _because_ the assistant needs length, what ends it and what cuts it in one place; naming the source keeps a guess
  by the MPC from reading as a fact.

- **D4** The sample rate is read from the WAV header of each sample shown, over SSH, with one extra command per call,
  no cache. Without SSH (a local file) the length is `length unknown`. — _because_ the rate is not in the project and
  differs between samples; a fixed rate would be 9 % off for the samples that matter most (loops). The Lua API has
  `mpc.samples.GetSampleMetadata`; what it returns is not known (to check in [006](../006-probe-exporter-save/)).
- **D5** Note lengths count only for `note on` and `toggle`: the line then gives the range of note lengths in the
  shown notes (`notes 1/16–1/4 long`). The grid stays as it is (starts only). — _because_ with one shot and note off
  the whole sample plays whatever the note length.
- **D6** Samples do not go into the key estimate; no rule in the code decides what a loop is. Replaces the former D2
  ("only loops count"). — _because_ a rule (warp, length, name) is wrong for the user's own recordings and other
  packs, silently; the assistant sees name, length, warp and sample key per pad and judges in the conversation, where
  a mistake can be corrected.
- **D7** Sample key is a hint: the tool descriptions say the stored key is detected by the MPC and is unreliable for
  percussion one-shots. The octave of a sample is not known (`rootNote` is the default 60) and is not shown.
  — _because_ tonal one-shots (808, stabs, chops) need the key most, and the assistant judges from the name better
  than a fixed rule.
- **D8** No override of a sample's key in `mpc-bridge`. A lasting correction is made on the device in Sample Edit, in
  the sample name or in [018 Song notes](../018-song-notes/). — _because_ the MPC can change it itself.
- **D9** What 017 does not resolve is shown as unknown, not left out: a chop slice (`slice 3, length unknown`), a
  trigger mode or `sliceIndex` value not seen before (`trigger mode 5 unknown`). Each is a follow-up in `ROADMAP.md`.
  — _because_ a missing field reads as "nothing there"; marked, the assistant can say it does not know.

**Non-goals**

- Envelope, filter, level, pan, pad tune; automation (follow-up).
- Length of chop slices (follow-up, D9).
- Why warp with BPM Sync did not stretch the loop at another tempo.
- Keygroup and plugin tracks: no pads.

**User-visible behaviour** (Berlin-34, scene "Chorus")

```
get_sequence { "tracks": ["TrapSoul"], "pads": ["A16"] }

### TrapSoul-Kit-JS Surreal 134 D#m · Drum kit, 16 pads · pads A16 Keys Lp 134 D# · 1 note
…grid…
A16 Keys Lp 134 D#: 8 bars (14.3 s), warp 134 BPM, one shot, sample key D# minor, sample tempo 134
```

## Acceptance criteria

- [ ] Each pad with notes in the range has one line under the grid in `get_sequence` and `get_material`; none in
      `get_overview` (D2).
- [ ] Length: Berlin-34 keys loop `8 bars (14.3 s)` at 134 BPM with the rate from the header; a 44.1 kHz one-shot in
      seconds; a trimmed start (Berlin-34 copy, A13) shortens it; with layers the longest (D3, D4).
- [ ] Without SSH the line says `length unknown` and the rest is shown (D4).
- [ ] Trigger mode named for the four values; an unseen value marked unknown (D3, D9).
- [ ] Mute group and mute targets shown both ways, only when set (D3).
- [ ] Note lengths in the line for note on and toggle only (D5).
- [ ] Sample key and tempo named as sample metadata; tempo 0 left out; key estimate unchanged (D3, D6).
- [ ] Tool descriptions say the sample key is detected by the MPC and unreliable for percussion (D7).
- [ ] A chop slice shows `length unknown`; follow-ups for chop slices and automation in `ROADMAP.md` (D9).

## Outcome

_After the build: findings, deviations._
