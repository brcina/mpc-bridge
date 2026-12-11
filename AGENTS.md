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

- **Idea:** run the grill phase with the user, including the device checks (`CONTRIBUTING.md`); record the outcome
  in `requirements.md`. Then start the requirements review (`CONTRIBUTING.md`), settle its findings with the user,
  and only then ask for approval.
- **Requirements** approved: write `design.md`, then let the user review it.
- **Ready** (design approved): wait. The build starts only when the user explicitly asks for it.
- **Ready → Build:** first the spec check with a small model, then build on a branch `spec/NNN-…` (models: see
  `CONTRIBUTING.md`), tick off the tasks.
- **Review:** run the AI review from `CONTRIBUTING.md` (a separate agent with only diff, spec and standards, e.g. a
  code-review skill), fix the findings (a fix with new logic gets a short review of that commit, step 4 in
  `CONTRIBUTING.md`), write `manual-test.md` and hand over to the user. After the manual test: tick the acceptance
  criteria, start difit for the user's review. Only then ask before opening the pull request.
  Nothing from the reviews goes onto GitHub. Never merge.
- Behaviour changes during the build: update the spec first, then the code.

## Working with the user

- Commits carry only the human author, without co-author or "Generated with" lines.
- Agree on any command that writes on the device with the user first.
