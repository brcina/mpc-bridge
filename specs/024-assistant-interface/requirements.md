# 024 Assistant interface

**Status:** requirements and design approved 2026-12-11

**Area:** code · **Version:** v1.1 · **Depends on:** 004, 012, 015, 023 · **Design:** [design.md](design.md)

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

- **D1 Scope.** This spec covers the texts that steer the assistant, the repeats in the output (Q2–Q4, Q9) and the
  output lines the assistant misread in the before round (D7–D10, added 2026-12-11). The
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
  that differ per track stay: a drum kit keeps a short `Grid: 16th notes` (or 32nd) and its `m = muted (not heard)` part when it has muted notes. A track with only "same notes as" adds no explanation; a track with only muted notes still lists them, so it counts (corrected after the AI review). "Pitch not read"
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

- **D7 Scale notes in the key line.** A key line that names a scale from the scale table (`SCALES`, 023/D5) adds its notes from the root:
  `key D# Hungarian Gypsy (scene name: D# F F# A A# B D)`, `key D# Harmonic Minor (Pad Perform: D# F F# G# A# B D)`;
  an unknown scale keeps the plain source. — _because_ in the
  before round the assistant guessed whether Hungarian Gypsy has D or C#; the tool knows the notes.
- **D8 Note Off spelled out.** The pad line says `note off: starts when the note ends, plays once`; with Pad Loop on
  it adds `(Pad Loop does not loop note off)`. A cut note keeps its unknown text (023/D1). — _because_ in two
  conversations (023 test 5, before round question 4) the assistant read `note off · starts at note end` as "ends when
  the note ends" and said the loop setting is not read.
- **D9 An unreadable tag names the form.** `key tag "##D#Hungarian GIipsy##" not read: expected ##root scale## with a
scale from the Pad Perform list`. — _because_ the assistant invented another form (`Intro key D# Hungarian Gypsy`)
  from the bare "not read".
- **D10 Tuned length said so.** A pad length that includes tune says it: `0.11 s (with tune +12)` instead of
  `0.11 s · tune +12`. — _because_ the assistant was unsure whether the length already counts the tune.

Attribution: D3, D4 and D7–D10 are checked in one after round, so a change in behaviour cannot be traced to one
decision. Accepted (2026-12-11): D7–D10 target errors seen in the before round, and each is checked by the question
that showed it.

**Non-goals**

- Format changes (D1, spec 025).
- New tools or parameters.

## Acceptance criteria

- [x] D2: `npm run docs` writes the document, Prettier-formatted, with instructions, descriptions and parameter
      tables; a test fails when it is stale; the README links it.
- [x] D3: every sentence of today's instructions is in the instructions, in a tool description, or merged; a list of
      where each went in the outcome; the tests of 004/D16 and 023/D11 check the generated document.
- [x] D4: a result with melodic tracks and kits has one `Format:` line and one grid legend in its header; a result
      with only kits has no `Format:` line, with only melodic tracks no grid legend; a kit keeps its `Grid:` step line;
      "Pitch not read" unchanged; CLI and MCP text equal (tests).
- [x] D5: sizes before and after in the outcome.
- [ ] D6: expected content per question written before the first round; answers before and after recorded in
      `manual-test.md`, none worse.
- [x] D7: key lines from Pad Perform, a tag and the overview name the scale's notes (tests).
- [x] D8: a Note Off pad says `starts when the note ends, plays once`, with Pad Loop the added note; a cut note
      unchanged (tests).
- [x] D9: an unreadable tag names the expected form (tests).
- [x] D10: a tuned length says `(with tune …)`; an untuned one is unchanged (tests).
- [x] `npm test`, `npm run typecheck`, `npm run format:check` pass.

## Outcome

**Where the instructions went (D3).** Each sentence of the instructions before 024:

| Sentence                                                                        | Now                                         |
| ------------------------------------------------------------------------------- | ------------------------------------------- |
| You can read the song … Call get_overview first, then load only the part needed | instructions                                |
| For a general question the overview is enough; do not load all notes            | `get_overview` description                  |
| Answer each new question from a fresh tool call … any tool will do              | instructions                                |
| Source line changed → get_overview again                                        | instructions                                |
| Pad Perform and estimate are hints; if they disagree, ask                       | instructions                                |
| Key tag is the user's statement; "notes fit" is no choice                       | instructions (example now `scene name: …`)  |
| Notes outside the key may be intended                                           | instructions                                |
| Register from "sounds"; "Pitch not read" → ask                                  | instructions                                |
| "velocity N%" in a track header                                                 | `get_sequence`, `get_material` descriptions |
| A preset name hints at a role                                                   | instructions                                |
| Source line and age; plain words, entered by hand                               | instructions                                |

Merged: none. Added: "Note off: the sound starts when the note ends and plays once." in the Pad sound part of the
note tools (D8).

**Sizes (D5),** characters, fixture `Berlin-34`, before (main) → after:

| What                                   | Before | After | Change |
| -------------------------------------- | -----: | ----: | -----: |
| Instructions                           |   1805 |  1525 |   −280 |
| Tool descriptions (overview, seq, mat) |   1041 |  1644 |   +603 |
| Instructions + descriptions            |   2846 |  3169 |   +323 |
| Overview                               |   1620 |  1639 |    +19 |
| Material scene 1                       |   5694 |  5550 |   −144 |
| Material scene 2                       |   5505 |  5281 |   −224 |
| Sequence bars 1–8                      |   6839 |  6527 |   −312 |

The texts sent once per conversation grew: the velocity sentence is now in two descriptions, and D8 adds a sentence.
The results shrink by the repeated legends (D4) more than the scale notes (D7) and the longer Note Off and tune texts
(D8, D10) add.
