# 007 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-12; the choice of the state and the errors changed 2026-12-20 (D6, D14), waiting for approval

## Modules

| File                               | Responsibility                                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------- |
| `script/mpcbridge.lua`, `.ini.in`  | The script in the MPC app, and the template of its signed `.ini` (D2, D11, see below)    |
| `src/channel.ts` (new)             | Runs on the laptop: holds the shell script it sends to the MPC, and reads the answer     |
| `src/copy.ts`                      | Also the local copy taken by the script, with what it belongs to and when it was taken   |
| `src/source.ts`                    | Decides which state is read (D3, D5, D6, D7, D9) and words the source line               |
| `src/device.ts`, `src/projects.ts` | Discovery also reports the time of `CurrentProject` and the clock of the MPC             |
| `src/current.ts`, `src/samples.ts` | Take the sample lengths that came with the copy                                          |
| `src/cli.ts`, `src/mcp.ts`         | `ping`; the new instructions (D13)                                                       |
| `src/config.ts`                    | `copyMaxAgeSeconds`, an integer from 0, default 30; `readOnly`, a boolean, default false |

## Two programs on the MPC

|        | Lua script (`script/mpcbridge.lua`)                                                    | Shell script (text in `src/channel.ts`)                           |
| ------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Runs   | inside the MPC app, all the time                                                       | in the Linux below it, once per call over SSH                     |
| Does   | looks once a second for a command, answers `ping`, calls `Save` to `/nvme/mpc-bridge/` | writes the command file, sends the copy to the laptop, deletes it |
| Cannot | write or delete files                                                                  | make the app save                                                 |

Neither can do the job alone. The shell script is used the same way as for discovery and deploy today. The `.ini` next
to the Lua script carries the signature; without it the MPC does not load the script. The file name has no hyphen,
because the loader makes a global table of it.

## Interfaces and data

### Script

Looks once a second for `/tmp/mpc-bridge/command.lua`, read as in the trial script (text only, empty environment):
`return { id = "…", cmd = "ping" | "save", protocol = 2 }`. `save` takes no name: the copy is always `/nvme/mpc-bridge/copy.xpj` (D8). A command that lies there at the start does not run.

Lines in the journal:

```text
[mpc-bridge] script 1 ready
[mpc-bridge] taken <id>
[mpc-bridge] answer <id> pong 1
[mpc-bridge] answer <id> saved
[mpc-bridge] answer <id> refused playing|recording|dialog|outdated|failed
```

Anything that cannot be read before saving counts as `dialog`, so nothing is saved in doubt. `outdated` is answered when
the protocol of the command is not the one of the script; a script that answers `pong` with another number is outdated
too.

### One SSH call per copy

One shell script on the MPC does everything, so that the lock, the deleting and the checks cannot come apart (D8, D12):

1. No `Devices/mpc-bridge/mpcbridge.lua`: answer `notinstalled` at once (D6, no waiting).
2. `flock` on `/tmp/mpc-bridge.lock`, outside the folder that is emptied. Held until the script ends.
3. A `trap` on exit removes `/tmp/mpc-bridge` (command) and `/nvme/mpc-bridge` (copy), also after a lost connection (D8, D10).
4. Empty both folders (leftovers of an earlier run, D8), note the time of `CurrentProject`, write the command next to it and rename it.
5. Wait 10 s for `taken`, then 60 s for `answer` (D10).
6. After `saved`: `CurrentProject` changed meanwhile → `switched`, treated as `saving failed` (D9).
7. Print the `.xpj` and the sample headers (`sampleHeadersScript`), each announced with its length.

A missing `END` at the end of the output means a cut-off stream: nothing is kept, `saving failed`.

### Local copy

`<cache>/copies/<sha256 of the full path of the project>/copy.xpj` and `copy.json` (which also holds `app`, the
`InvocationID` of the app's unit, reported by discovery):

```json
{ "takenAt": 1797113365, "currentMtime": 1797113511, "samples": { "kick.wav": {} } }
```

Both times are the clock of the MPC, as the times of saved files are. Valid as long as the time of `CurrentProject`
and the `InvocationID` reported by discovery equal those of the copy (D9); reused while `now - takenAt < copyMaxAgeSeconds` (D5). An unsaved
project uses a folder of its own that is written again on every call and never read back (D7).

### Which state is read

| Target                                    | Read                                                                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local file, another project, `list`       | as today                                                                                                                                                                              |
| Open project (no name, or its name)       | valid young copy; else a new one; else no content and the reason (D6)                                                                                                                 |
| Open project not found by the search      | the same: copy or reason                                                                                                                                                              |
| No path in `CurrentProject` (never saved) | a new copy; else `No copy of the unsaved project: <reason>.`, exit 1 (D7)                                                                                                             |
| `readOnly` in the configuration (D14)     | the open project from the newer of saved file and AutoSave; no call to the script; the notice comes first; never saved: `No open project detected (new and not saved yet?).` (003/D3) |

`fetch` prints the path of whatever file was chosen, the local copy included. The configuration is read on every call
(`loadConfig`), so the mode can change while the MCP server runs.

## Errors

| Case                                                                             | Reason                   |
| -------------------------------------------------------------------------------- | ------------------------ |
| folder or script file missing                                                    | `script not installed`   |
| no `taken` within 10 s                                                           | `script does not answer` |
| `refused outdated`, other protocol                                               | `script is outdated`     |
| `refused playing`, `recording`, `dialog`                                         | as in the requirements   |
| `refused failed`, 60 s over, cut-off stream, project switched, copy not readable | `saving failed`          |

The reason ends the command: error kind `noCopy` (with the project name, or none for an unsaved project), exit 1. The
CLI adds the line about `readOnly`; the MCP message tells the assistant to pass the reason on and name the mode.
SSH errors stay as today (offline, exit 3). `describeError` brings back the message of 003/D3 for the read-only mode.

## Testing

- The script against a made-up MPC with `lua5.4` (from the trial's `test.lua`), run by `npm test` when `lua5.4` is there.
- The shell script of the channel run locally with `sh`: roots injected as in discovery, a fake `journalctl`, a helper
  that plays the script. Refusals, timeouts (shortened), cleanup after a kill, two at the same time.
- `source.ts` with a fake SSH runner: every row of the table above, D5 with 0 and 30, D9, D14 (no call to the script).
- No test talks to the MPC.

## Tasks

- [x] Script, its `.ini.in` and its test
- [x] `channel.ts` with tests
- [x] Discovery: time of `CurrentProject`, clock of the MPC
- [x] Local copy and the choice of the state, `copyMaxAgeSeconds`
- [x] Sample lengths from the copy
- [x] `ping`, MCP instructions, `docs/assistant-interface.md`
- [x] README (build, deploy, what a question does on the MPC), ADR, glossary, Lua API reference
