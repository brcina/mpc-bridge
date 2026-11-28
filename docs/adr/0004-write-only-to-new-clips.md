# 0004 The assistant writes only to new or empty clips

**Status:** Proposed (to be confirmed in the grill phase of ticket 008) · **Date:** 2026-11-28 · **Ticket:** 008

## Context
The Lua API can write notes (`selectedClip.events.CreateNoteEvent`) but not read them. Deleting only works for notes
the script created itself. The Force Link project additionally read notes by patching memory, but that was tied to
firmware 3.10.0.49 and crashed MPC at times.

## Decision
- The assistant writes only to new or empty clips; existing clips are never modified.
- Only the official script API; no patching of MPC code or memory.
- Every write action can be undone.

## Consequences
- No risk to existing work in the project, no firmware dependency.
- Variations of an existing clip are created as a copy (`CopyClip`) in a new scene.
- Reading stays with the `.xpj` (ADR 0001).
