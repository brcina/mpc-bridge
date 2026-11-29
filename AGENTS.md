# AGENTS.md

Notes for AI assistants working on `mpc-bridge`. What the project is: [README.md](README.md).
Workflow, conventions and repo rules: [CONTRIBUTING.md](CONTRIBUTING.md). They apply in full.
An `AGENTS.md` in a parent folder outside this repo (personal working rules, e.g. conversation language)
applies as well, if present; for anything about this repo, this file and `CONTRIBUTING.md` take precedence.

## Starting a task

1. [ROADMAP.md](ROADMAP.md): which spec, which phase.
2. `specs/NNN-title/requirements.md`: goal, decisions, acceptance criteria. Binding; a chat history is not.
3. `specs/NNN-title/design.md` if it exists: modules, tasks.
4. ADRs in [docs/adr/](docs/adr/README.md) for architecture, [docs/xpj-format.md](docs/xpj-format.md) for the file format.

What to do depends on the phase:

- **Idea:** run the grill phase with the user; record the outcome in `requirements.md`.
- **Requirements** approved: write `design.md`, then let the user review it.
- **Ready** (design approved): wait. The build starts only when the user explicitly asks for it.
- **Ready → Build:** first the spec check with a small model, then build on a branch `spec/NNN-…` (models: see
  `CONTRIBUTING.md`), tick off the tasks.
- **Review:** run the AI review from `CONTRIBUTING.md` (a separate agent with only diff, spec and standards, e.g. a
  code-review skill), fix the findings, then ask before opening the pull request; post the findings as one PR comment. Answer the user's PR comments on the branch. Never merge.
- Behaviour changes during the build: update the spec first, then the code.

## Working with the user

- Commits carry only the human author, without co-author or "Generated with" lines.
- Agree on any command that writes on the device with the user first.
