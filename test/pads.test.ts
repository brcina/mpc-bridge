import { test } from "node:test";
import assert from "node:assert/strict";
import { padList, padNames, padTitle, parsePadLabel, rowLabels, selectPads, shortPadNames } from "../src/pads.ts";
import { loadProject } from "../src/parse.ts";
import type { Pad, Track } from "../src/model.ts";
import { fixture } from "./fixture.ts";
import { makePad } from "./helpers.ts";

const pad = (index: number, note: number, sampleNames: string[]): Pad => makePad(index, note, sampleNames);

const kit = (pads: Pad[]): Track => ({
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
  pads,
  samples: [],
});

const track = kit([
  pad(0, 36, ["Pack-Kick-XY Kick"]),
  pad(1, 37, ["Pack-Snare-XY Snare"]),
  pad(2, 38, ["Pack-Hat-XY Hat 2"]),
  pad(4, 36, ["Pack-Kick-XY Kick 2"]),
  pad(5, 40, ["Pack-Snare-XY Layer A", "Pack-Snare-XY Layer B", "Pack-Snare-XY Layer C"]),
  pad(6, 41, ["Pack-Snare-XY Two A", "Pack-Snare-XY Two B"]),
]);

test("016/D1: pad labels", () => {
  for (const [text, index] of [
    ["A01", 0],
    ["a1", 0],
    ["A1", 0],
    ["H16", 127],
    ["b05", 20],
    [" A01 ", 0],
  ] as const)
    assert.equal(parsePadLabel(text), index, text);
  for (const text of ["I01", "A17", "A00", "A", "Kick", "A001", ""]) assert.equal(parsePadLabel(text), undefined, text);
});

test("016/D2: titles name label and name, layers are counted", () => {
  assert.equal(padTitle(track, track.pads[0]!), "A01 Kick");
  assert.equal(padTitle(track, track.pads[4]!), "A06 Snare Layer A +2 layers");
  assert.equal(padTitle(track, track.pads[5]!), "A07 Snare Two A +1 layer");
  assert.equal(
    padList(track),
    "A01 Kick, A02 Snare, A03 Hat 2, A05 Kick 2, A06 Snare Layer A +2 layers, A07 Snare Two A +1 layer",
  );
});

test("016/D1: select by label, short name, stored name, any layer, case ignored", () => {
  const labels = (refs: string[]) => {
    const r = selectPads(track, refs);
    assert.ok("pads" in r, JSON.stringify(r));
    return r.pads.map((p) => p.label);
  };
  assert.deepEqual(labels(["A01"]), ["A01"]);
  assert.deepEqual(labels(["a2", " a03 "]), ["A02", "A03"]);
  assert.deepEqual(labels(["kick"]), ["A01"]);
  assert.deepEqual(labels(["Pack-Snare-XY Snare"]), ["A02"]);
  assert.deepEqual(labels(["pack-snare-xy layer c"]), ["A06"]);
  assert.deepEqual(labels(["snare layer a"]), ["A06"]);
});

test("016/D1, D4: a partial name, an empty pad and a label outside the kit are unknown; all unknown ones are named", () => {
  assert.deepEqual(selectPads(track, ["Kic"]), { unknown: ["Kic"] });
  assert.deepEqual(selectPads(track, ["A04"]), { unknown: ["A04"] });
  assert.deepEqual(selectPads(track, ["A01", "Clap", "Rim", "Clap"]), { unknown: ["Clap", "Rim"] });
});

test("016/D1: duplicate refs select a pad once, in pad order", () => {
  const r = selectPads(track, ["A03", "A01", "a1", "Hat 2"]);
  assert.ok("pads" in r);
  assert.deepEqual(
    r.pads.map((p) => p.label),
    ["A01", "A03"],
  );
});

test("016/D5: two pads on one note: shared, row names both", () => {
  const r = selectPads(track, ["A01"]);
  assert.ok("pads" in r);
  assert.deepEqual([...r.notes], [36]);
  assert.deepEqual([...r.shared.keys()], [36]);
  assert.deepEqual(
    r.shared.get(36)!.map((p) => p.label),
    ["A01", "A05"],
  );
  assert.equal(rowLabels(track).get(36), "A01 Kick / A05 Kick 2");
  const alone = selectPads(track, ["A02"]);
  assert.ok("pads" in alone);
  assert.equal(alone.shared.size, 0);
});

test("016/D2: names come from the whole kit, never from a selection", () => {
  const before = [...padNames(track)];
  selectPads(track, ["A02"]);
  assert.deepEqual([...padNames(track)], before);
  assert.deepEqual([...padNames(track).values()], shortPadNames(track.pads.map((p) => p.sampleNames[0]!)));
});

test("016/AC3: Berlin-35 Cuts: the stored and the shown name select both pads on the same sample", () => {
  const cuts = loadProject(fixture("Berlin-35")).tracks.find((t) => t.name === "Cuts")!;
  for (const ref of [
    "A3 - Your Time Is Up (acapella)",
    "A3 Your Time Is Up (acapella)",
    "a3 your time is up (ACAPELLA)",
  ]) {
    const r = selectPads(cuts, [ref]);
    assert.ok("pads" in r, ref);
    assert.deepEqual(
      r.pads.map((p) => p.label),
      ["A01", "D05"],
    );
  }
});

test("016/AC4: Berlin-34 Orch Snares: A01 is named by its first layer and the count of the others", () => {
  const snares = loadProject(fixture("Berlin-34")).tracks.find((t) => t.name === "Acoustic-Perc-Orch Snares")!;
  assert.equal(padTitle(snares, snares.pads[0]!), "A01 ST Hit +3 layers");
  for (const ref of ["Perc-Orch-Snare ST Hit 2", "ST Hit", "A01"]) {
    const r = selectPads(snares, [ref]);
    assert.ok("pads" in r, ref);
    assert.deepEqual(
      r.pads.map((p) => p.label),
      ["A01"],
    );
  }
  assert.deepEqual(selectPads(snares, ["ST Hit +3 layers"]), { unknown: ["ST Hit +3 layers"] });
});
