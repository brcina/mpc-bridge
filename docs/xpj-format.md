# The MPC `.xpj` project format

How the MPC (OS 3.x) stores a project and what `mpc-mate` reads from it.
Verified on real projects from an **MPC Live III, firmware 3.10.1.12** (`test/fixtures/Berlin-35.xpj`,
`test/fixtures/Berlin-34-autosave.xpj`), cross-checked with `../refs/MPC-project-file-definitions` (kurtjcu, 3.7+).

Markers: ✅ verified on own projects · ⚠️ assumption / open · 📘 from the official SDK, not checked by us

The official SDK of inMusic ([mpc-sdk](https://github.com/inmusic-software/mpc-sdk), SDK 1.0 = MPC 3.11, folders
`features/formats/projects` and `programs`) describes the container, the object versions and the program objects in
more detail than this page; it is the first place to look for field names. This page keeps what the SDK does not say:
what plays, what the fields mean on the device, and how `mpc-mate` reads them. Where the two differ, the point is
marked.

---

## 1. At a glance

```
Berlin-35.xpj                       ← gzip, ~200 KB
└─ unpacked (~12 MB of text)
   ├─ 5 header lines                ACVS / 3.10.1.12 / SerialisableProjectData / json / Linux
   └─ JSON  { "data": { … } }
      ├─ masterTempo, masterTempoEnabled
      ├─ currentSequence, currentTrackIndex, engineMode     ← UI state at save time
      ├─ tracks[]          tracks incl. program (drum kit, plugin, …)
      ├─ sequences[]       sequences with Arrange clips, locators and notes
      ├─ sharedClipMatrixData[]  the clip matrix (scenes), shared by all sequences
      ├─ padPerformSettings      intended key and scale (Pad Perform)
      ├─ songs[]           32 song mode slots (never used so far)
      └─ mixer, qlink…, clipPlayerData, …   (not evaluated yet)

Berlin-35_[ProjectData]/           ← samples as WAV
Berlin-35_[AutoSave]/Berlin-35.xpj ← automatic backup by the MPC (same format)
.MPC_tmp_backups/                   ← hidden, only while the MPC saves: the old file is moved here first 📘
```

On the Live III, user projects can live e.g. on an external SSD: `/media/<drive>/Projects/`.

---

## 2. File layout ✅

1. The whole file is **gzip**-compressed.
2. Unpacked, it starts with **5 text lines**:

   | Line | Value (example)           | Meaning                      |
   | ---- | ------------------------- | ---------------------------- |
   | 1    | `ACVS`                    | Magic                        |
   | 2    | `3.10.1.12`               | Firmware that saved the file |
   | 3    | `SerialisableProjectData` | Object type                  |
   | 4    | `json`                    | Encoding of the rest         |
   | 5    | `Linux`                   | Platform (device)            |

3. **One JSON document** `{ "data": { … } }` follows.

Important for **writing** (later): float fields must keep a decimal point (`1.0`, not `1`), otherwise the MPC
misreads them. Plain `JSON.stringify` is not enough (solution: `../refs/mpcsample/src/xpj/jsonLossless.ts`).
Reading is unaffected.

Code: `src/xpj.ts` (`decodeXpj`).

---

## 3. Project level (`data`) ✅

| Field                  | Example                    | Meaning                                  |
| ---------------------- | -------------------------- | ---------------------------------------- |
| `masterTempo`          | `118.0`                    | Master tempo                             |
| `masterTempoEnabled`   | `false`                    | If `false`, the sequence tempo applies   |
| `currentSequence`      | `0`                        | Selected sequence at save time (0-based) |
| `currentTrackIndex`    | `4`                        | Selected track at save time              |
| `engineMode`           | `"Main Mode"`, `"Browser"` | View at save time                        |
| `tracks`               | list                       | All tracks, see 4                        |
| `sequences`            | list of `{key, value}`     | All sequences, see 6                     |
| `sharedClipMatrixData` | list of 8                  | Clip matrix, see 6.2                     |
| `padPerformSettings`   | object                     | Key and scale, see 6.4                   |

**Effective tempo:** `masterTempoEnabled ? masterTempo : sequence.bpm` (if `sequence.tempoEnable`).
Example Berlin-35: master 118, but master off → the sequence's **180 BPM** applies.

---

## 4. Tracks (`tracks[]`) ✅

Each track has mixer values and a **program**. The program type determines what kind of track it is.
Buses and outputs are also listed as tracks.

| Field           | Meaning                                     |
| --------------- | ------------------------------------------- |
| `name`          | Track name, also the key in the clip matrix |
| `volume`        | 0…1 (fader position)                        |
| `pan`           | 0 = left, 0.5 = centre, 1 = right           |
| `mute`          | muted                                       |
| `transposition` | Transposition in semitones                  |
| `velocityScale` | Track Velocity as a factor (`0.7` = 70 %)   |
| `program.type`  | Program type, see table                     |
| `program.name`  | Program name (the kit name for drum kits)   |

| `program.type` | Kind                        | In `mpc-mate` | Seen         |
| -------------- | --------------------------- | ------------- | ------------ |
| 0              | Drum                        | `drum`        | ✅           |
| 1              | Keygroup                    | `keygroup`    | ⚠️ docs only |
| 3              | Plugin                      | `plugin`      | ✅           |
| 4              | MIDI                        | `midi`        | ⚠️           |
| 5              | CV                          | `cv`          | ⚠️           |
| 6              | Audio                       | `audio`       | ⚠️           |
| 7              | Send (return bus) 📘        | `return`      | ✅           |
| 8              | Submix bus                  | `submix`      | ✅           |
| 9              | Output (Out 1/2, USB Out …) | `output`      | ✅           |
| 10             | Input 📘                    | –             | not seen     |

A typical project has ~35 entries, of which only 6–8 are real instruments; the rest are buses and outputs.

### 4.1 Plugin tracks (type 3) ✅

Plugin name and manufacturer are in `program.plugin.plugin.description`:

```json
"description": { "name": "Hype", "manufacturerName": "AIR Music Technology", "category": "Synth", "isInstrument": true }
```

Seen: Hype, Bassline, OPx-4, DrumSynth:Multi (AIR), Utopia, Homage, Feel It (Native Instruments).
The plugin state (`state`) is an opaque blob, so the sound itself is not readable. The name of the loaded preset is, in
`program.plugin.plugin.presetName` (all plugin tracks of the 5 sample projects have it). `presetEdited` is next to it;
its meaning is not verified. `category` there is only "Synth" or empty, not the preset's category.

### 4.1.1 Transposition and velocity scale ✅

Three levels add up on the device (checked 2026-12-05 on a copy of Berlin-34): the track's `transposition`, the
sequence's `sequences[].value.transposition` (it also acts on the clips of the clip matrix), and for keygroup tracks
`program.keygroup.transpose` (Track Edit › Global; after loading an instrument "3" on the track and "12" in Global
sounded +15). Drum kits have no track transpose; sequence transpose does not act on drum kits or on the drum plugin
(`DrumSynth:Multi`). Top-level `program.transpose` stayed 0 and is not read. `velocityScale` is a factor: Track
Velocity 70 % is `0.7`. Plugins keep their own pitch parameters inside the opaque state; these are not read.

### 4.2 Drum programs (type 0): pads, notes, samples ✅

A drum program has 128 pads (8 banks A–H of 16). Three places belong together:

```
program.padNoteMap.noteForPad.value<i>   → MIDI note that triggers pad i   (value0 = 36, value1 = 37, …)
program.drum.instruments[i].layersv[]    → sample layers of pad i           (sampleName, sampleFile, active)
program.samples[]                        → all samples in the program       (name, path, metadata: tempo, rootNote, key)
```

Example Berlin-35, kit "TrapSoul-Kit-JS Pure Love 90 F#m":

| Pad | Note     | Sample                            |
| --- | -------- | --------------------------------- |
| A01 | 36 (C1)  | TrapSoul-Kick-JS Pure Love Kick   |
| A02 | 37 (C#1) | TrapSoul-Snare-JS Pure Love Snare |
| A03 | 38 (D1)  | TrapSoul-Hat-JS Pure Love Hat     |
| …   | …        | …                                 |

Notes in drum clips are **MIDI notes** (36, 37, …), not pad numbers. `padNoteMap` turns them into "Kick", "Snare"
and so on. `mpc-mate` only returns pads with at least one active sample layer.

Sample metadata may contain key and tempo, e.g. `"key": "F# Natural Minor", "tempo": 90.0`.
That is a good hint at the song's key. Many drum programs have no `program.samples[]`; the project's own list
`data.samples` has every sample (same fields), found by the sample name.

**Pad settings** (`instruments[i]`, one pad):

| Field                              | Meaning                                                                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| `triggerMode`                      | 0 one shot, 1 note off, 2 note on, 3 toggle (device checks 2026-12-06)                              |
| `monophonic`, `polyphony`          | Mono (the next note on the pad cuts it); with `monophonic` false, `polyphony` 0 is "Poly", N voices |
| `whichMuteGroup`                   | Mute group number, 0 = off                                                                          |
| `muteTargets`, `simultPlayTargets` | `{ value0 … value3 }`: pads counted from 1 (A01 = 1), 0 = none                                      |
| `warpEnable`, `bpmLock`, `tempo`   | Warp, BPM Sync (`bpmLock`) and the pad BPM; stored per pad, the manual places them per layer        |
| `stretchPercentage`                | Stretch without BPM Sync (not evaluated)                                                            |
| `coarseTune`, `fineTune`           | Pad tune: semitones and cents; adds to the program's and the layer's tune (assumed, spec 021)       |

**Layer** (`layersv[j]`): `sampleName`, `sampleFile` (the WAV in `<project>_[ProjectData]/`), `sliceIndex` (129 =
Slice "Pad", 128 = "All", below 128 a Chop slice; a layer without it is treated as 129), `sampleStart`/`sampleEnd` (0 everywhere seen), `coarseTune`
(semitones), `fineTune` (cents), `pitch` (= `coarseTune` + `fineTune` / 100 in every layer seen), and `sliceInfo`. With
Warp off, tune plays the sample faster or slower and so changes its length (User Guide 3.10.1 p. 220). A Chop slice
layer's `sliceInfo` covers the whole file; the slice bounds are in the WAV (below):

| Field                      | Meaning                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sliceInfo.Start`, `End`   | Played part of the sample, in frames. **`End` is the last frame**: frames = `End` − `Start` + 1; `End` 0 on some layers = to the end of the file             |
| `sliceInfo.LoopMode`       | Pad Loop: 0 off, 1 Forward, 2 Alternating (ping-pong), 3 Reverse 📘 (the SDK; we had assumed the manual's order, 2 and 3 swapped; only 0 and non-0 are used) |
| `sliceInfo.NumLoopRepeats` | Repeats, 0 = endless                                                                                                                                         |

The sample rate is **not** in the project: it is in the WAV header (44.1 and 48 kHz are mixed in one project; 32-bit
float files exist). The MPC writes its own chunks before `data`: `atem` (JSON) holds the Chop slices as
`value0["Num slices"]` and `value0["Slice N"]: {Start, End, LoopStart, LoopMode, …}` in frames, N from 0 as in the
layer's `sliceIndex`; `End` equals the next slice's `Start` in most files, so it is taken as the first frame after the
slice. Chunk `slic` holds the same bounds in binary. `atem` reaches about 12 KB; `mpc-mate` reads the first 16 KB of
each file (`src/wav.ts`).

---

## 5. Time, notes, velocity ✅

| Quantity     | Unit                                                                      |
| ------------ | ------------------------------------------------------------------------- |
| Time, length | **Pulses (ticks), 960 per quarter note**                                  |
| 1 bar of 4/4 | 3840 pulses                                                               |
| Velocity     | float 0…1 → MIDI = `round(v × 127)`; 0 does not sound and counts as muted |
| Note names   | MPC convention **C3 = 60**, so 36 = C1                                    |
| Position     | as on the MPC, `bar.beat.tick`, 1-based: pulse 1440 = `1.2.480`           |

The time signature is stored per sequence in `timeSignatureTrack.timeSignatures[]` (`beatsPerBar`, `beatLength` =
pulses per beat, `barStart`). Only 4/4 seen so far. ⚠️ The SDK lists a `timeSignatureList` in every clip (clip version 3) and
says a loaded pattern is rounded to a bar "using the clip's time signature"; we read only the sequence's. Not checked
whether clips of ours carry their own.

---

## 6. Sequences, arrangement and clip matrix ✅

`sequences` is a list of `{ "key": <index>, "value": { … } }`.

| Field                                      | Meaning                                                 |
| ------------------------------------------ | ------------------------------------------------------- |
| `name`                                     | e.g. "Sequence 01"                                      |
| `bpm`, `tempoEnable`                       | Sequence tempo                                          |
| `lengthBars`, `lengthPulses`               | Length                                                  |
| `transposition`                            | Sequence transpose in semitones                         |
| `loop`, `loopStartPulses`, `loopEndPulses` | Sequence loop range                                     |
| `trackClipMaps[0]`                         | The sequence's **Arrange** (its arrangement), see below |
| `locators`                                 | Six locator slots, see 6.3                              |

```
trackClipMaps[0]              ← the Arrange row of this sequence
  └─ [ { key: "<track name>", value: <clip> }, … ]   ← one clip per track, matched by NAME
```

Every track has a clip in the Arrange, buses and outputs included (empty then). Only `trackClipMaps[0]` has been
seen. The clip matrix is **not** stored per sequence (see 6.2).

**Row numbering** in the UI, in `currentClipRow` and in `clipPlayerData`: 0 = Arrange, 1… = `sharedClipMatrixData[0…]`.

**Recording an arrangement copies the notes** into the Arrange clips (a sequence grew from 8 to 70 bars, loop off).
No structure is stored with the notes. `track.arrangementClipMap` (called the arranger map) and `sharedClipMap` stay empty.

### 6.1 Clip

| Field                              | Meaning                                                                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `name`                             | Clip name (usually = track name)                                                                                        |
| `startPulses`                      | Start (screen field "Start"); playback begins here                                                                      |
| `endPulses`                        | Clip end; not on the screen, written by Set End; the end with loop off                                                  |
| `loop`                             | Loop on/off (screen "Loop")                                                                                             |
| `loopStartPulses`, `loopEndPulses` | Loop Start; Loop Start + Loop Length (written by Loop Length and Set End). In Arrange clips a copy of the sequence loop |
| `eventList.events[]`               | All events, see 7                                                                                                       |

### 6.2 Clip matrix (`sharedClipMatrixData`)

Top level, **shared by all sequences**: 8 rows (scenes) by default; the user can add more.

| Field                                             | Meaning                                                         |
| ------------------------------------------------- | --------------------------------------------------------------- |
| `name`                                            | Scene name; unreliable (default "1"…"8", copies keep old names) |
| `optionalColour`                                  | Colour                                                          |
| `clips[]`                                         | `{ key: "<track name>", value: <clip> }`                        |
| `optionalTempo`, `optionalWhen`, `optionalAction` | Tempo and follow action (live state, not evaluated)             |

Content is the source of truth, not names: clips with the same audible notes are found by a fingerprint
(`src/content.ts`). Automation is not part of it. Same notes on two tracks are usually intended (layering with
different instruments), so they are reported as a fact, not as a mistake. The older `MPC-project-file-definitions` knows the matrix only as "always empty".

### 6.3 Locators

Per sequence `locators = { positions[], names[], colours[] }`, parallel arrays of exactly **6 slots**.
`positions[i] = { bar, beat, pulse }`; **`bar` is 0-based**, unused slots have `bar = -1`; unnamed locators get
default names ("5", "6"). The top-level `locators` stay empty.

### 6.4 Pad Perform

`padPerformSettings.baseNote` (e.g. `"C#"`) and `scaleType` (e.g. `"Natural Minor"`) are the key and scale the user
intends to play in. A hint, not a constraint: notes outside it can still be recorded, e.g. from a MIDI keyboard.
`padPerformSettings.type` (`"Chromatic"`, `"Scales"` for the menu's "Notes", `"Harmonize"`) and `startOctave` only lay
out the pads.

`scaleType` `"Chromatic"` means Chromatic **or** one of seven scales the MPC does not save: with Blues, Flamenco,
Gypsy, Hungarian Gypsy, Persian, Major Bebop or Whole Tone set, it writes `"Chromatic"` and the project reloads with
Chromatic (device session of spec 022, MPC 3.10, 2026-12-11). Dorian, Phrygian, Aeolian, Natural Minor and Harmonic
Minor are written by name; the other scales are assumed to be. The notes of the six recorded from the pads (root C,
type Notes), in semitones from the root: Flamenco 0 1 4 5 7 8 11, Gypsy 0 2 3 6 7 8 10, Hungarian Gypsy 0 2 3 6 7 8
11, Persian 0 1 4 5 6 8 11, Major Bebop 0 2 4 5 7 8 9 11, Whole Tone 0 2 4 6 8 10; Aeolian has the notes of Natural
Minor. Blues was not recorded. The top-level `key` is always "C Major" so far and is ignored.

### 6.5 Song mode and clip player (work in progress, not evaluated)

Preliminary observations, to be checked when a spec needs them (song mode: 012/D7, live state: 009):

- `songs` has 32 slots (`name`, `ignoreTempo`, `items[]`); `items` was empty in every project seen. 📘 Each item has `version`, `item.sequenceIndex` and `item.repeats` (the dots are part of the names).
- `clipPlayerData.trackClipTransportMap` seems to hold what each track plays (row number, 0 = Arrange).
- `currentClipRow` seems to be the selected scene.

---

## 7. Events ✅

Common fields: `time` (pulses from clip start), `type`, `muted`, `selected`, `channel`. A note with `muted: true` or
velocity 0 does not sound; both count as muted.

**Note (`type: 3`):**

```json
{ "time": 0, "type": 3, "muted": false,
  "note": { "note": 49, "velocity": 0.9055, "length": 958, "probability": 100, "ratchet": 1, "articulation": 197, "modifierValue0": 0.5, … } }
```

**Automation (`type: 1`):**

```json
{ "time": 0, "type": 1, "invented": true, "automation": { "parameter": 114, "value": 0.504, "note": 256 } }
```

What `parameter` means is only partly known. 📘 On a track-automation event (`type` 1), the SDK says: `0`–`127` is a MIDI
controller with that CC number (value ÷ 127), `128` pitch bend, `129` channel pressure, `130` program change, `131`
polyphonic aftertouch (the note in `note`); other ids are MPC's own track, program and sequence parameters and are not
described. `mpc-mate` only counts automation events. Per-note modifiers (`modifierValue0` … `15`) are, by index:
0 Tuning (coarse), 1 Tuning (fine), 2 Cutoff, 3 Resonance, 4 Filter Env Amount, 5 Pan, 6 Level, 7 Env Attack, 8 Env
Decay, 9 Env Release, 14 Sample Layer, 15 Sample Slice (10–13 unused) 📘.

### 7.1 ✅ Which part of a clip plays

In Berlin-35 most notes lie **far past the clip end**. The clip is 8 bars long with loop 1–4, but the events reach
bar 245. Example bass: 500 notes, 11 of them in the loop. Berlin-34 does not show this.

The MPC keeps these events (e.g. after shortening a clip or long recordings) but does not play them. `mpc-mate`
keeps all notes in the model; `audibleNotes()` returns only the notes whose start lies in the played range
(`playRange()`, spec 019, ADR 0003):

| Clip                 | Plays                                                                          |
| -------------------- | ------------------------------------------------------------------------------ |
| Scene clip, loop on  | `startPulses` → `loopEndPulses` once, then `loopStartPulses` → `loopEndPulses` |
| Scene clip, loop off | `startPulses` → `endPulses` once                                               |
| Arrange clip         | `startPulses` → `endPulses`; its loop fields copy the sequence loop            |
| Anything else        | unknown (e.g. start after the loop end), shown as such                         |

**Confirmed on the device:**

- 2026-11-28: "Lead 2" in Berlin-35 (0 notes in the loop, 398 after it) plays nothing.
- 2026-12-05: start moved to bar 3 with loop bars 1–8: bars 3–8 play once, then bars 1–8 loop.
- 2026-12-11: a loop end after `endPulses` plays to the loop end (Berlin-35 scene 5, loop end bar 16, `endPulses`
  bar 4); with loop off the same clip stops after bar 4. Loop Length writes only `loopEndPulses`; Set End writes both
  `endPulses` and `loopEndPulses`. Changing the sequence loop changes the loop of every Arrange clip, and with the
  sequence loop off the Arrange plays the notes past it.

---

## 8. Not evaluated yet

- Song mode: the item format is in the SDK (see 6.5), not tried; arranger (`track.arrangementClipMap`)
- `mixer`, sends, insert effects, routing (`program.mixable.audioRoute`)
- Q-Link assignments
- Keygroup zones (the keygroup Global transpose is read), audio tracks (audio events)
- MIDI and CV tracks: notes and track transpose are read (the Transpose field acts on the whole track, User Guide
  3.10.1 pp. 120–121); what the receiving gear does with the notes is not
- Meaning of the automation parameters other than MIDI (see 7)

---

## 9. Where things live in the code

| File             | Content                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/xpj.ts`     | gzip + header + JSON (`decodeXpj`)                                                                                                                            |
| `src/raw.ts`     | Types for the raw JSON (only the fields in use)                                                                                                               |
| `src/model.ts`   | Song model (`Project`, `Track`, `Pad`, `Sequence`, `Scene`, `Locator`, `Clip`, `Note`) and helpers (`audibleNotes`, `formatPosition`, `noteName`, `padLabel`) |
| `src/parse.ts`   | Raw JSON → song model (`loadProject`, `parseProject`)                                                                                                         |
| `src/content.ts` | Clip fingerprints, tracks with the same notes                                                                                                                 |
| `src/range.ts`   | Range selection by locator or bars                                                                                                                            |
| `src/theory.ts`  | Key estimate (Krumhansl), declared key facts, chord names, note lengths                                                                                       |
| `src/wav.ts`     | WAV header: sample rate, frames and Chop slices                                                                                                               |
| `src/samples.ts` | Sample files of a project: local lookup, cache file for a project on the MPC                                                                                  |
| `src/sound.ts`   | Pad length, hits per note, "Pad sound" lines                                                                                                                  |
| `src/render.ts`  | Text output for assistants and the terminal: overview, sequence, material, drum grid                                                                          |
| `src/cli.ts`     | CLI: `overview`, `sequence`, `material`                                                                                                                       |
| `test/*.test.ts` | Tests: synthetic + against the sample projects                                                                                                                |
