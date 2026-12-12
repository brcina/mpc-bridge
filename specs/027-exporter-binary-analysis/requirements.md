# 027 Reverse-engineer `mpc.exporter` and `project.Save` from the MPC binary

**Area:** code (static analysis of a local file, no device access) · **Version:** v2 · **Depends on:**
[006](../006-probe-exporter-save/requirements.md) (the crash that motivates this) · **Design:** –

> **Closed on 2026-12-12 without a build, replaced by [028](../028-lua-api-reference/requirements.md).** 028 read the
> signatures from the code that registers the functions, without Ghidra. The fields of `ExportSettings` stay unknown and
> are not needed (028/D11).

## Goal

006 found that `mpc.exporter.ExportSequence()` without arguments crashes the MPC app with SEGV, repeatably, with no
popup open and a project loaded. The Lua side shows no way to construct the `Scripting::ExportSettings` object the
binary's sol2 bindings expect (006 Facts, API dump): no global name, no constructor, no table hanging off
`mpc.exporter`. Nothing is documented anywhere, officially or by the community (006, read-only search and net research).
Guessing arguments on the device costs a crash and a restart each time and risks the open project. This spec reads the
fields and real signatures from the program itself with Ghidra, so 006's stage 2 can try an actual argument instead of
guessing.

## Facts (2026-12-11, from 006 and this spec's own first steps)

- `/usr/bin/MPC` (134 MB, ARM64 ELF, ships with symbols: 8456 dynamic symbols, including mangled C++ names) was copied
  to a local machine (SHA-256 checked against the device) for analysis only; it is never committed (ADR 0005 covers Akai
  binaries the same as the salt).
- The community tool `refs/mpc-controllers/examples/force-link/tools/luaimpl.py` (with `refs.py`) found the registration
  site of `ExportClip`, `ExportSequence` and `ExportSong` in the binary (a sol2 `set_function` call). Reading the
  surrounding ARM64 instructions by hand showed only string construction for the function names, not the argument types
  or a call to the real native function; manual disassembly did not get further.
- The native exporters behind the Lua names are visible as C++ symbols:
  `ClipExporter::ExportMIDIClip(Project, Track*, unsigned int, Settings)`, `ExportAudioClip`, `ExportAllClips`,
  `ExportALSProject`, and `MixdownGenerator::ExportSong(MixdownProperties, …)`. Two sol2 function types with an
  `ExportSettings` parameter exist: `void(string, string, unsigned int, ExportSettings)` and
  `void(string, unsigned int, ExportSettings)`. Which Lua function has which signature, and the fields of
  `ExportSettings`, are not readable as plain strings.

## Open questions

- What fields does `Scripting::ExportSettings` have, and how is an instance meant to be created — from a Lua table that
  sol2 auto-converts, from default-constructing and then setting properties, or not from a script at all (an internal
  testing hook Akai never meant for third-party scripts)?
- Is the crash a generic "a required argument is missing" fault, or specific to `ExportSettings` default-constructing
  into an invalid state (for example a null pointer a later step dereferences)?
- Does `mpc.project.Save`'s binding take arguments the names list does not show (an optional path, a flag)?

## Requirements

**Decisions**

- **D1 Scope: static analysis only, of a local copy, with Ghidra.** No device access, no Lua call, no project touched.
  The local copy and any Ghidra project stay off the repo (D2); only identifier names and field layouts that come out of
  it may be written here — never a dump of decompiled code or binary content. — _because_ 006 already showed that
  guessing on the device is expensive, and the question is answerable from the file alone.
- **D2 The binary and the Ghidra project are never committed, published or sent anywhere,** the same as the signing salt
  (ADR 0005). — _because_ it is Akai's property, not this project's.
- **D3 A finding here is a candidate for 006, not a result by itself.** If a constructible shape for `ExportSettings`
  turns up (a table shape, a set of setters, default values that are not obviously invalid), it is handed to 006 to try
  on the device once, under 006's own rules (D5 there): copy, save first, popup check, one call, `pcall`. — _because_
  only a device run proves whether a call actually works; static analysis can be wrong about calling conventions it has
  not fully resolved.
- **D4 Time-boxed, best-effort.** This is reverse engineering with no documentation to check against. The spec ends with
  whatever was found, including "not found", once the two open questions about `ExportSettings` and the three Export
  signatures are answered or clearly stuck (for example: the type is opaque even in Ghidra's decompiler output, or needs
  a disassembly skill level beyond what is available). — _because_ open-ended reverse engineering has no natural
  acceptance criterion otherwise.

**Non-goals**

- Calling any of these functions, on the device or anywhere else (006's job, using this spec's findings).
- Decompiling the whole binary; only the identifiers already named in Facts and whatever leads from them.
- Any device write, restart, or project access.
- Publishing decompiled code, strings from the binary beyond identifier names, or the binary itself, anywhere outside
  this local analysis.

## Acceptance criteria

- [ ] A Ghidra project was created from the local copy of `/usr/bin/MPC` and its analysis was run.
- [ ] `Scripting::ExportSettings`: fields and constructor(s) found and recorded under Outcome, or "not found" with where
      it was looked (D4).
- [ ] The real signatures of `ExportClip`, `ExportSequence`, `ExportSong` and the binding of `mpc.project.Save` recorded
      under Outcome, or "not found".
- [ ] No device access happened during this spec's work; the binary and any Ghidra project are not in the repo (checked
      with `git status`, `.gitignore`).

## Outcome

_After the analysis: findings, or why it stopped._
