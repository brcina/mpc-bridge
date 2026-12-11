# 023 Device findings

**Area:** code · **Version:** v1.1 · **Depends on:** 015, 017, 019, 022 · **Design:** –

## Goal

Build what the device session [022](../022-device-questions/requirements.md) settled, so the output no longer states
things the MPC does not do: a note past the loop end sounds only to the loop end; "Chromatic" in the file does not mean
that no key is set; a Note Off pad with Pad Loop does not loop.

## Open questions

None left; the facts come from 022 (device session 2026-12-11).

## Requirements

**Facts (022)**

- A note in a scene clip with loop on that reaches past the loop end stops at the loop end (heard; test 1).
- A note that starts before the clip start does not sound, also when it reaches into the played bars (heard and read;
  test 2). This is what 019/D4 does already.
- The MPC does not save seven of its scales: with Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop or
  Whole Tone set, the file holds `scaleType` "Chromatic" and the project reloads with Chromatic. Dorian, Phrygian,
  Aeolian, Natural Minor and Harmonic Minor are saved by name (test 3). Pad Perform type "Notes" is stored as `type`
  "Scales".
- A Note Off pad with Pad Loop on (`sliceInfo.LoopMode` 1) plays the sample once from the note end, no loop (test 5).

**Decisions**

- **D1** Notes in a scene clip with loop on sound at most to the loop end: their played length is
  `min(length, loopEnd − time)`. The played length counts everywhere a note's length counts: the note list, the key
  estimate's weights, pad hits (017) and what sounds into a range. — _because_ the MPC cuts them (022 test 1).
- **D2** The note list shows the played length and marks a cut note: `3 D3 1/2 v127 cut at loop end, written 1/1`
  (lengths as today, in whole notes). — _because_ the user enters notes by hand and needs the written length, while
  advice needs the sounding one.
- **D3** Clips with loop off, Arrange clips and sequence loops keep today's lengths. — _because_ only a scene clip with
  loop on was checked; the rest is a follow-up.
- **D4** `scaleType` "Chromatic" means the key is unknown, not "no key set". The project and scene key lines say
  `key unknown: Pad Perform saved as Chromatic, which the MPC also stores for Blues, Flamenco, Gypsy, Hungarian Gypsy,
Persian, Major Bebop and Whole Tone`. The estimate from the notes stays as today. A missing setting keeps today's
  text. — _because_ the file cannot tell Chromatic from these seven (022 test 3), and "no key set" would let the
  assistant treat every note as fine.
- **D5** Aeolian joins the scale table with the notes of Natural Minor (0 2 3 5 7 8 10). The other names stay; the
  notes of the seven lost scales are recorded in `docs/xpj-format.md`, not in the table, since the file never holds
  them. — _because_ Aeolian is saved by name and was missing; the "Blues" entry costs nothing and a later firmware may
  save it.
- **D6** A Note Off pad with Pad Loop on is treated like one with Pad Loop off: it starts at the note end and sounds for
  the sample length. `loops after note end, length unknown` goes away. — _because_ the MPC plays it once (022 test 5).
- **D7** 019/D4's note "not checked on the device" is replaced by the 022 facts; behaviour unchanged.

**Non-goals**

- 16 Levels values (Velocity not recorded yet; follow-up in `ROADMAP.md`).
- Recognising one of the seven lost scales from the notes.
- Notes past the end of a clip with loop off, an Arrange clip or a sequence loop (D3).
- Toggle pads with Pad Loop (not checked).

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

- [ ] D1: a note past the loop end of a looped scene clip counts with its played length in the key estimate, pad hits
      and sounds-into (test).
- [ ] D2: the note list shows the played length and `cut at loop end, written …` (test).
- [ ] D3: a clip with loop off keeps the written length (test).
- [ ] D4: `scaleType` "Chromatic" gives the `key unknown: …` text in the project and the scene line; a missing setting
      keeps today's text (test).
- [ ] D5: a project with Aeolian set gets a scale check like Natural Minor (test); `docs/xpj-format.md` lists the seven
      scales and their notes.
- [ ] D6: a Note Off pad with Pad Loop on shows `starts at note end` and a known length (test).
- [ ] D7: 019's requirements point to 022.
- [ ] `npm test` and `npm run typecheck` pass.
- [ ] Manual test in `manual-test.md` passed (reading `Berlin-34-t6` on the device).

## Outcome

_After the build: findings, deviations._
