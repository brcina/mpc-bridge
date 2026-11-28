# Architecture Decision Records (ADR)

One file per decision that outlives a single ticket. Format after Michael Nygard:
**Status · Context · Decision · Consequences**.

- File name: `NNNN-short-title.md`; numbers are never reused.
- Status: `Proposed` → `Accepted` → possibly `Superseded by NNNN` (old ADRs are superseded, not deleted).
- Usually come out of a ticket's grill phase (see [`../../backlog/README.md`](../../backlog/README.md)).
- Template: [`_template.md`](_template.md).

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-read-xpj-over-ssh.md) | Read the song from the saved `.xpj` over SSH | Accepted |
| [0002](0002-typescript-node-no-build.md) | TypeScript on Node 24, no build step | Accepted |
| [0003](0003-audible-notes-only.md) | Count only audible notes, ignore notes past the clip end | Accepted |
| [0004](0004-write-only-to-new-clips.md) | The assistant writes only to new or empty clips, via the official API | Proposed |
| [0005](0005-signing-salt-stays-local.md) | The script-signing salt stays on the user's own device | Accepted |
| [0006](0006-ticket-grill-spec-workflow.md) | Workflow ticket → grill → spec → code | Accepted |
