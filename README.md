# mpc-mate

**The bridge between your AI assistant and your Akai MPC.** It lets the assistant see the song you are working on, so
you can talk about it, and lets it write new clips.

> Unofficial. Not affiliated with, endorsed by or sponsored by Akai Professional or inMusic. "MPC" and "Akai" are
> trademarks of their owners and are used here only to say which device the tool works with.

```
User:       The bassline in scene 1 feels too busy, what do you think?
Assistant:  (reads the song) The bass plays C#2 on every eighth and hits almost every kick on beats 1 and 3.
            Leave out beat 1 and come in on 1.2.480 instead; that gives the kick room …
```

The assistant sees tracks, programs, pads, sequences, clips and **notes** of the song open on the MPC, and talks about
composition, arrangement, harmony and groove with you. It connects through the open Model Context Protocol (MCP) and a
CLI, so it works with any MCP-capable assistant.

**Status:** v1 works: reading the open project, locally and over SSH, as CLI and MCP server; writing new clips through a
small script on the MPC. Progress: [ROADMAP.md](ROADMAP.md). Reading projects was tested with an MPC Live III on MPC OS 3.10.1; the script on the MPC needs 3.11 (checked on 3.11.0.12).

**The script (MPC 3.11):** switch on **Enable Enhancements** and **Unverified Controller Scripts** in Preferences. The script needs no
signing key; its `.ini` names the DIN ports of the Live III (for another model change the port names). A new version of the script
is loaded by `mpc-mate script deploy` without a restart, the open project stays open; the reload loads every unsigned script
on the MPC again. MPC 3.10 only reads projects. Details: [docs/script.md](docs/script.md).

> **Coming change ([035](specs/035-faster-commands/requirements.md), not built yet):** the commands to the script (state,
> write, reading the unsaved project, reload) will go over the **USB cable** as MIDI instead of over SSH, in well under a
> second. They will then need the USB cable and **Linux**. On macOS and Windows only saved projects can be read until a
> later version; the commands that work there today over SSH go away.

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
 ├─ reads the .xpj (compressed JSON with every note) and builds a song model
 ├─ CLI   mpc-mate list | fetch | overview | sequence | material | write | state | ping
 └─ MCP   mpc-mate mcp: get_overview, get_current_state, get_sequence, get_material, write_clip, take_back_clip
```

Reading needs no code on the MPC ([ADR 0001](docs/adr/0001-read-xpj-over-ssh.md)). For the project that is open right
now, including what is not saved yet, and for writing clips, a small Lua script runs on the MPC
([docs/script.md](docs/script.md)).

| Version | Content                                                                          |
| ------- | -------------------------------------------------------------------------------- |
| **v1**  | Save → fetch `.xpj` over SSH → CLI + MCP server                                  |
| **v2**  | Lua script on the MPC: export on request (no saving), write notes into new clips |
| **v3**  | Current state: selected clip and track, started clips, transport                 |
| **v4**  | Mixdown analysis                                                                 |

## Quick start

You need Node.js ≥ 24 and an MPC with developer mode on the same network as your computer.

1. Install: `git clone https://github.com/brcina/mpc-mate.git && cd mpc-mate && npm install && npm link`
2. Prepare the MPC and the SSH connection once: [docs/setup.md](docs/setup.md).
3. Add it to your assistant, for Claude Code: `claude mcp add mpc-mate -- mpc-mate mcp`
4. Ask: "What is in the song right now, and what could the bass do in the chorus?"

## Where to read on

| You want to …                                          | Read                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| Install, set up SSH, connect an assistant              | [docs/setup.md](docs/setup.md)                               |
| Know what the assistant gets, use the CLI, write clips | [docs/usage.md](docs/usage.md)                               |
| See how the parts fit together                         | [docs/architecture.md](docs/architecture.md)                 |
| Read the unsaved project, install or remove the script | [docs/script.md](docs/script.md)                             |
| Understand key, scale tags and "notes fit"             | [docs/key-and-scales.md](docs/key-and-scales.md)             |
| Know exactly what the assistant is told                | [docs/assistant-interface.md](docs/assistant-interface.md)   |
| Read the project file format                           | [docs/xpj-format.md](docs/xpj-format.md)                     |
| Look up the Lua API of the MPC                         | [docs/lua-api/](docs/lua-api/README.md)                      |
| Change the code, see the layout, external references   | [docs/development.md](docs/development.md)                   |
| Contribute, see how work is planned                    | [CONTRIBUTING.md](CONTRIBUTING.md), [ROADMAP.md](ROADMAP.md) |

## Security and privacy

- Developer mode opens root SSH without a password: only on your own network.
- What the tools return is sent to the provider of the AI assistant in use, as part of the conversation: the notes of
  the open song and all its names. Details: [docs/usage.md](docs/usage.md#what-the-assistant-gets).
- Own songs (`samples/`, `.cache/`) stay local; only the test projects in `test/fixtures/` are in the repo.
- The script needs no signing key any more (MPC 3.11, [ADR 0011](docs/adr/0011-scripts-without-signature-reload-by-setting.md)).

## License

[MIT](LICENSE). Akai, MPC and inMusic are trademarks of their respective owners; this project is unofficial.
