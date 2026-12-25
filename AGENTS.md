# AGENTS.md

Notes for AI assistants working on `mpc-mate`. What the project is: [README.md](README.md).
Workflow, conventions and repo rules: [CONTRIBUTING.md](CONTRIBUTING.md). They apply in full.
An `AGENTS.md` in a parent folder outside this repo (personal working rules, e.g. conversation language)
applies as well, if present; for anything about this repo, this file and `CONTRIBUTING.md` take precedence.

## Starting a task

1. [ROADMAP.md](ROADMAP.md): which spec, which phase.
2. `specs/NNN-title/intent.md` (plain words, for the user) and `specs/NNN-title/requirements.md`: goal, decisions, acceptance criteria. Binding; a chat history is not.
3. `specs/NNN-title/design.md` if it exists: modules, tasks.
4. ADRs in [docs/adr/](docs/adr/README.md) for architecture, [docs/xpj-format.md](docs/xpj-format.md) for the file format.

What to do depends on the phase:

- **New spec:** `npm run new-spec -- short-title` (`-- short-title bug` for a bug), never look for the next number by hand
  or from `ROADMAP.md` or another overview. For an idea that gets a number before its spec exists (e.g. a
  ROADMAP line), `npm run new-spec` without a title prints the next free number and creates nothing.
- **Idea:** first challenge it with the user ("Challenging an idea" in `CONTRIBUTING.md`: why, gain, cheaper way,
  doing nothing, worth) and write `intent.md`; the user confirms, parks or drops it. A bug with an obvious aim gets the
  short `intent-bug.md` and no challenge. Then run the grill phase with the user, including the device checks
  (`CONTRIBUTING.md`); record the outcome in `requirements.md`, on `main`, and decisions of a new spec in
  `decisions.md`. Then start the requirements review (`CONTRIBUTING.md`), settle its findings with the
  user, and only then hand the file over to the user to read.
- **Requirements** finished: write `design.md` and `manual-test.md`, on `main`, and hand them over in the same way.
- **Handing over a spec file:** commit, then open it for the user. When they are finished, `git diff` shows their edits.
  Answer every `> ?` line, work it into the text in English and commit without it. Repeat while the user
  keeps editing ("Editing a spec" in `CONTRIBUTING.md`).
- **A question that reading cannot settle**, in either phase: "Research" in `CONTRIBUTING.md`. Trial code lives on
  `research/NNN-…`, raw output is saved at once. It is finished when every step of the list there is done.
- **Ready** (Definition of Ready met, `CONTRIBUTING.md`): report it as a short list with the acceptance criteria and
  non-goals, then wait. The build starts only when the user explicitly asks for it; that is the approval.
- **Ready → Build:** create the branch `spec/NNN-…` from `main`, run the spec check with a small model, then build
  (models: see `CONTRIBUTING.md`), tick off the tasks.
- **Review:** run the AI review from `CONTRIBUTING.md` (a separate agent with only diff, spec and standards, e.g. a
  code-review skill), fix the findings (a short review of a fix commit only for security, locks, data loss or device writes, step 4 in
  `CONTRIBUTING.md`), then hand
  `manual-test.md` over to the user. After the manual test (gone through together): write the result into "Outcome", tick the acceptance
  criteria, start difit for the user's review. Only then ask before opening the pull request.
  Nothing from the reviews goes onto GitHub. Never merge.
- The spec changes during the build: commit it on `main`, apart from the code (`CONTRIBUTING.md` says when the user
  approves first).

## Working with the user

- Before the user pushes `main` with more than a few unpushed commits, squash them by topic ("Conventions" in
  `CONTRIBUTING.md`) and say so; do not wait to be asked.
- Commits carry only the human author, without co-author or "Generated with" lines.
- Agree on any command that writes on the device with the user first.
- The user takes in documentation better as a picture than as text. Show a process, the architecture or a phase as a
  Mermaid diagram, with little text beside it, and open the file in Typora when handing it over. Rules per diagram type,
  colours and size: "Diagrams" in `CONTRIBUTING.md`. When the workflow or the way the parts talk to each other
  changes, update `docs/workflow.md` or `docs/architecture.md` in the same commit.
