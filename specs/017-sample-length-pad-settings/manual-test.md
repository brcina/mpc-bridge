# 017 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: for drum kits the assistant now knows how long each pad sounds (read from the WAV files on the MPC),
how the pad is triggered, and which pads cut each other off. Before, it only saw when a pad was hit. The tests check
that it uses this, for example that a 4-bar sample hit in bar 7 still sounds in bar 8.

## Before you start

1. On the MPC, open `Berlin-34-test`. Test 2 changes the sequence tempo; put it back afterwards.
2. In the main checkout, switch to the branch `spec/017-sample-length-pad-settings`.
3. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.
4. Start a new conversation, so no earlier state plays a part.

## Test 1: A long sample sounds into the next bars

1. Ask: "Was klingt in Sequence 01 in Takt 8 von den Drums, auch was von vorher noch nachklingt?"

You should see:

- [x] The answer names A08 Perc: hit in bar 7, a 4-bar sample (warped to the song tempo), so it still sounds in bar 8
      and beyond the end of the sequence.
- [x] It does not claim that Kick, Snare or Hats ring on: they are short (0.08–0.28 s).

Checked by the assistant (in the conversation log):

- [x] The result has a "Pad sound:" block under the grid, with
      `A08 Perc · 4 bars (9.6 s) · from bar 7, sounds into bar 8, runs 4 bars past the end · …`.
- [x] No `Sample lengths unknown` line: the WAV headers were read from `Berlin-34-test_[ProjectData]` on the MPC.

What happened:

Passes (2026-12-11, second run). The assistant also used the mono setting correctly: the A08 loop from bar 7 is
cut by the new A08 hit in bar 8, which then runs past the end. And it said the A16 keys loop from bar 5 is cut by the
kick at once.

## Test 2: The length follows the tempo (warp with BPM Sync)

1. On the MPC, set the tempo of `Berlin-34-test` from 100 to **134** BPM and save.
2. Ask: "Wie lange klingt A08 Perc jetzt?"
3. Listen: hit A08 on the MPC. It should still last 4 bars, now shorter in seconds.

You should see:

- [x] The answer still says 4 bars, now about 7.2 seconds (before: 9.6 s at 100 BPM).
- [x] What you hear matches: the sample still fills 4 bars.

Afterwards set the tempo back to 100 and save.

What happened:

Passes (2026-12-11): 7.2 s at 134 BPM, 9.6 s at 100 BPM, 4 bars both times. The assistant used `pads: ["A08"]`.
Listening confirmed by the user. A08 is one long sample, not a loop: the assistant called it "Perc-Loop" on
its own (the output says `one shot`, no `loops`).

## Test 3: Pads that cut each other off

1. Ask: "Schneiden sich in dem Kit Pads gegenseitig ab?"

You should see:

- [x] Hat (A03), Hat 2 (A04) and Hat FX Hat (A12) are in mute group 1: one stops the other.
- [x] Kick (A01) cuts the keys loop on A16 (a mute target).
- [x] Listen to check one of them: play A16, then the Kick; the loop stops.

Checked by the assistant:

- [x] The pad lines read `mute group 1 with A04 Hat 2, A12 Hat FX Hat` and `cuts A16 Music Keys Lp 134 D#`.

What happened:

Passes (2026-12-11): mute group 1 (A03, A04, A12), Kick cuts A16, and also mute group 7 (A16 with A15). Listening
confirmed by the user.

## Afterwards

- Tempo of `Berlin-34-test` back to 100 BPM (test 2).
