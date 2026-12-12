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

## How the reference is made

When the MPC app starts, it registers every function with Lua. In the program this is, in essence:

```
register("Save", ["filepath"], "<help text of Akai>", C++ function)
```

So names, arguments and help texts are in the file `/usr/bin/MPC`. The tool runs exactly this registration code **on the
laptop** and listens. On the MPC nothing is run; the program file is copied once.

**Step 1: read the program** (Python, `scripts/lua-api/`, only for a new firmware)

1. **Find the places** (`program.py`). The community list says which names a script sees, such as `Save`. The tool looks
   for these names in the file and for the code that uses them.
2. **Run them** (`emulator.py`). Each place runs alone in an emulator of the processor of the MPC. Calls to other code
   are skipped, except for small helpers that build a text.
3. **Listen** (`extract.py`). Each skipped call shows what would have been passed. A name, argument names and a help
   text together are a registration.
4. **Add the types.** The program also holds the C++ type of each function: `filepath` is a string, `Save` returns a
   boolean.
5. **Assign them to tables.** `Press` exists for buttons, pads and the data dial. A registration goes to the tables it
   shares the most names with. If nothing fits well enough, the gap stays visible.

**Step 2: build the document** (TypeScript, `src/lua-api.ts`, after every change of a description)

```
api.json    names, arguments, types (generated)    ─┐
                                                    ├─ npm run lua-api ─> reference.md
notes.json  descriptions, test results (by hand)   ─┘
```

| File                 | Written by        | Change it?                              |
| -------------------- | ----------------- | --------------------------------------- |
| `api.json`           | `extract.py`      | no                                      |
| `notes.json`         | hand              | yes, descriptions and test results      |
| `reference.md`       | `npm run lua-api` | no                                      |
| `registrations.json` | `extract.py`      | no; local only, holds the texts of Akai |

**What it cannot do**

- It does not prove that a function works, only how it is registered. That takes a test on the device.
- It does not find everything: 4 of 715 functions have no arguments, some more have no types.
- Functions that are new in a firmware can be missed, because the search starts from the community list of 3.10.1.8.

**Why Python for step 1?** The rest of the repo is TypeScript. Step 1 needs an emulator for ARM code, and the one used
here (Unicorn) is maintained with Python bindings. Step 1 runs once per firmware and only hands over a JSON file, so
nobody needs Python to use, build or test the reference.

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
could not read. Details: [design of spec 028](../../specs/028-lua-api-reference/design.md).

`npm run lua-api` stops if `notes.json` describes a function that no longer exists. Descriptions and test results belong
in `notes.json`, in own words: the texts of Akai are written to `registrations.json` next to the program file and stay
local, like the program itself ([ADR 0005](../adr/0005-signing-salt-stays-local.md)).
