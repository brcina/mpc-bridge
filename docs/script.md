# The script on the MPC

With the script of `mpc-mate` installed, reading the open project (with or without its name) shows its unsaved state:
the script saves a copy to `/nvme/mpc-mate` on the internal SSD of the MPC (not in its memory) when asked over USB MIDI, the computer fetches it over SSH (one call) and the copy is deleted again. The
project of the user is not changed, undo history and the question about unsaved changes stay. The source line then says
`copy of 14:02 (just now)`. Also a project that was never saved can be read this way (`unsaved project`).

Needs MPC 3.11 or later with **Enable Enhancements** and **Unverified Controller Scripts** switched on in Preferences (MPC 3.10 is not supported for the script; reading `.xpj` files works there as before). Install it once:

```sh
npm run install-script -- --restart    # builds and installs; closes the open project, save first
node src/cli.ts ping
```

No copy is taken while the MPC plays or records, while a dialog or menu is open, or when the script is not installed,
does not answer or is outdated. Then there is **no content**, only the reason with what helps, for example
`No copy of the open project Berlin-35: MPC is playing.` An older state is never given as the current one. A copy
younger than `copyMaxAgeSeconds` is used again, so several reads for one question save once; after the project is loaded
again or the app has started again, older copies are not used.

Commands reach the script over **USB MIDI** as SysEx (manufacturer id `7D`), no polling: the script only runs when a
message comes. Request: `F0 7D 71 <Lua table text, percent-encoded> F7`, at most 16384 bytes encoded. Answer:
`F0 7D 61 <k> <n> <text> F7`, part `k` of `n`, each part at most 4000 bytes, at most 127 parts. The text is lines
`state <id> …` (only for `state`) and `answer <id> …`. Unasked messages: `ready <protocol> <buildId>` when the script
loads, and `reload failed first|second`. The commands are `ping`, `state`, `save`, `write`, `takeback` and `reload`
(protocol 4). Without the USB cable there are no commands and the tool says so. One command at a time per computer:
the port is locked while a command runs. What saving large projects costs the MPC is not measured yet
([031](../specs/031-load-test/requirements.md)).

`write` names the track (exact name) and the scene (the row, from 1); the script finds the column itself and refuses
with `track-unknown`, `row-unknown`, `track-type`, `occupied` (with the free scenes), `source-missing` or `too-large`.
A copy (`--copy-of`) has a length the tool does not know; notes after its end are not heard.

The command `state` says what is in front of the user: selected clip and track, screen, open dialog, playback, recording,
project tempo, started clips. It only reads, so it is answered also while the MPC plays, records or shows a dialog. The
tool asks for it with `mpc-mate state` and `get_current_state`, and together with the copy for the first line of the
overview; without it the overview works and names the reason. The script logs it as `[mpc-mate] state <id> key=value …`:
text is percent-encoded, `?` is what could not be read, `started` lists `column,row,track`. The position of the playhead
and the selected sequence are not in it ([009](../specs/009-live-state/requirements.md)).

The messages between the tool and the script do not end up in a recording: tried on the MPC Live III (2026-12-25) by
recording a clip while `state` was asked every second. The clip held only the notes and the aftertouch of the pads. Whether
the messages come out of the DIN ports was not tried.

Building is a step of the development and not part of the CLI: `npm run build-script` turns `src/mpc/mpcmate.lua` and the
template `mpcmate.ini.in` into `build/mpcmate.lua` and `build/mpcmate.ini`, without touching the MPC. `npm run install-script`
builds and then calls `script install` with that file; options go after `--`. No signature: the script needs no key. The source holds the line
`local BUILD_ID = "dev"`; the build puts a short hash of the source there, and the script says it in its `ready` message
(`script 4 ready <id>`), so the tool can tell which text runs. The `.ini` names the port `USB MIDI Port 1` (`input=` and
`output=`), over which the commands come. A `checksum=` line is refused. The build refuses what the loader would skip silently (a wrong
`scriptVersion`, a missing `[info]` line) and checks the syntax with `luac` when it is installed.

`script install <name.lua>` copies the finished script and the `.ini` next to it to the internal drive of the MPC, into `MPC Documents/Devices/mpc-mate/`.
That folder holds one script: whatever was in it before is deleted first. It pings the running script first, copies, and
then has the script **reload**: the app loads the files again, the open project stays open, and the command prints
`Script reloaded: [mpc-mate] script 4 ready <id>`. `--no-reload` only copies. `script reload` does just the reload.
No reload happens while the MPC plays or records or a dialog is open (the files stay copied; run `script reload`
later), and the first install of a script (nothing running yet) needs one start: save the project, then add `--restart`
(`script install --restart` waits up to `reloadSeconds` for the `ready` of the script and shows it), or switch **Unverified
Controller Scripts** off and on in Preferences.

A reload switches that one setting off and on, so it loads **every** unsigned script on the MPC again, not only this one.
`script remove` deletes the folder; the script keeps running and answering until the app starts again. No other
folder on the MPC is written.

If the script does not answer or load: check that both switches are on, that the USB cable is plugged in, that
`input=` and `output=` of the `.ini` name `USB MIDI Port 1`, and the journal of the app (`journalctl -u acvs`; the script
writes its load line there, and its answers are logged there too, for debugging). If a reload stopped after switching off, switch **Unverified
Controller Scripts** on again in Preferences. A script of an older version (before 037) cannot reload: switch the
setting off and on once by hand, after that `script install` reloads by itself.
