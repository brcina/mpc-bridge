# The script on the MPC

With the script of `mpc-mate` installed, reading the open project (with or without its name) shows its unsaved state:
the script saves a copy to `/nvme/mpc-mate` on the internal SSD of the MPC (not in its memory), the computer fetches it and the copy is deleted again. The
project of the user is not changed, undo history and the question about unsaved changes stay. The source line then says
`copy of 14:02 (just now)`. Also a project that was never saved can be read this way (`unsaved project`).

Needs MPC 3.11 or later with **Enable Enhancements** and **Unverified Controller Scripts** switched on in Preferences (MPC 3.10 is not supported for the script; reading `.xpj` files works there as before). Install it once:

```sh
node src/cli.ts script build src/mpc/mpcmate.lua
node src/cli.ts script deploy build/mpcmate.lua --restart    # closes the open project, save first
node src/cli.ts ping
```

No copy is taken while the MPC plays or records, while a dialog or menu is open, or when the script is not installed,
does not answer or is outdated. Then there is **no content**, only the reason with what helps, for example
`No copy of the open project Berlin-35: MPC is playing.` An older state is never given as the current one. A copy
younger than `copyMaxAgeSeconds` is used again, so several reads for one question save once; after the project is loaded
again or the app has started again, older copies are not used.

The script looks once a second for a command from the computer. What this and saving large projects cost the MPC is not
measured yet ([031](../specs/031-load-test/requirements.md)).

The command `state` says what is in front of the user: selected clip and track, screen, open dialog, playback, recording,
project tempo, started clips. It only reads, so it is answered also while the MPC plays, records or shows a dialog. The
tool asks for it with `mpc-mate state` and `get_current_state`, and together with the copy for the first line of the
overview; without it the overview works and names the reason. The script logs it as `[mpc-mate] state <id> key=value …`:
text is percent-encoded, `?` is what could not be read, `started` lists `column,row,track`. The position of the playhead
and the selected sequence are not in it ([009](../specs/009-live-state/requirements.md)).

`script build` is the one command that does not touch the MPC. `<name>.lua` and a template `<name>.ini.in` go in,
`build/<name>.lua` and `build/<name>.ini` come out. No signature: the script needs no key. The source holds the line
`local BUILD_ID = "dev"`; the build puts a short hash of the source there, and the script says it in its first journal
line (`script 3 ready <id>`), so the tool can tell which text runs. The `.ini` names the DIN ports of the MPC Live III
(`input=` and `output=`), because without ports a script is not loaded again on a reload; for another model the names
are changed in the `.ini` (`/proc/asound/seq/clients` on the MPC shows them). A `checksum=` line is refused. The build refuses what the loader would skip silently (a wrong
`scriptVersion`, a missing `[info]` line) and checks the syntax with `luac` when it is installed.

`script deploy` copies the two built files to the internal drive of the MPC, into `MPC Documents/Devices/mpc-mate/`.
That folder holds one script: whatever was in it before is deleted first. It pings the running script first, copies, and
then has the script **reload**: the app loads the files again, the open project stays open, and the command prints
`Script reloaded: [mpc-mate] script 3 ready <id>`. `--no-reload` only copies. `script reload` does just the reload.
No reload happens while the MPC plays or records or a dialog is open (the files stay copied; run `script reload`
later), and the first install of a script (nothing running yet) needs one start: save the project, then add `--restart`
(`deploy --restart` waits up to 30 seconds for the first line of the script and shows it), or switch **Unverified
Controller Scripts** off and on in Preferences.

A reload switches that one setting off and on, so it loads **every** unsigned script on the MPC again, not only this one.
`script remove` deletes the folder; the script keeps running until the app starts again but no longer answers. No other
folder on the MPC is written.

If the script does not answer or load: check that both switches are on, that `input=` and `output=` of the `.ini` name
your MIDI ports, and the journal (`journalctl -u acvs`). If a reload stopped after switching off, switch **Unverified
Controller Scripts** on again in Preferences. A script of an older version (before 037) cannot reload: switch the
setting off and on once by hand, after that `deploy` reloads by itself.
