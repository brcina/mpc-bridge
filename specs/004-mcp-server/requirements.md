# 004 MCP server

**Area:** code · **Version:** v1 · **Depends on:** 003, 012 · **Design:** [design.md](design.md)

## Goal

The AI assistant reads the project itself during a conversation, instead of CLI output being pasted in.

## Open questions

- Whether Claude Code and Claude Desktop negotiate with the v2 SDK (design, Risk). Answered by the first build task.

## Requirements

_Grill phase 2026-11-29, complete. Spec check before the build 2026-11-29: aligned with 003 and 012 as built._

**Decisions**

- **D1** Purpose: talk about the song and get ideas based on it. Overview and details are context for the assistant,
  not a display for the user. — _because_ the user looks at the MPC for what is in the song; the assistant needs it
  to make suggestions.
- **D2** Local stdio server only (Claude Code, Claude Desktop). Remote/mobile access is out of scope.
- **D3** Output language English, for MCP and CLI (done in 003 and 012).
- **D4** Every tool call checks the MPC (one short SSH call, transfer only if changed, as in 003/D8); no `refresh`
  tool.
  — _because_ the assistant must not talk about an outdated state without noticing.
- **D5** Offline, no open project (new and unsaved), unknown host key and every other failure to get the project:
  the tool result is only the message, flagged as an error, as in the CLI (003/D10: no offline mode). Messages name
  no CLI commands.
- **D6** Started as `mpc-mate mcp` in the same package; first runtime dependency is the official MCP TypeScript SDK
  (package: see design).
- **D7** Ideas come back as plain conversational text the user understands; no special notation, no MIDI export.
  Practice will show whether a shared notation helps (→ 014).
- **D8** Overview first, details on demand (lazy loading), sized for finished songs, not the sketches measured so far.
- **D9** The song model is 012: sequences are the building blocks of the song (arrangement, locators as shortcuts); the
  clip matrix holds shared material.
- **D10** Clips are identified by content, not by name (012/D6); naming by content is 013.
- **D11** These requirements fix the **content** of the tool results, not their layout. The layout is designed for the
  assistant; humans only need to follow it when debugging. CLI and MCP produce the **same text** for the same data,
  so `mpc-mate overview` shows exactly what the assistant sees.
- **D12** Only the project open on the MPC; no project parameter, no project list.
- **D13** Three tools (D14 for defaults):
  - `get_overview()`: the song, always small, no notes.
  - `get_sequence(sequence?, locator? | bars?, tracks?)`: the arrangement notes of a building block.
  - `get_material(scene, tracks?)`: the clips of a scene, as material.
- **D14** Defaults: `sequence` = the sequence selected on the MPC; `tracks` = all tracks; without `locator`/`bars` the
  whole sequence only if it has at most 16 bars, otherwise its locators and length with a request to choose a
  locator or a bar range.
  The limit may be tuned in the design. — _because_ one call must never flood the context with a 93-bar arrangement.
  No `steps` input: drum grids use the automatic resolution, as the CLI without `--steps`.
  The "choose a range" text is worded neutrally ("a locator or a bar range"), so CLI and MCP stay identical (D11).
- **D15** Key as in 012/D11: Pad Perform is the key the assistant's suggestions keep to. The server delivers facts
  (declared key, notes outside the scale with share, bars and tracks, estimate); the assistant judges whether they
  are intended and raises doubts with the user instead of resolving them silently.
- **D16** The server gives the assistant short instructions: call `get_overview` first in a conversation (it alone has the key), then load details as needed
  (for a general question the overview is enough); make one fresh tool call per new question, any tool will do, and reload
  what is still relied on if the project or its save time changed (not just the age) — _because_ in the device test (2026-11-30) the first question loaded all 47 bars and the
  follow-up questions were answered from them without asking the MPC;
  treat the key as in D20 and ask about notes outside it that look unintended; mind the source line and mention an old state (ask to save). ([009](../009-live-state/requirements.md): `get_current_state` for what is selected right now)
- **D17** Not found (sequence, locator, scene, track, bars past the end): a normal result naming what exists, so the
  assistant can retry. Invalid input (`locator` and `bars` together, unreadable `bars`): an error result.
- **D19** "Old" in the source line is left to the assistant: the line states the age; the instructions ask to mention
  it when it matters (e.g. the user refers to something just changed).
- **D20** Every result with notes names the key as well (Pad Perform and the estimate, for the whole sequence or scene);
  neither decides, and if they disagree the assistant asks; it may say which one it thinks is likelier. — _because_ without it the key depends on an earlier
  `get_overview`; the device test had Pad Perform on E Dorian with notes in C# minor. Adds to the output of 012/D13.
- **D21** The preset name of a plugin track is shown. It is a hint at the role: the sound may have been changed, and
  some names say nothing. — _because_ the assistant could not tell whether "Plugin 001" is a bass. The
  manufacturer is no longer shown: it says nothing about the sound. Changes the output of 012/D13.
- **D22** Muted notes are marked in the drum grid (`m`) and in chords, and do not count for the key of a track. Fixes 012.
- **D18** Song data (notes, track and project names) goes to the provider of the AI assistant; the README says so.

**Non-goals**

- Project list, diffs between states, remote/mobile access, cache when offline, song mode (012/D7), live state
  (012/D8), writing to the MPC (008), naming by content (013).

### Content of the tool results

Every result starts with the source line (003/D12).

**`get_overview`**

- Project name, tempo, time signature.
- Key per 012/D11: Pad Perform key; notes outside the scale (share, bars, tracks); the estimate, labelled
  as such.
- Sequences: number, name, length in bars, tempo if it differs, which one is selected on the MPC; its locators
  (name + bar, 012/D3) and locator notices.
- Per sequence, its tracks with notes: name, instrument (drum kit / plugin name / program type), mute state
  (as built in 012; tracks are referred to by name or number).
- Material: scenes with content (number, name, tracks with clips, length) and which tracks play the same notes (012/D5, D6).

**`get_sequence` / `get_material`**

- Header: what was requested (sequence + locator/bars, or scene) and its bar range.
- Per track: instrument; only audible notes (ADR 0003); per note bar, beat, tick, note name (C3 = 60), length,
  velocity; drum tracks with pad/sample names instead of note numbers; notes past the clip end only counted.
- Per track a short summary: range, pitch classes by weight, note count.

### Measurements (2026-11-29, sketches only; re-measure with finished songs)

Measured with the old `tracks` output (before 012); full output per sequence: 4 KB (4 bars), 11 KB (8 bars), 25 KB (47 bars); a project with 8 sequences
77 KB (~25k tokens).

## Acceptance criteria

- [x] `claude mcp add mpc-mate -- mpc-mate mcp` sets it up; the README describes this.
- [ ] ~~Claude Desktop connects with the setup from the README (absolute node path), D2.~~ postponed, "Follow-ups" in
      `ROADMAP.md`
- [x] Asked "what is in the song right now?", the assistant calls `get_overview` and answers from it.
- [x] Asked for ideas on one part, the assistant loads only that range via `get_sequence`.
- [x] `get_sequence` on a 93-bar sequence without `locator`/`bars` returns the locators, not the notes.
- [x] For a project with notes outside its Pad Perform scale, the assistant mentions them and asks whether they are
      intended.
- [x] With the MPC off, every tool returns the offline message as an error; no song from an earlier read.
- [x] With a new, unsaved project open, every tool returns the "no open project" message; after a restart of the MPC
      the behaviour matches 003/D2.
- [ ] ~~A conversation with several tool calls does not make the MPC's touchscreen lag (003/D18).~~ not settled by one
      test, "Under observation" in `ROADMAP.md`
- [x] `mpc-mate overview` prints the same text as `get_overview`.

## Outcome

Merged 2026-11-30 (PR #3). Found in the device and conversation tests:

- The assistant answered follow-up questions from notes loaded earlier → the instructions ask for a fresh tool call per
  question (D16).
- The key depended on an earlier `get_overview`, and the track names did not show which plugin is a bass → D20, D21.
- Asked for the key, the assistant names the likelier one and asks; D20 allows that.
- Asked for bars 17–24 it loaded 13–25: some context before and after is accepted.
- Not tested: Claude Desktop ("Follow-ups" in `ROADMAP.md`); touchscreen lag is under observation there.
