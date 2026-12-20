# Architecture Decision Records (ADR)

Decisions that outlive a single piece of work, one file each. How ADRs are written:
[CONTRIBUTING.md](../../CONTRIBUTING.md#adrs).

| ADR                                                   | Decision                                                              | Status                               |
| ----------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------ |
| [0001](0001-read-xpj-over-ssh.md)                     | Read the song from the saved `.xpj` over SSH                          | Accepted, extended 2026-12-12 (0009) |
| [0002](0002-typescript-node-no-build.md)              | TypeScript on Node 24, no build step                                  | Accepted                             |
| [0003](0003-audible-notes-only.md)                    | Count only audible notes, ignore notes outside the played range       | Accepted, amended 2026-12-11 (019)   |
| [0004](0004-write-only-to-new-clips.md)               | The assistant writes only to new or empty clips, via the official API | Accepted, 2026-12-20 (0010)          |
| [0005](0005-signing-salt-stays-local.md)              | The script-signing salt stays on the user's own device                | Superseded by 0011                   |
| [0006](0006-ticket-grill-spec-workflow.md)            | Workflow ticket → grill → spec → code                                 | Superseded by 0007                   |
| [0007](0007-spec-driven-workflow.md)                  | Spec-driven workflow: idea → requirements → design → code             | Accepted, amended 2026-12-12 (0008)  |
| [0008](0008-spec-on-main-pr-for-build.md)             | Specs are written on `main`, only the build gets a pull request       | Accepted                             |
| [0009](0009-read-the-open-project-from-a-copy.md)     | Read the open project from a copy the MPC saves                       | Accepted                             |
| [0010](0010-write-clips-through-the-script.md)        | Write clips through the script, the whole part in one command         | Accepted                             |
| [0012](0012-commands-over-usb-midi-files-over-ssh.md) | Commands over USB MIDI, files over SSH                                | Accepted                             |
