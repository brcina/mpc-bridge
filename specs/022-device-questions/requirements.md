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

_Filled in after the session: facts per test, then the decisions for a build spec._

## Acceptance criteria

- [ ] Every test in `manual-test.md` done or struck through with a reason.
- [ ] Results recorded here and the follow-ups in `ROADMAP.md` updated (answered, or a build spec named).

## Outcome

_After the session._
