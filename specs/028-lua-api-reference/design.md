# 028 Design

## Parts

| Part                         | Does                                                                                                   |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| `scripts/lua-api/extract.py` | Program file → `docs/lua-api/api.json` (names, arguments, types) and the raw help texts (cache only)   |
| `docs/lua-api/api.json`      | Generated facts without Akai's text, in Git, so the reference can be built and tested without the file |
| `docs/lua-api/notes.json`    | By hand: description, test result and status per entry                                                 |
| `scripts/lua-api.ts`         | `api.json` + `notes.json` → `docs/lua-api/reference.md` (`npm run lua-api`)                            |
| `test/lua-api.test.ts`       | Reference up to date, no stale notes, entry format                                                     |

Python for the extraction because the emulator (`unicorn`) and the ELF reader (`pyelftools`) exist there; everything
after it in TypeScript like the rest of the repo.

## Extraction

1. The list of names a script sees comes from the community reference (names only, credited).
2. Functions of the program that refer to at least two of these names, or to a rare one, are candidates. A second pass
   adds functions that refer to pages full of the help texts found in the first one.
3. Each candidate runs in the emulator with placeholder objects. Calls out of it are skipped, except small helpers that
   only build a string. Memory is reset before each run.
4. A call that receives a fresh name, an optional list of fresh parameter names and a fresh text is a registration.
   "Fresh" means written since the previous registration, so leftovers on the stack do not count as parameters.
5. The call after it names a manager function whose type name holds the argument and return types.
6. Properties are set without such a call: there a name is followed by its text among the strings written.
7. A registering function belongs to the tables it fits best, and only if at least half of its names are in them, so a
   common name such as `Move` or `Colour` is not taken from another table. If it names a table itself, that counts.

Checks on the result: the number of argument names equals the number of C++ types for every function where both are
known, and `test/lua-api.test.ts` compares the published files with the local help texts (runs of seven words) and the
salt where those exist.

A candidate that does not run to the end keeps what it gave up to then and is counted in the tool's output.

## Tasks

- [x] Extractor without fixed addresses
- [x] `api.json` for 3.10.1.12
- [x] Generator, notes, tests
- [x] Descriptions in own words
- [x] README with the findings of 005 and 006
- [x] Spot check, check for Akai's text, remove the prototype
