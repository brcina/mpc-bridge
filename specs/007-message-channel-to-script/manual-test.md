# 007 Manual test

What is tried by hand before this is merged: what to do and what should be seen, in order. The user and the AI
assistant go through it together. Nothing is ticked or written here; the result goes into "Outcome" of
[requirements.md](requirements.md).

## Before you start

1. Save what is open on the MPC: installing restarts the app.
2. The assistant builds and installs the script and restarts the app.
3. Open a saved project with a drum kit whose changes may be lost.

## Test 1: a question shows what is not saved

1. Add two notes that are easy to recognise. Do not save.
2. Ask the assistant what is in that clip.

You should see:

- the two notes in the answer, and a source line `copy of … (just now)`;
- no dialog and no message on the MPC;
- Undo still takes your notes back.

The assistant checks:

- no copy is left in `/nvme/mpc-bridge` on the MPC, and the project file is unchanged.

## Test 2: a second question right away

1. Ask something else about the song within 30 seconds.

The assistant checks:

- the script saved only once.

## Test 3: while playing

1. Wait half a minute, press play, ask again.

You should see:

- no song, but the message `No copy of the open project …: MPC is playing.` with the hint about the read-only mode;
- no dropout in the sound.

## Test 4: discarded changes

1. Stop. Load the same project again and discard the changes.
2. Press play and ask what is in the clip.

You should see:

- the two notes are **not** in the answer.

## Test 5: a project that was never saved

1. Make a new project, add an instrument or a drum kit and a few notes.
2. Ask about it.

You should see:

- `unsaved project` in the source line, your notes, and sample lengths for a drum kit.

## Test 6: without the script

1. The assistant removes the script and restarts the app (save first if anything matters).
2. Ask about the open project.

You should see:

- the message `No copy of the open project …: script not installed.`, after less than a second.

## Test 7: the read-only mode

1. Set `"readOnly": true` in `~/.config/mpc-bridge/config.json` (the assistant does this).
2. Ask about the open project, then about another one.
3. Set it back and ask again, without restarting anything.

You should see:

- the notice `READ-ONLY MODE …` first, then the song from the saved file, with no window on the MPC;
- the other project as always, with and without the mode;
- after switching back, copies again.
