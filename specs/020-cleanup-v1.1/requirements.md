# 020 Cleanup v1.1

**Area:** code · **Version:** v1.1 · **Depends on:** 003, 004, 012 · **Design:** – (small fixes, no design needed)

## Goal

Six small fixes from the [Follow-ups](../../ROADMAP.md#follow-ups) (group A), all without the device. Most of them
replace a wrong statement with a correct one: a message that names the wrong cause or an exit code with the wrong
meaning misleads both the user and the assistant without anyone noticing.

## Open questions

None (settled with the user, 2026-12-11).

## Requirements

**Facts**

- `parsePadPerform` returns nothing both for Chromatic and for a missing block; the render then says "no key set in
  Pad Perform" in both cases.
- `resolveTrack` takes a number as an index into all tracks, buses and outputs included; a view then finds no notes on
  that track and prints "No notes in this range.".
- `chooseByName` lists every project as similar to an empty name. The MCP tools take no project name, so only the CLI
  is affected.
- ssh prints "REMOTE HOST IDENTIFICATION HAS CHANGED" and "Host key verification failed" for a changed key; the second
  line alone means an unknown key. Today both get the hint "connect once by hand".
- `runCli` catches only its own errors; anything else ends in a Node stack trace with exit 1, which means "not found".
  `loadSourceProject` turns every error, also a read error, into `invalidFile` (exit 4). `decodeXmlEntities` throws
  on a character reference that is no code point (`String.fromCodePoint`).
- A local path through a file (`notes.txt/x.xpj`) is already "File not found" (exit 1): `statSync` with
  `throwIfNoEntry: false` treats ENOTDIR like a missing file (checked 2026-12-11, Node 24).
- The discovery script prints a `MOUNT` line for every folder under `/media`, mounted or not; `driveInfo` numbers
  unlabelled drives by their position among all of them. `/proc/mounts` writes a space in a path as `\040`, so the
  script never matches such a mount point and finds no label.
- Found in the build: `awk -v m="$d"` reads backslash escapes in the path, so a path with a backslash never
  matched either; the path now goes in through the environment (`ENVIRON`). Checked with the MPC's BusyBox awk
  (2026-12-11, read-only, script over stdin).

**Decisions**

- **D1** Pad Perform block missing (or without `baseNote` or `scaleType`): the key part reads
  `key unknown: Pad Perform settings missing in the file`. Chromatic still reads `no key set in Pad Perform`. The
  rest of the song is read as before. Changes 012/D11. — _because_ the block is in all 8 known files, so its absence
  points to a format change, not to "no key".
- **D2** A track number that belongs to a bus or an output is "not found" with the track list, like an unknown name
  (exit 1 in the CLI). — _because_ only musical tracks have notes; the number list shown to the user contains only them.
- **D3** An empty or blank project argument in the CLI (`overview ""`, `fetch ""`, …) is a usage error, exit 2:
  `Project name is empty.` — _because_ it is almost always an empty variable in a script; treating it as "the open
  project" would hide that.
- **D4** A changed host key gets its own message, exit 3. CLI:
  `The host key of <host> has changed.` / `If the MPC was reflashed: ssh-keygen -R <host>, then connect once by hand:
ssh <user@host>` / `Otherwise do not connect: another device may pose as the MPC.` The MCP variant says the same in
  one sentence and addresses the user. — _because_ a changed key can also mean another device posing as the MPC;
  recommending `ssh-keygen -R` without the condition would undo the protection the check gives.
- **D5** New exit code 5, "local error": a file or folder on this computer cannot be read or written (cache not
  writable or full, local `.xpj` not readable). One line with the path and the system's reason,
  no stack trace. Any other unexpected error also exits 5 with one line `Unexpected error: <message>`. A local `.xpj`
  that cannot be read is no longer exit 4 (4 stays "invalid `.xpj`"). The README lists code 5 (the help lists no exit codes). — _because_ exit 1
  and 4 have a meaning a script may rely on.
- **D6** A character reference in `CurrentProject` that is no valid code point stays as written. The path then matches
  no file and the existing message "Open project … not found on the drives" follows. — _because_ the file is the
  device's, the tool only has to not crash.
- **D7** Drives: the script lists only folders under `/media` that are mount points, and searches projects only on
  them (a plain folder under `/media` would otherwise show its projects as internal and could hide an internal project
  of the same name; found in the code review); unlabelled drives are numbered
  among the unlabelled ones only ("drive 1", "drive 2" …, sorted by mount path). Octal escapes in `/proc/mounts`
  (`\040` space, `\011` tab, `\012` newline, `\134` backslash) are decoded before matching. The cache key of a drive
  does not change (003/D17). — _because_ the only unlabelled drive should be "drive 1", and a label is the better name.

**Non-goals**

- A test with two real external drives (stays under observation in the roadmap).
- Changing the MCP tools: they read only the open project and already answer unexpected errors in one line.

## Acceptance criteria

- [x] D1: a file without `padPerformSettings` shows `key unknown: Pad Perform settings missing in the file`;
      Chromatic shows `no key set in Pad Perform` (test).
- [x] D2: `track`/`sequence --track` and `get_sequence` with the number of a bus or output say "not found" with the
      track list (test).
- [x] D3: `overview ""` and `fetch " "` exit 2 with `Project name is empty.` (test).
- [x] D4: ssh output with "REMOTE HOST IDENTIFICATION HAS CHANGED" gives the changed-key message, exit 3; an unknown
      key keeps its message (test).
- [x] D5: unwritable cache and unreadable local file exit 5 with one line; a path through a file is "File not found"
      (exit 1); any other thrown
      error exits 5 with `Unexpected error: …` (test). README lists exit 5.
- [x] D6: a bad character reference in `CurrentProject` gives "Open project … not found" instead of a crash (test).
- [x] D7: the discovery script, run locally on fake folders, skips a folder that is no mount point and finds the label
      of a mount path with a space; the only unlabelled drive is "drive 1" (test).
- [x] Manual test in `manual-test.md` passed.

## Outcome

- A local path through a file was already "File not found" (exit 1); D5 covers only unreadable or unwritable files.
- Found in the build: `awk -v` read backslashes in a mount path as escapes; the path now goes in through `ENVIRON`.
- AI review: projects in a plain folder under `/media` were listed as internal and could hide an internal project of
  the same name; projects are now searched only on mount points (D7). Deferred: the `ssh-keygen -R` hint with an SSH
  alias or a port other than 22 (Follow-up).
