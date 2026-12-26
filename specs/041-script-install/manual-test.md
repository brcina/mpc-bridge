# 041 Manual test

What is tried by hand before this is merged. The user and the AI assistant go through it together. Nothing is ticked or
written here; the result goes into "Outcome" of [requirements.md](requirements.md).

## Before you start

1. MPC on, USB cable plugged in, playback stopped, no dialog open.
2. Save the open project. It stays open in this test.

## Test 1: build and install in one step

1. In the folder `mpc-mate` run `npm run install-script`.

You should see:

- `Built build/mpcmate.lua …` with an identifier.
- `Copied mpcmate to the MPC.`, then `Script reloaded: … ready …` with the same identifier.
- On the MPC the project is still open.

## Test 2: install a finished file

1. Run `node src/cli.ts script install build/mpcmate.lua`.
2. Run `node src/cli.ts ping`.

You should see:

- The same as in test 1, without the line `Built`.
- `The script on the MPC answers, script version 4.`

## Test 3: the old names are gone

1. Run `node src/cli.ts script deploy build/mpcmate.lua`, then `node src/cli.ts script build src/mpc/mpcmate.lua`.

You should see:

- Both are refused as unknown commands.
