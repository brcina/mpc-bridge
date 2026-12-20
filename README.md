# mpc-mate

**The bridge between your AI assistant and your Akai MPC.** It lets the assistant see the song you are working on, so
you can talk about it, and lets it write new clips (never over yours).

Makes the content of a song on an **Akai MPC** readable for an AI assistant: tracks, programs, pads, sequences,
clips and **notes**. While working on the MPC you can talk to the assistant about composition, arrangement, harmony
and groove, and the assistant knows what is actually in the song.
It connects through the open Model Context Protocol (MCP) and a CLI, so it works with any MCP-capable assistant.

> Unofficial. Not affiliated with, endorsed by or sponsored by Akai Professional or inMusic. "MPC" and "Akai" are
> trademarks of their owners and are used here only to say which device the tool works with.

```
User:       The bassline in scene 1 feels too busy, what do you think?
Assistant:  (reads the song) The bass plays C#2 on every eighth and hits almost every kick on beats 1 and 3.
            Leave out beat 1 and come in on 1.2.480 instead; that gives the kick room …
```

**Status:** v1 in progress. Reading and rendering project files works, locally and fetched from the MPC over SSH
(CLI), and an MCP server lets an assistant read the open song. Progress: [ROADMAP.md](ROADMAP.md).

Tested with an MPC Live III on MPC OS 3.10.1. Unofficial, not affiliated with Akai/inMusic.

## Why this project exists

Two reasons. The tool itself: talking about a song with an assistant that knows what is in it. And the way it is made:
the project is also an experiment with AI-assisted programming, in particular spec-driven development. Every feature
starts as a written spec (requirements, design, manual test), an AI assistant builds it against that spec, and a
human reviews and decides. The workflow is described in [CONTRIBUTING.md](CONTRIBUTING.md) and
[docs/workflow.md](docs/workflow.md); the decisions are in [docs/adr/](docs/adr/README.md), and every spec in
[specs/](specs/README.md) stays as the record of why things are the way they are.

## How it works

```
MPC (developer mode, SSH)
  └─ saved project (.xpj), or a copy the script saves to /nvme/mpc-mate
        │ SSH (list, fetch, copy)
        ▼
Computer
 ├─ xpj.ts     gzip → 5 header lines → JSON
 ├─ parse.ts   JSON → song model (model.ts): tracks, pads, sequences, arrangement, locators, scenes, notes
 ├─ render.ts  text for the assistant: overview, notes per bar with chords, drum grid
 ├─ sound.ts   "Pad sound" block: sample length, trigger mode, mute groups per pad
 ├─ samples.ts sample files of a project (WAV headers from `<name>_[ProjectData]`), cached
 ├─ wav.ts     WAV header → sample rate and frames
 ├─ channel.ts commands to the script on the MPC: ping, save a copy
 ├─ CLI        mpc-mate list | fetch | overview | sequence | material | ping
 └─ MCP        mpc-mate mcp: get_overview, get_sequence, get_material for the assistant
```

The `.xpj` of MPC OS 3.x is compressed JSON containing every note. Reading it needs no code on the MPC and no script
signing ([ADR 0001](docs/adr/0001-read-xpj-over-ssh.md)). Format: [docs/xpj-format.md](docs/xpj-format.md).

| Version | Content                                                                          |
| ------- | -------------------------------------------------------------------------------- |
| **v1**  | Save → fetch `.xpj` over SSH → CLI + MCP server                                  |
| **v2**  | Lua script on the MPC: export on request (no saving), write notes into new clips |
| **v3**  | Live state: selected track, playing clips, transport, Q-Links                    |
| **v4**  | Mixdown analysis                                                                 |

## Requirements

- **Node.js ≥ 24** (runs TypeScript directly, no build step)
- To access the MPC: MPC OS ≥ 3.10.1 with **developer mode**, MPC and computer on the same network
  (not a guest Wi-Fi; client isolation blocks SSH there)

## Installation

```sh
git clone https://github.com/brcina/mpc-mate.git && cd mpc-mate
npm install
```

With nvm: `nvm use` (the version is in `.nvmrc`); `nvm alias default 24` once makes it the default in every new
shell.

## Use with an AI assistant

`mpc-mate mcp` starts a local MCP server on stdio. Set it up once, with `mpc-mate` on the `PATH` (`npm link` in
the clone):

```sh
claude mcp add mpc-mate -- mpc-mate mcp
# without npm link:
claude mcp add mpc-mate -- node <path-to-clone>/src/cli.ts mcp
```

The `mpc-mate` command starts with `#!/usr/bin/env node`, so `node` must be on the `PATH` of the program that
starts the server. Claude Code started from a shell has it. A GUI client such as Claude Desktop often has no `node`
(with nvm it is not on the system `PATH`); use the absolute path to `node` there, and for Claude Code as a robust
alternative:

```sh
claude mcp add mpc-mate -- "$(nvm which 24)" <path-to-clone>/src/cli.ts mcp
```

In the configuration of Claude Desktop (and other MCP clients) the same as JSON:

```json
{
  "mcpServers": {
    "mpc-mate": { "command": "<absolute path to node>", "args": ["<path-to-clone>/src/cli.ts", "mcp"] }
  }
}
```

The assistant gets three read-only tools for the project **open on the MPC** and two that write ([below](#writing-clips)); each call asks the MPC (one short SSH call; for the open project the script saves a copy, which shows a short modal on the MPC and blocks its screen for about a second; for other projects a transfer only if the file changed) and starts with the source line. In the [read-only mode](#read-only-mode) it
starts with a notice before that, and the assistant sees only what is saved:

- `get_overview`: tempo, key (Pad Perform), sequences with locators and tracks, material scenes; no notes.
- `get_sequence`: the notes of a sequence, narrowed by `locator` or `bars`, `tracks` and, for one drum kit, `pads`; a
  sequence over 16 bars returns its locators until a range is chosen.
- `get_material`: the notes of the clips in a clip-matrix scene, narrowed by `tracks`, `bars` (numbered as the result
  shows them) and, for one drum kit, `pads`. With one track in `tracks` it gives that track's clip in the scene alone.

`pads` takes pad labels (`A01`) or exact names from an earlier result (`Kick`, or the name of a sample on the pad); a
partial name is not found. It needs exactly one drum kit in `tracks`.

For a drum kit with `pads` (or any kit in a sequence or material result) the result ends with a "Pad sound" block: per
pad how long its sample sounds, from which bar it sounds into the shown bars, trigger mode, voices, mute groups, and
the sample's key and tempo. Lengths come from the WAV headers in `<name>_[ProjectData]` on the MPC: one more SSH call
reads them, and the result is cached next to the local copy as `*.samples.json`. A local `.xpj` looks for
`<name>_[ProjectData]` next to itself; a `.xpj` from `fetch` alone has no such folder and gives "Sample lengths
unknown".

The tool results are the text the CLI prints for the same arguments. If the MPC is not reachable, no project is open
or the SSH setup is missing, the tool returns that message as an error; a song from an earlier read is never served.

Example question: "What is in the song right now, and what could the bass do in the chorus?"

Everything the assistant is told (server instructions, tool descriptions, parameters):
[docs/assistant-interface.md](docs/assistant-interface.md), generated by `npm run docs`.

**What is not read** (the assistant is told where this matters):

- Settings inside plugins and outside gear: an octave or tuning set in a preset or on a synth. Results name these
  tracks in a "Pitch not read" line, and the assistant asks before giving register advice.
- Keygroup zones and per-keygroup tuning; only the keygroup's Global transpose counts.
- Envelopes: a pad's length is that of its sample (trimmed, sliced and tuned as set), envelopes are ignored. Without
  the sample folder no length is known at all.
- Seven Pad Perform scales the MPC does not save (see [Key and scales](#key-and-scales)).
- Mixer, effects, routing and automation (automation events are only counted).
- Song mode and audio tracks.
- Anything not saved, unless the [script](#the-script-on-the-mpc) is installed: without it the open project gives no song, unless the [read-only mode](#read-only-mode) is on, which reads the file as last saved.

Details: [file format, not evaluated yet](docs/xpj-format.md#8-not-evaluated-yet); known gaps with a plan:
[Follow-ups](ROADMAP.md#follow-ups).

**Privacy:** what the tools return is sent to the provider of the AI assistant in use, as part of the conversation: the
notes of the open song, all its names (project, sequences, scenes, locators, clips, tracks, samples, plugins, presets)
and the drive label; error messages can contain the SSH host or the path of the config file.

## Usage

```sh
node src/cli.ts list                                                     # projects on the MPC, the open one marked
node src/cli.ts fetch    [project]                                       # copy the project to a local file, print its path
node src/cli.ts ping                                                     # does the script on the MPC answer?
node src/cli.ts overview [project|file.xpj]                              # sequences, locators, key, material
node src/cli.ts sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--pad a,b] [--steps 16|32]
node src/cli.ts material [project|file.xpj] <scene> [--bars 3-4] [--track a,b] [--pad a,b] [--steps 16|32]   # clips of a scene
node src/cli.ts write <notes.json> --track <name> --scene <n> [--bars <n> | --copy-of <track>:<scene>] [--name <text>]   # a new clip with notes (changes the MPC)
node src/cli.ts take-back                                                # take the clip `write` made last back, if nothing else happened
node src/cli.ts script build <source.lua> [--out folder] [--salt-file file]   # sign a Lua device script (no MPC needed)
node src/cli.ts script deploy <build/name.lua> [--restart]                # copy a built script to the MPC
node src/cli.ts script remove [--restart]                                # take it off the MPC again
node src/cli.ts mcp                                                      # MCP server on stdio (see above)
```

`npm link` puts the command `mpc-mate` on the PATH, as `npm install -g` would; after that `mpc-mate list` works
from any folder.

**Project names.** Without an argument the project currently open on the MPC is used; it is never guessed. A name is
matched exactly, case-insensitively; an unknown name lists similar ones (`berlin` → Berlin-34, Berlin-35) but never
picks one. An argument ending in `.xpj`, or naming an existing file, is read locally and makes no SSH connection.
Every song output starts with a source line that says where the song came from and how old that state is, for example
`Source: MPC · Berlin-35 · AutoSave of 14:02 (6 min ago) · drive 1`. The newer of the saved file and its AutoSave is
used. For the open project the [script](#the-script-on-the-mpc) comes first.

`sequence` shows the arrangement of a sequence (default: the one selected on the MPC). A sequence over 16 bars needs
`--locator` (name or slot 1–6) or `--bars` (`17` or `17-32`, 1-based); without them it lists its length and locators.
`material` shows the clips of a scene (number or name); `--bars` cuts each clip to the bars asked, numbered as the output
shows them. `--pad` (labels or exact names, comma-separated) needs exactly one `--track` that is a drum kit. `--help` lists commands and options. Tracks are selected by number (as on the MPC, starting
at 1) or by name (also partial, case-insensitive). Unknown names exit with status 1 and list what exists.

`fetch` prints only the local path, so it chains: `node src/cli.ts fetch | xargs -d '\n' node src/cli.ts overview`.
Each project has one local copy under `~/.cache/mpc-mate/`; it is transferred again only when the file on the MPC
changed (size or time). Every command needs the MPC: when it is unreachable there is no song, only a message (exit 3);
a copy from before is never used instead.

The open project is the exception in one respect: without a copy of the script it gives no song (see below), unless the read-only mode is on.

### The script on the MPC

With the script of `mpc-mate` installed, reading the open project (with or without its name) shows its unsaved state:
the script saves a copy to `/nvme/mpc-mate` on the internal SSD of the MPC (not in its memory), the computer fetches it and the copy is deleted again. The
project of the user is not changed, undo history and the question about unsaved changes stay. The source line then says
`copy of 14:02 (just now)`. Also a project that was never saved can be read this way (`unsaved project`).

Install it once (salt and restart as described below):

```sh
node src/cli.ts script build script/mpcmate.lua
node src/cli.ts script deploy build/mpcmate.lua --restart    # closes the open project, save first
node src/cli.ts ping
```

No copy is taken while the MPC plays or records, while a dialog or menu is open, or when the script is not installed,
does not answer or is outdated. Then there is **no content**, only the reason with what helps, for example
`No copy of the open project Berlin-35: MPC is playing.` An older state is never given as the current one. A copy
younger than `copyMaxAgeSeconds` is used again, so several reads for one question save once; after the project is loaded
again or the app has started again, older copies are not used.

### Writing clips

`write` makes a **new clip with notes** in an empty slot of the open project; the same as the MCP tool `write_clip`
(the assistant offers it and writes only after you agree, [spec 008](specs/008-write-notes/requirements.md)). The notes
are a JSON list `[{ "note": 60, "start": 0, "length": 1, "velocity": 100 }, …]`: note 0 to 127, start and length in
quarter notes from the start of the clip, velocity 1 to 127. Rules in short:

- Only into an **empty slot**, named by track (exact name) and scene (as the MPC shows it, from 1); an occupied slot is
  refused and the free scenes are named. A clip of yours is never changed; a variation is `--copy-of`, a copy with the
  notes added, under a name of its own.
- Plugin tracks in 4/4 only so far; 1 to 16 bars. Every note starts and ends inside the clip.
- Only while the MPC stands still (no playback, recording or dialog); every write takes a new copy first.
- The selection on the MPC is put back afterwards; the view may switch.
- `take-back` removes the last write in one step, but only when nothing else happened since (no Undo, no other change,
  no restart of the app); otherwise undo it by hand on the MPC. It is best effort, see
  [008/D15](specs/008-write-notes/requirements.md).
- Not in the [read-only mode](#read-only-mode).

The script on the MPC has to be the current one (protocol 3): build and deploy it again after an update of mpc-mate.

### Read-only mode

Without the script, or if you want to read while the MPC plays, set `"readOnly": true` in the configuration. The open
project is then read from its saved file or the AutoSave, whichever is newer, and no copy is asked for. Every result for the open project starts with `READ-ONLY MODE: unsaved changes are not visible and no clips can be written`. The configuration is read on
every call, so no restart is needed to switch. `list`, other projects and local files are the same in both modes. A
project that was never saved cannot be read in this mode.

The script looks once a second for a command from the computer. What this and saving large projects cost the MPC is not
measured yet ([031](specs/031-load-test/requirements.md)).

`script build` is the one command that does not touch the MPC. It signs a Lua script, so the MPC app
accepts it as a device script: `<name>.lua` and a template `<name>.ini.in` (with `checksum=PLACEHOLDER`) go in,
`build/<name>.lua` (a copy of the source) and `build/<name>.ini` come out. The signature needs the script-signing salt of your own MPC, read
from `--salt-file`, else the environment variable `MPC_SALT`, else the file `~/.config/mpc-mate/salt` (mode 0600).
The salt belongs to Akai and is never printed or committed ([ADR 0005](docs/adr/0005-signing-salt-stays-local.md)).
The build refuses what the loader would skip silently (a wrong `scriptVersion`, a missing `[info]` line) and checks the
syntax with `luac` when it is installed.

`script deploy` copies the two built files to the internal drive of the MPC, into `MPC Documents/Devices/mpc-mate/`.
That folder holds one script: whatever was in it before is deleted first. `script remove` deletes the folder. No other
folder on the MPC is written. The MPC app reads scripts only when it starts, and a restart closes the open project, so
neither command restarts it on its own: save the project, then add `--restart`. `deploy --restart` waits up to 30 seconds
for the first line of the script and shows it; a script that stays silent is an error (exit 1).

**After a firmware update** the app may skip the script, because the salt can change. Read the salt again
([find_salt.py](specs/005-script-signing/tools/README.md)), then `script build` and `script deploy --restart`.

Exit codes: 0 ok, 1 not found or a problem with a script, 2 usage or invalid configuration, 3 MPC not reachable or SSH problem, 4 invalid `.xpj`,
5 local error (a file on this computer cannot be read or written) or an unexpected error.

### Key and scales

The key of a song comes from Pad Perform (root and scale), from a tag in a name, and as an estimate from the notes; all
are hints, not rules.

**Scales the MPC does not save.** With Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop or Whole Tone set
in Pad Perform, the MPC writes "Chromatic" into the project and reloads it with Chromatic (checked on MPC 3.10,
2026-12-11). So "Chromatic" in the file gives `key unknown`. The other scales are saved.

**Key tag in a name.** To state the key of a sequence or scene anyway, put it between `##` in its name (the MPC's
keyboard has no square brackets; `[...]` works too where it can be typed):

```
Verse ##C# Hungarian Gypsy##
Bridge ##A Dorian##
Chorus ##Eb Major##
```

Root as on the MPC (`C`, `C#`, …, `B`; flats like `Eb` are accepted), then the scale name as in the Pad Perform list, case-insensitive; the space after the root may be left out. The tag applies to that sequence or scene and goes before Pad Perform, so a bridge can have its own
scale. A tag that cannot be read is shown as such. Names without `##…##` or `[…]` are never read as a key.

Scale names the tag accepts, with their notes in semitones from the root:

| Scale            | Notes            | Scale           | Notes          |
| ---------------- | ---------------- | --------------- | -------------- |
| Major            | 0 2 4 5 7 9 11   | Dorian          | 0 2 3 5 7 9 10 |
| Natural Minor    | 0 2 3 5 7 8 10   | Phrygian        | 0 1 3 5 7 8 10 |
| Aeolian          | 0 2 3 5 7 8 10   | Lydian          | 0 2 4 6 7 9 11 |
| Harmonic Minor   | 0 2 3 5 7 8 11   | Mixolydian      | 0 2 4 5 7 9 10 |
| Melodic Minor    | 0 2 3 5 7 9 11   | Locrian         | 0 1 3 5 6 8 10 |
| Pentatonic Major | 0 2 4 7 9        | Flamenco        | 0 1 4 5 7 8 11 |
| Pentatonic Minor | 0 3 5 7 10       | Gypsy           | 0 2 3 6 7 8 10 |
| Blues            | 0 3 5 6 7 10     | Hungarian Gypsy | 0 2 3 6 7 8 11 |
| Whole Tone       | 0 2 4 6 8 10     | Persian         | 0 1 4 5 6 8 11 |
| Major Bebop      | 0 2 4 5 7 8 9 11 |                 |                |

The notes of the seven unsaved scales were recorded from the MPC's pads; Blues as the MPC plays it was not checked.
Whether a long tag fits the MPC's name length is not checked either.

**Notes fit.** Where there are enough notes, a line lists the scales and roots that hold every note played, e.g.
`notes fit: C Hungarian Gypsy, G Persian (+3 more)`. Several fits stay visible; the tool does not pick one.

### Connecting to the MPC

Only the system `ssh` is used (`~/.ssh/config`, keys and known hosts apply). The default host is
`root@mpc-live-iii.local` (the MPC answers mDNS). Once per computer, under that name:

```sh
ssh root@mpc-live-iii.local        # confirm the host key
ssh-copy-id root@mpc-live-iii.local
```

SSH stores the host key per name. If it was confirmed only for the IP (`ssh root@<MPC-IP>`), the tool stops with
"SSH does not know the host key of mpc-live-iii.local yet". Either confirm it once under the name as above, or connect
by IP in `~/.config/mpc-mate/config.json` (for a single call: `MPC_HOST=root@<MPC-IP>`):

```json
{ "host": "root@<MPC-IP>" }
```

The IP can change when the router assigns a new one; the name stays.

Optional configuration in `~/.config/mpc-mate/config.json`; every key has a default, `MPC_HOST` overrides `host`:

| Key                     | Default                   | Meaning                                          |
| ----------------------- | ------------------------- | ------------------------------------------------ |
| `host`                  | `root@mpc-live-iii.local` | SSH destination, also a `~/.ssh/config` alias    |
| `extraProjectDirs`      | `[]`                      | Additional absolute folders on the MPC to search |
| `connectTimeoutSeconds` | `5`                       | SSH connect timeout                              |
| `copyMaxAgeSeconds`     | `30`                      | How long a copy is used again; `0` saves always  |
| `readOnly`              | `false`                   | Read the open project from its file (no copy)    |

Projects are searched in `Projects/` on every mounted drive and in `/nvme/MPC Documents`. The tool reads
only when a command runs (no polling). It writes with `script deploy` and `script remove`, and reading the open
project has the script save a copy to `/nvme/mpc-mate`; the computer writes a command file to `/tmp/mpc-mate`. Both are deleted right after; only the empty lock file `/tmp/mpc-mate.lock` stays (memory, gone with a restart).

### Preparing the MPC (developer mode)

Preferences → Info, then tap: the **Version** value 3×, the **Serial number** value 2×, the **Firmware version**
value 1×. Then `ssh root@<MPC-IP>` (IP under Preferences → Wi-Fi). Note: root SSH **without a password**; use it only
on your own network and switch it off before travelling ([spec 001](specs/001-secure-ssh/requirements.md)).

## Development

```sh
npm test            # tests
npm run typecheck   # type check
npm run docs        # regenerate docs/assistant-interface.md after changing texts in src/mcp.ts
npm run lua-api     # regenerate docs/lua-api/reference.md after changing notes.json or api.json
npm run new-spec    # next free spec number; with "-- short-title" it creates the spec folder
```

Workflow (specs, ADRs), conventions and rules for contributions: [CONTRIBUTING.md](CONTRIBUTING.md).
Notes for AI assistants: [AGENTS.md](AGENTS.md).

### Project structure

```
mpc-mate/
├─ src/
│  ├─ xpj.ts       decode .xpj (gzip, header, JSON)
│  ├─ config.ts    config file, XDG paths
│  ├─ ssh.ts       running ssh, failure classification, quoting
│  ├─ device.ts    reading from the MPC: discovery, transfer, sample headers
│  ├─ projects.ts  project list from discovery, AutoSave pairing, name matching
│  ├─ channel.ts   commands to the script on the MPC
│  ├─ copy.ts      the local copies of projects read from the MPC
│  ├─ source.ts    source argument, source line, project list
│  ├─ errors.ts    typed errors
│  ├─ current.ts   the open project, parsed once per content
│  ├─ views.ts     overview/sequence/material text shared by CLI and MCP
│  ├─ messages.ts  error messages for CLI and MCP
│  ├─ mcp.ts       MCP server, instructions and tool texts
│  ├─ raw.ts       loose types for the raw JSON
│  ├─ model.ts     song model + helpers (audible notes, positions, note names)
│  ├─ parse.ts     raw JSON → song model
│  ├─ content.ts   clip identity: same notes on several tracks
│  ├─ pads.ts      drum pads: names, grid labels, selection
│  ├─ range.ts     bar ranges by locator or bar numbers
│  ├─ theory.ts    key estimate, chord names, note lengths
│  ├─ render.ts    text output (for assistants and the terminal)
│  ├─ sound.ts     "Pad sound" block: lengths, trigger mode, mute groups
│  ├─ samples.ts   sample files of a project: WAV headers, cache
│  ├─ wav.ts       WAV header → rate and frames
│  ├─ script.ts    build and sign a Lua device script
│  ├─ deploy.ts    install a built script on the MPC, remove it, restart the app
│  └─ cli.ts       command line
├─ script/         the Lua script that runs on the MPC, and its .ini template
├─ scripts/        generated documents (npm run docs, npm run lua-api), new specs (npm run new-spec)
│  ├─ docs/        docs/assistant-interface.md from the tool texts
│  ├─ lua-api/     the Lua API reference: *.py read it from the MPC program, reference.ts builds the document
│  └─ specs/       next spec number and folder from the template
├─ test/           node:test, fixtures/ with real projects
├─ specs/          one folder per piece of work: requirements, design
├─ docs/adr/       architecture decisions
├─ docs/           xpj-format.md, research.md, assistant-interface.md (generated)
│  └─ lua-api/     Lua API of the MPC: README.md, reference.md (generated)
└─ samples/        your own .xpj files for testing (not in git)
```

## Security and privacy

- Developer mode opens root SSH without a password: only on your own network.
- Later Lua scripts need a signing salt read from your own MPC. It is never committed or published, and neither are
  Akai binaries ([ADR 0005](docs/adr/0005-signing-salt-stays-local.md)).
- Own songs (`samples/`, `.cache/`) stay local; only the test projects in `test/fixtures/` are in the repo.

## References

External repos used for reading, cloned next to this repo in `../refs/` (not part of it):

| Repo                           | Used for                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `mpc-sdk`                      | Official SDK of inMusic (MPC 3.11): Lua API, file formats, plugins, presets; first place to look |
| `MPC-project-file-definitions` | Docs of the `.xpj` format (OS 3.7+)                                                              |
| `mpfree`                       | `tools/mpc-import/inspect-xpj.py`: Python reference for reading `.xpj`                           |
| `padporter`                    | `core/src/XpjReader.cpp`: `.xpj` → MIDI (C++)                                                    |
| `mpcsample`                    | `.xpj` codec (TypeScript)                                                                        |
| `mpc-controllers`              | Lua controller script API (3.10), limits, findings                                               |
| `mpc-clip-bridge`              | Addin that reads and edits clips in the running app ([029](specs/029-read-notes-from-app/))      |
| `mpc-launchpad-pro-mk3`        | Complete Lua API dump                                                                            |
| `mpc-plugin-builder-sdk`       | Official plugin SDK, SSH patterns                                                                |
| `mpc-vst-plugins`              | MPC OS internals, plugin manager                                                                 |
| `mpc-remote-screen`            | Remote screen viewer                                                                             |
| `az0x-open-source`             | GPL sources of the MPC Linux environment                                                         |

## License

[MIT](LICENSE). Akai, MPC and inMusic are trademarks of their respective owners; this project is unofficial.
