# 023 Manual test

On the MPC with the test copy `Berlin-34-t6` from the device session, and the assistant in `musik-os`. Tick what you
saw and write a few words under "What happened" when something differs.

## Before you start

1. The branch `spec/023-device-findings` is checked out in `mpc-bridge` (it is, from the build).
2. Restart the assistant app in `musik-os`, so it loads the new code.
3. On the MPC, open `Berlin-34-t6`. Pad Perform is still on Hungarian Gypsy or Chromatic; leave it.

## Test 1: Key unknown with Chromatic

1. Ask: "Welche Tonart hat der Song?"

You should see:

- [x] The answer says the key is not known from Pad Perform, because the MPC saves Chromatic also for seven scales such
      as Hungarian Gypsy; it does not say that no key is set.
- [x] It may name the estimate from the notes (D# minor) as a hint.

What happened:

## Test 2: A key tag in a scene name

1. On the MPC, rename scene 3 "Intro" to `Intro ##D# Hungarian Gypsy##`. Note whether the whole name fits.
2. Save the project.
3. Ask: "Welche Tonart hat das Intro, und passen die Noten dazu?"

You should see:

- [x] ~~Square brackets could be typed~~: the MPC's keyboard has none; `##` at the start and end of the tag instead
      (user, 2026-12-11). The whole name fits (`Intro ##D#Hungarian GIipsy##`, 28 characters, read from the file).
- [x] The answer gives D# Hungarian Gypsy as the key of the intro, from the scene name, and says whether notes lie
      outside it.

What happened:

## Test 3: A tag with a typo

1. Rename scene 3 to `Intro ##D# Hungarian Gipsy##` (with i). Save.
2. Ask the same question again.

You should see:

- [x] The answer says the tag in the name could not be read, and falls back to "key unknown".

What happened:

## Test 4: Which scales fit

1. Ask: "Welche Skalen passen zu den Noten im Chorus (Szene 1)?"

You should see:

- [x] The answer names several fitting scales from the tool and does not present one as the key; it may ask which note
      feels like home.

What happened:

## Test 5: Note Off with Pad Loop

1. Ask: "Wie lange klingt A16 im Kit, und loopt es?"

You should see:

- [x] The answer says A16 starts when the note ends and plays once; it does not say it loops.

What happened: as expected (user, 2026-12-11). Correction after reading the conversation (024's before round): the
answer did say no loop and a cut after about 1.2 s, but it read Note Off as "sounds only while the note is held" and
said the loop setting is not read. Only partly passed; the wording is fixed in 024 (D8).

## Checked by the assistant

- [x] Project line of `Berlin-34-t6` (saved 16:59) with the branch code:
      `key unknown: Pad Perform saved as Chromatic, which the MPC also stores for Blues, Flamenco, Gypsy, Hungarian
Gypsy, Persian, Major Bebop and Whole Tone`.
- [x] A16 in scene 1: `note off · starts at note end · mono …`, no `loops after note end`.
- [x] Notes cut at the loop end: unit tests only (the clip of 022 test 1 is not in the file); in the test fixture
      `Berlin-28` (scene 1) two notes of a looped clip show `cut at loop end, written 47/32` and `written 15/32`.
- [x] After test 3: scene 3 of the saved file (17:26) is `Intro ##D#Hungarian GIipsy##` and its line reads
      `key tag "##D#Hungarian GIipsy##" not read · key unknown: …`. The tag was typed without a space after the root;
      the space is optional since (D8), and `##D#Hungarian Gypsy##` is read (test).
