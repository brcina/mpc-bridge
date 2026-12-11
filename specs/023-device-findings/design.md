# 023 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-11

## Overview

Three independent parts, each small:

```
Note lengths (D1–D3)
  model.ts: audibleNotes(clip) ─▶ notes cut at the loop end, Note.writtenLength set when cut
            ├─ theory.ts describeKeyOfClips / estimateKey  weights, outside share   (already via audibleNotes)
            ├─ render.ts focusedNotes ─▶ renderMelodic     note list, "cut at loop end, written …"
            └─ sound.ts hits                               Note Off on a cut note: start unknown

Key (D4, D5, D8, D9)
  parse.ts:  padPerform | padPerformChromatic | padPerformMissing
  theory.ts: SCALES (+7), keyTag(name), fittingScales(notes)
  render.ts: declaredKey(p, tagSource?) for project / sequence / scene lines; keyLine adds "notes fit"

Note Off with Pad Loop (D6)
  sound.ts: hits() case 1 and padTimingText: loop ignored for Note Off
```

## Note lengths (`src/model.ts`)

```ts
export interface Note {
  …
  /** Written length when the played length (`length`) was cut at a loop end (023/D1); absent otherwise. */
  writtenLength?: number;
}
```

`audibleNotes(clip)`: for a `looped` range, each note with `time + length > loopEnd` is copied with
`length = loopEnd − time` and `writtenLength = length`. `once` and `unknown` ranges are unchanged (D3, D1). All users of
note lengths already take their notes from `audibleNotes` (key facts, focused notes, the pad sound input); the parsed
`clip.notes` stay as written, so the fingerprint (019/D5) is unchanged.

Sequence notes (Arrange clips, `once`) are never cut (D3).

## Note list (`src/render.ts`)

`noteFlags(n)` gains `cut at loop end, written <lengthName(writtenLength)>` as the last flag. For a chord the flag is shown once after the length list when any note in it was cut, with the written lengths of all its notes (D2). Example outputs from the requirements become tests.

## Pad hits (`src/sound.ts`)

`hits()`:

- case 1 (Note Off): `n.writtenLength !== undefined` → `hit.unknown = "starts at note end, unknown when the note is cut at the loop end"`; otherwise `start = time + length`, `end = start + len` whether Pad Loop is on or off (D6).
- case 2 (Note On) uses the played length already through `n.length`.

`padTimingText`: `pad.triggerMode === 1` always pushes `starts at note end` (D6); the `loops after note end` text and its
branch go.

## Key (`src/parse.ts`, `src/theory.ts`, `src/render.ts`)

**Parse.** `Project` gets `padPerformChromatic: boolean`, true when `scaleType` is "Chromatic" (D4). `padPerform` stays
undefined then, as today.

**Scales.** `SCALES` adds Aeolian and the six recorded scales (D5). `SCALE_ORDER` lists the names for D9: Major,
Natural Minor, then the MPC's list order (Harmonic Minor, Pentatonic Major, Pentatonic Minor, Blues, Flamenco, Gypsy,
Hungarian Gypsy, Persian, Major Bebop, Whole Tone, Dorian, Phrygian, Lydian, Mixolydian, Locrian), Melodic Minor last.
Aeolian is left out of the fit list (same notes as Natural Minor).

**Tag.**

```ts
/** `[C# Hungarian Gypsy]` in a name (023/D8). undefined: no brackets; error: brackets that are not a key. */
export function keyTag(name: string): { key: PadPerform } | { error: string } | undefined;
```

Matches the first `[...]` in the name; root `A`–`G` with `#` or `b` (flats mapped as `FLATS`), then a scale name from
`SCALES`, case-insensitive and with spaces collapsed; the result keeps the table's spelling.

**Declared key.** `describeKeyOfClips(project, clips, sig, seq, declared?)` takes the declared key as a parameter
instead of reading `project.padPerform`. `render.ts` decides it:

```ts
/** The key a line uses and its text: tag of the scene or sequence, else Pad Perform. */
function declared(
  p: Project,
  tagged?: { name: string; kind: "scene" | "sequence" },
): { key?: PadPerform; text: string };
```

| Source                  | Text                                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| tag read                | `key A Dorian (scene name)` / `(sequence name)`                            |
| tag not read            | `key tag "[A Dorien]" not read` then the Pad Perform text, joined by `·`   |
| Pad Perform with a name | `key D# Harmonic Minor (Pad Perform)` (today)                              |
| `padPerformChromatic`   | `key unknown: Pad Perform saved as Chromatic, which the MPC also stores …` |
| setting missing         | today's text                                                               |

Project line: Pad Perform only. `Whole sequence:` uses the sequence's name, `Whole scene:` the scene's name.

**Fit line.** `fittingScales(notes)` in `theory.ts`: pitch classes of the sounding notes; for each name in
`SCALE_ORDER` and each root C…B, the scale fits when it holds every pitch class. Shown only when `estimateKey` gives an
estimate (enough notes). `keyLine` appends `notes fit: <first five> (+N more)` or `notes fit no scale in the table`.

## Docs

- `README.md`: section "Key and scales" (D10; written with the requirements).
- `docs/xpj-format.md`: `scaleType` "Chromatic" = Chromatic or one of the seven; `type` "Scales" = menu "Notes"; the
  seven scales and their notes.
- `specs/019-clip-play-range/requirements.md` D4 and `specs/017-*/requirements.md` D5: pointers to 022 and 023 (D7).
- `GLOSSARY.md`: entries on note length checked against D1.
- MCP server instructions in `src/mcp.ts` (D11): the key sentence names the tag as the user's own statement; `get_overview`'s
  description unchanged (the project line has no tag).

## Testing

- `loop-cut.test.ts`: `audibleNotes` cuts in a looped clip and sets `writtenLength`; loop off and an unknown range keep
  the length; share outside the scale, estimate weights and a Note On hit end with a cut note; single note and chord
  with the cut flag.
- `model.test.ts`: key lines for tag, bad tag, Chromatic, missing, also the overview's sequence line; fit line with
  several fits, more than five, none; `keyTag`, `fittingScales`, Aeolian, `padPerformChromatic`.
- `sound.test.ts`: Note Off with Pad Loop gives `starts at note end` and a length; a cut Note Off note gives unknown.
- `mcp.test.ts`: the instructions name the tag (D11).
- Fixture: none new; a looped clip with a note past its end is built in the test from `Berlin-34-clip-start.xpj`'s clip
  data, as in 019.

## Tasks

- [x] `model.ts`: `Note.writtenLength`, `audibleNotes` cuts at the loop end; tests (D1, D3)
- [x] `render.ts`: cut flag in single notes and chords; tests (D2)
- [x] `sound.ts`: Note Off with Pad Loop, Note Off on a cut note; tests (D1, D6)
- [x] `parse.ts`: `padPerformChromatic`; tests (D4)
- [x] `theory.ts`: `SCALES`, `SCALE_ORDER`, `keyTag`, `fittingScales`; `describeKeyOfClips` takes the declared key; tests
      (D5, D8, D9)
- [x] `render.ts`: declared key per line, fit line; tests (D4, D8, D9)
- [x] Docs: `docs/xpj-format.md`, 017/019 pointers, `GLOSSARY.md`, MCP instructions (D5, D7, D11)
- [x] `npm test`, `npm run typecheck`, `npm run format:check`
