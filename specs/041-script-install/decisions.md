# 041 Script install: decisions

One entry per decision, numbered D1, D2, … and never renumbered: other files refer to them (`041/D1`). Newest at the
bottom.

## D1 Installing and building are separate, and only installing is in the CLI

- **Decided:** `script deploy` becomes `script install <file>` and takes a finished script. Building becomes a command for
  developers outside the CLI (user, 2026-12-26).
- **Instead of:** a `script deploy` without a file that builds by itself.
- **Because:** a user of a later release builds nothing; the two are different things for different people.
- **Consequence:** changes 025/D1 and the name in 026/D1.

## D2 Building is `npm run build-script`, for our script only

- **Decided:** no arguments; the source is `src/mpc/mpcmate.lua`, the result is in `build/`.
- **Instead of:** a command that builds any script into any folder, as `script build` did.
- **Because:** there is one script. A trial script needs no build since 037, its two files are copied as they are.

## D3 `npm run install-script` builds and installs

- **Decided:** a shortcut for developers that calls the two steps one after the other (user, 2026-12-26).
- **Because:** otherwise a forgotten build installs the old version without a warning. Each step still works alone.

## D4 No alias for the old names

- **Decided:** `script deploy` and `script build` are gone, and every text names the new command with its file.
- **Because:** there is no release yet, so nobody relies on the old names.
