# 035 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-20

## At a glance

Writing a clip, and reading the open project with its notes. Blue is the computer, green the MPC.

```mermaid
sequenceDiagram
  participant T as mpc-mate (computer)
  participant M as USB MIDI port 1
  participant S as Script on the MPC
  participant D as SSH (files)

  Note over T,S: write: one request, no copy
  T->>M: open, check the owner (lock)
  T->>S: q: write track, scene, beats, notes
  S-->>T: a: written … or refused <reason> free=…

  Note over T,D: overview with notes
  T->>S: q: state
  S-->>T: a: state …
  T->>S: q: save
  S-->>T: a: saved
  T->>D: fetch the copy and sample headers, delete it
  T->>M: close
```

## Modules

| File                               | Responsibility                                                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/midi.ts` (new)                | The USB MIDI port of the MPC on Linux: find it, open it, hold it as the lock, send a request, collect the answer (chunks, id, time limit), close it. Nothing about commands                          |
| `src/channel.ts`                   | Commands and queries over `midi.ts`: `ping`, `state`, `save`, `write`, `takeback`, `reload`; parses the answers (the parsers of today stay). The shell channel and the journal go away               |
| `src/copy.ts` / `src/source.ts`    | The copy: `save` over MIDI, then one SSH call that fetches the copy and its sample headers and deletes it                                                                                            |
| `src/write.ts`, `src/slots.ts`     | `write.ts` checks the shape and sends one request; no copy, no plan from a matrix, no second attempt. `slots.ts` goes away (its `findTrack` and `isWritable` with it)                                |
| `src/deploy.ts`                    | `reload` and `deploy` wait for `ready` over MIDI; `--restart` restarts over SSH and waits for `ready` over MIDI; no journal                                                                          |
| `src/mpc/mpcmate.lua`              | `HandleMIDISysex` instead of the command file; answers with `SendMIDISysex`; `ready` from `OnLoad`; the timer only to reload after the answer; protocol 4; track and free scenes found by the script |
| `src/mpc/mpcmate.ini.in`           | `input=USB MIDI Port 1`, `output=USB MIDI Port 1` instead of the DIN ports                                                                                                                           |
| `src/messages.ts`, `src/errors.ts` | Texts for: no cable, port in use, no permission, no answer (with the causes), answer cut, a copy of unknown length                                                                                   |
| `src/mcp.ts`, `src/cli.ts`         | `beats` instead of `bars` for `write_clip` and `mpc-mate write` (D4); texts of the tools                                                                                                             |
| `docs/`, `README.md`, ADR          | `script.md`, `architecture.md` (target becomes today), `usage.md`, the note in the README becomes a description; a new ADR "commands over USB MIDI, files over SSH"                                  |

## Interfaces and data

### The port (`midi.ts`)

- **Find:** the first `/proc/asound/card<N>/midi0` whose first line contains `MPC`; the device is
  `/dev/snd/midiC<N>D0`. None: `no-cable`.
- **Open:** `fs.openSync(device, O_RDWR | O_NONBLOCK)`. `EACCES`: `no-permission` (group `audio`). The kernel gives the
  first free of the three ports; the tool needs port 1 (substream 0), which the `.ini` names. After opening, the tool
  reads `/proc/asound/card<N>/midi0`: if `Output 0` and `Input 0` are not owned by its own pid, it closes and tries again
  every 100 ms. This is the lock across programs (requirements: one command at a time). Tried on the laptop
  2026-12-20: a second open gets substream 1 and `/proc` shows the owner of each.
- **How long it waits for the port:** `saveSeconds` plus 10 s (70 s), then `port-busy`, naming the pid that holds it. A port held by a DAW looks the same.
- **Reading:** the file is read every 2 ms while an answer is awaited (non-blocking, `EAGAIN` is "nothing yet").
  Real-time bytes (`F8` to `FF`) are dropped; SysEx is cut out between `F0` and `F7`.
- **Interface:** `openPort(deps) → Port` with `request(text, timeoutMs) → Answer`, `waitFor(match, timeoutMs)` for
  `ready`, `close()`. Tests pass a fake `Port`.

### Messages

All data is 7-bit ASCII. Manufacturer id `7D` (non-commercial), then a letter for the kind.

| Direction     | Bytes                              | Body                                                                                                                        |
| ------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| tool → script | `F0 7D 71 <body> F7` (`q`)         | The request as today's Lua table text, **percent-encoded**: `%`, `'`, `\`, LF, CR and every byte outside 32 to 126 as `%XX` |
| script → tool | `F0 7D 61 <k> <n> <body> F7` (`a`) | Part `k` of `n` (1 to 127) of the answer text; at most 4000 bytes of body per part                                          |

- **Request:** `return { id = "…", cmd = "write", protocol = 4, … }` as `luaValue` writes it today. The script decodes
  `%XX`, then `load(text, "request", "t", {})`: data only, as today. A request over 16 KB (the size tried in 039) is
  refused by the tool before sending; 256 notes take about 10 KB.
- **Answer text:** lines as the journal holds them today, so the parsers stay: `answer <id> <words>`, before it
  `state <id> <pairs>` when asked for. Names in `state` stay percent-encoded (009). Unasked lines: `ready <protocol>
<build id>` from `OnLoad`, `reload failed first|second`.
- **Putting it together:** parts are collected by `k`/`n`. A part that is missing when the time is up, or a body that is
  not ASCII, is `answer-cut`; nothing of it is used.
- **Id:** an answer counts only with the id of the request. Lines with another id are dropped.

### Commands and queries

| Name       | Time for the answer           | Notes                                                                                                               |
| ---------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `ping`     | 2 s                           | `pong 4`                                                                                                            |
| `state`    | 2 s                           | Time of the state: the clock of the computer when the answer arrived (009/D4 changed)                               |
| `save`     | 60 s                          | `saved` or `refused <reason>`; then the SSH fetch (below)                                                           |
| `write`    | 2 s                           | No answer in time: `late` (008/D17)                                                                                 |
| `takeback` | 2 s                           |                                                                                                                     |
| `reload`   | 2 s, then `ready` within 30 s | The script answers `reloading`, starts its timer at 10 ms; `HandleTimer` stops it and switches the setting (037/D3) |

**Time limits in the configuration** (`~/.config/mpc-mate/config.json`, like `connectTimeoutSeconds` today; whole
seconds from 1). The wait for the port is not a key of its own: it follows `saveSeconds`. A call that takes longer is ended and reported like a broken connection ("MPC not reachable").

| Key              | Default | For                                                                                          |
| ---------------- | ------- | -------------------------------------------------------------------------------------------- |
| `answerSeconds`  | `2`     | the answer to `ping`, `state`, `write`, `takeback`, and to `reload`                          |
| `saveSeconds`    | `60`    | the answer to `save`                                                                         |
| `reloadSeconds`  | `30`    | `ready` of the new script after `reload` and `deploy --restart`                              |
| `sshSeconds`     | `30`    | every SSH call as a whole: list, fetch a project or the copy, sample headers, deploy, remove |
| `sshKeepSeconds` | `60`    | how long one SSH connection stays open for the next call (D7); `0`: a new one each time      |

Longest wait of a command with the defaults, when another program holds the port: the overview 70 + 2 + 60 + 30 s, about 2.7 minutes; `write` 70 + 2 s. Without another program: the overview 2 + 60 + 30 s, `write` 2 s.

**The overview** opens the port once and keeps it for `state`, `save` and the SSH fetch, so a second program waits for
the whole of it (007/D12).

**The SSH fetch after `saved`:** one call, as the second half of today's channel script: `date +%s`, the mtime of
`CurrentProject`, `COPY <size>`, the copy, the sample headers, then the copy is deleted. **Switched** (007/D9): the
tool remembers how long ago it sent `save`; if `CurrentProject` was written after the MPC's clock minus that time
(one second of margin), the copy may be of another project and is not used ("saving failed", as today).

### The script

- `OnLoad`: `SetHandleSysex(true)`, log and send `ready 4 <build id>`. `OnUnload`: `SetHandleSysex(false)`, stop the
  timer, forget the record (as today).
- `HandleMIDISysex(chars)`: only `7D 71`; decode, load, `answer_to` as today, send the answer in parts. An error inside
  is caught (`pcall`), the answer is then `refused failed`.
- `write` gets `track` (name), `row`, `pulses` (beats × 960) or `from = { track, row }`, `name`, `notes`. The script finds
  the column by the name among `mpc.tracks.normalTracks[i].Name` (`i` < `Count`), checks `Type == "Plugin"` for target
  and source, rows from `GetRows()`, and for `occupied` adds `free=<rows>` (all rows from 1 without `HasClip`). Refusal
  words: `track-unknown`, `row-unknown`, `track-type`, `occupied`, `source-missing`, and those of today. A copy answers
  `length=unknown`.
- Whether `normalTracks[i]` is the column `i` of `clipMatrix` is believed from 008 (column 3 was the fourth track) and
  checked in the manual test.
- Logging to the journal stays (`taken`, `answer`, `state`, `ready`) for debugging.

### What the user sees

- `mpc-mate write notes.json --track Lead --scene 2 --beats 8` and `write_clip` with `beats` (1 to 64) instead of `bars`.
- No cable: `No USB MIDI connection to the MPC: plug in the USB cable (MPC Live III MIDI 1 not found).`
- Request too large: `Not sent: the request has 18 KB, at most 16 KB fit into one message. Write fewer notes at once.`
- No answer: `The script on the MPC does not answer over USB MIDI. Is the MPC app running, are Enable Enhancements and
Unverified Controller Scripts on, and is the script version 4? Install it with: mpc-mate script deploy --restart`
- Port in use: `Another program, or another command of mpc-mate, is still using the USB MIDI port of the MPC (pid 1234).`
- A copy: `Written: copy of Lead, scene 1 with 8 notes added into Lead, scene 3. Its length is unknown to the tool: notes
after the end of the copied clip are not heard.`

## Errors

| Case                              | Detected by                               | Result                                                                         |
| --------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------ |
| No cable                          | no MPC in `/proc/asound`                  | `no-cable`, at once                                                            |
| No permission                     | `EACCES` on open                          | `no-permission`                                                                |
| Port held by another program      | owner pid in `/proc` after open, for 70 s | `port-busy`                                                                    |
| Cable pulled during a command     | read or write fails with `ENODEV` / `EIO` | `no-cable`; for `write` and `takeback`: `late`                                 |
| No answer in time                 | timer                                     | `no-answer` with the causes; for `write`: `late`                               |
| Answer cut                        | missing part or not ASCII                 | `answer-cut`; for `write`: `late`                                              |
| Old script (protocol 3)           | does not answer SysEx                     | `no-answer`, which names version 4 and `deploy --restart`                      |
| Request too large                 | the tool, before anything is sent         | `request-too-large`: nothing is sent; the message names the size and the limit |
| Answer too large (over 127 parts) | the script, before it sends               | the script answers `refused too-large`; the tool reports it                    |
| SSH fetch fails                   | as today                                  | "saving failed" (007/D6)                                                       |

`FetchFailure` keeps its kinds; the new causes become reasons of `NoCopy`/`NoState`, so the overview, `state` and
`write` name them the way they name "script does not answer" today.

## Testing

- A request over 16 KB is refused before anything is written to the port.
- `midi.ts` against a fake device: a pipe pair or a temporary file stands for `/dev/snd/…`, a made-up
  `/proc/asound/card*/midi0`; parts, ids, real-time bytes, cut answers, time limits, the owner check.
- `channel.ts`, `write.ts`, `deploy.ts`, `source.ts` with a fake `Port` and the fake SSH runner of today.
- The Lua test (`test/lua/mpcmate_test.lua`) calls `HandleMIDISysex` with encoded requests and records `SendMIDISysex`:
  every command, every refusal word, `free=`, `length=unknown`, a name with `'`, `\` and a line break, parts over 4000
  bytes, an answer over 127 parts refused, `ready` from `OnLoad`, reload through the timer.
- The tests of the shell channel and the journal go away with them.
- Timing and recording: manual test.

## Clarifications (spec check, 2026-12-20)

- **Parts of an answer:** `k` and `n` are raw bytes, 1 to 127. The four bytes that break a message matter only for
  messages **to** the script (they are pasted into Lua there); answers go to the computer and are read as bytes. A part
  holds at most 4000 bytes of body, so with `F0 7D 61 k n … F7` it stays under the 4096 bytes of 039. 127 parts are
  about 500 KB.
- **16 KB** is 16384 bytes of the encoded body of a request, what is sent.
- **Id:** `randomUUID()` as today; the script checks it as today (`valid_id`: letters, digits, hyphens).
- **Notes and beats:** the tool takes notes as today (`{ note, start, length, velocity }`, start and length in quarter
  notes, velocity 1 to 127, `notesFor` in `write.ts`) and checks them against the clip of `beats` × 960 pulses (`PPQ`);
  a beat is a quarter note. For a copy only the start is checked (not below 0); the end is not known (D4). The script
  gets `[note, start, velocity 0..1, length]` in pulses, as today.
- **Scene and row:** scene `n` is row `n` of the matrix, from 1; row 0 is the arrangement and is refused, as in 008.
- **Refusal words and what they carry** (names percent-encoded as in `state`): `refused track-unknown known=<name>,<name>`,
  `refused row-unknown rows=<scenes>`, `refused track-type type=<Type>`, `refused occupied free=<rows> [ours=yes]`,
  `refused source-missing`, `refused too-large`, and those of today. They map to the refusals of `messages.ts` today
  (`trackUnknown`, `sceneUnknown`, `trackType`, `occupied`, `sourceMissing`); the text of `trackType` loses "(no drum
  machines)".
- **Record, take-back, roll-back:** the code of the script for them stays as it is (`record`, `take_back`,
  `roll_back`); only the column comes from the track name now.
- **`bars`** is removed from `write_clip` and `mpc-mate write`; `beats` takes its place. An old call with `bars` fails
  like any unknown option.
- **Names:** the CLI says `take-back`, the script command is `takeback`, as today. `mpc-mate ping` prints "script
  version 4" for the answer `pong 4`.
- **The port:** the first `/proc/asound/card<N>/midi0` whose first line starts with `MPC` (all MPC models); the
  requirement "found by name" means this.
- **SSH calls of the overview:** two, as today: the listing of discovery and the fetch; D7 keeps one connection for both.
- **Also changed:** `src/ssh.ts` (D7, `sshSeconds`), `src/config.ts` (five keys). The new reasons are added to `NoCopy`
  and `NoState` in `channel.ts`; `FetchFailure` in `errors.ts` stays.

## Tasks

- [x] `src/midi.ts` with tests
- [x] Script: SysEx in and out, protocol 4, `write` by name with the new refusals, `ready`, reload by timer; `.ini` with
      `USB MIDI Port 1`; Lua tests
- [x] `channel.ts` over MIDI; shell channel and journal reading removed; tests
- [x] Copy: `save` over MIDI, SSH fetch, switched check by time; tests
- [x] `write.ts` without copy and plan; `slots.ts` removed; `beats` in CLI and MCP; texts; tests
- [x] `deploy.ts`: `ready` over MIDI, `--restart` without journal; tests
- [x] `ssh.ts`: `ControlMaster=auto`, `ControlPersist=<sshKeepSeconds>`, the socket in the cache folder (`ControlPath`,
      short enough for the 104-byte limit of a socket path); tests of the arguments
- [x] Five keys in `config.ts` with checks; `sshSeconds` for every SSH call in `ssh.ts`; `docs/setup.md`
- [x] Messages for the new causes; docs, README, ADR, generated tool docs
- [ ] Manual test
