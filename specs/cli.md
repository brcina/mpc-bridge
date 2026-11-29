# CLI

The `mpc-bridge` command line: commands, arguments, options, output streams and exit codes.
How projects are found, chosen and cached is in [`fetching.md`](fetching.md).
Tickets: 003. Terms as in the [glossary](../GLOSSARY.md). User-facing text is German (see ticket 004 for the open
language question); the messages below are normative.

## 1. Commands (source: 003/D9)

```
mpc-bridge list
mpc-bridge fetch    [project]
mpc-bridge overview [project|file.xpj]          [--seq N]
mpc-bridge track    [project|file.xpj] <track>  [--seq N] [--steps 16|32]
mpc-bridge tracks   [project|file.xpj]          [--seq N] [--steps 16|32]
mpc-bridge --help
```

| Command | Does |
|---|---|
| `list` | Lists every project on the MPC (§3) |
| `fetch` | Fetches a project into the cache and prints its local path |
| `overview` | Song overview: tempo, sequences, tracks, key estimate |
| `track` | One track in detail: notes, or a step grid for drum tracks |
| `tracks` | Every musical track in detail (buses and outputs left out) |

**Acceptance**
- [ ] `mpc-bridge overview` with the MPC on and Berlin-35 open shows Berlin-35.
- [ ] `mpc-bridge track bass` shows the Bass track of the current project.
- [ ] `mpc-bridge overview samples/Berlin-35.xpj` makes no SSH connection.
- [ ] `mpc-bridge fetch | xargs mpc-bridge overview` works.

## 2. Arguments and options

**Source argument** (`overview`, `track`, `tracks`, `fetch`)
- An argument that ends in `.xpj` or names an existing file is a **local file**; nothing is fetched.
- Any other argument is a **project name** on the MPC ([`fetching.md`](fetching.md) §3).
- No source argument means the **current project** on the MPC ([`fetching.md`](fetching.md) §3).
- `fetch` accepts only a project name or nothing.

**`track` positionals**
- One positional: it is the track; the source is the current project.
- Two positionals: source, then track.
- A track is given by number (1-based) or name (exact, prefix, substring; case-insensitive).

**Options**

| Option | Commands | Meaning |
|---|---|---|
| `--seq N` | `overview`, `track`, `tracks` | Sequence by number (1-based) or name; default is the sequence selected at save time |
| `--steps 16\|32` | `track`, `tracks` | Resolution of the drum step grid; default chosen from the notes |
| `--help`, `-h` | all | Usage text on stdout, exit 0 |

## 3. `list` format

Every project found on the MPC, most recently modified first:

```
Projekte auf mpc-live-iii.local (geöffnet: Berlin-35)
  ▶ Berlin-35            gespeichert 28.11. 11:21                     Laufwerk 1
    Berlin-34            gespeichert 28.11. 17:39 · AutoSave 28.11. 13:11  Laufwerk 1
    trap-template        gespeichert 28.11. 15:17                     Laufwerk 1
    Berlin-35            gespeichert 02.10. 19:40                     Laufwerk 2
```

- `▶` marks the open project.
- Columns: name, saved time, AutoSave time if one exists, drive label ([`fetching.md`](fetching.md) §2).
- Time format as in the source line ([`fetching.md`](fetching.md) §5).
- If the MPC is unreachable, `list` fails; it does not fall back to the cache.

## 4. Output streams

- **stdout** carries the result only: the song text, the `list` table, or the cache path from `fetch` (one line,
  nothing else, so it can be used in scripts).
- **stderr** carries notices and errors.
- The source line ([`fetching.md`](fetching.md) §5) is the first line of stdout for `overview`, `track` and
  `tracks`; for `fetch` it goes to stderr.

## 5. Exit codes

| Code | Meaning | Fetching error ([`fetching.md`](fetching.md) §6) |
|---|---|---|
| 0 | OK (also when falling back to the cache) | – |
| 1 | Not found or ambiguous (project, track, sequence) | not found, ambiguous |
| 2 | Usage error, invalid config | config error |
| 3 | MPC not reachable and nothing cached, or host key unknown | unreachable |
| 4 | Fetched file is not a valid `.xpj` | invalid file |
