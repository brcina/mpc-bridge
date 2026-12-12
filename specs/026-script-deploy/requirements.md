# 026 Deploy and remove a Lua script

**Area:** both (MPC restart needed) · **Version:** v2 · **Depends on:** 005 (a signed script runs on the device), 025
(build) · **Design:** [design.md](design.md)

## Goal

`mpc-bridge script deploy` copies a signed script to the MPC, `mpc-bridge script remove` takes it off again. Until now
this takes several SSH commands by hand, and 007 and 008 need it many times. Split off from 005 on 2026-12-11; reading
the salt went to [032](../032-read-salt/requirements.md) on 2026-12-12.

## Open questions

None.

## Requirements

_Approved by the user 2026-12-12._

**Decisions**

- **D1 Two commands:** `mpc-bridge script deploy <build/name.lua>` and `mpc-bridge script remove`. — _because_ a script
  that cannot be removed with one command is a trap: it runs at every start of the app.
- **D2 `deploy` takes what `script build` wrote** (`<name>.lua` with `<name>.ini` next to it) and needs no salt. A missing
  `.ini`, or one that names another script, is an error before anything is copied. — _because_ signing stays in one place
  (025).
- **D3 No restart without asking.** Both commands copy or delete files and then say that the MPC app must restart for it
  to take effect, and that this closes the open project. Only with `--restart` do they restart the app themselves. —
  _because_ a restart loses unsaved work, and the tool cannot see whether there is any.
- **D4 `deploy --restart` says whether the script loaded.** Every script of ours prints a line that starts with
  `[mpc-bridge]` when it loads, with its name and version. `deploy` waits up to 30 seconds for that line. If none comes,
  it says so and ends with an error. — _because_ the MPC skips a script with a wrong signature without a message. This was
  Q4; the minimal script of 005 already prints such a line.
- **D5 One script, one place.** It goes to `MPC Documents/Devices/mpc-bridge/` on the internal drive. Only this folder is
  ever written or deleted, other folders in `Devices` are never touched. `remove` says so when there was no script. —
  _because_ repeating a command must be safe.
- **D6 Every `deploy` removes the old script first** (user, 2026-12-12): the whole folder goes, then the new one takes its
  place. Nothing is merged. The new files are copied completely and checked before the old ones are deleted, so a broken
  connection leaves the old script as it was. If the power goes off while the files are put in place, no working script is
  left; old and new files never lie side by side. — _because_ a leftover file, such as a script under an old name,
  would go on running without anyone noticing.
- **D7 After a firmware update** a script may be skipped, because the salt can change. The README says what to do: read the
  salt again (032, until then `find_salt.py` of 005), build, deploy.

**Non-goals**

- Building and signing (025), reading the salt (032), commands to the script (007).
- Several scripts at once; scripts on SD or USB drives; other MPC models.
- An MCP tool: the assistant does not install anything on its own.

**What the user sees**

```text
$ mpc-bridge script deploy build/hello.lua
Copied hello to the MPC. It runs after the next start of the MPC app.
Restarting closes the open project, so save first: mpc-bridge script deploy build/hello.lua --restart

$ mpc-bridge script deploy build/hello.lua --restart
Copied hello to the MPC. Restarting the MPC app ...
Loaded: [mpc-bridge] hello world, script version 1

$ mpc-bridge script remove --restart
Removed hello from the MPC. Restarting the MPC app ...
The MPC app is running again, without the script.

$ mpc-bridge script remove
Removed hello from the MPC. It stops at the next start of the MPC app; a restart closes the open project, so save first.

$ mpc-bridge script remove
There is no script of mpc-bridge on the MPC.
```

MPC not reachable and other SSH problems: the same messages and exit code 3 as the other commands. The script did not load
or the app did not come back: exit code 1.

## Acceptance criteria

- [x] D1, D3: without `--restart` the files are copied or deleted, nothing restarts, and the output says what a restart
      does (test).
- [x] D2: no `.ini`, or one for another script → error, nothing copied (test).
- [x] D4: with the line in the journal → "Loaded"; without it → a message and exit 1 (test).
- [x] D5: other folders in `Devices` stay as they are; `remove` without a script says so (test).
- [x] D6: after `deploy` the folder holds only the two new files, also when a script with another name was there; a copy
      that breaks off on the way leaves the old script as it was (test).
- [x] On the device: `deploy --restart` with the minimal script of 005 says "Loaded"; `remove --restart` takes it away, and
      its line does not come again after that start.
- [x] README: both commands, and D7.
- [x] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Outcome

Built and tried on the device on 2026-12-12 (firmware 3.10.1.12): `deploy --restart` reported "Loaded" after 12 seconds,
`remove --restart` took 6 seconds, and no line of the script came after it ([manual-test.md](manual-test.md)).

Added by the AI review, beyond the decisions above (details in [design.md](design.md)):

- `remove --restart` also restarts when there is nothing to delete, so that a script removed before can be stopped.
- `deploy --restart` waits 5 more seconds after the line of the script and reports an app that stopped. A crash later
  than that is not noticed.
