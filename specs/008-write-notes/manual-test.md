# 008 Manual test

What is tried by hand before this is merged: what to do and what should be seen, in order. The user and the AI
assistant go through it together. Nothing is ticked or written here; the result goes into "Outcome" of
[requirements.md](requirements.md).

## Before you start

1. A **new project that was never saved**, with three tracks: two plugin tracks with a sound (named `Lead` and
   `Lead 2`) and one drum track (named `Drums`). Never use a project you want to keep: the test writes into it and
   the project is not saved afterwards.
2. The assistant builds the script (protocol 3) and installs it with `script deploy`, then restarts the MPC app. That
   closes the open project, so make the project after the restart.
3. `mpc-bridge ping` answers "script version 3".
4. The matrix is empty. Select the track `Lead 2` without a clip (as after loading a project).

Throughout: the assistant looks at the copy of the project after every step (read only) and says what it found.

## Test 1: a new clip in an empty slot (D2, D4, D8, D9, D10, D11, D13)

1. The assistant writes a part of 8 notes with different note numbers, lengths and velocities into `Lead`, scene 1,
   2 bars (`mpc-bridge write`).
2. You look at the MPC. Play the clip.

You should see:

- A new clip in `Lead`, scene 1; the answer says "Written: 8 notes into Lead, scene 1 (2 bars, 4/4)".
- The clip is 2 bars long; the 8 notes stand where they were given and sound on the lead sound.
- `Lead 2` is selected again as before, without a clip; the view may have switched to the one before (reported, not
  an error).

The assistant checks:

- The copy holds 8 notes with the starts and lengths given (pulses exactly) and the velocities to within 1/127.
- The clip ends at 7680 pulses and the loop end is the same.
- The history grew by the steps of the device checks: 1 for the clip, 2 for its length, one per note, and one if a name
  was set (the answer names the steps).

## Test 2: an occupied slot (D4, D21)

1. The assistant writes again into `Lead`, scene 1.

You should see:

- "Not written", the reason (the slot holds a clip), and the free scenes of `Lead`. Nothing on the MPC changed;
  the clip still has its 8 notes. Since it was the last write of the script, the answer says so (D21).

## Test 3: a variation as a copy (D3, D14, D19)

1. The assistant copies the clip of `Lead`, scene 1 to `Lead 2`, scene 1 and adds 2 notes, with the name "Lead idea".

You should see:

- In `Lead 2`, scene 1 a clip named "Lead idea" with the 8 notes of the original and the 2 new ones, 2 bars long.
- The original in `Lead`, scene 1 is as before: 8 notes, its own name.

The assistant checks both clips in the copy.

## Test 4: what is refused (D8, D11, D12, D18, D20)

For each, the assistant sends the command, and you confirm that **nothing changed on the MPC**; the assistant names
the reason it got.

1. While the MPC **plays** (start any clip): a write into `Lead`, scene 4. Reason: playing.
2. With a **dialog open** (for example the save dialog): reason: dialog or menu.
3. Into the drum track `Drums`, scene 1. Reason: track type not tried.
4. Scene 0, and scene 9 (beyond the matrix), and a scene "two". Reasons: scene 0 or unknown, beyond the matrix.
5. A track name that does not exist (`Bass`), and a name that exists twice (rename `Lead 2` to `Lead` for this step
   and back afterwards). Reasons: track unknown, name ambiguous.
6. 17 bars; 0 bars. A note with number 128; a velocity of 0; a note that starts after the end of the clip; a note that
   ends beyond the end of the clip; no notes at all. Reason for each is named.

## Test 5: taking back (D15)

1. Write a part into `Lead`, scene 5. Then at once `mpc-bridge take-back`.
2. Write a part into `Lead`, scene 5 again. Press **Undo once** on the MPC (the last note goes). Then `take-back`.
3. Write a part into `Lead`, scene 6. Then make a change of your own (move a pad volume or add a note by hand). Then
   `take-back`.
4. Write a part into `Lead`, scene 7. The assistant restarts the MPC app (`systemctl restart acvs`); the open project is
   closed. Make a new project (never saved), then `take-back`.

You should see:

- Step 1: the clip in scene 5 is gone, in one go. Pressing **Redo** brings it back (all of it); the matrix is as it
  was selected before.
- Step 2: "Not taken back", the reason names the history. Nothing was removed.
- Step 3: the same, nothing was removed; the assistant says the history changed.
- Step 4: "nothing to take back".

## Test 6: selection (D13)

1. Select the clip of `Lead`, scene 1 on the MPC. The assistant writes a part into `Lead 2`, scene 3.
2. Select the track `Lead` without a clip (tap the track name). The assistant writes a part into `Lead 2`, scene 4.

You should see:

- After 1, the clip of `Lead`, scene 1 is selected again; after 2, the track `Lead` without a clip. The answer says
  "selection restored". The view may have changed; say if that is a nuisance (open question of the spec).

## Test 7: the read-only mode (D16)

1. Set `"readOnly": true` in the configuration; the assistant tries a write and a take-back; set it back.

You should see: both refused with the reason of the read-only mode; nothing on the MPC changed.

## Test 8: in a conversation (D1, D16)

1. Open a conversation with the assistant (Claude Code or Desktop). Ask: "Give me a bassline for the song in scene 2".

You should see:

- The assistant first says what it plans (track, scene, bars, the notes in words) and **asks**; after your yes the
  client asks for permission to run a tool that writes (it is not marked read-only).
- After the yes the clip stands where it said, and you can hear it. "Take it back" removes it, "write it again with the
  fifth note an octave higher" gives a new part in a free scene, without touching the first.

The assistant checks in the conversation log (with your permission) that `write_clip` was only called after your yes.

## Test 9: a large part (D17, open questions)

1. The assistant writes parts of 16, 64 and 200 notes into three free scenes of `Lead 2` and notes how long each answer
   took and whether the screen of the MPC stuttered.

You should see: all written; the times are noted for the limit of notes per command. If a part is refused for its
size, that is what the limit is.

## After the test

The assistant removes nothing that you made. You close the project without saving. The script stays installed; it is the
script of the tool now.
