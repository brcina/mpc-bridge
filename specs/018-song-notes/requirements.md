# 018 Song notes for the assistant

**Area:** code · **Version:** later · **Depends on:** 004 · **Design:** –

## Goal

The assistant keeps facts about a song that are not in the project file, or are wrong there, across conversations:
"the 808 is in F", "the lead plugin sounds two octaves higher", "the snare is not tonal". Today such a correction
holds only for one conversation; the next one starts again from the sample metadata.

The notes belong to `mpc-bridge`, not to one assistant's memory, so any assistant connected over MCP sees them.

From the grill phase of 015/017 (2026-12-05). No Lua needed, so it does not wait for v2.

## Open questions

- **Staleness:** a note can go out of date (sample swapped, track transposed). Bind each note to something checkable
  (sample name, track, date) and show its age in the overview?
- **Where are notes stored:** on the laptop (e.g. `~/.config/mpc-bridge/`) per project, or next to the project on the
  MPC so they travel with it? What happens when a project is renamed or saved under a new name (Berlin-34 → Berlin-35)?
- **Who writes:** a new MCP tool the assistant calls, confirmed by the user, or only the user?
- **What may be noted:** free text, or fixed kinds (key, octave shift, "not tonal", role of a track)?
- **Effect on the output:** only shown next to the data, or also used in the key estimate and sounding pitch (015)?

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

- …
