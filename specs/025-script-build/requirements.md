# 025 Build and sign a Lua script

**Area:** code · **Version:** v2 · **Depends on:** 005 (a signed script loads, D4 a) · **Design:** –

## Goal

`mpc-bridge script build <source.lua>` turns a Lua source into a signed pair `build/<name>.lua` + `build/<name>.ini`
that the MPC app accepts. It is the build step every Lua path (006, 007, 008, 009) goes through, so it is its own tool.
005 proves by hand that a signed script loads; 026 copies the result to the device.

The model is the build step of the community controller projects in `../refs/mpc-controllers` (`script/build.sh`: syntax
check, sign, check the `.ini`), as a command of the existing CLI instead of a shell script, without their minify step
(D3).

## Open questions

- Q1 Where the salt lives once 026 caches it per build key (026/D2): does `build` read that cache, or stay on the plain
  salt file below? Settled when 026 is designed; until then `--salt-file` / `MPC_SALT` is enough.
- Q2 `luac` for the syntax check — **resolved (build, 2026-12-11):** optional. When `luac5.4` or `luac` is installed the
  script is checked with `luac -p`, a syntax error stops the build; without one the build goes on and warns on stderr. —
  _because_ a syntax error is otherwise found only after a restart that closes the open project, but a required compiler
  would make the build fail on machines that have none.
- Q3 Minify — **dropped (build, 2026-12-11):** a line-based minify cannot tell strings from code, and two review rounds
  found its bugs (string continuation, `[[`, line numbers). See D3.

## Requirements

_Outcome of the grill phase (user, 2026-12-11). What and why, no implementation._

**Decisions**

- **D1 A subcommand of the CLI.** `mpc-bridge script build <source.lua>`, written in TypeScript like the other commands,
  with tests under `npm test`. — _because_ the project is a TypeScript CLI; a shell script would be a foreign body, and
  026 plans `mpc-bridge script deploy` / `remove` next to it.
- **D2 Source, template, artifact.** The source is `<name>.lua`; the `.ini` template `<name>.ini.in` sits next to it
  with `checksum=PLACEHOLDER`. The build writes `<name>.lua` (a byte-for-byte copy of the source) and `<name>.ini`
  (template with the real checksum) into `build/` of the current folder, or the folder of `--out`, and leaves the source
  and the template untouched; an output folder that would overwrite the source (also through a link) is refused. The
  source must not be empty and must not start with a byte order mark; the template must be valid UTF-8 without one,
  since the build edits it as text. A syntax error from `luac` is reported with the file and line of the source. Every
  problem with an input (a file missing, a folder, unreadable) is an error with the path and exit code 1. The checksum
  is `sha256(source bytes ‖ salt)`. — _because_ the loader checks the `.lua` it actually reads (005 Facts), and a
  placeholder makes an unsigned template impossible to deploy by accident.
- **D3 No minify; the source is signed as it is.** — _because_ the benefit is unproven (a script of about 50 KB loads at
  startup; nobody measured that comments cost anything), a correct minify needs a Lua parser, and with a hand-made one
  the journal and `luac` would name lines of a file the user never wrote. Left for later: if size ever matters, measure
  first, then add an optional step with an existing tool (for example LuaSrcDiet, which is written in Lua and runs with
  `lua5.4`) in front of the signing; the toolchain does not have to be JavaScript.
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
- A watch mode, bundling several Lua files into one, minifying (D3), a Lua formatter.
- Verifying that the script behaves on the device (that is the manual test of whatever script is built).
- Controllers (`input=`/`output=`): the guard allows the keys but does not require a port, since the minimal script of
  005 has none.

User-visible behaviour:

```
$ mpc-bridge script build scripts/hello.lua
Built build/hello.lua (1031 bytes) and build/hello.ini
checksum <64 hex digits>
```

Errors name the file and the line (`hello.ini.in:3: scriptVersion "1.2.0" is not MAJOR.MINOR`), and exit non-zero
without writing anything to `build/`.

## Acceptance criteria

- [x] D2: build of a fixture source + template produces `build/<name>.lua`, a byte-for-byte copy of the source, and
      `.ini`; the `.ini` checksum equals `sha256(source ‖ test salt)`; source and template are unchanged; an empty
      source and a source with a BOM are refused (tests).
- [x] D2: a syntax error from `luac` names the source file and its line (tests with a fake compiler, and by hand with
      the real one).
- [x] D3: comments, blank lines and indentation of the source are still in the artifact (tests).
- [x] D4: each silent-refusal case is rejected with file, line and reason, and nothing is written to `build/` (tests).
- [x] D5: salt from file and from `MPC_SALT`; wrong length, non-ASCII, missing, and a file with open permissions are
      errors; the test salt appears in no output, error or file outside the test's temp folder (tests).
- [x] D6: two builds give byte-identical output; a second build overwrites (tests).
- [x] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Outcome

`mpc-bridge script build <source.lua> [--out folder] [--salt-file file]` signs a Lua device script without a device. It
checks the `.ini` template against the silent refusals of the loader, checks the syntax with `luac` when one is
installed, signs `sha256(source ‖ salt)` and writes `build/<name>.lua` (a byte-for-byte copy) and `build/<name>.ini`.
Its checksum equals the one of the community `sign_script.py` for the same file, and a signed hello world of an earlier
version of this command loaded on the Live III (spec 005, D4 a).

**Reviews:** the first Sonnet review found 16 (13 fixed, 1 partly, 2 noise); the short review of its fixes found 9 (6
fixed, 1 documented, 2 dropped), among them a BOM fix that did not work in the build and wrong line numbers for an
unclosed block. A review comment of the user (is this not what tools are for?) led to removing the minify.

**Deviations from the first draft of this spec,** written back above: the output folder is `build/` of the current
folder (not next to the source); a `;` comment line is allowed in the `.ini` (Akai's own file has one); Q2 and Q3 were
settled while building (`luac` optional, then minify dropped); D3 reversed from "minify like the community build" to
"sign the source as it is".

**Not done:** a test of the default `build/` folder (needs a `chdir`); a half-written pair if the second write fails
(tolerable, every check runs first). The unminified artifact has not been loaded on the device yet (005 will do that).
Follow-up for later: minify with an existing tool, only if measuring shows it matters (D3).
