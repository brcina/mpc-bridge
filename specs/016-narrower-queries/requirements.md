# 016 Narrower queries

**Area:** code · **Version:** v1.1 · **Depends on:** 004, 015 · **Design:** –

## Goal

The assistant fetches only the part of the song the conversation is about. Today a question about one kick in two
bars loads the whole drum kit over all bars (about 30 lines of grid), often plus the overview. Filtering by track
exists, but a drum kit is one track. Repeated "look again" questions are the common case, and the new part gets lost
in the rest.

From daily use (2026-12-04).

## Open questions

- None left from the grill phase (2026-12-05). Device checks below are still to be done.

## Requirements

**Facts from the code and the sample projects**

- The file has no name of its own for a pad. Per pad it stores the layers with their sample names;
  `partialPresetName` is `<none>` on every pad of the sample projects. The output today names a pad by its label and
  the name of its first sample, shortened by words most pads of the kit share (`A01 Kick` from
  `TrapSoul-Kick-JS Pure Love Kick`).
- Only pads with at least one active sample are listed. A note in a clip carries a MIDI note, not a pad: the pad is
  found through the kit's pad-to-note map. Two pads on the same note cannot be told apart in the notes.
- Drum plugins (e.g. `DrumSynth:Multi`) have no pads in the file; their rows are note names.
- A clip in a scene shows its own bar numbers (`Clip "Verse" · bars 1–4`), counted from the start of the clip's
  timeline; the played part can start later than bar 1.
- One clip by track and scene already works: `get_material` with `scene` and `tracks`. The tool description does not
  say so.

**Decisions**

- **D1** New parameter `pads` in `get_sequence` and `get_material`: a list of pads, each by label (`A01`, case
  ignored) or by name. A name matches exactly, case ignored, either the shortened name the output shows (`Kick`) or the
  full name of a sample on the pad. No partial match. — _because_ the assistant takes the name from an earlier result
  and does not have to guess; a partial match would also hit `Sidekick` and nothing gains from it (user, 2026-12-05).
- **D2** Every pad in the output is named by label and name together (`A01 Kick`), as today; label and name are the
  unique designation. A name that is on several pads (the same sample loaded twice) selects all of them; the result
  names each by label. — _because_ the label settles what the name leaves open, and the assistant can narrow to the
  label in the next call.
- **D3** `pads` needs `tracks` with exactly one track, and that track must be a drum kit. Otherwise the call is
  rejected with a message saying so (drum plugin: "has no pads, ask for the whole track"). — _because_ one kit per
  question is the case from daily use; a rule for pads across several kits would add cases nobody asked for.
- **D4** A pad that does not match gives "not found" with the pads of the kit (`A01 Kick, A02 Snare, …`), like an
  unknown track today. — _because_ the assistant can correct itself from the list without another call.
- **D5** Pads select by their note (see facts): a pad that shares its note with another pad brings that pad's
  notes too, and the result says so once (`A01 Kick and A05 Kick 2 share note C1`). — _because_ the file does not tell
  them apart; saying it keeps the advice honest.
- **D6** The result names the selected pads in its header (`pads A01 Kick, A03 Snare`). Key estimate and chords are
  not computed for drum kits today and stay so. — _because_ the assistant must see that it looks at a part, not the
  whole kit.
- **D7** New parameter `bars` in `get_material`, same form as in `get_sequence` (`"3"`, `"3-4"`, a number is that
  bar). Bars are the clip's own bar numbers as the output shows them. With several clips each clip is cut to the
  range; a clip that has no bar in the range is listed with "no notes in this range". A start past the end of every
  selected clip is an error naming their lengths. — _because_ the numbers the assistant reads are the numbers it can
  ask for; scenes have no song bars.
- **D8** `pads` and `bars` combine with each other and with `locator` (`get_sequence`). — _because_ "the kick in
  bars 4 and 8" is the common question.
- **D9** The description of `get_material` says that `tracks` with one track gives that track's clip in the scene
  alone. Descriptions of `pads` and `bars` say that the names come from an earlier result. — _because_ the function
  exists; the assistant only uses what the description tells it.

**Non-goals**

- Only what changed since the last call ("bars 4 and 8: kick on 1 new"). With D1–D8 a repeated question is a few
  lines, which was the problem. Taken up again only if daily use (`findings.md`) shows the need; it would need the
  "state id" follow-up in `ROADMAP.md` first.
- Pads in drum plugins, or a note filter (`C1`) for melodic tracks.
- Pads across several drum kits in one call.
- Seeing changes without saving on the MPC: not possible from the project file; belongs to
  [009 Live state](../009-live-state/).

**Device checks** (grill phase, to be done)

- Pad labels and names: compare the output for one kit of Berlin-34 with the MPC (pad label, sample name shown in
  Program Edit). Check one pad with two layers: which name does the MPC show?
- Clip bars: a clip whose played part starts after bar 1; do the bar numbers in the output match those in the MPC's
  clip view?

**User-visible behaviour**

```
get_sequence { "bars": "4-8", "tracks": ["Drums"], "pads": ["Kick"] }

## Sequence 1 "Song" · bars 4–8 · 92 BPM
### Drums · Drum kit · pads A01 Kick
...
```

```
get_material { "scene": 2, "tracks": ["Drums"], "pads": ["Clap"] }

Pad "Clap" not found in Drums. Pads: A01 Kick, A02 Snare, A03 Hat, A04 Hat 2
```

## Acceptance criteria

- [ ] `pads` by label and by exact name (case ignored) selects the pad in `get_sequence` and `get_material` (D1).
- [ ] A partial name (`Kic`) is not found; the message lists the kit's pads (D1, D4).
- [ ] A name on two pads selects both; the header names both labels (D2, D6).
- [ ] `pads` with no track, two tracks, a drum plugin or a melodic track is rejected with a message saying why (D3).
- [ ] Two pads on the same note: the result says so once (D5).
- [ ] `get_material` with `bars` returns only those bars, in the clip's own numbering; a clip outside the range is
      listed without notes; a start past all clips is an error with their lengths (D7).
- [ ] `pads` with `bars` and with `locator` works together (D8).
- [ ] Tool descriptions name one clip by track + scene and say where pad names come from (D9).
- [ ] Device checks above done, results with date in this file.

## Outcome

_After the build: findings, deviations._
