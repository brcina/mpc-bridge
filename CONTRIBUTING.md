# Contributing

How work on `mpc-bridge` is organised: from an idea to merged code. Why it works this way:
[ADR 0006](docs/adr/0006-ticket-grill-spec-workflow.md).

## Setup

```sh
nvm use             # Node 24 (.nvmrc)
npm install
npm test            # node:test; tests against real projects are skipped when samples/ is empty
npm run typecheck   # tsc, type check only (noEmit)
```

**Test data:** `samples/` is git-ignored because it holds real songs. Put your own `.xpj` files there.
The tests for `Berlin-35.xpj` / `Berlin-34-autosave.xpj` only run when those files exist.

## Workflow

Every task is a ticket and moves through five phases:

| Phase | What happens | Output |
|---|---|---|
| **Idea** | Create the ticket: goal, first tasks, open questions | Ticket in `backlog/` |
| **Grill** | Work through the open questions until nothing essential is left open | "Shared understanding" in the ticket |
| **Spec** | Turn the shared understanding into a binding description | Spec in `specs/` |
| **Build** | Code and tests against the spec | Code, tests |
| **Done** | Record findings under "Outcome", align the spec with what was built | – |

Shortcuts are fine: small tickets need no spec, pure probes no long grill phase.

Starting a task: [TODO.md](TODO.md) → ticket → spec → ADRs and glossary.

### Where things live

| What | Where | Holds |
|---|---|---|
| Status | [TODO.md](TODO.md) | Checkbox, link and phase of every ticket. The only place for status. |
| Ticket | [backlog/](backlog/) | *Why*, and *how the solution came about*: questions, decisions with reasons. Kept as a record. |
| Spec | [specs/](specs/README.md) | *What holds*: behaviour, interfaces, examples, acceptance criteria. |
| ADR | [docs/adr/](docs/adr/README.md) | A decision that outlives a ticket. |
| Glossary | [GLOSSARY.md](GLOSSARY.md) | Fixed terms. |
| Research | [docs/research.md](docs/research.md) | Research, rejected paths, device findings. |

### Tickets

- New ticket: copy `backlog/_template.md` to `backlog/NNN-short-title.md` with the next free number, and add a line
  with "Phase: Idea" to `TODO.md`. Numbers are never reused.
- Decisions in a ticket are numbered `D1`, `D2` … so specs and code can refer to them (`003/D2`).
- Decisions that outlive the ticket become an ADR; the ticket links it (`→ ADR 0004`). New terms go into the glossary.

### Specs

- Written **before** the code. Implementation follows the spec, not a chat history.
- One file per topic, not per ticket; several tickets may extend the same spec. Each section names its source
  (`source: 003/D2`).
- Behaviour shared by the CLI and the MCP server gets its own spec (e.g. `fetching.md`). A front-end spec (`cli.md`,
  `mcp.md`) describes only its own interface and links to the shared one.
- A spec always describes the current state. If the code deviates, either the code is wrong or the spec is changed
  first, deliberately.
- Concrete rather than prose: syntax, input/output examples, error cases, acceptance criteria. Tests refer to the
  section they check.
- Template: `specs/_template.md`.

### ADRs

- Format after Michael Nygard: Status · Context · Decision · Consequences. Template: `docs/adr/_template.md`.
- File name `NNNN-short-title.md`; numbers are never reused.
- Status `Proposed` → `Accepted` → possibly `Superseded by NNNN`. Old ADRs are superseded, not deleted.

## Conventions

- **Language:** everything in the repo is English: code, comments, docs, file names, commit messages. The CLI's text
  output is currently German (open question in ticket 004).
- **TypeScript** with erasable syntax only (`erasableSyntaxOnly`, [ADR 0002](docs/adr/0002-typescript-node-no-build.md)):
  no `enum`, no parameter properties, imports with a `.ts` extension.
- **Dependencies:** none at runtime except the MCP SDK (arrives with ticket 004).
- **Terms** as in the [glossary](GLOSSARY.md). Scenes and tracks are numbered from 1 for the user, from 0 in code;
  note names with C3 = 60.
- **Song content** means audible notes only (`audibleNotes()`, [ADR 0003](docs/adr/0003-audible-notes-only.md)).
- **Docs** are written for the reader of the repo, impersonal, not as a dialogue.
- **Done** means `npm test` and `npm run typecheck` are green, and the phase in `TODO.md` is updated.

## Public repo

Everything committed is public.
- Docs and code use placeholders (`<MPC-IP>`, `/media/<drive>`). Real IPs, network names, device identifiers and
  paths belong in local, ignored files (`.env*`, `*.local.json`).
- Songs stay in `samples/` (ignored).
- The Lua script-signing salt and Akai binaries are never committed ([ADR 0005](docs/adr/0005-signing-salt-stays-local.md)).

## Working on the device

The MPC is accessed over SSH as `root` (developer mode). It runs a BusyBox userland: `head -n 40`, `stat -c %Y`
instead of GNU options. The root filesystem is read-only. `.xpj` files are never modified over SSH
([ADR 0001](docs/adr/0001-read-xpj-over-ssh.md)); MPC must be restarted after installing a new controller script.
