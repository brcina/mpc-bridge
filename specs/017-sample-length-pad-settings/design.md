# 017 Design

How [requirements.md](requirements.md) is built. **Status:** approved 2026-12-11

Built after 016: it uses 016's `pads.ts` (`padTitle`, `PadFocus`) and renders under 016's drum entry.

## Overview

```
source.ts: resolve .xpj ──▶ samples dir <xpj dir>/<name>_[ProjectData]
   │                               │
   │   device: on transfer, one more SSH call reads every WAV header (dd) ─▶ cache file next to the copy
   │   local:  headers read from disk, kept by path + size + mtime
   ▼                               ▼
parse.ts: pads with settings and layers ── SampleFiles (sync lookup: sampleFile → WavInfo | missing)
   │
   ▼
render.ts: drum entry ─▶ sound.ts: which pads, length, sounds into, past the end ─▶ block "Pad sound"
```

All file and SSH work happens while loading, so the views stay synchronous (`views.ts` unchanged in shape). The tool
call costs no extra SSH call while the project file is unchanged (004/D4): the headers are read only together with a
transfer of the `.xpj`, or when their cache is missing.

## Fact found while designing

`sliceInfo.End` is the index of the last frame, not the frame count: Berlin-34 keys loop `End` 687760, WAV 687761
frames; kick `End` 7326, WAV 7327 frames (read on the device 2026-12-11). Length in frames = `End` − `Start` + 1.
Written back into the requirements' facts and the B02 criterion (2026-12-11).

## WAV headers (`src/wav.ts`, new)

```ts
export interface WavInfo {
  rate: number;
  /** From the `data` chunk size; undefined when the chunk is not in the bytes read. */
  frames?: number;
}
export function parseWavHeader(bytes: Uint8Array): WavInfo | undefined;
```

Reads RIFF/WAVE chunks in order from the first 4096 bytes: `fmt ` gives rate and block align (format 1 PCM, 3 float,
0xFFFE extensible; others → `undefined`), `data` gives frames = size / block align. Chunks between (`atem`, `smpl`,
`meta` in MPC files, at most ~700 bytes before `data`) are skipped. No `fmt ` → `undefined` (not readable).

## Sample files (`src/samples.ts`, new)

```ts
export type SampleFile = WavInfo | "missing" | "unreadable";
export interface SampleFiles {
  /** By the layer's `sampleFile`; exact name first, then case ignored. */
  get(file: string): SampleFile;
  /** Set when no file can be looked up at all; said once in the result (D4). */
  unavailable?: string;
}
export function localSampleFiles(xpjPath: string, name: string): SampleFiles;
export function cachedSampleFiles(cache: SampleCache | undefined, reason?: string): SampleFiles;
```

- **Samples dir**: `dirname(xpj)/<name>_[ProjectData]/`, for a saved project and for an AutoSave alike (an AutoSave
  folder has its own `_[ProjectData]`, seen on the device).
- **Local file** (`localSampleFiles`): reads the first 4096 bytes of each file asked for; results kept in a module map
  by path, size and mtime. No folder → `unavailable`:
  `Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.` This also covers a project copied
  with `fetch`, which copies only the `.xpj`.
- **Device** (`cachedSampleFiles`): the cache file `<copy>.samples.json` next to the local copy in `cacheDir`:

  ```ts
  interface SampleCache {
    /** The .xpj this was read for. */
    xpj: { mtime: number; size: number };
    files: Record<string, WavInfo | "unreadable">;
  }
  ```

  A name not in `files` is `missing`.

## Reading on the device (`src/device.ts`, `src/source.ts`)

```ts
export function sampleHeadersScript(dir: string): string;
export async function readSampleHeaders(run: SshRunner, config: Config, dir: string): Promise<SampleCache["files"]>;
```

The script runs in one SSH call (`sh -s`, as discovery). For every `*.wav` / `*.WAV` in the dir it prints
`WAV\t<size>\t<name>\n` and then exactly `min(size, 4096)` raw bytes from
`dd if=<file> bs=4096 count=1 2>/dev/null` (BusyBox on the MPC has no `head -c`, no `base64`; `dd` is there, checked
2026-12-11). Node splits the stream by these lengths and runs `parseWavHeader` on each. Berlin-34: 80 files, about
320 KB, only when the project was saved.

`resolveSource` gains in its result:

```ts
samples: { kind: "local"; xpjPath: string } | { kind: "device"; cacheFile: string; dir: string; xpj: { mtime: number; size: number } };
```

`loadCurrentProject` / the CLI load then build `SampleFiles`:

- device, cache file present with the same `xpj` mtime and size → use it, no SSH call;
- otherwise `readSampleHeaders` and write the cache (same temp-and-rename as `saveCopy`). This happens right after a
  transfer, and once more if the cache is missing (first run after the update, or a failed read before);
- the read fails (SSH error, timeout) → `cachedSampleFiles(undefined, "Sample lengths unknown: the sample files could
not be read from the MPC.")`; no cache written, so the next call tries again. The song result is still shown: the
  sample read never fails a tool call.

`Project` gains `sampleFiles: SampleFiles` (set after parsing; `parseProject` alone gives one where every file is
`missing` and `unavailable` is unset, for tests that do not care).

## Pads in the model (`src/raw.ts`, `src/model.ts`, `src/parse.ts`)

`RawInstrument` and its layers gain the fields listed in the requirements' facts. `Pad` gains:

```ts
interface Pad {
  // … as today (index, label, note, sampleNames)
  triggerMode: number; // 0 one shot, 1 note off, 2 note on, 3 toggle; other values kept as read
  monophonic: boolean;
  polyphony: number;
  muteGroup: number; // 0 = off
  muteTargets: number[]; // pad indexes (value − 1), zeros dropped
  simultTargets: number[]; // same
  warp: boolean;
  bpmSync: boolean; // bpmLock
  tempo: number; // pad BPM
  tuned: boolean; // pad coarseTune or fineTune not 0
  layers: Layer[]; // active layers with a sample, in order
}
interface Layer {
  sampleName: string;
  sampleFile?: string;
  sliceIndex: number;
  start: number; // sliceInfo.Start
  end: number; // sliceInfo.End (last frame), 0 = to the end
  sampleTrim: boolean; // sampleStart or sampleEnd not 0 (never seen)
  loopMode: number; // sliceInfo.LoopMode, 0 = off
  loopRepeats: number; // sliceInfo.NumLoopRepeats, 0 = endless
  tuned: boolean; // layer coarseTune, fineTune or pitch not 0
}
```

`muteTargets` and `simultPlayTargets` are read as `{ value0 … value3 }`; a target index above the kit's instruments
is kept and shown by its label.

**Sample metadata** (D7): `Track.samples` is built from the program's `samples[]`; for every layer sample name not
found there, the entry of the same name in the project's `data.samples` is added. The overview's "key in sample
metadata" line therefore also counts kits that keep their metadata only in the project list (Bible B02); the key
estimate is unchanged (D6).

## Length and sound (`src/sound.ts`, new)

Pure functions over the model; no I/O.

```ts
interface Length {
  /** Pulses at the sequence tempo, per layer; undefined = unknown. */
  pulses?: { min: number; max: number };
  seconds?: { min: number; max: number };
  /** Why unknown, or a note on a known length: "sample file not found", "stretch", "slice 3", "tuned, length not adjusted" … */
  notes: string[];
}
export function padLength(pad: Pad, files: SampleFiles, bpm: number): Length;
```

Per layer (D3, D9, D11):

| Case                          | Result                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------- |
| `sliceIndex` < 128            | unknown, `slice N` (N = index + 1)                                               |
| `sliceIndex` above 129        | unknown, `slice setting N unknown`                                               |
| `sampleTrim`                  | unknown, `sample start/end unknown`                                              |
| file `missing` / `unreadable` | unknown, `sample file not found`                                                 |
| `end` 0 and no `frames`       | unknown, `sample file not found`                                                 |
| otherwise                     | frames = `end` > 0 ? `end` − `start` + 1 : `frames` − `start`; s = frames / rate |
| warp, BPM Sync                | beats = s × pad tempo / 60; seconds at the sequence = beats × 60 / bpm           |
| warp, no BPM Sync             | unknown, `stretch`                                                               |
| warp, BPM Sync, pad tempo ≤ 0 | unknown, `pad tempo 0`                                                           |
| no warp                       | beats = s × bpm / 60                                                             |
| layer or pad `tuned`, no warp | known as above, note `tuned, length not adjusted`                                |

Pulses = beats × PPQ. One unknown layer makes the pad's length unknown (its note is shown); `min`/`max` over the
layers otherwise. Shown as a range when `max > 1.1 × min` (D3).

```ts
interface Hit {
  pad: Pad;
  time: number;
  end: number | "unknown";
}
export function hits(pad: Pad, notes: readonly Note[], length: Length): Hit[];
```

Per note on the pad (notes in time order, all audible notes of the clip, not only the shown range), D5:

| Trigger mode | Loop (`loopMode` ≠ 0 and Slice Pad) | End                                              |
| ------------ | ----------------------------------- | ------------------------------------------------ |
| one shot (0) | ignored                             | time + length                                    |
| note on (2)  | no                                  | time + min(note length, length)                  |
| note on (2)  | yes                                 | time + note length                               |
| note off (1) | no                                  | starts at time + note length, ends + length      |
| note off (1) | yes                                 | unknown (`loops after note end, length unknown`) |
| toggle (3)   | any                                 | unknown (`sounds into: unknown (toggle)`)        |
| other        | –                                   | unknown (`trigger mode N unknown`)               |

Mono: the end is cut at the next note on the same pad (also a hit of unknown end is then over at the next note). Poly: no cut. Length unknown → end unknown. Layers: `max` is
used for the end, and the line says `may sound into` when `max > 1.1 × min`.

```ts
interface Window {
  start: number;
  end: number;
  timelineEnd: number;
  ts: TimeSignature;
}
export function soundLine(pad: Pad, track: Track, hits: Hit[], length: Length, w: Window, files: SampleFiles): string;
```

- **Sounds into**: the latest hit with `time < w.start` and `end > w.start` → `from bar 5, sounds into bar 8` (bars of
  the hit start and of `w.start`; `bars 8–9` when the end is inside the window past its first bar).
- **Past the end**: the largest `end − timelineEnd` over hits that start before `w.end` → `runs N bars past the end`
  (N = ceil(pulses / pulses per bar)). `timelineEnd`: the sequence length in `get_sequence`; the clip's play range
  end (`playRange`, loop end for a looped clip) in `get_material`.
- **Note lengths** for note on: min and max of the shown notes on the pad, as note values (`notes 1/16–1/4 long`),
  with the same note value names the grid uses.
- Then, each only when set and in this order (as built: the tuned note follows the length; for note on `notes … long`
  and for note off `starts at note end` follow the trigger mode name; the toggle text takes the timing slot):
  `warp 134 BPM`, trigger mode name, `loops` / `loops 4×`, `mono` /
  `poly` / `poly 4`, `mute group 1 with A03 Hat, A04 Hat 2`, `cuts …`, `cut by …`, `also plays … (not counted)`,
  `played by …`, `sample key D# Natural Minor, sample tempo 134` (key and tempo of the first layer's sample; `C Major`,
  empty key, tempo 0 and 20 left out).
- Pad names with 016's `padTitle`; `cut by` and `played by` look through all pads of the kit.

Parts joined by `·`, starting with `padTitle(pad)`.

## Output (`src/render.ts`)

In `renderEntry`, for `kind === "drum"` only, after the grid (or after 016's pad lines when there is no grid):

```
Pad sound:
<one line per pad>
```

**Which pads** (D2): with 016's focus, the selected pads; without, every pad with a shown note plus every pad with a
hit sounding into the window. Pad order.

**Entries without notes in the range** (D2): `renderSequence` and `renderMaterial` compute the block before deciding
whether an entry is silent. An entry with no notes but a non-empty block is rendered with its header and the block,
not added to `No notes in this range: …`. With focus 016 already renders every entry.

**Unavailable sample files**: when `p.sampleFiles.unavailable` is set and at least one block is shown, the message
goes once under the title line.

**Material** (D3 past the end): the window is the clip window 016 shows (`clipBars`, cut by `bars`); hits are taken in
clip time over the clip's played notes; a looped clip is not unrolled: a sound past the loop end is reported as past
the end.

## Tools (`src/mcp.ts`)

`get_sequence` and `get_material` descriptions gain (D7, D10):

`Drum kits end with "Pad sound": how long each pad sounds (sample length, without envelope), what cuts it, and the key
and tempo stored with the sample. The sample key is detected by the MPC and unreliable for percussion one-shots.`

## Clarifications from the spec check (2026-12-11)

**Length**

- `sliceIndex` 128 (Slice "All"): the whole sample, frames = `End` + 1 (`End` 0 → the WAV's frames); `Start` is not
  used. 129 (Slice "Pad"): `End` − `Start` + 1 (`End` 0 → frames − `Start`). "Slice Pad" in the loop rule means 129.
- The sample rate is used, not printed.
- **Number formats**: seconds with two decimals below 1 s (`0.17 s`), one from 1 s (`14.3 s`). From one beat on also
  bars and beats, rounded to whole beats: `3 beats`, `1 bar 2 beats`, `8 bars` (singular `1 bar`, `1 beat`), then the
  seconds in brackets. Tempos rounded to whole BPM (`134`, `154`). `runs 1 bar past the end`, `sounds into bars 8–9`.
- Warp with a pad tempo of 20 (the default) is computed as given; that is what the device does.

**Wording of unknowns** (one pattern):

| Case                                                    | Text                                     |
| ------------------------------------------------------- | ---------------------------------------- |
| warp without BPM Sync                                   | `length unknown (stretch)`               |
| warp with BPM Sync, pad tempo 0 or less                 | `length unknown (pad tempo 0)`           |
| chop slice                                              | `length unknown (slice 3)`               |
| `sliceIndex` above 129                                  | `length unknown (slice setting 131)`     |
| `sampleStart`/`sampleEnd` not 0                         | `length unknown (sample start/end)`      |
| file missing or not readable, or `End` 0 without frames | `length unknown (sample file not found)` |
| tune, warp off (length known)                           | `tuned, length not adjusted`             |
| trigger mode not 0–3                                    | `trigger mode 5 unknown`                 |
| note off with loop                                      | `loops after note end, length unknown`   |
| toggle                                                  | `sounds into: unknown (toggle)`          |

**Line parts**

- `loops` / `loops 4×` when `loopMode` ≠ 0, Slice Pad (129) and trigger mode note on or toggle. Note off with loop shows
  only its unknown text; one shot with a loop shows nothing about the loop (it plays once).
- `mono` when `monophonic` is true, whatever `polyphony` says; otherwise `poly` for polyphony 0, `poly N` for N ≥ 1.
- `warp 134 BPM` whenever warp is on; `warp 134 BPM, no BPM Sync` when BPM Sync is off.
- `from bar N` only for a hit that starts before the window.
- Sample key and tempo: of the first layer's sample. Names are trimmed on both sides of every lookup (`Track.samples`
  and layers); `Pad.sampleNames` stays for `pads.ts`, `Pad.layers` is new; `sampleFile` is trimmed.

**Time and units**

- `Hit` gets `start` (sound start: note time, or note time + note length for note off) and `end`.
- All times in pulses on the timeline the grid uses: in `get_sequence` sequence pulses (the note time already is on the
  sequence timeline, the clip start is not added again), in `get_material` clip pulses (note time); the window from `clipBars` is turned into pulses as `(bar − 1) × pulses per
bar`.
- `timelineEnd`: the sequence length (`lengthPulses`), whether its loop is on or not; for material the clip's play
  range end (loop end when looped).
- Tempo: in `get_sequence` the shown sequence's; in `get_material` the selected sequence's (`resolveSequence(p)`), as
  `renderMaterial` uses today.

**Render plumbing**

- `renderEntry` gets the `Entry` (with its clip) and the project; the block uses all audible notes of the clip and
  `p.sampleFiles`. `soundLine` takes no `files` parameter (the `Length` carries the result).
- The block is printed after whatever the entry prints (grid, 016's pad lines, a same-notes line), except in the
  header-only loop case (016: window past the loop end).
- With `pads`, only the selected pads get lines (016 shows only them).
- The `unavailable` message goes once directly under the `## Sequence …` / `## Scene …` title line.

**Loading**

- Local files: all `sampleFile`s of the project's layers are read at load time; `get()` only looks up. No reads while
  rendering.
- Samples dir name: the project name of the source (`ResolvedSource.name`), i.e. for a local file the file name without
  `.xpj`; for an AutoSave on the MPC the folder `<name>_[ProjectData]` inside the AutoSave folder, next to its `.xpj`.
  The fixture `Berlin-34-autosave.xpj` has no folder next to it → `unavailable`.
- The header script ends with a line `END`. `parseSampleHeaders` throws when a header line does not parse or `END` is
  missing; then nothing is cached, the next call reads again and this call is `unavailable` (could not be read). Only a
  short body of the last file, with `END` present, is `unreadable`.
- No folder on the MPC: the script prints `NODIR`; `unavailable` is
  `Sample lengths unknown: no folder "Berlin-34_[ProjectData]" on the MPC.`
- New async `loadSampleFiles(source, deps): Promise<SampleFiles>` in `samples.ts`, called by `loadCurrentProject` and
  by the CLI after `resolveSource` (the CLI's load becomes async). `loadSourceProject` stays synchronous.
- The project memo in `current.ts` keeps the parsed project only; `SampleFiles` is built on every call from the cache
  file (cheap), so a failed read is retried on the next call (cache file missing → read again).
- `fetch` copies the `.xpj` only and reads no headers; rendering that copy later as a local file gives the
  `unavailable` line, as D4 asks.
- The device cache is keyed by the `.xpj`'s mtime and size only; a WAV replaced without saving the project is not seen
  (accepted: the MPC writes samples when it saves).
- `data` past the first 4096 bytes and `End` 0: `length unknown (sample file not found)`.

**Other**

- Tool descriptions: "Drum kits get a block "Pad sound" under their grid: …" (not "end with").
- The overview's "key in sample metadata" line may grow from the metadata fallback (D7); intended.
- Tests: `sound.test.ts` uses synthetic pads and notes; render tests use the Berlin-34 fixture with the made-up
  `SampleFiles` named under Testing.

**Decisions from the build review (2026-12-11)**

- A pad with a hit that starts before the window and has an unknown end (toggle, any `length unknown (...)`, note off
  with loop, unknown trigger mode) gets a line even without a note in the window, unless a mono cut (next note on the
  pad) or a mute group / `cuts` note of another pad has ended it before the window. Text: `from bar N, sounds into:
unknown`; toggle: `from bar N, sounds into: unknown (toggle)`. The kit is then not "No notes in this range" and the
  `unavailable` line shows.
- Ranges: when the shortest and longest format the same after rounding, one value (`1 beat (0.51–0.68 s)`). When the
  shortest is below one beat and the longest at least one: `up to 2 beats (0.45–0.97 s)`; never `0 beats`.
- Poly "sounds into": the hit with the largest end among the sounding hits counts; `from bar N` is that hit's start.
- "Sounds into" uses the same 1/16 beat slack as "runs past the end": a hit ending a frame past a bar line does not
  sound into that bar.
- Warp with BPM Sync and pad tempo 0 or less: `length unknown (pad tempo 0)`.
- Header stream: `END` line, see Loading.
- Layer without `sliceIndex` is treated as 129 (`docs/xpj-format.md`).
- Not fixed: polyphony 1 with `monophonic` false prints `poly 1` and never cuts; see the ROADMAP follow-up.

**Decision after the build review (user, 2026-12-11), not built yet:** when the `unavailable` line is shown, the pad
lines do not repeat `length unknown (sample file not found)`; they show only what is known (trigger mode, mono/poly,
mute group, warp, sample key and tempo). A carried-over hit of such a pad is not listed (`from bar N, sounds into:
unknown`), since every pad would qualify. Other unknowns (toggle, chop slice, stretch, a single missing file while the
folder exists) keep their text.

## Errors

- Sample reading never fails a tool call; it degrades to `length unknown (…)` per pad plus, when nothing could be
  looked up, one line (above).
- A header that does not parse → `unreadable` → `length unknown (sample file not found)` (D4 names both cases so).
- Unknown values (trigger mode, slice setting) → `unknown` in the line (D9), never an error.

## Testing

- **Unit** `test/wav.test.ts`: made-up headers: PCM 16 and 24 bit at 44.1 and 48 kHz, float (3), extensible
  (0xFFFE), MPC chunk order (`fmt `, `atem`, `smpl`, `meta`, `data`), `data` past 4096 bytes (rate only), not RIFF
  (undefined).
- **Unit** `test/sound.test.ts`, synthetic pads and notes: each row of both tables; mono cut; poly no cut; layers
  range and `may sound into`; sounds into with and without notes in the window; past the end of a sequence and of a
  looped clip; note lengths; `poly` for 0; mute group members, `cuts`/`cut by`, `also plays (not counted)`/
  `played by`; key and tempo defaults left out.
- **Unit** `test/samples.test.ts`: local dir with made-up WAVs in a temp dir (found, missing, unreadable, case of
  `.WAV`, no folder → `unavailable` text); cache: same `xpj` → no SSH, different → read; read failure → unavailable,
  no cache written.
- **Device script** `test/device.test.ts`: `sampleHeadersScript` quotes the dir; splitting a made-up stream with
  files shorter and longer than 4096 bytes.
- **Parse** `test/parse.test.ts`: Berlin-34 fixture: A16 warp, BPM Sync, tempo 134, mono, one shot, `end` 687760;
  Orch Snares polyphony 0 and 4 layers; a project whose program has no `samples[]` gets metadata from `data.samples`
  (fixture changed in the test).
- **Render** `test/render.test.ts`, Berlin-34 fixture with a made-up `SampleFiles` (keys loop 48 kHz, 687761 frames;
  kick 44.1 kHz): the requirements' example line exactly for `pads: ["A16"], bars: "8"` and without `pads` (the kit is
  shown, not on the "no notes" line); the `A01 Kick` line; unavailable message once.
- **MCP** `test/mcp.test.ts`: the description sentence.
- **Local, by hand** (manual test): Bible B02 Final: shaker and hat lengths, metadata from the project list.
- **Device** (manual test): Berlin-34 keys loop `8 bars (14.3 s)`; a second call without saving makes no header read
  (SSH log or timing); after saving, the headers are read again.

## Tasks

- [x] `wav.ts` + tests
- [x] `raw.ts`, `model.ts`, `parse.ts`: pad settings, layers, metadata fallback + tests
- [x] `samples.ts`: local lookup, cache type + tests
- [x] `device.ts`: `sampleHeadersScript`, `readSampleHeaders` + tests
- [x] `source.ts`, `current.ts`, CLI load: samples source, cache file, `Project.sampleFiles` + tests
- [x] `sound.ts`: `padLength`, `hits`, `soundLine` + tests
- [x] `render.ts`: block in drum entries, entries kept when only sounding into, unavailable line + tests
- [x] `mcp.ts`: descriptions + test
- [x] `ROADMAP.md`: follow-ups named in the requirements are there (chop slices, automation, tune, note off with loop)
- [x] `docs/xpj-format.md`: pad and layer fields, `End` as last frame
- [x] Check against the acceptance criteria
