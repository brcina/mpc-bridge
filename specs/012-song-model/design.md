# 012 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-11-29.

## Overview

```
.xpj ─▶ decodeXpj ─▶ parse.ts ─▶ Project (model.ts) ─▶ render.ts ─▶ text (CLI, later MCP)
                        │            ├─ sequences[]: arrangement clips, locators
                        │            ├─ scenes[]: material clips
                        │            └─ padPerform: declared key
                        └─ content.ts: fingerprints, identical tracks
```

The model keeps everything the requirements name; rendering decides what to show. `theory.ts` gains scale
definitions for the key check.

## Model (`src/model.ts`)

Changes to existing types, new types in **bold**:

| Type             | Change                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Project`        | + `scenes: Scene[]`, + `padPerform?: PadPerform`                                                                                |
| `Sequence`       | `clips` → `arrangement: Clip[]` (one per track, from `trackClipMaps[0]`); + `locators: Locator[]`; + `locatorNotices: string[]` |
| `Clip`           | − `row`; + `fingerprint: string` (`""` if no audible content); + `scene?: number` (1–8 for material, absent for arrangement)    |
| **`Scene`**      | `number` (1–8, as in the UI), `name`, `colour?`, `clips: Clip[]` (only clips with events), `lengthBars` (longest play range)    |
| **`Locator`**    | `name`, `bar` (1-based), `slot` (1–6)                                                                                           |
| **`PadPerform`** | `root` (e.g. `"C#"`), `scale` (MPC name, e.g. `"Natural Minor"`), `octave` (`startOctave`)                                      |

- `padPerform` is absent if `scaleType` is `"Chromatic"` or missing (012/D11).
- `Track` is unchanged.

## Parsing (`src/parse.ts`, `src/raw.ts`)

`raw.ts` gains `sharedClipMatrixData`, `padPerformSettings`, `RawSequence.locators`.

**Arrangement:** `trackClipMaps[0]` of each sequence → `arrangement`, as today's `clips` with row 0. Other rows, if a
file ever has them, are ignored (never seen).

**Scenes:** `sharedClipMatrixData[i]` → scene `number = i + 1`. Clips without events are dropped; a scene without
clips is dropped (012/D5). Scene `lengthBars` = longest clip play range, rounded up to bars.

**Locators** (012/D3, D4) from `sequence.locators`:

1. Take slots with `bar >= 0` and `bar < lengthBars` (past the end: ignored); `bar + 1` = 1-based bar; sort by bar.
2. A slot on the same bar as an earlier one is dropped and noted in `Sequence.locatorNotices`
   (e.g. `locators 3 "Chorus" and 4 "Verse" are both at bar 19`); the overview shows the notice.
3. A locator range runs from its bar to the bar before the next locator, or to the end of the sequence.

**Pad Perform:** `padPerformSettings.{baseNote, scaleType, startOctave}` → `PadPerform`, unless `scaleType` is
`"Chromatic"`. The top-level `key` is not read.

## Content identity (`src/content.ts`, new)

**Fingerprint** (012/D6): SHA-256 over a canonical string of the clip's audible events, first 16 hex chars.

- Notes in the play range (`audibleNotes`): `time − startPulses`, note, length, velocity (1–127), probability,
  ratchet, muted.
- Automation events in the play range: `time − startPulses`, parameter, value rounded to 4 decimals.
- Sorted; name, colour, selection and events past the clip end are not part of it.
- No audible event → `""` (never equal to anything).

**Report:** `identicalTracks(clips)`: within one arrangement window or one scene, tracks with equal fingerprints
(`Sub = Bass`). Copies between scenes are not reported (012/D6).

The raw automation events are needed for the fingerprint: `parseClip` keeps them in a non-exported field or computes
the fingerprint itself. Decision: `parseClip` calls `fingerprint(rawEvents, playRange)` from `content.ts`, so the
model does not grow an automation list nobody renders yet.

## Key (`src/theory.ts`)

`describeKey(project, notes)` returns facts only (012/D11), no verdict:

- `declared?: PadPerform`;
- `outside: { pitchClass, share, bars: [from, to][], tracks: string[] }[]`: audible melodic notes (drums excluded)
  whose pitch class is not in the declared scale; `share` = their note time / all note time; sorted by share;
- `estimate?: KeyEstimate` (today's `estimateKey`), always labelled as an estimate;
- `scaleKnown: boolean`: false if the MPC scale name is not in the table; then `outside` is empty and the output says
  the scale is not known.

Scale table: the MPC names seen so far plus the usual ones: Major, Natural Minor, Harmonic Minor, Melodic Minor,
Dorian, Phrygian, Lydian, Mixolydian, Locrian, Pentatonic Major, Pentatonic Minor, Blues. The full MPC list is
checked on the device during the build.

## Selecting a range

`selectRange(seq, { locator?, bars? })` → `{ startBar, endBar }` or an error listing the locators (004/D17).

- `locator`: case-insensitive name or slot number (1–6); duplicate names → first, with a note.
- `bars`: `"17-32"` or `"17"`; clamped to the sequence length.
- Neither: whole sequence if `lengthBars ≤ 16`, otherwise a "choose a range" result with length and locators (004/D14).
  The limit is the constant `WHOLE_SEQUENCE_MAX_BARS = 16`.

Notes are filtered to the window by their time in the sequence (arrangement clips start at 0); positions stay
sequence-absolute (bar 19 stays bar 19).

## Rendering (`src/render.ts`)

Output switches to English (004/D3). Three entry points, one per 004 tool, used by CLI and MCP alike (004/D11):

| Function                                       | Content (004 "Content of the tool results")                                                                                                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderOverview(project)`                      | project, tempo, time signature, key (declared, notes outside the scale, estimate), sequences with locators, tracks with notes in the selected sequence, material scenes |
| `renderSequence(project, seq, range, tracks?)` | header (sequence, locator/bars), per track: summary + notes / drum grid for the window                                                                                  |
| `renderMaterial(project, scene, tracks?)`      | header (scene, length, identical tracks), per track: summary + notes / drum grid of the clip                                                                            |

The existing note list and drum grid renderers are reused with a bar window instead of a clip. The source line is
added by the caller (CLI/MCP), not by `render.ts`.

## CLI (`src/cli.ts`)

Commands and their semantics: requirements D13. `--steps` keeps its current meaning. Mapping to the MCP tools:
`overview` = `get_overview`, `sequence` = `get_sequence`, `material` = `get_material`.

## Docs

- `docs/xpj-format.md`: §6 rewritten (arrangement per sequence, shared clip matrix, row numbering), new sections for
  locators, Pad Perform, song mode slots, clip player state (as found, marked unused).
- `GLOSSARY.md`: building block (= sequence), material, scene, arrangement, locator, Pad Perform key, fingerprint;
  the "German output" column is dropped.
- `README.md`: usage examples with the new commands.

## Clarifications (spec check 2026-11-29)

- **Time base:** `Note.time` stays on the clip's own axis, as today (`audibleNotes` compares it with `startPulses`).
  All clips seen start at 0, so arrangement note times are sequence positions.
- **Play range:** one exported `playRange(clip)` in `model.ts` (`[startPulses, loop ? min(loopEnd, end) : end)`),
  used by `audibleNotes`, rendering and the fingerprint. `parseClip` builds the `Clip`, then computes the
  fingerprint from the raw events and that range.
- **Fingerprint vs ADR 0003:** ADR 0003 decides which notes are song content; the fingerprint is identity and also
  covers automation in the play range. No conflict.
- **Fingerprint string:** one line per event, sorted lexicographically, joined with `\n`; notes
  `n|<time>|<note>|<length>|<velocity>|<probability>|<ratchet>|<muted 0/1>`, automation
  `a|<time>|<parameter>|<value.toFixed(4)>`; times relative to `startPulses`. Automation's `note` field is not used.
- **`identicalTracks`** compares whole-clip fingerprints (arrangement clips or scene clips), not bar windows.
- **Rows:** only `trackClipMaps[0]` is read (the only row ever seen; the old parser read all rows, which made no
  difference).
- **Raw shapes:** `sequence.locators = { positions: {bar, beat, pulse}[], names: string[], colours: number[] }`
  (parallel arrays, 6 entries); `sharedClipMatrixData = { name, optionalColour, clips: {key: trackName, value:
RawClip}[] }[]`; top-level `padPerformSettings = { baseNote: "C#", scaleType: "Natural Minor", startOctave: 2, … }`.
- **Locators:** `lengthBars` is the sequence's. Same bar = same `bar` (beat and pulse were always 0); the lower slot
  wins, the other is dropped from ranges and named in the notice. Output form: `<name> @<bar>`.
- **Pad Perform:** `root` = `baseNote` as is; `scale` = `scaleType` as is; `octave` = `startOctave` as is. Whether
  the MPC display shows the same octave number is checked on the device during the build.
- **Scale table** (semitones from the root): Major 0 2 4 5 7 9 11; Natural Minor 0 2 3 5 7 8 10; Harmonic Minor
  0 2 3 5 7 8 11; Melodic Minor 0 2 3 5 7 9 11 (ascending); Dorian 0 2 3 5 7 9 10; Phrygian 0 1 3 5 7 8 10; Lydian
  0 2 4 6 7 9 11; Mixolydian 0 2 4 5 7 9 10; Locrian 0 1 3 5 6 8 10; Pentatonic Major 0 2 4 7 9; Pentatonic Minor
  0 3 5 7 10; Blues 0 3 5 6 7 10. The MPC's full list is checked on the device; unknown names → no check.
- **Key facts:** per sequence, over the arrangement; non-drum, non-muted tracks; muted notes excluded; share =
  out-of-scale note length / all note length; bars 1-based, inclusive. No estimate → "too few notes for an estimate".
- **Lengths:** `Scene.lengthBars` = max play-range end over its clips, from bar 1, rounded up. Arrangement windows
  are bounded by the sequence length. A clip whose track name does not resolve is shown under that name with
  "unknown track".
- **Terms:** "arrangement" means the Arrange clips; MPC's `track.arrangementClipMap` is called "arranger map" in docs.
  The glossary entries "Sequence", "Clip matrix", "Song" are rewritten (they predate the shared clip matrix).
- **Docs:** `CONTRIBUTING.md` says the output switches to English with 012.

## Testing

- **Synthetic** (`test/model.test.ts`): raw JSON built in the test for
  - locators: none, unsorted, 0-based → 1-based, past the end ignored, two on the same bar → notice;
  - scenes: empty rows dropped, numbering 1–8, scene length;
  - fingerprint: equal for same notes with different names/colours, different for a changed velocity, `""` for empty,
    events past the clip end ignored;
  - key: Pad Perform present / "Chromatic" / unknown scale; out-of-scale notes with share, bars and tracks;
  - range: locator by name/slot, bars, default ≤ 16 bars, > 16 bars → locator list, both given → error;
  - `identicalTracks`: equal clips on two tracks reported, different ones not;
  - Pad Perform: mapping of `baseNote`/`scaleType`/`startOctave`, "Chromatic" → absent.
- **Real projects** in `samples/` (git-ignored, local only; tests skip when a file is missing):
  - `Berlin-35.xpj`: scenes, `Sub = Bass`;
  - `Berlin-32.xpj`: named scenes, Pad Perform C# natural minor, several tracks;
  - `Berlin-28.xpj`: long arrangement (47 bars), Pad Perform D# natural minor;
  - `Berlin-32-locators.xpj`: a test copy of Berlin-32 with a recorded arrangement and six locators, the only file
    with locators so far. Replace it with the first real project that uses locators.
- Existing render tests move to the new entry points and English text.

## Tasks

- [ ] `raw.ts` + `model.ts`: new fields and types
- [ ] `content.ts`: fingerprint, `identicalTracks` (+ tests)
- [ ] `parse.ts`: arrangement, scenes, locators, Pad Perform (+ tests)
- [ ] `theory.ts`: scale table, `describeKey` (+ tests)
- [ ] `selectRange` (+ tests)
- [ ] `render.ts`: English, `renderOverview` / `renderSequence` / `renderMaterial` with bar windows (+ tests)
- [ ] `cli.ts`: `overview`, `sequence`, `material`
- [ ] Docs: `xpj-format.md`, `GLOSSARY.md`, `README.md`
- [ ] Check against the acceptance criteria with the locator test project and on the device
