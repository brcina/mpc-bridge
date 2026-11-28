# TODO

Task status. Details in the tickets under [`backlog/`](backlog/README.md), specs under [`specs/`](specs/README.md).
Status and phase (Idea → Grill → Spec → Build → Done) live only here.

## Now (v1)

- [ ] [002 Clarify AutoSave behaviour](backlog/002-clarify-autosave.md) · Phase: Idea
- [ ] [003 CLI: `fetch` and `list` over SSH](backlog/003-cli-fetch-list.md) · Phase: Grill (2 device facts open)
- [ ] [004 MCP server](backlog/004-mcp-server.md) · Phase: Idea

## Next (v2: Lua script on the MPC)

- [ ] [005 Sign and install a Lua script](backlog/005-script-signing.md) · Phase: Idea
- [ ] [006 Probe: `mpc.exporter` and `project.Save`](backlog/006-probe-exporter-save.md) · Phase: Idea
- [ ] [007 Message channel laptop → Lua script](backlog/007-message-channel-to-script.md) · Phase: Idea
- [ ] [008 Write notes into clips](backlog/008-write-notes.md) · Phase: Idea

## Later

- [ ] [009 Live state via Lua (v3)](backlog/009-live-state.md) · Phase: Idea
- [ ] [010 Mixdown analysis (v4)](backlog/010-mixdown-analysis.md) · Phase: Idea

## On the device

- [ ] [001 Secure SSH access](backlog/001-secure-ssh.md) — before the next trip

## Done

- [x] SSH access to the MPC Live III: firmware `3.10.1.12`, developer mode on, reachable over SSH on the home Wi-Fi
      (not the guest Wi-Fi: client isolation)
- [x] `.xpj` format verified on real projects and documented → [`docs/xpj-format.md`](docs/xpj-format.md);
      "Lead 2" in Berlin-35 confirmed on the device (notes past the clip end do not play)
- [x] Parser + song model (TypeScript) with tests against the sample projects (`src/`, `test/`)
- [x] Text output (`src/render.ts`, `src/theory.ts`): overview with key estimate, notes per bar with chord names,
      drum step grid with pad/sample names
- [x] Local CLI: `overview`, `track`, `tracks` (`src/cli.ts`)
