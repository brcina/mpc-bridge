# AGENTS.md

Notes for AI assistants working on `mpc-bridge`. What the project is: [README.md](README.md).

## Starting a task

1. [TODO.md](TODO.md): status and phase of the ticket (Idea → Grill → Spec → Build → Done).
2. The ticket in `backlog/`: goal, open questions, shared understanding.
3. The spec in `specs/` if the ticket names one. It is binding; a chat history is not.
4. For architecture questions the ADRs in [docs/adr/](docs/adr/README.md); for file format questions [docs/xpj-format.md](docs/xpj-format.md).

The phase workflow is described in [backlog/README.md](backlog/README.md). In short:
- When a ticket is in **Idea** or **Grill**, first clarify the open questions with the user and record the outcome in
  the ticket, then write the spec, then the code.
- When behaviour changes, update the spec first. Decisions that outlive the ticket become a new ADR.
- After the work, update the phase/checkbox in `TODO.md`.

## Conventions

- Terms as in the [glossary](GLOSSARY.md). Scenes and tracks are numbered from 1 for the user, from 0 in code;
  note names with C3 = 60.
- Only audible notes count as song content (`audibleNotes()`, ADR 0003).
- TypeScript with erasable syntax only (Node runs it directly, ADR 0002): type aliases and unions instead of `enum`,
  imports with a `.ts` extension.
- Everything in the repo is English: code, comments, docs, file names, commit messages. The CLI's text output is
  currently German (open question in ticket 004).
- Docs are written for the user of the repo, impersonal, not as a dialogue. AI assistants are named neutrally.
- Before finishing: `npm test` and `npm run typecheck` green.

## Public repo

Everything committed is public on GitHub.
- Docs and code use placeholders (`<MPC-IP>`, `/media/<drive>`); real IPs, network names, device identifiers and
  paths belong in local, ignored files (`.env*`, `*.local.json`).
- Songs stay in `samples/` (ignored). Tests against real projects are skipped when the file is missing.
- The Lua script-signing salt and Akai binaries stay on the user's device (ADR 0005).
- Commits carry only the human author, without co-author or "Generated with" lines.

## Device

The MPC is accessed over SSH as `root` (developer mode). It runs a BusyBox userland: `head -n 40`, `stat -c %Y`
instead of GNU options. Agree on any command that writes on the device with the user first; the root filesystem is
read-only, and MPC must be restarted after installing a new controller script.
