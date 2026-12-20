# 037 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-20

## Modules

| File                                         | Responsibility                                                                                                                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/mpc/mpcmate.lua`                        | New command `reload` with the guard (D3, D3a); `BUILD_ID` constant and the new `ready` line (D7); protocol stays 3 (Q5)                                                     |
| `src/mpc/mpcmate.ini.in` (name stays)        | No `checksum` line; `input=` and `output=` with the two DIN ports of the Live III (D2)                                                                                      |
| `src/script.ts`                              | `buildScript` without salt: copies the `.lua` with `BUILD_ID` filled in, checks the `.ini` by the new rules (D2); `readSalt`, `saltFile`, the hash of the signature go (D1) |
| `src/deploy.ts`                              | `reloadScript` (new) and the new flow of `deployScript` (D5); texts of the failures lose the salt (D4); `removeScript` unchanged (D6)                                       |
| `src/channel.ts`                             | `sendReload`: the channel script waits, after the answer `reloading`, for a `script … ready <id>` line that is younger than the command (D7); `PROTOCOL` stays 3            |
| `src/cli.ts`                                 | `script build` loses `--salt-file`; `script reload` (new); `script deploy` gets `--no-reload`; texts                                                                        |
| `src/messages.ts`                            | The error texts of D4 and the notes of D5, D6, D8                                                                                                                           |
| `tools/`, `specs/005-script-signing/tools/`  | `find_salt.py` and its README go; the specs 005 and 025 keep their text as the record                                                                                       |
| `docs/`, `README.md`, `GLOSSARY.md`, ROADMAP | The list of the last acceptance criterion; a new ADR that supersedes 0005 and the salt part of 0009                                                                         |

## Interfaces and data

### The build and the identifier (D2, D7)

`script build <source.lua>` reads `<name>.ini.in` next to it and writes `build/<name>.lua` and `build/<name>.ini`.

- The source holds one line `local BUILD_ID = "dev"`. The build computes `sha256(source)` and writes the first 8 hex
  digits in its place; the source stays as it is. An unbuilt script says `dev`. A source without that line is an error
  of the build ("no BUILD_ID line"), since `deploy` could not check it afterwards.
- The identifier is of the **source**, not of the built file, so that the same source gives the same identifier.
- The `.ini` check (`checkIni`, one mode now, no template/artifact split): keys as before minus `checksum`;
  `checksum=` present: error; `input=` or `output=` missing: warning (D2); `scriptVersion` and `[info]` as today.
  The template is copied as it is, no placeholder.

### The command and the answer (D3, D3a)

Request: `return { id = "…", cmd = "reload", protocol = 3 }`. The script, in `answer_to`:

1. `busy()` reason (`playing`, `recording`, `dialog`) → `refused <reason>`; a state it cannot read → `refused dialog`
   (as `busy()` does today).
2. Otherwise it **returns** `reloading` and does not reload inside `answer_to`. `HandleTimer` logs
   `answer <id> reloading` first (as for every command) and **after the log call** runs the two writes through a
   small function `reload_now()`: `pcall(SetUserSetting, KEY, "0")`, then `pcall(SetUserSetting, KEY, "1")`, no access
   to `mpc` after the second call. This gives the order of D3 without a special case in the answer path.
3. A failing write is logged as `reload failed first` or `reload failed second` (own journal line, after the answer);
   after `first` the script is still loaded and the setting unchanged; after `second` it is gone.

`KEY` is one constant; the Lua test asserts that the made-up `mpc.engine.SetUserSetting` was called exactly with
`(KEY, "0")` and then `(KEY, "1")` and with nothing else.

Journal line of `OnLoad`: `[mpc-mate] script 3 ready <BUILD_ID>`. The tool reads it with
`script (\d+) ready (\S+)`. `restartWithScript` takes the first `[mpc-mate]` line of the new start, unchanged, and now
shows the identifier too.

### The tool (D4, D5, D6)

`channel.ts`: `sendReload(run, config)` uses `channelScript("reload", …)` with an `after` step. After the answer
`reloading` the shell script waits up to 30 s for a line `[mpc-mate] script N ready ID` in
`journalctl -u acvs --since "@$since"` that is **after** the `answer … reloading` line (`grep -A` on the answer line, or
the line number), prints `READY N ID` and ends. The lock and the trap stay as for every command; the lock is held until
the new script is up, so no other command from this tool runs in between. No `ready` in time prints `NOREADY`.

Result type: `{ kind: "reloaded", version, buildId } | { kind: "failed", reason }`, the reasons being the cases of D4:
`not installed`, `no answer`, `busy <why>`, `outdated` (the old script's `refused outdated`), `no ready` (`NOREADY`: look at the journal, the key may have been renamed) and `reload failed` (the journal line
`reload failed first|second`): two messages.

`deployScript` (D5):

1. `ping`. `NOTINSTALLED` → copy, then print "installed; start once with `--restart`" and stop. No answer → copy, then
   "the script is not running; switch Unverified Controller Scripts off and on in Preferences, or `--restart`".
2. Pong → copy (as today, replacing the folder) → `sendReload` unless `--no-reload`.
3. Result `reloaded`: compare the identifier of the answer with the one read from the built `.lua` (the
   `local BUILD_ID` line of the file just copied); different: error text "the script that runs is not the one copied"
   (possible when the copy failed silently). Same: print `Script reloaded: [mpc-mate] script 3 ready <id>`; and, if
   `ls Devices/` shows other folders, one more line that their scripts were reloaded as well.
4. Any other result: the files stay copied; the text says so and what to do (`script reload` later, for `busy`).

`script reload` is `sendReload` plus the same checks; it reads the expected identifier from nothing (it only prints
the one it got).

`removeScript`: unchanged; its message adds that the script keeps running until the app starts again and no longer
answers (D6).

### Text of the silent script (D4)

`PROBLEMS.SILENT` (`deploy.ts`) becomes: "The script did not print its first line. Check that Enable Enhancements and
Unverified Controller Scripts are on, that the ports in the .ini name your MIDI ports, and the journal." The salt
question goes.

A second `reload` or a `deploy` meanwhile waits for the lock of the channel (as every command). `reload` needs no open
project; it works the same without one.

## Tests

- `test/script.test.ts`: build without salt; identifier in the output (same source, same id; changed source,
  other id); source without `BUILD_ID` line; `.ini`: `checksum=` refused, missing ports warned, the old signing
  tests deleted.
- `test/lua/mpcmate_test.lua`: `reload` happy path (journal order: answer line before the first write; exactly two
  calls with `KEY`, `"0"`, `"1"`; no other `mpc` call after the second); refused while `playing`, `recording`,
  `dialog` and with an unreadable state; a failing first write (script stays, line `reload failed first`); a failing
  second write; protocol other than 3 refused; `ready` line with the identifier.
- `test/channel.test.ts`: `sendReload` with the fake SSH runner: `READY`, `NOREADY`, `refused outdated`,
  `NOTINSTALLED`, `NOANSWER`, a `ready` line from before the command does not count.
- `test/deploy.test.ts`: the five flows of `deployScript` (running, not installed, installed but silent, old
  script, `--no-reload`), the identifier mismatch, the line about other scripts; `PROBLEMS.SILENT` without the salt.
- `test/cli.test.ts`: `script reload`, `--no-reload`, the build without `--salt-file`.
- `test/lua-api.test.ts`, `docs.test.ts`: the leak test about the salt goes or is reduced to Akai texts; docs stay
  green after `npm run docs`.
- Not tested by `npm test`: everything that needs the MPC. That is the manual test.

## Open points for the build

- **Where `ready` is first seen:** the wait runs on the same journal as the command; if `journalctl --since` has a
  one-second grid, a `ready` of the old run could fall inside it. The test of "younger than the answer line" is by
  line order, not by time, for that reason.
- **`SetUserSetting` inside `HandleTimer`:** measured from a command, not from inside the timer callback's own
  stack frame (the callback that owns the timer is unloaded during its call). The first device task checks that the
  unload does not stop the script mid-call; if it does, the answer path has to defer the writes to the next tick.
- **`remove` while loaded:** only the message changes; whether a rescan notices the missing file is not tried.

## Tasks

- [ ] Device probe: reload from the timer callback with the planned order (`answer`, `0`, `1`), journal as the proof
- [ ] `src/mpc/mpcmate.lua`: `BUILD_ID`, `ready <id>`, `reload`, `reload_now`, guard; Lua tests
- [ ] `src/mpc/mpcmate.ini.in`: no checksum, ports
- [ ] `src/script.ts`: build without salt, `BUILD_ID`, new `.ini` check; tests; remove the salt code and tests
- [ ] `src/channel.ts`: `sendReload`; tests
- [ ] `src/deploy.ts`, `src/messages.ts`: new deploy flow, texts; tests
- [ ] `src/cli.ts`: `script reload`, `--no-reload`, build without `--salt-file`; tests
- [ ] Remove `specs/005-script-signing/tools/`, the salt from `.gitignore`; go through the list of the last criterion
- [ ] ADR "Scripts without signature, reloaded through a setting" (supersedes 0005 and the salt part of 0009)
- [ ] README, `docs/script.md`, `docs/usage.md`, `docs/lua-api/README.md`, `npm run docs`, regenerate `reference.md`
- [ ] ROADMAP: 037 done, 032 closed, follow-ups moved; 026 gets the note on D3 (reload instead of restart)
- [ ] Manual test on the device ([manual-test.md](manual-test.md)); Outcome in the requirements
