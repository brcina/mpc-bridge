# Assistant interface

What an assistant is told about mpc-mate over MCP: the server instructions and, per tool, its description and parameters. Generated from `src/mcp.ts` by `npm run docs`; do not edit by hand.

## Instructions

You can read the song open on the user's Akai MPC. Call get_overview first in a conversation, then load only the part you need with get_sequence or get_material. Answer each new question about the song from a fresh tool call, as the user may have changed it or opened another project. After that first overview any of the tools will do, as each asks the MPC: call the one you need. If the project in the source line changed, or its save time or AutoSave time, call get_overview again and reload what you still rely on. A new copy time or the age in brackets alone is no reason to. When the user says "this clip", "here" or "what I have open", call get_current_state: it says which clip and track are selected right now. It also answers while the MPC plays, records or shows a dialog, so call it too when the overview was refused. Which sequence is selected is not part of it: that is known only from a copy, so while the MPC plays say that you do not know it and ask the user to stop.

The key set in Pad Perform and the estimate from the notes are both hints, and neither decides: the setting may be left over, the estimate is weak with few notes. If they disagree, ask. A key tag in a sequence or scene name ("key … (scene name: …)") is the user's own statement for that part and goes before Pad Perform; "notes fit" lists every scale that holds all notes played, not a choice. Notes outside the key may be intended (passing tones, blue notes), so ask when they look unintended. Take the register of a track from the "sounds" part of its range line (the range itself when there is none); where the "Pitch not read" line lists a track, ask whether the instrument shifts octaves before advising on register. A preset name hints at a track's role (bass, pad, lead) but does not prove it.

The first line of every result (after a READ-ONLY MODE notice or the "In front of you" line of the overview, if there is one) says where the data comes from and how old it is. If it is old, say so and suggest saving on the MPC. "copy of" is the state in the MPC's memory at that time, unsaved changes included. If a name in the "In front of you" line differs from the copy, the line is right: it is newer. When there is no copy, the result is only the reason, with the "In front of you" line if the script gave one: pass it on and name what would help (stop playback, close the dialog or menu) instead of asking to save; never answer from memory about the song. If a result starts with READ-ONLY MODE, tell the user at the start of the conversation that you see only what is saved, so unsaved changes are invisible and you cannot write clips. Explain ideas in plain words. To put an idea on the MPC, say first what you plan (track, scene, beats, the notes in words) and write it only after the user agrees: write_clip makes a new clip in an empty slot and never changes a clip of the user (a variation is a copy), take_back_clip removes the last write if nothing else happened since. The MPC must stand still for both; a refusal names the reason.

## get_overview

**Song overview.** The song open on the MPC: tempo, key (Pad Perform), all tracks with what is loaded (empty ones too), sequences with locators, material scenes. No notes. Call this first. For a general question about the song the overview is enough; do not load all notes.

No parameters.

## get_current_state

**What is selected right now.** What the user has in front of them on the MPC at this moment: the selected clip (scene and track) or empty slot, the selected track with its preset, the screen, an open dialog, whether the MPC plays or records, the project tempo and the started clips. Call it when the user says "this clip", "here" or "what I have open", and when the overview was refused: it only reads and also answers while the MPC plays, records or shows a dialog. A started clip stays started after Stop, so it need not sound, and one reading can miss a started clip. Not in it: the notes, and which sequence is selected (known only from a copy, so not while the MPC plays).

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

## write_clip

**Write a clip.** Changes the MPC: makes a NEW clip with notes in an EMPTY slot of the open project (a plugin track); it never changes a clip of the user, and an occupied slot is refused. Ask the user first and say what you will write. The MPC must stand still (no playback, recording or dialog). Give beats (1 to 64; a bar of 4/4 is 4 beats) for a new clip, or copyOf to add the notes to a copy of an existing clip (it keeps that clip's length, which the tool does not know: notes after its end are not heard; the copy gets its own name). Notes: note number 0 to 127, start and length in quarter notes from the start of the clip (fractions allowed: 0.5, 1.5; a triplet eighth is 1/3), velocity 1 to 127, at most 256 notes; every note must start and end inside a new clip. The result says what was written or why not. Answers in well under a second; right afterwards the user can have it taken back with take_back_clip.

| Parameter | Type           | Required | Description                                                                          |
| --------- | -------------- | -------- | ------------------------------------------------------------------------------------ |
| `track`   | string         | yes      | Exact name of the track, as the overview shows it.                                   |
| `scene`   | number         | yes      | Scene by number as the MPC shows it, from 1.                                         |
| `beats`   | number         | no       | Length of a new clip in whole beats (quarter notes), 1 to 64. Not with copyOf.       |
| `name`    | string         | no       | Name of the clip, up to 64 characters. A copy gets 'original copy' if none is given. |
| `copyOf`  | object         | no       | A clip to copy (track and scene); the notes are added to the copy. Not with beats.   |
| `notes`   | list of object | yes      | The notes of the part, at least one.                                                 |

## take_back_clip

**Take the last write back.** Changes the MPC: removes the clip that write_clip made last by undoing exactly the steps of that write (like Undo on the MPC; Redo there brings it back), but only if nothing else happened on the MPC since (no Undo, no other change, no restart of the app); otherwise it refuses and says why, and the user can undo by hand. Ask the user first. The MPC must stand still.

No parameters.
