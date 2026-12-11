# 023 Device findings

**Status:** requirements approved 2026-12-11

**Area:** code · **Version:** v1.1 · **Depends on:** 015, 017, 019, 022 · **Design:** –

## Goal

Build what the device session [022](../022-device-questions/requirements.md) settled, so the output no longer states
things the MPC does not do: a note past the loop end sounds only to the loop end; "Chromatic" in the file does not mean
that no key is set; a Note Off pad with Pad Loop does not loop.

## Open questions

None left. Q1 (where else a key can come from while the MPC loses these scales) settled with the user, 2026-12-11:
a tag in a sequence or scene name (D8), plus a line of fitting scales (D9).

## Requirements

**Facts (022)**

- A note in a scene clip with loop on that reaches past the loop end stops at the loop end (heard; test 1). One case
  only: the clip was later reused for test 2, so its start and whether it was the first pass are not in a file. That
  the first pass of a clip whose start differs from its loop start ends the same way is assumed: both end at the loop
  end.
- A note that starts before the clip start does not sound, also when it reaches into the played bars (heard and read;
  test 2). This is what 019/D4 does already.
- The MPC does not save seven of its scales: with Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop or
  Whole Tone set, the file holds `scaleType` "Chromatic" and the project reloads with Chromatic. Dorian, Phrygian,
  Aeolian, Natural Minor and Harmonic Minor are saved by name (test 3). Major, the two Pentatonic scales, Lydian,
  Mixolydian and Locrian were not saved one by one; that they are kept like Dorian is assumed (follow-up). The notes
  of Blues were not recorded. Pad Perform type "Notes" is stored as `type`
  "Scales".
- A Note Off pad with Pad Loop on (`sliceInfo.LoopMode` 1) plays the sample once from the note end, no loop (test 5).

**Decisions**

- **D1** Notes in a scene clip with loop on and a known range (019) sound at most to the loop end: their played length
  is `min(length, loopEnd − time)`. The played length counts everywhere a note's length counts: the note list, the key
  estimate's weights, the share of notes outside the scale, pad hits (017) and what sounds into a range. A Note Off
  pad whose note is cut gets an unknown start (`starts at note end, unknown when the note is cut at the loop end`):
  whether the MPC fires it at the loop end is not checked (follow-up). A clip whose range is unknown (019/D4a) keeps
  the written lengths. "Same notes as" (019/D5) is not affected: equal clips have the same loop end. — _because_ the
  MPC cuts them (022 test 1).
- **D2** The note list shows the played length and marks a cut note: `3 D3 1/2 v127 cut at loop end, written 1/1`
  (lengths as today, in whole notes). In a chord the cut length stands in the chord's length list and the mark
  follows it with the written lengths in the same form: `[C3 G3] 1/2 v100 cut at loop end, written 1/1,1/2`
  (here only C3 was cut). Muted notes in a chord count for neither list, as today. — _because_ the user enters notes by hand and needs the written length, while
  advice needs the sounding one.
- **D3** Clips with loop off, Arrange clips and sequence loops keep today's lengths. — _because_ only a scene clip with
  loop on was checked; the rest is a follow-up.
- **D4** `scaleType` "Chromatic" means the key is unknown, not "no key set". Every line that shows the Pad Perform key (project, sequence, scene) says
  `key unknown: Pad Perform saved as Chromatic, which the MPC also stores for Blues, Flamenco, Gypsy, Hungarian Gypsy,
Persian, Major Bebop and Whole Tone`. The estimate from the notes stays as today. A missing setting keeps today's
  text. — _because_ the file cannot tell Chromatic from these seven (022 test 3), and "no key set" would let the
  assistant treat every note as fine.
- **D5** The scale table gets Aeolian (notes of Natural Minor) and the seven lost scales with the notes heard in 022:
  Flamenco 0 1 4 5 7 8 11, Gypsy 0 2 3 6 7 8 10, Hungarian Gypsy 0 2 3 6 7 8 11, Persian 0 1 4 5 6 8 11, Major Bebop
  0 2 4 5 7 8 9 11, Whole Tone 0 2 4 6 8 10; Blues keeps today's entry. `docs/xpj-format.md` corrects "Chromatic =
  none" to "Chromatic or one of the seven" and notes `type` "Scales" = menu "Notes". — _because_ Aeolian is saved by
  name and was missing; the notes of the seven are known now and needed wherever a key comes from elsewhere than
  `scaleType` (see open question on names).
- **D6** A Note Off pad with Pad Loop on is treated like one with Pad Loop off: it starts at the note end and sounds for
  the sample length. `loops after note end, length unknown` goes away. — _because_ the MPC plays it once (022 test 5).
- **D11** The MCP instructions name the third key source: a tag in a sequence or scene name is the user's own
  statement of the key and goes before Pad Perform. — _because_ the assistant weighs the sources by these instructions.
- **D7** 019/D4's note "not checked on the device" is replaced by the 022 facts; 017/D5 points to D6 here; the
  glossary entries on note length are checked against D1.

- **D8** A key tag in a sequence or scene name, `##root scale##` or `[root scale]` (e.g. `Bridge ##A Dorian##`,
  `Verse ##C# Hungarian Gypsy##`, `Bridge [A Dorian]`), sets the key for that sequence or scene. Root as in Pad Perform (C, C#, … B, flats accepted as today), then a scale name from the table, case-insensitive; the space between them is optional (`##D#Hungarian Gypsy##`, typed that way on the MPC in the manual test). It goes before Pad Perform; the line names the source:
  `key A Dorian (scene name)`. A tag that cannot be read stays visible: `key tag "[A Dorien]" not read`, then the line
  falls back to Pad Perform: `key tag "[A Dorien]" not read · key unknown: Pad Perform saved as Chromatic, …`. The first
  `##...##` or `[...]` in a name counts as a tag, whatever it holds; the error quotes it as written. A scene line reads only the scene's name, a sequence line only
  the sequence's; scenes are shared by all sequences, so a sequence tag does not reach them. The project line keeps Pad Perform only; the overview's line per sequence uses the sequence's tag and names it, or names an unreadable one; without a tag it names no key, as today. — _because_ the MPC saves names reliably, a
  bridge may well be in another scale than the verse, and Pad Perform holds one key for the whole project; the
  markers keep a title like "Late Night Blues" from being read as a key. `##` because the MPC's keyboard has no square
  brackets (manual test, 2026-12-11); brackets stay for names typed elsewhere.
- **D9** Where a key line is shown (sequence, scene) and there are enough notes for an estimate (at least three pitch
  classes, as today), a line names every scale in the table
  (all twelve roots) that holds all sounding notes: `notes fit: C Hungarian Gypsy, G Persian (+3 more)`, at most five,
  then a count; ordered by how common the scale is (Major, Natural Minor first, the rest in the order of the MPC's list,
  User Guide 3.10.1 p. 82, read by column; Melodic Minor, not in that list, last), roots C to B within a scale.
  Aeolian is left out (same notes as Natural Minor). Blues counts with today's entry, whose notes are not checked. None
  fitting: `notes fit no scale in the table`. — _because_ with "Chromatic" in the file this is the only hint from the
  notes beyond major and minor, and several fits stay visible instead of one guess.

- **D10** The README explains the key sources, the seven scales the MPC does not save, the tag format with examples and
  the scale names with their notes; its "What is not read" list loses the chop and tune entry that 021 resolved. —
  _because_ the tag is a convention the user types on the MPC and must be able to look up (user request, 2026-12-11).

**Non-goals**

- 16 Levels values (Velocity not recorded yet; follow-up in `ROADMAP.md`).
- Choosing one scale from the notes (D9 lists all fits, it does not pick).
- A tag in a track or project name.
- Notes past the end of a clip with loop off, an Arrange clip or a sequence loop (D3).
- Toggle pads with Pad Loop (not checked).
- Ratchets on a cut note: the `rN` flag stays as today; whether a ratchet divides the written or the played length is
  not known.

**Output examples**

Project line with Chromatic in the file:

```
Project Berlin-34-t6 · 100 BPM · 4/4 · key unknown: Pad Perform saved as Chromatic, which the MPC also stores for
Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop and Whole Tone
```

A note cut at the loop end (clip looping bars 1–2, note at bar 2 beat 3, one bar long):

```
Bar 2: 3 D3 1/2 v127 cut at loop end, written 1/1
```

A Note Off pad with Pad Loop:

```
A16 Keys Lp · <sample length> · note off · starts at note end · mono
```

## Acceptance criteria

- [x] D1: a note past the loop end of a looped scene clip counts with its played length in the key estimate, the share
      outside the scale, pad hits and sounds-into; a cut Note Off note gives an unknown start; an unknown range keeps
      the written length (tests with a fixture derived from a sample project, as in 019).
- [x] D2: the note list shows the played length and `cut at loop end, written …`, for a single note and a chord
      (test).
- [x] D3: a clip with loop off keeps the written length (test).
- [x] D4: `scaleType` "Chromatic" gives the `key unknown: …` text in the project, sequence and scene lines; a missing
      setting keeps today's text (test).
- [x] D5: a project with Aeolian set gets a scale check like Natural Minor; the table holds the six lost scales with
      the notes from 022 (test); `docs/xpj-format.md` says what "Chromatic" means and that `type` "Scales" is "Notes".
- [x] D6: a Note Off pad with Pad Loop on shows `starts at note end` and a known length (test).
- [x] D8: a tag in a scene name and in a sequence name sets that key and names the source; it goes before Pad
      Perform; an unreadable tag is shown and falls back; a title without brackets is not read (tests).
- [x] D9: the fit line lists every fitting scale and root, at most five plus a count, and says when none fits (tests).
- [x] D10: README section "Key and scales" as described; "What is not read" up to date.
- [x] D11: the MCP instructions mention the name tag.
- [x] D7: 019's and 017's requirements point to 022 and 023; glossary checked.
- [x] `npm test` and `npm run typecheck` pass.
- [x] Manual test in `manual-test.md` passed (reading `Berlin-34-t6` on the device for D4–D6; D1 and D2 by unit test
      only, the clip of test 1 is not in the file).

## Outcome

- Manual test: the MPC's keyboard has no square brackets, so the tag is `##root scale##` (brackets still read), and
  the space after the root is optional (typed without it on the device). Both in D8.
- Requirements review: 11 findings, spec check: 10 points, AI review: 5 findings, short reviews: 2 + 0 + 0; all
  written into the spec or fixed.
- "notes fit" often lists the same seven notes under several names (B Major, G# Natural Minor, C# Dorian …): correct,
  but long. Follow-up in `ROADMAP.md`.
- Follow-ups: a Note Off note cut at the loop end; notes past the end of a clip with loop off, an Arrange clip or a
  sequence loop; ratchets on a cut note; the scales not saved one by one; Blues' notes.
