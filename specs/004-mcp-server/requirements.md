# 004 MCP server

**Area:** code · **Version:** v1 · **Depends on:** 003

## Goal
The AI assistant reads the project itself during a conversation, instead of CLI output being pasted in.

## Open questions
- Which questions should be answerable in a conversation? (The tools follow from that.)
- Fetch from the MPC on every question, or only on "refresh" / when the file has changed?
- Which clients: only terminal assistants (e.g. Claude Code), or also desktop/mobile apps next to the MPC?
- Output in German (like the CLI today) or English?
- The text output is the real interface to the assistant but is only defined by `src/render.ts`: specify it here, together with the language question?
- Should the server show changes between two states (diff: "the snare in bar 3 was moved")?

## Requirements
*Grill phase started 2026-11-29, paused until 012 (song model) is approved.*

**Decided so far**
- **D1** Main use: talk about the song and get ideas based on it. Overview and details are context for the assistant,
  not a display for the user. Project listing and diffs between states are not part of 004 (diff maybe later).
- **D2** Local stdio server only (Claude Code, Claude Desktop). Remote/mobile is out of scope.
- **D3** Output language English, for MCP and CLI; this changes the German messages of 003 before it is built.
- **D4** Freshness: every tool call checks the MPC (one short SSH call, transfer only if changed); no `refresh` tool.
- **D5** Same rules as 003 for offline, no open project, unknown host key; the message is the tool result, flagged as
  error.
- **D6** Started as `mpc-bridge mcp` in the same package; first runtime dependency `@modelcontextprotocol/sdk`.
- **D7** Ideas come back as plain conversational text that the user understands; no special notation, no MIDI export.
- **D8** Overview first, details on demand (lazy loading), sized for finished songs, not the small sketches measured
  so far: `get_overview()` (always small) and `get_tracks(tracks, …)` for one or more tracks, with an optional bar
  range (`bars: "17-32"`).
- **D9** The song model is 012: sequences are the building blocks of the song, with an arrangement and locator sections; the clip matrix
  holds shared material. (Corrected 2026-11-29: an earlier draft took scenes as song parts.)
- **D10** Clips are identified by content, not by name (012/D6); naming by content is 013.

**Still open (next round, after 012)**
- Q6: the requirements fix *which information* is delivered, not its layout?
- Q9: only the open project, no project parameter?
- How `get_tracks` addresses detail (012/D10: sequence → section or bars → tracks) and whether scene clips get their own tool.

**Measurements (2026-11-29, sketches only; re-measure with finished songs)**
Full `tracks` output per sequence: 4 KB (4 bars), 11 KB (8 bars), 25 KB (47 bars); a project with 8 sequences 77 KB
(~25k tokens).

## Solution ideas
*Input for the design, not binding.*
- [ ] MCP server (stdio, `@modelcontextprotocol/sdk`) with tools: `list_projects`, `song_overview`, `track_notes`, `refresh`
- [ ] State: loaded project in memory, notice when the file on the MPC is newer ("saved again since")
- [ ] Document setup in an MCP client (e.g. `claude mcp add`), README section
- [ ] Test in a real conversation about a song

## Acceptance criteria
- An MCP client answers "what is in the song right now?" without further help.
