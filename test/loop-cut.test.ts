// 023: notes cut at the loop end of a looped scene clip (requirements in specs/023-device-findings/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeXpj } from "../src/xpj.ts";
import { parseProject } from "../src/parse.ts";
import { audibleNotes, DEFAULT_TIME_SIGNATURE as sig, type Project } from "../src/model.ts";
import { describeKeyOfClips, estimateKey } from "../src/theory.ts";
import { hits } from "../src/sound.ts";
import { materialText } from "../src/views.ts";
import { renderMelodic } from "../src/render.ts";
import { fixture } from "./fixture.ts";

const text = (r: object) => ("text" in r ? (r.text as string) : assert.fail(JSON.stringify(r)));

/** Berlin-34-clip-start, scene 2 "Bass 1" (start bar 3, notes 1400 pulses long), with its raw clip changed. */
function load(change: (raw: any) => void): Project {
  const file = decodeXpj(readFileSync(fixture("Berlin-34-clip-start")));
  change((file.data as any).sharedClipMatrixData[1].clips.find((c: any) => c.value.name === "Bass 1").value);
  return parseProject(file);
}
const bass = (p: Project) => p.scenes.find((s) => s.number === 2)!.clips.find((c) => c.name === "Bass 1")!;

// the note at 26880 (1400 long) reaches past a loop end at 27840 by 440 pulses
const LOOP_END = 27840;

test("023/D1: in a looped clip a note past the loop end is cut there and keeps its written length", () => {
  const notes = audibleNotes(bass(load((raw) => (raw.loopEndPulses = LOOP_END))));
  const last = notes.at(-1)!;
  assert.deepEqual([last.time, last.length, last.writtenLength], [26880, 960, 1400]);
  assert.ok(notes.slice(0, -1).every((n) => n.length === 1400 && n.writtenLength === undefined));
  // the clip's own notes stay as written
  assert.equal(bass(load((raw) => (raw.loopEndPulses = LOOP_END))).notes.at(-2)!.length, 1400);
});

test("023/D1: the share outside the scale counts the played length", () => {
  const p = load((raw) => (raw.loopEndPulses = LOOP_END));
  const f = describeKeyOfClips(p, [bass(p)], sig, undefined, { root: "C", scale: "Major" });
  // D# (MIDI 39) at 0, 3840, 23040 and the cut 26880: (3 × 1400 + 960) of 7 × 1400 + 960
  assert.equal(f.outside.find((o) => o.pitchClass === "D#")!.share, (3 * 1400 + 960) / (7 * 1400 + 960));
});

test("023/D2: the note list shows the played length and the written one", () => {
  const r = text(
    materialText(
      load((raw) => (raw.loopEndPulses = LOOP_END)),
      { scene: 2, tracks: ["Bass 1"] },
    ),
  );
  assert.match(r, / D#1 1\/4 v\d+ cut at loop end, written 3\/8( |$)/m);
  assert.equal(r.match(/cut at loop end/g)!.length, 1);
});

test("023/D1, D3: loop off and an unknown range keep the written lengths", () => {
  const off = audibleNotes(
    bass(
      load((raw) => {
        raw.loop = false;
        raw.endPulses = LOOP_END;
      }),
    ),
  );
  assert.ok(off.every((n) => n.writtenLength === undefined && n.length === 1400));
  const unknown = audibleNotes(bass(load((raw) => (raw.loopEndPulses = 2 * 3840))));
  assert.ok(unknown.every((n) => n.writtenLength === undefined));
});

test("023/D2: a chord with a cut note names the written lengths after its length list", () => {
  const n = (note: number, length: number, writtenLength?: number) => ({
    time: 0,
    note,
    velocity: 100,
    length,
    probability: 100,
    ratchet: 1,
    muted: false,
    ...(writtenLength !== undefined && { writtenLength }),
  });
  const out = renderMelodic([n(48, 1920, 3840), n(55, 1920)], sig);
  assert.match(out, /\nBar 1: 1 \[C2 G2\][^\n]* 1\/2 v100 cut at loop end, written 1\/1,1\/2$/);
});

test("023/D1: the key estimate weighs the played length", () => {
  const cut = audibleNotes(bass(load((raw) => (raw.loopEndPulses = LOOP_END))));
  const written = cut.map((n) => ({ ...n, length: n.writtenLength ?? n.length }));
  assert.notEqual(estimateKey(cut)!.score, estimateKey(written)!.score);
});

test("023/D1: a Note On hit of a cut note ends at the loop end", () => {
  const note = { ...audibleNotes(bass(load((raw) => (raw.loopEndPulses = LOOP_END)))).at(-1)! };
  const pad = { note: note.note, triggerMode: 2, monophonic: false, polyphony: 0, layers: [] } as any;
  // a sample longer than the note: the hit ends with the played note
  const h = hits(pad, [note], { pulses: { min: 10000, max: 10000 }, notes: [] } as any)[0]!;
  assert.equal(h.end, LOOP_END);
});
