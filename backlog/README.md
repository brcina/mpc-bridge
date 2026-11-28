# Backlog

Tickets for `mpc-bridge` and everything on the device. One ticket = one file.

## Ticket lifecycle

| Phase | What happens | Output |
|---|---|---|
| **Idea** | Create the ticket: goal, first tasks, open questions | Ticket file |
| **Grill** | Work through the open questions systematically until nothing essential is left open | "Shared understanding" section in the ticket |
| **Spec** | Turn the shared understanding into a binding description: behaviour, interfaces, examples, acceptance criteria | File/section in [`../specs/`](../specs/README.md) |
| **Build** | Code + tests against the spec | Code, tests |
| **Done** | Record findings under "Outcome", align the spec with what was built | – |

- **Ticket** = *why* and *how the solution came about* (questions, decisions with reasons). Kept as a record.
- **Spec** = *what holds*. Implementation reads the spec, not a chat history: that makes the context unambiguous
  and repeatable. When something changes later, the spec is updated, not just the ticket.
- **ADR** ([`../docs/adr/`](../docs/adr/README.md)) = a decision that outlives the ticket (e.g. "write only to new clips").
  Comes out of the grill phase; the ticket then just links it (`→ ADR 0004`).
- **Glossary** ([`../GLOSSARY.md`](../GLOSSARY.md)) = fixed terms. Add new terms from the grill phase there.
- Shortcuts are fine: small tickets (e.g. 001) need no spec, pure probes (006) no long grill phase.

## Rules

- **Status and phase live only in [`../TODO.md`](../TODO.md)** (checkbox, link, phase).
- File name: `NNN-short-title.md`; numbers are never reused.
- Number decisions in a ticket (`D1`, `D2` …) so specs and code can refer to them (`003/D2`).
- New ticket: copy `_template.md`, take the next free number, add a line with "Phase: Idea" to `TODO.md`.
