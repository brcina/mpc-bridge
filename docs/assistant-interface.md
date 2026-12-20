# Assistant interface

What an assistant is told about mpc-bridge over MCP: the server instructions and, per tool, its description and parameters. Generated from `src/mcp.ts` by `npm run docs`; do not edit by hand.

## Instructions

You can read the song open on the user's Akai MPC. Call get_overview first in a conversation, then load only the part you need with get_sequence or get_material. Answer each new question about the song from a fresh tool call, as the user may have changed it or opened another project. After that first overview any of the tools will do, as each asks the MPC: call the one you need. If the project in the source line changed, or its save time or AutoSave time, call get_overview again and reload what you still rely on. A new copy time or the age in brackets alone is no reason to.

The key set in Pad Perform and the estimate from the notes are both hints, and neither decides: the setting may be left over, the estimate is weak with few notes. If they disagree, ask. A key tag in a sequence or scene name ("key … (scene name: …)") is the user's own statement for that part and goes before Pad Perform; "notes fit" lists every scale that holds all notes played, not a choice. Notes outside the key may be intended (passing tones, blue notes), so ask when they look unintended. Take the register of a track from the "sounds" part of its range line (the range itself when there is none); where the "Pitch not read" line lists a track, ask whether the instrument shifts octaves before advising on register. A preset name hints at a track's role (bass, pad, lead) but does not prove it.

The first line of every result (after a READ-ONLY MODE notice, if there is one) says where the data comes from and how old it is. If it is old, say so and suggest saving on the MPC. "copy of" is the state in the MPC's memory at that time, unsaved changes included. When there is no copy, the result is only the reason: pass it on and name what would help (stop playback, close the dialog or menu) instead of asking to save; never answer from memory about the song. If a result starts with READ-ONLY MODE, tell the user at the start of the conversation that you see only what is saved, so unsaved changes are invisible and you cannot write clips. Explain ideas in plain words; the user enters them by hand.

## get_overview

**Song overview.** The song open on the MPC: tempo, key (Pad Perform), sequences with locators, tracks, material scenes. No notes. Call this first. For a general question about the song the overview is enough; do not load all notes.

No parameters.

## get_sequence

**Sequence notes.** Notes of a sequence's arrangement (the song). Narrow it with a locator or bars and tracks. Without a range, sequences over 16 bars return their locators instead of notes. A track header shows "velocity N%" when the track's Velocity setting is not 100% (0–200%): the note velocities shown are scaled by it on playback, capped at 127; without it the track plays at 100%. Drum kits get a block "Pad sound" under their grid: how long each pad sounds (sample length, without envelope: an amp envelope may end the sound earlier), what cuts it, and the key and tempo stored with the sample. The sample key is detected by the MPC and unreliable for percussion one-shots. Note off: the sound starts when the note ends and plays once.

| Parameter  | Type                     | Required | Description                                                                                                                                              |
| ---------- | ------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sequence` | number or string         | no       | Sequence by 1-based number or name; default: the one selected on the MPC.                                                                                |
| `locator`  | string or number         | no       | Locator by name, or slot 1-6. Not together with bars.                                                                                                    |
| `bars`     | string or number         | no       | Bar range, 1-based and inclusive, numbered as the result shows them: "17" or "17-32"; a number is that bar. Not together with locator.                   |
| `tracks`   | list of string or number | no       | Tracks by name (partial, case-insensitive) or 1-based number; omitted or empty means all tracks.                                                         |
| `pads`     | list of string           | no       | Pads of one drum kit (needs exactly one track): label like A01, or the exact pad or sample name from an earlier result; no partial match, unlike tracks. |

## get_material

**Scene notes.** Notes of the clips in a clip-matrix scene: material, not part of the song until recorded. With one track in tracks, that track's clip in the scene alone. A track header shows "velocity N%" when the track's Velocity setting is not 100% (0–200%): the note velocities shown are scaled by it on playback, capped at 127; without it the track plays at 100%. Drum kits get a block "Pad sound" under their grid: how long each pad sounds (sample length, without envelope: an amp envelope may end the sound earlier), what cuts it, and the key and tempo stored with the sample. The sample key is detected by the MPC and unreliable for percussion one-shots. Note off: the sound starts when the note ends and plays once.

| Parameter | Type                     | Required | Description                                                                                                                                              |
| --------- | ------------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene`   | number or string         | yes      | Scene by number (as on the MPC, from 1) or name.                                                                                                         |
| `bars`    | string or number         | no       | Bar range of the clips, numbered as the result shows them: "3" or "3-4".                                                                                 |
| `tracks`  | list of string or number | no       | Tracks by name (partial, case-insensitive) or 1-based number; omitted or empty means all tracks.                                                         |
| `pads`    | list of string           | no       | Pads of one drum kit (needs exactly one track): label like A01, or the exact pad or sample name from an earlier result; no partial match, unlike tracks. |
