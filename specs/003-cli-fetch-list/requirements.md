# 003 CLI: `fetch` and `list` over SSH

**Area:** code · **Version:** v1 · **Depends on:** – (002 improves the selection) · **Design:** [design.md](design.md)

## Goal
The current project comes straight from the MPC with one command, without copying files by hand.

## Open questions
- None. Both device facts were checked on 2026-11-29 (see D2, D5).

## Requirements
*Grill phase 2026-11-29, complete.*

**Decisions**
- **D1** Everything in 003 (`list`, `fetch`, `overview`/`track` against the MPC) only reads. Writing comes with
  005 (deploy) and 008 (notes) and their own rules. Project files (`.xpj`) are **never modified directly over SSH**;
  projects only change through the MPC itself or the official script API (ADR 0001, ADR 0004). — *because* a file
  overwritten while the project is open gets overwritten again on the next save, or corrupts the project.
- **D2** "The current project" is the project **currently open** on the MPC. — *because* that is what is being worked on.
  Detected from `/data/Settings/MPC/CurrentProject` (XML, `<VALUE name="lastProjectPath" val="…"/>`): MPC writes the
  path as soon as a project is opened. `val=""` after a restart / with a new, never-saved project → D3. The Lua API
  has no getter for the open project (`mpc.project` only offers Load/Save/New …).
- **D3** If the open project cannot be detected, the most recently modified project is used, with a notice.
- **D4** Search locations: `Projects/` on every mounted drive and `/nvme/MPC Documents`; additional folders are
  configurable.
- **D5** Host: from the config file, overridable with `MPC_HOST`; no network scan in v1. Default `root@mpc-live-iii.local`:
  the MPC answers mDNS (verified 2026-11-29), so a new IP does not break anything. The SSH host key must be known
  under that name once (setup step).
- **D6** SSH via the system `ssh` binary, not a Node library. — *because* `~/.ssh/config`, keys and known hosts apply
  automatically and there is no extra dependency (ADR 0002).
- **D7** Only the `.xpj` is transferred (~200 KB), no samples or `[ProjectData]`. — *because* samples are only needed for v4.
- **D8** Local cache with history: every fetched state is kept, unchanged states are not stored twice, the last 20 per
  project are kept. — *because* it enables "what changed since yesterday?" later (004).
- **D9** `overview`/`track`/`tracks` take a file path (local) or a project name (from the MPC); without an argument the
  current project from the MPC is used. New commands: `list`, and `fetch [name]` (downloads only, prints the local
  path). No `--live` flag.
- **D10** MPC unreachable: fall back to the newest cached state with a clear notice and the guest Wi-Fi hint; without a
  cache, exit with an error.
- **D11** Saved file vs. AutoSave: the newer one wins; the output always says which one (decision taken for 002).
- **D12** Every output states source and age, because unsaved changes are never visible.
- **D13** Config in `~/.config/mpc-bridge/config.json`, cache in `~/.cache/mpc-bridge/` (XDG). — *because* the tool
  works from any directory and personal data can never end up in the repo.
- **D14** Name matching: an exact match wins over a partial match; if ambiguous, list the matches and exit instead of guessing.
- **D15** Same project name on several drives: `list` shows all with their drive; without more detail the most recently
  modified one is used.
- **D16** If the host key is unknown, there is no cache fallback: exit with setup instructions. — *because* an unknown
  key can also mean a different device answering under that name.
- **D17** Drives are shown as `intern`, their volume label, or `Laufwerk 1`, `Laufwerk 2` …; the raw mount path never
  appears in output. — *because* it contains a device identifier.

**Non-goals**
- Writing on the MPC, network discovery beyond mDNS, transferring samples.

### Commands (D9)

```
mpc-bridge list
mpc-bridge fetch    [project]
mpc-bridge overview [project|file.xpj]          [--seq N]
mpc-bridge track    [project|file.xpj] <track>  [--seq N] [--steps 16|32]
mpc-bridge tracks   [project|file.xpj]          [--seq N] [--steps 16|32]
```

- An argument that ends in `.xpj` or names an existing file is a **local file**; nothing is fetched.
- Any other argument is a **project name** on the MPC; no argument means the **current project** (D2, D3).
- `track` with one positional: it is the track, in the current project. With two: project, then track.
- `--seq`, `--steps` and track lookup behave as before.
- `fetch` prints only the local path of the fetched file on stdout, so it works in scripts
  (`mpc-bridge fetch | xargs mpc-bridge overview`).

### `list` output (D15, D17)

```
Projekte auf mpc-live-iii.local (geöffnet: Berlin-35)
  ▶ Berlin-35            gespeichert 28.11. 11:21                     Laufwerk 1
    Berlin-34            gespeichert 28.11. 17:39 · AutoSave 28.11. 13:11  Laufwerk 1
    trap-template        gespeichert 28.11. 15:17                     Laufwerk 1
    Berlin-35            gespeichert 02.10. 19:40                     Laufwerk 2
```

- Most recently modified first; `▶` marks the open project.
- Times are local, `TT.MM. HH:MM`; older than the current year with the year.

### Source line (D11, D12)

The first line of every song output (`overview`, `track`, `tracks`; for `fetch` on stderr):

```
Quelle: MPC · Berlin-35 · AutoSave von 14:02 (vor 6 Min.) · Laufwerk 1
Quelle: MPC · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · Laufwerk 1 · neuer als AutoSave
Quelle: Cache · Berlin-35 · gespeichert 28.11. 11:21 (vor 2 Tagen) · MPC nicht erreichbar
Quelle: Datei · samples/Berlin-35.xpj
```

Age: `gerade eben` (< 1 min), `vor N Min.`, `vor N Std.`, `vor N Tagen`.

### Configuration (D5, D13)

`~/.config/mpc-bridge/config.json`, optional; every key has a default.

| Key | Default | Meaning |
|---|---|---|
| `host` | `root@mpc-live-iii.local` | SSH destination, anything `ssh` accepts (also a `~/.ssh/config` alias). `MPC_HOST` overrides it. |
| `extraProjectDirs` | `[]` | Additional absolute folders on the MPC to search |
| `cacheVersions` | `20` | Cached states kept per project |
| `connectTimeoutSeconds` | `5` | SSH connect timeout |

### Messages and exit codes

| Case | Message (stderr) | Exit |
|---|---|---|
| Open project not detectable (D3) | `Hinweis: geöffnetes Projekt nicht erkennbar, nehme das zuletzt geänderte: NAME` | 0 |
| Unreachable, cache exists (D10) | `Hinweis: MPC nicht erreichbar (mpc-live-iii.local), zeige Stand aus dem Cache.` | 0 |
| Name ambiguous (D14) | `„berlin“ ist nicht eindeutig: Berlin-34, Berlin-35` | 1 |
| Name not found | `Projekt „x“ nicht gefunden. mpc-bridge list zeigt alle Projekte.` | 1 |
| Track or sequence not found | as today | 1 |
| Usage error, invalid config file | usage text / file name and problem | 2 |
| Unreachable, no cache (D10) | `MPC nicht erreichbar (mpc-live-iii.local).`<br>`Ist die MPC an, im selben WLAN (nicht im Gast-WLAN) und der Developer-Mode aktiv?` | 3 |
| Host key unknown (D16) | `SSH kennt den Host-Schlüssel von mpc-live-iii.local noch nicht.`<br>`Einmal von Hand verbinden und bestätigen: ssh root@mpc-live-iii.local` | 3 |
| Fetched file is not a valid `.xpj` | file name and problem | 4 |

`list` with the MPC unreachable fails (exit 3) instead of showing cached projects: a cached list would mark a wrong
open project. *(Open for confirmation.)*

## Acceptance criteria
- [ ] `mpc-bridge overview` with the MPC on and Berlin-35 open shows Berlin-35, with the source line.
- [ ] `mpc-bridge track bass` shows the Bass track of the current project.
- [ ] `mpc-bridge overview samples/Berlin-35.xpj` makes no SSH connection.
- [ ] `mpc-bridge fetch | xargs mpc-bridge overview` works.
- [ ] `mpc-bridge list` shows all projects on both drives, the open one marked.
- [ ] Fetching an unchanged project twice stores one cached state; 21 different states leave 20.
- [ ] With the MPC off and a cached state, `overview` prints the notice and the cached song, exit 0.
