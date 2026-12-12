# 028 Lua API reference: document first, then try

**Area:** both (reads the program file of the MPC, changes nothing on it) · **Version:** v2 · **Depends on:**
[005](../005-script-signing/requirements.md), [025](../025-script-build/requirements.md); uses findings of
[006](../006-probe-exporter-save/requirements.md), replaces [027](../027-exporter-binary-analysis/requirements.md) · **Design:** [design.md](design.md)

## Goal

A reference of the Lua API of the MPC that says for every function and property what it does, which arguments it takes,
and where that knowledge comes from. 006 tried calls one by one: each try cost a build, a restart and an opened project,
and three of them ended in a crash. The answers were in the program the whole time: it holds a help text for many
functions, and after a crash a report that names the cause. With a reference, 006 to 009 start from known arguments, and
others who write scripts for the MPC can use it too.

## Facts

Found during 006 (2026-12-11 and 2026-12-12, firmware 3.10.1.12, MPC Live III):

- **Help texts.** `/usr/bin/MPC` holds names, parameter names and descriptions of the scripting functions. `Help()`
  prints none of it on the device. The file can be read over SSH without a restart.
- **The program can be evaluated on the laptop.** A check on 2026-12-12 recovered names, arguments in order, help texts
  and, for most functions, argument and return types from a local copy, without running anything on the MPC. They agree
  with what the crash reports of 006 showed for the export calls.
- **The texts can be wrong in practice.** The export settings are described as key-value pairs, but a Lua table crashes
  the app (006, run 4).
- **Some descriptions belong to a JavaScript side** of the program that a Lua script does not see.
- **Runtime list.** What a script really sees is only known from a dump made by a script. The one made in 006 on
  3.10.1.12 is lost (the journal does not survive a reboot); the community has one of 3.10.1.8.
- **Crash reports.** After a crash a minidump is in `/data/sentry/.sentry-db/pending/`, with the address and the
  registers. It contains memory of the app, possibly with the signing salt or project names.
- **Community reference.** [open-mpc/mpc-controllers](https://github.com/open-mpc/mpc-controllers) has
  `docs/api-reference.md` for 3.10.1.8 (CC-BY-4.0): names, few arguments, and tested findings. It welcomes findings with
  firmware build, device and how they were checked, gives offsets, and wants no Akai software and no salt in the repo.

## Requirements

**Decisions**

- **D1 Two documents in `docs/lua-api/`.** `README.md`, written by hand: how scripts are loaded, the timer, logs, crash
  reports, popups, known traps. `reference.md`, generated: one entry per function and property. — _because_ the
  generated part is rewritten with every firmware, the experience is not.
- **D2 Every entry shows where the knowledge comes from**, and the marks can be combined: _seen_ (a script saw it, with
  firmware), _program_ (arguments and types read from the program, with firmware), _tested_ (device, firmware, date,
  result). A test result that contradicts the description, or a crash, stands out in the entry. The document says at the
  top that everything without _tested_ is unverified. — _because_ 006 showed that a described call can still crash.
- **D3 Descriptions and test results are written by hand in a file of their own** that the generator merges in,
  including what does not work. A note for a function that no longer exists is skipped and listed, and a test fails
  until it is gone (changed in the user review, 2026-12-12; before, it stopped the generator). — _because_ a regenerated
  file must not lose them, a stale note must not survive unnoticed, and a new firmware must not block the whole
  reference.
- **D4 Nothing is installed on the MPC and nothing is called.** The only access is reading the program file. A runtime
  dump of 3.10.1.12 is a follow-up for the next time a script is installed anyway. — _because_ it costs the user a
  restart, and the list of 3.10.1.8 is close enough to start with.
- **D5 Names, arguments, types and descriptions in own words are published; Akai's text is not.** Descriptions state the
  facts briefly and do not follow the wording of the original. The program file, raw texts, disassembly, crash reports
  and their contents, the salt and project names stay local. Addresses may be named, as the community does. — _because_
  the program and the texts are Akai's property ([ADR 0005](../../docs/adr/0005-signing-salt-stays-local.md)), and the
  repo is public.
- **D6 Sharing is a separate step the user approves**: a contribution to `open-mpc/mpc-controllers`, under its licence,
  not a second reference next to it. — _because_ it is outward-facing, and corrections are harder once others build on
  it.
- **D7 Everything found is documented; the device checks only what is needed next** (user, 2026-12-12). — _because_
  reading is cheap and a device run costs the user a restart.
- **D8 Arguments come from the code that registers a function, not from the position of a text in the file, and gaps
  show.** A function that a script sees but the program gave no arguments for says so; what the program describes but no
  script has seen is listed in a section of its own. — _because_ a wrong or missing match must not look like knowledge.
- **D9 Repeatable for a new firmware:** one command, no addresses in the tool, the firmware named in the output. There
  is one reference, for the newest firmware read; older ones are in the Git history. — _because_ addresses change with
  every build, and two references side by side would drift.
- **D10 Properties are entries too:** name, the matching `Get…`/`Set…` functions, description. That a property is an
  object with `.value` is explained once in the README. — _because_ scripts read most of the state through them.
- **D11 The export settings are documented as "cannot be created from Lua, as far as known".** Their fields stay
  unknown. 027 is closed with this spec. — _because_ the program ignores them according to its own help text, and the
  export gives audio only, which nothing planned before 010 needs.

**Non-goals**

- Calling undocumented functions (006), a Lua library or type definitions, other MPC models, changing the program.

## Acceptance criteria

- [x] D9: one documented command reads a local copy of the program, one builds the reference from the result.
- [x] D2/D8: every function and property of the community list of 3.10.1.8 is in the reference with its marks; missing
      arguments are visible; what only the program knows is in its own section.
- [x] D3: a note for an unknown function is left out and listed, and a test fails as long as there is one; a test also
      fails when `reference.md` is older than its sources.
- [x] D7: `mpc.project`, `mpc.exporter`, the event functions, `mpc.clipMatrix`, `mpc.sequencer`, `mpc.tracks`,
      `mpc.engineMode` and `mpc.ui.popups` have a description for every function that the program describes.
- [x] D1/D2: the findings of 005 and 006 are in it, including the three crashes with firmware, date and cause, and how
      to read a crash report.
- [x] D8: for ten functions that the community scripts call, the number of arguments agrees with those calls.
- [x] D5: a check finds no help text of the program, no salt and no project name in the new files.

## Outcome

[docs/lua-api/](../../docs/lua-api/README.md): 715 functions in 56 tables for firmware 3.10.1.12. 546 have arguments
read from the program, 165 belong to a property, and 4 stay without (`HandleMIDISysex`, `GetAttachedDevice`,
`touchStrip.Release`, `crossfader.Move`) and say so. Types are known for 486. Every entry has a description, more than
D7 asked for, since most needed only a few words.

**What it shows for the next specs**

- 006: `project.Save(filepath: string) → boolean`. `ExportSettings` is an object argument of all three exporter
  functions, as the crash reports said.
- 008: the event functions are complete, with positions in pulses from the start of the clip. The community found that
  `CreateNoteEvent(note, timeCode, velocity, length, probability)` also inserts the note into the selected clip,
  although the program text does not say so, and uses it on a Live III. So 008 has a way to write notes.
- 007: `ui.popups.ShowInfoPopup` and `ui.ShowTUIFeedback` can show a message on the MPC. The program has functions to
  read and write files, but `mpc.filesystem` is empty for a script.
- 009: nothing returns the notes of a clip; the community reads them with native code only. The saved file stays the
  source for notes.

**Checks**

- 43 functions that occur in eleven scripts of the community: the number of arguments agrees for 42. The exception,
  `ShowTUIFeedback`, is called there with one of two arguments, so the second one seems optional; noted in the entry.
- Two results the community got on the device agree without having been used: `mpc.tracks` takes names, and the argument
  order of `CopyClip`.
- One contradiction is marked: `tracks.SetCurrentTrack` takes a name according to the program, a number according to the
  community.
- `test/lua-api.test.ts` finds no run of seven words from the help texts and no salt in the new files.

**Review of the build (Sonnet, 25 findings):** 19 fixed, among them descriptions that claimed more than the source,
marks that `normalTracks[i]` had taken over from `currentTrack`, and missing community findings (SysEx bytes, row 0).
Two were wrong (the ranges of the arpeggiator and the file functions do have a source), four needed nothing.

**Deviations:** the check for project names was done by eye, not by a test. The tool takes about five minutes instead of
the 15 seconds of the prototype, because it looks at more functions.
