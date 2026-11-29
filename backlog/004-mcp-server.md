# 004 MCP server

**Area:** code · **Version:** v1 · **Depends on:** 003 · **Spec:** `specs/mcp.md` (planned), uses [`specs/fetching.md`](../specs/fetching.md)

## Goal
The AI assistant reads the project itself during a conversation, instead of CLI output being pasted in.

## Open questions (for the grill phase)
- Which questions should be answerable in a conversation? (The tools follow from that.)
- Fetch from the MPC on every question, or only on "refresh" / when the file has changed?
- Which clients: only terminal assistants (e.g. Claude Code), or also desktop/mobile apps next to the MPC?
- Output in German (like the CLI today) or English?
- Specify the text output in `specs/output.md` (shared by CLI and MCP, today only in `src/render.ts`), together with the language question?
- Should the server show changes between two states (diff: "the snare in bar 3 was moved")?

## Shared understanding
*Open — outcome of the grill phase.*

## Tasks
- [ ] MCP server (stdio, `@modelcontextprotocol/sdk`) with tools: `list_projects`, `song_overview`, `track_notes`, `refresh`
- [ ] State: loaded project in memory, notice when the file on the MPC is newer ("saved again since")
- [ ] Document setup in an MCP client (e.g. `claude mcp add`), README section
- [ ] Test in a real conversation about a song

## Done when
- An MCP client answers "what is in the song right now?" without further help.
