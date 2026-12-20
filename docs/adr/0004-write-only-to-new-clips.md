# 0004 The assistant writes only to new or empty clips

**Status:** Accepted (2026-12-20, grill phase of spec 008) · **Date:** 2026-11-28 · **Spec:** 008

## Context

The Lua API can write notes (`selectedClip.events.CreateNoteEvent`) but not read them. Deleting only works for notes
the script created itself. The Force Link project additionally read notes by patching memory, but that was tied to
firmware 3.10.0.49 and crashed MPC at times.

## Decision

- The assistant writes only into empty slots, as new clips; existing clips are never modified. An empty clip that
  already exists counts as an occupied slot.
- Only the official script API; no patching of MPC code or memory.
- Every write action can be undone: by hand with Undo, and by the tool in one step right after writing, as far as it
  can be told that nothing else changed since (008/D15).

## Consequences

- No risk to existing work in the project, no firmware dependency.
- Variations of an existing clip are created as a copy (`CopyClip`) in a free slot that the user names by track and
  scene; the copy gets its own name.
- Reading stays with the `.xpj` (ADR 0001).
