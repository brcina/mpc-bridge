# 003 CLI: `fetch` and `list` over SSH

**Area:** code · **Version:** v1 · **Depends on:** 012 (commands), 002 (Done) · **Design:** [design.md](design.md)

## Goal

The current project comes straight from the MPC with one command, without copying files by hand.

## Open questions

- None. Both device facts were checked on 2026-11-29 (see D2, D5).

## Requirements

_Grill phase 2026-11-29, complete. Messages translated to English 2026-11-29 (004/D3). Spec check before the build
2026-11-29: commands aligned with 012/D13, gaps in errors, ages and cache closed. Code review 2026-11-30: offline mode
and cache history removed (D8, D10)._

**Decisions**

- **D1** Everything in 003 (`list`, `fetch`, `overview`/`sequence`/`material` against the MPC) only reads. Writing comes with
  005 (deploy) and 008 (notes) and their own rules. Project files (`.xpj`) are **never modified directly over SSH**;
  projects only change through the MPC itself or the official script API (ADR 0001, ADR 0004). — _because_ a file
  overwritten while the project is open gets overwritten again on the next save, or corrupts the project.
- **D2** "The current project" is the project **currently open** on the MPC. — _because_ that is what is being worked on.
  Detected from `/data/Settings/MPC/CurrentProject` (XML, `<VALUE name="lastProjectPath" val="…"/>`): MPC writes the
  path as soon as a project is opened. `val=""` with a new, never-saved project → D3 (002/D2); a missing file counts
  as empty. The value is XML-escaped (`&amp;` …) and is decoded before use. The Lua API has no getter for the open
  project (`mpc.project` only offers Load/Save/New …).
  Verified 2026-11-29: the first save of a new project and "Save As" under a new name both update the path
  immediately. Not yet verified: whether the value is empty after a restart (manual check).
  If the path points to a project that discovery does not find (drive removed, project deleted), the message is
  `Open project "X" not found on the drives (drive removed?).`, exit 1; no other project is shown.
- **D3** The current project is never guessed. If the open project cannot be detected (`CurrentProject` empty, e.g.
  a new, never-saved project), there is no current project: commands without a name show no song but a message with
  the hint to name the project (`list`, `overview <name>`). — _because_ falling back to the most recently modified
  project shows a different song exactly when a new one is being worked on (confirmed by 002/D2: a new project has
  no file at all).
- **D4** Search locations: `Projects/` on every mounted drive and `/nvme/MPC Documents`; additional folders are
  configurable.
- **D5** Host: from the config file, overridable with `MPC_HOST`; no network scan in v1. Default `root@mpc-live-iii.local`:
  the MPC answers mDNS (verified 2026-11-29), so a new IP does not break anything. The SSH host key must be known
  under that name once (setup step).
- **D6** SSH via the system `ssh` binary, not a Node library. — _because_ `~/.ssh/config`, keys and known hosts apply
  automatically and there is no extra dependency (ADR 0002).
- **D7** Only the `.xpj` is transferred (~200 KB), no samples or `[ProjectData]`. — _because_ samples are only needed for v4.
- **D8** One local copy per project, no history. It keeps the size and mtime of the file on the MPC; if discovery
  reports the same, the transfer is skipped (the check rsync uses). — _because_ `fetch` needs a file to print and
  the song commands read a file, and an unchanged project should not be transferred again on every call. A history
  ("what changed since yesterday?") is a later idea (ROADMAP). Changed 2026-11-30 from "the last 20 states per
  project, deduplicated".
- **D9** `overview`/`sequence`/`material` (012/D13) take a file path (local) or a project name (from the MPC);
  without an argument the current project from the MPC is used. New commands: `list`, and `fetch [name]` (downloads
  only, prints the local path). No `--live` flag.
- **D10** MPC unreachable: no song, an offline message with the Wi-Fi hint, exit 3; also with a project name and for
  `list`. A local copy from before is never used in its place. — _because_ the tool is a bridge to the MPC: without
  it there is no current song to talk about, and an old state presented as current makes the assistant talk about
  the past as the present (same reasoning as D3). The offline fallback of the first version produced both errors of
  the device test (a similar cached project chosen, an ssh config error shown as an old song). Changed 2026-11-30
  from "offline mode with cached states".
- **D11** Saved file vs. AutoSave: the newer one wins; the output always says which one (decision taken for 002).
- **D12** Every output states source and age, because unsaved changes are never visible.
- **D13** Config in `~/.config/mpc-bridge/config.json`, local copies in `~/.cache/mpc-bridge/` (XDG). — _because_ the
  tool works from any directory and personal data can never end up in the repo.
- **D14** Name matching: only the exact name (case-insensitive) chooses a project. Names that contain the given text
  are suggested in the not-found message (at most 5), never chosen. — _because_ a unique partial match picks another
  song without a word whenever the meant one does not exist: renamed or deleted (device test 2026-11-29: offline,
  `berlin-35` gave Berlin-35-Test from the cache of the time). Names are short and `list` shows them; the MCP server
  (004) takes no project name. Changed 2026-11-29 from "exact first, then a unique partial match".
- **D15** Same project name on several drives: `list` shows all with their drive; the most recently modified one is
  used. v1 has no syntax to choose a drive. A project with only an AutoSave (no saved file) is still a project, named
  after the file.
- **D16** If the host key is unknown: exit with setup instructions, not the offline message. — _because_ an unknown
  key can also mean a different device answering under that name.
- **D17** Drives are shown as `internal`, their volume label, or `drive 1`, `drive 2` …; the raw mount path never
  appears in output. — _because_ it contains a device identifier.
- **D18** The MPC is only touched on request: one command, one short read. No polling, no background watching, no
  searches beyond the project folders. — _because_ the MPC is a real-time audio device; a repeated `find` over its
  drives made the touchscreen lag (2026-11-29). Further optimisation: 011.

**Non-goals**

- Writing on the MPC, network discovery beyond mDNS, transferring samples.

### Commands (D9)

```
mpc-bridge list
mpc-bridge fetch    [project]
mpc-bridge overview [project|file.xpj]
mpc-bridge sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
mpc-bridge material [project|file.xpj] <scene> [--track a,b] [--steps 16|32]
```

- The **source** argument: one that ends in `.xpj` or names an existing file is a **local file**; nothing is fetched.
  Any other is a **project name** on the MPC; none means the **current project** (D2, D3, D10).
- `overview`, `sequence`, `fetch`: at most one positional, the source.
- `material`: one positional is the scene, in the current project; two are source, then scene.
- Options, defaults and "not found" behave as in 012/D13.
- `fetch`'s argument is always a project name, never a file. `-h`/`--help` prints the usage and exits 0.
- `fetch` prints only the local path of the fetched file on stdout, one line, so it works in scripts
  (`mpc-bridge fetch | xargs -d '\n' mpc-bridge overview`; local paths can contain spaces).

### `list` output (D15, D17)

```
Projects on mpc-live-iii.local (open: Berlin-35)
  ▶ Berlin-35            saved 2026-11-28 11:21                          drive 1
    Berlin-34            saved 2026-11-28 17:39 · AutoSave 2026-11-28 13:11  drive 1
    trap-template        saved 2026-11-28 15:17                          drive 1
    Berlin-35            saved 2026-10-02 19:40                          drive 2
```

- Most recently modified first; `▶` marks the open project.
- Times are local, with the same rule as the source line: `HH:MM` if today, else `YYYY-MM-DD HH:MM`.
- If the open project is not found by discovery, the header says `(open: X, not found on the drives)`; with no open
  project it has no `open` part.

Offline (D10): the offline message on stderr, exit 3, as for every command.

### Source line (D11, D12)

The first line of every song output (`overview`, `sequence`, `material`; for `fetch` on stderr):

```
Source: MPC · Berlin-35 · AutoSave of 14:02 (6 min ago) · drive 1
Source: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1 · newer than AutoSave
Source: file · samples/Berlin-35.xpj · modified 2026-11-28 11:21 (2 days ago)
```

- Times: `HH:MM` if today, else `YYYY-MM-DD HH:MM`, local time (same in `list`). The MPC's mtime is shown as is.
- `newer than AutoSave` appears only when both exist and the saved file is strictly newer (on a tie saved wins, no note).
- Age, rounded down: `just now` (< 1 min, also for times in the future, e.g. a wrong MPC clock), `N min ago`
  (< 60 min), `N h ago` (< 24 h), `1 day ago`, `N days ago`.
- `list` has no source line; its header names the host.

### Configuration (D5, D13)

`~/.config/mpc-bridge/config.json`, optional; every key has a default.

| Key                     | Default                   | Meaning                                                                                          |
| ----------------------- | ------------------------- | ------------------------------------------------------------------------------------------------ |
| `host`                  | `root@mpc-live-iii.local` | SSH destination, anything `ssh` accepts (also a `~/.ssh/config` alias). `MPC_HOST` overrides it. |
| `extraProjectDirs`      | `[]`                      | Additional absolute folders on the MPC to search                                                 |
| `connectTimeoutSeconds` | `5`                       | SSH connect timeout                                                                              |

An unknown key, or a value of the wrong type, is an invalid configuration (exit 2, see the table below).

### Messages and exit codes

`<host>` in the messages is the configured host (D5); the examples use the default.

| Case                                                   | Message (stderr)                                                                                                                       | Exit |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| No name, open project not detectable (D3)              | `No open project detected (new and not saved yet?).`<br>`Name a project: mpc-bridge overview <name> · all projects: mpc-bridge list`   | 1    |
| Open project not found by discovery (D2)               | `Open project "X" not found on the drives (drive removed?).`                                                                           | 1    |
| Name not found, similar names exist (D14)              | `Project "berlin" not found. Similar: Berlin-34, Berlin-35` (more than 5: the first 5 and `…`)                                         | 1    |
| Name not found                                         | `Project "x" not found. mpc-bridge list shows all projects.`                                                                           | 1    |
| Sequence, locator, scene, track or bars not found      | as in 012/D13, naming what exists                                                                                                      | 1    |
| Local file does not exist                              | `File not found: <path>`                                                                                                               | 1    |
| Usage error, invalid config file (also an unknown key) | usage text / file name and problem                                                                                                     | 2    |
| MPC not reachable, any command (D10)                   | `Offline: mpc-live-iii.local not reachable.`<br>`Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?` | 3    |
| Other ssh failure (config error, key type …)           | ssh's own message                                                                                                                      | 3    |
| Host key unknown (D16)                                 | `SSH does not know the host key of mpc-live-iii.local yet.`<br>`Connect once by hand and confirm: ssh root@mpc-live-iii.local`         | 3    |
| SSH login refused (no key)                             | `SSH login to root@mpc-live-iii.local refused: no matching key.`<br>`Copy your key once: ssh-copy-id root@mpc-live-iii.local`          | 3    |
| SSH connection refused                                 | `mpc-live-iii.local refuses SSH connections. Is developer mode enabled?`                                                               | 3    |
| Other failure of the command on the MPC                | its stderr                                                                                                                             | 3    |
| Fetched or local file is not a valid `.xpj`            | file name and problem                                                                                                                  | 4    |

## Acceptance criteria

- [ ] `mpc-bridge overview` with the MPC on and Berlin-35 open shows Berlin-35, with the source line.
- [ ] `mpc-bridge sequence --track bass` shows the Bass track of the current project; `mpc-bridge material 1` shows
      scene 1 of the current project.
- [ ] `mpc-bridge overview samples/Berlin-35.xpj` makes no SSH connection.
- [ ] `mpc-bridge fetch | xargs -d '\n' mpc-bridge overview` works.
- [ ] `mpc-bridge list` shows all projects on both drives, the open one marked.
- [ ] Fetching an unchanged project twice transfers it once; after a save on the MPC it is transferred again.
- [ ] With the MPC off, `overview`, `overview berlin-35`, `fetch` and `list` show the offline message, exit 3, and no
      song, also after an earlier `fetch`.
- [ ] With a new, unsaved project open, `overview` shows the "No open project" message, not another project.
- [ ] Manual: after a restart of the MPC, check what `CurrentProject` holds and whether `overview` behaves per D2/D3.
- [ ] `list` shows drive labels (or `drive N`) that match the drives on the MPC; no mount path in any output.
- [ ] `list` and `overview` do not make the MPC's touchscreen lag (D18).
- [ ] With an unknown host key, `overview` shows the setup message, exit 3 (D16).
