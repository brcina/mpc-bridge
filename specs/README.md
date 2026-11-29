# Specs

The binding description of what `mpc-bridge` does. Comes out of a ticket's grill phase
(see [`../backlog/README.md`](../backlog/README.md)) and is written **before** the code.

- **By topic, not by ticket**: one file per area (e.g. `fetching.md`, `cli.md`, `mcp.md`). Shared behaviour gets its own spec; each front-end spec (CLI, MCP) only describes its own interface and links to it.
  Several tickets may extend the same spec; each section names its source (`Source: 003/D2`).
- Always describes the current state. If the code deviates, either the code is wrong or the spec is changed deliberately.
- Concrete rather than prose: command syntax, input/output examples, error cases, acceptance criteria.
  Tests refer to the spec section they check.
- Template: [`_template.md`](_template.md).

## Existing

| Spec | Content |
|---|---|
| [`fetching.md`](fetching.md) | Getting a project from the MPC: config, SSH discovery, project choice, cache, source line, errors (ticket 003) |
| [`cli.md`](cli.md) | The command line: commands, arguments, options, `list` format, output streams, exit codes (ticket 003) |
| [`../docs/xpj-format.md`](../docs/xpj-format.md) | The `.xpj` file format (reference, verified on the device) |
