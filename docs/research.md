# Research: state-aware MPC interface (MCP/CLI)

As of 2026-11-28. Sources are cloned under `../../refs/` (outside this repo).

## Goal

Talk to an AI assistant about the current song while working on the MPC Live. The assistant needs context for that:
tracks, clips, tempo, Q-Links and ideally the notes.

## The four repos and what they contribute

| Repo                                      | Content                                                                                                                | Use for this project                                                                                                    |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `inmusic-software/az0x-open-source`       | GPL sources of the MPC's Linux environment (Yocto/poky, branches `mpc-g1/3.10`, `mpc-g2/3.10`)                         | Toolchain/glibc version for native binaries on the device. No MPC app code.                                             |
| `inmusic-software/mpc-remote-screen`      | Only README + changelog of the viewer (screen + audio over the network, remote control). No protocol docs in the repo. | Screenshots as visual context; protocol undocumented.                                                                   |
| `inmusic-software/mpc-plugin-builder-sdk` | Official VST2 plugin SDK (C++, cross-build armv7/aarch64), `tools/mpc_remote.py` (SSH in developer mode)               | Plugins see the transport (tempo, position, bar, loop). `mpc_remote.py` shows SSH as root via developer mode (3.10.1+). |
| `open-mpc/mpc-controllers`                | Reverse-engineered docs of the **Lua controller script API** (MPC 3.10), findings, example scripts                     | **The core**: state-aware access to the running project.                                                                |

## What the Lua script API (3.10.1.x) can provide

- Tracks (128 slots): name, type, colour, mute/solo/rec arm, volume/dB, pan, sends, input/output port/channel, transpose.
- Clip matrix up to 16x16: clip name, colour, state (empty/playing/recording …), scenes. **Listenable**, so push instead of polling.
- Transport: `GetBPM`, `IsPlaying`, `IsRecording`, `PlayheadPosition`, loop, metronome, quantiser (swing, strength, division).
- Q-Links: `TargetName` + `ValueString` (which knob controls what, which value).
- Current track + instrument incl. plugin preset name; `engineMode` (current view).
- Writing: create/change notes (`CreateNoteEvent`, `SetNote`, …) in the **selected** clip, create clips/tracks, transport, undo.
- `mpc.exporter.ExportClip/ExportSequence/ExportSong` and `project.Save` → files that can be read over SSH afterwards.

## Hard limits

- **Notes cannot be read directly** (events: only create/edit/delete, no iteration; `GetState` not reachable from Lua).
  Ways around: export as MIDI/project file + read over SSH, or a native library reads MPC memory (offsets per firmware, risky).
- Scripts on hardware needed `checksum = sha256(lua || salt)` up to MPC 3.10 (the salt read from one's own firmware); from 3.11 an unsigned script loads with "Unverified Controller Scripts" on (spec 037).
- `io`/`os` are nil, but `package.loadlib` loads native .so files → a socket/server inside the MPC process is possible (crash = MPC crash).
- Each native function call costs ~2.9 ms; property reads are free → listeners/properties instead of function calls.
- Plugin name not reachable; pad perform scale/root not visible.
- Verified on Live III (Gen2, aarch64), 3.10.0.49 / 3.10.1.8 / 3.10.1.12. Live II (Gen1, armv7) partly untested.

## Possible data channels to the outside

1. **Lua script → MIDI SysEx** to an output port (USB MIDI to the computer). No native code, safe, but slow/awkward.
2. **Lua script + `package.loadlib` library** opens a TCP/Unix socket or writes state as JSON; a daemon (via `systemd-run`) serves it.
3. **SSH (developer mode)**: read project files/exports, logs (`journalctl`), deploy files. Good for snapshot context.
4. **Remote screen**: screenshot as image context (protocol undocumented; viewer app manual).
5. **VST plugin as a sensor** on a track: transport + incoming MIDI notes of the track (only instrument plugins receive MIDI).

## Open questions (as of the research)

- Which device exactly (Live II = Gen1/32-bit vs. Live III = Gen2/64-bit) and which firmware?
- Developer mode/SSH active? Network (Wi-Fi/Ethernet/USB)?
- Read only (context) or also write (assistant creates notes/clips)?
- Willingness to run native code on the device? (The checksum salt is no question any more since MPC 3.11, spec 037.)

## Update 2026-11-28: decisions and new findings

### Decision v1

The project is saved on the MPC → `.xpj` over SSH (developer mode) → parse → context for the assistant (MCP/CLI).
Live access (Lua, plugins) comes later (ADR 0001).

### The project format is openly readable (OS 3.x)

- `.xpj` = gzip → 5 header text lines (`ACVS`, firmware, object type, `json`, platform) → one JSON document (`["data"]`).
- Contains tracks, programs (drum/keygroup/plugin/audio), sequences, songs, mixer, automation.
- Sequence: `bpm`, `lengthBars`, time signature, loop, `trackClipMaps[row][col]` (clip matrix) with event lists.
- Note event: `time` (960 PPQ), `type: 3`, `note`, `velocity` (0–1), `length`, `probability`, `ratchet`, modifiers.
- Samples as WAV in `NAME_[ProjectData]/`.
- Sources: `../../refs/MPC-project-file-definitions` (kurtjcu, docs, 3.7+, 18-file corpus, partly UNCONFIRMED),
  `jferments/mpfree` docs/dev/design/mpc-import.md, `Ivel10Go/padporter` (xpj → MIDI), `WorldLinkStudio/mpcsample` (codec, float quirk).

### Rejected / deferred paths

- A controller script receives **no** sequencer MIDI, only MIDI from its own input port (`input=`).
- Master insert plugin: effects receive no MIDI → later for live mix analysis. Mixdown analysis is better done via bounce + analysis on the computer.
- Instrument plugin as a note sniffer: replaces the track instrument; internal MIDI routing not possible according to a hands-on test.
- `mpc.exporter.*`: not called or documented anywhere, needs a test on the device. No longer critical since `.xpj` is readable.
- Hermes/JSUI `dataModelGetStateJSON` (mpc-vst-plugins `docs/MPC_MODES.md`): dead in 3.10.1, not usable.

### Stages

- v2: a Lua script exports on request, no more saving by hand (signing was needed up to MPC 3.10, not any more since 3.11, spec 037).
  - **Preferred: `mpc.exporter.ExportSequence` / `ExportClip`** into a temp folder. The saved project is not overwritten;
    the export is targeted (only the current sequence or clip).
  - Fallback: `mpc.project.Save` → then read the `.xpj` as in v1. Overwrites the saved project state, though.
  - Open (probe script on the device): parameters of ExportSequence/ExportClip/ExportSong/Save (via `pcall` + sol2 error texts),
    output format (MIDI? audio?), target path, whether a dialog opens (check `engineMode.CurrentPopup` first, COMMUNITY C6).
  - Testable first in the MPC desktop software? No signature check there (FINDINGS 5); whether device scripts load is unconfirmed.
- v3: live state via Lua (current track, playing clips, Q-Links).
- v4: mixdown analysis (bounce or master plugin).

## Update 2026-11-28 (device): MPC Live III reachable over SSH

- Firmware **3.10.1.12** (release), kernel 6.18 PREEMPT_RT aarch64, hostname `mpc-live-iii`, Yocto "scarthgap", BusyBox userland.
- SSH: `root@<MPC-IP>`, no password, developer mode. **Not on the guest Wi-Fi** (router client isolation → "No route to host").
- Storage: `/nvme` (internal SSD, `MPC Documents`, no own projects there), **`/media/<drive>`** (external SSD) with
  `Projects/` = own projects, `/synths` (plugin content), `/` read-only (dm-verity).
- `.xpj` confirmed: gzip (≈200 KB → ≈12 MB JSON), header `ACVS`, `3.10.1.12`, `SerialisableProjectData`, `json`, `Linux`.
  Top-level keys include `tracks` (list), `sequences`, `songs`, `mixer`, `masterTempo`, `currentSequence`, `currentTrackIndex`, `engineMode`.
  Berlin-35: 8-bar sequence, ~3500 note events.
- **AutoSave:** the MPC writes `NAME_[AutoSave]/NAME.xpj` next to the project (e.g. Berlin-34 AutoSave 2026-11-28 13:11,
  original 2026-11-27). If that happens regularly, v1 gets a near-live state without saving by hand.
