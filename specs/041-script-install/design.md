# 041 Design

How [requirements.md](requirements.md) is built. One part, one review.

## Modules

- `src/install.ts` (was `src/deploy.ts`): `deployScript` becomes `installAndReload`; the rest keeps its names. Behaviour as before.
- `src/script.ts` keeps what installing needs: `checkIni`, `readUtf8`, `readable`, `ScriptError`.
- `tools/script/build.ts`: `buildScript` with the syntax check, moved out of `src/`, as it is not part of the tool for users.
- `tools/build-script.ts`: the command; prints result and warnings, or the reason and exit code 1.
- `package.json`: `build-script`, and `install-script` as `npm run build-script && node src/cli.ts script install
build/mpcmate.lua`; npm appends further options at the end.
- `src/cli.ts`: `script install`, no `script build`. The dependency `syntaxCheck` goes away.
- `src/messages.ts`, `src/install.ts`: the texts.

## Errors

As before. `&&` stops `install-script` after a failed build.

## Testing

- `test/install.test.ts` (was `deploy.test.ts`) and `test/script.test.ts`: the existing tests under the new names; the CLI
  tests of `script build` go away or test `buildScript`.
- New: the old commands are unknown; `tools/build-script.ts` runs and builds; every message that names the command
  names the file.

## Tasks

- [ ] Move the build to `tools/`, add the npm commands
- [ ] Rename `deploy` to `install` in code, tests and messages
- [ ] Docs: README, `script.md`, `usage.md`, `setup.md`, `architecture.md`, `development.md`, `lua-api/README.md`
- [ ] Remove the follow-up "Test of the default build folder" (settled by the new test), adjust the one about `--restart`
