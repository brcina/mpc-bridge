import { test } from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";
import { decodeXpj, XpjFormatError } from "../src/xpj.ts";
import { loadProject, parseProject } from "../src/parse.ts";
import { audibleNotes, formatPosition, noteName, padLabel, type Clip } from "../src/model.ts";

function makeXpj(data: unknown, header = ["ACVS", "3.10.1.12", "SerialisableProjectData", "json", "Linux"]): Buffer {
  return gzipSync(Buffer.from(header.join("\n") + "\n" + JSON.stringify({ data }), "utf8"));
}

const noteEvent = (time: number, note: number, velocity = 0.5, length = 240) => ({
  version: 2, time, type: 3, channel: 0, selected: false, muted: false, invented: false,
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
            { layersv: [{ active: true, sampleName: "Snare" }, { active: false, sampleName: "Unused" }] },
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
        plugin: { plugin: { description: { name: "Hype", manufacturerName: "AIR Music Technology", category: "Synth" }, presetName: "Analog Thump" } },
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
            { key: "Kit", value: { name: "Kit", startPulses: 0, endPulses: 7680, loop: false, eventList: { events: [noteEvent(0, 36)] } } },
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
  assert.deepEqual(p.tracks.map((t) => t.kind), ["drum", "plugin", "return"]);

  const kit = p.tracks[0]!;
  assert.deepEqual(kit.pads, [
    { index: 0, label: "A01", note: 36, sampleNames: ["Kick"] },
    { index: 2, label: "A03", note: 38, sampleNames: ["Snare"] },
  ]);
  assert.deepEqual(kit.samples, [{ name: "Kick", tempo: 90, rootNote: 60, key: undefined }]);

  const bass = p.tracks[1]!;
  assert.equal(bass.mute, true);
  assert.deepEqual(bass.plugin, { name: "Hype", manufacturer: "AIR Music Technology", category: "Synth", preset: "Analog Thump" });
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
  assert.deepEqual(seq.arrangement.map((c) => c.trackName), ["Kit", "Bass"]);

  const bass = seq.arrangement[1]!;
  assert.equal(bass.trackIndex, 1);
  assert.equal(bass.automationEventCount, 1);
  assert.deepEqual(bass.notes.map((n) => n.time), [0, 960, 4000, 900000]);
  assert.equal(bass.notes[0]!.velocity, 127);
  assert.equal(bass.notes[1]!.velocity, 64);
  assert.deepEqual(audibleNotes(bass).map((n) => n.note), [49, 52]);

  const kit = seq.arrangement[0]!;
  assert.deepEqual(audibleNotes(kit).map((n) => n.note), [36]);
});

test("audibleNotes without loop uses clip end", () => {
  const clip = {
    startPulses: 0, endPulses: 3840, loop: { enabled: false, startPulses: 0, endPulses: 960 },
    notes: [{ time: 0 }, { time: 2000 }, { time: 3840 }],
  } as unknown as Clip;
  assert.deepEqual(audibleNotes(clip).map((n) => n.time), [0, 2000]);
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

// --- Real projects from the MPC (samples/ is gitignored; these tests skip without them) ---

const B35 = new URL("../samples/Berlin-35.xpj", import.meta.url).pathname;
const B34 = new URL("../samples/Berlin-34-autosave.xpj", import.meta.url).pathname;

test("real: Berlin-35", { skip: !existsSync(B35) && "samples/Berlin-35.xpj missing" }, () => {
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
  assert.deepEqual(kit.pads[0], { index: 0, label: "A01", note: 36, sampleNames: ["TrapSoul-Kick-JS Pure Love Kick"] });

  const seq = p.sequences[0]!;
  assert.equal(seq.lengthBars, 8);
  const bass = seq.arrangement.find((c) => c.trackName === "Bass")!;
  assert.equal(bass.notes.length, 500);
  assert.equal(audibleNotes(bass).length, 11);
  assert.deepEqual(audibleNotes(bass).slice(0, 3).map((n) => [n.time, n.note, n.velocity]), [[0, 49, 115], [960, 49, 67], [1920, 49, 103]]);
});

test("real: Berlin-34 autosave", { skip: !existsSync(B34) && "samples/Berlin-34-autosave.xpj missing" }, () => {
  const p = loadProject(B34);
  assert.equal(p.bpm, 134);
  const seq = p.sequences[0]!;
  const counts = Object.fromEntries(seq.arrangement.filter((c) => c.notes.length).map((c) => [c.trackName, audibleNotes(c).length]));
  assert.deepEqual(counts, {
    "TrapSoul-Kit-JS Surreal 134 D#m": 69, "Bass 1": 9, "Bass 2": 34, "Drum Synth": 70, Keys: 30, Pad: 6,
  });
  // every note of this project lies inside the clip
  for (const c of seq.arrangement) assert.equal(audibleNotes(c).length, c.notes.length, c.trackName);
});
