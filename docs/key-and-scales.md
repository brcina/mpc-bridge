# Key and scales

The key of a song comes from Pad Perform (root and scale), from a tag in a name, and as an estimate from the notes; all
are hints, not rules.

**Scales the MPC does not save.** With Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop or Whole Tone set
in Pad Perform, the MPC writes "Chromatic" into the project and reloads it with Chromatic (checked on MPC 3.10,
2026-12-11). So "Chromatic" in the file gives `key unknown`. The other scales are saved.

**Key tag in a name.** To state the key of a sequence or scene anyway, put it between `##` in its name (the MPC's
keyboard has no square brackets; `[...]` works too where it can be typed):

```
Verse ##C# Hungarian Gypsy##
Bridge ##A Dorian##
Chorus ##Eb Major##
```

Root as on the MPC (`C`, `C#`, …, `B`; flats like `Eb` are accepted), then the scale name as in the Pad Perform list, case-insensitive; the space after the root may be left out. The tag applies to that sequence or scene and goes before Pad Perform, so a bridge can have its own
scale. A tag that cannot be read is shown as such. Names without `##…##` or `[…]` are never read as a key.

Scale names the tag accepts, with their notes in semitones from the root:

| Scale            | Notes            | Scale           | Notes          |
| ---------------- | ---------------- | --------------- | -------------- |
| Major            | 0 2 4 5 7 9 11   | Dorian          | 0 2 3 5 7 9 10 |
| Natural Minor    | 0 2 3 5 7 8 10   | Phrygian        | 0 1 3 5 7 8 10 |
| Aeolian          | 0 2 3 5 7 8 10   | Lydian          | 0 2 4 6 7 9 11 |
| Harmonic Minor   | 0 2 3 5 7 8 11   | Mixolydian      | 0 2 4 5 7 9 10 |
| Melodic Minor    | 0 2 3 5 7 9 11   | Locrian         | 0 1 3 5 6 8 10 |
| Pentatonic Major | 0 2 4 7 9        | Flamenco        | 0 1 4 5 7 8 11 |
| Pentatonic Minor | 0 3 5 7 10       | Gypsy           | 0 2 3 6 7 8 10 |
| Blues            | 0 3 5 6 7 10     | Hungarian Gypsy | 0 2 3 6 7 8 11 |
| Whole Tone       | 0 2 4 6 8 10     | Persian         | 0 1 4 5 6 8 11 |
| Major Bebop      | 0 2 4 5 7 8 9 11 |                 |                |

The notes of the seven unsaved scales were recorded from the MPC's pads; Blues as the MPC plays it was not checked.
Whether a long tag fits the MPC's name length is not checked either.

**Notes fit.** Where there are enough notes, a line lists the scales and roots that hold every note played, e.g.
`notes fit: C Hungarian Gypsy, G Persian (+3 more)`. Several fits stay visible; the tool does not pick one.
