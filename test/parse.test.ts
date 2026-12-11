import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { decodeXpj, XpjFormatError } from "../src/xpj.ts";
import { loadProject, parseProject } from "../src/parse.ts";
import { audibleNotes, formatPosition, noteName, padLabel, type Clip } from "../src/model.ts";
import { fixture } from "./fixture.ts";

function makeXpj(data: unknown, header = ["ACVS", "3.10.1.12", "SerialisableProjectData", "json", "Linux"]): Buffer {
  return gzipSync(Buffer.from(header.join("\n") + "\n" + JSON.stringify({ data }), "utf8"));
}

const noteEvent = (time: number, note: number, velocity = 0.5, length = 240) => ({
  version: 2,
  time,
  type: 3,
  channel: 0,
  selected: false,
  muted: false,
  invented: false,
  note: { version: 1, note, velocity, length, probability: 100, ratchet: 1 },
});

const synthetic = {
  masterTempo: 118.0,
  masterTempoEnabled: false,
  currentSequence: 0,
  currentTrackIndex: 1,
  engineMode: "Main Mode",
  tracks: [
    {
      name: "Kit",
      mute: false,
      program: {
        name: "Kit",
        type: 0,
        padNoteMap: { noteForPad: { value0: 36, value1: 37, value2: 38 } },
        drum: {
          instruments: [
            { layersv: [{ active: true, sampleName: "Kick " }] },
            { layersv: [{ active: true, sampleName: "" }] },
            {
              layersv: [
                { active: true, sampleName: "Snare" },
                { active: false, sampleName: "Unused" },
              ],
            },
          ],
        },
        samples: [{ name: "Kick", metadata: { tempo: 90.0, rootNote: 60, key: "" } }],
      },
    },
    {
      name: "Bass",
      mute: true,
      program: {
        name: "Bass",
        type: 3,
        plugin: {
          plugin: {
            description: { name: "Hype", manufacturerName: "AIR Music Technology", category: "Synth" },
            presetName: "Analog Thump",
          },
        },
      },
    },
    { name: "Return 1", program: { name: "Return 1", type: 7 } },
  ],
  sequences: [
    {
      key: 0,
      value: {
        name: "Sequence 01",
        bpm: 134.0,
        tempoEnable: true,
        lengthBars: 2,
        lengthPulses: 7680,
        loop: true,
        loopStartPulses: 0,
        loopEndPulses: 7680,
        timeSignatureTrack: { timeSignatures: [{ beatsPerBar: 4, beatLength: 960, barStart: 0 }] },
        trackClipMaps: [
          [
            {
              key: "Bass",
              value: {
                name: "Bass",
                startPulses: 0,
                endPulses: 7680,
                loop: true,
                loopStartPulses: 0,
                loopEndPulses: 3840,
                eventList: {
                  events: [
                    noteEvent(960, 52),
                    noteEvent(0, 49, 1.0),
                    noteEvent(4000, 55), // after loop end → not audible
                    noteEvent(900000, 60), // far beyond clip end
                    { version: 2, time: 0, type: 1, automation: { note: 256, value: 0.5, parameter: 114 } },
                  ],
                },
              },
            },
            {
              key: "Kit",
              value: {
                name: "Kit",
                startPulses: 0,
                endPulses: 7680,
                loop: false,
                eventList: { events: [noteEvent(0, 36)] },
              },
            },
          ],
        ],
      },
    },
  ],
};

test("decodeXpj reads header and data", () => {
  const f = decodeXpj(makeXpj({ hello: 1 }));
  assert.equal(f.header.firmware, "3.10.1.12");
  assert.equal(f.header.objectType, "SerialisableProjectData");
  assert.deepEqual(f.data, { hello: 1 });
});

test("decodeXpj rejects non-gzip and wrong magic", () => {
  assert.throws(() => decodeXpj(Buffer.from("plain text")), XpjFormatError);
  assert.throws(() => decodeXpj(makeXpj({}, ["NOPE", "1", "x", "json", "Linux"])), XpjFormatError);
  assert.throws(() => decodeXpj(gzipSync(Buffer.from("ACVS\n3.10\n"))), XpjFormatError);
});

test("parseProject: tracks, kinds, plugin, pads", () => {
  const p = parseProject(decodeXpj(makeXpj(synthetic)));
  assert.deepEqual(
    p.tracks.map((t) => t.kind),
    ["drum", "plugin", "return"],
  );

  const kit = p.tracks[0]!;
  assert.deepEqual(
    kit.pads.map((p) => [p.index, p.label, p.note, p.sampleNames]),
    [
      [0, "A01", 36, ["Kick"]],
      [2, "A03", 38, ["Snare"]],
    ],
  );
  assert.deepEqual(kit.samples, [{ name: "Kick", tempo: 90, rootNote: 60, key: undefined }]);

  const bass = p.tracks[1]!;
  assert.equal(bass.mute, true);
  assert.deepEqual(bass.plugin, { name: "Hype", preset: "Analog Thump" });
  assert.deepEqual(bass.pads, []);
});

test("parseProject: tempo comes from the sequence unless master tempo is on", () => {
  assert.equal(parseProject(decodeXpj(makeXpj(synthetic))).bpm, 134);
  assert.equal(parseProject(decodeXpj(makeXpj({ ...synthetic, masterTempoEnabled: true }))).bpm, 118);
});

test("parseProject: clips, notes, automation, audible range", () => {
  const p = parseProject(decodeXpj(makeXpj(synthetic)));
  const seq = p.sequences[0]!;
  assert.equal(seq.lengthBars, 2);
  // sorted by track index: Kit (0) before Bass (1)
  assert.deepEqual(
    seq.arrangement.map((c) => c.trackName),
    ["Kit", "Bass"],
  );

  const bass = seq.arrangement[1]!;
  assert.equal(bass.trackIndex, 1);
  assert.equal(bass.automationEventCount, 1);
  assert.deepEqual(
    bass.notes.map((n) => n.time),
    [0, 960, 4000, 900000],
  );
  assert.equal(bass.notes[0]!.velocity, 127);
  assert.equal(bass.notes[1]!.velocity, 64);
  // Arrange clip: plays to the clip end, its loop copies the sequence loop (019/D3)
  assert.deepEqual(
    audibleNotes(bass).map((n) => n.note),
    [49, 52, 55],
  );

  const kit = seq.arrangement[0]!;
  assert.deepEqual(
    audibleNotes(kit).map((n) => n.note),
    [36],
  );
});

test("audibleNotes without loop uses clip end", () => {
  const clip = {
    scene: 1,
    startPulses: 0,
    endPulses: 3840,
    loop: { enabled: false, startPulses: 0, endPulses: 960 },
    notes: [{ time: 0 }, { time: 2000 }, { time: 3840 }],
  } as unknown as Clip;
  assert.deepEqual(
    audibleNotes(clip).map((n) => n.time),
    [0, 2000],
  );
});

test("formatting helpers", () => {
  assert.equal(formatPosition(0), "1.1.000");
  assert.equal(formatPosition(960 + 480), "1.2.480");
  assert.equal(formatPosition(3840 * 3 + 960 * 3 + 120), "4.4.120");
  assert.equal(noteName(60), "C3");
  assert.equal(noteName(36), "C1");
  assert.equal(noteName(49), "C#2");
  assert.equal(noteName(0), "C-2");
  assert.equal(padLabel(0), "A01");
  assert.equal(padLabel(15), "A16");
  assert.equal(padLabel(16), "B01");
});

// --- Real projects from the MPC (test/fixtures/) ---

const B35 = fixture("Berlin-35");
const B34 = fixture("Berlin-34-autosave");

test("real: Berlin-35", () => {
  const p = loadProject(B35);
  assert.equal(p.name, "Berlin-35");
  assert.equal(p.firmware, "3.10.1.12");
  assert.equal(p.bpm, 180);
  assert.equal(p.tracks.length, 36);
  assert.deepEqual(
    p.tracks.filter((t) => t.plugin).map((t) => `${t.name}=${t.plugin!.name}`),
    ["DrmSynth=DrumSynth:Multi", "Bass=Hype", "Sub=Hype", "Lead=Bassline", "Lead 2=Utopia", "Pad=OPx-4"],
  );
  const kit = p.tracks[0]!;
  assert.equal(kit.kind, "drum");
  assert.equal(kit.pads.length, 16);
  assert.equal(kit.pads[0]!.label, "A01");
  assert.deepEqual(kit.pads[0]!.sampleNames, ["TrapSoul-Kick-JS Pure Love Kick"]);

  const seq = p.sequences[0]!;
  assert.equal(seq.lengthBars, 8);
  const bass = seq.arrangement.find((c) => c.trackName === "Bass")!;
  assert.equal(bass.notes.length, 500);
  // the whole 8 bars: the Arrange clip's loop 1–4 is the sequence loop (019/D3); 11 with bars 1–4 only
  assert.equal(audibleNotes(bass).length, 21);
  assert.deepEqual(
    audibleNotes(bass)
      .slice(0, 3)
      .map((n) => [n.time, n.note, n.velocity]),
    [
      [0, 49, 115],
      [960, 49, 67],
      [1920, 49, 103],
    ],
  );
});

test("real: Berlin-34 autosave", () => {
  const p = loadProject(B34);
  assert.equal(p.bpm, 134);
  const seq = p.sequences[0]!;
  const counts = Object.fromEntries(
    seq.arrangement.filter((c) => c.notes.length).map((c) => [c.trackName, audibleNotes(c).length]),
  );
  assert.deepEqual(counts, {
    "TrapSoul-Kit-JS Surreal 134 D#m": 69,
    "Bass 1": 9,
    "Bass 2": 34,
    "Drum Synth": 70,
    Keys: 30,
    Pad: 6,
  });
  // every note of this project lies inside the clip
  for (const c of seq.arrangement) assert.equal(audibleNotes(c).length, c.notes.length, c.trackName);
});

// ---- 017: pad settings, layers, metadata ----

const instrument = (over: object = {}, layers: object[] = [{ sampleName: " Hit ", sampleFile: " hit.wav " }]) => ({
  triggerMode: 3,
  monophonic: true,
  polyphony: 1,
  whichMuteGroup: 7,
  muteTargets: { value0: 16, value1: 0, value2: 2, value3: 0 },
  simultPlayTargets: { value0: 3, value1: 0, value2: 0, value3: 0 },
  warpEnable: true,
  bpmLock: false,
  tempo: 134,
  coarseTune: 0,
  fineTune: -3,
  layersv: layers,
  ...over,
});
const kitProject = (instruments: object[], program: object = {}, samples?: object[]) =>
  parseProject(
    decodeXpj(
      makeXpj({
        masterTempo: 120,
        ...(samples && { samples }),
        tracks: [{ name: "Kit", program: { name: "Kit", type: 0, drum: { instruments }, ...program } }],
        sequences: [],
      }),
    ),
  );

test("017: pad settings and layers are read; unset fields default to an untouched pad", () => {
  const sliceInfo = { Start: 10, End: 99, LoopMode: 2, NumLoopRepeats: 4 };
  const p = kitProject([
    instrument({}, [
      { sampleName: " Hit ", sampleFile: " hit.wav ", sliceIndex: 128, sliceInfo, sampleEnd: 5, pitch: 1 },
      { active: false, sampleName: "Off" },
    ]),
    { layersv: [{ sampleName: "Plain" }] },
  ]);
  const [a, b] = p.tracks[0]!.pads;
  assert.deepEqual(
    { ...a, layers: undefined },
    {
      index: 0,
      label: "A01",
      note: 36,
      sampleNames: ["Hit"],
      triggerMode: 3,
      monophonic: true,
      polyphony: 1,
      muteGroup: 7,
      muteTargets: [15, 1],
      simultTargets: [2],
      warp: true,
      bpmSync: false,
      tempo: 134,
      tune: -0.03,
      layers: undefined,
    },
  );
  assert.deepEqual(a!.layers, [
    {
      sampleName: "Hit",
      sampleFile: "hit.wav",
      sliceIndex: 128,
      start: 10,
      end: 99,
      sampleTrim: true,
      loopMode: 2,
      loopRepeats: 4,
      tune: 1,
    },
  ]);
  assert.deepEqual(
    { ...b, layers: undefined },
    {
      index: 1,
      label: "A02",
      note: 37,
      sampleNames: ["Plain"],
      triggerMode: 0,
      monophonic: false,
      polyphony: 0,
      muteGroup: 0,
      muteTargets: [],
      simultTargets: [],
      warp: false,
      bpmSync: false,
      tempo: 0,
      tune: 0,
      layers: undefined,
    },
  );
  assert.deepEqual(b!.layers, [
    {
      sampleName: "Plain",
      sliceIndex: 129,
      start: 0,
      end: 0,
      sampleTrim: false,
      loopMode: 0,
      loopRepeats: 0,
      tune: 0,
    },
  ]);
});

test("021/D1: layer tune is pitch, or coarse + fine / 100 without it; pad tune is coarse + fine / 100", () => {
  const p = kitProject([
    instrument({ coarseTune: -1, fineTune: 50 }, [
      { sampleName: "A", coarseTune: -3, fineTune: -30, pitch: -3.3 },
      { sampleName: "B", coarseTune: 2, fineTune: 10 },
    ]),
  ]);
  const pad = p.tracks[0]!.pads[0]!;
  assert.equal(pad.tune, -0.5);
  assert.deepEqual(
    pad.layers.map((l) => l.tune),
    [-3.3, 2.1],
  );
});

test("021/D1: the program's tune (Program Edit, the whole kit) adds to every pad's tune", () => {
  const p = kitProject([], {
    drum: {
      coarseTune: 12,
      fineTune: 50,
      // stored as coarse + fine / 100 in real files; set apart here to show it is not read
      pitch: 7,
      instruments: [instrument({ coarseTune: 1, fineTune: 0 }), instrument({ coarseTune: 0, fineTune: 0 })],
    },
  });
  assert.deepEqual(
    p.tracks[0]!.pads.map((pad) => pad.tune),
    [13.5, 12.5],
  );
});

test("017/D7: metadata comes from the program, then from the project's sample list; names are trimmed", () => {
  const meta = (key: string, tempo: number) => ({ tempo, rootNote: 60, tune: 0, key });
  const p = kitProject(
    [{ layersv: [{ sampleName: "In program" }, { sampleName: " Only in project " }, { sampleName: "Nowhere" }] }],
    { samples: [{ name: "In program ", metadata: meta("A Minor", 90) }] },
    [
      { name: "In program", metadata: meta("C Major", 20) },
      { name: "Only in project", metadata: meta("D# Natural Minor", 134) },
    ],
  );
  assert.deepEqual(p.tracks[0]!.samples, [
    { name: "In program", tempo: 90, rootNote: 60, key: "A Minor" },
    { name: "Only in project", tempo: 134, rootNote: 60, key: "D# Natural Minor" },
  ]);
  // a program without samples[] (many Bible kits)
  const bare = kitProject([{ layersv: [{ sampleName: "A" }] }], {}, [{ name: "A", metadata: meta("F Major", 100) }]);
  assert.deepEqual(
    bare.tracks[0]!.samples.map((s) => s.name),
    ["A"],
  );
});

test("017/D3: Berlin-34 pad settings: A16 keys loop and the Orch Snares layers", () => {
  const p = loadProject(fixture("Berlin-34"));
  const a16 = p.tracks[0]!.pads[15]!;
  assert.deepEqual(
    [a16.label, a16.warp, a16.bpmSync, a16.tempo, a16.monophonic, a16.polyphony, a16.triggerMode, a16.layers[0]!.end],
    ["A16", true, true, 134, true, 1, 0, 687760],
  );
  const orch = p.tracks.find((t) => t.name.includes("Orch"))!;
  const a01 = orch.pads[0]!;
  assert.deepEqual([a01.monophonic, a01.polyphony, a01.layers.length], [false, 0, 4]);
  assert.equal(p.sampleFiles.get("anything.wav"), "missing");
});
