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
