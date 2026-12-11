# 022 Device session

Short tests on the MPC for what the manuals leave open. Tick what you did, and write a few words under "What you heard"
where a test asks for listening. Everything else the assistant reads from the saved file afterwards: you do not need to
copy anything from the screen.

All tests happen in one test copy. The tests are independent: do them in any order, skip what you like, and save
(overwrite) after each one.

## Before you start

1. Open `Berlin-34-test` and save it as `Berlin-34-t6`.
2. Tell the assistant when you start; it reads nothing from the MPC while you work.

## Test 1: A note longer than the clip loop

Track "Pad" (OPx-4 "Osmocoat", a sound that holds as long as the note).

1. In an empty scene, say scene 6, make a clip on "Pad" with a loop of **2 bars** (loop on).
2. Put in two notes: a short one at bar 1, beat 1 (a marker for the loop start), and a long one at **bar 2, beat 3**,
   **1 bar long**, so it reaches past the loop end.
3. Play the scene for a few passes. Save.

You should note:

- [ ] Done.

What you heard (choose): the long note stops at the loop end / rings on into bar 1 of the next pass / something else:

## Test 2: A clip start inside a long note

1. In scene 7, make a clip on "Pad" with a loop of **4 bars** (loop on) and one note at **bar 1, beat 1**, **3 bars
   long**.
2. Set the clip's **Start** to **bar 2** (the loop start stays at bar 1).
3. Play the scene from the beginning. Save.

You should note:

- [ ] Done.

What you heard (choose): silence in the first pass until the loop comes round / the note sounds from the clip start /
something else:

## Test 3: Seven scales

Track "Keys" (Fabric Piano). Pad Perform: **Type Notes** (each pad one scale degree higher; not Chromatic, which
puts all twelve notes on the pads and only lights the scale), **Root C**, **Banks: Continuous**. Each scale gets its own
scene, in this order:

| Scene | Scale           |
| ----- | --------------- |
| 8     | Aeolian         |
| 9     | Flamenco        |
| 10    | Gypsy           |
| 11    | Hungarian Gypsy |
| 12    | Persian         |
| 13    | Major Bebop     |
| 14    | Whole Tone      |

For each one:

1. In Pad Perform, choose the scale.
2. Record into a clip on "Keys" in its scene: tap **all 16 pads once, in order** (bottom row left to right, then the next
   row up, and so on), one after the other. Timing does not matter.
3. Save.

You should note:

- [ ] All seven recorded (or which ones are missing):
- [ ] The last scale (Whole Tone) is still set when you save the last time.

## Test 4: 16 Levels, Tune and Velocity

Drum kit "TrapSoul-Kit-JS Surreal 134 D#m", pad A05 ("Ride").

1. Select A05, turn on **16 Levels**, type **Tune**, leave "Original Pad" as it is.
2. In scene 15, record a clip on the kit: tap **pads 1 to 16 once, in order** (as in test 3).
3. Switch 16 Levels to type **Velocity**. In scene 16, record the same: pads 1 to 16 in order.
4. Turn 16 Levels off. Save.

You should note:

- [ ] Done. "Original Pad" was on pad: \_\_\_\_

## Test 5: A Note Off pad with Pad Loop

Same kit, a pad with a longer sample, say the one with "Keys Lp" in its name.

1. Set the pad's Pad Loop on, then its trigger mode (Sample Play) to **Note Off**. Save.
2. Press the pad, hold it for about 2 seconds, release it, and listen for a few seconds.

You should note:

- [ ] Done.

What you heard (choose): nothing while held, then the sample once after release / the sample loops after release until
stopped / nothing at all / something else:

## Test 6: A loop chopped on the device (from 021)

1. Put Pad Loop and trigger mode of that pad back as they were.
2. In Chop Mode, chop a loop (e.g. the "Keys Lp" sample) into **4 slices** and assign them to 4 free pads
   **non-destructively** (each pad's Slice set to a slice, not converted to new samples). Save.
3. Play the four pads.

You should note:

- [ ] Done. The pads: \_\_\_\_

What you heard: which slice is the longest and which the shortest:

## Checked by the assistant (after the session)

- [ ] Test 1, 2: notes, loop and start as set in the file.
- [ ] Test 3: the notes per scene give each scale's intervals; `scaleType` of the last save.
- [ ] Test 4: `selectedModifierType`, `modifierActiveStateN`, `modifierValueN` per note.
- [ ] Test 5: trigger mode and loop mode as set.
- [ ] Test 6: the WAV's `atem` chunk holds 4 slices; the lengths in the result match them and Chop Mode.
