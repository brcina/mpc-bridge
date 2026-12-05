# 019 Clip play range

**Area:** code · **Version:** v1.1 · **Depends on:** 012 · **Design:** –

## Goal

The output shows exactly the notes the MPC plays in a clip, in the bars it plays them. Today it takes the clip start as
the beginning and ignores the loop start, so a clip whose start was moved shows the wrong bars and calls notes "not
played" that do play. Which notes count as played drives the key estimate, "outside the scale", "same notes as",
scene lengths and the overview, so the error spreads without anyone noticing.

Found in the grill phase of [016](../016-narrower-queries/) (2026-12-05); split off because it changes what counts as
played everywhere, not only the narrower queries.

## Open questions

- **Loop end after the clip end:** which end does the MPC play to? Berlin-35 scene 5 (drum kit, clip end bar 4, loop
  end bar 16): 6 audible notes today, 18 if the loop end counts. Also Berlin-35 scene 1 (DrumSynth, Lead) and
  Berlin-32 scene 4 (four clips, clip end bar 8, loop end bar 10). Device check.
- **Loop start after the clip start:** do the bars before the loop start play on the first pass only? Device check.
- **Clip without loop and a start after bar 1:** do notes before the start never play? Device check.
- **Arrange clips:** every Berlin-35 arrange clip loops bars 1–4 in an 8-bar sequence. Do bars 5–8 repeat bars 1–4
  in the song? `get_sequence` with bars 5–8 says "No notes in this range." today. Device check.
- **What "looped" means:** today a clip counts as looped only if loop is enabled and the loop end is before the clip
  end (`isLooped`); every clip in the sample projects has the loop enabled. When is "(looped)" shown?
- **Same notes:** the fingerprint is taken relative to the clip start. With a moved start, are two clips with the same
  loop but different starts the same? Related follow-up in `ROADMAP.md` ("Same notes as Bass" compares notes relative
  to the clip start).
- **Docs:** ADR 0003 (`[start, end)`), `GLOSSARY.md` ("Clip end") and `docs/xpj-format.md` §7.1 state today's rule;
  an ADR amendment is needed if the rule changes.

## Requirements

**Facts**

- Device check 2026-12-05 (copy of Berlin-34, scene 2, clip "Bass 1", start moved to bar 3, loop left at bars 1–8):
  stored as `startPulses` 7680, `endPulses` 30720, `loopStartPulses` 0, `loopEndPulses` 30720. The MPC plays bars 3–8
  once, then bars 1–8 in a loop (heard). Today's output shows `Clip "Bass 1" · bars 3–8` and the notes of bars 1–2 as
  "2 more notes past the clip end (not played)", though they play from the second pass on. Loop end equals clip end,
  so `isLooped` is false for this clip.
- No sample project in `test/fixtures/` has a clip start after bar 1. The saved device copy is kept locally as
  `samples/Berlin-34-clip-start.xpj` (not in the repo); it can become a fixture.

_Open: outcome of the grill phase._

## Acceptance criteria

- …

## Outcome

_After the build: findings, deviations._
