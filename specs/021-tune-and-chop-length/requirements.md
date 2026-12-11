# 021 Length of tuned pads and chop slices

**Area:** code · **Version:** v1.1 · **Depends on:** 017 · **Design:** – (small, follows 017's design)

## Goal

The "Pad sound" block gives the real length for two kinds of pads that 017 left open: a pad or layer tuned with Warp
off, which plays faster or slower like tape, and a pad that plays a Chop slice. Both are common in sampled beats (a
pitched-down vocal chop, a sliced loop); today the length is wrong (tuned) or unknown (slice), so advice about what
overlaps or what is cut can be wrong.

From [Follow-ups C](../../ROADMAP.md#c--device-questions-research-first-then-one-device-session), settled by research on
2026-12-11 without a device test.

## Open questions

None. One assumption is checked by ear in the manual test (D1: pad tune and layer tune add up).

## Requirements

**Facts**

- With Warp off, Semi (±36) and Fine (±99 cents) "affect the length of the sample"; tuning "is actually changing the
  speed of the sample". With Warp on, length and pitch are independent. (User Guide 3.10.1 p. 220; MPC Bible 3 rev 7
  p. 251.) The factor 2^(−semitones/12) follows from playing at another speed; the manuals do not state it.
- A layer stores `coarseTune` (semitones), `fineTune` (cents) and `pitch`; `pitch` equals `coarseTune + fineTune/100`
  in all 193,664 layers of the Bible, sample and cached projects. The pad (instrument) stores its own `coarseTune` and
  `fineTune` (values like 1 and 90 seen).
- Chop slice bounds are in the sample's WAV file, not in the project: chunk `atem` is JSON with `"Num slices"` and
  `"Slice N": {"Start", "End", …}` in frames; chunk `slic` holds the same in binary. A layer with `sliceIndex` N (below 128) plays `"Slice N"`; its own `sliceInfo` covers the whole file. All 214 such layers in the Bible projects resolve
  this way. `End` equals the next slice's `Start` in 163 of 199 neighbouring pairs, so it is taken as the first frame
  after the slice (one frame either way).
- `atem` is up to 11.9 KB; in 27 of 2,317 Bible WAVs the `data` chunk starts after byte 4,096, the number of bytes 017
  reads, so their length is unknown today.

**Decisions**

- **D1** Tune with Warp off: a layer plays
  `semitones = program tune + pad tune + layer pitch`, where program tune is the drum program's
  `coarseTune + fineTune/100` (Program Edit, for the whole kit) and pad tune the instrument's; its length is the sample
  length × 2^(−semitones/12). With Warp on, tune does not change the length. The three levels are assumed to add up;
  the manual test checks it by ear. — _because_ the manuals say tune changes speed and length with Warp off. The
  program level was found in the manual test (2026-12-11): a kit tune of +12 is stored as `program.drum.coarseTune`
  and was ignored at first.
- **D2** The "Pad sound" line shows the tune as a part after the length: `tune -3`, `tune +0.7` (semitones, up to two
  decimals, no trailing zeros; the same signs as `transpose`); layers with different tune show the range,
  `tune -3 to +2`. With Warp on the part is
  left out, as tune does not change the length and drum notes have no pitch the output reasons about. The note
  `tuned, length not adjusted` goes away. Changes 017/D11. — _because_ the assistant should know why a pad is longer or
  shorter than its sample.
- **D3** Chop slice: the length of `"Slice N"` from the sample's `atem` chunk is `End − Start` frames; then tune and
  warp as for any layer. When the file has no `atem` chunk or no `"Slice N"`, the length stays unknown:
  `length unknown (slice 3 not in the sample file)`. Changes 017/D9. — _because_ the bounds are in the file.
- **D4** The first 16,384 bytes of every sample file are read instead of 4,096, locally and over SSH. — _because_ the
  `atem` chunk and, in some files, the `data` chunk lie past 4,096 bytes; 16 KB covers all Bible files. The SSH read
  moves four times as many bytes, once per saved project.
- **D5** Sample caches written before 021 are read again once (the cache gets a version). — _because_ they lack the
  slice bounds.

**Non-goals**

- Tune of single notes from 16 Levels (follow-up "16 Levels").
- Keygroup programs, Warp's own stretch modes, Pad Loop inside a slice.

User-visible behaviour, e.g.:

```text
Pad sound:
  A03 "Vox Chop": 1 beat (0.43 s) · tune -3 · one shot · poly
  A05 "Loop": 2 beats (0.95 s) · one shot · poly
```

## Acceptance criteria

- [x] D1: a layer tuned −12 with Warp off is twice as long as its sample; program, pad and layer tune add up; with
      Warp on the length is unchanged (test).
- [x] D2: the tune part with one value and with a range; no part with Warp on; no `tuned, length not adjusted` (test).
- [x] D3: a chop layer gets the length of its slice from the `atem` chunk; a file without the slice gives
      `length unknown (slice N not in the sample file)` (test, also with a Bible-like WAV header).
- [x] D4: a WAV whose `data` chunk starts after byte 4,096 has a length (test); the SSH script reads 16,384 bytes.
- [x] D5: a cache without the version is read again (test).
- [x] Manual test in `manual-test.md` passed for the tuned pad; the sliced loop on the MPC is postponed (follow-up).

## Outcome

- Manual test: the kit tune of a drum program (`program.drum.coarseTune`, `fineTune`) was not read at first; it is a
  third level that adds to pad and layer tune (heard: kit +12 with layer −12 sounds like 0). Added to D1.
- Manual test 3 (a loop chopped on the device) postponed; the slice lengths are checked against the 214 chop layers of
  the Bible projects. Follow-up in `ROADMAP.md`.
- AI review: slices were dropped when the data chunk lay past the bytes read; a slice with `End` not after `Start`
  gave a zero or negative length; a float rest showed `tune 0`. Fixed. Deferred: a bad slice ends the slice list
  (follow-up).
