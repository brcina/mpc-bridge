# 029 Read notes from the running app, without the project file

**Area:** both · **Version:** later, no date · **Depends on:** outcome of 006 (a saved copy may be enough)

## Goal

The assistant sees the notes as they are on the MPC right now. Today it reads the saved `.xpj`, so every change needs a
save first. Asked for in daily use (2026-12-04, see [009](../009-live-state/requirements.md)); set aside by the user on
2026-12-12 as "some day".

## Facts

- A Lua script alone cannot do it: it can add, change and delete notes, but no function returns the notes of a clip
  (006, 028).
- [MPC Clip Bridge](https://github.com/stampman3000-jpg/mpc-clip-bridge) (MIT, by stampman3000-jpg) can. From its
  documentation, version 1.4.0, commit `ac45182`; not tried, the source not reviewed:
  - It is a native library that is loaded into the MPC app (`LD_PRELOAD`) and hooks three of its functions.
  - Programs on the MPC talk to it over the socket `/run/mpc-ext.sock`. Its command-line tool `mpc-clip-ctl` can be run
    over SSH: `hello`, `tracks`, `list`, `pos`, `read <col> <row>`. So the laptop needs no helper of its own there.
  - `READ` returns tick, note, velocity, length and probability; 960 ticks per quarter note, at most 2048 notes per
    clip, without a sign that notes were left out. The count in `LIST` shows it.
  - `HELLO` has a counter that changes with the project, so "has anything changed?" is cheap to ask.
  - It works only with app builds it knows, otherwise it does nothing. 3.10.1.12 is supported; on a Live III reading was
    reported to work, but with a build from source, not with the released archive.

- The official SDK 1.0 (MPC 3.11, `refs/mpc-sdk`) has no function either: `events` has `GetSize()` and writers only. The
  bridge arms only for the exact build ID it knows (3.10.1.12 today), so after the update to 3.11 it stays inert until a
  profile for the new build is added (`docs/PORTING.md` of the bridge: RTTI vtables, three hook anchors, struct offsets).
  User (2026-12-20): asks inMusic for a read function in the official API; draft in `research/akai-feedback-read-events.md`
  (outside the repo).

## Direction (user, 2026-12-20)

A mix of sources: the copy of 007 (with 033), the Lua script for what it can tell, and the Clip Bridge as an optional
source for live notes and the change counter. The risk of a crash is not seen as dramatic by the user, and a later
support by Akai is hoped for. Kept: the bridge is never required, because the repository is public and others lose
unsaved work if the app falls (assistant's reservation).

## Open questions

- Is it still needed? Probably not: `project.Save(path)` writes the current state to a second file (006, 2026-12-12), and
  reading that file gives the same without foreign code in the app.
- Is the risk acceptable? A fault in the library can take the app down, with everything that is not saved. A firmware
  update switches it off until a new version is out.
- How does it behave next to the other libraries and scripts on the MPC, and does removing it leave no trace?
- The notes alone are not the whole picture: mutes, transpose, loops and pad settings come from the project file today.
  Mix live notes with the saved rest, or show notes only?

## Requirements

_Open: outcome of the grill phase._

## Solution ideas

_Input for the design, not binding._

- [ ] Optional second source next to the project file: use it if `mpc-clip-ctl hello` answers, fall back to the file,
      and say in the source line which one it was
- [ ] Reading only; the bridge could also write notes, launch clips and change lengths, which belongs to 008

- [ ] Read the memory of the app from outside (user, 2026-12-25, only an idea, nothing tried): over SSH as root, through
      `/proc/<pid>/mem`, without a library in the app. Reading alone should not bring the app down, unlike the bridge. The
      hard part is the same: the project lies there as C++ objects linked by addresses, not as a file; the layout is
      undocumented and can change with every firmware, and the MPC may change the data while it is read. The struct
      offsets of the bridge for 3.10.1.12 (`docs/PORTING.md`) would be a start. Gain over the copy: no blocked screen.

**Non-goals**

- An own native library in the MPC app.

## Note (moved from the roadmap, 2026-12-12)

Set aside by the user: possible with the community addin MPC Clip Bridge, probably not needed, as 006 found a way to
save a copy. The user sees the copy of 007 as a detour for lack of a better way: look again when one turns up.
