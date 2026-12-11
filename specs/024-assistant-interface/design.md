# 024 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-11

## Overview

```
src/mcp.ts      INSTRUCTIONS (shorter, D3), TOOL_TEXTS: description + schema per tool (D3), used by registerTool
scripts/docs.ts writes docs/assistant-interface.md from INSTRUCTIONS and TOOL_TEXTS, Prettier-formatted (D2)
src/render.ts   legends once in the result header (D4); scale notes in key lines (D7); tag error with the form (D9)
src/theory.ts   scaleNotes(key) (D7); keyTag's error text (D9)
src/sound.ts    note off text (D8); "(with tune …)" (D10)
```

## Texts (`src/mcp.ts`, D3)

Today the three tools are registered inline with their descriptions. They move into one exported table, so the docs
script and the tests read the same texts the server sends:

```ts
export const TOOL_TEXTS = {
  get_overview: { description: string; schema: z.ZodObject },
  get_sequence: { … },
  get_material: { … },
} as const;
```

Moves (sentence by sentence; the list goes into the outcome):

| Sentence of today's instructions                                                                  | Goes to                              |
| ------------------------------------------------------------------------------------------------- | ------------------------------------ |
| You can read the song … Call get_overview first …                                                 | instructions (all tools)             |
| For a general question the overview is enough; do not load all notes.                             | `get_overview`                       |
| Answer each new question from a fresh tool call … save time changed → get_overview again          | instructions                         |
| Key: Pad Perform and estimate are hints; tag is the user's; notes fit is no choice; outside notes | instructions (all results have keys) |
| Register from "sounds"; "Pitch not read" → ask before advising on register                        | instructions                         |
| "velocity N%" in a track header                                                                   | `get_sequence`, `get_material`       |
| A preset name hints at a role                                                                     | instructions                         |
| Source line and age; plain words, entered by hand                                                 | instructions                         |

`PAD_SOUND_DESCRIPTION` stays in both note tools and gains one sentence for D8: "Note off: the sound starts when the
note ends and plays once." Merged sentences are listed in the outcome with the moves.

## Generated document (`scripts/docs.ts`, D2)

`npm run docs` runs `node scripts/docs.ts` (Node 24 runs TypeScript directly, as `src/cli.ts`): builds the Markdown (title, a sentence on what the texts are for, the
instructions, then per tool `## get_…`, its description and a parameter table from `schema.shape`: name, type from the
zod kind, optional, `.description`), formats it with Prettier's API (`prettier.format`, the repo config) and writes
`docs/assistant-interface.md`. `test/docs.test.ts` builds the same string and compares it with the file.

## Output (`src/render.ts`, `src/sound.ts`, `src/theory.ts`)

**Legends (D4).** `renderMelodic` drops its `Format:` line; the drum grid keeps `Grid: 16th notes` (or 32nd) with
`m = muted (not heard)` when it has muted notes, and drops the symbol list. `renderSequence` and `renderMaterial` add
after the key and "Pitch not read" lines:

- `Format: beat[.tick] note(s) length vVelocity — beat 1–4, tick 0–959, C3 = MIDI 60` when a shown entry renders a note
  list,
- `Grid symbols: X = loud (≥100) · x = medium (≥60) · o = soft · r = ratchet · . = rest` when a shown entry renders a
  grid.

Which entries render which is decided where the entries are rendered today (melodic vs. drum, not "same notes as", not
all muted); the header lines are inserted after the entries are built.

**Scale notes (D7).** `scaleNotes(key: PadPerform): string | undefined` in `theory.ts`: the pitch classes of the
scale from its root, named with sharps as in the output (`D# F F# A A# B D`). Key texts append it inside the source
brackets: `key D# Hungarian Gypsy (scene name: D# F F# A A# B D)`, `key D# Harmonic Minor (Pad Perform: D# F F# G#
A# B D)`.

**Tag error (D9).** `keyTag`'s error becomes `key tag "…" not read: expected ##root scale## with a scale from the Pad
Perform list`.

**Note off (D8).** `TRIGGER_NAMES[1]` stays "note off" for the trigger part; the timing part becomes
`starts when the note ends, plays once`, plus ` (Pad Loop does not loop note off)` when `loops(pad)`. A cut note
keeps `starts at note end, unknown when the note is cut at the loop end`.

**Tuned length (D10).** `soundLine` joins the tune into the length part: `0.11 s (with tune +12)`, `2 beats (1.2 s)
(with tune -3 to +2)`; `tuneText` returns `with tune …`.

## Testing

- `test/docs.test.ts`: generated document up to date (D2).
- `test/mcp.test.ts`: 004/D16 and 023/D11 assertions read the instructions plus descriptions; the server registers the
  texts of `TOOL_TEXTS` (D3).
- `test/model.test.ts`, `test/views.test.ts`: one `Format:` and one grid legend in the header of a mixed result, none
  of the other kind for drums-only and melodic-only results, `Grid:` per kit; CLI and MCP text equal (D4); scale notes
  in key lines (D7); tag error text (D9).
- `test/sound.test.ts`: note off texts with and without Pad Loop (D8); tuned length (D10).
- Existing expected outputs updated where the legends, note off and tune texts change, each checked against the
  decisions.

## Tasks

- [ ] `mcp.ts`: `TOOL_TEXTS`, instructions moved and merged; tests (D3)
- [ ] `scripts/docs.ts`, `npm run docs`, `docs/assistant-interface.md`, `test/docs.test.ts`, README link (D2)
- [ ] `render.ts`: legends in the header, `Grid:` per kit; tests (D4)
- [ ] `theory.ts`/`render.ts`: scale notes in key lines, tag error text; tests (D7, D9)
- [ ] `sound.ts`: note off text, tuned length; tests (D8, D10)
- [ ] Measure sizes before and after (D5)
- [ ] After round of the conversation tests by the user, compared in `manual-test.md` (D6)
- [ ] `npm test`, `npm run typecheck`, `npm run format:check`
