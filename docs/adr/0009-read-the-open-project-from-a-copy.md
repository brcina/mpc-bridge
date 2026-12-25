# 0009 Read the open project from a copy the MPC saves

**Status:** Accepted, amended by ADR 0012 (the command file is replaced by USB MIDI) · **Date:** 2026-12-12 · **Spec:** 007

## Context

ADR 0001 reads the saved `.xpj`, so changes the user has not saved are invisible, and advice rests on an old state
without anyone noticing. A script cannot read notes, but `mpc.project.Save(path)` writes the state in memory to a second
file and leaves the open project, its undo history and its unsaved mark alone (spec 006 and 007, tried on the device).

## Decision

A script of our own, installed by the user, saves a copy to `/nvme/mpc-mate` (the internal SSD, not the memory the app needs) when the computer asks for one through a command file. The computer fetches it over SSH, deletes it, and reads it like any project. Without a copy the open project gives no content, only the reason, because an old file looks like the real state. A switch in the configuration (`readOnly`) reads the saved file or the AutoSave instead, with a notice in every result (D6, D14 of spec 007, 2026-12-20).

## Consequences

- Answers show the unsaved state, including projects that were never saved.
- SSH is no longer used for reading only: a command file (`/tmp`) and the copy (`/nvme/mpc-mate`) are written and removed. Project files
  on the drives are still never modified over SSH (ADR 0001).
- A script runs in the MPC app all the time and saves far more often than a user would. What this costs is measured in
  spec 031.
- Without the script (not installed, or not loaded) the open project is read only in the read-only mode.
- Each question writes the samples of the project to the SSD; writing them only once is spec 033.
- The script needs MPC 3.11 (unsigned scripts, [ADR 0011](0011-scripts-without-signature-reload-by-setting.md)); before that it depended on the signing salt (ADR 0005, superseded).
