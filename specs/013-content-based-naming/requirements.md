# 013 Content-based naming of clips and scenes

**Area:** code · **Version:** later · **Depends on:** 012, 004

## Goal

Clip and scene names on the MPC are often unchanged defaults or wrong. The assistant describes and names clips and
scenes from their content (notes, automation), e.g. "driving 808 pattern on C#, 8 bars".

## Open questions

- Reconstruct the structure of an arrangement from content when locators are missing or wrong? Proof of concept
  in 012 (bars matched against scene clips) worked on a test arrangement.
- Where do the names live: only in the conversation, stored locally (e.g. next to the cache, keyed by content
  fingerprint), or written back to the MPC (a write: 005/008, ADR 0004)?
- Should names follow content changes (fingerprint changes → name invalid)?

## Requirements

_Open: outcome of the grill phase._

## Acceptance criteria

- …
