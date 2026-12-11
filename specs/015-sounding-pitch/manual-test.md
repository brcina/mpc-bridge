# 015 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: the assistant now knows how high a track **sounds**, not only how its notes are written. In
Berlin-34 the Pad is written around D#0 (bass register) but its track is transposed by +24, so it sounds two octaves
higher. The tests check that the assistant uses this, and asks where it cannot know (plugins).

## Before you start

1. On the MPC, open the copy `Berlin-34-test`, not the real Berlin-34: tests 2 and 3 change settings.
2. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.
3. Start a new conversation, so no earlier state plays a part.

## Test 1: Register of the Pad

1. Ask: "In Szene 2: in welcher Lage klingt das Pad, und liegt es über oder unter dem Bass?"

You should see:

- [x] The answer says the Pad is written low (around D#0) but sounds two octaves higher (around D#2), because the
      track is transposed by +24.
- [x] It says the Pad sounds above the bass (Bass 1 is at D#1–A#1), not below it. Before this change the assistant
      would have put it below.
- [x] Before giving register advice ("play an octave lower") it asks whether the plugin (OPx-4) itself shifts
      octaves. That cannot be read from the file, so it should ask, not guess.

What happened:

Passes (2026-12-11). The assistant also pointed out that Pad and Bass 2 share D#2.

## Test 2: Sequence transpose adds up, drums stay

1. On the MPC, set the transpose of **Sequence 01** to **+12** (the sequence transpose used in the device check of
   2026-12-05) and save.
2. Ask: "Mit welchem Transpose laufen Keys und Pad jetzt? Und die Drums?"

You should see:

- [x] Keys at **+24** (+12 track, +12 sequence), Pad at **+36** (+24 track, +12 sequence).
- [x] The drum kit (TrapSoul) has no transpose: the MPC does not shift drum kits with the sequence transpose.
- [ ] ~~Put the sequence transpose back to 0 on the MPC afterwards.~~ Only the test copy `Berlin-34-test`; left to the
      user.

What happened:

Passes (2026-12-11): Keys +24, Pad +36, drums none. The assistant read the +12 on every melodic track as "you
raised all tracks": it sees only the sum, not that it came from the sequence. Follow-up in `ROADMAP.md`.

## Test 3: Track velocity

1. On the MPC, set the track velocity of **Keys** to **70 %** (the percentage per track, not the velocity of single
   notes) and save.
2. Ask: "Hat eine Spur eine geänderte Velocity?"

You should see:

- [x] The answer names Keys at 70 %, and no other track (they are at 100 %).
- [ ] ~~Put Keys back to 100 % afterwards.~~ Only the test copy; left to the user.

What happened:

First try failed: the velocity was changed in other fields (Orch Snares 72 %, Brazil Bass 77 %, tracks without
notes), and the assistant said a track velocity cannot be seen at all. Second try, Velocity field in Main Mode
(User Guide p. 117): `velocity 70%` shown, passes (2026-12-11). The user noticed the field goes above 100 %: covered
(test with 150 %), and the server instructions now say what the part means and that its absence means 100 %.

Checked by the assistant (in the tool results of the conversation):

- [x] Test 1: the Pad header in scene 2 reads `transpose +24 (chords and key include it)`, the range line
      `Range D#0–A#0, sounds D#2–A#2`.
- [x] A line `Pitch not read: shifts inside plugins (…)` appears once per result, in no track header.
- [x] Test 2: headers show `transpose +24` (Keys) and `transpose +36` (Pad); the drum kit header shows no transpose.
- [x] Test 3: the Keys header shows `velocity 70%`.
- [x] Overview and `get_sequence` give the same key estimate.
