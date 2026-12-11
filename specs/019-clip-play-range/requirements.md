# 019 Clip play range

**Area:** code · **Version:** v1.1 · **Depends on:** 012 · **Design:** [design.md](design.md)

## Goal

The output shows exactly the notes the MPC plays in a clip, in the bars it plays them. Today it takes the clip start as
the beginning and ignores the loop start, so a clip whose start was moved shows the wrong bars and calls notes "not
played" that do play. Which notes count as played drives the key estimate, "outside the scale", "same notes as",
scene lengths and the overview, so the error spreads without anyone noticing.

Found in the grill phase of [016](../016-narrower-queries/) (2026-12-05); split off because it changes what counts as
played everywhere, not only the narrower queries.

## Open questions

None left after the grill phase (2026-12-11); answered in D1–D7.

## Requirements

**Facts**

- Device check 2026-12-05 (copy of Berlin-34, scene 2, clip "Bass 1", start moved to bar 3, loop left at bars 1–8):
  stored as `startPulses` 7680, `endPulses` 30720, `loopStartPulses` 0, `loopEndPulses` 30720. The MPC plays bars 3–8
  once, then bars 1–8 in a loop (heard). Today's output shows `Clip "Bass 1" · bars 3–8` and the notes of bars 1–2 as
  "2 more notes past the clip end (not played)", though they play from the second pass on. Loop end equals clip end,
  so `isLooped` is false for this clip.
- No sample project in `test/fixtures/` has a clip start after bar 1 with notes (Berlin-35 scene 5 "Lead 2" starts at
  bar 141 but has none). The saved device copy is kept locally as `samples/Berlin-34-clip-start.xpj` (not in the
  repo); it can become a fixture.
- Sources (MPC Live III / XL User Guide 3.10.1, p. 193; MPC Bible 3 Rev 7, p. 1495–1499): the clip screen has the
  fields Start, Loop Start, Loop Length and Loop on/off, and the buttons Set Start and Set End; there is no End field.
  Playback runs from Start to the loop end once, then repeats Loop Start to loop end until stopped (Bible, example with
  Start before Loop Start). Loop off is described only as "for one shots". Clips in a scene loop independently.
- Device check 2026-12-11 (Berlin-35, scene 5, clip "TrapSoul-Kit-JS Hearts 120 F#m", stored clip end bar 4, loop end
  bar 16): the screen shows Loop Length 16 bars, and the drums play on past bar 4 (heard). Setting Loop Length to 12
  changes only `loopEndPulses` (61440 → 46080); `endPulses` stays at 15360. Tapping Set End at the playhead 5.4.000
  sets both `endPulses` and `loopEndPulses` to 18240. So with loop on, `endPulses` is a stored value the screen does not
  show; the loop end is the end that plays.
- Device check 2026-12-11 (copy of Berlin-34, scene 2, "Bass 1", start bar 3, loop bars 1–8, loop switched off): only
  `loop` changes in the file (true → false). The bass starts at bar 3 and stops after bar 8 (heard). Clip end and loop
  end are both bar 8 here, so this does not tell which of the two ends a clip with loop off.
- Device check 2026-12-11 (Berlin-35, Arrange, sequence loop bars 1–4 switched off): bars 5–8 play the notes stored
  there, which differ from bars 1–4 (heard). Setting the sequence loop to bars 1–8 changes the loop of every Arrange
  clip to bars 1–8 as well (saved file): changing the sequence loop is copied into the Arrange clips. Not every file
  shows the copy: in Berlin-28 and Berlin-32-locators the sequence loop is off and the Arrange clips loop over the whole
  sequence. Either way it is not a clip loop that plays.
- Device check 2026-12-11 (Berlin-35, scene 5, clip "TrapSoul-Kit-JS Hearts 120 F#m", clip end bar 4, loop end bar
  16, loop switched off): the clip stops after bar 4 (heard). With loop off, `endPulses` is the end that plays,
  although the screen does not show it.

**Decisions**

- **D1** Scene clip, loop on: the played range is `[min(start, loop start), loop end)`; `endPulses` does not count.
  The first pass runs from start to loop end, then loop start to loop end repeats. The clip line shows the first pass
  when it differs from the loop: `Clip "Bass 1" · bars 3–8 once, then 1–8 looped`; otherwise
  `Clip "TrapSoul…" · bars 1–16 looped`. Every clip with loop on now shows "looped", also the common case loop end =
  clip end, which today shows no mark; the clip line of almost every clip changes. — _because_ device checks 2026-12-05
  and 2026-12-11, and the MPC Bible.
- **D2** Scene clip, loop off: the played range is `[start, endPulses)`, once, then silence. The clip line shows
  `Clip "Bass 1" · bars 3–8 once`. — _because_ device checks 2026-12-11 (stops at `endPulses`, bars before the start do
  not play).
- **D3** Arrange clip: the played range is `[start, endPulses)`; the clip's loop fields are ignored, so bars past the
  sequence loop show their notes instead of counting them as not played. The sequence header names the sequence loop when it is on
  (`sequence loop bars 1–4`), since it decides what is heard while the sequence plays in a loop, not what the song
  contains. — _because_ device check 2026-12-11: the Arrange clip loop copies the sequence loop, and bars past it play
  their own notes.
- **D4** Notes outside the played range stay out of all song content (ADR 0003, now with the range from D1–D3) and are
  counted as today: `N more notes outside the played bars (not played)`, which covers notes before the start as well.
  A note belongs to the range by its start, as today; its length is not cut at the range end. Checked in the device
  session 022: the MPC cuts a note at the loop end (built in 023/D1), and a note that starts before the range does not
  sound (as here).
- **D4a** Ranges no decision covers are shown as unknown, not guessed (CONTRIBUTING "Unknown stays visible"): loop start
  at or after loop end, start at or after loop end with loop on, start at or after `endPulses` with loop off, and an
  Arrange clip with start after 0 (no fixture, not checked on the device). The clip line says `bars unknown (start bar 3
after loop end bar 2)`, the notes are shown in full with a note that the played part is unknown. Each gets a
  follow-up.
- **D5** "Same notes as": two clips count as the same only if they sound the same at the same place: the same notes at
  the same positions in the clip, and the same playback (loop on or off, start, loop start, loop end, and `endPulses`
  with loop off). A copy shifted by some bars is not the same and shows its own notes. — _because_ comparing relative
  to the range start (today) leaves out the notes of a shifted copy and shows it with the other clip's bars; a shifted
  copy does not occur in the sample projects, so naming an offset is not worth the logic. Closes the follow-up "Same
  notes as Bass compares notes relative to the clip start" in `ROADMAP.md`.
- **D5a** `bars` in `get_material` means bars of the clip as the MPC grid numbers them, not playing time. For
  `bars 3–8 once, then 1–8 looped`, `bars 1–2` shows clip bars 1–2; the loop line names loop start to loop end
  (`Clip loops bars 1–8`); a request counts as past the end only when its start is after the last bar the clip plays
  and the clip does not loop. — _because_ the user reads bar numbers off the grid.
- **D6** Everything that uses the played range takes it from D1–D3: key estimate, "outside the scale", "same notes
  as", bar selection in `get_material` and `get_sequence`, the overview, and the length of a scene. A scene has no
  length of its own on the MPC (MPC Bible p. 1411); the output gives the last bar any of its clips plays, as today
  (`ceil(max range end / bar)`), and calls it `longest clip N bars`, not a scene length.
- **D7** Docs: ADR 0003 gets an amendment with the range from D1–D3; `GLOSSARY.md` ("Clip end", "Audible note",
  "Note": time counts from the start of the clip's content, not from the clip start; "Fingerprint" and "Same notes"
  after D5) and `docs/xpj-format.md` §7.1 follow. `samples/Berlin-34-clip-start.xpj` becomes a fixture (moved start, loop on).

## Acceptance criteria

- [x] Berlin-34 clip-start fixture, scene 2, "Bass 1": the clip line reads `bars 3–8 once, then 1–8 looped`; the notes of
      bars 1–2 are shown and counted, not reported as not played. (D1)
- [x] Berlin-35 scene 5, "TrapSoul-Kit-JS Hearts 120 F#m": the clip line reads `bars 1–16 looped`, and all 18 notes in
      bars 1–16 are shown (6 today). Berlin-35 scene 1: clip "DrmSynth 1" (track DrmSynth) reads `bars 1–8 looped` with 45
      notes (13 today), clip "Lead 1" (track Lead) `bars 1–8 looped` with 13 notes (6 today). Berlin-32 scene 4: the four
      clips read `bars 1–10 looped`. (D1)
- [x] Loop off, derived from the clip-start fixture (`loop` false): `bars 3–8 once`, notes before bar 3 count as not
      played. Derived from Berlin-35 scene 5 TrapSoul (`loop` false): `bars 1–4 once`, the notes of bars 5–16 count as not
      played. (D2)
- [x] Berlin-35 Sequence 01: `get_sequence` with bars 5–8 shows the notes stored there, and they are not counted as not
      played; the sequence header shows `sequence loop bars 1–4`. (D3)
- [x] A derived clip with start after loop end shows `bars unknown (…)` and all its notes. (D4a)
- [x] The line for notes outside the played range reads `N more notes outside the played bars (not played)`. (D4)
- [x] Two clips with the same notes and loop but different starts, and two clips with the same notes shifted by two bars,
      are not reported as "same notes as"; each shows its own notes. (D5)
- [x] Clip-start fixture, `get_material` scene 2 with `bars 1–2`: shows the bass notes of clip bars 1–2 and the line
      `Clip loops bars 1–8`. (D5a)
- [x] Key estimate for Berlin-35 scene 1 includes the "Lead 1" notes of bars 5–8. Overview: Berlin-35 scene 1 reads
      `longest clip 8 bars` (`4 bars` today), scene 5 `longest clip 16 bars` (`8 bars` today). (D6)
- [x] ADR 0003, `GLOSSARY.md` and `docs/xpj-format.md` §7.1 state the new range. (D7)

## Outcome

- Built as designed, with one clarification from the build: no sequence loop part when the loop covers the whole
  sequence. Spec check by the build agent itself (no separate agent). Build review (Sonnet, one round to save tokens):
  7 findings, all real (among them: the loop line missing for `bars 1–2`, an unknown Arrange range without a hint in
  `get_sequence`, unknown ranges with the same rounded bars hashed alike).
- Manual test passed on 2026-12-11 on the device files `Berlin-34-test`, `Berlin-35` and `Berlin-34-t3`.
- Follow-ups: notes across range boundaries (cut at the loop end?), each unknown range of D4a, Arrange clip with start
  after 0.
