# 016 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: the assistant can now ask for less. It can load only some pads of a drum kit (`pads`), and only some
bars of a clip-matrix scene (`bars` in material). Before, it had to load the whole kit or the whole scene and pick the
part out itself. The tests check that it uses this when a question is about a part only, and that a pad that does not
exist gets a clear answer instead of a guess.

Nothing on the MPC is changed in these tests.

## Before you start

1. On the MPC, open `Berlin-34-test` (the copy from the 015 test). If you changed it back, that is fine: these tests
   only read.
2. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.
3. Start a new conversation, so no earlier state plays a part.

## Test 1: Only some pads of the kit

1. Ask: "Was spielen Kick und Snare in Sequence 01?"

You should see:

- [ ] The answer describes only Kick and Snare (A01, A02), bar by bar or as a pattern, not the whole kit.
- [ ] It does not mention hats, claps or other pads it was not asked about.

Checked by the assistant (in the conversation log):

- [ ] The tool call has `pads` with Kick and Snare (or A01, A02) and one track, the kit.
- [ ] The result header names `pads A01 Kick, A02 Snare` and counts only their notes (20 notes).

What happened:

## Test 2: A pad that does not exist

1. Ask: "Wo spielt in Sequence 01 der Shaker?"

You should see:

- [ ] The answer says there is no shaker in the kit, and does not take a similar pad (Hat, Perc) for it without asking.
- [ ] It names what is there (the kit's pads) or asks which pad you mean.

Checked by the assistant:

- [ ] The result is `Pad "Shaker" not found in TrapSoul-Kit-JS Surreal 134 D#m. Pads: A01 Kick, …` with the list of
      all 16 pads.

What happened:

## Test 3: Only some bars of a scene

1. Ask: "Was passiert in Szene 2 in den Takten 3 und 4?"

You should see:

- [ ] The answer is about bars 3–4 only (for example that Bass 1 starts in bar 3), not the whole scene.
- [ ] Bar numbers in the answer are the bars of the scene (3 and 4), not shifted.

Checked by the assistant:

- [ ] The tool call is `get_material` with scene 2 and `bars` `3-4`.
- [ ] The result header says `bars 3–4`, and each track shows only notes in bars 3–4 (Bass 1: 2 notes).

What happened:

## Afterwards

Nothing to reset.
