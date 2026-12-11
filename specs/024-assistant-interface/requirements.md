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
  instructions, then per tool its description and a table of its parameters (name, type, optional or not, description)
  taken from the input schema; the file is run through Prettier as part of writing it, so `format:check` and the
  up-to-date test agree. A test fails when the file differs from what the code would write. The README says why these
  texts matter and links the file. — _because_ the texts live as string literals in the code, where nobody reads them
  as a whole.
- **D3 Instructions vs. descriptions.** What concerns one tool moves from the server instructions into that tool's
  description (e.g. "for a general question the overview is enough; do not load all notes" → `get_overview`); what
  concerns all tools stays. Sentences that say the same twice are merged. Earlier decisions that fix sentences in the
  instructions (004/D16, 023/D11) then hold for the instructions and descriptions together; their tests check the
  generated document. — _because_ the tool descriptions reach the assistant with every tool list, while the server
  instructions depend on the client passing them on. That some clients drop them is assumed, not checked for the ones
  used here.
- **D4 Repeats in the output.** The explanations of the note list (`Format: …`) and of the drum grid symbols
  (`X = loud …`) are printed once per result, in the result's header under the key and "Pitch not read" lines, each
  only when the result holds a track of that kind (a melodic track with notes, a drum kit). Inside a track the lines
  that differ per track stay: a drum kit keeps a short `Grid: 16th notes` (or 32nd) and its `m = muted` part when it has
  muted notes. A track with only "same notes as" or only muted notes gets no explanation of its own. "Pitch not read"
  stays as today, once per result for the tracks shown (015/D5, 016): it is not a repeat. Labels inside the lines stay.
  CLI and MCP keep the same text (004/D11). — _because_ these are the largest pure repeats (the `Format:` line four
  times in scene 1 of `Berlin-34`), and the assistant reads a result as a whole. Whether it still applies a format
  explained once to the third track is checked by the conversation tests.
- **D5 Measured.** Characters of the server instructions plus tool descriptions and of four typical results
  (`Berlin-34` fixture: overview, material scenes 1 and 2, sequence bars 1–8) before and after are recorded in the
  outcome. Characters stand in for tokens (roughly four per token); the roadmap's token count is dropped.
- **D6 Conversation tests.** Five fixed questions on `Berlin-34-t6` (the test copy on the MPC from 022 and 023, with a
  key tag in scene 3; not a fixture), asked by the user in `musik-os` with the code of
  `main` and again with the branch, each in a new conversation; the assistant of this repo compares the answers. The
  same or better means: the same facts, no claim the tools do not support, asking where the instructions say to ask,
  and the overview first without loading all notes. What each answer must contain is written into `manual-test.md`
  before the first round.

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

- [ ] D2: `npm run docs` writes the document, Prettier-formatted, with instructions, descriptions and parameter
      tables; a test fails when it is stale; the README links it.
- [ ] D3: every sentence of today's instructions is in the instructions, in a tool description, or merged; a list of
      where each went in the outcome; the tests of 004/D16 and 023/D11 check the generated document.
- [ ] D4: a result with melodic tracks and kits has one `Format:` line and one grid legend in its header; a result
      with only kits has no `Format:` line, with only melodic tracks no grid legend; a kit keeps its `Grid:` step line;
      "Pitch not read" unchanged; CLI and MCP text equal (tests).
- [ ] D5: sizes before and after in the outcome.
- [ ] D6: expected content per question written before the first round; answers before and after recorded in
      `manual-test.md`, none worse.
- [ ] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Outcome

_After the build._
