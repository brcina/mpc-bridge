# 0005 The script-signing salt stays on the user's own device

**Status:** Superseded by [0011](0011-scripts-without-signature-reload-by-setting.md) · **Date:** 2026-11-28 · **Spec:** 005

## Context

Controller scripts need `checksum = sha256(lua ‖ salt)`. The salt belongs to Akai and lives in the user's own MPC —
on firmware 3.10.1.12 (the only one checked) as a plain string in the running process's memory rather than at a static offset in
the binary (see spec 005, Q1).

## Decision

The salt is read at runtime from the user's own MPC and is never written to the repo, committed, published or sent
to external services. The same applies to Akai binaries.

## Consequences

- Signing only works with access to one's own MPC (SSH).
- Code must never write the salt to a file inside the repo; `.gitignore` covers `salt`, `*.salt` and `secrets/` as a safety net.
