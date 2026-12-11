import { test } from "node:test";
import assert from "node:assert/strict";
import { chordName, estimateKey, lengthName, usedPitchClasses } from "../src/theory.ts";
import { renderDrumGrid, renderMelodic, renderOverview, renderSequence, resolveTrack } from "../src/render.ts";
import { shortPadNames } from "../src/pads.ts";
import { selectRange, type ChosenRange } from "../src/range.ts";
import { loadProject } from "../src/parse.ts";
import { isDrumTrack } from "../src/model.ts";
import type { Note, TimeSignature, Track } from "../src/model.ts";
import { fixture } from "./fixture.ts";
import { makePad } from "./helpers.ts";

const n = (time: number, note: number, length = 240, velocity = 100, extra: Partial<Note> = {}): Note => ({
  time,
  note,
  length,
  velocity,
  probability: 100,
  ratchet: 1,
  muted: false,
  ...extra,
});

const sig: TimeSignature = { beatsPerBar: 4, beatLength: 960, barStart: 0 };
const bar1 = { fromBar: 1, toBar: 1 };

const drumTrack: Track = {
  index: 0,
  name: "Kit",
  kind: "drum",
  programType: 0,
  programName: "Kit",
  mute: false,
  volume: 1,
  pan: 0.5,
  transposition: 0,
  keygroupTranspose: 0,
  velocityScale: 1,
  pads: [
    makePad(0, 36, ["Pack-Kick-XY Kick"]),
    makePad(1, 37, ["Pack-Snare-XY Snare"]),
    makePad(2, 38, ["Pack-Hat-XY Hat 2"]),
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
    shortPadNames([
      "TrapSoul-Kick-JS Pure Love Kick",
      "TrapSoul-Snare-JS Pure Love Snare",
      "TrapSoul-Hat-JS Pure Love Hat 2",
    ]),
    ["Kick", "Snare", "Hat 2"],
  );
  assert.deepEqual(shortPadNames(["Kick", "Snare"]), ["Kick", "Snare"]);
});

test("render: drum grid", () => {
  const c = [
    n(0, 36, 240, 120),
    n(1920, 36, 240, 70),
    n(960, 37, 240, 110),
    n(2880, 37),
    n(480, 38, 240, 30),
    n(1500, 38, 240, 80, { ratchet: 3 }),
  ];
  const text = renderDrumGrid(drumTrack, c, sig, bar1);
  const lines = text.split("\n");
  assert.ok(lines.includes("A01 Kick   X.......x......."), text);
  assert.ok(lines.includes("A02 Snare  ....X.......X..."), text);
  assert.ok(
    lines.some((l) => l.startsWith("A03 Hat 2  ..o...r")),
    text,
  );
  assert.match(text, /1 note is off the grid.*1\.2\.540 A03 Hat 2/);
});

test("render: muted drum hits are marked, a sounding hit on the same step wins", () => {
  const c = [
    n(0, 36, 240, 120),
    n(960, 36, 240, 110, { muted: true }),
    n(1920, 36, 240, 70),
    n(1920, 36, 240, 127, { muted: true }),
  ];
  const text = renderDrumGrid(drumTrack, c, sig, bar1);
  assert.ok(text.split("\n").includes("A01 Kick  X...m...x......."), text);
  assert.match(text, /m = muted \(not heard\)/);
  assert.doesNotMatch(renderDrumGrid(drumTrack, [n(0, 36)], sig, bar1), /muted/);
  const roll = Array.from({ length: 8 }, (_, i) => n(i * 120, 38, 60, 90, { muted: true }));
  assert.match(renderDrumGrid(drumTrack, [n(0, 36), ...roll], sig, bar1), /Grid: 16th/);
  assert.doesNotMatch(renderDrumGrid(drumTrack, [n(0, 36), ...roll], sig, bar1), /off the grid/);
});

test("render: muted notes in a chord are marked and count neither for its name nor for the velocity", () => {
  const c = [n(0, 61, 960, 100), n(0, 64, 960, 100), n(0, 68, 960, 100), n(0, 70, 960, 20, { muted: true })];
  const text = renderMelodic(c, sig);
  assert.match(text, /\[C#3 E3 G#3 A#3\(muted\)\] C#m 1\/4 v100/);
  assert.match(text, /pitch classes by weight: (?!.*A#)/);
  assert.match(renderMelodic([n(0, 24, 960), n(960, 84, 3840, 90, { muted: true })], sig), /^Range C0 /);
  assert.match(
    renderMelodic([n(0, 60, 960, 90), n(0, 64, 3840, 90, { muted: true })], sig),
    /\[C3 E3\(muted\)\] 1\/4 v90/,
  );
  assert.match(renderMelodic([n(0, 60, 960, 90, { muted: true })], sig), /^All notes muted\./);
});

test("render: drum grid switches to 32nds for rolls", () => {
  const roll = Array.from({ length: 8 }, (_, i) => n(i * 120, 38));
  const text = renderDrumGrid(drumTrack, roll, sig, bar1);
  assert.match(text, /Grid: 32th/);
  assert.ok(text.includes("A03 Hat 2  XXXXXXXX........................"), text);
});

test("render: melodic listing with chords", () => {
  const c = [n(0, 61, 960, 100), n(0, 64, 960, 100), n(0, 68, 960, 100), n(1440, 66, 480, 80)];
  const text = renderMelodic(c, sig);
  assert.match(text, /Bar 1: 1 \[C#3 E3 G#3\] C#m 1\/4 v100 · 2\.480 F#3 1\/8 v80/);
  assert.match(text, /Range C#3–G#3/);
});

test("render: drum detection", () => {
  assert.equal(isDrumTrack(drumTrack), true);
  assert.equal(
    isDrumTrack({ ...drumTrack, kind: "plugin", name: "DrmSynth", plugin: { name: "DrumSynth:Multi" } }),
    true,
  );
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "Hats", plugin: { name: "DrumSynth:HiHat" } }), true);
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "X", plugin: { name: "NotDrumSynth:Multi" } }), false);
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "Bass", plugin: { name: "Hype" } }), false);
  // the track name does not decide (PR #1 review)
  assert.equal(isDrumTrack({ ...drumTrack, kind: "plugin", name: "Drums", plugin: { name: "Hype" } }), false);
});

const B35 = fixture("Berlin-35");

test("real: Berlin-35 overview and sequence", () => {
  const p = loadProject(B35);
  const overview = renderOverview(p);
  assert.match(overview, /Project Berlin-35 · 180 BPM · 4\/4/);
  assert.match(overview, /key in sample metadata: F# Natural Minor \(5×\)/);
  assert.match(overview, /Sub: same notes as Bass/);
  assert.match(overview, /scene 5 "1" +· 5 clips on [^·]+ · longest clip 16 bars · Sub: same notes as Bass/);
  assert.equal(resolveTrack(p, "bass")?.name, "Bass");
  assert.equal(resolveTrack(p, "1")?.kind, "drum");

  const seq = p.sequences[0]!;
  const sel = selectRange(seq) as ChosenRange;
  const kit = renderSequence(p, seq, sel, [resolveTrack(p, 1)!]);
  assert.match(kit, /A01 Kick {3}\.{16} x\.{15} X\.{15} \.{16}/);
  const bass = renderSequence(p, seq, sel, [resolveTrack(p, "Bass")!]);
  assert.match(bass, /Bar 1: 1 C#2 1\/4 v115/);
});
