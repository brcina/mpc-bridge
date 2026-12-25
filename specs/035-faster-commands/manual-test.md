# 035 Manual test

What is tried by hand before this is merged: what to do and what should be seen, in order. The user and the AI
assistant go through it together. Nothing is ticked or written here; the result goes into "Outcome" of
[requirements.md](requirements.md).

## Before you start

1. A **new project that was never saved**, with these tracks: two plugin tracks with a sound (`Lead` and `Lead 2`), one
   plugin track with `DrumSynth:Multi` (`Drums Synth`) and one drum track (`Drums`). Never use a project you want to
   keep: the test writes into it.
2. The USB cable from the MPC to the laptop is plugged in.
3. The assistant builds the script (protocol 4) and installs it with `script deploy --restart`. That closes the open
   project, so make the project after the restart.
4. `mpc-mate ping` answers "script version 4".

## Test 1: speed (D1)

1. The assistant runs `ping` and `state` 50 times each and measures.
2. You do nothing on the MPC.

The assistant checks:

- Median under 0.1 s, 95 % under 0.2 s, for both.

## Test 2: writing without a copy (D4, D5)

1. The assistant writes 64 notes into `Lead`, scene 1, 8 beats (a beat is a quarter note), and measures.
2. You look at the MPC while it writes, then play the clip.

You should see:

- A new clip in `Lead`, scene 1, 2 bars long (the new project is in 4/4), that plays the notes.
- **No** "saving" window on the MPC.

The assistant checks:

- The answer came in under 0.5 s; the same with 256 notes into `Lead 2`, scene 1.
- The clip is in the column of `Lead` (`normalTracks` and the matrix agree, design).

## Test 3: refusals (D4, D5)

The assistant sends, one after the other:

1. scene 1 of `Lead` again (occupied),
2. a track `Nope` (unknown),
3. scene 99 (beyond the matrix),
4. the drum track `Drums` (keygroup, audio and MIDI tracks are refused the same way; the Lua tests cover them),
5. `Drums Synth`, scene 1,
6. a copy of `Lead`, scene 1 into `Lead`, scene 2.

You should see:

- 1 to 4: nothing changes on the MPC.
- 5: a new clip on `Drums Synth`.
- 6: a copy in scene 2.

The assistant checks:

- 1 names the free scenes and says that the clip is its last write; 2 names the known tracks; 3 names the number of
  scenes; 4 names the track type.
- 6 says that the length of the copy is unknown to the tool.

## Test 4: the overview (D1)

1. The assistant reads the overview of the open project with notes, measuring the time, and again within a minute.
2. Then you press Play, and the assistant reads it again.
3. You press Stop.
4. You load Berlin-28 (do not save anything), and the assistant reads its overview with notes, measuring the time.
5. The assistant sets `sshKeepSeconds` to 0 and reads it again.

The assistant checks:

- The first read shows the notes written in tests 2 and 3, in under 3 s.
- The second read within a minute makes no new SSH connection; Berlin-28 takes under 3 s; with `sshKeepSeconds: 0`
  every read opens a new one.
- The second shows no notes, says the MPC is playing, and still shows the line "in front of you" (009/D7).

## Test 5: names with odd characters

1. You rename the track `Lead 2` to `Lead 'x' \ y` on the MPC.
2. The assistant asks `state` and writes a clip into that track, scene 2.

You should see:

- A new clip in that track.

The assistant checks:

- `state` shows the name exactly as you typed it.

## Test 6: recording (Q3)

1. You arm `Lead` for recording and record 8 bars, playing a few pads.
2. Meanwhile the assistant asks `state` every second.
3. You stop and look at the recorded clip.

You should see:

- Only the notes you played; nothing else, no stuck notes.

The assistant checks:

- `state` answered during the recording.
- The copy of the project after the recording holds no SysEx or other events you did not play. The result goes into
  `docs/script.md`.

## Test 7: the cable (D1, Q4)

1. You pull the USB cable.
2. The assistant runs `ping`, `state`, `write`, `take-back`, `script reload`, `script deploy`, the overview of the
   open project and the overview of a saved project.
3. You switch **Unverified Controller Scripts** off and on in Preferences, as a start of the app would load the scripts.
4. You plug the cable in again.
5. The assistant runs `ping`.

The assistant checks:

- 2: every command but the saved project names the missing cable within 1 s; the saved project is read.
- 3: the journal shows `ready` of the script.
- 5: `ping` answers.

## Test 8: reload, two programs, old script

1. The assistant runs `script reload`.
2. The assistant starts two `state` at the same moment, from two programs.
3. The assistant builds the script of protocol 3 from `main` before 035 (`git show <commit>:src/mpc/mpcmate.lua`),
   copies it to the MPC with `script deploy --no-reload` and runs `ping`; then installs protocol 4 again
   with `script deploy --restart`.

The assistant checks:

- 1: the answer shows the `ready` line of the new script.
- 2: both get their own answer; one waited.
- 3: the message names version 4 and `script deploy --restart`.
