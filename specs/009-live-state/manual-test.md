# 009 Manual test

What is tried by hand before this is merged: what to do and what should be seen, in order. The user and the AI
assistant go through it together. Nothing is ticked or written here; the result goes into "Outcome" of
[requirements.md](requirements.md).

## Before you start

1. The assistant builds the script and installs it with `script deploy` (it reloads the script itself). `mpc-mate ping`
   answers "script version 3".
2. A project with at least three plugin tracks (clips in several scenes), one empty slot, and the matrix on screen.
   Nothing is changed in it; `state` only reads.
3. The assistant has `mpc-mate state` ready and says what it sees after every step.

## T1: selection (D2)

1. Select a clip, then another, then an empty slot, then the arrangement row (row 0) of a track.

You should see: after each step `mpc-mate state` names that clip (column and row in words, scene n or "arrangement"),
its name (empty for the empty slot) and the track of the column.

## T2: screens (D2)

1. Open in turn: Clip Editor, Track Edit, Grid View, Arrange, Main Mode, back to the matrix.

You should see: the screen in the answer follows each step; the selected clip stays the one chosen last in the matrix.

## T3: transport and started clips (D2, D3)

1. Start a clip, then press Stop on the transport, then stop the clip itself.
2. Start the sequence, look, stop it. Start recording (count-in included), stop it.
3. Open the Save dialog and ask for the state while it is open.

You should see: `playing` says what the MPC does; the started clip stays in the list after Stop and goes with the
clip's own stop; recording shows waiting and then running; every answer comes while playing, recording and with the
dialog, and names the popup.

## T4: master and sub tracks, no project (D2)

1. Select a master track and a sub track (if the project has them), ask for the state.
2. Start the MPC app without a project (or the new-project dialog) and ask.

You should see: the track type; column and row `unknown` where the track is not a normal one; no crash and an answer
without a project. The assistant writes the types seen into the design.

## T5: the overview (D4, D6, D7)

1. Ask the assistant for the overview twice, at least a minute apart (a fresh copy, then an old one); then once while
   the MPC plays and once with the Save dialog open.

You should see: the line first (answered at …, copy of …); while playing and with the dialog the overview is refused
and the line is there; the overview needs at most 3 s more than before. The assistant measures this and notes the times.

## T6: old script and names (D1, D4)

1. The assistant installs the script of protocol 3 from before this spec (`main` before the build) and asks.
2. Rename a track and a clip to `a b;"c` and `ü 😀` and ask again.

You should see: with the old script the overview works without the line and says why; the names come through as typed.
