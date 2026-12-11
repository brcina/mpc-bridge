# 015 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-05

## Overview

```
.xpj ─▶ parse.ts ─▶ Track: + keygroupTranspose, velocityScale      Sequence: + transposition
                         │
                         ▼
          model.ts: pitchShift(track, seq) ─▶ { semitones, unread? }   (one place for D1, D5–D7)
                         │
          ┌──────────────┼───────────────────────────┐
          ▼              ▼                           ▼
   theory.ts:      render.ts: header, range line,   render.ts: overview track tag,
   key facts on    chords on shifted notes,         same notes with differing shifts
   shifted notes   D9 warning                       (D8, D10)
```

Notes stay as stored everywhere in the model; the shift is applied only where pitch is judged (key, chords, range).
The fingerprint (012) keeps hashing written notes, so "same notes" still matches layered tracks (D8).

## Model (`src/model.ts`, `src/raw.ts`)

| Type             | Change                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------- |
| `RawTrack`       | + `velocityScale?: number`                                                               |
| `RawProgram`     | + `keygroup?: { transpose?: number }`                                                    |
| `RawSequence`    | + `transposition?: number`                                                               |
| `Track`          | + `keygroupTranspose: number` (0 unless keygroup), + `velocityScale: number` (default 1) |
| `Sequence`       | + `transposition: number` (default 0)                                                    |
| **`PitchShift`** | `semitones: number`; `unread?: "plugin" \| "external" \| "keygroup"`                     |

`program.transpose` (top level) is not read (D1).

**`pitchShift(track, seq?)`**, the only place that knows the rules:

| Track                                   | `semitones`                                                     | `unread`     |
| --------------------------------------- | --------------------------------------------------------------- | ------------ |
| drum kit or drum plugin (`isDrumTrack`) | 0                                                               | –            |
| audio                                   | 0                                                               | –            |
| keygroup                                | `transposition + keygroupTranspose + (seq?.transposition ?? 0)` | `"keygroup"` |
| plugin (not drum)                       | `transposition + (seq?.transposition ?? 0)`                     | `"plugin"`   |
| MIDI, CV                                | `transposition + (seq?.transposition ?? 0)`                     | `"external"` |
| other kinds                             | 0                                                               | –            |

**`shiftNotes(notes, semitones)`**: copies with `note + semitones`; everything else unchanged.

## Key facts (`src/theory.ts`)

`describeKeyOfClips(project, clips, sig, seq?)` gains the sequence. For each clip it shifts the audible notes by
`pitchShift(track, seq).semitones` before the estimate and the scale check (D1, D4, D9). Drum tracks stay excluded as
today; muted tracks too (D7). `describeKey(project, seq)` passes `seq`; `renderMaterial` passes the selected sequence
(D1, as for scene timing).

## Output (`src/render.ts`)

Signed numbers use ASCII: `+24`, `-13`.

**Track header** (`renderEntry`), parts appended after the description, only when they apply:

```
### Pad · Plugin OPx-4 · preset "Osmocoat" · transpose +24 (chords and key include it) · 30 notes
### TrapSoul-Kit-JS Surreal 134 D#m · Drum kit, 16 pads · velocity 70% · 66 notes
```

- `transpose ±N (chords and key include it)` when `semitones ≠ 0` (D4).
- `velocity N%` when `velocityScale ≠ 1`, `Math.round(velocityScale * 100)` (D2).
- When `semitones % 12 ≠ 0` and Pad Perform has a key, one line under the header (D9):
  `Transpose +1 is not whole octaves: pads in the Pad Perform scale sound outside it.`

**Pitch not read** (D5, D7): one line per result, after the key line of `get_sequence` / `get_material`; in the
overview after the project line and its indented sub-lines (sample keys), before the sequences. It groups the tracks of the result by `unread` (`plugin` → shifts inside plugins,
`keygroup` → keygroup tuning, `external` → external gear), in track order; kinds without tracks are left out, and so
is the whole line when nothing is unread. No track header carries it.

```
Pitch not read: shifts inside plugins (Bass 1, Bass 2, Keys, Pad) · keygroup tuning (Brazil Bass) · external gear (MIDI 1)
```

Tracks of the result: in `get_sequence` / `get_material` the shown entries; in the overview the tracks with notes in
any sequence or scene.

**Range line** (`renderMelodic(notes, sig, shift = 0)`): note names per bar stay written. With `shift ≠ 0`:

```
Range D#0–A#0, sounds D#2–A#2 · pitch classes by weight: D# F# A# F · sounds like D# minor
```

Pitch classes, "sounds like" and chord names use the shifted notes (D4).

**Same notes** (D8): `sameNotes` is unchanged. Where its result is rendered (overview line, scene line, entry text),
the two tracks' shifts are compared; if they differ, `, but transpose -12 vs -13` follows (shift of the later track
first, as in `Sub: same notes as Bass`). In an entry: `Same notes as Bass (shown above), but transpose -12 vs -13.`

**Overview track tag** (`trackTag(t, seq)`, D10): `transpose ±N` as one more part when `semitones ≠ 0`:
`Pad (OPx-4, preset "Osmocoat", transpose +24)`.

## Server instructions (`src/mcp.ts`)

One sentence added to `INSTRUCTIONS` (D5): take the register from the "sounds" part of the range line; where the "Pitch
not read" line lists a track, ask whether the instrument shifts octaves before advising on register.
The 004 test that MCP messages name no CLI commands stays green.

## Clarifications from the spec check (2026-12-11)

- **Which sequence**: `get_sequence` the shown one. In the overview each sequence block uses its own sequence for
  the key line, the track tags and the same-notes suffix (so the tags explain the key line next to them and match
  `get_sequence` for that sequence); the scene lines, `get_material` and the project-level "Pitch not read" line use
  the sequence selected on the MPC, `resolveSequence(p)` without an argument (D1). Corrected after the build review
  (2026-12-11): the first clarification used the selected sequence for the tags of every block.
- **Passing the shift**: the caller computes `pitchShift(track, seq)` and passes it in; `renderEntry` gets it through
  `RenderOptions` (as `seq?: Sequence`), `trackTag` becomes `trackTag(t, seq?)`. The overview calls it with the
  selected sequence.
- **D9 warning**: for every track with `semitones % 12 ≠ 0` when Pad Perform has a key, whether or not a note is
  actually outside. Drum and audio tracks never get it (their shift is 0).
- **Pitch not read**: every shown track with `unread`, also when its shift is 0 (the plugin may shift by itself) and
  also when it is muted (it is still shown).
- **Same notes suffix**: the track whose line it is ("later") comes first: `Sub: same notes as Bass, but transpose
-12 vs -13` in the overview and scene lines; in an entry `Same notes as Bass (shown above), but transpose -12 vs -13.`
  Both forms as written here.
- **Notes shifted past MIDI 0–127**: shown as computed, not clamped; `noteName` already names negative and high
  numbers (`B-3`).
- **Velocity**: shown on every track kind, drum kits included (the design example).
- **MIDI and CV**: sequence transpose is assumed to act on them like on plugins; not checked on the device. They are
  listed under `external gear` anyway.
- **Keygroup**: plain sum of track and Global transpose; the later device check (+3 and +12 → +15) decides, the earlier
  double write is not handled.

## Errors

None new. Missing fields default to 0 (transpose) and 1 (velocity scale), as the sample projects store them.

## Testing

- **Synthetic** (raw JSON built in the test, `test/model.test.ts`, `test/render.test.ts`):
  - `pitchShift` per row of the table above; sequence at +16 with track +12 → +28; keygroup +3 with Global +12 → +15;
    drum kit and drum plugin in a sequence at +16 → 0.
  - key: C E G at +2 → chord D, estimate D major; the same key line in overview, sequence and material.
  - D9: Pad Perform D# minor, track at +1 playing D# F# A# → reported outside, warning shown; at +12 no warning.
  - header: velocity 0.7 → `velocity 70%`; a plain track without shift unchanged.
  - "Pitch not read": plugin, keygroup, MIDI/CV grouped; drum and audio not listed; no line when nothing is unread;
    only tracks of the result (a `tracks` filter narrows it).
  - D8: two tracks with the same notes at -12 and -13 → `but transpose -12 vs -13`; at equal shifts → no suffix.
- **Fixtures** (`test/fixtures/`, run in CI):
  - `Berlin-34.xpj`: Pad header and range line (AC1), overview tags for Pad and Keys (AC2).
  - `Berlin-35.xpj`: headers of Bass, Sub, Lead; Sub line with `-12 vs -13` (AC3). Existing assertions on the Berlin-35
    key line are updated to the shifted estimate (C# minor, lower fit).
- **Device**: none new; the device checks were done in the grill phase. The manual test reads Berlin-34 through the
  assistant and checks that register advice for the Pad starts from D#2.

## Tasks

- [x] `raw.ts`, `model.ts`, `parse.ts`: new fields; `pitchShift`, `shiftNotes` (+ tests)
- [x] `theory.ts`: `describeKeyOfClips` with sequence and shifted notes (+ tests)
- [x] `render.ts`: header parts, "Pitch not read" line, D9 warning, range line, chords, same-notes suffix, overview
      tag (+ tests)
- [x] `mcp.ts`: instruction sentence
- [x] Fixture tests for Berlin-34 and Berlin-35
- [x] `docs/xpj-format.md`: `sequences[].transposition`, `velocityScale`, `program.keygroup.transpose`
- [x] Check against the acceptance criteria
