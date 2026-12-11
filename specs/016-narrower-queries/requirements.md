# 016 Narrower queries

**Area:** code · **Version:** v1.1 · **Depends on:** 004 (built after 015: same header code) · **Design:** [design.md](design.md)

## Goal

The assistant fetches only the part of the song the conversation is about. Today a question about one kick in two
bars loads the whole drum kit over all bars (about 30 lines of grid), often plus the overview. Filtering by track
exists, but a drum kit is one track. Repeated "look again" questions are the common case, and the new part gets lost
in the rest.

From daily use (2026-12-04).

## Open questions

- None left (grill phase and two requirements reviews, 2026-12-05).

## Requirements

**Facts from the code and the sample projects**

- The file has no name of its own for a pad. Per pad it stores the layers with their sample names;
  `partialPresetName` is `<none>` on every pad of the sample projects. The output today names a pad by its label and
  the name of its first sample, shortened by words most pads of the kit share (Berlin-35: `A01 Kick` from
  `TrapSoul-Kick-JS Pure Love Kick`). Shortening needs at least 3 pads and drops words on 60 % of them.
- Only pads with at least one active sample are listed. Notes on other pads show as note names in the grid.
- A note in a clip carries a MIDI note, not a pad: the pad is found through the kit's pad-to-note map. Two pads on the
  same note cannot be told apart in the notes. Today the grid row names the first pad on the note only. No sample
  project has two pads on one note.
- The same sample on two pads occurs: Berlin-35, track "Cuts", A01 and D05 (stored as `A3 - Your Time Is Up (acapella)`, shown as
  `A3 Your Time Is Up (acapella)`: shortening splits on `-` and joins with spaces even when it drops nothing). Cuts has
  no notes in any sample project.
- Drum plugins (e.g. `DrumSynth:Multi`) have no pads in the file; their rows are note names. Berlin-32 "Drum 004" is a
  drum kit with no pads with samples.
- A clip in a scene shows its bars from its start to its end, or to its loop end if that is earlier, then
  `(looped)` (Berlin-32 scene 2: `Clip "Inst-Bass-F9 Filthy 808 140" · bars 1–4 (looped)` in an 8-bar scene). A looped
  clip is not repeated in the output. The loop start is ignored; with a clip start after bar 1 the shown bars are
  wrong (device check 2026-12-05). That is fixed by [019 Clip play range](../019-clip-play-range/), not here.
- The scene header counts all clips of the scene, also with `tracks` (`5 clips`).
- One clip by track and scene already works: `get_material` with `scene` and `tracks`. The tool description does not
  say so.
- `bars` and `locator` exclude each other in `get_sequence` (004/D17). The CLI gives the same text as the tools
  (004/D11).

**Decisions**

- **D1** New parameter `pads` in `get_sequence` and `get_material` (changes 004/D13): a list of pads, each by label or
  by name. A label is a bank A–H and a number 1–16 (`A01`, `a1`, `A1` are the same pad); a string that is a label is
  taken as a label. A name matches exactly, case ignored, either the shortened name the output shows (`Kick`) or the
  full name of a sample on the pad. No partial match, unlike `tracks`. — _because_ the assistant takes the name from
  an earlier result and does not have to guess; a partial match would also hit `Sidekick` and nothing gains from it
  (user, 2026-12-05).
- **D2** Every pad in the output is named by label and name together (`A01 Kick`), as today; label and name are the
  unique designation. Names are shortened over the whole kit, so a pad has the same name in every result, filtered or
  not. A name that is on several pads (the same sample loaded twice) selects all of them; the result names each by
  label. A pad with several layers is named by its first layer and the count of the others (Berlin-34 kit
  "Acoustic-Perc-Orch Snares": `A01 ST Hit +3 layers`); the full name of every layer selects it (D1), and
  `+3 layers` is not part of the name. — _because_ the label settles what the name leaves open, a name that
  changed with the filter could not be asked for again, and the MPC shows all layer names (device check 2026-12-05).
- **D3** `pads` needs `tracks` with exactly one track, and that track must be a drum kit with pads. Otherwise the call
  is invalid input (an error result, as in 004/D17) with a message saying why: no track, several tracks, not a drum
  kit (drum plugin: "has no pads, ask for the whole track"), or `Drum 004 has no pads with samples`. In the CLI, `pads` without exactly one track is a usage error
  (exit 2), the other cases invalid input (exit 1), as today. An empty `pads` is ignored, like an empty `tracks`. Order
  of checks: track not found, then D3, then the range (including "choose a range" for long sequences), then pads not
  found (D4). — _because_ one
  kit per question is the case from daily use; a rule for pads across several kits would add cases nobody asked for.
- **D4** Pads that do not match give "not found" (a normal result, as for tracks in 004/D17): all unknown ones are
  named, with the pads of the kit (`A01 Kick, A02 Snare, A03 Hat, …`). One unknown pad fails the whole call. Pads are
  checked before clips, so an unknown pad is reported even if the track has no clip in the scene. — _because_ the
  assistant can correct itself from the list without another call.
- **D5** Pads select by their note (see facts): a pad that shares its note with another pad brings that pad's notes
  too. The grid row of a shared note names all its pads (`A01 Kick / A05 Kick 2`), and the result says once that they
  cannot be told apart. — _because_ the file does not tell them apart; saying it keeps the advice honest.
- **D6** With `pads`, the track header names the selected pads after the kit (`### TrapSoul-Kit-JS Pure Love 90 F#m ·
Drum kit, 16 pads · pads A01 Kick · 8 notes`). Note counts, muted and hidden notes and notes off the grid count the
  selected pads only. A selected pad without notes in the range is named (`A01 Kick: no notes in bars 4–8`). With `pads`
  the track header and these lines always appear, even when no selected pad has a note in the range, except for a looped
  clip whose window is past its loop end (D7: only the loop line then); if the track has no clip in the scene, the
  result says "No clips for the selected tracks." as today. Key estimate and chords stay off for drum kits, as today. —
  _because_ the assistant must see that it looks at a part of the kit, and that silence on a pad is an answer, not a
  missing row.
- **D7** New parameter `bars` in `get_material` (changes 004/D13), same form as in `get_sequence` (`"3"`, `"3-4"`, a
  number is that bar). Bars are numbered as the output shows them for each clip. The scene header shows the range
  instead of the scene length (`## Scene 2 "Verse" · 5 clips · bars 3–4 · 130 BPM · material`). A clip's shown end is
  its end, or its loop end if it loops. Each clip is cut to the range; an end past a clip's shown end is cut to it
  without a message. For a looped clip, bars after its loop end are in range and say `Clip loops bars 1–4; later bars
repeat them.`, not "no notes". Clips with no bar in the range (only possible without loop) go into one line, as in
  `get_sequence` (`No notes in this range: Bass-2`). When no selected clip loops and the start is past the shown end of
  every one, the call is "not found" (a normal result) naming their bars; a looping clip always has bars in range. —
  _because_ the numbers the assistant reads are the numbers it can ask for; scenes have no song bars; and "no notes" for
  a clip that loops would read as silence.
- **D8** `pads` combines with `bars` or with `locator` in `get_sequence`, and with `bars` in `get_material`. `bars` and
  `locator` stay exclusive (004/D17). — _because_ "the kick in bars 4 and 8" is the common question.
- **D9** Tool descriptions: `get_material` says that `tracks` with one track gives that track's clip in the scene
  alone. `bars` gives bar numbers as the result shows them. `pads` takes a label or the exact name from an earlier
  result, no partial match (unlike `tracks`). — _because_ the function exists; the assistant only uses what the
  description tells it.
- **D10** The CLI gets the same: `--pad <a,b>` for `sequence` and `material` (like `--track <a,b>`), `--bars` for
  `material`, with the same text
  (004/D11). — _because_ the views are shared, and the CLI is how the output is checked by hand.

**Non-goals**

- Only what changed since the last call ("bars 4 and 8: kick on 1 new"). With D1–D8 a repeated question is a few
  lines, which was the problem. Taken up again only if daily use (`findings.md`) shows the need; it would need the
  "state id" follow-up in `ROADMAP.md` first.
- Pads in drum plugins, notes on pads without a sample, or a note filter (`C1`) for melodic tracks.
- Pads across several drum kits in one call.
- Which bars and notes of a clip play (clip start, loop start, loop end): [019](../019-clip-play-range/).
- Repeats of a looped arrange clip in `get_sequence`: [019](../019-clip-play-range/).
- Seeing changes without saving on the MPC: not possible from the project file; belongs to
  [009 Live state](../009-live-state/).

**Device checks** (grill phase)

- 2026-12-05, Berlin-34, kit "TrapSoul-Kit-JS Surreal 134 D#m": pad labels on the MPC match the output (A01, A02, A03,
  A04, A08). The MPC shows the full sample name, the output the shortened one. Kit "Acoustic-Perc-Orch Snares", A01
  with four layers: the pad view shows all four sample names.
- 2026-12-05, clip start moved to bar 3: the MPC plays bars 3–8, then loops bars 1–8. Moved to
  [019](../019-clip-play-range/).

**User-visible behaviour** (Berlin-35 and Berlin-32)

```
get_sequence { "bars": "1-2", "tracks": ["TrapSoul"], "pads": ["Kick", "A03"] }

## Sequence 1 "Sequence 01" · bars 1–2 · 180 BPM
...
### TrapSoul-Kit-JS Pure Love 90 F#m · Drum kit, 16 pads · pads A01 Kick, A03 Hat · 3 notes
          B1               B2
          1...2...3...4... 1...2...3...4...
A01 Kick  ................ x...............
A03 Hat   o............... X...............
```

```
get_sequence { "tracks": ["TrapSoul"], "pads": ["Clap"] }

Pad "Clap" not found in TrapSoul-Kit-JS Pure Love 90 F#m. Pads: A01 Kick, A02 Snare, A03 Hat, A04 Hat 2, …
```

```
get_material { "scene": 2, "tracks": ["Bass-2"], "bars": "5-8" }

## Scene 2 "Verse" · 5 clips · bars 5–8 · 130 BPM · material
...
Clip loops bars 1–4; later bars repeat them.
```

## Acceptance criteria

- [x] `pads` by label (`A01`, `a1`) and by exact name (case ignored, short or full sample name) selects the pad in
      `get_sequence` and `get_material` (D1).
- [x] A partial name (`Kic`) is not found; the message names all unknown pads and lists the kit's pads (D1, D4).
- [x] Berlin-35 "Cuts" with a constructed clip (Cuts has no notes): the name of the sample on A01 and D05, stored or
      shown form, selects both; the header names both labels (D2, D6).
- [x] A pad's name is the same with and without `pads`; a pad with several layers shows `+N layers` and is selected
      by the full name of any layer or by its shown name without `+N layers` (D2).
- [x] `pads` with no track, two tracks, a drum plugin, a melodic track or a kit without pads is an error result with a
      message saying why; CLI exit codes, empty `pads` and the order of checks as in D3 (D3).
- [x] Two pads on the same note (constructed kit, no sample project has one): the row names both, the result says so
      once (D5).
- [x] Header with `pads`: selected pads named, counts over the selected pads only; a selected pad without notes in the
      range is named; header and pad lines also when no selected pad has notes (D6).
- [x] `get_material` with `bars`: header shows the range, clips cut to their shown end, bars after a loop end give
      the loop line (Berlin-32 scene 2, Bass-2, bars 5-8), clips without bars in the range in one line, a start past
      all clips that do not loop is "not found" with their bars (D7).
- [x] `pads` with `bars`, and `pads` with `locator`, work; `bars` with `locator` stays an error (D8).
- [x] Tool descriptions as in D9.
- [x] CLI `--pad` and `material --bars` give the same text as the tools (D10).

## Outcome

- Built as designed. Spec check: 19 findings, 13 real. Build review (Opus, fresh context): two rounds, 14 findings, all
  real (among them: hidden-note counts not cut to the `bars` window, pads dedupe by spelling, tests weaker than their
  names).
- Decisions added during the build review: the shared-note line also without `pads`; no note count in the header past
  a loop end; "Pitch not read" over the shown entries only.
- Manual test passed on 2026-12-11 (second run; the first used the old code). In an 8-bar song the assistant loaded the
  whole kit instead of using `pads`, which is reasonable there; it used `pads` later on its own.
- User review: `SongOptions` in the CLI renamed to `NoteViewFlags`.
