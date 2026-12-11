# 012 Song model: sequences, arrangement, locators, clip matrix

**Area:** both · **Version:** v1 · **Depends on:** – · **Blocks:** 004 · **Design:** [design.md](design.md) · **Changes:** the parser and the output of
`overview`/`track`/`tracks` (v1, local files)

## Goal

`mpc-bridge` describes a project the way it is built on the MPC: the song as sequences (its building blocks) with
their arrangement and locators, and the clip matrix as shared material. Today's parser only reads each sequence's Arrange layer
and ignores the clip matrix and the locators.

## Findings (2026-11-29; projects with firmware 3.9/3.10, device tests on copies of one project)

**Structure**

- `sharedClipMatrixData` (top level) is the clip matrix, **shared by all sequences**: 8 rows (scenes) by default, more if
  the user adds them, with
  `name`, `optionalColour`, `optionalTempo`, `clips[]` (keyed by track name), `optionalWhen`, `optionalAction`.
  `../refs/MPC-project-file-definitions` (older firmware) only knows it as "always empty".
- Each sequence has its own **Arrange**: `sequences[].trackClipMaps[0]`, one clip per track. In the matrix view it is
  the extra row "Arrange".
- Row numbering, in the UI and in `currentClipRow` / `clipPlayerData`: **0 = Arrange, 1… = `sharedClipMatrixData[0…]`**.
- **Recording an arrangement copies notes** into the Arrange clips (sequence grew from 8 to 70 bars, loop off);
  `track.arrangementClipMap`, `sharedClipMap` stay empty. No structure is stored with the notes.
- **Locators**: per sequence exactly **6 slots** (`positions[{bar,beat,pulse}]`, `names`, `colours`), the MPC allows no
  more. `bar` is **0-based**; unused slots have `bar=-1`; unnamed locators get default names ("5", "6").
  The top-level `locators` stay empty.
- **Song mode**: `songs` has 32 slots (`name`, `ignoreTempo`, `items[]`); `items` is empty in every project so far
  (song mode never used), format unknown.

**Playback (live state, for reference)**

- On Play, each track plays its clip in the selected scene, otherwise its Arrange clip.
- `clipPlayerData.trackClipTransportMap` holds what each track plays (row number, 0 = Arrange). A missing track means
  "follows Arrange" in a sparse map and "stopped" in a full map (written after a track was stopped).

**Names**

- Scene and clip names are unreliable: default names ("1"…"8"), clips on different tracks named alike ("Chorus"), a
  scene named "1" that is a copy of "Chorus". **Content (notes, automation) is the source of truth.**
- Content fingerprints (hash over audible notes) find clips with the same notes across scenes and tracks.
- The structure of an Arrange can be reconstructed from content (each bar matched against scene clips: Intro 1–9,
  Bridge 10–17, Chorus 19–50, Verse 51–70 as recorded). Not used here: clips are temporary material and may be gone
  once a song is arranged; locators carry the structure (→ 013).

## Requirements

_Grill phase 2026-11-29, complete._

**Decisions**

- **D1** Song model, three levels — _because_ that is how songs are built on the MPC (user's workflow):
  - **Song** = the sequences. Ordered by song mode once its format is verified (D7); until then in sequence order.
  - **Sequence** = a song part with its own **arrangement** (the Arrange clips: what plays, bar by bar) and up to six
    **locators**: named positions inside the part, used as shortcuts.
  - **Clip matrix** = shared **material**: the scenes with their clips, the same for every sequence. Not part of the
    song until recorded into an arrangement.
  - Terms: "building block" always means a sequence; clips and scenes are "material" (glossary).
- **D2** What a sequence contains musically is its **arrangement**: per track the audible notes of the Arrange clip
  (ADR 0003). Scene clips are material, not part of the song until recorded into an arrangement. — _because_ clips are
  temporary and only play while launched live.
- **D3** **Locators** are named positions inside a sequence, shortcuts to a point within the part (e.g. "drop" inside
  a chorus sequence), not names of song parts. They are shown with their bar (1-based: file `bar` + 1) and can be
  used to address a range: from a locator to the next one or the end of the sequence. Names are shown as they are,
  always with the bar, so a default name ("5") is visible as such. Unused slots and locators past the end of the
  sequence are ignored. Two locators on the same bar are reported as a notice (likely a mistake).
- **D4** A sequence without locators simply has none; addressing then works by bar range. Structure is not
  reconstructed from content (→ 013).
- **D5** **Scenes** are listed only if they contain at least one clip with audible notes inside its play range
  (ADR 0003); automation alone is not content. Listed with their name and number (1-based, 8 by default, can be more), the tracks they have such clips on, and their length. Other
  scenes and clips are omitted.
- **D6** **Clips are identified by content**, not by name: a fingerprint over the audible notes (not automation,
  name, colour, selection, events past the clip end). Tracks with the same notes within an arrangement or a scene
  are usually intended (layering, e.g. Bass and Sub with different instruments), not a mistake: the output shows the
  notes once and says which tracks play the same notes (`Sub: same notes as Bass`). This keeps the output short
  without losing anything. Copies between scenes are not reported (scenes are temporary material). Near-copies
  (one note different, transposed) are not detected here (→ 013). The fingerprint is also the basis for 013.
- **D7** Song mode is not evaluated until a project uses it; then a device test fixes the format and this spec is
  extended.
- **D8** Live state is not part of the model: which scene is selected (`currentClipRow`), what each track plays
  (`clipPlayerData`), stopped tracks, follow actions (`optionalWhen`/`optionalAction`).
- **D9** The parser, the model and the output of `overview`/`track`/`tracks` switch to this model;
  `docs/xpj-format.md` §6 is rewritten (its "only one row seen" looked at the wrong structure).
- **D10** Detail is addressed by sequence, then by locator range or bar range, then by track (needed by 004's lazy loading).
  Scene clips can be shown on request, as material.

- **D11** **Key**: the Pad Perform setting (`padPerformSettings.baseNote`, `scaleType`) is the key and scale the
  user intends to play in. It is a hint, not a constraint: notes outside it can be played anyway (e.g. from a MIDI
  keyboard). `mpc-bridge` delivers **facts, the assistant judges**:
  - the declared key; a missing Pad Perform block is reported as "key unknown", not as no key (changed by
    [020/D1](../020-cleanup-v1.1/requirements.md));
  - the notes outside the declared scale: pitch class, share of note time, bars and tracks;
  - a key estimate from the audible notes, labelled as an estimate.
    Whether an out-of-scale note is a passing tone, a blue note, a borrowed chord or a mistake is a musical judgement;
    the assistant raises it with the user when it looks unintended (004/D15). There is no fixed threshold. — _because_
    in music theory the key is a centre, not a rule: notes outside the scale are common and often intended.
    If `scaleType` is "Chromatic", no key is declared and only the estimate is given. `padPerformSettings.type`
    (Chromatic/Scales/Harmonize) and `startOctave` only lay out the pads and are not evaluated. The top-level `key` (always
    "C Major" so far) is ignored. Verified on 4 projects: setting and estimate agree.
    The facts are given per sequence (its arrangement): audible notes of non-drum, non-muted tracks, weighted by note
    length. Muted notes do not count; a note with velocity 0 is muted as well. If there are too few notes for an
    estimate, the output says so.

- **D12** Output is English (004/D3); the German glossary column goes away.
- **D13** Commands (user-visible, one per 004 tool; changes 003/D9, replaces `track`/`tracks`):
  ```
  mpc-bridge overview  [project|file.xpj]
  mpc-bridge sequence  [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
  mpc-bridge material  [project|file.xpj] <scene> [--track a,b] [--steps 16|32]
  ```
  - `overview` covers all sequences; it has no `--seq`.
  - `--seq`: default is the sequence selected on the MPC. `--locator`: a name first, otherwise a slot number 1–6.
    `--bars 17` is bar 17 only, `--bars 17-32` both inclusive, 1-based. `--locator` and `--bars` together is a usage
    error. Without both: the whole sequence up to 16 bars, otherwise length and locators with a request to choose.
  - `<scene>`: number 1–8 or name (case-insensitive).
  - Not found (sequence, locator, scene, track, bars past the end): exit 1, naming what exists.

**Non-goals**

- Song mode (until used), live state, follow actions, `track.arrangementClipMap`, reconstructing structure from content.

### Overview content (example, wording and layout are up to the design)

```
Project Berlin-32 · 140 BPM · 4/4 · key C# natural minor (Pad Perform)
  outside the scale: C 12% (bars 19–22, Bass-2) · estimate from notes: C# minor
Sequences (building blocks of the song; order unknown, song mode not used):
  1 "Sequence 01" · 93 bars · locators: Intro @1 · Bridge @9 · Chorus @19 · Verse @51 · "5" @72 · "6" @79
     tracks with notes: Drill-Kit (drums), Bass-2 (Filthy 808), Drum Synth, Pad, Chill Cut, Congas, Lead 1
Material (clip matrix, shared by all sequences, not part of the song until recorded):
  scene 1 "Chorus" · 5 clips · 8 bars
  scene 2 "Verse"  · 5 clips · 8 bars
  scene 3 "Intro"  · 3 clips · 8 bars
  scene 4 "Bridge" · 4 clips · 8 bars
  scene 5 "1"      · 7 clips · 8 bars
```

## Acceptance criteria

- [ ] For the test project with locators, `overview` shows the six locators with their bars as above.
- [ ] Scenes match what the MPC shows in the clip matrix (names, which tracks have clips); empty scenes are omitted.
- [ ] Clips with the same notes on two tracks are shown once (`Sub: same notes as Bass` in Berlin-35).
- [ ] `sequence` shows the arrangement notes for a locator range or a bar range of a sequence.
- [ ] Two locators on the same bar produce a notice; a locator past the end is ignored.
- [ ] `material 2` shows the clips of scene 2 with their notes.
- [ ] `sequence` on a sequence over 16 bars without `--locator`/`--bars` shows its length and locators, no notes.
- [ ] `docs/xpj-format.md` describes clip matrix, Arrange, locators and song mode slots as found here.

## Outcome

_After the build: findings, deviations._
