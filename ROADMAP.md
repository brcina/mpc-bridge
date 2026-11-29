# Roadmap

Order and status of all work. Each entry links its spec folder in [`specs/`](specs/README.md).
Phases: Idea → Requirements → Design → Ready → Build → Done ([CONTRIBUTING.md](CONTRIBUTING.md#workflow)).

## Now (v1)

- [ ] [012 Song model: sequences, arrangement, locators, clip matrix](specs/012-song-model/) · Phase: Design (review) · blocks 004
- [ ] [003 CLI: `fetch` and `list` over SSH](specs/003-cli-fetch-list/) · Phase: Ready
- [ ] [004 MCP server](specs/004-mcp-server/) · Phase: Design

## Next (v2: Lua script on the MPC)

- [ ] [005 Sign and install a Lua script](specs/005-script-signing/) · Phase: Idea
- [ ] [006 Probe: `mpc.exporter` and `project.Save`](specs/006-probe-exporter-save/) · Phase: Idea
- [ ] [007 Message channel laptop → Lua script](specs/007-message-channel-to-script/) · Phase: Idea
- [ ] [008 Write notes into clips](specs/008-write-notes/) · Phase: Idea

## Later

- [ ] [009 Live state via Lua (v3)](specs/009-live-state/) · Phase: Idea
- [ ] [010 Mixdown analysis (v4)](specs/010-mixdown-analysis/) · Phase: Idea
- [ ] [011 Performance on the device](specs/011-performance/) · Phase: Idea
- [ ] [013 Content-based naming of clips and scenes](specs/013-content-based-naming/) · Phase: Idea
- [ ] [014 Shared notation for ideas](specs/014-shared-notation/) · Phase: Idea

## On the device

- [ ] [001 Secure SSH access](specs/001-secure-ssh/) · Phase: Idea · before the next trip

## Done

- [x] [002 Clarify AutoSave behaviour](specs/002-clarify-autosave/) (2026-11-29): AutoSave every 5 min next to the
      project; never for unsaved projects; newer of saved/AutoSave wins

- [x] SSH access to the MPC Live III: firmware `3.10.1.12`, developer mode on, reachable over SSH on the home Wi-Fi
      (not the guest Wi-Fi: client isolation)
- [x] `.xpj` format verified on real projects and documented → [`docs/xpj-format.md`](docs/xpj-format.md);
      "Lead 2" in Berlin-35 confirmed on the device (notes past the clip end do not play)
- [x] Parser + song model (TypeScript) with tests against the sample projects (`src/`, `test/`)
- [x] Text output (`src/render.ts`, `src/theory.ts`): overview with key estimate, notes per bar with chord names,
      drum step grid with pad/sample names
- [x] Local CLI: `overview`, `track`, `tracks` (`src/cli.ts`)
