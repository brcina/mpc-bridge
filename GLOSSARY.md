# Glossary

One term = one meaning, in conversations, specs and code. Code names in `backticks`.

## Project and time

| Term                          | Meaning                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project**                   | An `.xpj` file on the MPC (gzip + JSON, see `docs/xpj-format.md`), plus a `NAME_[ProjectData]/` folder with samples. Code: `Project`.                               |
| **AutoSave**                  | Copy the MPC writes by itself: `NAME_[AutoSave]/NAME.xpj`. When exactly: spec 002.                                                                                  |
| **Sequence** (building block) | A part of the song with its own tempo, length in bars, loop, arrangement and locators. "Building block" always means a sequence. Code: `Sequence`.                  |
| **Song**                      | The sequences, in song mode order once that format is verified, until then in sequence order.                                                                       |
| **Arrangement**               | The Arrange clips of a sequence (one per track): what plays, bar by bar. MPC's `track.arrangementClipMap` is called the arranger map. Code: `Sequence.arrangement`. |
| **Locator**                   | Named position inside a sequence (six slots), a shortcut to a point in the part. Shown with its 1-based bar. Code: `Locator`.                                       |
| **Tempo**                     | Effective BPM: master tempo if enabled, otherwise that of the current sequence. Code: `Project.bpm`.                                                                |
| **Pulse** (tick)              | MPC time unit: **960 per quarter note**, one 4/4 bar = 3840. Code: `PPQ`, `*Pulses`.                                                                                |
| **Position**                  | `bar.beat.tick`, 1-based, as on the MPC display (`1.2.480`). Code: `formatPosition()`.                                                                              |
| **Time signature**            | Beats per bar and beat length (4/4, 6/8). Code: `TimeSignature`.                                                                                                    |

## Tracks and sound

| Term                  | Meaning                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Track**             | A track of the project, with exactly one program. Numbered from 1 for the user, as on the MPC. Code: `Track`, `index` 0-based.                                                                                                                                                                                                                                                       |
| **Track kind**        | Given by the track's program type: drum (0), keygroup (1), plugin (3), MIDI (4), CV (5), audio (6), return (7), submix (8), output (9). The first six carry musical content; return, submix and output are mixer buses. Code: `TrackKind`, `MUSICAL_KINDS`.                                                                                                                          |
| **Program**           | What makes a track sound (drum kit, keygroup, plugin, …); its type is the track kind.                                                                                                                                                                                                                                                                                                |
| **Drum track**        | Track with a drum program, or a plugin listed as a drum machine (`DrumSynth:*`, e.g. `DrumSynth:Multi`, `DrumSynth:HiHat`). The track name does not count. Code: `isDrumTrack()`, `DRUM_PLUGINS`.                                                                                                                                                                                    |
| **Pad**               | One of a drum program's pads, labelled `A01`–`H16` (bank + number). Has a MIDI note and sample layers. Named in the output by label and name together (`A01 Kick`; the name is the first layer's sample name, shortened over the kit; further layers as `+3 layers`). Selected by label or exact name (short or any layer's sample name). Code: `Pad`, `padTitle()`, `selectPads()`. |
| **Layer**             | A sample on a pad (up to 8; only active ones count).                                                                                                                                                                                                                                                                                                                                 |
| **Transpose (shift)** | Semitones a track sounds above what is written: track transpose + keygroup Global (keygroup tracks) + sequence transpose. Drum kits and drum plugins are never shifted; audio is 0. Code: `pitchShift()`.                                                                                                                                                                            |
| **Track Velocity**    | Track's velocity factor, shown in percent (`0.7` = `velocity 70%`), only when it differs from 100%. Code: `Track.velocityScale`.                                                                                                                                                                                                                                                     |
| **Pitch not read**    | Output line naming the shown tracks whose pitch is not fully known: shifts inside plugins, keygroup tuning, external gear.                                                                                                                                                                                                                                                           |
| **Plugin**            | Instrument plugin of a plugin track (Hype, Bassline, Utopia …). Code: `PluginInfo`.                                                                                                                                                                                                                                                                                                  |
| **Q-Link**            | The MPC's knobs, readable via Lua (v3).                                                                                                                                                                                                                                                                                                                                              |

## Clips and notes

| Term                | Meaning                                                                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Clip matrix**     | Grid of tracks (columns) and scenes (rows), shared by all sequences. Code: `Project.scenes`.                                                                                                                                                        |
| **Material**        | Scenes and their clips: temporary material, not part of the song until recorded into an arrangement.                                                                                                                                                |
| **Scene** (row)     | A row of the clip matrix, listed only with audible notes (automation alone does not count). Numbered from 1 as in the UI; 8 by default, can be more. Code: `Scene`.                                                                                 |
| **Clip**            | One track's notes in a scene or in the Arrange, with start, end and loop. Code: `Clip`.                                                                                                                                                             |
| **Fingerprint**     | Hash over the audible notes of a clip (not automation); finds clips with the same notes regardless of names. Code: `fingerprint()`.                                                                                                                 |
| **Same notes**      | Two tracks whose clips have the same fingerprint, usually layering (e.g. Bass and Sub with different instruments). Shown once: `Sub: same notes as Bass`; with different transpose the suffix is `, but transpose -12 vs -13`. Code: `sameNotes()`. |
| **Clip end**        | The clip's `endPulses`; when looping, the loop end if it is earlier.                                                                                                                                                                                |
| **Note**            | A note event: time (pulses from clip start), MIDI note, velocity, length, probability, ratchet. Code: `Note`.                                                                                                                                       |
| **Audible note**    | Note between clip start and clip end. Only these count as song content (ADR 0003). Code: `audibleNotes()`.                                                                                                                                          |
| **Note name**       | MPC convention **C3 = MIDI 60**. Code: `noteName()`.                                                                                                                                                                                                |
| **Velocity**        | 0–127 (0–1 in the file).                                                                                                                                                                                                                            |
| **Muted note**      | A note that does not sound: muted on the MPC, or velocity 0. Shown, but not counted for the key.                                                                                                                                                    |
| **Note length**     | As a fraction of a whole note: `1/4`, `3/16`; `≈` when off the 1/32 grid. Code: `lengthName()`.                                                                                                                                                     |
| **Drum grid**       | Step view of a drum track in 16ths or 32nds. Code: `renderDrumGrid()`.                                                                                                                                                                              |
| **Pad Perform key** | Root and scale set in Pad Perform: the key the user intends to play in. A hint, not a constraint; "Chromatic" means none. Code: `PadPerform`.                                                                                                       |
| **Key estimate**    | Krumhansl-Schmuckler over the audible notes of melodic tracks, shifted by the track's transpose (what sounds). Always labelled as an estimate in the output. Code: `estimateKey()`.                                                                 |

## Device and scripts

| Term                  | Meaning                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| **MPC**               | The Akai MPC being worked on; tested with a Live III, firmware 3.10.1.12.                             |
| **Developer mode**    | MPC setting that opens root SSH without a password (spec 001).                                        |
| **Controller script** | Lua script (`.ini` + `.lua`) in `MPC Documents/Devices`, runs inside MPC. Only with a valid checksum. |
| **Checksum / salt**   | `sha256(lua ‖ salt)`; the salt stays on the device (ADR 0005).                                        |
| **Helper**            | Small program on the MPC that opens the message channel laptop → script (spec 007).                   |

## Workflow

| Term             | Meaning                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------- |
| **Spec**         | Folder `specs/NNN-title/` for one piece of work, referred to by its number ("spec 003", decision "003/D2"). |
| **Requirements** | `requirements.md`: what and why, decisions, acceptance criteria. Starts as the idea.                        |
| **Grill phase**  | Systematically questioning the requirements until nothing essential is left open.                           |
| **Design**       | `design.md`: how the requirements are built, ending with the tasks.                                         |
| **Roadmap**      | `ROADMAP.md`: order and status of all specs.                                                                |
| **ADR**          | Recorded decision in `docs/adr/` that outlives a single spec.                                               |
