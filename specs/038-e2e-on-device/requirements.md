# 038 End-to-end tests on the device

**Area:** both · **Version:** v2 · **Depends on:** 008, 037 · **Design:** –

## Goal

The AI runs tests itself against the real MPC (over SSH), so a script change is checked on the device and not only
against the made-up MPC in `test/lua`. Idea of the user (2026-12-20): "some kind of e2e framework with the MPC, so you
can run the tests yourself, with a real machine or with the desktop software".

## Open questions

- Device: install the script, restart the app, write a clip, read the copy, assert the notes, take back, assert nothing
  is left. Does a project stay open after the restart, or must the user open a test project first?
- Does the run need a dedicated test project on the device (name, content), and who creates it?
- How is it kept out of `npm test`? Own command (e.g. `npm run e2e:device`), run only on the user's word, because it
  writes to the device.
- Desktop software: do device scripts load there at all (`research.md` says unconfirmed)? Is the Lua API the same?
  Cheap check by the user first; if no, the desktop half is closed.
- Ask `mpc-manual-research` first (SDK FAQ "standalone versus desktop", manuals) before any device test.
- What stays a manual test anyway (display, sound)?

## Requirements

_Idea only; the grill phase has not started. Not planned for 2026-12-20; the user said "not today"._

**Decisions**

- None yet.

**Non-goals**

- Replacing `manual-test.md` for what only a human sees or hears.

## Acceptance criteria

- [ ] To be set in the grill phase.

## Outcome

_After the build: findings, deviations._
