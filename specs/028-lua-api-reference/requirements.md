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

## Open questions

- **Q1 Where does it live?** Proposal: developed here under `docs/lua-api/`, then offered to the community repo as a
  contribution, so there is one shared reference in the end and not two competing ones.
- **Q2 May the help texts be quoted?** They are Akai's text. Proposal: publish names, arguments, types and a description
  in own words; the extracted raw text stays local, like the binary and the salt
  ([ADR 0005](../../docs/adr/0005-signing-salt-stays-local.md)). The tool is published, so everyone can read the
  originals from their own MPC.
- **Q3 How complete?** All tables at once, or first what 006 to 009 need (`project`, `exporter`, `events`, `clipMatrix`,
  `sequencer`, `tracks`, `ui.popups`, `commandManager`) and the rest as a generated list without descriptions?
- **Q4 How does a text get matched to its function?** By position in the file, by the code that registers the function,
  or both? How are missing parameter names and the order found, and how is a wrong match noticed?
- **Q5 How much code reading is worth it?** Only for functions that are about to be called, or for all? Is the small
  disassembler used in 006 enough, or is Ghidra needed? The draft of 027 would be merged into this spec.
- **Q6 What happens with a new firmware?** Is the extraction repeatable with one command, and does it show what changed?

## Requirements

_Draft, to be settled in the grill phase._

**Decisions (proposed)**

- **D1 Two documents.** `docs/lua-api/README.md`, written by hand: how scripts are loaded, the timer, logs, crash
  reports, popups, known traps. `docs/lua-api/reference.md`, generated: one entry per function. — _because_ the
  generated part is rewritten with every firmware, the experience is not.
- **D2 Every statement carries its evidence:** _present_ (seen in the dump), _described_ (help text), _read from code_,
  or _tested_ (device, firmware, date, result). — _because_ 006 showed that a described call can still crash.
- **D3 Own findings are kept in a file of their own** that the generator merges in, including what does not work. —
  _because_ a regenerated file must not lose them.
- **D4 Reading only.** The spec calls no function that could change something and installs at most the dump script. —
  _because_ trying out is the job of 006 and later specs, and it gets cheaper afterwards.
- **D5 What stays local:** the program file, extracted raw text, disassembly, crash reports, the salt, project names. —
  _because_ it is Akai's property or private, and the repo is public.
- **D6 Sharing is a separate step the user approves**, after the reference has proven useful here. — _because_ it is
  outward-facing, and corrections are harder once others build on it.

**Non-goals**

- Calling undocumented functions (006), a Lua library or type definitions, other MPC models, changing the program.

## Acceptance criteria

- [ ] One command builds the reference from the user's own MPC.
- [ ] Every function of the runtime dump is listed, with its evidence level; functions without a description are visible
      as such.
- [ ] The functions 006 to 009 need have arguments and a description, or say what is unknown.
- [ ] The findings of 005 and 006 are in it, including the crashes and their causes.
- [ ] A spot check against functions with known behaviour (for example the ones the community scripts call) finds no
      wrong match.
- [ ] No raw Akai text, binary content, salt or project name is in the repo.

## Outcome

_After the build: findings, deviations._
