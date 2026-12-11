# 021 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: the assistant now knows how long a tuned pad and a pad playing a Chop slice sound. Before, a pad tuned
down an octave was given its sample's length (half of what it plays), and a slice had no length at all. One point is an
assumption the test checks by ear: the pad's own tune and the layer's tune add up.

Everything happens in a test copy; your songs are not touched.

## Before you start

1. In the main checkout, switch to the branch `spec/021-tune-and-chop-length`.
2. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.
3. On the MPC, open `Berlin-34-test` (a test copy) and save it once as `Berlin-34-t5`.
4. Pick one drum pad with a one-shot sample that rings at least about 1 second (a crash, a vocal, a chord stab). Note
   its label, e.g. A05, and leave Warp off for it.

## Test 1: A pad tuned down an octave

1. In Program Edit, select that pad's layer 1 and set **Semi** to −12. Save the project.
2. Play the pad, then set Semi back to 0 and play it again, to hear both lengths.
3. Set Semi to −12 again and save.
4. In a new conversation, ask: "Wie lange klingt Pad A05 im Kit von Berlin-34-t5?" (your pad's label).

You should see:

- [x] By ear: at −12 the pad sounds an octave lower and about twice as long.
- [x] The answer gives about twice the sample's length and mentions the tune (−12).

What happened: by ear as expected (user, 2026-12-11). The answer at 15:57 said "2.4 s … tune -12" (twice the 1.2 s
sample), though that file already had the kit tune too (see test 2); with the layer alone the same result is covered by
the tests.

## Test 2: Kit tune and layer tune together

1. Leave layer 1 at Semi −12. In Program Edit, set the program's **Tune** (for the whole kit) to +12. Save.
2. Play the pad.
3. Ask: "Und wie lange klingt A05 jetzt?"

You should see:

- [x] By ear: the pad sounds as the plain sample did (same pitch and length as with both at 0).
- [x] The answer gives the sample's own length, without a tune part.

What happened: first run (15:57) failed: the kit tune +12 is stored at the program level, which the tool did not read,
so the answer said 2.4 s and "tune -12". Fixed on the branch; the same saved file now gives 1.2 s and no tune part. By ear
(user, 2026-12-11): sounds as with both at 0, so the levels add up. The tool output for that file with the fix, read by
the assistant: `A05 Ride · 2 beats (1.2 s) · one shot · mono`; the conversation was not repeated.

## Test 3: A chopped loop

1. Put the kit tune and the layer tune back to 0.
2. In Chop Mode, chop a loop or longer sample into 4 slices (Threshold or Regions), and assign them to pads
   **non-destructively** (Slice setting per pad, not converted to new samples). Note the pads, e.g. A13–A16.
3. Save the project.
4. Ask: "Wie lang sind die Slices auf A13 bis A16?"

You should see:

- [ ] ~~The answer gives four lengths that add up to about the loop's length, and none says "length unknown".~~
      Postponed by the user (2026-12-11); a follow-up in `ROADMAP.md`.
- [ ] ~~By ear: the longest and the shortest slice are the ones the answer names.~~ Postponed, as above.

What happened:

Checked by the assistant:

- [x] The saved `Berlin-34-t5` file: layer tune −12 on A05 and the kit tune +12 as set (15:57). ~~Slice index; the WAV's `atem` chunk holds 4 slices
      and the lengths in the result match them.~~ Postponed with test 3.
- [x] Bible project "C2 Chopped Melody" (local file, 2026-12-11): 12 slices on Fisher King Loop get their lengths;
      slice 1 is 14,567 frames at 44.1 kHz = 0.33 s, as shown.
