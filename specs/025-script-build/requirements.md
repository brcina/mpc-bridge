# 025 Build and sign a Lua script

**Area:** code · **Version:** v2 · **Depends on:** 005 (a signed script loads, D4 a) · **Design:** –

## Goal

`mpc-bridge script build <source.lua>` turns a readable Lua source into a deployable, signed pair `build/<name>.lua` +
`build/<name>.ini` that the MPC app accepts. It is the build step every Lua path (006, 007, 008, 009) goes through, so
it is its own tool. 005 proves by hand that a signed script loads; 026 copies the result to the device.

The model is the build step of the community controller projects in `../refs/mpc-controllers` (`script/build.sh`:
minify, syntax check, sign, check the `.ini`), as a command of the existing CLI instead of a shell script.

## Open questions

- Q1 Where the salt lives once 026 caches it per build key (026/D2): does `build` read that cache, or stay on the plain
  salt file below? Settled when 026 is designed; until then `--salt-file` / `MPC_SALT` is enough.
- Q2 `luac` for the syntax check — **resolved (build, 2026-12-11):** optional. When `luac5.4` or `luac` is installed the
  minified script is checked with `luac -p`, a syntax error stops the build; without one the build goes on and warns on
  stderr. — _because_ a syntax error is otherwise found only after a restart that closes the open project, but a
  required compiler would make the build fail on machines that have none.
- Q3 Minify and long strings — **resolved (build, 2026-12-11):** a source with a long string or long comment (`[[ ]]`,
  `--[[ ]]`) is refused with file and line. — _because_ the line-based minify cannot tell such text from code; refusing
  is safer than corrupting it.

## Requirements

_Outcome of the grill phase (user, 2026-12-11). What and why, no implementation._

**Decisions**

- **D1 A subcommand of the CLI.** `mpc-bridge script build <source.lua>`, written in TypeScript like the other commands,
  with tests under `npm test`. — _because_ the project is a TypeScript CLI; a shell script would be a foreign body, and
  026 plans `mpc-bridge script deploy` / `remove` next to it.
- **D2 Source, template, artifact.** The source is `<name>.lua`; the `.ini` template `<name>.ini.in` sits next to it
  with `checksum=PLACEHOLDER`. The build writes `<name>.lua` (minified) and `<name>.ini` (template with the real
  checksum) into `build/` of the current folder, or the folder of `--out`, and leaves the source and the template
  untouched; an output folder that would overwrite the source (also through a link) is refused. Source and template must
  be valid UTF-8 without a byte order mark, since decoding would otherwise replace or drop bytes without a word. A
  syntax error from `luac` is reported with the line of the source, not of the minified text. Every problem with an
  input (a file missing, a folder, unreadable) is an error with the path and exit code 1. The checksum is
  `sha256(artifact bytes ‖ salt)`, over the minified `.lua`, not the source. — _because_ the loader checks the `.lua` it
  actually reads (005 Facts), and a placeholder makes an unsigned template impossible to deploy by accident.
- **D3 Minify like the community build.** Strip full-line comments, blank lines, leading indentation and trailing
  whitespace; nothing else. Where that would change the meaning, the build refuses instead: `[[` (long strings and long
  comments, also inside a string or comment) and a backslash or `\z` at the end of a line (string continuation, where
  indentation and `--` belong to the string; the check is conservative and also stops a trailing comment that ends in a
  backslash). — _because_ the MPC loads the whole script at startup and comments are dead weight, and doing nothing
  smarter keeps the artifact easy to compare with the source.
- **D4 `.ini` guard.** The build refuses a template or artifact the loader would skip **silently**: first line `[info]`,
  `scriptVersion` single-dot `MAJOR.MINOR` and only `1.0` until another version is device-verified, `script=` names the
  `.lua`, `checksum` is `PLACEHOLDER` in the template and 64 lowercase hex in the artifact, `script=` names the
  `<name>.lua` the build writes, no duplicate key (except `input=`/`output=`), no unknown key, no other section. Strict
  where the loader is unknown: no BOM, no space before a key, around `=` or after a value. A line starting with `;` is a
  comment and allowed (Akai's own `mpkMiniMkIV.ini` has one and loads); any other comment style is refused. — _because_
  the loader gives no diagnostic (005 Facts, COMMUNITY C5), so the only place such a mistake can be caught is the build.
- **D5 Salt from a local file.** The salt comes from `--salt-file`, else the `MPC_SALT` environment variable, else the
  file `~/.config/mpc-bridge/salt` (a salt file must not be accessible by others, mode 0600); exactly 36 printable ASCII
  characters; an empty `MPC_SALT` counts as unset. It is never printed, logged, written to `build/` or put in an error
  message (ADR 0005). Without a salt: an error that names the way to get one
  (`specs/005-script-signing/tools/find_salt.py`). — _because_ finding the salt needs the device (005 D2, 026 D2);
  `build` only consumes it, and so stays device-free and testable without an MPC.
- **D6 Safe to repeat.** Running `build` again overwrites `build/<name>.*`; the same inputs give byte-identical output.
  — _because_ a build is run often while iterating, and a reproducible artifact makes "did this change?" a `diff`.

**Non-goals**

- Finding or caching the salt, copying to the device, restart, removal ([026](../026-script-deploy/requirements.md)).
- A device: `build` never touches the MPC, so it is safe to run anywhere. — _because_ building needs no device once the
  salt is known.
- A watch mode, bundling several Lua files into one, a real Lua minifier, a Lua formatter.
- Verifying that the script behaves on the device (that is the manual test of whatever script is built).
- Controllers (`input=`/`output=`): the guard allows the keys but does not require a port, since the minimal script of
  005 has none.

User-visible behaviour:

```
$ mpc-bridge script build scripts/hello.lua
Built build/hello.lua (412 bytes, source 1031) and build/hello.ini
checksum <64 hex digits>
```

Errors name the file and the line (`hello.ini.in:3: scriptVersion "1.2.0" is not MAJOR.MINOR`), and exit non-zero
without writing anything to `build/`.

## Acceptance criteria

- [ ] D2: build of a fixture source + template produces `build/<name>.lua` and `.ini`; the `.ini` checksum equals
      `sha256(artifact ‖ test salt)`; source and template are unchanged (tests).
- [ ] D3: comments, blank lines, indentation and trailing whitespace are stripped, code lines are kept unchanged
      (tests).
- [ ] D4: each silent-refusal case is rejected with file, line and reason, and nothing is written to `build/` (tests).
- [ ] D5: salt from file and from `MPC_SALT`; wrong length, non-ASCII, missing, and a file with open permissions are
      errors; the test salt appears in no output, error or file outside the test's temp folder (tests).
- [ ] D6: two builds give byte-identical output; a second build overwrites (tests).
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.
