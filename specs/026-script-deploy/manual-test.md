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

- [ ] "Copied hello to the MPC", and that it runs after the next start of the MPC app.
- [ ] On the MPC your project stays open, nothing restarts.

What happened:

Checked by the assistant:

- [ ] `Devices/mpc-bridge` holds exactly `hello.lua` and `hello.ini`, the same bytes as on the laptop; `/tmp` is clean.
- [ ] The other folders in `Devices` are as before.

## Test 2: installing with a restart

1. Run `node src/cli.ts script deploy build/hello.lua --restart`

You should see:

- [ ] The MPC app restarts.
- [ ] Within 30 seconds the terminal shows `Loaded: [mpc-bridge] hello world, script version 1`.
- [ ] The MPC works as usual: open your project and play it.

What happened:

## Test 3: removing with a restart

1. Save if you changed something, then run `node src/cli.ts script remove --restart`

You should see:

- [ ] "Removed hello from the MPC", the MPC app restarts, then "The MPC app is running again, without the script."
- [ ] The MPC works as usual.

What happened:

Checked by the assistant:

- [ ] The folder `Devices/mpc-bridge` is gone, the others are as before.
- [ ] The log of the new start has no line with `[mpc-bridge]`, and none of the probe from 007 (`[probe7]`).

## Test 4: nothing there

1. Run `node src/cli.ts script remove`

You should see:

- [ ] "There is no script of mpc-bridge on the MPC."

What happened:
