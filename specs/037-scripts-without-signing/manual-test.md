# 037 Manual test

What is tried by hand before this is merged: what to do and what should be seen, in order. The user and the AI
assistant go through it together. Nothing is ticked or written here; the result goes into "Outcome" of
[requirements.md](requirements.md).

## Before you start

1. MPC 3.11 with **Enable Enhancements** and **Unverified Controller Scripts** on.
2. A **new project that was never saved**, with two plugin tracks `Lead` and `Lead 2`. Never use a project you want
   to keep.
3. The assistant builds the script (`script build`, no salt needed) and installs it once with `script deploy --restart`
   (closes the open project, so make the project after the restart). The assistant checks the `.ini` on the MPC: no
   `checksum`, both DIN ports.
4. `mpc-mate ping` answers "script version 3".

## Test 1: build without salt (D1, D2, D7)

1. The assistant builds twice from the same source, then once after a change of one comment.

You should see: the same identifier twice, another one after the change; the build asks for no salt; an `.ini` with
a `checksum=` line is refused; one without port lines gives a warning.

## Test 2: reload with a project open (D3, D4, D5, D7)

1. In the project write a few notes by hand into `Lead` (leave the project **unsaved**). Note what you see: clips,
   their names, the title of the project.
2. The assistant changes the script visibly (a different text in the `ready` line is enough) and runs
   `script deploy build/mpcmate.lua`.

You should see:

- The MPC app keeps running, the project stays open, the notes and the unsaved marker are as before.
- The output says `Script reloaded: [mpc-mate] script 3 ready <id>` and the id is the one of the new build.
- The assistant: `ping` answers; the journal shows `answer … reloading`, `script unloaded`, `script 3 ready <id>`.

## Test 3: reload by itself, and `--no-reload` (D4, D5)

1. The assistant runs `script reload`: same result as above, without copying.
2. The assistant runs `script deploy … --no-reload` after a change: the files are copied, the old script keeps
   running (the journal shows no reload). Then `script reload` loads the new one.

## Test 4: while playing or with a dialog (D3a)

1. Start a clip and let it play. The assistant runs `script reload`.
2. Open the save dialog. The assistant runs `script reload`.

You should see: for each a refusal with the reason (playing, dialog); **nothing** changes on the MPC, playback
continues, the script keeps running. A `deploy` while playing copies the files and says the reload is still to do.

## Test 5: other scripts reload as well (D3 side effect, D5)

1. The assistant puts a second, unsigned test script into `Devices/probe-second/` (it only prints a line).
2. `script reload`: the journal shows the second script unloaded and loaded; the output names that other scripts were
   reloaded.
3. The assistant removes the test script.

## Test 6: when something is wrong (D4, D6, D8)

For each, the assistant names the message it got and you confirm the MPC is still usable.

1. **Unverified Controller Scripts off** in Preferences, then `script reload`: no answer, the message names the
   switch. Switch it on again, off and on once, `ping` answers.
2. **Enable Enhancements off**, then `script deploy`: the message names both switches. Switch it on again.
3. A `.ini` with ports that do not exist (the assistant edits it on the MPC, then switches off/on): the script does
   not load, the message of the silent script names the ports. The assistant restores the `.ini`.
4. **A script of protocol 3 from before** (the assistant installs the version of `main` before this spec, off and on):
   `script reload` says the script is outdated and what to do once; after that by hand, `deploy` reloads.
5. `script remove`: the script keeps running until the app starts again; the message says so, and `ping` after it
   reports not installed.

## Test 7: a first install (D5)

1. The assistant removes the script (Test 6.5), restarts the app, then `script deploy` without `--restart`.

You should see at once, without waiting: "installed, start once with `--restart`" (or switch off and on). After the
switch the script answers `ping`.

## What the assistant checks afterwards

- No hit for `salt`, `MPC_SALT`, `find_salt` outside the archived specs and ADRs.
- `/nvme/MPC Documents/Devices/` holds only `mpc-mate`; `/nvme/mpcmate.ini.bak` is deleted.
- `npm test` is green.
