# 008 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-20

## Modules

| File                              | Responsibility                                                                                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script/mpcbridge.lua`            | Two new commands, `write` and `takeback`, and the record of the last write (D9, D15, D17); protocol 3                                                                                                                         |
| `src/slots.ts` (new)              | Reads the raw clip matrix of a copy (`sharedClipMatrixData`, also empty clips; `Project.scenes` leaves them out): which slot of which track is occupied, number of scenes, free scenes (D4, D18)                              |
| `src/write.ts` (new)              | The request (types, validation of notes, beats to pulses), the plan, and the flow: copy, check, send, answer (D9, D20)                                                                                                        |
| `src/channel.ts`                  | `channelScript` takes any command text; new `sendWrite` and `sendTakeBack`; parses the answer line                                                                                                                            |
| `src/source.ts`                   | `resolveSource` gets an option `maxAgeSeconds` (here 0): a fresh copy for writing, not the one of 007/D5 (D18); the memo of `loadCurrentProject` is not used                                                                  |
| `src/render.ts`                   | The overview gets a block `Tracks:`, one line per track: name, what is loaded (`trackDescription`, plus the program name of a keygroup), `drum machine` marked (D22); generated docs and the instructions of the tools follow |
| `src/messages.ts`                 | Texts of the refusals, for the CLI and for the assistant                                                                                                                                                                      |
| `src/mcp.ts`                      | Tools `write_clip` and `take_back_clip`, not read-only; new instructions (D16)                                                                                                                                                |
| `src/cli.ts`                      | `write` and `take-back` (flags below); both refuse in the read-only mode (D16)                                                                                                                                                |
| `specs/008-write-notes/tools/`    | The trial script of the device checks stays as it is; the build starts from it                                                                                                                                                |
| `docs/adr/`, `docs/`, `README.md` | ADR 0004 (accepted), a new ADR for writing through the script, the generated tool docs, the README                                                                                                                            |

## Interfaces and data

### What the assistant sends

`write_clip` and `mpc-bridge write` take the same data:

| Field    | Meaning                                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `track`  | Exact name of the track as the overview shows it (D18)                                                                                                        |
| `scene`  | Number as the MPC shows it, from 1 (D18)                                                                                                                      |
| `bars`   | 1 to 16; absent with `copyOf` (D11, D19)                                                                                                                      |
| `name`   | Name of the clip; optional (D14)                                                                                                                              |
| `copyOf` | `{ track, scene }` of the clip to copy; optional (D19)                                                                                                        |
| `notes`  | List of `{ note, start, length, velocity }`: note 0 to 127, start and length in quarter notes (numbers, fractions allowed, e.g. 0.5), velocity 1 to 127 (D10) |

CLI: `mpc-bridge write <notes.json> --track <name> --scene <n> [--bars <n>] [--name <text>] [--copy-of <track>:<scene>]`
(notes from a file, or `-` for stdin) and `mpc-bridge take-back`. `--bars` and `--copy-of` exclude each other, one of
them is needed.

The CLI takes the notes as a JSON file (`mpc-bridge write notes.json --track Lead --scene 2 --bars 2`) or from stdin. The
notes are the only thing that does not fit on a command line.

### The tool turns it into a plan (`write.ts`)

Order of the checks, the first failure ends it; every refusal names its reason (messages in `messages.ts`):

1. `readOnly` in the configuration: refused, with the reason of 007/D14.
2. The notes (D20): number range, start inside the clip, end not beyond the clip, at least one note. Pulses are
   `Math.round(quarters * 960)`; velocity is `velocity / 127` for the script. A copy has no length of its own known to
   the tool before the copy is read: its length comes from the matrix in step 4, so the end check runs after it.
3. A fresh copy (`resolveSource` with `maxAgeSeconds: 0`, D18). No copy: the reasons of 007/D6, "nothing written".
4. `slots.ts` on the copy:
   - track by exact name among the musical tracks: none, `track unknown`; two, `track name ambiguous`; column is the
     index of the track in the file (checked on the device: column 3 was the fourth track, "Lead");
   - scene `1 .. number of scenes in the file`; else `scene unknown`; scene 0 and beyond: refused (D18);
   - slot occupied (`sharedClipMatrixData[scene - 1].clips` has the track name): `slot occupied`, with the free scenes
     of that track (D4) and, if the record of the script says so, that it is our last write (D21, from the answer of an
     earlier call; see Open points);
   - a plugin track that is no drum machine (`kind === "plugin"` and not `isDrumTrack`, which also catches the
     DrumSynth plugins), else `track type not tried` (D12);
   - time signature 4/4: the current sequence has one entry in `Sequence.timeSignatures` with 4 beats of 960, else
     `time signature unknown` (D11); the clip's own signature is not readable, an open question of the spec;
   - for `copyOf`: the same lookup for the source, which must exist, be on a plugin track and hold a clip; the length of
     the copy is the length of the original clip (`endPulses`), and with it the end check of step 2 runs (D19).
5. The command text is written (below) and sent with `sendWrite`.

### Command and answer

The command file is a Lua table, read by the script with an empty environment as before, so it is data only:

```lua
return { id = "…", cmd = "write", protocol = 3,
  column = 3, row = 2, track = "Lead", pulses = 7680, name = "Lead idea",
  from = { column = 3, row = 1 },            -- only for a copy
  notes = { { 60, 0, 0.25, 240 }, … } }      -- note, start, velocity 0..1, length; pulses
```

The shell script of `channel.ts` puts the whole command text into the file through `shellQuote`, not between fixed
single quotes as the short commands of 007 do, so an apostrophe in a name is harmless. Strings are written as Lua literals with `\`, `"` and every character below 32 or above 126 escaped as `\ddd`; names
are limited to 64 printable characters (tool side, `name too long` or `name not allowed`). Notes are positional, to keep
the file small (a part of 200 notes is about 6 KB).

The script answers in the journal like today, one line, words and `key=value` pairs without spaces in values:

| Answer                                                                                      | Meaning                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `written slot=3,2 notes=12 events=12 selection=restored name=set steps=16-30`               | done; `events` is `GetSize()` of the clip (the file may show one more, see the open question of the requirements); `selection=restored` or `moved`, `name=set`, `failed` or `none`, steps before and after |
| `refused playing`, `recording`, `dialog`                                                    | the checks of 007 (D8)                                                                                                                                                                                     |
| `refused outdated`                                                                          | protocol differs, as today                                                                                                                                                                                 |
| `refused occupied` (also `occupied ours=yes`) / `source-missing` / `track-changed` / `rows` | the slot, the source, the name of the track in that column, or the row do not fit (D9, D18); `ours=yes`: the slot is the one of the last write (D21)                                                       |
| `refused failed rolled-back` / `refused failed not-rolled-back`                             | something went wrong after the clip was made (D17)                                                                                                                                                         |
| `taken-back slot=3,2` / `refused nothing-to-take-back` / `history-changed` / `not-found`    | `take back` (D15)                                                                                                                                                                                          |

`channel.ts` keeps its map of reasons; the new ones are added to it and to `messages.ts`. A word the tool does not know
is `script is outdated`, as for an unknown command today.

### The script (`script/mpcbridge.lua`)

`write(request)`, in this order, every call to the API through `pcall` (`pulses` is a whole number from 3840 to 61440 and
only given without `from`; the length of a copy is the one of its source):

1. `busy()` (exists). Any reason: `refused <reason>`.
2. Request valid: integers, `pulses` between 3840 and 61440, at most `MAX_NOTES` notes (set after measuring, see Open
   points), every note with the types of the table, and with `from` a `from.track` that is a string. Else
   `refused invalid` (the tool has checked all this; it means a script and tool that disagree; nothing was changed, so
   this is no `failed`).
3. The column holds the track named: `clipMatrix.GetTrackName(column)` equals `track`; the row is from 1 and below
   `GetRows()`. Else `refused track-changed` or `rows`. **Whether `GetTrackName` counts columns from 0 is not measured**:
   the first task of the build measures it.
4. Target empty: `HasClip(column, row) == false`, else `refused occupied`; `ours=yes` only if the slot is the one of the
   record **and** `CanRedo()` is false and `NumCommands()` equals the record's `after` (the check of `takeback`, without
   the notes). With `from`: `HasClip` of the source is true, else `refused source-missing`, and `GetTrackName` of its
   column equals `from.track`, else `refused track-changed`.
5. Remember: the selection (`GetSelectedClipColumn/Row`), `NumCommands()` as `before` and whether `CanRedo()` is true.
   If the list cannot be read: `refused invalid`.
6. Make the clip: without `from`, `SelectClip` on the target, `CreateClip`, then `SetClipEnd` and `SetClipLoopEnd` with
   `pulses`; with `from`, `CopyClip`, then `SelectClip` on the target. **Right after the first step** (`CreateClip` or
   `CopyClip`, one step each) `before` is corrected if `CanRedo()` was true at step 5: the list counts undone steps too
   and a new step cuts them off, so the position before the write is `NumCommands() - 1`; the correction is taken only
   if `CanRedo()` is false now, else the write is rolled back. Without a pending Redo `before` stays as measured.
7. Notes: `selectedClip.events.CreateNoteEvent(note, start, velocity, length, 100)` for each; a result that is not a
   string is a failure.
8. Name: `SetClipName(column, row, name)` in its own `pcall`; failure sets `name=failed` and goes on.
9. A failure in 6 or 7 (the clip, the length or a note) is rolled back: `UndoToIndex(before)`; if `HasClip` is still true,
   `DeleteClip`; restore the selection; answer `refused failed rolled-back` or `not-rolled-back`. A failure of the name
   in 8 is no failure: the clip stays and the answer says `name=failed`.
10. Record `{ column, row, before, after = NumCommands(), events = GetSize() }`, replacing the old one.
11. Put the selection back: `SelectClip(old column, old row)`, also row 0; compare with `GetSelectedClip…` and say
    `restored` or `moved`.

Any error that nobody foresaw is caught around the whole command: a write then answers `refused failed not-rolled-back`,
a take back `refused failed`.

`takeback()`: `busy()`; no record: `refused nothing-to-take-back`; `CanRedo()` is true or `NumCommands()` differs from
`after`: `refused history-changed`; `HasClip` of the slot is false or `GetSize()` there differs from `events` (needs
`SelectClip` on the slot first): `refused history-changed`; else `UndoToIndex(before)`, clear the record, put the
selection back as it was before the call. Answer `taken-back` only if `HasClip` of the slot is now false, else
`refused failed`.

The whole of `write` runs in one timer tick; the answer is printed at the end. The tool waits `saveSeconds` (60 s) for it
like for a copy (D17); `takeSeconds` (10 s) is how long the script has to take the command.

### The tools

| Tool             | Annotations                                                   | Purpose                                                                                            |
| ---------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `write_clip`     | `readOnlyHint: false`, `destructiveHint: false`, closed world | The data above; the description asks the assistant to ask the user first and names what is changed |
| `take_back_clip` | `readOnlyHint: false`, `destructiveHint: true`                | No parameters; says it takes back the last write only                                              |

`destructiveHint` is true for the second because it removes a clip. The instructions in `INSTRUCTIONS` lose "the user
enters them by hand" and "cannot write clips"; they say that writing is possible after the user agrees and that in the
read-only mode it is not (D16). The result of a tool is the plain sentence of `messages.ts`; a refusal is an error
result (`isError`), as the missing copy is today.

## Errors

- Failures before anything is sent (readOnly, for `write` and `take-back` alike, invalid notes, unknown track and so on): `FetchFailure`-like error with a
  new kind `refused` carrying the reason and the free scenes; no SSH call after the copy.
- A connection that breaks while the command is out (ssh says broken pipe, disconnect, reset) is `late`: the command may
  have reached the script. Before giving up on a command that was not taken, the shell script removes the command file,
  waits two seconds and looks once more for `taken`, so that a command does not run after "nothing was changed".
- Failures of the channel (offline, host key, script missing, no answer) use the existing kinds and texts; the copy
  that was taken for a refused write is deleted on the MPC as always (the shell script removes it).
- A line that is not understood is `script is outdated`. A timeout while the script was taken: `script does not answer`; a
  timeout after it took the command (the shell script says `TIMEOUT`) gets a text of its own for writing: the clip may
  have been written after all, look at the matrix before asking again; D21 helps with the repeat. Not the "saving
  failed" of the copy.
- **One retry when the matrix changed under the command.** The script answers `occupied`, `source-missing`,
  `track-changed` or `rows` only when the copy, taken seconds before, no longer fits. Then the tool goes back to step 3
  once: a fresh copy, the whole plan again, and sends again if the plan still says yes (a track that moved or was
  renamed is found at its new place; rows that came are there). If the plan now says no, the refusal of the plan is the
  answer, with the free scenes as they are now; **an occupied slot is still sent** so that the script can say
  `ours=yes` (D21), and the answer lists the free scenes without the one asked for. A second script refusal of these four ends it as it is. No other reason
  is retried: playing, recording and a dialog need the user, and `failed` may have written something. Never a retry
  that picks another slot (D4).
- Apart from that, writing is never repeated by the tool on its own.

## Testing

- `test/slots.test.ts`: occupied slots including empty clips, free scenes, number of scenes, duplicate track names,
  a DrumSynth plugin track, another time signature.
- `test/write.test.ts`: notes (every refusal of D20, rounding, 320 for a triplet eighth), the plan against the
  fixtures in `test/fixtures/` (track unknown or ambiguous, scene 0, beyond the matrix, occupied slot with free scenes,
  not a plugin track, another time signature, copy source missing), Lua text (escaping of names with quotes, backslash,
  newline, umlauts, an apostrophe through the shell script; a note list round-trips through `load` in an empty
  environment), the default name "<original> copy" and the answer `name=failed` (D14), a timeout after the script took
  the command (D17: the text of its own).
- `test/channel.test.ts`: the answer lines of the table, unknown words, timeout, with the fake SSH runner of the tests
  we have.
- `test/write.test.ts` also: the retry (a script that refuses `track-changed` once and then writes; one that refuses twice;
  one that refuses `occupied` and a second copy that shows the slot taken, so the plan refuses with the new free scenes;
  `playing` and `failed` are never retried: one call to the script only).
- `test/lua/mpcbridge_test.lua`: the script against a made-up MPC with a clip matrix, selection and history that behave
  like the device checks: `write` happy path (order of calls, selection put back, `steps`), every refusal of the table,
  failure in the middle with rollback, `takeback` (after write; after `CanRedo`; after another step; after restart =
  no record; the clip changed), busy states, outdated protocol, the data file calls nothing.
- `test/mcp.test.ts`: both tools exist, `readOnlyHint` false, the instructions say the new things and no longer the
  old ones; the read-only mode refuses; `docs.test.ts` stays green after `npm run docs`.
- Not tested by `npm test`: everything that needs the MPC itself. That is the manual test.

## Open points for the build

- **Measure `GetTrackName`** (0 or 1 based column) and `GetRows()` (9 in the project of the checks, 8 scenes plus the
  arrangement row) on the device in the first task, with a probe from `tools/probe`.
- **`MAX_NOTES` and the time of a write:** measure 16, 64, 200 notes; set the limit with a margin and say it in the
  tool description.
- **D21 is answered by the script:** it says `refused occupied ours=yes` when the slot is the one of its record; the
  tool words it (the record is lost with a restart of the app, then the plain refusal comes).
- **`SetClipName`** is untried (requirements, open questions): the first task includes one device trial, otherwise the
  manual test finds it.

## Tasks

- [ ] Measure with a probe on the device: `GetTrackName` base, `GetRows`, `SetClipName`, a write of 16/64/200 notes
- [ ] `script/mpcbridge.lua`: protocol 3, `write`, `takeback`, record; `.ini` version; test against the made-up MPC
- [ ] `src/slots.ts` and `src/write.ts`: request, validation, plan, Lua text; tests
- [ ] `src/channel.ts`: generalised script, `sendWrite`, `sendTakeBack`, answers; tests
- [ ] `src/source.ts`, `src/current.ts`: fresh copy for writing
- [ ] `src/messages.ts`, `src/errors.ts`: the reasons and texts
- [ ] `src/mcp.ts`: both tools, annotations, instructions; tests; `npm run docs`
- [ ] `src/cli.ts`: `write`, `take-back`; tests
- [ ] `src/render.ts`: the overview lists all tracks with what is loaded (D22); tests; `npm run docs`
- [ ] ADR "The tool writes to the MPC through the script" (what ADR 0001 says about SSH that only reads), README
      ("The script on the MPC": protocol 3, reinstall), glossary entries if the repo has them
- [ ] Manual test on the device ([manual-test.md](manual-test.md)); Outcome in the requirements; ROADMAP
