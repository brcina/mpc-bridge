# 006 Probe: `mpc.exporter`, `project.Save` and reading notes

**Area:** device (MPC restart needed) · **Version:** v2 · **Depends on:** [005](../005-script-signing/requirements.md),
[025](../025-script-build/requirements.md) · **Design:** –

> **Research, not a build** ([CONTRIBUTING.md](../../CONTRIBUTING.md#research)): it ends with an answer and a
> recommendation for 007 to 009. The scripts named here (`tools/stage1`, `tools/stage2`, `tools/dump`) are on the branch
> `research/006-probe-exporter-save`, which is not merged.
>
> **Answer (2026-12-12):** a script cannot read notes, and the exporter crashes the app, but
> `mpc.project.Save(filepath)` writes the current, unsaved state to a second file and leaves the open project alone.

## Goal

"Live without saving": the assistant asks for the current state, the script on the MPC exports the sequence as MIDI
(preferred) or saves the project, and the result is read over SSH, without the user pressing a key or saving by hand.
That is the function this probe prepares; it is built in 007 (message channel from the laptop) and the specs after it.
Before anything is built on that, two things are unknown and decide the architecture of 007 to 009: whether a script can
**read notes** at all, and whether `mpc.exporter` or `project.Save` can deliver the current state **without
overwriting** the user's project. This spec finds out, in two stages from harmless to risky, and records what the device
does. It builds no command.

## Facts (research 2026-12-11, notes only, nothing tried on the device)

Source: the community notes in `../refs/mpc-controllers` (`docs/api-reference.md`, `docs/findings/FINDINGS.md`,
`COMMUNITY.md`, `examples/mpc-launchpad-pro-mk3/docs/LUA-API-DUMP.md`), mostly device-tested on firmware 3.10.0.49 to
3.10.1.8; the API list is reverse-engineered and may miss things. Unless stated, nothing here is tested on 3.10.1.12.

- **Reading notes:** `selectedClip.events` can create, change and delete events, and `GetSize()` returns their number
  (450 for a clip with notes, seen in Grid View on 3.10.0.49; the current sequence had 0). No getter, iterator or
  listing is known (API reference: "no way to read or iterate events"; FINDINGS 18, 25). `GetAudioEventAtTime` exists
  with an unknown return value. A whole-state dump (`GetState`) is nil on 3.10.0.49. The notes fall back to native code
  (memory reads, the Clip Bridge addin, `package.loadlib`, which works).
- **`mpc.exporter`:** `ExportClip`, `ExportSequence`, `ExportSong` exist (names only). No parameters, return value,
  format, target path or dialog behaviour is documented; no example script calls them.
- **`mpc.project`:** `Load`, `LoadSequence`, `LoadTrack`, `New`, `Save`, `SaveTrack`, `SaveTrackFXRack`, `Import…` exist
  (names only). There is **no** save-as or save-copy in the list, so `Save` most likely writes over the open project.
  The only save route the community scripts use is the surface button, `mpc.controlSurface.save.Press` (one controller
  script binds it); the notes show no device test of it.
- **Risk:** project-scoped native calls while a dialog owns the UI **abort the app** (device-tested on 3.10.1.8 for New
  Project); the community guards them with `mpc.engineMode.CurrentPopup`. Whether `Save` and `Export…` count, and
  whether their own dialogs show up in `CurrentPopup`, is unknown. No note says from which callback (main chunk,
  `OnLoad`, timer, MIDI) such calls are allowed. `io` and `os` are nil.
- **`Help`:** `X.Help(…)` exists on every API table, but the only reported result is `mpc.tracks.Help(f)` returning
  `nil` (FINDINGS). Where its output goes, if anywhere, is unknown. `mpc.filesystem` has only `Help` in the dump.
- **Inputs of a script:** a script receives MIDI only from the port named in its `input=`, matched against the ALSA
  sequencer client list (`cat /proc/asound/seq/clients`). Without `input=` it has no trigger and runs its main chunk at
  app start ([005](../005-script-signing/requirements.md)), where a restart has closed the project. Seen on the unit
  now: only the MPC's own ports (`Public`, `Private`, `DIN-A`, `DIN-B`, `f_midi-*`), no controller connected.
- Spec 005: the loader calls `<script name>.OnLoad`; without `function <name>.OnLoad()` the journal shows a harmless
  error. A restart closes the open project.

## Open questions

- **Trigger input (tried 2026-12-11):** a small MIDI keyboard on DIN socket 1 of the MPC. Its notes arrive at the port
  `DIN-A` (recorded with `arecordmidi`: note 60, channel 1), but a script with `input=MPC LIVE III DIN-A` never got
  `HandleMIDINoteOn`, also not after the MIDI settings of the MPC were changed. Akai's own scripts name USB device
  ports, so a script probably receives MIDI from USB devices only; not proven for the DIN sockets (one name tried).
  Decision: the probe uses a timer (D2), no controller is needed.
- Stage 1 answers: the names the tables have on 3.10.1.12, whether and where `Help` prints, what `GetSize()` and
  `GetAudioEventAtTime` return, what `mpc.filesystem` offers, and what a call inside `pcall` says (the error text may
  name the parameters).
- Stage 2 answers: does `Save` or the Save button write over the open project, ask a question, or fail? Does `Export…`
  write a file, where, in which format, and does it need a certain screen? Does a dialog of these calls show in
  `CurrentPopup`? Is the abort with a popup reproducible for them?

## Requirements

**Decisions**

- **D1 Two stages, the second only after the first.** Stage 1 writes, saves and exports nothing: it lists the names of
  `mpc.exporter`, `mpc.project`, `mpc.filesystem` and `mpc.controlSurface.save`, calls their `Help` functions, reads
  `mpc.engineMode.CurrentPopup`, `GetSize()` of the selected clip and the type of `GetAudioEventAtTime(0)`. Stage 2
  calls `mpc.exporter.Export…`, `mpc.project.Save` and `mpc.controlSurface.save.Press`. Stage 1 can still abort the app
  (its calls are project calls), so the user saves the project first, and `pcall` does not catch such an abort; it needs
  a restart to start and one to end. The selected clip is the one the user selects on the MPC before the timer reaches
  the first step. `GetAudioEventAtTime(0)` and the `Help` calls are made with the argument forms the script lists (with
  and without the table as first argument); stage 1 is the only place these guesses are made. — _because_ it may already
  show the parameters or that reading notes is impossible, which removes half of stage 2.
- **D2 The probe is triggered by a timer, one call per step; this is for the probe only.** The script starts a timer in
  `OnLoad` (`probe.timer.Start`; the global `dev` of the community scripts is nil in a script like this one, stage 1
  showed) and runs nothing else at app start. The first step comes after 90 s, so the user can open the project and
  select the clip, then one step every 20 s; the timer stops after the last. Each step is one call or one group of
  read-only lookups and is logged before it runs. The assistant-triggered path replaces the timer in 007; what the probe
  finds (which call works, with which screen and project state) is the input for it. — _because_ a script gets no MIDI
  from the DIN sockets (tried), and a probe that fires at every app start repeats an abort, so stage 2 has one call per
  script version (D5 e).
- **D3 The probe is a plain script, built with `script build` (025), copied by hand.** No deploy command exists yet
  ([026](../026-script-deploy/requirements.md)); for a handful of runs copying and restarting by hand is acceptable. It
  has its own folder (`mpc-bridge-probe`) so 026's `remove` of `mpc-bridge` neither deletes it nor collides, and defines
  `function probe.OnLoad()`. — _because_ 005 proved the chain, and a probe should not wait for the tools around it.
- **D4 Every call that can fail runs in `pcall`, and its error text is logged with `print`, which goes to the journal
  (`io` and `os` are nil).** — _because_ an error text may name the expected parameters, and an uncaught error ends the
  script without telling anything.
- **D5 Rules for stage 2.** (a) The user saves the open project first. (b) The calls act on a **copy** of a project made
  by the user on the MPC, never on the real one. (c) No call while `CurrentPopup` reports a popup; the script logs the
  value before each call. (d) First without arguments, then one candidate argument at a time, only if the error text or
  `Help` points to it. (e) One call per installed script version: the script makes its call once, after the timer's
  delay, and logs it first, so the last line before an abort names its cause; the next call is only installed after the
  user has looked at the result, since the app runs the script again at every start. (f) Playback stopped first, then
  the same call during playback. — _because_ an abort ends the app and closes the project, and the point of a probe is
  to learn which call did it.
- **D6 Every write on the device is agreed with the user first** (copying the script, deleting it, every restart), as
  in 005. After each stage the probe folder is removed and the app restarted. If the app does not come up, the folder is
  removed over SSH and the app restarted. — _because_ a restart closes the open project.
- **D7 The result is recorded in this spec.** For each call: the call, the context (screen, playback, popup), the
  journal lines (read with `--since <restart>`, few lines per run), files that appeared, and "not found" where nothing
  was seen. **No overwrite** means: hash and modified time of the project file and the state of the project folder and
  the export folders are the same before and after, and every other changed file is listed. Paths, project names and
  device ids are replaced by placeholders before they go into the repo. — _because_ 007 to 009 are decided on it, and
  the repo is public.
- **D8 "Can a script read notes" is answered by what was found**: "read" means a script gets pitch, start, length or
  velocity of existing notes (a dump or an iteration), not only a count. An absent function proves nothing, since the
  API list is reverse-engineered; the answer is "not found on 3.10.1.12 by these probes" or the evidence. Reading an
  exported MIDI file over SSH is not a script reading notes, it belongs to the export result. — _because_ a "no" cannot
  be proven by looking at names.
- **D9 What follows from the result** is written down here, not built, with the assistant as the caller in mind (which
  call it would trigger, what state the MPC must be in, what comes back): if events can be read, notes could come live
  from the script instead of the saved file (a new spec); if only an export works without overwriting, 007 carries the
  trigger; if only `Save` works and it overwrites, "live without saving" is not possible this way and the saved-file
  reading stays; if nothing works, that is the finding. — _because_ the probe ends with a recommendation for the next
  specs.

**Non-goals**

- Any CLI command or MCP tool, a message channel (007), a trigger from the laptop or the assistant, writing notes (008).
- Native code in the MPC process (`package.loadlib`, the Clip Bridge addin): foreign code that, on a fault, takes the
  whole app down (FINDINGS: "a crash takes MPC down"), and outside the chain 005 proved. If the probe finds no way, a
  native route is its own decision with its own risk assessment.
- Other firmware or models; changing a project the user did not name.

## Acceptance criteria

- [x] D1–D3: stage 1 ran on the Live III (3.10.1.12) with the timer, and its journal lines are recorded under Outcome,
      including what is **not** present.
- [x] D8: the question "can a script read notes?" is answered from the device with the evidence, in the terms of D8.
- [x] D5/D7: stage 2 ran on a project copy under the rules of D5, each call recorded with the before/after check of D7,
      or the spec says why a call was not tried (an abort, or stage 1 ruled it out).
- [x] D4: no call ran outside `pcall` (the script is part of the record).
- [x] D6: the probe folder is removed from the device and the app runs without it.
- [x] D9: the recommendation for 007 to 009 is written down.

## Outcome

### Stage 1 (2026-12-11, firmware 3.10.1.12, script `tools/stage1`, timer, no abort)

The project was open with a clip selected that holds notes. Journal lines, shortened; one run, everything read-only.

| What                                                     | Result                                                                                                                                              |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev` in the script                                      | `nil`, with and without `input=` set; `probe.timer` is a table, `probe.timer.Start(1000)` works, `HandleTimer` fires once a second                  |
| DIN keyboard as trigger                                  | notes reach `DIN-A` (recorded), but `HandleMIDINoteOn` never fired, also after changing the MIDI settings of the MPC                                |
| `mpc.exporter`                                           | `ExportClip`, `ExportSequence`, `ExportSong`, `Help`                                                                                                |
| `mpc.project`                                            | as in the notes, including `Save`, `Load`, `New`; no save-as; `BPM` and `GlobalAutomationFilterType` are properties                                 |
| `mpc.filesystem`                                         | only `Help`                                                                                                                                         |
| `mpc.controlSurface.save`                                | `Press`, `Release`, `Hold`, `DoublePress`, `Help`                                                                                                   |
| `Help()` and `Help(table)` of all four                   | no value, nothing in the journal: no signature to read there                                                                                        |
| `mpc.engineMode.CurrentPopup`                            | a property object (`userdata`), not a string: the value is behind `.value`; stage 2 logs `.value` before each call                                  |
| `selectedClip.events:GetSize()` (also with `.`)          | 13 for the selected clip with notes; both call forms work                                                                                           |
| `selectedClip.events.GetAudioEventAtTime(0)`             | empty string (no audio event in a note clip); the only read-like function besides `GetSize`                                                         |
| names of `selectedClip.events`, `currentSequence.events` | the same list: `Create…`, `DeleteEvent`, `MoveEvent`, `SetNote…`, `SetEvent…`, `SetAudio…`, `SplitEvents`, `GetSize`, `GetAudioEventAtTime`, `Help` |

**Can a script read notes?** Not found on 3.10.1.12 by these probes (D8): the event tables hold no getter, iterator or
listing, only the count. `GetAudioEventAtTime` returns a string; for audio events it may return the same kind of encoded
event string that `CreateNoteEvent` returns according to the notes, which is not a way to read notes. Left for stage 2:
`Export…`, `Save` and the Save button.

### Stage 2, run 1: `mpc.exporter.ExportSequence()` without arguments (2026-12-11)

Script `tools/stage2`, project copy open, a sequence and a clip selected, `CurrentPopup.value` was `No Popup`.

| What                 | Result                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the call             | the app **crashed with SEGV** right after the log line "calling mpc.exporter.ExportSequence"; no return value, no error text (`pcall` cannot catch it)        |
| repeatable           | yes: the restarted app loaded the script again; after the project was opened again the same call crashed it a second time                                     |
| after the crash      | systemd restarted the app within a second (`NRestarts` 1); the screen showed an "MPC Question" popup (`CurrentPopup.value`), presumably the recovery question |
| project copy         | `.xpj` unchanged (same SHA-256, size and date), 81 files in the project folder as before                                                                      |
| other files          | none new or changed on the SSD or the internal drive since the call; no dump found in the usual places                                                        |
| removal              | folder deleted over SSH and the app restarted: no further `[probe2]` line, app runs normally                                                                  |
| `CurrentPopup.value` | `No Popup` with no popup, `New Project` while no project is open at the start, `MPC Question` after a crash                                                   |

So the guard of D5 (c) does not protect against this call: it crashes with no popup open. The unknown here is the
signature (no arguments probably leaves the native function with a null), not the screen state. Run 2 to 4
(`ExportClip`, `ExportSong`, `project.Save`, the Save button) are not done.

### Read-only search for the parameters (2026-12-11, strings of the program file on the device, nothing copied)

Only identifiers are recorded here, no binary content.

- The Lua binding is made with sol2, whose type names are in the file. Two function types with an export setting appear:
  `void(const string&, const string&, unsigned int, const Scripting::ExportSettings&)` and
  `void(const string&, unsigned int, const Scripting::ExportSettings&)`. Which Lua function has which signature is not
  named; `ExportClip`, `ExportSequence` and `ExportSong` are the candidates.
- `Scripting::ExportSettings` is a registered type. Its fields and a constructor are not readable as text, and the
  community notes never mention it. A call without that argument therefore most likely hands the native function an
  empty reference, which is the crash of run 1; a wrong value would probably crash too. Calls with guessed arguments are
  not tried.
- The program has native exporters behind it: `ClipExporter::ExportMIDIClip(Project, Track*, unsigned int, Settings)` (a
  MIDI clip export exists), `ExportAudioClip`, `ExportAllClips`, `ExportALSProject` and
  `MixdownGenerator::ExportSong(MixdownProperties, …)` (audio mixdown). The Lua names probably wrap these.
- Next read-only step: from a script, list the global names and the keys of `mpc` and of `mpc.exporter`, and look for a
  constructor or a table of the export settings (`ExportSettings`, `mpc.ExportSettings`, the metatable of
  `mpc.exporter`). That only reads names, as stage 1 did.

### API dump (2026-12-11, script `tools/dump`, nothing called, no project needed)

- Globals of the Lua state: `GetScript`, `JSON`, `console`, `debug`, `package`, the usual libraries, `juce_string`,
  `property_bool/double/float/int/string`, `constproperty_bool/double/float/int/string` (the property classes behind
  values such as `CurrentPopup`), and one table per loaded script (`probe` here, the Akai scripts as well). No global
  `ExportSettings`, `Scripting` or constructor for it.
- `mpc` has: `clipMatrix`, `clipMatrixAperture`, `commandManager`, `controlSurface`, `currentSequence`, `engine`,
  `engineMode`, `exporter`, `features`, `filesystem`, `force`, `masterClipMatrix`, `modeMenu`, `project`, `samples`,
  `sequencer`, `song`, `stepSequencerControl`, `tracks`, `tui`, `ui`, and `Help`, `IsDesktop`, `IsStandalone`.
- `mpc.exporter` is a plain table with `ExportClip`, `ExportSequence`, `ExportSong`, `Help` and no metatable; so no
  hidden constructor or settings table hangs off it. `mpc.filesystem` has only `Help`. `mpc.engine` has
  `SetUserSetting`, `GetHardwareProduct`, `GetProduct`, `SyncThreads`, `Quit`, `Version`.
- Conclusion: the Lua side shows no way to create an `ExportSettings` object. How the export functions are meant to be
  called (a table as the settings argument, or only from native code) can only be read from the program itself.

### What the community controller scripts actually use (2026-12-11, read-only survey of `../refs/mpc-controllers/examples`)

None of the five example scripts (LaunchpadProMK3, LaunchpadMiniMK3, LaunchControlXL3, MOVE, force-link) calls
`mpc.exporter`, `mpc.project.Save`, `mpc.filesystem`, `mpc.samples` or `mpc.song`. `mpc.exporter` and `mpc.filesystem`
are "presence only" everywhere, including in the official `api-reference.md`: listed by name, never called on a device
by anyone found. `mpc.samples` (`AddSample`, `GetSampleMetadata`, `GetSampleNames`, `RemoveAll`, `RemoveSample`) is
documented but equally untouched; it could read sample names, not notes, and is out of scope here.

The one save path actually wired up is `controlSurface.save` → `pressSurfaceButton("save")` (`LaunchpadProMK3.lua:2961`,
bound in a mode-specific key table), confirming D1's choice. Before it runs, the script's own guard `H.requireProject`
(`LaunchControlXL3.lua:505-512`) checks not only `CurrentPopup` but also that a project is actually loaded
(`currentSequence`, `tracks.currentTrack`, or a BPM read back); our stage 2 guard (D5 c) checks only the popup. This
matters: stage 2 run 1 crashed with **no popup and a project open**, so a popup/project guard would not have prevented
it — the cause sits elsewhere (the missing `ExportSettings` argument, now handed to
[027](../027-exporter-binary-analysis/requirements.md)), not in the state the community's guard protects against.

A second documented tool exists to close a popup actively rather than only wait for it:
`mpc.ui.popups.CloseCurrentPopup` (`api-reference.md:275`, `[dv]`), used by the community only for a popup their own
script opened (`LaunchpadProMK3.lua:1775-1790`, with a two-second timing comment on dialogs opening asynchronously a
beat after the triggering action). Closing a dialog the probe did not open is out of scope here (D1 non-goals).

### Stage 2, run 2: `mpc.project.Save()` without arguments (2026-12-11)

Script `tools/stage2` with `CALL = { "project", "Save" }`, project copy open, a sequence and a clip selected,
`CurrentPopup.value` was `No Popup` right before the call (it had shown `Progress` at app start, gone by the time the
timer reached 70 s).

| What         | Result                                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------------------- |
| the call     | returned `boolean(false)`, no crash, no error from `pcall`                                                 |
| project copy | `.xpj` unchanged (same SHA-256, size and date as before the run), 81 files in the project folder as before |
| other files  | none new or changed on the SSD or the internal drive since the call                                        |
| app          | stayed active the whole time, no restart, no popup after the call                                          |

So `mpc.project.Save()` with no arguments does not crash and does not write; it returns `false`. The help text in the
program (see "Help texts" below) says that `Save` writes to a target location, so the missing argument is most likely a
path.

### Stage 2, run 3: `mpc.controlSurface.save.Press()` (2026-12-11, reading corrected 2026-12-12)

Script `tools/stage2` with `CALL = { "controlSurface", "save", "Press" }`, project copy open, `CurrentPopup.value` was
`No Popup` right before the call.

| What         | Result                                                                                                      |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| the call     | returned no value, no crash, no error from `pcall`                                                          |
| screen       | the same save dialog opened as with the real Save button (user); saving needs a confirmation there          |
| popup value  | still `No Popup` in the same tick as the call: the dialog opens later; its `CurrentPopup` name is not known |
| project copy | unchanged shortly after the call; written after the user confirmed the dialog (22:03, new SHA-256)          |

So a script can press Save, but the press only opens the dialog, and confirming it writes over the open project. Not
tried: confirming from a script (`mpc.ui.popups.PushButton` exists by name).

### Correction: the check for changed files

The checks of runs 1 to 3 used `find -newermt`, which the BusyBox on the MPC does not have; the error message was
suppressed, so "none new or changed" was not proven at the time. Repeated on 2026-12-12 with `touch -d` and
`find -newer`: after the copy was made, the runs left no file besides the project copy of run 3. The other changed files
date from the user saving another project hours later.

### Help texts in the program file (2026-12-12, read-only, paraphrased)

Next to the function names the program holds the help texts that `Help()` does not print. They answer most of what
"Read-only search for the parameters" left open and replace its guesses:

- `ExportSequence(path, sequenceIndex, exportSettings)` and `ExportSong(path, songIndex, exportSettings)`; `ExportClip`
  takes a path, a track name, a clip index and the settings, and throws if the track name is unknown. The order for
  `ExportClip` is not stated.
- The exporter exports **audio**, not MIDI. Relative paths start at the script's folder.
- The settings are described as key-value pairs, and this firmware is said to ignore them and to use its defaults (16
  bit, a sample rate printed as "4.1khz", tail length 0). A Lua table is not accepted all the same, see run 4.
- `mpc.project.Save` saves the project and its resources **to a target location**. If that works with a path, it is the
  save-as this spec looks for: the current state in a second place, without writing over the project. Open: whether the
  MPC then treats the new place as the open project.

### Stage 2, run 4: `mpc.exporter.ExportSong("probe-song.wav", 0, {})` (2026-12-12)

Script `tools/stage2`. It logs the arguments and then watches `CurrentPopup` for two minutes, so a dialog that opens
late is seen. Needs a project copy with something in the first song.

First try (2026-12-12): no call. At the fixed time the MPC menu was open, and `CurrentPopup` reports it as
`Mode Select`, so the guard skipped the call. The script now waits until no popup was open for ten seconds and gives up
after ten minutes; mock-tested for both.

Second try: the call was made with `No Popup` and the project copy open.

| What         | Result                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| the call     | the app **crashed with SEGV** within a second; no dialog, no return value                              |
| cause        | the third argument: the code takes it as a native object (userdata) and reads from it without a check  |
| evidence     | crash report: the path had arrived as text, the pointer for argument 3 was null                        |
| run 1        | both crashes of `ExportSequence()` are at the same address (`MPC+0x300fb38`), so the cause is the same |
| project copy | unchanged (same SHA-256)                                                                               |
| other files  | no audio file; only the app's own state and crash files                                                |
| removal      | folder deleted, app restarted, no further `[probe2]` line                                              |

No way to create such an object from Lua is known (API dump). Passing some other userdata might work, since the settings
are said to be ignored, but that is a guess with a crash risk and gives audio only, so it is not tried here.

### Arguments from the registration code (2026-12-12, spec 028)

`project.Save(filepath)`, `project.Load(filepath)`, `ExportClip(path, trackName, clipIndex, exportSettings)`. So the
next run here is `project.Save` with a path on a project copy, with the question whether the MPC then works on in the
new file.

### Crash reports on the device

After a crash the app leaves a minidump in `/data/sentry/.sentry-db/pending/`. Its exception record and registers name
the address of the crash, which can be looked up in `/usr/bin/MPC`. That settled run 4 without a further try. The
reports contain memory of the app and stay local. The journal does not survive a reboot of the MPC, so its lines are
copied right after a run.

### Stage 2, run 5: `mpc.project.Save(filepath)` (2026-12-12)

Script `tools/save`, steps for the user in `manual-test.md`, both on the research branch. The path was
`/nvme/MPC Documents/Projects/probe-save.xpj`; the open project was a copy on the SSD, 81 samples, 30 MB. Before the
first call the user had renamed a track and changed the tempo without saving.

Deviation from D5 (e): one script made several calls. Each waited for a tempo that the user set, so nothing could repeat
after a restart.

| Question                          | Result                                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Does it write a second file?      | yes: returned `true` after 1.3 s; `probe-save.xpj` and `probe-save_[ProjectData]/` with all 81 samples                    |
| Does it hold the unsaved state?   | yes: new tempo and track name are in it                                                                                   |
| Is the open project left alone?   | yes: same SHA-256 before and after                                                                                        |
| Where does the MPC go on working? | in the original: its name stays at the top, the Save button suggests it and writes to it, `probe-save.xpj` is not touched |
| Is it the same as a normal save?  | yes: after the user pressed Save without another change, both `.xpj` files were identical byte for byte                   |
| The same path again?              | overwrites without asking, `true` after 1.2 s; the samples are not written again (their dates stay)                       |
| Are the samples exact copies?     | no: nearly every audio value differs by one step of its resolution (24 bit, two files 16 bit); same length, not audible   |
| A dialog?                         | none seen in `CurrentPopup`, read once a second                                                                           |

Not tried: during playback or recording (the user ruled it out: saving is heavy work), a project that was never saved, a
large project, what it does to the undo history.

### Stage 2: summary

| Call                               | Crash?                  | Wrote anything?         | Note                                                |
| ---------------------------------- | ----------------------- | ----------------------- | --------------------------------------------------- |
| `project.Save(filepath)`           | no                      | yes, a second file      | the current state, the open project stays as it is  |
| `project.Save()`                   | no                      | no (returned `false`)   | target path missing                                 |
| `controlSurface.save.Press()`      | no                      | only after confirmation | opens the save dialog; writes over the open project |
| `exporter.ExportSequence()`        | yes, SEGV, reproducible | no                      | settings argument missing (must be userdata)        |
| `exporter.ExportSong(path, 0, {})` | yes, SEGV               | no                      | a table is not accepted as settings                 |

`ExportClip` was not called: it needs the same settings object.

### Recommendation for 007 to 009 (D9)

**"Live without saving" works by way of a second file:** the script saves to a fixed path of its own, the laptop reads
that file over SSH with the parser that exists. No MIDI export and no native code is needed.

What it adds is smaller than it sounds, because the tool already reads the AutoSave when that is newer: "now" instead of
"at most five minutes ago" (AutoSave every five minutes). A project that was never saved has no AutoSave at all (002);
there it would add the most, and there it still has to be tried.

- **007 comes next** and gets its first command from here: "save a copy, tell me when it is done". Rules for it:
  - only when the assistant needs the state, never on a schedule;
  - not while the MPC plays or records (`mpc.sequencer.Playing`, `RecordState`), and not while a dialog is open;
  - always the same path, so that only one copy exists and the samples are copied once per project;
  - the copy is for reading only, not for working on, because its samples are not exact.
  - To settle there: where the copy lives so that it does not get in the way among the projects, and what happens when
    another project is saved to the same path (do old samples stay?).
- **008** reads the state before and after writing through the same copy. Writing itself goes through `CreateNoteEvent`
  (028).
- **009** loses its part "read the song without saving", which moves to 007. What remains is live status: selected track,
  playing clips, transport.
- **029** (native code that reads notes from the running app) is not needed for this.
