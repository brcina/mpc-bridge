# 025 Manual test

What to try by hand before this is merged. Tick what works. If something does not, leave it open and write down what
happened; a few words are enough.

What cannot be judged by looking, the AI assistant checks and ticks itself.

Tests 1 to 6 need no device and no judgement, so the assistant ran them itself on 2026-12-11 on the finished build
(20 checks, all passed) and ticked them. The steps stay as they are, to replay after a change. Only test 7 is for you.

## Before you start

1. A terminal on branch `spec/025-script-build`, in the repo folder, with Node loaded:

   ```sh
   cd ~/dev/akai-mpc/mpc-mate
   source ~/.nvm/nvm.sh
   ```

2. The salt of your MPC is in `~/.config/mpc-mate/salt` (it is, after `find_salt.py`). No MPC connection is needed for
   this test.
3. A small script and its template in a scratch folder:

   ```sh
   mkdir -p /tmp/mt025 && cd /tmp/mt025 && rm -rf build
   printf -- '-- a comment\n\nlocal x = 1\n    print("hi " .. x)\n' > demo.lua
   printf '[info]\ndevice=demo\nmanufacturer=demo\nscript=demo.lua\nscriptVersion=1.0\nchecksum=PLACEHOLDER\n' > demo.ini.in
   alias build='node ~/dev/akai-mpc/mpc-mate/src/cli.ts script build'
   ```

## Test 1: build a script

1. Run `build demo.lua`.
2. Run `cat build/demo.lua build/demo.ini` and `cat demo.lua`.

You should see:

- [x] A line `Built build/demo.lua (… bytes) and build/demo.ini` and a line `checksum` with 64 hex digits.
- [x] `build/demo.lua` is an exact copy of `demo.lua`, with its comment and indentation (`cmp build/demo.lua demo.lua`).
- [x] `build/demo.ini` has the same checksum on its `checksum=` line instead of `PLACEHOLDER`, and nothing else changed.
- [x] `demo.lua` itself is unchanged.

What happened:

## Test 2: the same input gives the same result

1. `sha256sum build/*`, then `build demo.lua` again, then `sha256sum build/*`.

You should see:

- [x] The same two hashes both times, and the same checksum printed.

What happened:

## Test 3: a mistake the MPC would skip silently

1. `sed -i 's/scriptVersion=1.0/scriptVersion=1.2.0/' demo.ini.in`, `rm -rf build`, then `build demo.lua`.

You should see:

- [x] An error naming `demo.ini.in:5` and saying the version is not MAJOR.MINOR, no stack trace.
- [x] No `build` folder was created.

Put it back with `sed -i 's/scriptVersion=1.2.0/scriptVersion=1.0/' demo.ini.in`.

What happened:

## Test 4: a syntax error shows the line of your source

1. `printf 'oops oops\n' >> demo.lua`, then `build demo.lua`. (This needs `luac`, which you installed.)

You should see:

- [x] An error `syntax error: …` that names `demo.lua:5`, the line in the file you wrote.
- [x] `build/` was not changed (delete it first with `rm -rf build` to see that it is not created).

Remove the line again with `sed -i '$ d' demo.lua`.

What happened:

## Test 5: no salt

1. `XDG_CONFIG_HOME=/tmp/mt025/none build demo.lua`

You should see:

- [x] A message `No salt found` with the way to get one, and nothing else (no checksum, no stack trace).

What happened:

## Test 6: the salt never shows

1. `build demo.lua 2>&1 | grep -cF -- "$(cat ~/.config/mpc-mate/salt)"` and
   `grep -cF -- "$(cat ~/.config/mpc-mate/salt)" build/*`.

You should see:

- [x] `0` for the output and `0` for both files.

What happened:

Checked by the assistant:

- [x] The checksum equals the one of the independent community `sign_script.py` for the same file
      (2026-12-11, on the finished build).
- [x] A signed hello world loaded on the Live III and printed its line in the journal (spec 005, device check
      2026-12-11). It was built by an earlier version of this command that still minified; the signing rule is the same,
      but the unminified artifact itself has not been loaded on the device yet.
- [x] `npm test`, `npm run typecheck` and `npm run format:check` pass.

## Test 7: do the messages read well?

Only you can judge this. Run the commands of tests 3, 4 and 5 and read what comes out.

You should see:

- [x] Each message tells you what is wrong and where, and what to do about it, without having to look at the code.
- [x] None of them is too long or too cryptic.

What happened: the messages fit (user, 2026-12-11).
