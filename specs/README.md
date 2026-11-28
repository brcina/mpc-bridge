# Specs

The binding description of what `mpc-bridge` does. Comes out of a ticket's grill phase
(see [`../backlog/README.md`](../backlog/README.md)) and is written **before** the code.

- **By topic, not by ticket**: one file per area (e.g. `cli.md`, `mcp-tools.md`, `device-protocol.md`).
  Several tickets may extend the same spec; each section names its source (`Source: 003/D2`).
- Always describes the current state. If the code deviates, either the code is wrong or the spec is changed deliberately.
- Concrete rather than prose: command syntax, input/output examples, error cases, acceptance criteria.
  Tests refer to the spec section they check.
- Template: [`_template.md`](_template.md).

## Existing

| Spec | Content |
|---|---|
| [`cli.md`](cli.md) | Commands, config, talking to the MPC, project choice, cache, source line, exit codes (ticket 003) |
| [`../docs/xpj-format.md`](../docs/xpj-format.md) | The `.xpj` file format (reference, verified on the device) |
