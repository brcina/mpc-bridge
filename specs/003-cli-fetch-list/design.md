# 003 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-11-29.

## Modules

| File              | Responsibility                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/config.ts`   | Read and validate the config file, apply `MPC_HOST`, XDG paths                                               |
| `src/device.ts`   | Everything over SSH: run `ssh`, discovery, transfer, classify SSH failures                                   |
| `src/projects.ts` | Pure logic: parse the discovery listing into projects, pair AutoSave, drive labels, choose a project by name |
| `src/cache.ts`    | Store, deduplicate and prune cached states; find the newest state                                            |
| `src/source.ts`   | Resolve a source argument to a local file plus source info; source line text and ages                        |
| `src/cli.ts`      | Argument parsing, commands, output streams, mapping errors to exit codes                                     |

`decodeXpj`, `parseProject` and `render.ts` stay unchanged; they receive a local path as before.

## Talking to the MPC

- `ssh -o BatchMode=yes -o ConnectTimeout=<n> <host> <command>`. `BatchMode` makes it fail instead of prompting.
- BusyBox only: `find`, `stat -c`, `cat`, plain `sh`.

**Discovery: one SSH call.** A remote `sh` script prints:

1. a line `CURRENT\t<lastProjectPath>` from `/data/Settings/MPC/CurrentProject` (empty value allowed);
2. a line `MOUNT\t<path>\t<label>` per drive under `/media/*` (label from `/dev/disk/by-label` if present, else empty);
3. a line `XPJ\t<mtime>\t<size>\t<path>` per `*.xpj` (`stat -c '%Y\t%s\t%n'`).

Tab-separated because paths contain spaces and brackets; a path containing a tab or newline is skipped.
Search folders: `/media/*/Projects`, `/nvme/MPC Documents`, `extraProjectDirs`; `find` does not descend into
`Expansions/`.

**Transfer:** `ssh <host> cat '<path>'` with the path single-quoted (embedded `'` escaped). The bytes go through
`decodeXpj` before anything is written to the cache.

**Failure classification** (from exit code and stderr):

| Condition                                                   | Result                              |
| ----------------------------------------------------------- | ----------------------------------- |
| exit 255 and stderr contains `Host key verification failed` | host key unknown                    |
| exit 255 otherwise (timeout, no route, name resolution)     | offline (D10)                       |
| other non-zero exit                                         | device error (stderr shown, exit 3) |

## Projects

- Saved file: `<dir>/NAME.xpj`. AutoSave: `<dir>/NAME_[AutoSave]/NAME.xpj`. Paired by `<dir>` + `NAME`.
- A project is identified by `NAME` + drive. Its effective state is the newer of saved and AutoSave.
- Drive label: `/nvme…` → `internal`; `/media/<x>` → label from discovery, else `drive N` by sorted mount path.
- Choosing by name: case-insensitive; exact matches first, then substring matches; among candidates with the same
  name, the newest wins.

## Cache

- Location `$XDG_CACHE_HOME/mpc-bridge/projects/<NAME>/` (default `~/.cache/mpc-bridge/`).
- File name `YYYY-MM-DDTHH-MM-SS_<saved|autosave>.xpj`, timestamp = mtime on the MPC, local time.
- A sidecar `index.json` per project records for each file: device path, drive label, mtime, size, SHA-256.
- **Skip transfer** when mtime and size equal the newest entry.
- **Dedupe**: after transfer, compare SHA-256 with the newest entry; equal → do not store.
- **Prune** to `cacheVersions` entries, oldest first.
- Offline (D10): with a name, the newest entry of that project's `index.json`; without a name, all projects'
  newest entries, only to list them in the message. Nothing is ever chosen as "current" from the cache.

## Errors

`device.ts`, `projects.ts` and `cache.ts` throw typed errors; only `cli.ts` turns them into messages and exit codes, so
the MCP server (004) can map them differently.

```ts
type FetchError =
  | { kind: "config"; file: string; problem: string }
  | { kind: "notFound"; name: string }
  | { kind: "ambiguous"; name: string; matches: string[] }
  | { kind: "noCurrentProject" } // D3
  | { kind: "offline"; host: string; cached: CachedProject[] } // D10
  | { kind: "hostKey"; host: string }
  | { kind: "invalidFile"; path: string; problem: string };
```

## Testing

- The SSH runner is injected: `(args: string[], options: { input?: string }) => Promise<{ stdout: Buffer; stderr: string; code: number }>`.
  Tests use a fake runner with recorded discovery listings and sample files; no test connects to a real MPC.
- The clock is injected (`now: () => Date`) for ages and cache names.
- Config and cache paths come from `XDG_CONFIG_HOME` / `XDG_CACHE_HOME`; tests point them at temporary folders.
- `projects.ts` is pure and tested directly with listings containing `MPC Documents`, `NAME_[AutoSave]`, two drives,
  duplicate names and projects in subfolders (`Projects/#1 kandidaten/NAME.xpj`).

## Tasks

- [ ] `projects.ts`: listing parser, AutoSave pairing, drive labels, name matching (+ tests)
- [ ] `config.ts`: defaults, validation, `MPC_HOST` (+ tests)
- [ ] `device.ts`: runner, discovery script, transfer, failure classification (+ tests with fake runner)
- [ ] `cache.ts`: store, skip, dedupe, prune, offline lookup (+ tests)
- [ ] `source.ts`: source argument resolution, source line, ages (+ tests)
- [ ] `cli.ts`: `list`, `fetch`, new source handling for `overview`/`track`/`tracks`, exit codes
- [ ] Manual check on the device against the acceptance criteria
