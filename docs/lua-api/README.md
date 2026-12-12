# Lua scripts on the MPC: what is known

MPC 3.10 runs Lua scripts that are meant for MIDI controllers. Akai does not document the interface. This folder
collects what is known about it:

- [reference.md](reference.md): every function and property, with arguments, a short description and where the knowledge
  comes from. Generated.
- This page: how scripts are loaded and started, the traps, and what to do after a crash. By hand.

The basis is the work of [open-mpc/mpc-controllers](https://github.com/open-mpc/mpc-controllers) (documentation under CC
BY 4.0), whose list of names and test results are credited in the reference. New here are the arguments and types, read
from the program itself. Firmware 3.10.1.12 on an MPC Live III unless noted.

## From file to running script

1. A script is a folder in `MPC Documents/Devices/` with `<name>.lua` and `<name>.ini`. The `.ini` holds a checksum over
   the Lua file; without the right one the script is skipped without a message. `mpc-bridge script build` writes both
   files ([README](../../README.md)).
2. Scripts are read **only when the app starts**. A restart of the app closes the open project, so save first.
3. The loader creates a global table named after the file. Functions such as `OnLoad` are added to it by the script. If
   `OnLoad` is missing, the journal shows a harmless error at every start.
4. `OnLoad` runs when the MIDI device of the `.ini` connects (community), and also for a script without `input=` line. A
   timer started there works without any MIDI device: `probe.timer.Start(1000)` calls `probe.HandleTimer()` every second
   (`probe` is the file name).
5. To remove a script, delete the folder and restart the app.

`print` goes to the journal: `journalctl -u acvs` over SSH. The journal does not survive a restart of the MPC, so copy
what is needed right away.

## Properties

Most state is a property: an object, not the value itself.

```lua
local popup = mpc.engineMode.CurrentPopup.value    -- read
mpc.sequencer.Loop.value = true                    -- write, where it is allowed
mpc.sequencer.Playing:listen(onPlaying, deviceName) -- be told about changes (community)
```

Reading a property costs next to nothing. A function call takes about 3 ms (measured by the community on a Live II), so
dozens of calls per timer tick are too many.

Functions are called with a dot: `mpc.project.Save(path)`.

## Traps

- **`pcall` does not protect against a crash.** Arguments reach C++ code, and where that does not check them, the whole
  app goes down, not only the script. Known case: the functions of `mpc.exporter`. An argument of a type that ends in
  `object` in the reference cannot be made in Lua, as far as known; do not call those functions.
- **A script that crashes the app does so again**, because the app restarts and loads it again. Delete its folder first.
- **Open dialogs.** While a dialog is open, calls on the project can end the app (community, C6). Check
  `mpc.engineMode.CurrentPopup.value` before: it is `No Popup` when nothing is open. Dialogs open a moment after the
  call that causes them, and the menu counts as one (`Mode Select`).
- **No project is open after a start**, so a script has to wait for one. `CurrentPopup` was `New Project` until then.
- **`mpc.tracks` wants the name of a track**, not its number. Names can occur twice. The exception is `SetCurrentTrack`,
  which took the number on 3.10.1.8 (community).
- **Row 0 of `mpc.clipMatrix` is not a clip** but the sequence of the track (arrangement); clips start at row 1.
- **SysEx** with one of the bytes 0A, 0D, 27 or 5C (hex) never reaches `HandleMIDISysex` (community).
- **Notes can be written, but not read.** `CreateNoteEvent` adds a note to the selected clip and returns a string that
  stands for it; changing and deleting need that string. No function returns the notes that are already in a clip,
  `GetSize` gives only their number. One community project reads them with native code inside the app
  (`package.loadlib`), which can take the app down and has to be adapted to every firmware.
- **Saving.** `mpc.controlSurface.save.Press()` opens the save dialog like the button does, and confirming it writes
  over the project. `mpc.project.Save(filepath)` takes a path; it has not been tried with one yet.
- **Velocities** are 0 to 1 in `SetNoteVelocity`, presumably also in `CreateNoteEvent`, and 0 to 127 in MIDI functions.

## After a crash

The app restarts by itself and leaves a minidump in `/data/sentry/.sentry-db/pending/`. It tells the cause better than
another try:

1. Copy the `.dmp` file. It contains memory of the app, possibly with project names and the signing salt, so it must not
   be shared.
2. The exception record names the signal and the address, and the thread context holds the registers.
3. Address minus the start of the module `MPC` is the place in `/usr/bin/MPC`. The function there shows which argument
   was used; the registers show what it was.

Two crashes at the same place have the same cause. Example: `ExportSequence()` without arguments and
`ExportSong(path, 0, {})` both ended at `MPC+0x300fb38`, where the settings are read through a null pointer. So a table
is as bad as no argument.

## A new firmware

```sh
mkdir -p ~/.cache/mpc-bridge/firmware/<version>
ssh root@<MPC-IP> 'cat /usr/bin/MPC' > ~/.cache/mpc-bridge/firmware/<version>/MPC

python3 -m venv ~/.cache/mpc-bridge/venv
~/.cache/mpc-bridge/venv/bin/pip install -r scripts/lua-api/requirements.txt
~/.cache/mpc-bridge/venv/bin/python scripts/lua-api/extract.py \
  ~/.cache/mpc-bridge/firmware/<version>/MPC <version> <mpc-controllers>/docs/api-reference.md

npm run lua-api
```

This only reads from the MPC. The extraction takes about five minutes, needs `c++filt` (binutils) and prints what it
could not read. It runs the code that registers the functions in an emulator on the laptop; nothing is called on the
device. How: [design of spec 028](../../specs/028-lua-api-reference/design.md).

`npm run lua-api` stops if `notes.json` describes a function that no longer exists. Descriptions and test results belong
in `notes.json`, in own words: the texts of Akai are written to `registrations.json` next to the program file and stay
local, like the program itself ([ADR 0005](../adr/0005-signing-salt-stays-local.md)).
