# 0006 Workflow ticket → grill → spec → code

**Status:** Superseded by [0007](0007-spec-driven-workflow.md) · **Date:** 2026-11-28 · **Ticket:** –

## Context

Development happens with changing AI assistants over many sessions; a chat history is not reliable context. Common
practice for AI-assisted development is spec-driven development (e.g. GitHub spec-kit): clarify, specify, then build.

## Decision

- Tickets in `backlog/`, phases Idea → Grill → Spec → Build → Done.
- Grill phase: shared understanding, recorded in the ticket.
- Specs by topic in `specs/`, binding and written before the code.
- Decisions that outlive a ticket as ADRs in `docs/adr/`, terms in `GLOSSARY.md`.
- Status and phase only in `TODO.md`.
- Everything in the `mpc-bridge` repo, versioned with the code.

## Consequences

- New sessions read TODO → ticket → spec → ADRs/glossary instead of a chat history.
- More writing; small tickets may skip the spec and a long grill phase.
