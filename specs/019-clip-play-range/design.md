# 019 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-11

## Overview

One function decides which part of a clip plays: `playRange()` in `src/model.ts`. Today it returns `[start, end)` and
`isLooped()` says whether the loop end cuts it. Both are replaced by a range with a kind; every user (`audibleNotes`,
`clipBars`, fingerprint, scene length, `render.ts`, `range.ts`) reads the kind instead of comparing pulses itself.

```
parse.ts: parseClip(track, raw, scene?) ─▶ Clip { …, scene? }
                                             │
model.ts: playRange(clip) ─▶ PlayRange (looped | once | unknown)
          playedSpan(range) ─▶ [start, end) or undefined
          ├─ audibleNotes(clip)      key estimate, outside the scale, note counts (D6)
          ├─ clipBars(clip, sig)     bar windows, selectMaterialBars (D5a, D6)
          ├─ content.ts fingerprint  same notes as (D5)
          └─ parse.ts parseScene     longest clip (D6)
render.ts: clipRangeText(range, sig) clip line (D1, D2, D4a); sequence loop in headers (D3)
```

## Model (`src/model.ts`)

```ts
/** Which part of a clip plays (019/D1–D4a). Pulses from the start of the clip's content. */
export type PlayRange =
  /** Scene clip, loop on: start → loopEnd once, then loopStart → loopEnd repeats. */
  | { kind: "looped"; start: number; loopStart: number; loopEnd: number }
  /** Scene clip with loop off, or Arrange clip: start → end once. */
  | { kind: "once"; start: number; end: number }
  /** No decision covers the stored values (D4a); `reason` is shown, e.g. "start bar 3 after loop end bar 2". */
  | { kind: "unknown"; reason: string };

export function playRange(
  clip: Pick<Clip, "startPulses" | "endPulses" | "loop" | "scene">,
  sig?: TimeSignature,
): PlayRange;
/** [min(start, loopStart), loopEnd) or [start, end); undefined when unknown. */
export function playedSpan(r: PlayRange): { start: number; end: number } | undefined;
```

Rules, in this order:

| Clip                        | Condition                            | Range                                                 |
| --------------------------- | ------------------------------------ | ----------------------------------------------------- |
| Arrange (`scene` undefined) | `startPulses > 0`                    | unknown: `Arrange clip starts at bar N (not checked)` |
| Arrange                     | `startPulses >= endPulses`           | unknown: `start bar N not before clip end bar M`      |
| Arrange                     | otherwise                            | once `[startPulses, endPulses)`; loop fields ignored  |
| Scene, loop on              | `loop.startPulses >= loop.endPulses` | unknown: `loop start bar N not before loop end bar M` |
| Scene, loop on              | `startPulses >= loop.endPulses`      | unknown: `start bar N not before loop end bar M`      |
| Scene, loop on              | otherwise                            | looped (D1); `endPulses` ignored                      |
| Scene, loop off             | `startPulses >= endPulses`           | unknown: `start bar N not before clip end bar M`      |
| Scene, loop off             | otherwise                            | once `[startPulses, endPulses)` (D2)                  |

Bar numbers in reasons: a position's bar is `floor(p / ppb) + 1`, an end's bar `ceil(p / ppb)`; `sig` defaults to
`DEFAULT_TIME_SIGNATURE`, as `clipBars` does today.

- `isLooped()` is removed; callers use `playRange(c).kind === "looped"`.
- `audibleNotes(clip)`: notes inside `playedSpan`; for unknown **all** notes (D4a: shown in full, so they also go into
  the key estimate; the clip line says the played part is unknown).
- `clipBars(clip, sig)`: from `playedSpan`; for unknown from the first to the last note (at least bar 1).
- `Note.time` doc comment: "pulses from the start of the clip's content" (was "from clip start").

## Parsing (`src/parse.ts`)

- `parseClip(trackName, raw, indexByName, scene?)` sets `scene` itself, so `playRange` knows Arrange from scene
  before the fingerprint is taken. `parseScene` stops spreading `scene` afterwards.
- `parseScene`: clips are kept when `fingerprint !== ""` (as today). Length: the last bar any clip plays,
  `ceil(max end / ppb)`, with `end` from `playedSpan`, for unknown the end of the last note. `Scene.lengthBars` keeps
  its name; only the output wording changes (D6).

## Fingerprint (`src/content.ts`)

`fingerprint(notes, range: PlayRange)`: hash over

- one line for the range: `r|looped|start|loopStart|loopEnd`, `r|once|start|end` or `r|unknown|<reason>`;
- the notes inside `playedSpan` (all for unknown) with their **absolute** `time` (D5), not `time - start`.

Empty notes still give `""`. Two clips are "same notes as" only with identical range and notes at the same places;
a shifted copy has other times and another range line. `sameNotes()` is unchanged.

## Output (`src/render.ts`, `src/range.ts`)

**Clip line** (`get_material`), new `clipRangeText(range, sig)`:

| Range                             | Text                                                   |
| --------------------------------- | ------------------------------------------------------ |
| looped, `start === loopStart`     | `bars 1–16 looped`                                     |
| looped, `start !== loopStart`     | `bars 3–8 once, then 1–8 looped`                       |
| looped, start in loop start's bar | `from 1.3.000 once, then 1–8 looped`                   |
| once                              | `bars 3–8 once`                                        |
| unknown                           | `bars unknown (start bar 3 not before loop end bar 2)` |

First pass `start → loopEnd`, loop `loopStart → loopEnd`, each with `barsText`. Replaces `${barsText} (looped)`.

The line states what plays, not the screen fields (Start, Loop Start, Loop Length), decided with the user 2026-12-11:
the fields would leave the play order for the assistant to work out each time, the error this spec fixes; with loop
off the end is `endPulses`, which no screen field shows; and the bar numbers match the note lines below.

**Loop line** with `bars` (D5a), when the clip loops and either the asked bars reach past the clip or the start differs
from the loop start: `Clip loops bars ${loopStart}–${loopEnd}.`, with `; later bars repeat them` before the full stop
when the asked bars reach past the clip (build review).

**Unknown range**, extra line under the clip line: `Played part unknown: notes shown in full.` (no count: `bars` or
pads may show only part of them). No "outside the played bars" line for such a clip. In `get_sequence` an Arrange clip
with an unknown range gets the clip line and this line too (build review).

**Notes outside** (D4): `hiddenText` reads `N more notes outside the played bars (not played)`.

**Sequence loop** (D3): when `seq.loop.enabled`, `renderSequence`'s title line gets ` · sequence loop bars 1–4` after
the bars, and the overview's sequence line the same part after `N bars`. Bars from `seq.loop` with `clipBars`-style
rounding. Not shown when the loop covers the whole sequence (the default; it says nothing), clarified in the
build 2026-12-11.

**Scene length** (D6): overview `… · longest clip 16 bars` and `renderMaterial` header `… · longest clip 16 bars …`
(when no `bars` are given) instead of `16 bars`.

**`range.ts` `selectMaterialBars`**: `loops` from the kind; unchanged otherwise (D5a: a request is past the end only
if its start is after the last bar every non-looping clip plays).

**`renderMaterial`** `soundFor(…, timelineEnd)`: `playedSpan(…)?.end ?? clip end`; window `w` from `clipBars` as today,
so `bars 1–2` on the clip-start fixture shows clip bars 1–2 (D5a).

`renderSequence` needs no own change: Arrange clips get the once range, so `audibleNotes` and `hiddenText` follow (D3).

## Docs

- ADR 0003: section "Amendment 2026-12-11 (spec 019)" with the table of ranges above, in words; the original decision
  stays as written.
- `GLOSSARY.md`: "Clip end" (the end that plays: loop end with loop on, `endPulses` with loop off; `endPulses` is not
  on the screen), "Audible note" (inside the played range, link ADR 0003), "Note" (time from the start of the clip's
  content), "Fingerprint" / "Same notes" (absolute positions and playback, D5). New entry "Played range".
- `docs/xpj-format.md` §7.1: the rule and the device checks of 2026-12-11; field table for clips: `endPulses` written
  by Set End, `loopEndPulses` by Loop Length and Set End; Arrange clip loop follows the sequence loop.
- `ROADMAP.md`: close the follow-up "Same notes as Bass …" (D5); new follow-ups: note cut at the loop end (D4),
  each unknown range of D4a, Arrange clip with start after 0.

## Testing

- **Fixture** `test/fixtures/Berlin-34-clip-start.xpj` from `samples/` (device copy, firmware 3.10.1.12). Derived cases
  are built in the test from a decoded fixture with changed raw clip fields, then `parseProject`:
  loop off on "Bass 1"; loop off on Berlin-35 scene 5 TrapSoul; start after loop end; a second clip with the same notes
  shifted by two bars; an Arrange clip with start after 0.
- `model.test.ts`: `playRange` table, one case per row above; `playedSpan`; `audibleNotes` for unknown.
- `parse.test.ts`: scene lengths (Berlin-35 scene 1 → 8, scene 5 → 16), note counts of the acceptance criteria.
- `render.test.ts` / `views.test.ts`: clip lines, loop line, unknown line, hidden line, sequence loop in the headers,
  `longest clip`, Berlin-35 `get_sequence` bars 5–8, `get_material` bars 1–2 on the clip-start fixture, key estimate of
  Berlin-35 scene 1 with the "Lead 1" notes of bars 5–8, same notes (D5).
- Existing expected outputs change broadly (every looped clip line, scene lengths): updated in the same commit as the
  code, each change checked against D1–D6, not regenerated blindly.

## Tasks

- [x] Fixture `Berlin-34-clip-start.xpj` into `test/fixtures/`
- [x] `model.ts`: `PlayRange`, `playRange`, `playedSpan`; remove `isLooped`; `audibleNotes`, `clipBars`; tests
- [x] `parse.ts`: `scene` into `parseClip`, scene length from `playedSpan`; tests
- [x] `content.ts`: fingerprint over range and absolute times; tests (D5)
- [x] `render.ts`: `clipRangeText`, loop line, unknown line, hidden line, sequence loop, `longest clip`; `range.ts`
      kind; tests
- [x] Update existing expected outputs, checked against the decisions
- [x] Docs: ADR 0003 amendment, `GLOSSARY.md`, `docs/xpj-format.md` §7.1, `ROADMAP.md` follow-ups
- [x] `npm test`, `npm run typecheck`, `npm run format:check`
