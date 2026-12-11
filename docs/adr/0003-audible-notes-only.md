# 0003 Count only audible notes

**Status:** Accepted · **Date:** 2026-11-28 · **Spec:** –

## Context

Clips in an `.xpj` often contain notes past the clip or loop end (e.g. after shortening a clip).
Berlin-35 "Lead 2": 398 notes, all past the end. Confirmed on the device: the track plays nothing.

## Decision

Song content is only the notes in `[start, end)`, where `end` is the loop end if the clip loops, otherwise the clip
end (`audibleNotes()` in `src/model.ts`). The remaining notes are only mentioned as a count.

## Consequences

- The output describes what can be heard, not leftovers.
- The hint "N notes past the clip end" stays, so they can be found again.
- See `../xpj-format.md`, section 7.1.

## Amendment 2026-12-11 (spec 019)

The range `[start, end)` above took the clip start as the beginning and ignored the loop start. Device checks for
[spec 019](../../specs/019-clip-play-range/) showed what plays:

- Scene clip, loop on: from the start to the loop end once, then from the loop start to the loop end, repeated. The
  stored clip end (`endPulses`) does not count; the screen does not show it.
- Scene clip, loop off: from the start to `endPulses`, once.
- Arrange clip: from the start to `endPulses`; its loop fields are a copy of the sequence loop.
- Stored values none of these rules covers (e.g. a start after the loop end) are shown as unknown, with all notes.

Audible notes are the notes whose start lies in that range (`playRange()`, `playedSpan()`, `audibleNotes()` in
`src/model.ts`). The decision itself stands: only audible notes are song content, the rest is counted.
