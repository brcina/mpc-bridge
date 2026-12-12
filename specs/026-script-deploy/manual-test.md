# 026 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

## Before you start

1. Save the open project on the MPC. The MPC app restarts twice in this test, and each restart closes the project.
2. In a terminal, in the folder `mpc-bridge`, build the small test script. It only writes one line into the log of the MPC:
   `node src/cli.ts script build specs/005-script-signing/tools/hello/hello.lua --out build`

## Test 1: copying changes nothing yet

1. Run `node src/cli.ts script deploy build/hello.lua`

You should see:

- [x] "Copied hello to the MPC", and that it runs after the next start of the MPC app.
- [x] On the MPC your project stays open, nothing restarts.

What happened: Run by the assistant 2026-12-12; same start of the app before and after. `Devices` had no other folders.

Checked by the assistant:

- [x] `Devices/mpc-bridge` holds exactly `hello.lua` and `hello.ini`, the same bytes as on the laptop; `/tmp` is clean.
- [x] The other folders in `Devices` are as before.

## Test 2: installing with a restart

1. Run `node src/cli.ts script deploy build/hello.lua --restart`

You should see:

- [x] The MPC app restarts.
- [x] Within 30 seconds the terminal shows `Loaded: [mpc-bridge] hello world, script version 1`.
- [x] The MPC works as usual: open your project and play it.

What happened: Run by the assistant 2026-12-12: "Loaded" after 12 seconds, a new start of the app.

## Test 3: removing with a restart

1. Save if you changed something, then run `node src/cli.ts script remove --restart`

You should see:

- [x] "Removed hello from the MPC", the MPC app restarts, then "The MPC app is running again, without the script."
- [x] The MPC works as usual.

What happened: Run by the assistant 2026-12-12: 6 seconds. `Devices` is empty, no `[mpc-bridge]` or `[probe7]` line since the start.

Checked by the assistant:

- [x] The folder `Devices/mpc-bridge` is gone, the others are as before.
- [x] The log of the new start has no line with `[mpc-bridge]`, and none of the probe from 007 (`[probe7]`).

## Test 4: nothing there

1. Run `node src/cli.ts script remove`

You should see:

- [x] "There is no script of mpc-bridge on the MPC."

What happened: Run by the assistant 2026-12-12.
