# 030 Own list of Lua names, as an exchangeable input of the extraction

**Area:** both · **Version:** later, no date · **Depends on:** 028; the dump script of
[006](../006-probe-exporter-save/requirements.md)

## Goal

After a firmware update the Lua API reference can be renewed without waiting for anybody. Today `extract.py` (028) starts
from a list of names that the community made on 3.10.1.8, and it reads that list straight from the Markdown page of
`open-mpc/mpc-controllers`. Names that are new in a firmware are easily missed, and a change of that page breaks the
tool. Afterwards the list is a file in a format of our own, and where it comes from does not matter: the community, or a
script of ours that asks the MPC. Asked for by the user in the review of 028 (2026-12-12).

## Facts

- The list is what a script sees: table names with their functions and properties. `extract.py` uses it twice: to find
  the places in the program where functions are registered, and to assign what it finds to tables.
- The community list comes from a dump by `fuzboxz` ([LUA-API-DUMP.md](https://github.com/fuzboxz/mpc-launchpad-pro-mk3/blob/main/docs/LUA-API-DUMP.md)):
  a script walks through `mpc` and its own device table and prints every key with its type, four levels deep. A tool of
  `open-mpc/mpc-controllers` turns it into the page that `extract.py` reads.
- 006 has a script that does the same ([`tools/dump/probe.lua`](../006-probe-exporter-save/tools/dump/probe.lua)). It ran on
  3.10.1.12 on 2026-12-11, six levels deep, calls no function and needs no open project. Its output is lost, because
  the journal does not survive a reboot; only a summary is in 006.
- A dump costs the user a restart of the app to load the script, and another one to get rid of it.

## Open questions

- Format of the file: JSON with firmware, device, date, source and the tables is the obvious choice. Does it belong in
  `docs/lua-api/` (published, names only) next to `api.json`?
- Does a dump give the same on every device and in every state? Lists such as `normalTracks[i]` are collapsed to one
  entry; which keys depend on the open project, the model or an attached controller?
- Buttons: the community page groups the tables with the same functions as `<button>`. Do it when reading the dump, or
  list each button?
- The device table has the name of the script (`probe`), the reference calls it `dev`. Functions that only the script
  itself defines must not end up in the list.
- One list, or two merged? A name that only one of them has is either new, gone, or an error of a dump. Simplest: one
  list per run, and the tool prints the difference to the list used before.
- How does the output get from the MPC to the laptop without losing lines: the journal, read right away, as in 006?

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding. Two steps, the first is useful without the second._

- [ ] **Step 1, no device: the list becomes a file.** `extract.py` takes `names.json` instead of the Markdown page. A
      small converter makes that file from the community page; what knows the page moves out of `extract.py`. Check: the
      same `api.json` comes out as before.
- [ ] **Step 2, device: our own dump.** The script of 006, a command or note on how to run it and save the journal, and a
      second converter from its output to `names.json`. Check: compare it with the community list, every difference
      explained.
- [ ] After that a firmware update is: dump, convert, extract, `npm run lua-api`. The README of 028 says so.
- [ ] Do step 2 the next time a script is installed anyway (006 or 007), or with the next firmware, not on its own.

**Non-goals**

- Calling functions to find out what they do (006).
- Offering our list to the community; that is 028/D6 and needs the user's approval.

## Note (moved from the roadmap, 2026-12-20)

Probably obsolete: the official SDK lists the names of 3.11. Earlier idea (2026-12-12): `extract.py` (028) reads a names
file instead of the community page, and a script of ours can make that file on the MPC; worth it with the next firmware.
