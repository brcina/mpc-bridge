# 025 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-11 (the user asked for the build; the
requirements review was skipped, the spec is small)

## Modules

- `src/script.ts`: everything of the build, no device access. `minifyLua`, `checkIni`, `readSalt`, `luacCheck`,
  `buildScript`, and `ScriptError` for every problem worded for the user.
- `src/cli.ts`: the `script build` subcommand; turns `ScriptError` into exit code 1 with the message.
- `src/source.ts`: `Deps.syntaxCheck`, the seam that lets tests replace `luac`.

## Interfaces and data

`mpc-bridge script build <source.lua> [--out <folder>] [--salt-file <file>]`

- The template is `<name>.ini.in` next to the source; `--out` defaults to `build` in the current folder.
- Order: read source and template, check the template, minify, syntax check, read the salt, sign, check the
  artifact, then write both files. Nothing is written before every check has passed.
- Checksum: `sha256(minified bytes ‖ salt)`, lowercase hex, replacing the value of the `checksum=` line only, so line
  endings and key order of the template stay.
- Salt order: `--salt-file`, `MPC_SALT`, `<config folder>/salt` (the folder of `config.json`).

## Errors

All are `ScriptError`s with `file:line: problem` where a line exists: source not `.lua`, source or template missing,
template problems (all listed at once), long strings or comments, no code, syntax error from `luac`, no salt, salt of
wrong length or not ASCII, salt file readable by others. A message never contains the salt. A missing Lua compiler is
a warning, not an error.

## Testing

`test/script.test.ts`, no device, no `luac`: a made-up salt, temporary folders, a fake `syntaxCheck`. The run
function of `Deps` throws, which proves `script build` never touches the device. One manual check against the
community `sign_script.py` with the real salt (done 2026-12-11, same checksum).

## Tasks

- [x] `minifyLua` with the refusals of Q3
- [x] `checkIni` for the silent refusals of D4
- [x] `readSalt` with its order and its checks
- [x] `buildScript` and the `luac` check (Q2)
- [x] `script build` in the CLI
- [x] tests for D2–D6
- [x] `build/` in `.gitignore`
