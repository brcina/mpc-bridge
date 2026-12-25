# Roadmap

Order and status of all work, one line each. What an entry is about is in its spec ([`intent.md`](specs/README.md) in the
folder); entries without a spec are in [FOLLOW-UPS.md](FOLLOW-UPS.md).
Phases: Idea → Requirements → Design → Ready → Build → Review → Done ([CONTRIBUTING.md](CONTRIBUTING.md#workflow)).
Idea has states: _challenged_ (`intent.md` confirmed), _parked_, _dropped_ ([how an idea is challenged](CONTRIBUTING.md#challenging-an-idea)); a line says which, and the kind (feature, bug, research) if it is not a feature.

**Ready** means: nothing left to decide. Once the user starts the build, it runs without further input up to the
manual test. ✅ marks these entries. 🚧 marks the entry being worked on now, ⏸ an entry on
hold.

## Now (v1)

Done. Open points: [Follow-ups](#follow-ups).

## Next (v1.1: gaps found in daily use)

Nothing planned: the rest of [Follow-ups B](#b--assistant-interface-one-spec-ends-with-conversation-tests) waits (no
error from it in the conversation tests of 024); v2 comes first (2026-12-11).

## Then (v2: Lua script on the MPC)

- [x] [005 Hello World: a signed Lua script runs on the MPC](specs/005-script-signing/) · Done (2026-12-11, PR #18)
- [x] [025 Build and sign a Lua script](specs/025-script-build/) · Done (2026-12-11, PR #17)
- [x] [028 Lua API reference](specs/028-lua-api-reference/) · Done (2026-12-12, PR #19)
- [x] [006 Probe: `mpc.exporter`, `project.Save` and reading notes](specs/006-probe-exporter-save/) · Done (research, 2026-12-12)
- [x] ~~[027 Reverse-engineer the export settings from the MPC binary](specs/027-exporter-binary-analysis/)~~ · Closed without a build (2026-12-12), replaced by 028
- [x] [026 Deploy and remove a Lua script](specs/026-script-deploy/) · Done (2026-12-12, PR #20)
- [x] [007 Message channel laptop → Lua script](specs/007-message-channel-to-script/) · Done (2026-12-20, PR #21)
- [x] [008 Write notes into clips](specs/008-write-notes/) · Done (2026-12-20, PR #22)
- [x] [009 Current state via Lua (v3)](specs/009-live-state/) · Done (2026-12-20, PR #24)
- [ ] [031 Load test: our changes do not disturb the MPC](specs/031-load-test/) · Idea (2026-12-12)
- [x] [032 Read the signing salt from the MPC with a command](specs/032-read-salt/) · Closed, replaced by 037 (2026-12-20)
- [x] [037 Scripts without signing, with a reload command](specs/037-scripts-without-signing/) · Done (2026-12-20, PR #23)
- [ ] [040 Research: open questions about the Lua API](specs/040-lua-api-probe/) · Idea, challenged (research, 2026-12-25, user): Q1, Q2, Q4 with the device test of the `script deploy` spec, Q6 parked
- [ ] [033 Copy without samples](specs/033-copy-without-samples/) · Idea (2026-12-20)

## Later

- [x] [039 Research: talk to the script over USB MIDI](specs/039-script-over-usb-midi/) · Done (research, 2026-12-20): works; the open points were settled in the hand test of 035
- [x] [035 Faster commands](specs/035-faster-commands/) · Done (2026-12-25, PR #25)
- [ ] [034 Write sequences](specs/034-write-sequences/) · Idea (2026-12-20, user)
- [ ] [038 End-to-end tests on the device](specs/038-e2e-on-device/) · Idea (2026-12-20, user)
- [ ] [036 Release versions](specs/036-release-versions/) · Idea (2026-12-20, user)
- [ ] [029 Read notes from the running app, without the project file](specs/029-read-notes-from-app/) · Idea, set aside by the user (2026-12-12)
- [ ] [030 Own list of Lua names, as an exchangeable input of the extraction](specs/030-own-list-of-lua-names/) · Idea, probably obsolete (2026-12-20)
- [ ] [010 Mixdown analysis (v4)](specs/010-mixdown-analysis/) · Idea
- [ ] [011 Performance on the device](specs/011-performance/) · Idea
- [ ] [013 Content-based naming of clips and scenes](specs/013-content-based-naming/) · Idea
- [ ] [014 Shared notation for ideas](specs/014-shared-notation/) · Idea
- [ ] [018 Song notes for the assistant](specs/018-song-notes/) · Idea

Without a spec yet, ideas:

- [x] [Second way to the script over MIDI (now 039)](FOLLOW-UPS.md#second-way-to-the-script-over-midi-now-039) · Done with 035: it is the only way now
- [ ] [Watch for new MPC versions automatically](FOLLOW-UPS.md#watch-for-new-mpc-versions-automatically)
- [ ] [Raspberry Pi next to the MPC](FOLLOW-UPS.md#raspberry-pi-next-to-the-mpc)
- [ ] [Write settings from the assistant](FOLLOW-UPS.md#write-settings-from-the-assistant)
- [ ] [History of project states](FOLLOW-UPS.md#history-of-project-states)
- [ ] [Claude Desktop with the README config](FOLLOW-UPS.md#claude-desktop-with-the-readme-config)

Gaps found in daily use:

- [ ] [Lua reference still lists the names of 3.10](FOLLOW-UPS.md#lua-reference-still-lists-the-names-of-310)
- [ ] [Script installed but not loaded costs every read 10 s](FOLLOW-UPS.md#script-installed-but-not-loaded-costs-every-read-10-s)
- [ ] [Two processes writing the same copy](FOLLOW-UPS.md#two-processes-writing-the-same-copy)
- [ ] [Lock wait for a copy has no limit](FOLLOW-UPS.md#lock-wait-for-a-copy-has-no-limit)
- [ ] [Pad tune with Warp on is not shown](FOLLOW-UPS.md#pad-tune-with-warp-on-is-not-shown)
- [ ] [Selected clip and track in the overview](FOLLOW-UPS.md#selected-clip-and-track-in-the-overview)
- [ ] [State id in the source line](FOLLOW-UPS.md#state-id-in-the-source-line)
- [ ] [Preset categories](FOLLOW-UPS.md#preset-categories)
- [ ] [Automation](FOLLOW-UPS.md#automation)

## Follow-ups

Small fixes and untested cases found along the way, done together later. Each names where it came from. Text in
[FOLLOW-UPS.md](FOLLOW-UPS.md). New entries go under "Unsorted".

### A · Cleanup fixes (no device)

Done in [020](specs/020-cleanup-v1.1/).

### B · Assistant interface (one spec ends with conversation tests)

Texts and repeats done in [024](specs/024-assistant-interface/). The format changes below wait: none caused a wrong
answer in the conversation tests of 024.

- [ ] [Show all scene and clip names in the overview](FOLLOW-UPS.md#show-all-scene-and-clip-names-in-the-overview)
- [ ] [Chord name looks like a note](FOLLOW-UPS.md#chord-name-looks-like-a-note)
- [ ] [Transpose split in the track header](FOLLOW-UPS.md#transpose-split-in-the-track-header)
- [ ] [DrumSynth marked as drum machine](FOLLOW-UPS.md#drumsynth-marked-as-drum-machine)

### C · Device questions (research first, then one device session)

Research done 2026-12-11. Settled in [021](specs/021-tune-and-chop-length/), in the device session
[022](specs/022-device-questions/) and built in [023](specs/023-device-findings/); the settled points are under
"Settled" in [FOLLOW-UPS.md](FOLLOW-UPS.md#settled). Still open:

- [ ] [16 Levels](FOLLOW-UPS.md#16-levels)
- [ ] [Chop slices on the device (pointer)](FOLLOW-UPS.md#chop-slices-on-the-device-pointer)
- [ ] [Scale bug reported to Akai](FOLLOW-UPS.md#scale-bug-reported-to-akai)

### Unsorted

- [ ] [The current state names only started clips, not all tracks](FOLLOW-UPS.md#the-current-state-names-only-started-clips-not-all-tracks)
- [ ] [`ping` says why the MPC does not answer](FOLLOW-UPS.md#ping-says-why-the-mpc-does-not-answer)
- [ ] [`script deploy` builds the script itself, `script build` leaves the CLI](FOLLOW-UPS.md#script-deploy-builds-the-script-itself-script-build-leaves-the-cli)
- [ ] [Overview of the open project with less SSH, or none](FOLLOW-UPS.md#overview-of-the-open-project-with-less-ssh-or-none)
- [ ] [Script: checks before a write lose the reason of the MPC](FOLLOW-UPS.md#script-checks-before-a-write-lose-the-reason-of-the-mpc)
- [ ] [Smaller reviews: split a spec into parts that are reviewed one by one](FOLLOW-UPS.md#smaller-reviews-split-a-spec-into-parts-that-are-reviewed-one-by-one)
- [ ] [Log of the process, as a basis for automating steps](FOLLOW-UPS.md#log-of-the-process-as-a-basis-for-automating-steps)
- [ ] [Save a copy only when something changed](FOLLOW-UPS.md#save-a-copy-only-when-something-changed)
- [ ] [Clips longer than 64 beats](FOLLOW-UPS.md#clips-longer-than-64-beats)
- [ ] [Is project.BPM the tempo of the selected sequence](FOLLOW-UPS.md#is-projectbpm-the-tempo-of-the-selected-sequence)
- [ ] [Current state lost when a save takes longer than 60 s](FOLLOW-UPS.md#current-state-lost-when-a-save-takes-longer-than-60-s)
- [ ] [Overview and current state wait for each other](FOLLOW-UPS.md#overview-and-current-state-wait-for-each-other)
- [ ] [Take back with DeleteClip](FOLLOW-UPS.md#take-back-with-deleteclip)
- [ ] [Split src/source.ts](FOLLOW-UPS.md#split-srcsourcets)
- [ ] [Gather the texts of the tool in one place](FOLLOW-UPS.md#gather-the-texts-of-the-tool-in-one-place)
- [ ] [Launchers](FOLLOW-UPS.md#launchers)
- [ ] [SDK: a clip with its own time signature](FOLLOW-UPS.md#sdk-a-clip-with-its-own-time-signature)
- [ ] [SDK: show MIDI automation](FOLLOW-UPS.md#sdk-show-midi-automation)
- [ ] [SDK: hidden backup folder while the MPC saves](FOLLOW-UPS.md#sdk-hidden-backup-folder-while-the-mpc-saves)
- [ ] [SDK: sliceInfo End is exclusive](FOLLOW-UPS.md#sdk-sliceinfo-end-is-exclusive)
- [ ] [SDK: does project.Load take .mpcpattern or .mid](FOLLOW-UPS.md#sdk-does-projectload-take-mpcpattern-or-mid)
- [ ] [007: every device error becomes saving failed](FOLLOW-UPS.md#007-every-device-error-becomes-saving-failed)
- [ ] [007: no check of free room on /nvme](FOLLOW-UPS.md#007-no-check-of-free-room-on-nvme)
- [ ] [007: connection lost without a FIN](FOLLOW-UPS.md#007-connection-lost-without-a-fin)
- [ ] [Write a part as a file instead of note by note](FOLLOW-UPS.md#write-a-part-as-a-file-instead-of-note-by-note)
- [ ] [Assistant takes the estimate as the song's key](FOLLOW-UPS.md#assistant-takes-the-estimate-as-the-songs-key)
- [ ] [Key tag with a flat root names notes in sharps](FOLLOW-UPS.md#key-tag-with-a-flat-root-names-notes-in-sharps)
- [ ] [hoistLegends finds grids by their line text](FOLLOW-UPS.md#hoistlegends-finds-grids-by-their-line-text)
- [ ] [Changed host key hint with an SSH alias or port](FOLLOW-UPS.md#changed-host-key-hint-with-an-ssh-alias-or-port)
- [ ] [Chop slice with End not after Start](FOLLOW-UPS.md#chop-slice-with-end-not-after-start)
- [ ] [Chop slices on the device: manual test 3 of 021](FOLLOW-UPS.md#chop-slices-on-the-device-manual-test-3-of-021)
- [ ] [notes fit puts one scale first](FOLLOW-UPS.md#notes-fit-puts-one-scale-first)
- [ ] [Note Off pad cut at the loop end](FOLLOW-UPS.md#note-off-pad-cut-at-the-loop-end)
- [ ] [Notes past the end of a clip with loop off](FOLLOW-UPS.md#notes-past-the-end-of-a-clip-with-loop-off)
- [ ] [Ratchets on a note cut at the loop end](FOLLOW-UPS.md#ratchets-on-a-note-cut-at-the-loop-end)
- [ ] [Scales not saved one by one in 022](FOLLOW-UPS.md#scales-not-saved-one-by-one-in-022)
- [ ] [Test of the default build folder](FOLLOW-UPS.md#test-of-the-default-build-folder)
- [ ] [script deploy restart: what it does not notice](FOLLOW-UPS.md#script-deploy-restart-what-it-does-not-notice)
- [ ] [Formatter for the Lua code](FOLLOW-UPS.md#formatter-for-the-lua-code)

## Under observation

Not settled by a single test: watched during normal use and tested on purpose. An entry leaves the list with a finding
(→ Follow-ups or a spec) or when it is ruled out.

- [ ] [Touchscreen lag](FOLLOW-UPS.md#touchscreen-lag)
- [ ] [Clip ranges shown as unknown](FOLLOW-UPS.md#clip-ranges-shown-as-unknown)
- [ ] [list with a second external drive](FOLLOW-UPS.md#list-with-a-second-external-drive)

## Radar

Things for some day, without a task: [Radar](FOLLOW-UPS.md#radar) in the follow-ups.

## Settled follow-ups

- [x] [Notes across a range boundary](FOLLOW-UPS.md#notes-across-a-range-boundary)
- [x] [Scales the MPC does not save](FOLLOW-UPS.md#scales-the-mpc-does-not-save)
- [x] [Note Off with Pad Loop](FOLLOW-UPS.md#note-off-with-pad-loop)
- [x] [Polyphony 1](FOLLOW-UPS.md#polyphony-1)
- [x] [Official SDK compared with our docs](FOLLOW-UPS.md#official-sdk-compared-with-our-docs)
- [x] [Two tracks with the same name](FOLLOW-UPS.md#two-tracks-with-the-same-name)
- [x] [After the update to 3.11](FOLLOW-UPS.md#after-the-update-to-311)

## On the device

- [ ] [001 Secure SSH access](specs/001-secure-ssh/) · Idea · before the next trip

## Done

- [x] Rename to `mpc-mate` (2026-12-20, branch `chore/rename-mpc-mate`): `mpc-bridge` was used by others
- [x] [024 Assistant interface](specs/024-assistant-interface/) (2026-12-11, PR #16)
- [x] [023 Device findings](specs/023-device-findings/) (2026-12-11, PR #15)
- [x] [022 Device questions](specs/022-device-questions/) (2026-12-11, no code)
- [x] [021 Length of tuned pads and chop slices](specs/021-tune-and-chop-length/) (2026-12-11, PR #14)
- [x] [020 Cleanup v1.1](specs/020-cleanup-v1.1/) (2026-12-11, PR #13)
- [x] [019 Clip play range](specs/019-clip-play-range/) (2026-12-11, PR #10)
- [x] [017 Sample length and pad settings](specs/017-sample-length-pad-settings/) (2026-12-11, PR #8)
- [x] [016 Narrower queries](specs/016-narrower-queries/) (2026-12-11, PR #7)
- [x] [015 Sounding pitch](specs/015-sounding-pitch/) (2026-12-11, PR #6)
- [x] [004 MCP server](specs/004-mcp-server/) (2026-11-30, PR #3)
- [x] [003 CLI: `fetch` and `list` over SSH](specs/003-cli-fetch-list/) (2026-11-30, PR #2)
- [x] [012 Song model: sequences, arrangement, locators, clip matrix](specs/012-song-model/) (2026-11-29, PR #1)
- [x] [002 Clarify AutoSave behaviour](specs/002-clarify-autosave/) (2026-11-29)

- [x] SSH access to the MPC Live III: firmware `3.10.1.12`, developer mode on, reachable over SSH on the home Wi-Fi
      (not the guest Wi-Fi: client isolation)
- [x] `.xpj` format verified on real projects and documented → [`docs/xpj-format.md`](docs/xpj-format.md);
      "Lead 2" in Berlin-35 confirmed on the device (notes past the clip end do not play)
- [x] Parser + song model (TypeScript) with tests against the sample projects (`src/`, `test/`)
- [x] Text output (`src/render.ts`, `src/theory.ts`): overview with key estimate, notes per bar with chord names,
      drum step grid with pad/sample names
- [x] Local CLI: `overview`, `track`, `tracks` (`src/cli.ts`)
