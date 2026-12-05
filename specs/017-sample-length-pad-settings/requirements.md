# 017 Sample length and pad settings

**Area:** code (+ one read on the device for sample lengths) · **Version:** v1.1 · **Depends on:** 012, 004 ·
**Design:** –

## Goal

The assistant gives advice on timing ("the loop still runs under the double kick") and on tonal samples from how a
pad **sounds**: how long it plays, whether the next note or a mute group cuts it off, and which key the sample is in.
Today it only sees when a pad starts and how loud.

From daily use (2026-12-04): a loop on a drum pad (134 BPM, warped) is triggered once in bar 5. Whether it runs for 4
bars, is cut off by the next note or by a mute group, the assistant cannot tell.

Split off from [015](../015-sounding-pitch/) on 2026-12-05.

## Facts from the project file

Every sample in `program.samples[]` has `metadata` (Berlin-34, all 80 samples):

```json
"name": "TrapSoul-Music-JS Surreal Keys Lp 134 D#",
"metadata": { "tempo": 134, "rootNote": 60, "tune": 0, "key": "D# Natural Minor" }
```

- `key`: set for every sample, matches the name for the loops. Percussion one-shots get a key too, and it varies
  between near-identical hits ("Snare Dyna Drag 1/2/3": D#, F#, A# minor): a detector guessing on noise.
- `tempo`: original BPM; right for loops, mostly 0 for one-shots.
- `rootNote` is 60 and `tune` is 0 for all 80: defaults, not a detected pitch. The octave of a sample is not in the
  project.
- `sampleEnd: 0` means "to the end", so the length is only in the WAV header under `<project>_[ProjectData]/`.
- Per pad: `triggerMode`, `whichMuteGroup`, `warpEnable`, pad `tempo`.

## Open questions

- **Sample length:** read the WAV header over SSH per used sample (a few bytes each), cache it like the project?
  Shown in bars and beats at song tempo, taking start/end trim and warp (`warpEnable`, pad `tempo`) into account.
- **Pad settings:** which of trigger mode (one shot / note on), mute group, start/end/loop, tune, warp + original BPM,
  envelope, filter, level/pan are worth their space in the output, and in which tool (overview, `get_material`)?
- **Note length in the drum grid:** the grid shows starts only; needed together with the trigger mode.
- **Automation:** which parameters are automated (overview only counts events). Here or in its own spec?
- **Where does `key` come from?** Detected by the MPC or taken from the sample pack's metadata? Is it the value shown
  in Sample Edit, and can it be changed there? Check on the device: Sample Edit for the keys loop and for "Snare Dyna
  Drag 1" should show D# minor for both.
- **"Loop" signal for the key estimate:** `tempo > 0` plus warp on or a key in the name. Check against the sample
  projects: "Snare Dyna Drag 1" has `tempo` 154.

## Requirements

**Decisions**

- **D1** Show `key` and `tempo` of the sample for every **used** pad, marked as an estimate from the sample metadata.
  The server instructions say the key is unreliable for percussion one-shots. — _because_ tonal one-shots (808,
  keys stab, vocal chop) need it most; the assistant judges from the name better than a fixed rule in the code, and
  one short field per used pad costs little.
- **D2** Only loops count for the key estimate. — _because_ the estimate is computed in code and needs a fixed signal;
  counting every snare would make it worse. Tonal one-shots are then missing from the estimate, which is the honest
  trade-off.
- **D3** The octave of a sample is reported as unknown. — _because_ `rootNote` is always the default 60.
- **D4** No way to override a sample's key in `mpc-bridge` here. A correction holds for the conversation; a lasting
  one goes on the device (if `key` can be edited there), into the sample name, or into
  [018 Song notes for the assistant](../018-song-notes/). — _because_ no finding shows the need yet.

_Rest open: outcome of the grill phase._

## Acceptance criteria

- …
