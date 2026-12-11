# 016 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-06

Built after 015: both change the track header in `render.ts`. Parts of the header in order: description, 015's
`transpose …` and `velocity …`, then 016's `pads …`, then the note count.

## Overview

```
tool / CLI args ─▶ views.ts: resolve track ─▶ D3 checks ─▶ range ─▶ pads.ts: selectPads (D4)
                                                                     │
                                                       PadFocus { track, pads, notes }
                                                                     ▼
                     render.ts: renderSequence / renderMaterial(…, focus, materialBars)
                     ├─ notes filtered by focus.notes before counting (D6)
                     ├─ header part "pads …", lines for silent pads, shared-note line (D5, D6)
                     └─ drum grid rows named by pads.ts (D2, D5)
```

Pad names and pad selection live in one new module, `src/pads.ts`; `render.ts` only asks it for names.

## Pads (`src/pads.ts`, new)

Moved from `render.ts`: `shortPadNames` (unchanged) and the row naming of `padNamesByNote`.

| Function                  | Does                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `padNames(track)`         | `Map<padIndex, string>`: shortened first-layer name over **all** pads of the kit (D2). Computed from the whole kit every time, never from a selection.                                                                                                                                                                                                                                                   |
| `padTitle(track, pad)`    | `A01 Kick`, or `A01 ST Hit +3 layers` with more than one active layer (D2). Used in rows, headers, lists.                                                                                                                                                                                                                                                                                                |
| `rowLabels(track)`        | `Map<note, string>` for the grid: all pads on a note, in pad order, joined by `/` (`A01 Kick / A05 Kick 2`) (D5). Replaces `padNamesByNote`.                                                                                                                                                                                                                                                             |
| `parsePadLabel(text)`     | `/^([A-H])0?([1-9]\|1[0-6])$/i` → pad index, else `undefined` (D1).                                                                                                                                                                                                                                                                                                                                      |
| `selectPads(track, refs)` | Per ref, trimmed: a label selects the listed pad with that index; otherwise the name is compared, case ignored, with the short name (without `+N layers`) and with every layer's sample name. Result `{ pads, notes, shared }` or `{ unknown: string[] }` listing every ref that matched nothing (D1, D2, D4). `notes` is the set of the pads' notes; `shared` lists notes that carry more than one pad. |
| `padList(track)`          | `A01 Kick, A02 Snare, …` (every listed pad, `padTitle`), for messages (D4).                                                                                                                                                                                                                                                                                                                              |

A label for a pad without a sample is unknown (only listed pads count, see requirements facts). Duplicate refs select
a pad once.

```ts
export interface PadFocus {
  track: Track;
  /** The selected pads, in pad order. */
  pads: Pad[];
  /** MIDI notes of the selected pads. */
  notes: ReadonlySet<number>;
  /** Notes of the selection that more than one listed pad of the kit is on (D5). */
  shared: ReadonlyMap<number, Pad[]>;
}
```

`shared` uses all listed pads of the kit, not only the selected ones: selecting A01 also brings A05's notes when both
are on C1.

## Arguments and checks (`src/views.ts`, `src/range.ts`)

`SequenceArgs` and `MaterialArgs` gain `pads?: readonly string[]`; `MaterialArgs` gains `bars?: string | number`.

Order in `sequenceText` and `materialText` (D3):

1. sequence / scene not found (as today)
2. tracks not found (as today)
3. **pad checks** when `pads` has entries after trimming (empty list or empty strings: ignored):
   - no track → `invalid`, `usage: true`: `pads needs the drum kit in tracks.`
   - several tracks → `invalid`, `usage: true`: `pads works on one drum kit; tracks names 2.`
   - drum plugin (`isDrumTrack` but not `kind === "drum"`) → `invalid`:
     `Drum Synth is a drum plugin and has no pads; ask for the whole track.`
   - other non-drum track → `invalid`: `Bass 1 is not a drum kit; pads work on drum kits only.`
   - drum kit without listed pads → `invalid`: `Drum 004 has no pads with samples.`
4. range: `selectRange` (sequence, unchanged) or `selectMaterialBars` (below); `choose` returns as today, without pads
5. `selectPads` → on `unknown`: `notFound`:
   `Pad "Clap" not found in TrapSoul-Kit-JS Pure Love 90 F#m. Pads: A01 Kick, A02 Snare, …`
   (several: `Pads "Clap", "Rim" not found in …`)

Step 3 before step 4 means a wrong call is reported before "choose a range"; step 5 after 4 matches D3's order. D4's
"pads before clips" holds because clips are only looked at in rendering.

**Bars parsing** (`range.ts`): the regex and the two `invalid` checks of `selectBars` move into
`parseBars(text): { start, end } | RangeSelection-error`, used by `selectBars` and by material. No change in
`get_sequence` behaviour.

**Material bars** (`selectMaterialBars(scene, clips, text)` in `range.ts`, D7): parse; then, over the clips of the
selected tracks (shown window as today, `clipBars`): if there is at least one clip, every clip does not loop and
`start` is past each one's shown end → `notFound`: `Bar 9 is past the end: Bass-2 bars 1–4, Lead bars 1–8.`
Otherwise `{ startBar, endBar }` as asked (the end is cut per clip in rendering, not here, since clips differ). With
no clip for the selected tracks there is nothing to check: the result stays `No clips for the selected tracks.` as
today, not an empty "past the end" message. `args.bars` is turned into a string as in `sequenceText`, so a number is
that bar.

`clipBars` moves from `render.ts` to `model.ts` (exported, next to `playRange` and `pulsesPerBar`), so `range.ts`
does not depend on `render.ts`.

## Output (`src/render.ts`)

`renderSequence(p, seq, sel, tracks, opts)` and `renderMaterial(p, scene, tracks, opts)` take two new options in
`RenderOptions`: `focus?: PadFocus` and, for material, `bars?: { startBar, endBar }`.

**Notes of an entry with focus**: `audibleNotes(clip)` filtered to `focus.notes`, then to the bar range. The hidden
count (`hiddenText`) counts only notes on `focus.notes` (D6). Muted count and off-grid line follow automatically,
since both work on the notes passed in.

**Header** (`renderEntry`, D6):

```
### TrapSoul-Kit-JS Pure Love 90 F#m · Drum kit, 16 pads · pads A01 Kick, A03 Hat · 3 notes
```

Lines under the header, in this order, only when they apply:

- `A01 Kick and A05 Kick 2 are on the same note (C1) and cannot be told apart.` once per shared note (D5)
- `A03 Hat: no notes in bars 1–2` per selected pad without notes in the range (D6). The bars are the window the
  entry shows: in `get_sequence` the range of the title line; in `get_material` the clip's cut window (below), so a
  looped clip with `bars 3-6` and loop 1–4 says `no notes in bars 3–4`, since bars 5–6 repeat bars 1–2
- the grid, with rows only for notes that occur (as today)

With focus the entry is always shown, also with 0 notes (no grid then), and never goes into the
`No notes in this range: …` line (D6). Without a clip for the track in the scene, `No clips for the selected tracks.`
as today.

**Grid rows**: `renderDrumGrid` takes labels from `pads.rowLabels(track)` (D5, also without focus: today a shared note
names only its first pad).

**Material with bars** (D7):

- title: `## Scene 2 "Verse" · 5 clips · bars 5–8 · 130 BPM · material` (`barsText` instead of `N bars`)
- per clip, `w = clipBars(clip)`; the shown window is `[max(w.fromBar, startBar), min(w.toBar, endBar)]`
- clip line as today (`Clip "…" · bars 1–4 (looped)`), unchanged by the range
- looped clip (`isLooped`) and `endBar > w.toBar`: line `Clip loops bars 1–4; later bars repeat them.`; if the window
  is empty (start past the loop end), only header, clip line and this line: no pad lines (D6), since the asked bars
  repeat bars of the loop and "no notes" would read as silence
- not looped and window empty, or window with no notes: into `No notes in this range: …` at the end, like
  `renderSequence`
- "Whole scene" key line: unchanged, over the whole scene (as the sequence's "Whole sequence" line)

## Tools and CLI (`src/mcp.ts`, `src/cli.ts`)

Schemas:

```ts
const padRefs = z.array(z.string()).optional().describe(
  "Pads of one drum kit (needs exactly one track): label like A01, or the exact pad or sample name from an earlier result; no partial match, unlike tracks.",
);
get_sequence: + pads: padRefs
get_material: + bars: same schema as get_sequence's, described "Bar range of the clips, numbered as the result shows them: \"3\" or \"3-4\".", + pads: padRefs
```

`get_material` description gains: `With one track in tracks, that track's clip in the scene alone.` (D9). The
`get_sequence` `bars` description gains `as the result shows them` (D9).

CLI (D10): `--pad <a,b>` on `sequence` and `material` (split on `,` like `--track`); `--bars <from-to>` on
`material`. Exit codes come from `printView` unchanged: `usage` → 2, other `invalid` and `notFound` → 1.

README tool list: `pads` for both tools, `bars` for `get_material`.

## Clarifications from the spec check (2026-12-11)

- **Order of checks**: the D3 order applies to calls with `pads`. Without `pads` the order stays as today (range
  before tracks).
- **Material "not found"**: only when no selected clip loops and the start is past the shown end of every one (D7, as
  written in "Material bars" above).
- **Looped clip, empty window**: header, clip line and loop line, no pad lines, also with `pads` (exception written
  into D6).
- **"No notes in this range" with `pads`**: an entry with bars in the window is always rendered (header, pad lines),
  even with 0 notes. A non-looped clip with no bar in the window goes into `No notes in this range: …` also with
  `pads`, since it has no window to name bars for.
- **Sequence with `pads`, no clip for the track in the arrangement**: as today for a track without a clip; no pad
  lines.
- **Material bars, all clips**: notes are cut to each clip's window for every entry, with or without `pads`: header
  note count, muted and hidden counts, drum grid and melodic output.
- **Bar numbers in material**: the numbers the output shows (`clipBars`), also when they are wrong for a clip that
  starts after bar 1; 019 fixes that.
- **Signatures**: `focus` and `bars` are fields of `RenderOptions`, not positional parameters. `clipBars(clip, sig)`
  keeps its time signature; `selectMaterialBars(scene, clips, sig, text)`.
- **Listed pads**: "all pads" in `padNames` means the listed pads (`Track.pads`, pads with a sample).
- **Layer count**: `+1 layer` for two layers, `+N layers` from three.
- **Shared-note line**: once per shared note in an entry; the lines under the header go: existing lines (clip line,
  octave warning, hidden notes, same notes), then shared-note lines, then pad lines, then the grid.
- **Grid resolution with `pads`**: `chooseSteps` uses the notes of the whole track in the window, so a pad has the
  same grid as without `pads`.
- **Same notes with `pads`**: `sameNotes` compares whole clips as today, unchanged by the focus.
- **Messages per D3 case**: no track → `pads needs the drum kit in tracks.`; several → `pads works on one drum kit;
tracks names 2.`; drum plugin and other track kinds as in step 3 above, by track name. Parameter names as in the
  tools; the CLI prints the same text (004/D11).
- **Names**: the stored form is a layer's sample name, the shown form is the short name (`padNames`); both match.
- **CLI `--pad`**: split on `,` like `--track`; a name with a comma can only be given through the tools (accepted).
- **Shared notes without `pads`** (build review): the line `A01 Kick and A05 Kick 2 are on the same note (C1) and
cannot be told apart.` also appears in an unfiltered drum entry, once per shared note with notes shown (D5 is not
  limited to `pads`).
- **Header past the loop end** (build review): a looped clip whose window is past its loop end shows its header
  without the note count, then clip line and loop line; `0 notes` would read as silence (D7).
- **Pitch not read in material with `bars`** (build review): names only the tracks of rendered entries, as in
  `renderSequence`; a clip that goes into `No notes in this range` is not named.
- **Tests**: `test/render.test.ts` imports `shortPadNames` from `pads.ts` after the move.

## Errors

All new failures are `ViewResult`s, so MCP and CLI share them (004/D11, D17): wrong combination of arguments →
`invalid` with `usage`; wrong track kind → `invalid`; unknown pad or a start past all clips → `notFound`.

## Testing

- **Unit, synthetic kit** (`test/pads.test.ts`): `parsePadLabel` (`A01`, `a1`, `A1`, `H16`; `I01`, `A17`, `A00` →
  undefined); `selectPads` by label, short name, full stored name, any layer name, case; partial name unknown; several
  unknown named; duplicate ref once; label of an empty pad unknown; two pads on one note → `shared`; `padTitle` with
  layers; `padNames` equal for the whole kit and after any selection.
- **Views** (`test/views.test.ts`): each D3 case with message and `usage` flag; order (unknown track before pad checks,
  pad checks before "choose", unknown pad after range); empty `pads` ignored; `bars` + `locator` still a usage error.
- **Render** (`test/render.test.ts`): header with focus, counts over focus only, hidden count over focus, silent-pad
  lines, entry with 0 notes shown, shared-note line once and row label `A01 Kick / A05 Kick 2`; material bars: title,
  cut window, loop line, empty window, not-found message, no clip for the track gives `No clips for the selected
tracks.`; with pads on a looped clip: pad line names the cut window (`bars 3–4` for `3-6`, loop 1–4), no pad line
  when the window is empty.
- **Fixtures** (CI):
  - Berlin-35 TrapSoul: the first example of the requirements, exactly (AC1, AC7); `Clap` not found with pad list (AC2).
  - Berlin-35 Cuts with a clip added to the parsed project in the test: stored and shown name select A01 and D05 (AC3).
  - Berlin-34 Orch Snares: `A01 ST Hit +3 layers`; selected by `Perc-Orch-Snare ST Hit 2` and by `ST Hit` (AC4).
  - Berlin-32 scene 2 Bass-2 bars 5-8: loop line, no "no notes" (AC8); a drum plugin (`Drum Synth`) and "Drum 004"
    rejected (AC5).
- **CLI** (`test/cli.test.ts`): `--pad` and `material --bars` print the same text as the views; exit 2 for `--pad`
  without one `--track`, 1 for an unknown pad (AC5, AC11).
- **MCP** (`test/mcp.test.ts`): schemas accept `pads` and material `bars`; descriptions contain the D9 sentences
  (AC10); the 004 test that MCP messages name no CLI commands stays green.
- **Device**: none new; the manual test asks the assistant about one pad in two bars of Berlin-34 and compares with the
  MPC.

## Tasks

- [x] `pads.ts`: move `shortPadNames`, add `padNames`, `padTitle`, `rowLabels`, `parsePadLabel`, `selectPads`,
      `padList` (+ tests)
- [x] `model.ts`: move `clipBars` from `render.ts`
- [x] `range.ts`: `parseBars`, `selectMaterialBars` (+ tests)
- [x] `views.ts`: `pads` and material `bars`, checks in the order above (+ tests)
- [x] `render.ts`: focus in sequence and material, header part, pad lines, grid row labels, material bars (+ tests)
- [x] `mcp.ts`, `cli.ts`: parameters, options, descriptions (+ tests)
- [x] Fixture tests for Berlin-35, Berlin-34, Berlin-32
- [x] README tool list; `GLOSSARY.md`: "Pad" names label + name, layers
- [x] Check against the acceptance criteria
