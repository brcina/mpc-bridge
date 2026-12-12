# 0007 Spec-driven workflow: idea → requirements → design → code

**Status:** Accepted, amended by [0008](0008-spec-on-main-pr-for-build.md) (2026-12-12) · **Date:** 2026-11-29 · **Spec:** – · Supersedes [0006](0006-ticket-grill-spec-workflow.md)

## Context

ADR 0006 kept tickets in `backlog/` and specs by topic in `specs/` side by side. In practice the two overlapped (the
ticket's decisions and the topic spec told the same story), topic specs mixed requirements with implementation
details, and there was no reviewed design step between spec and code.

Spec-driven development as practised with GitHub spec-kit and Kiro cuts specs per piece of work and separates _what_
from _how_.

## Decision

- One folder per piece of work: `specs/NNN-title/`.
- An idea starts as `requirements.md` with goal and open questions; the grill phase turns it into the requirements
  (what and why, numbered decisions, acceptance criteria, no implementation). There is no separate ticket.
- `design.md` is derived from the requirements: modules, interfaces, errors, testing, and the tasks as a checklist.
- The user approves the requirements and the design before code is written.
- `ROADMAP.md` holds order and status, nothing else.
- ADRs and the glossary stay as they are.

## Consequences

- One document per question: what (requirements), how (design), when (roadmap), why long-term (ADR).
- Specs are snapshots of a piece of work. The current behaviour of the whole tool is described by README, `--help`
  and the tests; a later spec that changes earlier behaviour says so explicitly ("changes 003/D9").
- Small pieces of work may skip the design or keep the grill phase short.
