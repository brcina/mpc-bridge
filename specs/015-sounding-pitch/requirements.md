# 015 Sounding pitch

**Area:** code · **Version:** v1.1 · **Depends on:** 012, 004 · **Design:** –

## Goal

The assistant gives advice on register ("play an octave lower") and harmony ("clashes with the bass") from the pitch
the song **sounds** at, not only from the note numbers in the clips. Today it sees no transposition or tuning of
tracks, programs and pads. Advice can then be wrong without anyone noticing.

From daily use (2026-12-04): lead and pad notes stood at D#0–A#0, i.e. bass register; the assistant had to ask whether
the instrument shifts them. A tip to play "octave 4 instead of 5" rests on the written notes only.

Sample length, pad settings and the key of samples moved to
[017 Sample length and pad settings](../017-sample-length-pad-settings/) (split 2026-12-05).

## Open questions

- **What does "sounding pitch" mean for each program type?** Several layers can shift pitch: track transpose, program
  or pad `coarseTune`/`fineTune` (in the file for every pad and layer), layer `coarseTune`, `rootNote`/`keyTrackEnable`
  for keygroups, plugin parameters (octave, transpose, coarse) inside the plugin. Which of these act on top of each
  other, and which is shown where on the device?
- **Plugin parameters:** stored per plugin, with plugin-specific names (`Transpose`, `Coarse` seen once each in
  Berlin-34). Which plugins can be read at all? The goal is "shift as far as known, otherwise explicitly unknown", not
  a complete sounding pitch.
- **Output:** written note plus sounding note ("D#0, sounds D#3"), the shift once in the track header, or both?
- **Key estimate and "outside the scale":** on the sounding pitch. What if the shift is unknown for one track?
  Leaving the track out silently would distort the estimate.
- **Tonal loops on drum pads:** decided in 017 which samples count for the key estimate; 015 uses that rule.

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

- …
