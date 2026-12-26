# Lua scripts on the MPC: what is known

MPC 3.11 runs Lua scripts that are meant for MIDI controllers. The official [SDK](https://github.com/inmusic-software/mpc-sdk)
documents the interface; this folder collects what was measured on a device and what the SDK leaves out:

- [reference.md](reference.md): every function and property, with arguments, a short description and where the knowledge
  comes from. Generated.
- This page: how scripts are loaded and started, the traps, and what to do after a crash. By hand.

The basis is the work of [open-mpc/mpc-controllers](https://github.com/open-mpc/mpc-controllers) (documentation under CC
BY 4.0), whose list of names and test results are credited in the reference. New here are the arguments and types, read
from the program itself. Firmware 3.10.1.12 on an MPC Live III unless noted; the loading rules above were checked on 3.11.0.12.

## From file to running script

1. A script is a folder in `MPC Documents/Devices/` with `<name>.lua` and `<name>.ini`. Since 3.11 no checksum is needed
   when **Enable Enhancements** and **Unverified Controller Scripts** are on in Preferences. The `.ini` should list the
   MIDI ports (`input=`, `output=`, real names such as `MPC LIVE III DIN-A`): without ports the script loads at the start
   of the app but not on a rescan. `npm run build-script` writes both files of `mpc-mate` ([README](../script.md)).
2. Scripts are read at the start of the app and again when **Unverified Controller Scripts** is switched off and on
   (`mpc.engine.SetUserSetting("Enhancements.UnverifiedControllerScripts", "0")`, then `"1"`, does the same from a
   script). A reload takes every unsigned script along and keeps the open project; a restart of the app closes it, so
   save first. Opening another project restarts the app.
3. The loader creates a global table named after the file. Functions such as `OnLoad` are added to it by the script. If
   `OnLoad` is missing, the journal shows a harmless error at every start.
4. `OnLoad` runs when the MIDI device of the `.ini` connects (SDK: one of the ports), and also at the start for a script without `input=` line. A
   timer started there works without any MIDI device: `probe.timer.Start(1000)` calls `probe.HandleTimer()` every second
   (`probe` is the file name).
5. To remove a script, delete the folder and restart the app. (Whether switching the setting off and on is enough to drop a deleted script was not tried.)

`print` goes to the journal: `journalctl -u acvs` over SSH. The journal does not survive a restart of the MPC, so copy
what is needed right away.

## Reading a file

`io` and `os` are missing, but `loadfile` works. With it a script can read data that something else has written, such as a
command from a computer over SSH (mpc-mate 007, 3.10.1.12):

```lua
local chunk = loadfile("/tmp/my-script/command.lua", "t", {})  -- text only, and no names the file could call
local command = chunk and chunk()                              -- the file says: return { cmd = "ping" }
```

A look at a missing file takes about 0.01 ms, so a timer can do it every second. Writing is not possible this way;
`print` and the journal are the way back.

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

- **`pcall` does not protect against a crash.** `pcall` ("protected call") is Lua's way to catch errors: it calls a
  function, and if that raises an error, the script goes on and gets the message.

  ```lua
  local ok, result = pcall(mpc.project.Save)  -- ok is false after an error, result is then the message
  ```

  It catches Lua errors only, such as a wrong name. The functions of the MPC are C++ code behind Lua. If one of them
  uses an argument without checking it, the whole app goes down, and `pcall` with it. Known case: the functions of
  `mpc.exporter`. An argument of a type that ends in `object` in the reference cannot be made in Lua, as far as known;
  do not call those functions.

- **A script that crashes the app does so again**, because the app restarts and loads it again. Delete its folder first.
- **Open dialogs.** While a dialog is open, calls on the project can end the app (community, C6). Check
  `mpc.engineMode.CurrentPopup.value` before: it is `No Popup` when nothing is open. Dialogs open a moment after the
  call that causes them, and the menu counts as one (`Mode Select`).
- **Do not count on an open project after a start.** What is open depends on Preferences > Project Load/Save (User Guide
  3.10.1, p. 66): New Project Dialog `Off` starts with an empty project or the User Auto Load File, the other settings
  show a dialog first. On the test device the dialog came, and `CurrentPopup` was `New Project` until a project was
  chosen. The other settings were not tried with a script.
- **`mpc.tracks` wants the name of a track**, not its number, and two tracks can have the same name. Which one a call
  then reaches is unknown (not tested). Safer is the way by number: `mpc.tracks.normalTracks[i]` has name, colour, mute,
  solo, volume, pan, sends and record arm. For the rest, such as MIDI ports, check first that the name occurs only once.
  `SetCurrentTrack` is an exception: it took the number on 3.10.1.8 (community).
- **Row 0 of `mpc.clipMatrix` is not a clip** but the sequence of the track (arrangement); clips start at row 1.
- **Some SysEx messages never reach the script.** SysEx ("system exclusive") is the kind of MIDI message with free
  content, which devices use for their own data; notes and controllers are not affected. The MPC passes such a message
  to `HandleMIDISysex` by writing it into a line of Lua code, between quotes. Four bytes mean something there and break
  the line: 0A and 0D (line breaks), 27 (`'`) and 5C (`\`), all hex. The message is lost, whatever the rest of it says.
  A sender has to avoid or recode these bytes (community, Live III).
- **Notes can be written, but not read.** `CreateNoteEvent` adds a note to the selected clip and returns a string that
  stands for it; changing and deleting need that string. No function returns the notes that are already in a clip,
  `GetSize` gives only their number. One community project reads them with native code inside the app
  (`package.loadlib`), which can take the app down and has to be adapted to every firmware.
- **Saving.** `mpc.controlSurface.save.Press()` opens the save dialog like the button does, and confirming it writes
  over the project. `mpc.project.Save(filepath)` writes the current state to a second file instead and leaves the open
  project alone. It overwrites without asking, so never give it the path of a project that matters.
- **Velocities** are 0 to 1 in `SetNoteVelocity` and `CreateNoteEvent`, and 0 to 127 in MIDI functions.

## After a crash

The app restarts by itself and leaves a minidump in `/data/sentry/.sentry-db/pending/`. It tells the cause better than
another try:

1. Copy the `.dmp` file. It contains memory of the app, possibly with project names, so it must not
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

**Step 1: read the program** (Python, `tools/lua-api/`, only for a new firmware)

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

**Step 2: build the document** (TypeScript, `tools/lua-api/reference.ts`, after every change of a description)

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
# 1. Copy the program file from the MPC
mkdir -p ~/.cache/mpc-mate/firmware/<version>
ssh root@<MPC-IP> 'cat /usr/bin/MPC' > ~/.cache/mpc-mate/firmware/<version>/MPC

# 2. Once: a folder of its own for the Python packages the extraction needs, so the system stays as it is
python3 -m venv ~/.cache/mpc-mate/venv
~/.cache/mpc-mate/venv/bin/pip install -r tools/lua-api/requirements.txt

# 3. Read names, arguments and types from the program file: writes api.json
~/.cache/mpc-mate/venv/bin/python tools/lua-api/extract.py \
  ~/.cache/mpc-mate/firmware/<version>/MPC <version> <mpc-controllers>/docs/api-reference.md

# 4. Build reference.md from api.json and notes.json
npm run lua-api
```

This only reads from the MPC. The extraction takes about five minutes and prints what it could not read. Details:
[design of spec 028](../../specs/028-lua-api-reference/design.md).

It needs `c++filt`, a small program from the package `binutils`. C++ compilers pack the name and the argument types of a
function into one word, and `c++filt` unpacks it: `_ZN3mpc4SaveEb` becomes `mpc::Save(bool)`. That is how the types get
into the reference.

If a firmware drops a function that `notes.json` describes, `npm run lua-api` skips the note, builds the reference
anyway and lists all skipped notes at once. `npm test` fails until they are removed or renamed, so none is forgotten.

Descriptions and test results belong in `notes.json`, in own words (`short` is the entry in the table of contents): the texts of Akai are written to
`registrations.json` next to the program file and stay local, like the program itself
(Akai binaries are never committed).
