# Roadmap

Order and status of all work. Each entry links its spec folder in [`specs/`](specs/README.md).
Phases: Idea → Requirements → Design → Ready → Build → Review → Done ([CONTRIBUTING.md](CONTRIBUTING.md#workflow)).

**Ready** means: nothing left to decide. Once the user starts the build, it runs without further input up to the
manual test. ✅ marks these entries. 🚧 marks the entry being worked on now, ⏸ an entry on
hold.

## Now (v1)

Done. Open points: [Follow-ups](#follow-ups).

## Next (v1.1: gaps found in daily use)

Reading comes before writing: daily use showed gaps that make advice wrong without anyone noticing.

- Nothing planned: the rest of [Follow-ups B](#b--assistant-interface-one-spec-ends-with-conversation-tests) waits
  (no error from it in the conversation tests of 024); v2 comes first (2026-12-11).

## Then (v2: Lua script on the MPC)

- [x] [005 Hello World: a signed Lua script runs on the MPC](specs/005-script-signing/) · Phase: Done (2026-12-11, PR
      #18): the signing salt is found and stays local, a signed script runs on the Live III and can be removed cleanly
- [x] [025 Build and sign a Lua script](specs/025-script-build/) · Phase: Done (2026-12-11, PR #17): `script build`
      checks, signs and writes the `.lua` and `.ini`
- [x] [028 Lua API reference](specs/028-lua-api-reference/) · Phase: Done (2026-12-12, PR #19):
      [docs/lua-api/](docs/lua-api/README.md), 715 functions with arguments, types and what is known about them, read
      from the program and described by hand. Offering it to the community is a separate step (028/D6)
- [x] [006 Probe: `mpc.exporter`, `project.Save` and reading notes](specs/006-probe-exporter-save/) · Phase: Done
      (research, 2026-12-12): `project.Save(filepath)` writes the current, unsaved state to a second file and leaves the
      open project alone; a script cannot read notes; the exporter gives audio only and crashes the app. Scripts for
      007 and 030 in its `tools/`
- [x] ~~[027 Reverse-engineer the export settings from the MPC binary](specs/027-exporter-binary-analysis/)~~ · Closed
      without a build (2026-12-12), replaced by 028 (028/D11)
- [x] [026 Deploy and remove a Lua script](specs/026-script-deploy/) · Phase: Done (2026-12-12, PR #20): `script deploy` and
      `script remove`, tried on the device; copying and removing only, the salt is 032
- [x] [007 Message channel laptop → Lua script](specs/007-message-channel-to-script/) · Phase: Done (2026-12-20, PR #21); the check
      on the device (2026-12-12) showed that a script can read a command file; first command: save a copy for the
      assistant to read (006)
- [x] [008 Write notes into clips](specs/008-write-notes/) · Phase: Done (2026-12-20, PR #22); the assistant writes a new clip or a copy with notes into an empty slot of a plugin track and takes the last write back; [Outcome](specs/008-write-notes/requirements.md)
- [x] [009 Current state via Lua (v3)](specs/009-live-state/) · Phase: Done (2026-12-20, PR #24); wish of the user (2026-12-12): read from the
      script what it can tell (selected clip and track, transport, mixer), from the project file only what it cannot
      (notes, pad settings), so that fewer questions need a copy; finding F6 (2026-12-20): the whole selection on the device, not only clip and track.
      Right after 008 (user, 2026-12-20)
- [ ] [031 Load test: our changes do not disturb the MPC](specs/031-load-test/) · Phase: Idea (2026-12-12): repeated after
      changes to our script and after firmware updates; first run after 008 (user: writing notes matters more for daily use)
- [x] [032 Read the signing salt from the MPC with a command](specs/032-read-salt/) · Closed, replaced by 037 (2026-12-20): MPC 3.11 needs no signature (split off from 026, 2026-12-12)
- [x] [037 Scripts without signing, with a reload command](specs/037-scripts-without-signing/) · Phase: Done (2026-12-20, PR #23): on 3.11 no salt and no signature; the script reloads itself (`script reload`, `deploy`) through `SetUserSetting`; replaces 032, and 005/025's signing
- [ ] [033 Copy without samples](specs/033-copy-without-samples/) · Phase: Idea (2026-12-20): the copy of 007 holds all samples, which costs time and memory for large projects; research on a folder that stays or a link to the originals, after 007

## Later

- [ ] [039 Research: talk to the script over USB MIDI](specs/039-script-over-usb-midi/) · Phase: Idea (2026-12-20, user), facts read, trial
      waits for the user; to be done before 035
- [ ] A second way to the script over MIDI (user, 2026-12-20, only an idea, nothing checked): a command and its answer as SysEx
      over the MPC's USB MIDI ports instead of SSH and the journal; it could make `state` take milliseconds. Open: does the
      laptop see the ports, does the script receive reliably, and is a second access next to SSH worth keeping up.
- [ ] Research: a small computer next to the MPC, e.g. a Raspberry Pi (user, 2026-12-20, only an idea, nothing checked): it
      runs `mpc-mate` and an assistant (e.g. Claude), is connected to the MPC by USB and talks to the script over USB MIDI
      (the line above), without the laptop. Open: which side is the USB device (the MPC has a USB MIDI gadget, `f_midi`, so the
      Pi may be the host and need not register as one); what still needs SSH (the copy of the project, so the notes);
      does the assistant run on the Pi with the model in the cloud; how does the user talk to it (phone, tablet, voice);
      which model of the Pi is enough. Try with the laptop and a USB cable before buying anything.
- [ ] Write settings from the assistant (track transposition `SetTrackTransposition`, audio tuning); split off from 008 (user, 2026-12-20), not tried on the device. Needs a spec of its own
- [ ] [034 Write sequences](specs/034-write-sequences/) · Phase: Idea (2026-12-20, user): the script writes into sequences (the arrangement) and changes what is there, after 008; hard part: notes of the user cannot be read or changed by string
- [ ] [038 End-to-end tests on the device](specs/038-e2e-on-device/) · Phase: Idea (2026-12-20, user), not today: the AI runs tests against the real MPC over SSH (install, write, read the copy, assert, take back); the desktop software only if device scripts load there at all (unconfirmed)
- [ ] [036 Release versions](specs/036-release-versions/) · Phase: Idea (2026-12-20, user): one release version (first `0.2.0`, SemVer) with git tags and a changelog generated by a tool; the protocol number stays apart
- [ ] [035 Faster commands](specs/035-faster-commands/) · Phase: Idea (2026-12-20, user): the 3 to 5 s per command disturb; writing the clip takes 0.07 to 0.25 s, the rest is copy, timer and answer; measure first
- [ ] [029 Read notes from the running app, without the project file](specs/029-read-notes-from-app/) · Phase: Idea,
      set aside by the user (2026-12-12): possible with the community addin MPC Clip Bridge; probably not needed,
      006 found a way to save a copy. The user sees the copy of 007 as a detour for lack of a better way (2026-12-12):
      look again when one turns up
- [ ] [030 Own list of Lua names, as an exchangeable input of the extraction](specs/030-own-list-of-lua-names/) · Phase: probably obsolete, the official SDK lists the names of 3.11 (2026-12-20);
      Idea, some day (2026-12-12): `extract.py` (028) reads a names file instead of the community page, and a script of
      ours can make that file on the MPC; worth it with the next firmware
- [ ] [010 Mixdown analysis (v4)](specs/010-mixdown-analysis/) · Phase: Idea
- [ ] [011 Performance on the device](specs/011-performance/) · Phase: Idea
- [ ] [013 Content-based naming of clips and scenes](specs/013-content-based-naming/) · Phase: Idea
- [ ] [014 Shared notation for ideas](specs/014-shared-notation/) · Phase: Idea
- [ ] [018 Song notes for the assistant](specs/018-song-notes/) · Phase: Idea
- [ ] History of project states ("what changed since yesterday?"), maybe offline work on a project with the
      assistant. No spec yet; removed from 003 as out of scope for v1 (003/D8, D10, 2026-11-30).
- [ ] Claude Desktop with the README config (absolute node path): connection and one question not tested yet.
      Moved out of v1.1 by the user (2026-12-11). (Device test of #3, 2026-11-30)
- [ ] `docs/lua-api/reference.md` still lists the names of 3.10 (`api.json` from the 3.10 binary): regenerate with the names of 3.11
      (`mpc.filesystem` is new; the official SDK lists them; spec 030 is related). Left out of 037.
- [ ] A script that is installed but not loaded (not yet started, or the enhancement is off) costs every read 10 s; remembering that for a
      while would help (007 review)
- [ ] Two processes writing the same local copy at once can leave the `.xpj` of one beside the metadata of the other
      (007 review)
- [ ] Waiting for the lock of a copy has no limit: after the Wi-Fi drops while a large copy is being sent, the next read
      can hang until the old connection times out (007 review)
- [ ] The overview names the selected clip and track, and they can be asked for directly (daily use, 2026-12-12: "what
      is in the clip I have selected?" could not be answered). The project file has `currentTrackIndex` and
      `currentClipRow`, meaning not checked
- [ ] State id in the source line (`state 3f9a1c`), only when daily use asks for it; moved from the Follow-ups
      (2026-12-11). Two saves within one minute look the same to the assistant; with an id a tool could answer
      "unchanged" (like an HTTP ETag). (Device test of #3, 2026-11-30)
- [ ] Preset categories ("Bass Warm"), moved from the Follow-ups (2026-12-11): not in the project file. On the MPC
      they are in the file names of `/synths/Synths/<plugin>/Presets/` (`0089-Bass Warm-Analog Thump Sub.xpl`), found
      for 8 of 19 presets of the samples. Open: the other places (Jura, DrumSynth, Bassline, Native Instruments,
      some OPx-4), duplicate names, whether `presetEdited` can be relied on. (Device test of #3, 2026-11-30)
      Update 2026-12-20 (manual test of 008, user): the overview now names the preset of each track; the category is wanted
      there. The SDK (`refs/mpc-sdk`, `features/code/plugins/docs/host-behaviour.md`) gives the scheme
      `NNN-Group-Folder-Name.xpl` and the file `programNumber` is the index; on the device the AIR plugins have their
      folders under `/usr/share/Akai/Content/Synths/<Maker - MPC - Plugin>/Presets/`, Homage and Feel It (Native
      Instruments) have none: category unknown there.
- [ ] Automation, moved from the Follow-ups (2026-12-11): the overview only counts automation events (`parameter`
      numbers unknown). Which parameters are automated, and does it change how a pad sounds? (Spec 017, 2026-12-06)

## Follow-ups

Small fixes and untested cases found along the way, done together later. Each names where it came from.
Sorted on 2026-12-11 into the three v1.1 groups; new entries go under "Unsorted".

### A · Cleanup fixes (no device)

Done in [020](specs/020-cleanup-v1.1/).

### B · Assistant interface (one spec, ends with conversation tests)

Texts and repeats done in [024](specs/024-assistant-interface/). The format changes below wait: none caused a wrong
answer in the conversation tests of 024.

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

Research done 2026-12-11 (User Guide 3.10.1, MPC Bible 3 rev 7, web, Bible project files). Settled without the
device: tuned pads, chop slices, polyphony 1. The rest in the device session 022.

**Settled**: built in [021](specs/021-tune-and-chop-length/) (tuned pads, chop slices, WAV header).

**Settled in the device session** ([022](specs/022-device-questions/), 2026-12-11), built in
[023](specs/023-device-findings/):

- [x] Notes across a range boundary: a note is cut at the loop end; a note that starts before the clip start does not
      sound.
- [x] Scales: the notes of all seven missing scales are known. The MPC loses Blues, Flamenco, Gypsy, Hungarian Gypsy,
      Persian, Major Bebop and Whole Tone on save: the file holds "Chromatic" and the project reloads with Chromatic.
      Aeolian is saved.
- [x] Note Off with Pad Loop: plays once after release, no loop.

**Still open**

- [ ] 16 Levels: Tune stores 0.5 for the original pad and 1/240 more per pad (−3 to +12 seen); that a step is one
      semitone is assumed. Velocity not recorded yet; the other types not tried. Then a spec to read the values (pitch
      for keygroup notes, length for tuned drum hits). (Device session 022, 2026-12-11)
- [ ] Chop slices on the device: see "Unsorted" (021, test 6 of 022 postponed).
- [ ] (SDK 2026-12-20: the WAV key chunk `atem` cannot store the same seven scales either and writes `Chromatic`; so it
      looks like a limit of the MPC, not a random fault. Not said for the project's Pad Perform.) The scale bug reported to Akai by the user (text in the conversation of 2026-12-11); a fixed firmware would make
      "Chromatic" in the file mean Chromatic again.

**Dropped**

- [x] ~~Polyphony 1: does one voice cut like mono?~~ Not a real case: the pad has one field, Mono, Poly or 2–32 voices
      (UG pp. 215–216). In 88 Bible, sample and cached projects, Mono is stored as `polyphony` 1 with `monophonic`
      true, Poly as 0, 2–4 as such; `polyphony` 1 with `monophonic` false does not occur. (Build review of 017,
      2026-12-11)

### Unsorted

- [ ] Current state: is `project.BPM` the tempo of the selected sequence? Read `GetBPM` of `currentSequence` and `sequencer` in a
      project whose sequences differ in tempo; until then the line says "project tempo" (009, Q1)
- [ ] Current state: lost when a save takes longer than its 60 s, though the journal has the line already (009 review, 2026-12-20)
- [ ] Current state: an overview on a young copy and `get_current_state` at the same time wait for each other, close to the 3 s
      of the overview line; share one reading if T5 of the hand test shows it (009 review, 2026-12-20)
- [ ] 008: take back with `DeleteClip` instead of, or after, the undo. Now `take_back_clip` goes back in the history to the
      position before the write and refuses after any other change (Undo, a change by the user, a restart of the app);
      the clip then stays, though the user still wants it gone. The clip is ours, so deleting it by `DeleteClip` (one
      undo step) would work when the history changed, if the slot still holds the clip that was written (record of
      column, row, number of events). Risk: the user has edited that clip meanwhile. Decide when to delete and when to
      refuse; try on the device. User (2026-12-20), not tried now.
- [ ] `src/source.ts` holds more than its name says: `resolveSource` (where the project comes from: a local file, a
      saved project on the MPC, a copy of the open one), the types `Deps` and `ResolvedSource`, `formatTime` and
      `formatAge`, `listProjects`. A split (`resolve-source.ts`, time formatting apart) would make the names fit. Found in
      the difit review of 008, user (2026-12-20); twelve files import it.
- [ ] The texts of the tool are spread: `messages.ts` holds the refusals, but `write.ts` throws its own wording for
      invalid input (`invalid("...")`), `render.ts` and others have theirs. Gather them in one place (for the texts with
      parameters a module of functions, as `messages.ts`, keeps the types checked; a `.json` or `.properties` file would
      only pay if a second language comes). Found in the difit review of 008, user (2026-12-20).
- [x] The official SDK ([inmusic-software/mpc-sdk](https://github.com/inmusic-software/mpc-sdk), MPC 3.11; a local copy lies in `refs/mpc-sdk` next to the repo) compared with [docs/lua-api](docs/lua-api/reference.md) and
      [docs/xpj-format.md](docs/xpj-format.md) (2026-12-20): the Lua API agrees (new there: `mpc.filesystem` with
      `Write`, `Read`, `Delete`, `FileSizeMB`, and `mpc.tui.Open`); `xpj-format.md` corrected (`LoopMode` 2 is ping-pong, 3
      reverse; program types 7 Send and 10 Input; song items; MIDI automation ids; modifier names). The SDK has **no
      function that reads events**; a request went to inMusic (see 029). Open from the comparison are the entries below
      marked "SDK".
- [ ] Launchers (SDK `features/code/launchers`, beta, MPC 3.11; ideas of 2026-12-20, nothing built). A launcher is a
      folder with `launcher.json` and a shell script that runs as root from a tile in the mode menu; it has no Lua API,
      no screen and gets no result back. Ideas: (1) install the script from a USB stick with a tap, for users without
      SSH (the main gain for other users); (2) tiles as buttons for our script by writing the command file it reads
      (`reload`, save a copy), useful at the MPC without a laptop, see vision 036; (3) a tile that copies journal and crash
      reports to a stick for bug reports. Test first, on the device: a "hello" launcher writes a line to
      `/tmp/mpc-mate/command.lua`; does the script see it (the launcher runs in its own systemd unit, `/tmp` may differ)?
      Security: a launcher runs as root without a prompt, say so in the README before offering one.
- [ ] SDK as a git submodule (decided 2026-12-20: not before it is needed): add `inmusic-software/mpc-sdk` (3.4 MB, MIT)
      with the first test that reads it, e.g. every `mpc.` call of our script must exist in the SDK's
      `api-reference.md`, so that a firmware update turns it red when inMusic renames something. Then also: the
      checker of [Checking the controller script](docs/development.md#checking-the-controller-script) in CI, and
      `submodules: true` in the workflow. Command: `git submodule add --depth 1 <url> vendor/mpc-sdk`.
- [ ] SDK: a clip carries its own `timeSignatureList` (clip version 3); we read only the sequence's time signature.
      Check on the projects whether a clip has its own and whether the bar numbers are then wrong.
- [ ] SDK: show MIDI automation (ids 0 to 127 are CC numbers, 128 pitch bend, 129 channel pressure, 130 program change,
      131 poly aftertouch) instead of only counting it; the other ids stay unknown.
- [ ] SDK: while the MPC saves, the old project is moved to a hidden `.MPC_tmp_backups` next to it; `find` in
      `src/device.ts` descends into it and could list that copy as a project. Check what `list` shows during a save.
- [ ] SDK: `sliceInfo.End` is "exclusive" there, we count the last frame (`End` − `Start` + 1, spec 017, measured on a
      WAV). One frame of difference at most; look when a length is checked to the sample.
- [ ] SDK: the Lua `project.Load` takes a file path; whether it takes a `.mpcpattern`, `.mid` or `.xtk` like the file
      browser does is not documented (see "Write a part as a file"). Device check after the update to 3.11.
- [x] After the update to 3.11: unsigned scripts load, switching the enhancement off and on reloads them; built in 037.
      `~/.config/mpc-mate/salt` on the machine of the user is no longer read and can be deleted.
- [ ] 007: every device error of the channel becomes `saving failed / ask again`, also lasting ones (`mkdir /nvme/mpc-mate`
      fails, the SSD is full, `stat` fails). Add the `stderr` to the message or a reason of its own. (AI review of 007,
      2026-12-20)
- [ ] 007: no check of free room on `/nvme` before the copy (up to 470 MB there, next to the user's MPC Documents).
      `df` in the shell script, refuse when it is too little; or 033. (AI review of 007, 2026-12-20)
- [ ] 007: a connection lost without a FIN (Wi-Fi gone) lets the shell on the MPC run on for up to 70 s, then `cat`
      blocks until TCP gives up; lock and copy stay meanwhile and other calls wait. Belongs to "lock wait without
      limit"; only read from the code. (AI review of 007, 2026-12-20)
- [ ] Write a part as a file instead of note by note: `LoadTrack` and `LoadSequence` of the Lua API load `.xtk` and `.sxq`
      files, and the app also knows `.mid` and `.mpcpattern`. Could take one undo step, or change notes that are already
      there. Nothing tried. Look at it when 007 and 008 run, as an improvement. (User, 2026-12-12)
      Update 2026-12-20 (SDK): `.mpcpattern` is documented (JSON, notes with probability, ratchet, modifiers, CC, pitch bend,
      960 pulses per quarter, loading replaces all events of the current clip in one undo step), and 3.11 adds
      `mpc.filesystem.Write`, so the script could write the file itself. Open: does `project.Load` take it.
- [ ] Two tracks with the same name: which one do the functions of `mpc.tracks` reach, which want a name? Unknown.
      Device check the next time a script is installed anyway: two tracks of one name, read and set the colour by name.
      (User review of 028, 2026-12-12)
- [ ] The assistant takes the estimate D# minor as the song's key and calls a scene with an unread tag by the scale
      in its name (024 conversation tests, before and after). Ideas: an overview line for an unread scene tag, and a
      stronger "Chromatic: one of seven scales" wording. (2026-12-11)
- [ ] A key tag with a flat root names the scale's notes in sharps (024/D7):
      `key Eb Major (sequence name: D# F G G# A# C D)`. Spell the notes as the root is written, or add `= D#`. (AI
      review of 024, 2026-12-11)
- [ ] `hoistLegends` (024/D4) finds grids and note lists by their line text; let `renderEntry` say what it rendered.
      (AI review of 024, 2026-12-11)
- [ ] Changed host key hint (020/D4) names `ssh-keygen -R <host name>`. With an SSH config alias or a port other than
      22, `known_hosts` holds the real host name or `[host]:port`, so the hint removes nothing. Resolve the target with
      `ssh -G <host>` or mention the cases. (Code review of 020, 2026-12-11)
- [ ] A Chop slice with `End` not after `Start` in the WAV's `atem` chunk ends the slice list (021): valid slices
      after it are then reported as "not in the sample file". Length stays unknown either way, only the reason is
      wrong. Keep holes instead (`slices[i]` undefined). Not seen in any Bible WAV. (Code review of 021, 2026-12-11)
- [ ] Chop slices on the device: manual test 3 of 021 postponed. Chop a loop non-destructively into 4 slices on the
      MPC, save, and check the lengths the tool gives against Chop Mode and by ear. (Manual test of 021, 2026-12-11)
- [ ] "notes fit" groups scales with the same notes (`B Major = G# Natural Minor = C# Dorian …`) and puts first the one
      whose root the bass plays most (by length): the bass often marks the root, not a rule. Today the five places
      fill up with names of the same notes. (Build of 023, 2026-12-11)
- [ ] A Note Off pad whose note is cut at the loop end: whether the MPC starts it at the loop end; shown as unknown
      (023/D1). Device check: Note Off pad, note over the loop end of a looped clip. (Requirements review of 023)
- [ ] Notes past the end of a clip with loop off, of an Arrange clip and of a sequence loop: cut or not? Only a looped
      scene clip was checked (023/D3). (Spec 023)
- [ ] Ratchets on a note cut at the loop end: written or played length divided? (023, non-goal)
- [ ] Scales not saved one by one in 022 (Major, Pentatonic Major and Minor, Lydian, Mixolydian, Locrian) and the
      notes of Blues as the MPC plays it. (Device session 022)

- [ ] Minify for Lua device scripts: 025/D3 copies the source as it is. Only if measuring shows that comments or size
      cost something on the MPC: an optional step with an existing tool in front of the build (LuaSrcDiet runs with
      `lua5.4`, no JavaScript needed). (Review of 025, 2026-12-11)
- [ ] Test of the default `build/` folder of `script build` (needs a `chdir` in the test). (Review of 025, 2026-12-11)

## Under observation

Not settled by a single test: watched during normal use and tested on purpose. Each entry says what is known, what is
not, and how to check. An entry leaves the list with a finding (→ Follow-ups or a spec) or when it is ruled out.

- [ ] **Touchscreen lag** during tool calls (003/D18). Known: polling `find` caused it once (2026-11-29); no lag noticed
      during `list` and `overview` since, no `libinput … lagging` line in the journal of the boot of 2026-11-30. Not
      known: several MCP tool calls in a row while the screen is in use; without touches the message cannot appear, so
      an empty log proves nothing. Check: swipe for 20 s during repeated tool calls, then
      `journalctl -b | grep -i lagging`. (Device test of #3)
- [ ] **Clip ranges shown as unknown** (019/D4a): loop start at or after loop end, start at or after loop end with
      loop on, start at or after the clip end with loop off, an Arrange clip that starts after bar 1. Known: none
      occurs in the sample projects. Check: when one shows up, compare on the device what plays. (Spec 019)
- [ ] **`list` with a second external drive**: drive names and numbering with two drives. Known: the two code gaps
      are fixed in the cleanup PR (Follow-ups A). Not known: real behaviour with two drives. Check: plug in a
      second drive, run `list`. (Device test of #2)

## On the device

- [ ] [001 Secure SSH access](specs/001-secure-ssh/) · Phase: Idea · before the next trip

## Done

- [x] Rename to `mpc-mate` (2026-12-20, branch `chore/rename-mpc-mate`): `mpc-bridge` was used by others; command, package, config
      and cache folders, script, MCP entry and docs. The GitHub repo is renamed by the user.
- [x] [024 Assistant interface](specs/024-assistant-interface/) (2026-12-11, PR #16): per-tool sentences in the tool
      descriptions, `docs/assistant-interface.md` generated by `npm run docs`, note format and grid symbols once per
      result, scale notes in key lines, unreadable tag names the form, Note Off and tuned length spelled out;
      conversation tests before and after, none worse
- [x] [023 Device findings](specs/023-device-findings/) (2026-12-11, PR #15): notes cut at the loop end; "Chromatic"
      in the file means key unknown (seven scales the MPC does not save); key tag `##root scale##` in sequence and
      scene names; "notes fit" line; Note Off with Pad Loop plays once
- [x] [022 Device questions](specs/022-device-questions/) (2026-12-11, no code): device session on the open questions
      of Follow-ups C; results in the spec, built in 023
- [x] [021 Length of tuned pads and chop slices](specs/021-tune-and-chop-length/) (2026-12-11, PR #14): program,
      pad and layer tune with Warp off change the length; Chop slice lengths from the WAV's `atem` chunk; 16 KB read
      per sample file
- [x] [020 Cleanup v1.1](specs/020-cleanup-v1.1/) (2026-12-11, PR #13): follow-ups A; correct messages and exit codes,
      exit 5 for local errors, drives in `list`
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
- [ ] `script deploy --restart` does not notice an app that stops more than 5 seconds after the script loaded, and
      `remove --restart` none that restarts again and again. That the app loads neither a `.lua` without its `.ini` nor an
      incomplete file is assumed, not tried. (Reviews of 026, 2026-12-12)
