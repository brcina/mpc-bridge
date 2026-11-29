# 004 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-11-29.
Builds on 003 (fetching) and 012 (song model, rendering); both are built first.

## SDK

- **`@modelcontextprotocol/server` 2.x** (v2, current stable; 2.4.0 on 2026-11-29), not `@modelcontextprotocol/sdk`
  (v1, maintenance line until about 2027-01). Changes 004/D6, which named the v1 package.
  - `McpServer` from `@modelcontextprotocol/server`, `StdioServerTransport` from `@modelcontextprotocol/server/stdio`.
  - `registerTool(name, { title, description, inputSchema, annotations }, handler)`; input schemas with `zod` 4
    (`z.object(...)`); server instructions via the `instructions` server option.
- Runtime dependencies: `@modelcontextprotocol/server` and `zod` (required by the SDK, also used for our schemas).
  ADR 0002 allowed "the MCP SDK"; zod is part of using it.
- **Risk:** v2 implements the 2026-07-28 MCP spec. That Claude Code and Claude Desktop negotiate with it is assumed,
  not verified; first build task is a smoke test with `claude mcp add`. If it fails, fall back to the v1 package
  (same `registerTool` shape).

## Modules

| File                   | Responsibility                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/mcp.ts` (new)     | Server: instructions, three tools, input validation, error mapping, stdio transport                           |
| `src/current.ts` (new) | `loadCurrentProject(deps)`: open project from the MPC → parsed `Project` + source info, shared by MCP and CLI |
| `src/cli.ts`           | + `mcp` command (starts the server); `overview`/`sequence`/`material` use the same render calls               |
| 003 modules            | `config`, `device`, `projects`, `cache`, `source`: unchanged, used through `current.ts`                       |
| 012 modules            | `parse`, `content`, `theory`, `render`: `renderOverview`, `renderSequence`, `renderMaterial`, `selectRange`   |

## Per tool call

```
tool call
  └─ loadCurrentProject()                         one SSH discovery call (004/D4, 003)
       ├─ open project from CurrentProject; none → error "no open project" (004/D5)
       ├─ newer of saved / AutoSave (003/D11)
       ├─ transfer only if mtime/size differ from the cache (003 §Cache)
       └─ parse, memoised in memory by (device path, mtime, size)
  └─ render (012) → source line + text
```

- **Memo:** the parsed `Project` of the last file is kept in memory; a call with an unchanged file skips the
  parse (a 12 MB JSON parse each call is noticeable).
- **Offline / host key / invalid file:** the 003 error kinds map to an MCP error result (`isError: true`) with the
  same English message as the CLI, but **without** the cache listing (004/D5): the server never reads the cache.
- **stdout is the protocol channel.** Nothing in the server path writes to stdout; diagnostics go to stderr.

## Tools

All three: `annotations: { readOnlyHint: true, openWorldHint: false }`; result = one text content block, the same
text the matching CLI command prints (004/D11).

| Tool           | Input (zod)                                                                                                                                   | Result                                                                                     |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `get_overview` | none                                                                                                                                          | `renderOverview`                                                                           |
| `get_sequence` | `sequence?: string \| number`, `locator?: string \| number`, `bars?: string` (`"17-32"`), `tracks?: string[]`; `locator` and `bars` exclusive | `selectRange` → `renderSequence`; over 16 bars without range → locators + length (004/D14) |
| `get_material` | `scene: string \| number`, `tracks?: string[]`                                                                                                | `renderMaterial`                                                                           |

Not found (sequence, locator, scene, track) → normal result (not `isError`) naming what exists (004/D17), so the
assistant retries without treating it as a failure.

**Tool descriptions** (part of what the assistant reads; draft):

- `get_overview`: "The song open on the MPC: tempo, key (Pad Perform), sequences with locators, tracks, material
  scenes. No notes. Call this first."
- `get_sequence`: "Notes of a sequence's arrangement (the song). Narrow it with a locator or bars and tracks.
  Without a range, sequences over 16 bars return their locators instead of notes."
- `get_material`: "Notes of the clips in a clip-matrix scene: material, not part of the song until recorded."

**Server instructions** (004/D16; draft):

> You can read the song open on the user's Akai MPC. Call get_overview first, then load only the part you need with
> get_sequence or get_material. Suggestions should keep to the key set in Pad Perform; notes outside it may be
> intended (passing tones, blue notes) — ask when they look unintended. The first line of every result says where
> the data comes from and how old it is: if it is old, say so and suggest saving on the MPC. Explain ideas in plain
> words; the user enters them by hand.

## CLI

```
mpc-bridge mcp        start the MCP server on stdio (for MCP clients, not for interactive use)
```

Setup (README): `claude mcp add mpc-bridge -- mpc-bridge mcp`, with `mpc-bridge` on the `PATH` via `npm link`
in the clone. Node strips TypeScript only outside `node_modules`; `npm link` keeps the real path in the clone, so
this works. Alternative without `npm link`: `claude mcp add mpc-bridge -- node /path/to/mpc-bridge/src/cli.ts mcp`.

## README

- Section "Use with an AI assistant": setup command, the three tools in one sentence each, an example question.
- Privacy note (004/D18): notes, track and project names of the open song go to the AI provider.

## Testing

- **Handlers** as plain functions with injected `loadCurrentProject` (fake from a sample `.xpj`): each tool's text,
  defaults (004/D14: ≤ 16 bars whole, > 16 bars locators), not-found results, `locator` + `bars` rejected.
- **Errors**: fake loader throwing offline / no open project / host key → `isError` with the 003 message, no cache
  text.
- **Equality** (004/D11): handler text equals the CLI output for the same file and arguments.
- **Smoke test**: spawn `node src/cli.ts mcp`, send `initialize` and `tools/list` over stdio, expect three tools;
  nothing but protocol messages on stdout.
- **Manual, against the acceptance criteria**: a real conversation in Claude Code with the MPC on.

## Tasks

- [ ] Smoke test of the v2 SDK with Claude Code (`initialize`, `tools/list`); fall back to v1 if needed
- [ ] `current.ts`: `loadCurrentProject` with memo (+ tests)
- [ ] `mcp.ts`: instructions, three tools, schemas, error mapping (+ handler tests)
- [ ] `cli.ts`: `mcp` command; CLI and MCP share render calls (+ equality test)
- [ ] stdio smoke test in `npm test`
- [ ] README: setup, tools, privacy note
- [ ] Manual check against the acceptance criteria
