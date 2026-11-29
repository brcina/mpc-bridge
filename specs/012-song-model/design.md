# 012 Design

How [requirements.md](requirements.md) is built. **Status:** draft, not yet reviewed.

## Overview

```
.xpj ─▶ decodeXpj ─▶ parse.ts ─▶ Project (model.ts) ─▶ render.ts ─▶ text (CLI, later MCP)
                        │            ├─ sequences[]: arrangement clips, sections (locators)
                        │            ├─ scenes[]: material clips
                        │            └─ padPerform: declared key
                        └─ content.ts: fingerprints, identical tracks
```

The model keeps everything the requirements name; rendering decides what to show. `theory.ts` gains scale
definitions for the key check.

## Model (`src/model.ts`)

Changes to existing types, new types in **bold**:

| Type | Change |
|---|---|
| `Project` | + `scenes: Scene[]`, + `padPerform?: PadPerform` |
| `Sequence` | `clips` → `arrangement: Clip[]` (one per track, from `trackClipMaps[0]`); + `sections: Section[]`; + `locatorNotices: string[]` |
| `Clip` | − `row`; + `fingerprint: string` (`""` if no audible content); + `scene?: number` (1–8 for material, absent for arrangement) |
| **`Scene`** | `number` (1–8, as in the UI), `name`, `colour?`, `clips: Clip[]` (only clips with events), `lengthBars` (longest play range) |
| **`Section`** | `name`, `startBar`, `endBar` (1-based, inclusive), `locator?: number` (slot 1–6; absent for an implicit section) |
| **`PadPerform`** | `root` (e.g. `"C#"`), `scale` (MPC name, e.g. `"Natural Minor"`), `octave` (`startOctave`) |

- `padPerform` is absent if `scaleType` is `"Chromatic"` or missing (012/D11).
- `Track` is unchanged.

## Parsing (`src/parse.ts`, `src/raw.ts`)

`raw.ts` gains `sharedClipMatrixData`, `padPerformSettings`, `RawSequence.locators`.

**Arrangement:** `trackClipMaps[0]` of each sequence → `arrangement`, as today's `clips` with row 0. Other rows, if a
file ever has them, are ignored (never seen).

**Scenes:** `sharedClipMatrixData[i]` → scene `number = i + 1`. Clips without events are dropped; a scene without
clips is dropped (012/D5). Scene `lengthBars` = longest clip play range, rounded up to bars.

**Sections** (012/D3, D4) from `sequence.locators`:
1. Take slots with `bar >= 0`; sort by bar. A slot past the end (`bar >= lengthBars`) or on the same bar as an
   earlier slot does not form a section and goes into `Sequence.locatorNotices` (e.g. `locators 3 "Chorus" and 4
   "Verse" are both at bar 19`), which the overview shows.
2. Section *k* runs from `bar_k + 1` to `bar_{k+1}` (or `lengthBars` for the last).
3. If the first locator is after bar 1, bars 1…(first − 1) become an implicit section named `start`.
4. No usable locator → one implicit section `whole sequence` over all bars.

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

`selectRange(seq, { section?, bars? })` → `{ startBar, endBar }` or an error listing the sections (004/D17).
- `section`: case-insensitive name; a number is the section's position (1-based); duplicates by name → first, with a
  note.
- `bars`: `"17-32"` or `"17"`; clamped to the sequence length.
- Neither: whole sequence if `lengthBars ≤ 16`, otherwise a "choose a section" result with the section list (004/D14).
  The limit is the constant `WHOLE_SEQUENCE_MAX_BARS = 16`.

Notes are filtered to the window by their time in the sequence (arrangement clips start at 0); positions stay
sequence-absolute (bar 19 stays bar 19).

## Rendering (`src/render.ts`)

Output switches to English (004/D3). Three entry points, one per 004 tool, used by CLI and MCP alike (004/D11):

| Function | Content (004 "Content of the tool results") |
|---|---|
| `renderOverview(project)` | project, tempo, time signature, key (declared, notes outside the scale, estimate), sequences with sections, tracks with notes in the selected sequence, material scenes |
| `renderSequence(project, seq, range, tracks?)` | header (sequence, section/bars), per track: summary + notes / drum grid for the window |
| `renderMaterial(project, scene, tracks?)` | header (scene, length, identical tracks), per track: summary + notes / drum grid of the clip |

The existing note list and drum grid renderers are reused with a bar window instead of a clip. The source line is
added by the caller (CLI/MCP), not by `render.ts`.

## CLI (`src/cli.ts`)

Changes 003/D9 (the command list of 003):

```
mpc-bridge overview  [project|file.xpj]
mpc-bridge sequence  [project|file.xpj] [--seq N|name] [--section name|N | --bars 17-32] [--track a,b]
mpc-bridge material  [project|file.xpj] <scene> [--track a,b]
```

- `sequence` replaces `track`/`tracks`: `--track` with one name is the old `track`, without it the old `tracks`.
- `--steps 16|32` stays on `sequence` and `material`.
- Mapping to the MCP tools: `overview` = `get_overview`, `sequence` = `get_sequence`, `material` = `get_material`.

## Docs

- `docs/xpj-format.md`: §6 rewritten (arrangement per sequence, shared clip matrix, row numbering), new sections for
  locators, Pad Perform, song mode slots, clip player state (as found, marked unused).
- `GLOSSARY.md`: building block (= sequence), material, scene, arrangement, section, Pad Perform key, fingerprint;
  the "German output" column is dropped.
- `README.md`: usage examples with the new commands.

## Testing

- **Synthetic** (`test/model.test.ts`): raw JSON built in the test for
  - sections: no locators, locators unsorted, first locator after bar 1; locator past the end and two on the same
    bar → notices;
  - scenes: empty rows dropped, numbering 1–8, scene length;
  - fingerprint: equal for same notes with different names/colours, different for a changed velocity, `""` for empty,
    events past the clip end ignored;
  - key: Pad Perform present / "Chromatic" / unknown scale; out-of-scale notes with share, bars and tracks;
  - range: section by name/number, bars, default ≤ 16 bars, > 16 bars → section list.
- **Sample projects** (skipped when missing): `samples/Berlin-35.xpj` (scenes, `Sub = Bass`),
  plus the test copy with locators saved locally as `samples/Berlin-32-locators.xpj` (sections Intro 1–8 … as in the
  requirements' example). `samples/` stays git-ignored.
- Existing render tests move to the new entry points and English text.

## Tasks

- [ ] `raw.ts` + `model.ts`: new fields and types
- [ ] `content.ts`: fingerprint, `identicalTracks` (+ tests)
- [ ] `parse.ts`: arrangement, scenes, sections, Pad Perform (+ tests)
- [ ] `theory.ts`: scale table, `describeKey` (+ tests)
- [ ] `selectRange` (+ tests)
- [ ] `render.ts`: English, `renderOverview` / `renderSequence` / `renderMaterial` with bar windows (+ tests)
- [ ] `cli.ts`: `overview`, `sequence`, `material`
- [ ] Docs: `xpj-format.md`, `GLOSSARY.md`, `README.md`
- [ ] Check against the acceptance criteria with the locator test project and on the device
