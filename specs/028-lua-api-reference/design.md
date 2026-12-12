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
2. Functions of the program that refer to at least two of these names, or to a page next to them, are candidates.
3. Each candidate runs in the emulator with placeholder objects. Calls out of it are skipped, except small helpers that
   only build a string. Memory is reset before each run.
4. A call that receives a fresh name, an optional list of fresh parameter names and a fresh text is a registration.
   "Fresh" means written since the previous registration, so leftovers on the stack do not count as parameters.
5. The call after it names a manager function whose type name holds the argument and return types.
6. A call with a table name and its text tells which table the function registers.
7. Properties are set without such a call: there a name is followed by its text among the strings written.

A candidate that does not run to the end keeps what it gave up to then and is counted in the tool's output.

## Tasks

- [ ] Extractor without fixed addresses
- [ ] `api.json` for 3.10.1.12
- [ ] Generator, notes, tests
- [ ] Descriptions in own words
- [ ] README with the findings of 005 and 006
- [ ] Spot check, check for Akai's text, remove the prototype
