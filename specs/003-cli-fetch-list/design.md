# 003 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-11-29.

## Modules

| File              | Responsibility                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/errors.ts`   | `FetchError`, the `FetchFailure` exception that carries it                                                   |
| `src/config.ts`   | Read and validate the config file, apply `MPC_HOST`, XDG paths, `hostName()`                                 |
| `src/device.ts`   | Everything over SSH: run `ssh`, discovery, transfer, classify SSH failures                                   |
| `src/projects.ts` | Pure logic: parse the discovery listing into projects, pair AutoSave, drive labels, choose a project by name |
| `src/copy.ts`     | Write the project file read from the MPC to its one local copy                                               |
| `src/source.ts`   | Resolve a source argument to a local file plus source info; source line text and ages; project list as data  |
| `src/cli.ts`      | Argument parsing, commands, output streams, rendering `list`, mapping errors to exit codes                   |

`decodeXpj`, `parseProject` and `render.ts` stay unchanged; `loadProject` receives a local path as before.
`cli.ts` becomes async: the source is resolved (possibly over SSH) before `loadProject`, and positionals are read per
command (requirements, Commands). The building blocks are exported so that 004's `current.ts` can reuse them.

## Talking to the MPC

- `ssh -o BatchMode=yes -o ConnectTimeout=<n> -o ServerAliveInterval=3 -o ServerAliveCountMax=2 <host> <command>`.
  `BatchMode` makes it fail instead of prompting; the keep-alive ends a connection that goes quiet after it was set up
  (MPC asleep, Wi-Fi gone) after about 6–9 s instead of hanging.
- BusyBox only: `find`, `stat -c`, `cat`, plain `sh`.

**Discovery: one SSH call.** A remote `sh` script, passed on stdin (`ssh <host> sh -s`), prints:

1. a line `CURRENT\t<lastProjectPath>` from `/data/Settings/MPC/CurrentProject` (empty value allowed, also when the
   file is missing; XML entities are decoded on the laptop);
2. a line `MOUNT\t<path>\t<label>` per drive under `/media/*` (label from `/dev/disk/by-label` if present, else empty);
3. a line `XPJ\t<mtime>\t<size>\t<path>` per `*.xpj` (`stat -c '%Y\t%s\t%n'`).

Tab-separated because paths contain spaces and brackets; a path containing a tab or newline is skipped (a line
whose path does not end in `.xpj` is dropped, which also removes the fragments of a path with a newline). The script
always exits 0 so that an unreadable folder or a vanished file does not look like a device error.
Search folders: `/media/*/Projects`, `/nvme/MPC Documents`, `extraProjectDirs`. `find` prunes `Expansions` and
`*_[ProjectData]` (sample folders, large; 003/D18), but descends into `*_[AutoSave]`.

**Transfer:** `ssh <host> cat '<path>'` with the path single-quoted (embedded `'` escaped). The bytes go through
`decodeXpj` before anything is written locally.

**Failure classification** (from exit code and stderr):

| Condition                                                                                                                                                           | Result                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| exit 255 and stderr contains `Host key verification failed`                                                                                                         | host key unknown                    |
| exit 255 and stderr contains `Permission denied`                                                                                                                    | login refused                       |
| exit 255 and stderr contains `Connection refused`                                                                                                                   | connection refused                  |
| exit 255 and stderr names a network problem (name resolution, timeout, no route, network unreachable, host down, server not responding, connection closed or reset) | offline (D10)                       |
| exit 255 otherwise (ssh config error, key type …)                                                                                                                   | ssh error, stderr shown, exit 3     |
| other non-zero exit                                                                                                                                                 | device error (stderr shown, exit 3) |

## Projects

- Saved file: `<dir>/NAME.xpj`. AutoSave: `<dir>/NAME_[AutoSave]/NAME.xpj`. Paired by `<dir>` + `NAME`; either
  alone is a project too.
- A project is identified by `NAME` + drive. Its effective state is the newer of saved and AutoSave (saved on a tie).
  If one drive holds the same name in two folders, only the open one, else the newest, is listed (the local copy is keyed
  by drive and name).
- Open project: the project whose saved or AutoSave path equals `CURRENT`. Non-empty `CURRENT` without a match →
  `openNotFound`.
- Drive label: `/nvme…` → `internal`; `/media/<x>` → label from discovery, else `drive N` by sorted mount path.
- Choosing by name: case-insensitive; exact matches first, then substring matches; among candidates with the same
  name, the newest wins.

## Local copy

- Path `$XDG_CACHE_HOME/mpc-bridge/<drive>/<NAME>.xpj` (default `~/.cache/mpc-bridge/`), so the same name on two
  drives does not collide (D15). `<drive>` is the volume label, made filesystem-safe; for a drive without a label it
  is `drive-<8 hex>` from the SHA-256 of the mount folder name. It must not depend on the position (`drive N`
  changes when a drive is unplugged) and must not show the mount path (D17: `fetch` prints this path). The output
  still says `drive N`.
- **Skip transfer** when the copy has the size and mtime that discovery reports for the file on the MPC (D8). After
  a transfer the copy gets that mtime (`utimes`); no index file. Written to a temp file per process, then renamed, so
  a CLI call and the MCP server can write at the same time.
- The copy is never read in place of the MPC (D10); it is only the file `fetch` prints and the song commands parse.

## Errors

`device.ts` and `projects.ts` throw typed errors; only `cli.ts` turns them into messages and exit codes, so
the MCP server (004) can map them differently.

```ts
type FetchError =
  | { kind: "config"; file: string; problem: string }
  | { kind: "notFound"; name: string; similar: string[] } // D14
  | { kind: "noCurrentProject" } // D3
  | { kind: "openNotFound"; name: string } // D2
  | { kind: "offline"; host: string } // D10
  | { kind: "hostKey"; host: string } // D16
  | { kind: "loginRefused"; host: string }
  | { kind: "connectionRefused"; host: string }
  | { kind: "device"; stderr: string }
  | { kind: "fileNotFound"; path: string }
  | { kind: "invalidFile"; path: string; problem: string };
```

## Testing

- The SSH runner is injected: `(args: string[], options: { input?: string }) => Promise<{ stdout: Buffer; stderr: string; code: number }>`.
  Tests use a fake runner with recorded discovery listings and sample files; no test connects to a real MPC.
- The clock is injected (`now: () => Date`) for ages.
- Config and copy paths come from `XDG_CONFIG_HOME` / `XDG_CACHE_HOME`; tests point them at temporary folders.
- `projects.ts` is pure and tested directly with listings containing `MPC Documents`, `NAME_[AutoSave]`, two drives,
  duplicate names and projects in subfolders (`Projects/#1 candidates/NAME.xpj`).

## Tasks

- [x] `projects.ts`: listing parser, AutoSave pairing, drive labels, name matching (+ tests)
- [x] `config.ts`: defaults, validation, `MPC_HOST` (+ tests)
- [x] `device.ts`: runner, discovery script, transfer, failure classification (+ tests with fake runner)
- [x] `copy.ts`: one local copy per project, transfer skipped when unchanged (+ tests via `source.ts`); replaced the
      cache with history (2026-11-30)
- [x] `source.ts`: source argument resolution, source line, ages (+ tests)
- [x] `cli.ts`: async, `list`, `fetch`, source handling for `overview`/`sequence`/`material`, exit codes
- [ ] Manual check on the device against the acceptance criteria
