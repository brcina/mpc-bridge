# 019 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

What this tests: the assistant now knows which bars of a clip the MPC plays, and in which order. Before, it took the
clip start as the beginning and ignored the loop start, cut clips at a stored end the screen does not show, and said
that bars 5–8 of an Arrange with a sequence loop of bars 1–4 had no notes. All test projects are on the MPC already;
nothing is changed on the device.

## Before you start

1. In the main checkout, switch to the branch `spec/019-clip-play-range`.
2. Restart the assistant app you use to talk about your MPC songs: only then does it load the new code.
3. Start a new conversation for each test, so no earlier state plays a part.

## Test 1: A clip whose start was moved

1. On the MPC, open `Berlin-34-test`.
2. Ask: "Was spielt der Bass in Szene 2, und in welcher Reihenfolge?"

You should see:

- [x] The answer says the bass plays bars 3–8 once, then bars 1–8 in a loop.
- [x] It names the notes of bars 1–2 and does not call them "not played".

Checked by the assistant (branch code on the saved device files, 2026-12-11):

- [x] The clip line reads `Clip "Bass 1" · bars 3–8 once, then 1–8 looped`; no line `outside the played bars`.

What happened:

## Test 2: A loop longer than the stored clip end

1. On the MPC, open `Berlin-35`.
2. Ask: "Wie lang ist der Drum-Loop in Szene 5, und was spielt er nach Takt 4?"
3. Play scene 5 on the MPC and compare.

You should see:

- [x] The answer says 16 bars and describes drums after bar 4, as you hear them.

Checked by the assistant (branch code on the saved device files, 2026-12-11):

- [x] The clip line of "TrapSoul-Kit-JS Hearts 120 F#m" reads `bars 1–16 looped`; 18 notes.
- [x] The overview shows scene 5 with `longest clip 16 bars` (was `8 bars`).

What happened:

## Test 3: Loop off

1. On the MPC, open `Berlin-34-t3` (the copy from the grill phase: "Bass 1" in scene 2 with loop off).
2. Ask: "Läuft der Bass in Szene 2 in Schleife?"

You should see:

- [x] The answer says no: bars 3–8 once, then silence; the notes of bars 1–2 do not play.

Checked by the assistant (branch code on the saved device files, 2026-12-11):

- [x] The clip line reads `Clip "Bass 1" · bars 3–8 once`, with `2 more notes outside the played bars (not played)`.

What happened:

## Test 4: Arrange past the sequence loop

1. On the MPC, open `Berlin-35`.
2. Ask: "Was spielt der Bass in Sequence 01 in Takt 5–8?"

You should see:

- [x] The answer names the bass notes of bars 5–8 (not "no notes") and mentions that the sequence loop is bars 1–4.

Checked by the assistant (branch code on the saved device files, 2026-12-11):

- [x] The header reads `## Sequence 1 "Sequence 01" · bars 5–8 · sequence loop bars 1–4 · 180 BPM`; the Bass block has
      10 notes.

What happened:
