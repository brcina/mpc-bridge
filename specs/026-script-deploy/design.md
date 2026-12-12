# 026 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-12

## Modules

- `src/deploy.ts` (new): installing and removing a script. Checks the built pair on the laptop, holds the shell scripts that run on
  the MPC, and reads their answers. `deployScript`, `removeScript`, `restartApp`.
- `src/ssh.ts` (new, moved out of `device.ts`): how the tool talks to the MPC at all. Running `ssh`, its options and time
  limits, telling SSH problems apart, quoting for the shell of the MPC. Takes a `Buffer` as input as well, so the Lua file
  goes over byte by byte.
- `src/device.ts`: keeps what it is about, reading projects and samples. `device.ts` and `deploy.ts` both build on `ssh.ts`
  and do not know each other.
- `src/cli.ts`: the subcommands `script deploy <build/name.lua> [--restart]` and `script remove [--restart]`, with the texts
  from the requirements.
- `specs/005-script-signing/tools/hello`: the minimal script for the test on the device. Not changed.

## Interfaces and data

**Before anything is copied:** `<name>.lua` and `<name>.ini` are read, and `checkIni` of 025 checks the `.ini` as an
artifact for `<name>.lua`. The signature itself cannot be checked without the salt; whether it fits shows after the start
(D4).

**On the MPC**, two folders:

| Folder                                   | What for                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| `/nvme/MPC Documents/Devices/mpc-bridge` | the installed script                                                                       |
| `/tmp/mpc-bridge-deploy`                 | the new files while they come over the network; in memory, gone after a restart of the MPC |

**`deploy`**, four SSH calls:

1. Empty `/tmp/mpc-bridge-deploy`; stop if there is no `/nvme/MPC Documents`.
2. Copy `<name>.lua` (`cat > file`).
3. Copy `<name>.ini`.
4. Compare the SHA-256 of both files with those on the laptop. Only if they match: delete `Devices/mpc-bridge`, make it
   anew, copy the `.lua` and then the `.ini` into it, compare again, `sync`, empty the folder in `/tmp`.

By step 4 everything is on the MPC, so the Wi-Fi no longer matters. If the power goes off in that moment, at worst a `.lua`
without its `.ini` or an incomplete file is left. The app loads neither, so that counts as "no script" (D6), and the next
`deploy` cleans it up.

**`remove`**, one call: names the `.lua` in the folder, deletes the folder, `sync`; or answers that there is none.

**`--restart`**, one more call: `systemctl restart acvs`, then look once a second, for up to 30 seconds, at the journal of
**this start only** (by its invocation id, tried read-only on the device 2026-12-12), so that a line from before does not
count.

- After `deploy`: wait for the first line with `[mpc-bridge]`.
- After `remove`: wait 5 seconds and check that the app is active.

Every script on the MPC ends with one answer line that `deploy.ts` reads: `OK`, `REMOVED <name>`, `NONE`, `NOFOLDER`,
`BADSUM`, `NOTWRITTEN`, `LOADED <line>`, `SILENT`, `DOWN`. Anything else is an error.

## Errors

| What                                          | Message                                                                                          | Exit |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---- |
| `.lua` or `.ini` missing, `.ini` does not fit | `ScriptError` with the file, nothing copied                                                      | 1    |
| `NOFOLDER`                                    | `No "MPC Documents" folder on the internal drive of the MPC.`                                    | 1    |
| `BADSUM`                                      | `The copy on the MPC is damaged, nothing was changed. Try again.`                                | 1    |
| `NOTWRITTEN`                                  | `The script could not be written to the drive of the MPC. No script is installed now.`           | 1    |
| `SILENT`                                      | `The MPC app runs, but the script did not load. Is it signed with the salt of this firmware?`    | 1    |
| `DOWN`                                        | `The MPC app did not come back within 30 seconds.` With the command to take the script off again | 1    |
| MPC not reachable, SSH problems               | as in all commands                                                                               | 3    |

The CLI prints each step when it is done. So if the connection breaks during the restart, "Copied hello to the MPC" is
already on the screen.

## Testing

`test/deploy.test.ts`, without a device. As in `device.test.ts`, the shell scripts run with the local `sh` in a temporary
folder that stands for the MPC; `systemctl` and `journalctl` are small fakes on the `PATH`. Covered: every row of the table
above, a first install, a script with another name being replaced, other folders left alone, a copy that breaks off in
each of the steps 1 to 3, no restart without `--restart`.

On the device, with the user, in `manual-test.md`: `deploy --restart` and `remove --restart` with the minimal script.

## Tasks

- [ ] `ssh.ts` moved out of `device.ts`, in a commit of its own without other changes; then input as a `Buffer`
- [ ] `deploy.ts`: check of the pair, `deployScript`, `removeScript`, `restartApp`
- [ ] `script deploy` and `script remove` in the CLI
- [ ] tests
- [ ] README: both commands, what to do after a firmware update (D7)
- [ ] `manual-test.md`
