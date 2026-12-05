# 015 Sounding pitch and pad settings

**Area:** code (+ one read on the device for sample lengths) · **Version:** v1.1 · **Depends on:** 012, 004 ·
**Design:** –

## Goal

The assistant gives advice on register ("play an octave lower"), harmony ("clashes with the bass") and timing ("the
loop still runs under the double kick") from what the song **sounds** like, not only from the note numbers in the
clips. Today it sees neither transposition and tuning of tracks, programs and pads, nor how long a pad sounds. Advice
can then be wrong without anyone noticing.

From daily use (2026-12-04):

- Lead and pad notes stood at D#0–A#0, i.e. bass register; the assistant had to ask whether the instrument shifts
  them. A tip to play "octave 4 instead of 5" rests on the written notes only.
- A loop on a drum pad (134 BPM, warped) is triggered once in bar 5. Whether it runs for 4 bars, is cut off by the
  next note or by a mute group, the assistant cannot tell.

## Open questions

- **What does "sounding pitch" mean for each program type?** Several layers can shift pitch: track transpose, program
  or pad `coarseTune`/`fineTune` (in the file for every pad and layer), layer `coarseTune`, `rootNote`/`keyTrackEnable`
  for keygroups, plugin parameters (octave, transpose, coarse) inside the plugin. Which of these act on top of each
  other, and which is shown where on the device?
- **Plugin parameters:** stored per plugin, with plugin-specific names (`Transpose`, `Coarse` seen once each in
  Berlin-34). Which plugins can be read at all; what does the assistant say for the rest ("shift unknown")?
- **Output:** written note plus sounding note ("D#0, sounds D#3"), the shift once in the track header, or both?
- **Key estimate and "outside the scale":** on the sounding pitch. What if the shift is unknown for one track?
- **Drum pads with tonal samples** (loops, keys): part of the key estimate? Root key from the sample name ("134 D#")
  or sample metadata?
- **Sample length:** `sampleEnd: 0` means "to the end", so the length is only in the WAV header under
  `<project>_[ProjectData]/`. Read the header over SSH per used sample (a few bytes each), cache it like the project?
  Shown in bars and beats at song tempo, taking start/end trim and warp (`warpEnable`, pad `tempo`) into account.
- **Pad settings:** which of trigger mode (one shot / note on), mute group, start/end/loop, tune, warp + original BPM,
  envelope, filter, level/pan are worth their space in the output, and in which tool (overview, `get_material`)?
- **Note length in the drum grid:** the grid shows starts only; needed together with the trigger mode.
- **Automation:** which parameters are automated (overview only counts events). Here or in its own spec?

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

- …
