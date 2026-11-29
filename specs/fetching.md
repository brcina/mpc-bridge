# Fetching

Getting a project from the MPC: finding projects on the device, choosing one, caching it and stating where it came
from. Shared by every front-end (CLI: [`cli.md`](cli.md); MCP server: ticket 004).
Tickets: 003. Terms as in the [glossary](../GLOSSARY.md). User-facing text is German (see ticket 004 for the open
language question); the messages below are normative.

## 1. Configuration (source: 003/D5, D13)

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
| `extraProjectDirs` | `[]` | Additional absolute folders on the MPC to search (§2) |
| `cacheVersions` | `20` | Cached states kept per project (§4) |
| `connectTimeoutSeconds` | `5` | SSH connect timeout |

- The environment variable `MPC_HOST` overrides `host`.
- An invalid config file is a **config error**, naming the file and the problem; unknown keys are ignored.

## 2. Talking to the MPC (source: 003/D1, D4, D6, D7)

- SSH uses the system `ssh` binary with `-o BatchMode=yes -o ConnectTimeout=<n>`. It never prompts.
- Every remote command only reads. Nothing in this spec writes, deletes or moves anything on the MPC; `.xpj` files
  are never modified over SSH (ADR 0001).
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
- It must decode (`decodeXpj`) before it is cached; a file that does not decode is an **invalid file** error.

**Acceptance**
- [ ] Discovery opens exactly one SSH connection.
- [ ] A fake device listing with `MPC Documents` and `NAME_[AutoSave]` paths parses correctly.

## 3. Choosing the project (source: 003/D2, D3, D11, D14, D15)

**Without a name**
1. If `lastProjectPath` is non-empty and that file was found, its project is the current project.
2. Otherwise the most recently modified project is used, with the notice
   `Hinweis: geöffnetes Projekt nicht erkennbar, nehme das zuletzt geänderte: NAME`.

**With a name**
1. Match case-insensitively against project names.
2. An exact match wins over a partial match.
3. Several partial matches are an **ambiguous** error:
   ```
   „berlin“ ist nicht eindeutig: Berlin-34, Berlin-35
   ```
4. No match is a **not found** error: `Projekt „x“ nicht gefunden. mpc-bridge list zeigt alle Projekte.`

**Same name on several drives**
- The most recently modified one is used.
- Its drive is named in the source line (§5).

**Saved file or AutoSave**
- Of the chosen project, the newer of the saved file and the AutoSave is fetched.

**Acceptance**
- [ ] With Berlin-35 open on the MPC, choosing without a name yields Berlin-35.
- [ ] `berlin-35` beats `berlin-35 copy`; `berlin` with two partial matches is ambiguous.

## 4. Cache (source: 003/D8, D10)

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
  - The notice is:
    ```
    Hinweis: MPC nicht erreichbar (mpc-live-iii.local), zeige Stand aus dem Cache.
    ```
- Without a cached state, an **unreachable** error:
  ```
  MPC nicht erreichbar (mpc-live-iii.local).
  Ist die MPC an, im selben WLAN (nicht im Gast-WLAN) und der Developer-Mode aktiv?
  ```

**Host key unknown**
- `ssh` reports "Host key verification failed".
- An **unreachable** error with:
  ```
  SSH kennt den Host-Schlüssel von mpc-live-iii.local noch nicht.
  Einmal von Hand verbinden und bestätigen: ssh root@mpc-live-iii.local
  ```
- There is no cache fallback here: an unknown key can also mean a different device.

**Acceptance**
- [ ] Fetching an unchanged project twice stores one file.
- [ ] 21 different states leave 20 files.
- [ ] With SSH failing (exit 255) and a cached state, the cached file is returned with the notice.

## 5. Source line (source: 003/D12)

Every song shown to a user or assistant comes with one source line:

```
Quelle: MPC · Berlin-35 · AutoSave von 14:02 (vor 6 Min.) · Laufwerk 1
Quelle: MPC · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · Laufwerk 1 · neuer als AutoSave
Quelle: Cache · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · MPC nicht erreichbar
Quelle: Datei · samples/Berlin-35.xpj
```

- Age: `gerade eben` (< 1 min), `vor N Min.`, `vor N Std.`, `vor N Tagen`.
- Times are local, `TT.MM. HH:MM`; older than the current year with the year.
- Where the line goes is up to the front-end (CLI: [`cli.md`](cli.md) §4).

## 6. Errors

Fetching ends in a result or in one of these errors. Each front-end maps them (CLI: exit codes, [`cli.md`](cli.md) §5).

| Error | When |
|---|---|
| config error | invalid config file (§1) |
| not found | no project matches the name (§3) |
| ambiguous | several partial matches (§3) |
| unreachable | MPC not reachable and nothing cached, or host key unknown (§4) |
| invalid file | the fetched file does not decode (§2) |

## 7. Testability

- The SSH runner is injectable (`(args: string[], options) => Promise<{ stdout, stderr, code }>`). Tests use a fake
  runner with recorded device listings; no test connects to a real MPC.
- The clock is injectable for age texts and cache names.
- Cache and config directories come from the environment (`XDG_*`), so tests use temporary folders.
