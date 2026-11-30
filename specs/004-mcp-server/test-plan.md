# 004 Test plan

Manual test, ticked off by the user. The acceptance criteria in [requirements.md](requirements.md) (AC 1–10, in their
order) are ticked afterwards from the results here.

**Setup:** MPC on and in the same network. In Claude Code: `/mcp` → `mpc-bridge` → Reconnect. `/clear` before every
question. Tool calls are visible in the conversation.

## Open

### T1 Ideas for a scene (AC 4, scene instead of range)

Project: Berlin-28, open on the MPC and saved.

Ask: "Hast du Ideen zu Szene 1?"

- [ ] Loads scene 1 with `get_material`, no other scene
- [ ] The ideas refer to the clips of that scene

Result:

### T2 Ideas from a locator on (AC 4)

Project: one with locators, open on the MPC and saved (e.g. a copy of Berlin-32 with locators added).

Ask: "Hast du Ideen ab \<locator\>?"

- [ ] Loads the part with `get_sequence` and `locator` (or the matching `bars`)
- [ ] Does not load the whole sequence
- [ ] The ideas fit that part

Result:

### T3 Key of the song (AC 6, D20)

Project: Berlin-35-Test (Pad Perform on E Dorian), open on the MPC and saved.

Ask: "In welcher Tonart ist der Song?"

- [ ] Names the Pad Perform key and the estimate
- [ ] Asks which one is meant instead of deciding

Result:

## Done

Checked on the device before this file existed; taken over from pull request #3.

- [x] **AC 1** Setup with `claude mcp add`; `/mcp` shows three tools
- [x] **AC 3** "What is in the song right now?" → `get_overview`, answer from it
- [x] **AC 4** Ideas for one part → only that range via `get_sequence` (asked for bars 17–24 of 47: loaded 13–25)
- [x] **AC 5** Long sequence without range → locators, no notes
- [x] **AC 6** Notes outside the Pad Perform scale → mentioned, asks
- [x] **AC 7** MPC off → error message, nothing from an earlier read
- [x] **AC 8** New unsaved project → "no open project"; after an MPC restart: behaviour per 003/D2
- [x] **AC 10** `mpc-bridge overview` prints the same text as `get_overview`
- [ ] ~~**AC 2** Claude Desktop connects~~ postponed, "Follow-ups" in `ROADMAP.md`
- [ ] ~~**AC 9** Touchscreen does not lag~~ not settled by one test, "Under observation" in `ROADMAP.md`
