# Roadmap

Order and status of all work. Each entry links its spec folder in [`specs/`](specs/README.md).
Phases: Idea → Requirements → Design → Ready → Build → Review → Done ([CONTRIBUTING.md](CONTRIBUTING.md#workflow)).

**Ready** means: nothing left to decide. Once the user starts the build, it runs without further input up to the
manual test. ✅ marks these entries.

## Now (v1)

Done. Open points: [Follow-ups](#follow-ups).

## Next (v1.1: gaps found in daily use)

Reading comes before writing: daily use showed gaps that make advice wrong without anyone noticing.

- [ ] [020 Cleanup v1.1](specs/020-cleanup-v1.1/) · Phase: Review: [Follow-ups A](#a--cleanup-fixes-no-device), small
      fixes without the device
- [ ] Device questions: [Follow-ups C](#c--device-questions-research-first-then-one-device-session); manual and
      file research first (chop slices need no device), then one device session for the rest
- [ ] Spec: assistant interface, [Follow-ups B](#b--assistant-interface-one-spec-ends-with-conversation-tests);
      output format changes and assistant texts, checked together by conversation tests

## Then (v2: Lua script on the MPC)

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
- [ ] [018 Song notes for the assistant](specs/018-song-notes/) · Phase: Idea
- [ ] History of project states ("what changed since yesterday?"), maybe offline work on a project with the
      assistant. No spec yet; removed from 003 as out of scope for v1 (003/D8, D10, 2026-11-30).
- [ ] Claude Desktop with the README config (absolute node path): connection and one question not tested yet.
      Moved out of v1.1 by the user (2026-12-11). (Device test of #3, 2026-11-30)
- [ ] State id in the source line (`state 3f9a1c`), only when daily use asks for it; moved from the Follow-ups
      (2026-12-11). Two saves within one minute look the same to the assistant; with an id a tool could answer
      "unchanged" (like an HTTP ETag). (Device test of #3, 2026-11-30)
- [ ] Preset categories ("Bass Warm"), moved from the Follow-ups (2026-12-11): not in the project file. On the MPC
      they are in the file names of `/synths/Synths/<plugin>/Presets/` (`0089-Bass Warm-Analog Thump Sub.xpl`), found
      for 8 of 19 presets of the samples. Open: the other places (Jura, DrumSynth, Bassline, Native Instruments,
      some OPx-4), duplicate names, whether `presetEdited` can be relied on. (Device test of #3, 2026-11-30)
- [ ] Automation, moved from the Follow-ups (2026-12-11): the overview only counts automation events (`parameter`
      numbers unknown). Which parameters are automated, and does it change how a pad sounds? (Spec 017, 2026-12-06)

## Follow-ups

Small fixes and untested cases found along the way, done together later. Each names where it came from.
Sorted on 2026-12-11 into the three v1.1 groups; new entries go under "Unsorted".

### A · Cleanup fixes (no device)

- [ ] Pad Perform settings missing from the file are reported as "no key set in Pad Perform", which is a wrong
      statement, not an error. The block is in all 8 known files; if it goes missing, a format change in a newer
      firmware is the likely cause (block `version` 6). Report "key unknown: Pad Perform settings missing in the
      file" instead; Chromatic stays "no key set". Not fatal: the rest of the song is still readable. Changes
      012/D11; test in `test/model.test.ts`. (Device test of #2, 2026-11-29)
- [ ] A track number that belongs to a bus or an output gives "No notes in this range." instead of "not found" with the
      track list. (Code review of #3, 2026-11-30; since 012)
- [ ] `overview ""` (an empty variable in a script) lists every project as "similar"; an empty name should be a
      usage error. (Code review of #2, 2026-11-30)
- [ ] A changed host key (MPC reflashed) gets the hint for an unknown key ("connect once by hand"), which ssh then
      refuses too; check for "IDENTIFICATION HAS CHANGED" and point to `ssh-keygen -R <host>`. (Code review of #2,
      2026-11-30)
- [ ] Errors outside the known cases end in a Node stack trace with exit 1 (which means "not found"): an unwritable
      or full `~/.cache` (every read writes the local copy), a path like `notes.txt/x.xpj` (ENOTDIR), a bad character
      reference in `CurrentProject`. A local file without read permission gets exit 4 ("invalid .xpj"). Wanted: one
      line, a fitting exit code. (Code review of #2, 2026-11-30)
- [ ] `list`: two known gaps in drive naming, testable without a second drive (the real test with two drives is
      under observation): an unlabelled drive is numbered among all folders under `/media` (labelled ones and
      non-mounts too), so the only unlabelled drive can show as "drive 2"; a mount path with a space (`\040` in
      `/proc/mounts`) never gets its label. (Device test and code review of #2, 2026-11-29/30)

### B · Assistant interface (one spec, ends with conversation tests)

- [ ] Assistant texts: the server instructions and tool descriptions in `src/mcp.ts` steer how the assistant uses the
      tool, but are only visible as string literals. (1) Generate `docs/assistant-interface.md` from the code
      (`npm run docs`), a test fails when it is out of date, the README explains why the texts matter and links it.
      (2) Then shorten the instructions (grown sentence by sentence, grouped since 015) and check with a few test
      questions that the assistant behaves the same. Measure typical results first (characters, tokens on
      Berlin-34) and cut what repeats, keeping labels in the lines: the output feels too long to the user, but
      format codes explained only in the description are read less reliably. A small spec after 017. (Review of 015,
      2026-12-11)
- [ ] Server `instructions`: move what concerns one tool into its description ("for a general question the overview is
      enough; do not load all notes" → `get_overview`, the last part `get_sequence`). What concerns all tools stays.
      Changes what steers the assistant: repeat the conversation tests. (User review of
      #3, 2026-11-30)
- [ ] Show all scene and clip names in `overview`, nothing filtered: the user refers to parts by name, and the
      assistant sees name and notes side by side and can judge a misleading name better than a rule in the code.
      The note that names may be defaults or copy leftovers goes into the `get_overview` tool description (always
      sent, unlike the server `instructions`); wording still open, it must be general, not drawn from one project.
      Changes the names decision in 012; touches 004. (Device test of #2, 2026-11-29)
- [ ] The chord name after a chord looks like a note: `[C#2 G#2] C#5` means a power chord on C#, but C#5 is also a
      note name, so an assistant can read it as a third note. Mark it, e.g. `[C#2 G#2] (chord C#5)`. Changes the note
      format of 012. (Device test of #3, 2026-11-30)
- [ ] Transpose split: the track header shows only the sum (`transpose +24`); with a sequence transpose the assistant
      took it for a change on every track. Show `transpose +24 (track +12, sequence +12)`? (Manual test 015,
      2026-12-11)

### C · Device questions (research first, then one device session)

- [ ] Notes across a range boundary: whether the MPC cuts a note at the loop end, and whether a note that starts
      before the played range and reaches into it sounds. 019 counts notes by their start and does not cut lengths
      (019/D4). Device check needed. (Spec 019, 2026-12-11)
- [ ] Polyphony 1: does one voice cut like mono? A pad with `polyphony` 1 and `monophonic` false prints `poly 1` and
      never cuts; 897 pads in the Bible projects have it. Device check needed. (Build review of 017, 2026-12-11)
- [ ] Scale names: the MPC (firmware 3.10.1.12) offers 19 scales; `SCALES` in `src/theory.ts` lacks Aeolian,
      Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop and Whole Tone (notes then go unchecked: "scale … is not
      known"). For each, save once on the device to see the stored `scaleType` and read the intervals from the pad
      layout, since names like "Gypsy" have several definitions. "Melodic Minor" is in the table but not offered.
      (Device test of #2, 2026-11-29)
- [ ] 16 Levels (one pad spread over 16 pads with stepped tune, velocity, filter, decay …): the output shows such notes
      as plain notes of the source pad. Known from the MPC Bible 3 (pp. 479–485) and its 76 projects: notes stay on
      the source pad and note; the change is in the note itself, `selectedModifierType` ("Tuning (coarse)",
      "Tuning (fine)", "Env Decay", "Cutoff" seen), `modifierActiveStateN` and `modifierValueN` (coarse tune: 0.5 = none,
      steps of 0.0125 seen). Not known: the scale of each value, the other types. A tune step changes the sounding
      pitch, so this matters for 015 (sounding pitch) more than for 017. Check on the device: one note per step for
      tune and velocity, save, read. (Daily use F4, 2026-12-05; file facts 2026-12-06)
- [ ] Note off with Pad Loop: what a looping note-off pad does after the note ends; 017 shows
      `loops after note end, length unknown` (017/D5). Check on the device. (Spec 017 review, 2026-12-11)
- [ ] Tuned pads: a layer with tune not 0 and warp off plays longer or shorter; 017 shows
      `tuned, length not adjusted` (017/D11). Work the tune into the length. (Spec 017 review, 2026-12-09)
- [ ] Chop slices: a pad that plays a slice from Chop Mode (`sliceIndex` below 128, 207 layers in the Bible
      projects) shows `length unknown` (017/D9). Find where the slice bounds are stored. (Spec 017, 2026-12-06)

### Unsorted

- [ ] Changed host key hint (020/D4) names `ssh-keygen -R <host name>`. With an SSH config alias or a port other than
      22, `known_hosts` holds the real host name or `[host]:port`, so the hint removes nothing. Resolve the target with
      `ssh -G <host>` or mention the cases. (Code review of 020, 2026-12-11)

## Under observation

Not settled by a single test: watched during normal use and tested on purpose. Each entry says what is known, what is
not, and how to check. An entry leaves the list with a finding (→ Follow-ups or a spec) or when it is ruled out.

- [ ] **Touchscreen lag** during tool calls (003/D18). Known: polling `find` caused it once (2026-11-29); no lag noticed
      during `list` and `overview` since, no `libinput … lagging` line in the journal of the boot of 2026-11-30. Not
      known: several MCP tool calls in a row while the screen is in use; without touches the message cannot appear, so
      an empty log proves nothing. Check: swipe for 20 s during repeated tool calls, then
      `journalctl -b | grep -i lagging`. (Device test of #3)
- [ ] **"Volume was not properly unmounted"** for the internal storage and the SSD, in the boot log of 2026-11-30,
      although the MPC was shut down normally. Known: the tool only reads. Not known: the cause. exFAT can keep the
      mark from an earlier event until a file system check, so it may be old; it is no proof of a crash or of data
      loss. The journal holds only the current boot. Check: note how the MPC was shut down, then after the next start
      `dmesg | grep -i exfat`, once with and once without tool calls before the shutdown. Run 1 (2026-11-30, shut down
      with the switch and the menu, tool calls before): the message again for both drives. Run 2, without any SSH
      access between start and shutdown: open. (Device test of #3)
- [ ] **Clip ranges shown as unknown** (019/D4a): loop start at or after loop end, start at or after loop end with
      loop on, start at or after the clip end with loop off, an Arrange clip that starts after bar 1. Known: none
      occurs in the sample projects. Check: when one shows up, compare on the device what plays. (Spec 019)
- [ ] **`list` with a second external drive**: drive names and numbering with two drives. Known: the two code gaps
      are fixed in the cleanup PR (Follow-ups A). Not known: real behaviour with two drives. Check: plug in a
      second drive, run `list`. (Device test of #2)

## On the device

- [ ] [001 Secure SSH access](specs/001-secure-ssh/) · Phase: Idea · before the next trip

## Done

- [x] [019 Clip play range](specs/019-clip-play-range/) (2026-12-11, PR #10): clips play from start to loop end, then
      the loop; loop off to the clip end; Arrange to the clip end
- [x] [017 Sample length and pad settings](specs/017-sample-length-pad-settings/) (2026-12-11, PR #8): "Pad sound"
      block with length from the WAV header, trigger mode, mono/poly, mute groups
- [x] [016 Narrower queries](specs/016-narrower-queries/) (2026-12-11, PR #7): `pads` on both note tools, `bars` on
      material
- [x] [015 Sounding pitch](specs/015-sounding-pitch/) (2026-12-11, PR #6): sounding pitch from track, keygroup and
      sequence transpose, track velocity, "Pitch not read" line
- [x] [004 MCP server](specs/004-mcp-server/) (2026-11-30, PR #3): three read-only tools for the song open on the MPC;
      Claude Desktop not tested yet
- [x] [003 CLI: `fetch` and `list` over SSH](specs/003-cli-fetch-list/) (2026-11-30, PR #2): `list`, `fetch`, project
      names, one local copy per project; no offline mode
- [x] [012 Song model: sequences, arrangement, locators, clip matrix](specs/012-song-model/) (2026-11-29, PR #1)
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
