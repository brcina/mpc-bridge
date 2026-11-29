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
*Open: outcome of the grill phase.*

## Solution ideas
*Input for the design, not binding.*
- [ ] MCP server (stdio, `@modelcontextprotocol/sdk`) with tools: `list_projects`, `song_overview`, `track_notes`, `refresh`
- [ ] State: loaded project in memory, notice when the file on the MPC is newer ("saved again since")
- [ ] Document setup in an MCP client (e.g. `claude mcp add`), README section
- [ ] Test in a real conversation about a song

## Acceptance criteria
- An MCP client answers "what is in the song right now?" without further help.
