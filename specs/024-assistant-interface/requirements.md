# 024 Assistant interface

**Area:** code · **Version:** v1.1 · **Depends on:** 004, 012, 015, 023 · **Design:** –

## Goal

The assistant reads the tool's output and its instructions; both grew sentence by sentence. Afterwards the texts that
steer it are visible in one document, say each thing in the one place where it is read, and the output formats an
assistant misreads are fixed. Checked by a few conversation tests before and after, so the assistant behaves at least
as well.

From [Follow-ups B](../../ROADMAP.md#b--assistant-interface-one-spec-ends-with-conversation-tests) and the 023
follow-up on "notes fit".

## Facts (measured 2026-12-11, fixture `Berlin-34`)

- Server instructions: 1,805 characters, sent once per conversation (if the client passes them on).
- Tool results: overview 1,620 characters, a material scene 5,500–5,700, a sequence (bars 1–8) 6,800.
- Tool descriptions are short (one to three sentences) and share `PAD_SOUND_DESCRIPTION`.

## Open questions

- **Q1 Scope.** Follow-ups B has five items, plus "notes fit" grouping from 023. All in one spec, or the text and
  document part first and the format changes after?
- **Q2 Generated document.** `docs/assistant-interface.md` generated from `src/mcp.ts` by `npm run docs`, a test fails
  when it is stale. Is a generated file in the repo wanted, or is the README link to `src/mcp.ts` enough?
- **Q3 Instructions vs. descriptions.** What concerns one tool moves into its description, what concerns all stays in
  the instructions. Clients that drop the instructions (some do) then still get the tool parts.
- **Q4 Shorter output.** The output feels long. Which lines repeat (the `Format:` line per track, the key line,
  "Pitch not read")? Cut repeats but keep labels in the lines.
- **Q5 All scene and clip names in the overview.** Today (012/D5) the overview lists scenes with audible notes, with
  the scene name but no clip names; empty scenes are left out. Show clip names too (and empty scenes?), with a note in
  the `get_overview` description that names may be defaults or copy leftovers.
- **Q6 Chord name marked:** `[C#2 G#2] C#5` → `[C#2 G#2] (chord C#5)`.
- **Q7 Transpose split:** `transpose +24 (track +12, sequence +12)`.
- **Q8 "notes fit" grouped** by the same notes, the root the bass plays most first (023 follow-up).
- **Q9 Conversation tests.** Which questions, asked before and after, with what counts as the same or better
  behaviour; who runs them (the user in `musik-os`, or an assistant against the MCP server)?

## Requirements

_Outcome of the grill phase._

## Acceptance criteria

- [ ] …

## Outcome

_After the build._
