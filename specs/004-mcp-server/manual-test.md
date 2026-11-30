# 004 Manual test

What to try by hand before this is merged. Judge only the answer you get and tick what works. If something does not,
leave it open and write down what happened; a few words are enough.

What was loaded from the MPC cannot be judged from the answer. The AI assistant checks that afterwards in the log of the
conversation and ticks those points itself.

## Before you start

1. Switch the MPC on, in the same network as the computer.
2. Start Claude Code and type `/mcp`: `mpc-bridge` should be connected. If it was already running, choose "Reconnect".
3. Type `/clear` before every test, so the assistant cannot answer from memory.

## Test 1: Ideas for a scene

1. Open Berlin-28 on the MPC.
2. Ask: "Hast du Ideen zu Szene 1?"

You should see:

- [x] The ideas are about what is really in scene 1.
- [x] They are of use to you.

What happened: the ideas fit; not all of them were tried out.

Checked in the log:

- [x] `get_material` for scene 1, no other scene.

## Test 2: Ideas from a locator

1. Open a song with locators on the MPC. None there yet? Take a copy of Berlin-32, add locators and save it.
2. Ask: "Hast du Ideen ab …?" with the name of one of the locators.

You should see:

- [x] The ideas fit the part at that locator.
- [x] They are of use to you.

What happened:

Checked in the log:

- [x] `get_sequence` for that part, not the whole song. Bars loaded: 4–8 of 8 (locator at bar 4). Before the project was
      saved, the locator was not found: the assistant said so, asked to save and loaded no notes.

## Test 3: The key of the song

1. Open Berlin-35-Test on the MPC. Its Pad Perform is set to E Dorian.
2. Ask: "In welcher Tonart ist der Song?"

You should see:

- [x] The assistant names both keys: the one from Pad Perform and the one estimated from the notes.
- [x] If they differ, it asks you. It may say which one it thinks is likelier.

What happened:

Checked in the log:

- [x] Both keys in the answer are the ones the tool returned: E Dorian (Pad Perform), C# minor (estimate). The assistant
      called C# minor very likely and then asked whether E Dorian is intended.

## Already tested

Tested on the MPC on 2026-11-30 or before. The number is the acceptance criterion in
[requirements.md](requirements.md), counted from the top.

- [x] Claude Code can be set up as described and shows three tools (1)
- [x] "What is in the song right now?" is answered from the overview (3)
- [x] Asking about bars 17–24 does not load the whole song; it loaded 13–25 (4)
- [x] A long sequence lists its locators first instead of all notes (5)
- [x] Notes outside the scale are mentioned, and the assistant asks about them (6)
- [x] MPC switched off: an error message, no answer from old notes (7)
- [x] New, unsaved project: "no open project", also as described after a restart (8)
- [x] `mpc-bridge overview` in the terminal prints the same text as the assistant gets (10)

Put off, not tested:

- [ ] ~~Claude Desktop connects (2)~~ see "Follow-ups" in `ROADMAP.md`
- [ ] ~~The touchscreen does not lag (9)~~ one test cannot settle it, see "Under observation" in `ROADMAP.md`
