# Contributing

How work on `mpc-mate` is organised: from an idea to merged code. Why it works this way:
[ADR 0007](docs/adr/0007-spec-driven-workflow.md), [ADR 0008](docs/adr/0008-spec-on-main-pr-for-build.md).

## Setup

```sh
nvm use             # Node 24 (.nvmrc)
npm install
npm test            # node:test, synthetic tests and real projects from test/fixtures/
npm run typecheck   # tsc, type check only (noEmit)
npm run format      # Prettier over all Markdown files
```

**Test data:** real projects the tests refer to live in `test/fixtures/` and are committed, so CI tests against them
too. They are songs of the maintainer, published with their consent. `samples/` is git-ignored: put your own `.xpj`
files there to try things out.

## Workflow

Spec-driven development: every piece of work starts as an idea, becomes requirements, then a design, then code.
The same as pictures, to get the overview first: [docs/workflow.md](docs/workflow.md).

It has two halves:

- **Spec phase, on `main`, without a pull request.** The spec is text; the user reads and edits it in a Markdown editor
  until they approve it.
- **Build phase, on a branch, one pull request.** The AI assistant builds on its own; the user comes back in for the
  manual test, the code review and the merge.

| Phase            | What happens                                                                                                                                                                                                                                                                                                                                                            | Where    | Result                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------- |
| **Idea**         | `npm run new-spec -- short-title` creates `specs/NNN-short-title/` with `intent.md`, `requirements.md` and `decisions.md` from the template and the next free number (never reused). The assistant writes `intent.md` first and the user confirms it before the grill phase: goal and open questions go into `requirements.md`. Add the line it prints to `ROADMAP.md`. | `main`   | `intent.md`, `requirements.md` with goal and questions    |
| **Requirements** | Grill phase: work through the open questions until nothing essential is left open. Then the requirements review (below). The user [edits and approves](#editing-a-spec).                                                                                                                                                                                                | `main`   | `requirements.md`: what and why                           |
| **Design**       | Derive the technical plan and the [manual test](#manual-test) from the approved requirements. The user [edits and approves](#editing-a-spec).                                                                                                                                                                                                                           | `main`   | `design.md`: how, ending with the tasks; `manual-test.md` |
| **Ready**        | Requirements, design and manual test approved. Nothing happens until the user explicitly starts the build, so specs can be prepared ahead.                                                                                                                                                                                                                              | –        | –                                                         |
| **Build**        | Code and tests against requirements and design, tasks ticked off                                                                                                                                                                                                                                                                                                        | a branch | Code, tests                                               |
| **Review**       | See [Review](#review)                                                                                                                                                                                                                                                                                                                                                   | a branch | Pull request, merged by the user                          |
| **Done**         | Findings under "Outcome", deviations written back into the spec, checkbox in `ROADMAP.md`                                                                                                                                                                                                                                                                               | a branch | –                                                         |

The build branch is called `spec/NNN-short-title`. A spec on `main` is not necessarily approved: only its phase in
`ROADMAP.md` says so.

Shortcuts are fine: small pieces of work may skip the design, pure probes need no long grill phase.

### Editing a spec

Requirements, design and manual test go back and forth as files, one round at a time, until the user approves:

1. The assistant writes the file, commits it on `main` and opens it for the user. The commit comes first, so that
   `git diff` shows exactly what the user changes afterwards.
2. The user edits the text directly, in any language. A question or note that is not text for the spec gets a line of
   its own that starts with `> ?`.
3. When the user says they are finished, the assistant reads the diff, answers every `> ?` line, works the result into
   the text in English, removes the line and commits. The repo is public, so a `> ?` line is never committed.

The approval is the user's explicit word, not the absence of further notes. The assistant then sets the phase in
`ROADMAP.md`.

### Research

An optional side trip from the requirements or the design, for a question that thinking and reading cannot settle
("can the MPC do this at all?", "does this way work?"). Elsewhere this is called a spike.

1. **The question first.** `requirements.md` says what should be found out, and how the answer will be recognised.
2. **The cheapest source first:** the official SDK (`../refs/mpc-sdk`), then manuals and the web, then a trial on the laptop,
   the device last.
3. **Trial code lives on a branch `research/NNN-short-title`**, not on `main`.
4. **Raw output is saved off the device right away.** The journal of the MPC does not survive a restart; the API dump of
   006 was lost that way. What may be public goes onto the research branch, the rest stays in a local, ignored folder.

**Research is finished when the question is answered, not when code works.** "It does not work" is an answer too. It ends
without a pull request, with these steps:

- [ ] The answer is in the spec on `main`, with date, firmware and how it was found out. What matters beyond the spec is
      in the document it belongs to ([docs/research.md](docs/research.md), the file format, the Lua API reference).
- [ ] What was not tried is named, and is an open question in the spec that needs it.
- [ ] If other specs wait for the answer: a recommendation for them, and their texts are adjusted.
- [ ] The device is as it was before: scripts removed, checked after a restart. Test files left on it are listed for the
      user.
- [ ] The few scripts that will be used again are in `specs/NNN-short-title/tools/`, with a `README.md`: what each
      does, what it is kept for, how to run and remove it. They stay trial code: what becomes
      part of the tool is made again in the build, with tests and review.
- [ ] The branch is deleted, after asking the user.
- [ ] `ROADMAP.md`: a research with a spec of its own is "Done (research)".

Then the requirements or the design go on where they stopped. If several specs wait for the same answer, the research gets
a spec of its own, without design and build (example: [006](specs/006-probe-exporter-save/requirements.md)).

### Device checks in the grill phase

The most common form of [research](#research): a look at the device, usually without code.

Every decision that rests on how the device behaves (what a setting does, how values combine, what is shown where) is
checked on the real device during the grill phase, before the requirements are approved, unless the user explicitly
says not to. The file only shows what is stored, not how the MPC applies it. Use values that can be told apart
(3 and 12, not 3 and 3), say what should be heard or seen, and read the saved file afterwards. Results go into
`requirements.md` with date; a check the user explicitly waives is marked there as not checked.

Introduced with 015 (2026-12-05): a conclusion drawn from one save (keygroup transpose a copy of the track value)
was wrong; the device showed two levels that add up.

Before a device check, look the behaviour up: the official SDK (`../refs/mpc-sdk`: Lua API, file formats, plugins and
presets; it describes MPC 3.11, the device may run an older version) and the official MPC user guide first, then other
books and the web, each
answer with its source (page or URL). The device check then covers what the sources leave open, and always which
stored value means which setting, since manuals describe the screen, not the file. Manuals and books are not part
of this repo (copyright); the spec names the version used. Introduced with 017 (2026-12-06): the manual settled mute
groups and trigger modes, the device showed that warp did not act as the manual reads.

### Unknown stays visible

What a spec does not resolve is marked in the output (`length unknown`, `trigger mode 5 unknown`), not left out or
guessed, and gets a follow-up in `ROADMAP.md`. A missing field reads as "nothing there"; a marked one lets the
assistant say it does not know. Introduced with 017 (2026-12-06).

### Requirements review

After the grill phase and before the user approves, a separate agent reviews `requirements.md` in a fresh context
(Sonnet). It knows nothing of the grill conversation and gets only the spec, the specs it touches, the findings that
started it, the file format, the current code and the sample projects. It looks for contradictions (inside the spec,
with other specs, with today's behaviour), gaps (cases no decision covers), criteria that cannot be tested or do not
trace to a decision, wrong facts, and implementation detail. It changes nothing. The assistant sorts the findings
into real and noise, settles with the user what needs a decision, writes the rest into the spec, and records the count
in the commit message. Small specs may skip it (shortcuts above).

Introduced with 015 (2026-12-05): 20 findings, 17 real, on a spec that had just been grilled together.

### From build to manual test

Once the build is started, the AI assistant works on its own until the manual test: branch, spec check, build, AI
review, fixing findings, checking the tests. It asks only if something would be written on a device, or if the spec has
to change (below). Each step is its own commit (build, review fixes), so the history shows what changed. The user comes
back in at the manual test.

**Spec documents change on `main` only**, in commits of their own, never together with code. When the spec check, the
build, a review or the manual test shows that requirements, design or manual test are wrong or incomplete, change them
on `main`, rebase the branch and go on. How much the user has to approve depends on what changes:

- **Something the user would notice** (a decision, an acceptance criterion, what a command does or prints, a step or
  expectation of the manual test): the build pauses until the user [approves](#editing-a-spec).
- **Internals** of `design.md` or a small improvement already settled in the conversation: the assistant commits it and
  names it before the code review. In doubt it asks.

Only the record of the build is written on the branch: ticked tasks, ticked criteria and "Outcome".

### Review

Everything up to the user's review happens on the branch. The pull request is opened last, when the work is finished,
so it is not a place for work in progress. One pull request per spec, covering one coherent end-to-end function (not
artificially small).

1. `npm test`, `npm run typecheck` and `npm run format:check` green.
2. AI review by a separate agent in a fresh context: it knows nothing of the conversation that wrote the code and
   gets only the branch diff, the spec (requirements, design) and the standards (this file, ADRs, glossary). It
   checks two things: does the code do what the spec asks, nothing missing, nothing extra; does it follow the
   standards. Findings are fixed on the branch or answered. Each finding is marked real (fixed) or noise (dropped) in
   the commit message, so the value of the review stays visible; deferred ones go into [FOLLOW-UPS.md](FOLLOW-UPS.md), with a title line under "Follow-ups" in `ROADMAP.md`.
3. Manual test along `specs/NNN-title/manual-test.md` (see [below](#manual-test)).
4. No second full AI review after the review fixes. A fix that only tidies up (comments, messages, a table entry, tests)
   needs none. A fix that adds or changes logic gets a short review of that commit alone, by a separate agent as in
   step 2; the commit message says which kind it was. The full review (step 2) runs again only after a larger change
   that is not a review fix. The assistant starts these on its own. Small findings that do not block the merge go
   into [FOLLOW-UPS.md](FOLLOW-UPS.md), with a title line in `ROADMAP.md`.
5. The user reviews the code locally with [difit](https://github.com/yoshiko-pg/difit) and hands the comments to the
   AI assistant, which fixes them on the branch. The review shows code only: the spec is approved before the build, so
   `specs/` and `ROADMAP.md` are left out. The assistant can start difit itself in the background: closing the browser
   tab ends difit, which then prints all comments for the assistant. Started by hand, "Copy All Prompt" copies them. No
   review comments on GitHub: the repo is public.

   ```sh
   git diff main...spec/NNN-name -- . ':!specs' ':!ROADMAP.md' | difit    # the whole branch
   git diff <commit> spec/NNN-name -- . ':!specs' ':!ROADMAP.md' | difit  # only what changed since a commit
   ```

   What was settled about a comment is not shown to the user again: the assistant makes the change, runs the checks and
   goes on. Only a really large change, or one the user asks to see, gets another round in difit.

6. Pull request, after asking the user. Only when every step of `manual-test.md` has passed and every acceptance
   criterion is ticked; what does not apply is named with the reason. The same commit round fills in "Outcome" and the
   phase in `ROADMAP.md`.
   Description: what it delivers in one sentence and the link to the spec; no checklist, no review findings.
7. `test` runs on the pull request. If it fails, the fix goes onto the branch and the user looks at that difference
   in difit.
8. The user merges. An AI assistant never merges.

Work without a spec (docs, tooling) takes the same steps; the manual test is left out where nothing can be tried.

#### Manual test

`manual-test.md` is written for a person (template: `specs/_template/manual-test.md`): what to do, what should be seen,
in plain words. It belongs to the spec phase: written together with the design, approved by the user, on `main`. Without
this test a spec is not Done. Code it finds wrong is fixed on the branch; a wrong step or expectation goes back to the
spec phase.

It is a procedure, not a to-do list: the user and the AI assistant go through it together, and the file is not changed
while testing.

- The user says what can be judged by looking: the answer, the screen, the device.
- What cannot be seen (tool calls, what was loaded, read-only checks on the device) the AI assistant checks itself. It
  reads conversation logs only with the user's permission.
- The assistant writes the result into "Outcome" of `requirements.md`: the date and that every step passed, or what did
  not and why, such as `MPC off: not testable on this trip`. Then it ticks the acceptance criteria from the results.

#### Models

Kept after a trial over three pull requests (2026-11-29): a reviewer that is a different and stronger
model finds more than the same model reviewing itself (models favour their own output); a weaker reviewer adds
little.

| Pull request | Spec check (real / findings) | Review (real / findings) |
| ------------ | ---------------------------- | ------------------------ |
| 012          | 22 / 23                      | 15 / 15                  |
| 003          | 28 / 40                      | 15 / 15                  |
| 004          | 21 / 25                      | 10 / 10                  |
| 015          | 11 / 19                      | 12 / 12                  |
| 016          | 13 / 19                      | 14 / 14                  |
| 017          | 27 / 29                      | 13 / 13                  |

The review found real bugs the tests had missed in every pull request; the spec check is noisier but cheap to sort
and catches contradictions between stacked specs before the build.

- **Requirements review** after the grill phase with Sonnet, in a fresh context ([above](#requirements-review)).
- **Spec check** before the build: a small model (Haiku) reads `requirements.md` and `design.md` and lists what is
  unclear, no code. A weaker model fills fewer gaps with its own assumptions, so ambiguities surface.
- **Build** with Sonnet.
- **Review** with Opus, in a fresh context.

#### Merge rule

GitHub ruleset on `main`: no force pushes, no deletion. Direct pushes are allowed (one-person project, changed
2026-12-11). Code goes through a pull request, one per spec, merged only when the check `test` (type check, tests,
Markdown format) is green. Everything without code (specs until they are ready, roadmap, docs) goes straight to `main`; `test` runs on
every push to `main` as well, so a red check shows up there. Whether the manual test is done is not checked by GitHub:
step 6 is the safeguard.

### Where things live

| What         | Where                                    | Holds                                                                                                                                                        |
| ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Roadmap      | [ROADMAP.md](ROADMAP.md)                 | Order, phase and link of every spec. The only place for status.                                                                                              |
| Follow-ups   | [FOLLOW-UPS.md](FOLLOW-UPS.md)           | Text of everything without a spec: ideas, small fixes, untested cases. The titles are in the roadmap.                                                        |
| Intent       | `specs/NNN-title/intent.md`              | _Why_, for the person: one page without technical terms. Why, what is different afterwards, what stays out, worth. The name is our own, not from a standard. |
| Requirements | `specs/NNN-title/requirements.md`        | _What and why_: goal, non-goals, user-visible behaviour, acceptance criteria. No implementation.                                                             |
| Decisions    | `specs/NNN-title/decisions.md`           | Decisions of this spec with reasons (D1, D2, …, never renumbered). Specs before 040 keep them in `requirements.md`.                                          |
| Design       | `specs/NNN-title/design.md`              | _How_: modules, interfaces, data formats, errors, testing, tasks.                                                                                            |
| Trial tools  | `specs/NNN-title/tools/`                 | Scripts of a [research](#research) that will be used again, with a `README.md`. Not part of the tool, not covered by `npm test`.                             |
| Manual test  | `specs/NNN-title/manual-test.md`         | What to try by hand, step by step.                                                                                                                           |
| ADR          | [docs/adr/](docs/adr/README.md)          | A decision that outlives a single spec.                                                                                                                      |
| Glossary     | [GLOSSARY.md](GLOSSARY.md)               | Fixed terms.                                                                                                                                                 |
| Workflow     | [docs/workflow.md](docs/workflow.md)     | This workflow as diagrams. The rules are here, not there.                                                                                                    |
| Research     | [docs/research.md](docs/research.md)     | Research, rejected paths, device findings.                                                                                                                   |
| Format       | [docs/xpj-format.md](docs/xpj-format.md) | The `.xpj` file format, verified on the device.                                                                                                              |

**Requirements or design?** Whatever a user sees or decides (commands, output, messages, configuration) is a
requirement. How it is built (modules, algorithms, commands on the device, cache file layout) is design.

### Writing specs

- Decisions are numbered `D1`, `D2` … and referred to as `003/D2` from designs, tests and other specs, not from code
  comments.
- Every decision says _why_. Decisions that outlive the spec become an ADR; the spec links it (`→ ADR 0004`).
  New terms go into the glossary.
- Concrete rather than prose: syntax, output examples, messages, acceptance criteria. Tests refer to the decision or
  criterion they check.
- A spec is a snapshot of one piece of work. A later spec that changes earlier behaviour says so ("changes 003/D9").
  The current behaviour of the whole tool is described by the README, `--help` and the tests.

### ADRs

- Format after Michael Nygard: Status · Context · Decision · Consequences. Template: `docs/adr/_template.md`.
- File name `NNNN-short-title.md`; numbers are never reused.
- Status `Proposed` → `Accepted` → possibly `Superseded by NNNN`. Old ADRs are superseded, not deleted.

## Conventions

- **Language:** everything in the repo is English: code, comments, docs, file names, commit messages. The CLI's text
  output is English since spec 012 (004/D3).
- **TypeScript** with erasable syntax only (`erasableSyntaxOnly`, [ADR 0002](docs/adr/0002-typescript-node-no-build.md)):
  no `enum`, no parameter properties, imports with a `.ts` extension.
- **Dependencies** (ADR 0002), each with its purpose:
  - `commander`: CLI commands, options and help;
  - `@modelcontextprotocol/server` and the `zod` it requires: MCP server and tool input schemas (spec 004).
- **Terms** as in the [glossary](GLOSSARY.md). Scenes and tracks are numbered from 1 for the user, from 0 in code;
  note names with C3 = 60.
- **Song content** means audible notes only (`audibleNotes()`, [ADR 0003](docs/adr/0003-audible-notes-only.md)).
- **Docs** are written for the reader of the repo, impersonal, not as a dialogue. Markdown is formatted with
  Prettier: `npm run format` (CI-style check: `npm run format:check`).
- **Comments and function docs in code**: short, one sentence, only where the why is not obvious. No references to
  the docs from code.
- **Done** means `npm test` and `npm run typecheck` are green, the pull request is merged after the user's review and
  manual test, and the phase in `ROADMAP.md` is updated.

## Public repo

Everything committed is public.

- Docs and code use placeholders (`<MPC-IP>`, `/media/<drive>`). Real IPs, network names, device identifiers and
  paths belong in local, ignored files (`.env*`, `*.local.json`).
- Own songs stay in `samples/` (ignored); only the test projects in `test/fixtures/` are committed.
- Akai binaries are never committed (a salt for signing scripts, from before MPC 3.11, was kept out too: [ADR 0005](docs/adr/0005-signing-salt-stays-local.md), superseded).

## Working on the device

The MPC is accessed over SSH as `root` (developer mode). It runs a BusyBox userland: `head -n 40`, `stat -c %Y`
instead of GNU options. The root filesystem is read-only. `.xpj` files are never modified over SSH
([ADR 0001](docs/adr/0001-read-xpj-over-ssh.md)); MPC must be restarted after installing a new controller script.
