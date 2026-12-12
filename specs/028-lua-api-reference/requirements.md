# 028 Lua API reference: document first, then try

**Area:** both (reads the MPC, writes nothing on it) · **Version:** v2 · **Depends on:**
[005](../005-script-signing/requirements.md), [025](../025-script-build/requirements.md) · **Design:** –

## Goal

A reference of the Lua API of the MPC that says for every function what it does, which arguments it takes, and how sure
that is. 006 tried calls one by one: each try cost a build, a restart and an opened project, and three of them ended in
a crash. The answers were in the program the whole time: it holds a help text for many functions, and after a crash a
report that names the cause. With a reference, 006 to 009 start from known arguments, and others who write scripts for
the MPC can use it too.

## Facts

Found during 006 (2026-12-11 and 2026-12-12, firmware 3.10.1.12, MPC Live III):

- **Help texts.** `/usr/bin/MPC` holds the description of many scripting functions as plain text, next to the function
  name and most parameter names. `Help()` prints none of it on the device. A first count gives about 350 descriptions in
  the part that belongs to the scripting API. Nothing needs to be installed or restarted to read them.
- **What is not in the text.** Short names (such as `path`) are built in code and missing as text; the order of the
  arguments, the types and whether one may be left out are not always stated. The texts can be wrong in practice: the
  export settings are described as key-value pairs, but a Lua table crashes the app (006, run 4).
- **Types in the code.** The C++ type names of the bindings are in the file and give argument types for some functions.
  The code that reads the arguments can be disassembled; that settled which argument crashed.
- **Names at runtime.** A script can list every table and function it sees (`tools/dump` in 006). It shows what exists,
  not how to call it.
- **Crash reports.** After a crash a minidump is in `/data/sentry/.sentry-db/pending/`, with the address and the
  registers. It contains memory of the app. The journal holds `print` output and does not survive a reboot.
- **Community reference.** [open-mpc/mpc-controllers](https://github.com/open-mpc/mpc-controllers) has
  `docs/api-reference.md` for 3.10.1.8, generated from a runtime dump plus hand-written notes: names, few arguments. It
  welcomes findings with firmware build, device and how they were checked, and wants no Akai software and no salt in the
  repo. Documentation there is CC-BY-4.0, code MIT.

### Feasibility check (2026-12-12, local copy of the program, nothing run on the MPC)

- 298 functions of the program refer to the area with the scripting help texts. They register the API: each passes name,
  parameter names and help text of a Lua function to a common helper.
- **Run in an emulator, they give up these strings in order**, including the short names that are missing as text:
  `ExportClip(path, trackName, clipIndex, exportSettings)`, `ExportSequence(path, sequenceIndex, exportSettings)`,
  `project.Save(filepath)`, `project.LoadTrack(filepath, loadClips, loadArrange)`. The export calls agree with the crash
  reports of 006.
- Calls out of a function are skipped, and objects that do not exist are replaced by a placeholder. With that, 212 of
  the 298 run to the end; of those with more than three references to the area, 5 do not. All of them take about 15
  seconds.
- Not solved yet: where strings are built by small helper functions, these have to be run too; the table a function
  belongs to (`mpc.project`) has to be read along; argument types. Ghidra was not needed.
- The prototype is in `tools/prototype/`.

## Questions settled

- **Q1 Where does it live?** Here first, in `docs/lua-api/`; offered to the community repo later (D6).
- **Q2 May the help texts be quoted?** No, own words (D5).
- **Q3 How complete?** Everything that is found gets documented; only what 006 to 009 need is checked on the device
  (user, 2026-12-12; D7).
- **Q4 How does a text get matched to its function?** By the registration code, run in an emulator, not by the position
  in the file (D8).
- **Q5 How much code reading is worth it?** The emulator for everything; reading code by hand only for a function that
  is about to be called and whose arguments stay unclear. No Ghidra; 027 is merged into this spec.
- **Q6 What happens with a new firmware?** One command, no addresses in the tool (D9).

## Requirements

**Decisions**

- **D1 Two documents.** `docs/lua-api/README.md`, written by hand: how scripts are loaded, the timer, logs, crash
  reports, popups, known traps. `docs/lua-api/reference.md`, generated: one entry per function. — _because_ the
  generated part is rewritten with every firmware, the experience is not.
- **D2 Every entry carries its evidence:** _present_ (seen at runtime), _described_ (arguments and help text from the
  program), _read from code_, or _tested_ (device, firmware, date, result). — _because_ 006 showed that a described call
  can still crash.
- **D3 Descriptions and findings live in a file of their own**, edited by hand, that the generator merges in; it
  includes what does not work. A function without a description there is listed with its arguments and marked as not
  described yet. — _because_ a regenerated file must not lose them.
- **D4 Reading only.** No function is called on the device that could change something; at most the dump script of 006
  is installed, after the user agreed. — _because_ trying out is the job of 006 and later specs.
- **D5 Names, arguments and descriptions in own words are published; Akai's text is not.** The program file, extracted
  raw text, disassembly, crash reports, the salt and project names stay local. The tool prints the original texts for
  whoever runs it on the program of their own MPC. — _because_ the texts and the program are Akai's property
  ([ADR 0005](../../docs/adr/0005-signing-salt-stays-local.md)), and the repo is public.
- **D6 Sharing is a separate step the user approves**, after the reference has proven useful here: a contribution to
  `open-mpc/mpc-controllers`, not a second reference next to it. — _because_ it is outward-facing, and corrections are
  harder once others build on it.
- **D7 Everything found is documented; the device checks only what is needed next.** — _because_ reading is cheap and a
  device run costs the user a restart.
- **D8 Arguments come from the registration code, and a wrong match must show.** Names are compared with the runtime
  list: what is registered but not seen at runtime, or seen but not registered, is reported. — _because_ the position of
  a text in the file is only a hint, and some texts belong to the JavaScript side.
- **D9 Repeatable for a new firmware.** The tool finds the registration functions itself, names the firmware in its
  output, and reports what it could not read instead of leaving it out. — _because_ addresses change with every build.

**Non-goals**

- Calling undocumented functions (006), a Lua library or type definitions, other MPC models, changing the program.

## Acceptance criteria

- [ ] D9: one command builds the reference from a local copy of the program; another one fetches that copy from the MPC.
- [ ] D2/D8: every function of the runtime list is in the reference with its evidence; differences between both lists
      are shown.
- [ ] D3/D7: the functions 006 to 009 need (`project`, `exporter`, events, clips, sequencer, tracks, popups) have
      arguments and a description; the rest has arguments where the tool found them.
- [ ] D1/D3: the findings of 005 and 006 are in it, including the crashes, their causes and how to read a crash report.
- [ ] D8: a spot check against at least ten functions the community scripts call finds no wrong argument list.
- [ ] D5: no raw Akai text, binary content, salt or project name is in the repo.

## Outcome

_After the build: findings, deviations._
