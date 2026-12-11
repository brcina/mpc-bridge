import { test } from "node:test";
import assert from "node:assert/strict";
import { barsText, parseBars, selectMaterialBars } from "../src/range.ts";
import type { Clip, TimeSignature } from "../src/model.ts";

const sig: TimeSignature = { beatsPerBar: 4, beatLength: 960, barStart: 0 };
const clip = (trackName: string, bars: number, loop?: number): Clip =>
  ({
    trackName,
    scene: 1,
    startPulses: 0,
    endPulses: bars * 3840,
    loop:
      loop === undefined
        ? { enabled: false, startPulses: 0, endPulses: bars * 3840 }
        : { enabled: true, startPulses: 0, endPulses: loop * 3840 },
  }) as Clip;

test("016/D7: parseBars", () => {
  assert.deepEqual(parseBars("3"), { start: 3, end: 3 });
  assert.deepEqual(parseBars(" 3 - 5 "), { start: 3, end: 5 });
  for (const bad of ["x", "0", "5-3", "1-"]) {
    const r = parseBars(bad);
    assert.ok("kind" in r && r.invalid === true, bad);
  }
  assert.equal(barsText(3, 3), "bar 3");
  assert.equal(barsText(3, 4), "bars 3–4");
});

test("016/D7: selectMaterialBars keeps the asked range; the end is cut per clip later", () => {
  assert.deepEqual(selectMaterialBars([clip("A", 4), clip("B", 8)], sig, "2-20"), {
    kind: "range",
    startBar: 2,
    endBar: 20,
    label: "",
  });
  assert.deepEqual(selectMaterialBars([clip("A", 4), clip("B", 8)], sig, "8"), {
    kind: "range",
    startBar: 8,
    endBar: 8,
    label: "",
  });
});

test("016/D7: not found only when no clip loops and the start is past all of them", () => {
  const r = selectMaterialBars([clip("Bass-2", 4), clip("Lead", 8)], sig, "9");
  assert.deepEqual(r, { kind: "error", message: "Bar 9 is past the end: Bass-2 bars 1–4, Lead bars 1–8." });
  assert.equal(selectMaterialBars([clip("Bass-2", 8, 4), clip("Lead", 8)], sig, "9").kind, "range");
  assert.equal(selectMaterialBars([], sig, "9").kind, "range");
});
