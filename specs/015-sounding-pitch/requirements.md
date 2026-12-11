# 015 Sounding pitch

**Area:** code · **Version:** v1.1 · **Depends on:** 012, 004 · **Design:** [design.md](design.md)

## Goal

The assistant gives advice on register ("play an octave lower") and harmony ("clashes with the bass") from the pitch
the song **sounds** at, not only from the note numbers in the clips. Today it sees no transposition of tracks and
sequences. Advice can then be wrong without anyone noticing.

From daily use (2026-12-04): lead and pad notes stood at D#0–A#0, i.e. bass register; the assistant had to ask whether
the instrument shifts them. A tip to play "octave 4 instead of 5" rests on the written notes only.

Sample length, pad settings and the key of samples moved to
[017 Sample length and pad settings](../017-sample-length-pad-settings/) (split 2026-12-05).

## Open questions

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
- Further device checks on 2026-12-05 (same copy): sequence transpose does not act on the drum plugin
  (`DrumSynth:Multi`) either. On a keygroup track, the Transpose field in Track Edit › Global (user guide 3.10,
  p. 214) is stored as `program.keygroup.transpose` and is a level of its own: after loading the instrument
  "Inst-Bass-F9 Brazil Bass 124", the track field showed 3, Global showed 12 (it came with the instrument), and a note
  sounded +15. The two add up. (An earlier save had written 3 to both fields at once; not explained, the later check
  decides.) Plugin programs have no such field.
  Top-level `program.transpose` stayed 0 throughout and is not offered on the device as far as known. Track Velocity
  70 % is stored as `velocityScale: 0.7` (a factor; the user guide, p. 147: 50 % plays at half the recorded velocity,
  200 % twice, capped at 127).
- Today only the track transposition is read from the file, and it is neither shown nor used.
  `sequences[].transposition` and `velocityScale` are not read.
- Shifting the notes by the track transposition leaves the key estimate for Berlin-35 at C# minor, but the fit drops
  from 0.87 to 0.62; only Bass (−13) changes pitch classes (computed by the review of this spec, 2026-12-05).
- Plugins store their own pitch parameters under plugin-specific names: `Transpose`, `Coarse`, `Octave A`/`Octave B`,
  `Sample Transpose`, `Sub-Octave` occur in the sample projects; their values are not checked.

**Decisions**

- **D1** Effective shift of a track = track `transposition` + `program.keygroup.transpose` (keygroup tracks only) +
  `transposition` of the sequence; all three add up on the device. For scenes (material) and the overview, the sequence
  is the one selected on the MPC (as when no sequence is asked for); sequence transpose acts on clips too.
  `program.transpose` is not used. — _because_ it covers the common case completely without plugin parameters, and a
  keygroup instrument can bring its own transpose with it.
- **D2** Track Velocity is shown in the track header when not 100 %, in percent as on the device (`velocity 70%`,
  from `velocityScale` 0.7, rounded); `midiMonitorable` is not shown. — _because_ velocity scale changes dynamics,
  which matters for advice on loudness, but not pitch; MIDI monitoring changes neither sound nor key.
- **D3** This spec covers D1–D10 only; pad and layer tune and keygroup `rootNote` follow after the open questions are
  settled. — _because_ D1 fixes a real error with little code, the rest needs research.
- **D4** Note names stay written as entered. A shift that is not 0 appears in the track header
  (`### Pad · Plugin OPx-4 · preset "Osmocoat" · transpose +24 (chords and key include it) · 30 notes`) and in the range line, which
  gives both (`Range D#0–A#0, sounds D#2–A#2`). Chord names, "sounds like", key estimate and "outside the scale" use
  the shifted notes; the header says that chords and key include the transpose. — _because_ written notes match the
  MPC display and what the user types in (F3: "good as is"); the sounding range is one line per track, not per note,
  and gives register advice without the assistant adding the shift itself; harmony advice needs the shifted notes.
- **D5** Plugin tracks stay in the key estimate and "outside the scale", shifted by D1. What is not read is said
  once per result, not per track: one line names the tracks whose shift inside the plugin is not read
  (`Pitch not read: shifts inside plugins (Bass 1, Keys, Pad)`), until the sounding pitch is measured (010). The server
  instructions tell the assistant to take the register from the "sounds" range and to ask whether the plugin shifts
  octaves before register advice on such a track. — _because_ most plugin shifts are whole octaves, which change
  register but not key; leaving plugin tracks out would make the estimate worse for every song to guard against a
  rare case. Asking is what the assistant already did right in F3. One line instead of a note in every header saves
  space while nothing changes about what is read (decided with the design, 2026-12-05).
- **D6** Drum tracks, drum kits and drum plugins (e.g. `DrumSynth:Multi`) alike, are never shifted and show no
  transpose; where D6 and D5 both match, D6 wins. — _because_ that is what the device does: drum kits have no track
  transpose, and sequence transpose acts on neither.
- **D7** Other track types: MIDI and CV tracks are treated like plugin tracks and listed under `external gear` (the
  sound comes from outside gear); keygroup tracks are listed under `keygroup tuning` (D3); audio tracks show no
  transpose; muted tracks stay out of the key estimate as today. — _because_ each type has a different unknown, and the
  line should name the one that applies.
- **D8** "Same notes as" keeps comparing written notes; when the effective shifts of the two tracks differ, the line
  says so: `Sub: same notes as Bass, but transpose -12 vs -13`. — _because_ comparing shifted notes would almost never
  match, and without the note the assistant takes a semitone clash for a clean doubling.
- **D9** The key set in Pad Perform counts as the sounding key of the song: "outside the scale" checks the shifted
  notes against it. A track whose shift is not a whole octave gets a warning under its header that pads in the Pad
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

- [x] Berlin-34 (saved 2026-12-04): the Pad header shows `transpose +24`; its notes stay
      D#0–A#0 and its range line reads `Range D#0–A#0, sounds D#2–A#2`. The Keys header shows `transpose +12`.
- [x] Berlin-34: the overview's track tags show `transpose +24` for Pad and `transpose +12` for Keys.
- [x] Berlin-35: the headers of Bass, Sub and Lead show −13, −12 and +12; the Sub line reads
      `same notes as Bass, but transpose -12 vs -13`.
- [x] A track with no shift, velocity 100 % and no plugin has the same header and range line as today.
- [x] A track at +12 in a sequence at +16 shows `transpose +28` (as in the device check); a keygroup track at +3
      with Global transpose +12 shows `transpose +15` (as in the device check).
- [x] A clip with C E G on a track at transpose +2 is named D major in `get_sequence`; the key estimate and the
      "outside the scale" line are the same in the overview, `get_sequence` and `get_material`.
- [x] Every header with a shift says that chords and key include the transpose.
- [x] Pad Perform D# minor, a track at +1 playing D# F# A#: the shifted notes are reported outside the scale, and the
      header warns that in-scale pads sound outside the key. A track at +12 gets no warning.
- [x] A track with `velocityScale` 0.7 shows `velocity 70%`; `midiMonitorable` appears nowhere.
- [x] One line per result lists the shown tracks whose pitch is not read, by kind: `shifts inside plugins`,
      `keygroup tuning`, `external gear` (MIDI, CV); no track header carries it. Plugin tracks still count for the key
      estimate; audio and drum tracks are not listed; with none to list, the line is absent.
- [x] In a sequence at +16, a drum kit and a drum plugin track show no transpose; their pads, notes and the key
      estimate are unchanged.
- [x] The server instructions tell the assistant to take the register from the "sounds" range and to ask about plugin
      or external octave shifts before register advice.
- [x] `docs/xpj-format.md` describes `sequences[].transposition`, `velocityScale` and
      `program.keygroup.transpose` as found here (`transposition` is already there).

## Outcome

- Built as designed. Spec check: 19 findings, 11 real. Build review (Opus, fresh context): two rounds, 12 findings, all
  real; among them the overview using the selected sequence's transpose for every sequence block (the spec's own
  clarification was wrong and was corrected).
- Manual test passed on 2026-12-11. The velocity test failed first because the velocity was changed in other fields;
  the assistant then claimed a track velocity cannot be seen at all. Fixed: the server instructions explain the
  `velocity N%` part and that its absence means 100 %; values above 100 % are tested.
- Changes after the user's review: server instructions grouped into three paragraphs; README section "What is not
  read"; `docs/xpj-format.md` says MIDI and CV track transpose is read (User Guide 3.10.1 pp. 120–121).
- Follow-ups: transpose split (track vs sequence) in the header; assistant texts as a generated document, then
  shortened after measuring the output.
