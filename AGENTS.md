# AGENTS.md

Notes for AI assistants working on `mpc-bridge`. What the project is: [README.md](README.md).
Workflow, conventions and repo rules: [CONTRIBUTING.md](CONTRIBUTING.md). They apply in full.

## Starting a task

1. [TODO.md](TODO.md): status and phase of the ticket.
2. The ticket in `backlog/`: goal, open questions, shared understanding.
3. The spec in `specs/` if the ticket names one. It is binding; a chat history is not.
4. For architecture questions the ADRs in [docs/adr/](docs/adr/README.md); for file format questions
   [docs/xpj-format.md](docs/xpj-format.md).

- When a ticket is in **Idea** or **Grill**, clarify the open questions with the user first and record the outcome in
  the ticket, then write the spec, then the code.
- When behaviour changes, update the spec first.

## Working with the user

- Commits carry only the human author, without co-author or "Generated with" lines.
- Agree on any command that writes on the device with the user first.
