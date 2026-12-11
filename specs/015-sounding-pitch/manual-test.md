# 015 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

## Before you start

1. On the MPC, open the copy `Berlin-34-test` (not the real Berlin-34: tests 2 and 3 change settings).
2. Restart the assistant app, so the MCP server runs the code of this branch.
3. Start a new conversation.

## Test 1: Register of the Pad

1. Ask: "In Szene 2: in welcher Lage klingt das Pad, und liegt es über oder unter dem Bass?"

You should see:

- [ ] The answer says the Pad is written low (around D#0) but sounds two octaves higher (around D#2), because the
      track is transposed by +24.
- [ ] It says the Pad sounds above the bass, not below it.
- [ ] Before giving register advice it asks whether the plugin (OPx-4) itself shifts octaves.

What happened:

## Test 2: Sequence transpose adds up, drums stay

1. On the MPC, set the transpose of Sequence 01 to **+12** and save.
2. Ask: "Mit welchem Transpose laufen Keys und Pad jetzt? Und die Drums?"

You should see:

- [ ] Keys at **+24**, Pad at **+36** (track and sequence transpose added).
- [ ] The drum kit (TrapSoul) has no transpose.
- [ ] Put the sequence transpose back to 0 on the MPC afterwards.

What happened:

## Test 3: Track velocity

1. On the MPC, set the track velocity of **Keys** to **70 %** and save.
2. Ask: "Hat eine Spur eine geänderte Velocity?"

You should see:

- [ ] The answer names Keys at 70 %.
- [ ] Put Keys back to 100 % afterwards.

What happened:

Checked by the assistant (in the tool results of the conversation):

- [ ] Test 1: the Pad header in scene 2 reads `transpose +24 (chords and key include it)`, the range line
      `Range D#0–A#0, sounds D#2–A#2`.
- [ ] A line `Pitch not read: shifts inside plugins (…)` appears once per result, in no track header.
- [ ] Test 2: headers show `transpose +24` (Keys) and `transpose +36` (Pad); the drum kit header shows no transpose.
- [ ] Test 3: the Keys header shows `velocity 70%`.
- [ ] Overview and `get_sequence` give the same key estimate.
