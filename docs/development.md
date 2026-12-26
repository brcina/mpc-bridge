# Development

```sh
npm test            # tests
npm run typecheck   # type check
npm run docs        # regenerate docs/assistant-interface.md after changing texts in src/mcp.ts
npm run lua-api     # regenerate docs/lua-api/reference.md after changing notes.json or api.json
npm run new-spec    # next free spec number; with "-- short-title" it creates the spec folder
```

Workflow (specs, ADRs), conventions and rules for contributions: [CONTRIBUTING.md](../CONTRIBUTING.md).
Notes for AI assistants: [AGENTS.md](../AGENTS.md).

## Project structure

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
│  ├─ script.ts    what a built Lua device script must look like
│  ├─ install.ts   install a built script on the MPC, remove it, restart the app
│  └─ cli.ts       command line
├─ src/mpc/        the Lua script that runs on the MPC, and its .ini template
├─ tools/          generated documents (npm run docs, npm run lua-api), new specs (npm run new-spec), the build of the Lua script (npm run build-script)
│  ├─ docs/        docs/assistant-interface.md from the tool texts
│  ├─ lua-api/     the Lua API reference: *.py read it from the MPC program, reference.ts builds the document
│  ├─ script/      builds the Lua script
│  └─ specs/       next spec number and folder from the template
├─ test/           node:test, fixtures/ with real projects
├─ specs/          one folder per piece of work: requirements, design
├─ docs/adr/       architecture decisions
├─ docs/           xpj-format.md, research.md, assistant-interface.md (generated)
│  └─ lua-api/     Lua API of the MPC: README.md, reference.md (generated)
└─ samples/        your own .xpj files for testing (not in git)
```

## Checking the controller script

inMusic ships a static checker with the SDK: `features/code/midi-controller-scripts/skills/write-mpc-controller-script/check_controller_script.py`.
It checks the `.ini` and the Lua file (syntax, all seven callbacks, a stopped timer, API names against the SDK
reference). It does not run the script and writes nothing. It needs the whole SDK folder, as it reads the API reference
next to it:

```sh
git clone https://github.com/inmusic-software/mpc-sdk
python3 -I mpc-sdk/features/code/midi-controller-scripts/skills/write-mpc-controller-script/check_controller_script.py build/mpcmate.ini
```

The warning about `loadfile` is expected: the script reads its commands from a file on purpose.

## Sources and credits

What the file format and the Lua API notes are based on, and where to look further:

- [mpc-sdk](https://github.com/inmusic-software/mpc-sdk): the official SDK of inMusic (MPC 3.11): Lua API, file
  formats, plugins. First place to look.
- [open-mpc/mpc-controllers](https://github.com/open-mpc/mpc-controllers): community documentation of the Lua
  controller scripts (CC BY 4.0), the basis of the [Lua API reference](lua-api/README.md).
- [MPC-project-file-definitions](https://github.com/kurtjcu/MPC-project-file-definitions),
  [mpfree](https://github.com/jferments/mpfree), [padporter](https://github.com/Ivel10Go/padporter) and
  [mpcsample](https://github.com/WorldLinkStudio/mpcsample): other readers of the `.xpj` format, used to cross-check
  [xpj-format.md](xpj-format.md).
- [mpc-clip-bridge](https://github.com/stampman3000-jpg/mpc-clip-bridge): a community addin that reads clips in the
  running app; not used, see [029](../specs/029-read-notes-from-app/requirements.md).
