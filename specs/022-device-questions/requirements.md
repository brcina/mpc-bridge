# 022 Device questions

**Area:** device · **Version:** v1.1 · **Depends on:** 015, 017, 019, 021 · **Design:** –

## Goal

Settle on the MPC what the manuals leave open, so the output does not guess: whether notes are cut at a loop end, the
notes of seven scales, how 16 Levels stores its values, what a Note Off pad with Pad Loop does, and a chop on the
device (postponed from 021). One session, short tests in a test copy; the assistant reads the saved file afterwards.

From [Follow-ups C](../../ROADMAP.md#c--device-questions-research-first-then-one-device-session) and the 021
follow-up; the research is recorded there.

## Open questions

What each test answers, and what the answer changes:

| Test | Question                                                                                              | Changes                                          |
| ---- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 1    | Is a note longer than the clip loop cut at the loop end?                                              | Note lengths in the output (019/D4)              |
| 2    | Does a note that starts before the clip start sound?                                                  | Which notes count as played (019/D4)             |
| 3    | Notes and stored names of Aeolian, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop, Whole Tone | `SCALES` in `src/theory.ts`: "outside the scale" |
| 4    | 16 Levels Tune and Velocity: the stored value per step                                                | Sounding pitch and velocity of such notes (015)  |
| 5    | Note Off pad with Pad Loop: what plays after release?                                                 | `loops after note end, length unknown` (017/D5)  |
| 6    | A loop chopped on the device: slice lengths                                                           | Confirms 021/D3 on a device file                 |

## Requirements

_Facts from the session on 2026-12-11 (test copy `Berlin-34-t6`, saved 16:24); decisions for a build spec follow._

- **Test 1, a note past the loop end:** heard: it stops at the loop end. The clip itself was not found in the file
  (reused for test 2, user), so only the ear is the source.
- **Test 2, clip start inside a note:** clip start bar 2, loop bar 1–5, note at bar 1 for 3 bars (scene 26, "Pad").
  Heard: silence. A note that starts before the clip start does not sound.
- **Test 3, scales:** Pad Perform type Notes, root C; the recorded notes give (semitones from the root):

  | Scale           | Notes            |
  | --------------- | ---------------- |
  | Aeolian         | 0 2 3 5 7 8 10   |
  | Flamenco        | 0 1 4 5 7 8 11   |
  | Gypsy           | 0 2 3 6 7 8 10   |
  | Hungarian Gypsy | 0 2 3 6 7 8 11   |
  | Persian         | 0 1 4 5 6 8 11   |
  | Major Bebop     | 0 2 4 5 7 8 9 11 |
  | Whole Tone      | 0 2 4 6 8 10     |

  The second octave repeats each pattern.

  **Saved one by one (`Berlin-34-t6`, 16:30–16:59), Pad Perform type unchanged between saves:**

  | Set on the MPC                                                         | `scaleType` in the file |
  | ---------------------------------------------------------------------- | ----------------------- |
  | Dorian, Phrygian, Aeolian (and Natural Minor, Harmonic Minor, earlier) | the name                |
  | Hungarian Gypsy, Flamenco, Gypsy, Persian, Major Bebop, Whole Tone     | `Chromatic`             |
  | Blues (shown as "Blues" on the MPC, not "Blues (minor)")               | `Chromatic`             |

  After reloading the project saved with Gypsy, Pad Perform shows Chromatic: the MPC itself loses these seven scales on
  save (a device bug). No release note (2.10–3.10.1) or forum post found on it. So "Chromatic" in the file means
  Chromatic or one of the seven, and the key is unknown; the tool says "no key set in Pad Perform", which is wrong
  then. Not saved one by one: Major, Pentatonic Major, Pentatonic Minor, Lydian, Mixolydian, Locrian (assumed kept,
  like Dorian). `SCALES` in `src/theory.ts` lacks Aeolian and has a "Blues" entry the file never holds. Pad Perform
  type: "Notes" in the menu is stored as `type` "Scales".

- **Test 4, 16 Levels Tune:** the note stores `selectedModifierType` "Tuning (coarse)", `modifierActiveState0` true and
  `modifierValue0` rising by 1/240 per pad, 0.4875 to 0.55. The original pad was pad 4 (user, corrected from 5), and
  the 4th note has 0.5: so 0.5 is the original and the pads cover −3 to +12, one step of 1/240 per pad. That one step
  is one semitone is assumed (16 Levels Tune steps by semitones); a value far from the test range is not checked.
  Velocity not recorded yet.
- **Test 5, Note Off with Pad Loop:** first try (file 16:24: Note Off, Pad Loop off): nothing while held, the sample
  once after release. Second try with both stored (A16 Note Off, `sliceInfo.LoopMode` 1, file 16:59): again the sample
  once after release, no loop. So Pad Loop does not loop a Note Off pad; the tool's "loops after note end, length
  unknown" (017/D5) is wrong, it plays like Pad Loop off: from note end for the sample length. Side note: A16's
  sample end changed from 687760 to 625822 between the two files (not asked for in the test).
- **Test 6:** postponed (follow-up).

## Acceptance criteria

- [x] Every test in `manual-test.md` done or struck through with a reason (test 6 and the 16 Levels velocity part
      postponed).
- [x] Results recorded here and the follow-ups in `ROADMAP.md` updated (answered, or a build spec named).

## Outcome

- Settled: notes past the loop end are cut; notes before the clip start do not sound; seven scales are lost on save
  (a device bug, reported to Akai by the user); Note Off with Pad Loop plays once. Built in
  [023](../023-device-findings/).
- Open: 16 Levels Velocity and the step size of Tune; the chop test. Follow-ups in `ROADMAP.md`.
