# 016 Narrower queries

**Area:** code · **Version:** v1.1 · **Depends on:** 004 · **Design:** –

## Goal

The assistant fetches only the part of the song the conversation is about. Today a question about one kick in two
bars loads the whole drum kit over all bars (about 30 lines of grid), often plus the overview. Filtering by track
exists, but a drum kit is one track. Repeated "look again" questions are the common case, and the new part gets lost
in the rest.

From daily use (2026-12-04).

## Open questions

- **Pads:** select single pads within a drum kit, by pad (A01), by sample or pad name ("Kick")?
- **Bars in `get_material`:** a range like `bars` in `get_sequence`, relative to the clip start?
- **One clip by track + scene:** without the other clips of the scene.
- **Only what changed since the last call** ("bars 4 and 8: kick on 1 new"): needs a state id per project state (see
  the follow-up "state id" in `ROADMAP.md`) and the previous state kept on the laptop. Part of this spec or later?

**Non-goals**

- Seeing changes without saving on the MPC: not possible from the project file; belongs to
  [009 Live state](../009-live-state/).

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

- …
