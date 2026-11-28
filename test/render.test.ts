import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chordName, estimateKey, lengthName, usedPitchClasses } from "../src/theory.ts";
import { isDrumTrack, renderDrumGrid, renderMelodic, renderOverview, renderTrack, resolveSequence, resolveTrack, shortPadNames } from "../src/render.ts";
import { loadProject } from "../src/parse.ts";
import type { Clip, Note, Sequence, Track } from "../src/model.ts";

const n = (time: number, note: number, length = 240, velocity = 100, extra: Partial<Note> = {}): Note => ({
  time, note, length, velocity, probability: 100, ratchet: 1, muted: false, ...extra,
});

const seq = (clips: Clip[] = []): Sequence => ({
  index: 0, name: "Sequence 01", bpm: 90, tempoEnabled: true, lengthBars: 1, lengthPulses: 3840,
  loop: { enabled: true, startPulses: 0, endPulses: 3840 },
  timeSignatures: [{ beatsPerBar: 4, beatLength: 960, barStart: 0 }], clips,
});

const clip = (notes: Note[], endPulses = 3840): Clip => ({
  row: 0, trackName: "T", trackIndex: 0, name: "T", startPulses: 0, endPulses,
  loop: { enabled: true, startPulses: 0, endPulses }, notes, automationEventCount: 0,
});

const drumTrack: Track = {
  index: 0, name: "Kit", kind: "drum", programType: 0, programName: "Kit", mute: false, volume: 1, pan: 0.5, transposition: 0,
  pads: [
    { index: 0, label: "A01", note: 36, sampleNames: ["Pack-Kick-XY Kick"] },
    { index: 1, label: "A02", note: 37, sampleNames: ["Pack-Snare-XY Snare"] },
    { index: 2, label: "A03", note: 38, sampleNames: ["Pack-Hat-XY Hat 2"] },
  ],
  samples: [],
};

test("theory: chord names", () => {
  assert.equal(chordName([60, 64, 67]), "C");
  assert.equal(chordName([61, 64, 68]), "C#m");
  assert.equal(chordName([64, 68, 73]), "C#m/E");
  assert.equal(chordName([57, 60, 64, 67]), "Am7");
  assert.equal(chordName([60, 67]), "C5");
  assert.equal(chordName([60]), undefined);
  assert.equal(chordName([60, 61, 62]), undefined);
});

test("theory: key estimate", () => {
  // A natural minor scale, tonic weighted
  const aMinor = [57, 59, 60, 62, 64, 65, 67, 57, 64, 57].map((m, i) => n(i * 480, m, i === 0 ? 1920 : 480));
  assert.equal(estimateKey(aMinor)?.name, "A minor");
  const cMajor = [60, 62, 64, 65, 67, 69, 71, 60, 67, 64].map((m, i) => n(i * 480, m, i === 0 ? 1920 : 480));
  assert.equal(estimateKey(cMajor)?.name, "C major");
  assert.equal(estimateKey([n(0, 60), n(480, 67)]), undefined);
  assert.deepEqual(usedPitchClasses([n(0, 60, 240), n(0, 64, 960)]), ["E", "C"]);
});

test("theory: length names", () => {
  assert.equal(lengthName(960), "1/4");
  assert.equal(lengthName(958), "1/4");
  assert.equal(lengthName(720), "3/16");
  assert.equal(lengthName(3840), "1/1");
  assert.equal(lengthName(292), "≈1/16");
  assert.equal(lengthName(30), "<1/32");
});

test("render: short pad names drop shared words", () => {
  assert.deepEqual(
    shortPadNames(["TrapSoul-Kick-JS Pure Love Kick", "TrapSoul-Snare-JS Pure Love Snare", "TrapSoul-Hat-JS Pure Love Hat 2"]),
    ["Kick", "Snare", "Hat 2"],
  );
  assert.deepEqual(shortPadNames(["Kick", "Snare"]), ["Kick", "Snare"]);
});

test("render: drum grid", () => {
  const c = clip([n(0, 36, 240, 120), n(1920, 36, 240, 70), n(960, 37, 240, 110), n(2880, 37), n(480, 38, 240, 30), n(1500, 38, 240, 80, { ratchet: 3 })]);
  const text = renderDrumGrid(drumTrack, c, seq());
  const lines = text.split("\n");
  assert.ok(lines.includes("A01 Kick   X.......x......."), text);
  assert.ok(lines.includes("A02 Snare  ....X.......X..."), text);
  assert.ok(lines.some((l) => l.startsWith("A03 Hat 2  ..o...r")), text);
  assert.match(text, /1 Noten liegen neben dem Raster.*1\.2\.540 A03 Hat 2/);
});

test("render: drum grid switches to 32nds for rolls", () => {
  const roll = Array.from({ length: 8 }, (_, i) => n(i * 120, 38));
  const text = renderDrumGrid(drumTrack, clip(roll), seq());
  assert.match(text, /Raster: 32tel/);
  assert.ok(text.includes("A03 Hat 2  XXXXXXXX........................"), text);
});

test("render: melodic listing with chords", () => {
  const c = clip([n(0, 61, 960, 100), n(0, 64, 960, 100), n(0, 68, 960, 100), n(1440, 66, 480, 80)]);
  const text = renderMelodic(c, seq());
  assert.match(text, /Takt 1: 1 \[C#3 E3 G#3\] C#m 1\/4 v100 · 2\.480 F#3 1\/8 v80/);
  assert.match(text, /Tonumfang C#3–G#3/);
});

test("render: drum detection", () => {
  assert.equal(isDrumTrack(drumTrack), true);
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "DrmSynth", plugin: { name: "DrumSynth:Multi" } }), true);
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "Bass", plugin: { name: "Hype" } }), false);
});

const B35 = new URL("../samples/Berlin-35.xpj", import.meta.url).pathname;

test("real: Berlin-35 overview and tracks", { skip: !existsSync(B35) && "samples/Berlin-35.xpj missing" }, () => {
  const p = loadProject(B35);
  const overview = renderOverview(p);
  assert.match(overview, /# Berlin-35/);
  assert.match(overview, /180 BPM · 4\/4/);
  assert.match(overview, /Tonart laut Sample-Metadaten: F# Natural Minor \(5×\)/);
  assert.match(overview, /Lead 2 .* 0 {2}spielt hier nicht/);

  const s = resolveSequence(p)!;
  assert.equal(resolveTrack(p, "bass")?.name, "Bass");
  assert.equal(resolveTrack(p, "1")?.kind, "drum");
  assert.equal(resolveTrack(p, "lead 2")?.name, "Lead 2");

  const kit = renderTrack(p, resolveTrack(p, 1)!, s);
  assert.match(kit, /A01 Kick {3}\.{16} x\.{15} X\.{15} \.{16}/);
  assert.match(kit, /246 weitere Noten hinter dem Clip-Ende/);

  const bass = renderTrack(p, resolveTrack(p, "Bass")!, s);
  assert.match(bass, /Takt 1: 1 C#2 1\/4 v115/);
});
