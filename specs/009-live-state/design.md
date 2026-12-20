# 009 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-20

## Modules

- `src/mpc/mpcmate.lua`: a function `read_state()` and the command `state`. Any command may carry `state = true`; the
  script then reads the state **before** it runs the command and logs it as a second journal line. No new protocol number
  (an old script ignores the field and answers a `state` command with `refused outdated`).
- `src/channel.ts`: `sendState` (the command `state` alone) and the tail of the shell script that fetches the `state` line
  of the same id from the journal; `parseState`, the decoding of values, `CurrentState` as a type.
- `src/state.ts` (new): `readCurrentState(deps)` (reads the state alone), `describeState(state, copyAge?)` (plain words for the
  tool, the CLI and the overview line), the rule for the sequence (D5) in one place.
- `src/source.ts`: when it takes a copy (`takeCopy`) it asks for the state in the same call; a refused copy keeps the
  state it got (D7). A copy that is young enough is reused, then the state is asked alone.
- `src/views.ts` and `src/errors.ts`/`src/messages.ts`: the overview puts the line first; the words for "no state" next
  to the other reasons.
- `src/mcp.ts`, `src/cli.ts`: tool `get_current_state`, command `mpc-mate state`; instructions say when to call it.

## Interfaces and data

**Command** `{ id, cmd = "state", protocol = 3 }`, or any command with `state = true`. No guard (D3): `busy()` is not
called.

**Answer** in the journal (`journalctl -u acvs`): the usual line `[mpc-mate] answer <id> state` (or the answer of the
other command), and for a request for state a line of the same id before it is answered:

```
[mpc-mate] state <id> clip=4,3 hasclip=yes clipname=Lead%202 track=4 trackname=Lead%202 tracktype=Plugin preset=Confused%20Chord mode=Clip%20Matrix popup=No%20Popup playing=no record=0 tempo=130.0 started=2,3,Bass;5,3,Pad
```

- Values are pairs `key=value` without spaces. Text (names, mode, popup, preset) is percent-encoded byte by byte except
  `A-Z a-z 0-9 - _ . ~`, so a name with a space, quote, semicolon or line break cannot break the line or look like
  another answer; the tool finds the line by the id.
- A value the script could not read is `?` (a name can never be `?`: it would be `%3F`). An empty name is `clipname=`.
- `clip` is `column,row` as the MPC counts (column from 0, row from 1, row 0 is the arrangement); the tool turns it into
  the words of [008](../008-write-notes/requirements.md) (D18). `started` is a list of `column,row,name of the track`, empty for none,
  from `ClipIsPlaying` over the rows and columns of the matrix; a single reading can miss a clip (facts in the
  requirements).
- `record` is 0, 1 or 2 like `RecordState`; `playing` is `Playing`; `tempo` is `project.BPM` (Q1 of the requirements).
- `track`, `trackname`, `tracktype` and `preset` are `Index`, `Name`, `Type` and `PluginPresetName` of
  `mpc.tracks.currentTrack` (read by the probe). `track` and the column of `clip` are reported apart; the tool says so
  when they differ.
- Master and sub tracks: when `tracktype` is `Output`, `Send` or `Submix` (the types the official scripts of the SDK test
  the master tracks for), `clip`, `hasclip` and `clipname` are `?`. Every other type is a track of the matrix (T4).
- `started` covers the columns `0` to `SizeNormalTracks() - 1` and the rows `1` to `GetRows() - 1`. A matrix of more than 2048 slots is
  not asked (`?`): the reading runs in the thread that draws the screen, and 256 slots took about 10 ms.
- The script does not read the position of the playhead, Q-Links, mixer, pad or pad bank, and not the sequence.

**Time.** The shell part takes the state line from the journal with its stamp (`journalctl -o short-unix`), so "answered
at …" is the moment of the reading also when a save followed it (the script has no clock). The copy keeps its own time.

**Tool side.** `CurrentState` is `{ at, clip?, clipName?, track?, trackType?, preset?, mode?, popup?, playing?, record?,
tempo?, started }`; a missing field was `?`. `describeState` says in words, for example: "In front of you (answered 21:04:12):
clip Lead 2 in scene 3 of track Lead 2, MPC stands, screen Clip Matrix, project tempo 130, no clip started." It names
what is unknown ("record state not readable"). While it plays, one more sentence: "The sequence is not known while the
MPC plays; ask the user to stop." (D5). With a copy: its time next to it, and the rule that the live line wins.

**Overview (D4, D6, D7).** The overview rests on the copy (as today). The line comes first. If the copy is refused, the
text is the refusal plus the line. Without the script (read-only mode) no line, the hint first. When the script is old,
the line is left out and the answer says "current state not available: script is outdated" in one short sentence.

**Time budget (D6).** The state travels with the copy command, so it costs one journal line and about 12 ms in the same
tick. A young copy is reused: then `state` alone costs one round of the channel (1 to 2 s). If it takes longer than 3 s,
the call is cut off (the channel cleans up as for a lost connection); the line is left out and says so. Measured in the hand test (T5).

## Errors

- An answer to a command without the `state` line that was asked for means an old script (`script is outdated`).
- No answer, a script that is not installed or old, a `state` line that is missing: the line is left out with the
  reason in the same words as for a copy (`script not installed`, `script does not answer`, `script is outdated`).
- A line with an unknown key is ignored, a line with a key twice or a value that does not decode makes that field `?`.
- `state` never fails the overview: every error of it is caught in `source.ts`/`views.ts` and becomes the note.
- In the script every read goes through `read()` (a failing read gives `?`), and the whole function as well; if that
  fails, the line is `state <id> failed`, and the tool names that as its own reason, not as an old script.

## Testing

- `test/lua/mpcmate_test.lua`: a fake `mpc` for `state` with a clip, an empty slot, row 0, playing, recording, dialog
  open, a failing read, a name with space, quote, semicolon and line break, a master track, a command with
  `state = true`; asserts that `state` changes nothing (the fake counts writes) and that `busy()` is not asked.
- `test/channel.test.ts`: `parseState` (every field, `?`, decoding, bad lines, same id only), `sendState` and the state
  of a copy command with a stub SSH; the tail of the shell script for a refused copy.
- `test/state.test.ts` (new): `describeState` for the cases of D2, D5 and the unknown fields, the words for row 0 and scenes.
- `test/views.test.ts`, `test/mcp.test.ts`, `test/cli.test.ts`: the overview with and without a line, refused copy plus
  line, old script, the tool and the command, instructions mention `get_current_state`.
- Faked: the device (stub SSH and fake `mpc`). Real device: [manual-test.md](manual-test.md).

## Tasks

- [x] `read_state()`, the command `state` and `state = true` in `mpcmate.lua`; Lua tests
- [x] `parseState`, decoding, `sendState` and the state of a copy in `channel.ts`; tests
- [x] `src/state.ts` with `describeState`; tests
- [x] `source.ts`: state with the copy, state alone for a reused copy, refused copy keeps the state; tests
- [x] the overview line and the notes (`views.ts`, `errors.ts`, `messages.ts`); tests
- [x] tool `get_current_state`, command `mpc-mate state`, instructions; tests
- [x] docs: `docs/script.md` (command `state`, answer line), `docs/usage.md`, `GLOSSARY.md`, 007/D2 and 004/D16 get
      the command and the tool as a note, `README.md` tool list
- [ ] hand test with the user; outcome in the requirements
