# The script on the MPC

With the script of `mpc-mate` installed, reading the open project (with or without its name) shows its unsaved state:
the script saves a copy to `/nvme/mpc-mate` on the internal SSD of the MPC (not in its memory), the computer fetches it and the copy is deleted again. The
project of the user is not changed, undo history and the question about unsaved changes stay. The source line then says
`copy of 14:02 (just now)`. Also a project that was never saved can be read this way (`unsaved project`).

Install it once (salt and restart as described below):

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

`script build` is the one command that does not touch the MPC. It signs a Lua script, so the MPC app
accepts it as a device script: `<name>.lua` and a template `<name>.ini.in` (with `checksum=PLACEHOLDER`) go in,
`build/<name>.lua` (a copy of the source) and `build/<name>.ini` come out. The signature needs the script-signing salt of your own MPC, read
from `--salt-file`, else the environment variable `MPC_SALT`, else the file `~/.config/mpc-mate/salt` (mode 0600).
The salt belongs to Akai and is never printed or committed ([ADR 0005](adr/0005-signing-salt-stays-local.md)).
The build refuses what the loader would skip silently (a wrong `scriptVersion`, a missing `[info]` line) and checks the
syntax with `luac` when it is installed.

`script deploy` copies the two built files to the internal drive of the MPC, into `MPC Documents/Devices/mpc-mate/`.
That folder holds one script: whatever was in it before is deleted first. `script remove` deletes the folder. No other
folder on the MPC is written. The MPC app reads scripts only when it starts, and a restart closes the open project, so
neither command restarts it on its own: save the project, then add `--restart`. `deploy --restart` waits up to 30 seconds
for the first line of the script and shows it; a script that stays silent is an error (exit 1).

**After a firmware update** the app may skip the script, because the salt can change. Read the salt again
([find_salt.py](../specs/005-script-signing/tools/README.md)), then `script build` and `script deploy --restart`.
