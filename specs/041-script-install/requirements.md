# 041 Script install

**Area:** code · **Version:** v2 · **Depends on:** 035, 037 · **Design:** [design.md](design.md)

## Goal

`script install <file>` replaces `script deploy`, and building leaves the CLI. Why: [intent.md](intent.md).

## Requirements

Decisions, with reasons: [decisions.md](decisions.md).

| For whom  | Command                                                        | What it does                                                              |
| --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| User      | `mpc-mate script install <name.lua> [--no-reload] [--restart]` | What `script deploy` did, same options and behaviour                      |
| Developer | `npm run build-script`                                         | Builds `src/mpc/mpcmate.lua` into `build/` (`mpcmate.lua`, `mpcmate.ini`) |
| Developer | `npm run install-script [-- --restart]`                        | Builds, then calls `script install` with the file just built              |

- `script deploy` and `script build` are unknown commands. No alias.
- Messages, help and docs that tell how to install name `mpc-mate script install <file>`, always with the file.
- A failed build prints its reason and ends with exit code 1; `install-script` then installs nothing.

**Non-goals**

- The release and where a user gets the finished file ([036](../036-release-versions/requirements.md)).
- Changes to how the script is copied, reloaded or restarted, and to the script itself.
- Old specs and ADRs keep the old names; they are records.

## Acceptance criteria

- [ ] D1: `script install <file>` does what `script deploy <file>` did, with `--no-reload` and `--restart` (tests of 026, 035
      and 037 under the new name).
- [ ] D1, D2: `script deploy` and `script build` are refused as unknown commands (test).
- [ ] D2: `npm run build-script` writes the pair and prints the identifier; a problem ends with exit code 1 (test).
- [ ] D3: `npm run install-script` installs the version just built, and nothing when the build fails.
- [ ] D4: no message, help text or current document names `script deploy` or `script build`; messages that say how to install
      name the file (test for the messages).

## Outcome

_After the build: findings, deviations._
