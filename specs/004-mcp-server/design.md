# 004 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-11-29.
Builds on 003 (fetching) and 012 (song model, rendering); both are built first.

## SDK

- **`@modelcontextprotocol/server` 2.x** (v2, current stable; 2.4.0 on 2026-11-29), not `@modelcontextprotocol/sdk`
  (v1, maintenance line until about 2027-01).
  - `McpServer` from `@modelcontextprotocol/server`, `StdioServerTransport` from `@modelcontextprotocol/server/stdio`.
  - `registerTool(name, { title, description, inputSchema, annotations }, handler)`; input schemas with `zod` 4
    (`z.object(...)`); server instructions via the `instructions` server option.
- Runtime dependencies: `@modelcontextprotocol/server` and `zod` (required by the SDK, also used for our schemas).
  ADR 0002 allowed "the MCP SDK"; zod is part of using it.
- **Risk:** v2 implements the 2026-07-28 MCP spec. That Claude Code and Claude Desktop negotiate with it is assumed,
  not verified; first build task is a smoke test with `claude mcp add`. If it fails, fall back to the v1 package
  (same `registerTool` shape).

## Modules

| File                    | Responsibility                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/mcp.ts` (new)      | Server: instructions, three tools, input schemas, error mapping, stdio transport; `startMcpServer(deps)`                                                                                                                                                                                                                                                                   |
| `src/current.ts` (new)  | `loadCurrentProject(deps)`: `resolveSource(undefined, deps, "song")` + `loadProject` + memo → `{ project, line }`. Offline throws `offline` (003/D10)                                                                                                                                                                                                                      |
| `src/views.ts` (new)    | `overviewText`, `sequenceText`, `materialText`: argument resolution (`resolveSequence`, `selectRange`, `resolveTrack`, `resolveScene`) and rendering, moved out of `cli.ts`; return `{ text }`, `{ notFound: message }` (a normal MCP result, exit 1 in the CLI) or `{ invalid: message, usage }` (an error result) Used by CLI and MCP, so the text is the same (004/D11) |
| `src/messages.ts` (new) | `describeError(error, target: "cli" \| "mcp")`: one place for the 003 messages; the MCP variant has no CLI commands (004/D5)                                                                                                                                                                                                                                               |
| `src/cli.ts`            | + `mcp` command: calls `startMcpServer(deps)` directly, bypasses `io`, returns when the transport closes; usage lists it. Song commands use `views.ts`                                                                                                                                                                                                                     |
| 003 modules             | `config`, `device`, `projects`, `copy`, `source`: unchanged, used through `current.ts`                                                                                                                                                                                                                                                                                     |
| 012 modules             | `parse`, `content`, `theory`, `render`, `range` (`selectRange` → `range` \| `choose` \| `error`)                                                                                                                                                                                                                                                                           |

## Per tool call

```
tool call
  └─ loadCurrentProject()                         one SSH discovery call (004/D4, 003)
       ├─ open project from CurrentProject; none → error "no open project" (004/D5)
       ├─ newer of saved / AutoSave (003/D11)
       ├─ transfer (second SSH call) only if changed, into the one local copy (003/D8)
       └─ parse, memoised in memory by the SHA-256 of the content
  └─ views.ts (012 render) → source line + text
```

- **Memo:** the parsed `Project` of the last content is kept in memory; a call with unchanged content skips the
  parse (the `.xpj` is ~200 KB gzip, ~12 MB JSON once decoded).
- **Errors:** every 003 error kind (`FetchError`) and an `XpjFormatError` map to an MCP error result
  (`isError: true`) via `describeError(e, "mcp")`:

| Kind                            | MCP text                                                                                        |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| `noCurrentProject`              | `No open project detected on the MPC (new and not saved yet?). Ask the user to save it once.`   |
| `openNotFound`                  | `Open project "X" not found on the drives (drive removed?).`                                    |
| `offline`                       | `Offline: <host> not reachable. Is the MPC on, on the same Wi-Fi, with developer mode enabled?` |
| `hostKey`                       | `SSH does not know the host key of <host> yet. The user must connect once by hand: ssh <host>`  |
| `loginRefused`                  | `SSH login to <host> refused: no matching key. The user must set up an SSH key.`                |
| `connectionRefused`             | `<host> refuses SSH connections. Is developer mode enabled?`                                    |
| `device`                        | `Command on the MPC failed: <stderr>`                                                           |
| `config`                        | `Invalid config file <file>: <problem>`                                                         |
| `invalidFile`, `XpjFormatError` | `Project file is not valid: <problem>`                                                          |

`notFound` and `fileNotFound` cannot occur (no project parameter, 004/D12).

- **stdout is the protocol channel.** Nothing in the server path writes to stdout; diagnostics go to stderr.

## Tools

All three: `annotations: { readOnlyHint: true, openWorldHint: false }`; result = one text content block, the same
text the matching CLI command prints (004/D11).

| Tool           | Input (zod)                                                                                                                                                                                                                                                                                                | Result                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `get_overview` | none                                                                                                                                                                                                                                                                                                       | `overviewText`                                                           |
| `get_sequence` | `sequence?: number \| string` (number 1-based or name), `locator?: string \| number` (name, or slot 1–6), `bars?: string \| number` (`"17"` or `"17-32"`, 1-based, inclusive; a number n is bar n), `tracks?: (string \| number)[]` (names or 1-based numbers; missing, empty or only blank entries = all) | `sequenceText`; over 16 bars without range → locators + length (004/D14) |
| `get_material` | `scene: number \| string` (number from 1, or name), `tracks?` as above                                                                                                                                                                                                                                     | `materialText`                                                           |

Each schema field has a `.describe()` text with this meaning. zod checks types only; `views.ts` checks the rest.
Not found (sequence, locator, scene, track, bars past the end) → normal result naming what exists (004/D17).
Empty or blank references are not found (a sequence) or ignored (a track list), never "the first one".
`locator` and `bars` together, or unreadable `bars` → `isError` with the message from `views.ts`.
The "choose a range" text in `render.ts` is neutral (004/D14): `Choose a locator or a bar range.` /
`No locators; choose a bar range, e.g. 1-16.` The message for `locator` together with `bars` is neutral too:
`locator and bars cannot be combined.` (`selectRange` marks unreadable or contradictory input `invalid`; an unmatched
locator or a bar past the end is not).

**Tool descriptions** (part of what the assistant reads; draft):

- `get_overview`: "The song open on the MPC: tempo, key (Pad Perform), sequences with locators, tracks, material
  scenes. No notes. Call this first."
- `get_sequence`: "Notes of a sequence's arrangement (the song). Narrow it with a locator or bars and tracks.
  Without a range, sequences over 16 bars return their locators instead of notes."
- `get_material`: "Notes of the clips in a clip-matrix scene: material, not part of the song until recorded."

**Server instructions** (004/D16; draft):

> You can read the song open on the user's Akai MPC. Call get_overview first in a conversation, then load only the part you need with
> get_sequence or get_material. For a general question about the song the overview is enough; do not load all notes.
> Answer each new question about the song from a fresh tool call, as the user may have saved or opened another
> project. After that first overview any of the tools will do, as each asks the MPC: call the one you need. If the
> project or its save time in the source line changed (the age in brackets always does), call get_overview again and
> reload what you still rely on. The key set in Pad Perform and the estimate from
> the notes are both hints, and neither decides: the setting may be left over, the estimate is weak with few notes. If
> they disagree, ask. Notes outside the key may be intended (passing tones, blue notes), so ask when they look
> unintended. A preset name hints at a track's role (bass, pad, lead) but does not prove it. The first line of every result says where
> the data comes from and how old it is: if it is old, say so and suggest saving on the MPC. Explain ideas in plain
> words; the user enters them by hand.

## CLI

```
mpc-bridge mcp        start the MCP server on stdio (for MCP clients, not for interactive use)
```

`src/cli.ts` gets a `#!/usr/bin/env node` shebang and the executable bit, so the `bin` entry works.

Setup (README): `claude mcp add mpc-bridge -- mpc-bridge mcp`, with `mpc-bridge` on the `PATH` via `npm link`
in the clone. Node strips TypeScript only outside `node_modules`; `npm link` keeps the real path in the clone, so
this works. Alternative without `npm link`: `claude mcp add mpc-bridge -- node /path/to/mpc-bridge/src/cli.ts mcp`.

## README

- Section "Use with an AI assistant": setup command, the three tools in one sentence each, an example question.
- Privacy note (004/D18): notes, track and project names of the open song go to the AI provider.

## Testing

- **Fixtures** synthetic (`makeXpj` in `test/helpers.ts`), not from `samples/`: a sequence over 16 bars with
  locators, one of at most 16 bars, scenes, a drum and a melodic track.
- **Handlers** as plain functions with injected `loadCurrentProject` (fake from a fixture): each tool's text,
  defaults (004/D14: ≤ 16 bars whole, > 16 bars locators), not-found results, `locator` + `bars` rejected.
- **Errors**: fake loader throwing offline / no open project / host key → `isError` with the 003 message
  text.
- **Equality** (004/D11): handler text equals the CLI output for the same arguments, both run against the same fake
  SSH runner (so both source lines are `Source: MPC …`).
- **Smoke test**: spawn `node src/cli.ts mcp`, send `initialize` and `tools/list` over stdio, expect three tools;
  nothing but protocol messages on stdout.
- **Manual, against the acceptance criteria**: a real conversation in Claude Code with the MPC on.

## Tasks

- [x] Dependencies `@modelcontextprotocol/server` and `zod` (`package.json`, lock file); shebang and executable bit
- [x] Smoke test of the v2 SDK over stdio (`initialize`, `tools/list`); fall back to v1 if needed. Built with 2.4.0, no
      fallback. Whether Claude Code and Claude Desktop negotiate with it is part of the manual check.
- [x] `views.ts` and `messages.ts` extracted from `cli.ts`, CLI behaviour unchanged except the neutral texts (the two "choose" texts, `locator and bars cannot be combined.`)
      and `--track ""` meaning all tracks (before: no tracks); blank track and sequence references never match (+ tests)
- [x] `current.ts`: `loadCurrentProject` with memo (+ tests)
- [x] `mcp.ts`: instructions, three tools, schemas, error mapping (+ handler tests)
- [x] `cli.ts`: `mcp` command; CLI and MCP share render calls (+ equality test)
- [x] stdio smoke test in `npm test`
- [x] README: setup, tools, privacy note
- [x] Manual check against the acceptance criteria, including `claude mcp add` with Claude Code (v2 SDK negotiation); Claude Desktop postponed, see `manual-test.md`
