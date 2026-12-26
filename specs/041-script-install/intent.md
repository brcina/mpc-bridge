# 041 Script install: intent

**Kind:** improvement

## Job story

When I want to use `mpc-mate`, I want to install a finished script on the MPC with one command, so that I need not know
how it is built.

## Why

Building and installing are two different things. Building is for developers; a user will get a finished script with a
release ([036](../036-release-versions/requirements.md)). Today `script build` sits in the CLI next to the commands for
users. `script deploy` is also the wrong name: it installs, and its counterpart is already called `script remove`.

## Afterwards

- `mpc-mate script install <file>` installs a finished script. The name `script deploy` is gone.
- Building is a command for developers in the repo (`npm run …`), no longer part of the CLI.
- All help texts name the command as it really works, with the file.

## Not included

- The release itself: which files it holds and where the user gets them ([036](../036-release-versions/requirements.md)).
- New commands for the MPC, and what a restart after installing does not notice (a follow-up of its own).
- The lost error text of the checks before a write: a different thing, stays a
  [follow-up](../../FOLLOW-UPS.md#script-checks-before-a-write-lose-the-reason-of-the-mpc) (user, 2026-12-26).

## Challenge

- **Cheaper way?** Only correct the help texts. Building then stays in the CLI, and the name stays wrong.
- **If we do nothing?** Nothing breaks. The first release would show users a command they do not need.
- **Install without a file, building by itself?** The first idea, dropped (user, 2026-12-26): it mixes the two things, and a
  user of a release has nothing to build.
- **Forgetting to build?** Only a developer can; one command for developers does both steps (041/D3).
- **Conflicts with another spec?** Changes 025/D1 (building as a command of the CLI) and the name in 026/D1. 026/D2 stays:
  the command takes a finished file.

## Worth

Small: one sitting for the build, plus one device test.
