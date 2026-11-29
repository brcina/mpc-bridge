# Glossary

One term = one meaning, in conversations, specs and code. Code names in `backticks`.
The CLI output is still German (switching to English, 004/D3); the German output term is listed where it differs.

## Project and time

| Term | German output | Meaning |
|---|---|---|
| **Project** | Projekt | An `.xpj` file on the MPC (gzip + JSON, see `docs/xpj-format.md`), plus a `NAME_[ProjectData]/` folder with samples. Code: `Project`. |
| **AutoSave** | AutoSave | Copy the MPC writes by itself: `NAME_[AutoSave]/NAME.xpj`. When exactly: spec 002. |
| **Sequence** | Sequenz | An arrangement section with its own tempo, length in bars, loop and clip matrix. Code: `Sequence`. |
| **Song** | Song | Order of sequences (MPC song mode). Not evaluated yet. |
| **Tempo** | Tempo | Effective BPM: master tempo if enabled, otherwise that of the current sequence. Code: `Project.bpm`. |
| **Pulse** (tick) | Tick | MPC time unit: **960 per quarter note**, one 4/4 bar = 3840. Code: `PPQ`, `*Pulses`. |
| **Position** | Position | `bar.beat.tick`, 1-based, as on the MPC display (`1.2.480`). Code: `formatPosition()`. |
| **Time signature** | Taktart | Beats per bar and beat length (4/4, 6/8). Code: `TimeSignature`. |

## Tracks and sound

| Term | German output | Meaning |
|---|---|---|
| **Track** | Spur | A track of the project, with exactly one program. Numbered from 1 for the user, as on the MPC. Code: `Track`, `index` 0-based. |
| **Musical track** | – | Track with notes or audio: drum, keygroup, plugin, MIDI, CV, audio. Not: return, submix, output. Code: `MUSICAL_KINDS`. |
| **Program** | Programm | What makes a track sound. Types: drum (0), keygroup (1), plugin (3), MIDI (4), CV (5), audio (6). Code: `TrackKind`. |
| **Drum track** | Drum-Spur | Track with a drum program or a drum plugin (name contains "drum", e.g. DrumSynth). Code: `isDrumTrack()`. |
| **Pad** | Pad | One of a drum program's pads, labelled `A01`–`H16` (bank + number). Has a MIDI note and sample layers. Code: `Pad`. |
| **Layer** | Layer | A sample on a pad (up to 8; only active ones count). |
| **Plugin** | Plugin | Instrument plugin of a plugin track (Hype, Bassline, Utopia …). Code: `PluginInfo`. |
| **Q-Link** | Q-Link | The MPC's knobs, readable via Lua (v3). |

## Clips and notes

| Term | German output | Meaning |
|---|---|---|
| **Clip matrix** | Clip-Matrix | Grid of tracks (columns) and scenes (rows) within a sequence. |
| **Scene** (row) | Szene | A row of the clip matrix. Numbered from 1 for the user; `row`, 0-based, in code. |
| **Clip** | Clip | A cell of the clip matrix: one track's notes in one scene, with start, end and loop. Code: `Clip`. |
| **Clip end** | Clip-Ende | The clip's `endPulses`; when looping, the loop end if it is earlier. |
| **Note** | Note | A note event: time (pulses from clip start), MIDI note, velocity, length, probability, ratchet. Code: `Note`. |
| **Audible note** | hörbare Note | Note between clip start and clip end. Only these count as song content (ADR 0003). Code: `audibleNotes()`. |
| **Note name** | Notenname | MPC convention **C3 = MIDI 60**. Code: `noteName()`. |
| **Velocity** | Velocity | 1–127 (0–1 in the file). |
| **Note length** | Länge | As a fraction of a whole note: `1/4`, `3/16`; `≈` when off the 1/32 grid. Code: `lengthName()`. |
| **Drum grid** | Raster | Step view of a drum track in 16ths or 32nds. Code: `renderDrumGrid()`. |
| **Key estimate** | Tonart geschätzt | Krumhansl-Schmuckler over the audible notes of melodic tracks. Always labelled as an estimate in the output. Code: `estimateKey()`. |

## Device and scripts

| Term | Meaning |
|---|---|
| **MPC** | The Akai MPC being worked on; tested with a Live III, firmware 3.10.1.12. |
| **Developer mode** | MPC setting that opens root SSH without a password (spec 001). |
| **Controller script** | Lua script (`.ini` + `.lua`) in `MPC Documents/Devices`, runs inside MPC. Only with a valid checksum. |
| **Checksum / salt** | `sha256(lua ‖ salt)`; the salt stays on the device (ADR 0005). |
| **Helper** | Small program on the MPC that opens the message channel laptop → script (spec 007). |

## Workflow

| Term | Meaning |
|---|---|
| **Spec** | Folder `specs/NNN-title/` for one piece of work, referred to by its number ("spec 003", decision "003/D2"). |
| **Requirements** | `requirements.md`: what and why, decisions, acceptance criteria. Starts as the idea. |
| **Grill phase** | Systematically questioning the requirements until nothing essential is left open. |
| **Design** | `design.md`: how the requirements are built, ending with the tasks. |
| **Roadmap** | `ROADMAP.md`: order and status of all specs. |
| **ADR** | Recorded decision in `docs/adr/` that outlives a single spec. |
