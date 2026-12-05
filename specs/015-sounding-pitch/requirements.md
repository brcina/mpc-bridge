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

- **What does "sounding pitch" mean for each program type?** Beyond D1, several layers can shift pitch: pad
  `coarseTune`/`fineTune` (in the file for every pad and layer), layer `coarseTune`, `rootNote`/`keyTrackEnable` for
  keygroups, plugin parameters (octave, transpose, coarse) inside the plugin. Which of these act on top of each
  other, and which is shown where on the device?
- **Plugin parameters:** stored per plugin, with plugin-specific names (`Transpose`, `Coarse` seen once each in
  Berlin-34). Which plugins can be read at all? The goal is "shift as far as known, otherwise explicitly unknown", not
  a complete sounding pitch.
- **Tonal loops on drum pads:** decided in 017 which samples count for the key estimate; 015 uses that rule.

## Requirements

**Facts from the sample projects**

- Track `transposition` (semitones) is set on real tracks: Berlin-34 "Keys" +12 (the track from the finding above);
  Berlin-35 Bass −13, Sub −12, Lead +12, Lead 2 −2. `src/parse.ts` already reads it into the model, but nothing shows
  it or uses it, so the key estimate for Berlin-35 is probably off today (not recalculated yet).
- `program.transpose` and `sequences[].transposition` exist too, 0 in all sample projects. Whether the device adds
  the three up is not checked.
- `velocityScale` per track (1 everywhere) and `midiMonitorable` sit next to it.

**Decisions**

- **D1** Effective shift = track `transposition` + `program.transpose` + sequence `transposition`. Shown in the track
  header when not 0; the key estimate and "outside the scale" use the shifted notes. — _because_ it covers the most
  common case completely without any plugin parameters, and the value is already parsed.
- **D2** `velocityScale` is shown in the track header when not 1; `midiMonitorable` is not shown. — _because_ velocity
  scale changes dynamics, which matters for advice on loudness, but not pitch; MIDI monitoring changes neither sound
  nor key.
- **D3** Build D1 and D2 first; pad and layer tune, keygroup `rootNote` and plugin parameters follow after the open
  questions are settled. — _because_ D1 fixes a real error with little code, the rest needs research.
- **D4** Notes stay written as entered; the shift appears once in the track header (`Track 5 Keys · transpose +12`).
  Chord names, key estimate and "outside the scale" are computed on the sounding pitch, and the header says so. —
  _because_ written notes match the MPC display and what the user types in (F3: "good as is"), a sounding name per
  note doubles every line for information that is the same per track, and harmony advice needs the sounding pitch.
  Risk: the assistant has to add the shift itself for register advice.
- **D5** Plugin tracks stay in the key estimate and "outside the scale", shifted by the known value (D1). Their header
  says `plugin shift not read` until the plugin's own parameter can be read; the server instructions tell the
  assistant to ask whether the plugin shifts octaves before giving register advice on a plugin track. — _because_ most
  plugin shifts are whole octaves, which change register but not key; leaving plugin tracks out would make the
  estimate worse for every song to guard against a rare case (non-octave plugin transpose, not counted in the sample
  projects yet). Asking is what the assistant already did right in F3.

_Rest open: outcome of the grill phase._

## Acceptance criteria

- …
