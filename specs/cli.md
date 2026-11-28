# CLI

The `mpc-bridge` command line: reading songs from local `.xpj` files or straight from the MPC over SSH.
Tickets: 003. Terms as in the [glossary](../GLOSSARY.md). User-facing text is German (see ticket 004 for the open
language question); the messages below are normative.

## 1. Commands (source: 003/D9)

```
mpc-bridge list
mpc-bridge fetch    [project]
mpc-bridge overview [project|file.xpj]          [--seq N]
mpc-bridge track    [project|file.xpj] <track>  [--seq N] [--steps 16|32]
mpc-bridge tracks   [project|file.xpj]          [--seq N] [--steps 16|32]
```

**Source argument**
- An argument that ends in `.xpj` or names an existing file is a **local file**; nothing is fetched.
- Any other argument is a **project name** on the MPC (§4).
- No source argument means the **current project** on the MPC (§4).

**`track` positionals**
- One positional: it is the track; the source is the current project.
- Two positionals: source, then track.
- Track lookup is unchanged: number (1-based) or name (exact, prefix, substring; case-insensitive).

**`fetch`** downloads only and prints the local cache path of the fetched file on stdout (one line, nothing else),
so it can be used in scripts. The source line (§6) goes to stderr.

**`list`** prints every project found on the MPC, most recently modified first:

```
Projekte auf mpc-live-iii.local (geöffnet: Berlin-35)
  ▶ Berlin-35            gespeichert 28.11. 11:21                     Laufwerk 1
    Berlin-34            gespeichert 28.11. 17:39 · AutoSave 28.11. 13:11  Laufwerk 1
    trap-template        gespeichert 28.11. 15:17                     Laufwerk 1
    Berlin-35            gespeichert 02.10. 19:40                     Laufwerk 2
```

- `▶` marks the open project (§4).
- Columns: name, saved time, AutoSave time if one exists, drive (§3).
- Times are local, `TT.MM. HH:MM`; older than the current year with the year.

**Acceptance**
- [ ] `mpc-bridge overview` with the MPC on and Berlin-35 open shows Berlin-35.
- [ ] `mpc-bridge track bass` shows the Bass track of the current project.
- [ ] `mpc-bridge overview samples/Berlin-35.xpj` makes no SSH connection.
- [ ] `mpc-bridge fetch | xargs mpc-bridge overview` works.

## 2. Configuration (source: 003/D5, D13)

File: `$XDG_CONFIG_HOME/mpc-bridge/config.json` (default `~/.config/mpc-bridge/config.json`). It is optional; every
key has a default.

```json
{
  "host": "root@mpc-live-iii.local",
  "extraProjectDirs": [],
  "cacheVersions": 20,
  "connectTimeoutSeconds": 5
}
```

| Key | Default | Meaning |
|---|---|---|
| `host` | `root@mpc-live-iii.local` | SSH destination, anything `ssh` accepts (also a `~/.ssh/config` alias) |
| `extraProjectDirs` | `[]` | Additional absolute folders on the MPC to search (§3) |
| `cacheVersions` | `20` | Cached states kept per project (§5) |
| `connectTimeoutSeconds` | `5` | SSH connect timeout |

- The environment variable `MPC_HOST` overrides `host`.
- An invalid config file is an error (exit 2), naming the file and the problem; unknown keys are ignored.

## 3. Talking to the MPC (source: 003/D1, D4, D6, D7)

- SSH uses the system `ssh` binary with `-o BatchMode=yes -o ConnectTimeout=<n>`. It never prompts.
- Every remote command only reads. No command of this spec writes, deletes or moves anything on the MPC.
- The device runs BusyBox: remote commands use only `find`, `stat -c`, `cat`, `sh` features available there.

**Discovery: one SSH call** returns, in a line-based format:
- the `lastProjectPath` value of `/data/Settings/MPC/CurrentProject`;
- every `*.xpj` below the search folders, each with `mtime` (epoch seconds), size and path.

Search folders:
- `Projects/` on each drive under `/media/*`;
- `/nvme/MPC Documents`;
- `extraProjectDirs`.

Folders like `Expansions/` are not searched.

**Project identity**
- Saved file: `<dir>/NAME.xpj`.
- AutoSave: `<dir>/NAME_[AutoSave]/NAME.xpj` (same `<dir>`, same `NAME`).
- The pair forms one project named `NAME`.
- Paths may contain spaces and brackets; the parser must handle both.

**Drive label**
- Projects under `/nvme` are labelled `intern`.
- Projects on a removable drive get the drive's volume label if it can be read, otherwise `Laufwerk 1`, `Laufwerk 2`
  … in mount order.
- The raw mount path (it contains a device identifier) never appears in output.

**Transfer**
- Only the chosen `.xpj` is copied, with `cat`.
- It must decode (`decodeXpj`) before it is cached; a file that does not decode is an error.

**Acceptance**
- [ ] One `list` run opens exactly one SSH connection.
- [ ] A fake device listing with `MPC Documents` and `NAME_[AutoSave]` paths parses correctly.

## 4. Choosing the project (source: 003/D2, D3, D11, D14, D15)

**Without a name**
1. If `lastProjectPath` is non-empty and that file was found, its project is the current project.
2. Otherwise the most recently modified project is used, with the notice
   `Hinweis: geöffnetes Projekt nicht erkennbar, nehme das zuletzt geänderte: NAME`.

**With a name**
1. Match case-insensitively against project names.
2. An exact match wins over a partial match.
3. Several partial matches → exit 1 with:
   ```
   „berlin“ ist nicht eindeutig: Berlin-34, Berlin-35
   ```
4. No match → exit 1 with `Projekt „x“ nicht gefunden. mpc-bridge list zeigt alle Projekte.`

**Same name on several drives**
- The most recently modified one is used.
- Its drive is named in the source line (§6).

**Saved file or AutoSave**
- Of the chosen project, the newer of the saved file and the AutoSave is fetched.

## 5. Cache (source: 003/D8, D10)

Location: `$XDG_CACHE_HOME/mpc-bridge/projects/NAME/` (default `~/.cache/mpc-bridge/…`).

**File name**
- `YYYY-MM-DDTHH-MM-SS_<saved|autosave>.xpj`.
- The timestamp is the file's modification time on the MPC (local time).

**Storing**
- A fetched file whose SHA-256 equals the newest cached file of that project is not stored again.
- Only the newest `cacheVersions` files per project are kept; older ones are deleted.

**Skipping the transfer**
- If the device listing shows the same mtime and size as the newest cached state, the transfer is skipped and that
  cached file is used.

**MPC unreachable**
- Applies when `ssh` exits with 255, or on timeout or name-resolution failure.
- With a cached state:
  - without a name, the newest cached state of any project is used;
  - with a name, the newest cached state of that project.
  - Before the output comes the notice:
    ```
    Hinweis: MPC nicht erreichbar (mpc-live-iii.local), zeige Stand aus dem Cache.
    ```
- Without a cached state: exit 3 with
  ```
  MPC nicht erreichbar (mpc-live-iii.local).
  Ist die MPC an, im selben WLAN (nicht im Gast-WLAN) und der Developer-Mode aktiv?
  ```

**Host key unknown**
- `ssh` reports "Host key verification failed".
- Exit 3 with:
  ```
  SSH kennt den Host-Schlüssel von mpc-live-iii.local noch nicht.
  Einmal von Hand verbinden und bestätigen: ssh root@mpc-live-iii.local
  ```
- There is no cache fallback here: an unknown key can also mean a different device.

**Acceptance**
- [ ] Fetching an unchanged project twice stores one file.
- [ ] 21 different states leave 20 files.
- [ ] With SSH failing (exit 255) and a cached state, `overview` prints the notice and the cached song, exit 0.

## 6. Source line (source: 003/D12)

Every output that shows a song (`overview`, `track`, `tracks`) starts with one source line:

```
Quelle: MPC · Berlin-35 · AutoSave von 14:02 (vor 6 Min.) · Laufwerk 1
Quelle: MPC · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · Laufwerk 1 · neuer als AutoSave
Quelle: Cache · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · MPC nicht erreichbar
Quelle: Datei · samples/Berlin-35.xpj
```

- Age: `gerade eben` (< 1 min), `vor N Min.`, `vor N Std.`, `vor N Tagen`.
- `fetch` writes the same line to stderr.

## 7. Exit codes

| Code | Meaning |
|---|---|
| 0 | OK (also when falling back to the cache) |
| 1 | Not found or ambiguous (project, track, sequence) |
| 2 | Usage error, invalid config |
| 3 | MPC not reachable and nothing cached, or host key unknown |
| 4 | Fetched file is not a valid `.xpj` |

## 8. Testability

- The SSH runner is injectable (`(args: string[], options) => Promise<{ stdout, stderr, code }>`). Tests use a fake
  runner with recorded device listings; no test connects to a real MPC.
- The clock is injectable for age texts and cache names.
- Cache and config directories come from the environment (`XDG_*`), so tests use temporary folders.
