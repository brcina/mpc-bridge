# 0005 The script-signing salt stays on the user's own device

**Status:** Accepted · **Date:** 2026-11-28 · **Spec:** 005

## Context

Controller scripts need `checksum = sha256(lua ‖ salt)`. The salt lives in the MPC binary and belongs to Akai.

## Decision

The salt is read at runtime from the user's own MPC and is never written to the repo, committed, published or sent
to external services. The same applies to Akai binaries.

## Consequences

- Signing only works with access to one's own MPC (SSH).
- Code must never write the salt to a file inside the repo; `.gitignore` covers `*.salt` and `secrets/` as a safety net.
