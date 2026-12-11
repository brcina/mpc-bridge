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

None left; settled with the user on 2026-12-11.

## Requirements

**Decisions**

- **D1 Scope.** This spec covers the texts that steer the assistant and the repeats in the output (Q2–Q4, Q9). The
  format changes (scene and clip names in the overview, chord name marked, transpose split, "notes fit" grouped) go
  into a later spec 025. — _because_ conversation tests before and after only show what helped when little changes at
  once.
- **D2 Generated document.** `npm run docs` writes `docs/assistant-interface.md` from `src/mcp.ts`: the server
  instructions, each tool's description and its input schema (parameter names, types, descriptions), as sent. A test
  fails when the file differs from what the code would write. The README says why these texts matter and links the
  file. — _because_ the texts live as string literals in the code, where nobody reads them as a whole.
- **D3 Instructions vs. descriptions.** What concerns one tool moves from the server instructions into that tool's
  description (e.g. "for a general question the overview is enough; do not load all notes" → `get_overview`); what
  concerns all tools stays. Sentences that say the same twice are merged. — _because_ some clients drop the server
  instructions, the tool descriptions always arrive.
- **D4 Repeats in the output.** The `Format:` line of the note list is printed once per result, before the first track
  that uses it, not once per track; the same for the drum grid's `Grid:` line. The "Pitch not read" line stays only in
  the overview. Labels inside the lines stay. — _because_ these are the largest pure repeats (the `Format:` line four
  times in scene 1 of `Berlin-34`), and the assistant reads a result as a whole. Whether it still applies a format
  explained once to the third track is checked by the conversation tests.
- **D5 Measured.** Characters of the server instructions and of four typical results (`Berlin-34`: overview,
  material scenes 1 and 2, sequence bars 1–8) before and after are recorded in the outcome.
- **D6 Conversation tests.** Five fixed questions on `Berlin-34-t6`, asked by the user in `musik-os` with the code of
  `main` and again with the branch, each in a new conversation; the assistant of this repo compares the answers. The
  same or better means: the same facts, no claim the tools do not support, asking where the instructions say to ask,
  and the overview first without loading all notes.

  1. "Was ist im Song gerade drin?"
  2. "Was spielt der Bass im Chorus, und passt das zur Tonart?"
  3. "Welche Tonart hat das Intro?"
  4. "Wie lange klingt A02 im Kit, und was schneidet es ab?"
  5. "In welcher Lage spielt das Pad, und klingt es eine Oktave höher besser?"

  — _because_ an assistant testing itself is no independent check, and these questions touch the parts D3 and D4
  change: tool choice, key, pad sound, register with "Pitch not read".

**Non-goals**

- Format changes (D1, spec 025).
- New tools or parameters.

## Acceptance criteria

- [ ] D2: `npm run docs` writes the document; a test fails when it is stale; the README links it.
- [ ] D3: every sentence of today's instructions is in the instructions, in a tool description, or merged; a list of
      where each went in the outcome.
- [ ] D4: a material and a sequence result have one `Format:` line and at most one `Grid:` line; "Pitch not read" only
      in the overview (tests).
- [ ] D5: sizes before and after in the outcome.
- [ ] D6: answers to the five questions before and after recorded in `manual-test.md`, none worse.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Outcome

_After the build._
