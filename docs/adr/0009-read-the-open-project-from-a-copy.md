# 0009 Read the open project from a copy the MPC saves

**Status:** Accepted · **Date:** 2026-12-12 · **Spec:** 007

## Context

ADR 0001 reads the saved `.xpj`, so changes the user has not saved are invisible, and advice rests on an old state
without anyone noticing. A script cannot read notes, but `mpc.project.Save(path)` writes the state in memory to a second
file and leaves the open project, its undo history and its unsaved mark alone (spec 006 and 007, tried on the device).

## Decision

A script of our own, installed by the user, saves a copy to `/tmp` when the computer asks for one through a command
file. The computer fetches it over SSH, deletes it, and reads it like any project. Without a copy, the saved file and
the AutoSave are read as before.

## Consequences

- Answers show the unsaved state, including projects that were never saved.
- SSH is no longer used for reading only: a command file and the copy are written to `/tmp` and removed. Project files
  on the drives are still never modified over SSH (ADR 0001).
- A script runs in the MPC app all the time and saves far more often than a user would. What this costs is measured in
  spec 031.
- The script depends on the signing salt and has to be installed again when a firmware changes it (ADR 0005).
