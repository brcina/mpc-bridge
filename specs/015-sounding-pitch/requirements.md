# 015 Sounding pitch

**Area:** code · **Version:** v1.1 · **Depends on:** 012, 004 · **Design:** –

## Goal

The assistant gives advice on register ("play an octave lower") and harmony ("clashes with the bass") from the pitch
the song **sounds** at, not only from the note numbers in the clips. Today it sees no transposition of tracks,
programs and sequences. Advice can then be wrong without anyone noticing.

From daily use (2026-12-04): lead and pad notes stood at D#0–A#0, i.e. bass register; the assistant had to ask whether
the instrument shifts them. A tip to play "octave 4 instead of 5" rests on the written notes only.

Sample length, pad settings and the key of samples moved to
[017 Sample length and pad settings](../017-sample-length-pad-settings/) (split 2026-12-05).

## Open questions

- **Check on the device: does sequence transpose act on drum plugins** (`DrumSynth:Multi`)? It does not act on drum
  kits. Until known, D6 treats drum plugins like drum kits.
- **Check on the device: program transpose.** Is it offered anywhere on the device, and does it add to the others?
  Until known, it is added as provisional (D1).
- **Check on the device: what does `velocityScale` mean?** It is 1 on every track of every sample project. Factor on
  the played velocity, or something else? Decides how D2 shows it.
- **Further levels in the file** (after this spec, see D3): pad `coarseTune`/`fineTune` (in the file for every pad
  and layer), layer `coarseTune`, `rootNote`/`keyTrackEnable` for keygroups. Which of these act on top of each other,
  and which is shown where on the device?

## Requirements

**Facts from the sample projects**

- Track `transposition` (semitones) is set on real tracks. Berlin-34 as saved on 2026-12-04, the project from the
  finding: Keys +12, Pad +24. Pad is written at D#0–A#0 and sounds at D#2–A#2, above Bass 1 (D#1–A#1, transpose 0);
  today's output puts it an octave below the bass. Berlin-35: Bass −13, Sub −12 (same notes as Bass), Lead +12,
  Lead 2 −2 (no audible notes).
- Device check on 2026-12-05 (copy of Berlin-34, sequence transpose set to 16, stored as
  `sequences[].transposition: 16`): track and sequence transpose add up (Keys at +12 sounded clearly higher); sequence
  transpose also acts on the clips in the clip matrix; drum kits have no track transpose setting on the device, and
  sequence transpose does not act on them.
- Today only the track transposition is read from the file, and it is neither shown nor used. `program.transpose`,
  `sequences[].transposition` and `velocityScale` are not read; all are 0 or 1 in the sample projects.
- Shifting the notes by the track transposition leaves the key estimate for Berlin-35 at C# minor, but the fit drops
  from 0.87 to 0.62; only Bass (−13) changes pitch classes (computed by the review of this spec, 2026-12-05).
- Plugins store their own pitch parameters under plugin-specific names: `Transpose`, `Coarse`, `Octave A`/`Octave B`,
  `Sample Transpose`, `Sub-Octave` occur in the sample projects; their values are not checked.

**Decisions**

- **D1** Effective shift of a track = track `transposition` + `program.transpose` + `transposition` of the sequence.
  For scenes (material), the sequence is the selected one, as for scene timing today (012). Track and sequence
  transpose adding up is confirmed on the device; the program level is provisional. — _because_ it covers the common
  case completely without plugin parameters, and all three values are in the file.
- **D2** `velocityScale` is shown in the track header when not 1, as the stored factor (`velocity scale 0.8`), until
  the device check says what it means; `midiMonitorable` is not shown. — _because_ velocity scale changes dynamics,
  which matters for advice on loudness, but not pitch; MIDI monitoring changes neither sound nor key.
- **D3** This spec covers D1–D10 only; pad and layer tune and keygroup `rootNote` follow after the open questions are
  settled. — _because_ D1 fixes a real error with little code, the rest needs research.
- **D4** Note names stay written as entered. A shift that is not 0 appears in the track header
  (`### Pad · Plugin OPx-4 · preset "Osmocoat" · transpose +24 · plugin shift not read`) and in the range line, which
  gives both (`Range D#0–A#0, sounds D#2–A#2`). Chord names, "sounds like", key estimate and "outside the scale" use
  the shifted notes; the header says that chords and key include the transpose. — _because_ written notes match the
  MPC display and what the user types in (F3: "good as is"); the sounding range is one line per track, not per note,
  and gives register advice without the assistant adding the shift itself; harmony advice needs the shifted notes.
- **D5** Plugin tracks stay in the key estimate and "outside the scale", shifted by D1. Their header says
  `plugin shift not read` until the sounding pitch is measured (010). The server instructions tell the assistant to
  take the register from the "sounds" range and to ask whether the plugin shifts octaves before register advice on a
  plugin track. — _because_ most plugin shifts are whole octaves, which change register but not key; leaving plugin
  tracks out would make the estimate worse for every song to guard against a rare case. Asking is what the assistant
  already did right in F3.
- **D6** Drum tracks are never shifted and show no transpose: drum kits have no track transpose on the device, and
  sequence transpose does not act on them. Drum plugins (e.g. `DrumSynth:Multi`) are treated the same until the open
  device check says otherwise; where D6 and D5 both match, D6 wins. — _because_ that is what the device does for drum
  kits, and notes select pads in a drum program, so shifting them as pitch would name the wrong pad or a wrong key.
- **D7** Other track types: MIDI and CV tracks are treated like plugin tracks with `external shift not read` (the
  sound comes from outside gear); keygroup tracks say `keygroup tuning not read` (D3); audio tracks show no transpose;
  muted tracks stay out of the key estimate as today. — _because_ each type has a different unknown, and the header
  should name the one that applies.
- **D8** "Same notes as" keeps comparing written notes; when the effective shifts of the two tracks differ, the line
  says so: `Sub: same notes as Bass, but transpose −12 vs −13`. — _because_ comparing shifted notes would almost never
  match, and without the note the assistant takes a semitone clash for a clean doubling.
- **D9** The key set in Pad Perform counts as the sounding key of the song: "outside the scale" checks the shifted
  notes against it. A track whose shift is not a whole octave gets a warning in its header that pads in the Pad
  Perform scale sound outside it. When the whole song is transposed, the user sets Pad Perform to the new key; there
  is no automatic detection. — _because_ the check is there to find notes that sound wrong; the user transposes in
  octaves only so far, where nothing changes.
- **D10** The overview shows a shift that is not 0 in the track tag (`Pad (OPx-4, preset "Osmocoat", transpose +24)`).
  — _because_ the overview carries the key estimate (004), which D1 changes; without the tag the reason is not
  visible.

**Non-goals**

- Shifts inside a plugin (see the parameter names above). Researching them plugin by plugin is a lot of work for a
  partial answer; measuring the sounding pitch from audio covers every plugin at once. Moved to
  [010 Mixdown analysis](../010-mixdown-analysis/) (v4); until then D5 applies.
- Pad and layer tune, keygroup `rootNote` (D3): no criterion here.

## Acceptance criteria

- [ ] Berlin-34 (saved 2026-12-04): the Pad header shows `transpose +24` and `plugin shift not read`; its notes stay
      D#0–A#0 and its range line reads `Range D#0–A#0, sounds D#2–A#2`. The Keys header shows `transpose +12`.
- [ ] Berlin-34: the overview's track tags show `transpose +24` for Pad and `transpose +12` for Keys.
- [ ] Berlin-35: the headers of Bass, Sub and Lead show −13, −12 and +12; the Sub line reads
      `same notes as Bass, but transpose −12 vs −13`.
- [ ] A track with no shift, velocity scale 1 and no plugin has the same header and range line as today.
- [ ] A track at +12 in a sequence at +16 shows `transpose +28` (as in the device check); a project with +12 on the
      program adds that too (provisional, D1).
- [ ] A clip with C E G on a track at transpose +2 is named D major in `get_sequence`; the key estimate and the
      "outside the scale" line are the same in the overview, `get_sequence` and `get_material`.
- [ ] Every header with a shift says that chords and key include the transpose.
- [ ] Pad Perform D# minor, a track at +1 playing D# F# A#: the shifted notes are reported outside the scale, and the
      header warns that in-scale pads sound outside the key. A track at +12 gets no warning.
- [ ] A track with velocity scale 0.8 shows `velocity scale 0.8`; `midiMonitorable` appears nowhere.
- [ ] A plugin track shows `plugin shift not read` and counts for the key estimate; a MIDI or CV track shows
      `external shift not read`; a keygroup track shows `keygroup tuning not read`; an audio track shows no transpose.
- [ ] In a sequence at +16, a drum kit and a drum plugin track show no transpose; their pads, notes and the key
      estimate are unchanged.
- [ ] The server instructions tell the assistant to take the register from the "sounds" range and to ask about plugin
      or external octave shifts before register advice.
- [ ] `docs/xpj-format.md` describes `program.transpose`, `sequences[].transposition` and `velocityScale`
      (`transposition` is already there).
