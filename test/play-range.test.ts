// 019: which part of a clip plays (requirements and design in specs/019-clip-play-range/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeXpj } from "../src/xpj.ts";
import { parseProject } from "../src/parse.ts";
import {
  audibleNotes,
  clipBars,
  playedSpan,
  playRange,
  DEFAULT_TIME_SIGNATURE as sig,
  type Clip,
  type Project,
} from "../src/model.ts";
import { describeKeyOfClips } from "../src/theory.ts";
import { materialText, overviewText, sequenceText } from "../src/views.ts";
import { fixture } from "./fixture.ts";

const BAR = 3840;
const text = (r: object) => ("text" in r ? (r.text as string) : assert.fail(JSON.stringify(r)));

/** A fixture, with its raw data changed before parsing (derived cases of the acceptance criteria). */
function load(name: string, change?: (data: any) => void): Project {
  const file = decodeXpj(readFileSync(fixture(name)));
  change?.(file.data);
  return parseProject(file);
}
const rawClip = (data: any, scene: number, name: string) =>
  data.sharedClipMatrixData[scene - 1].clips.find((c: any) => c.value.name === name).value;
const sceneClip = (p: Project, scene: number, name: string) =>
  p.scenes.find((s) => s.number === scene)!.clips.find((c) => c.name === name)!;

const TRAPSOUL = "TrapSoul-Kit-JS Hearts 120 F#m";

// ---- model ----

const c = (o: { start?: number; end?: number; loop?: boolean; ls?: number; le?: number; scene?: number }) =>
  ({
    startPulses: (o.start ?? 0) * BAR,
    endPulses: (o.end ?? 8) * BAR,
    loop: { enabled: o.loop ?? true, startPulses: (o.ls ?? 0) * BAR, endPulses: (o.le ?? 8) * BAR },
    ...("scene" in o ? (o.scene === undefined ? {} : { scene: o.scene }) : { scene: 1 }),
  }) as Pick<Clip, "startPulses" | "endPulses" | "loop" | "scene">;

test("019 playRange: one case per rule of the design", () => {
  // scene, loop on: endPulses does not count (D1)
  assert.deepEqual(playRange(c({ end: 4, le: 16 })), { kind: "looped", start: 0, loopStart: 0, loopEnd: 16 * BAR });
  assert.deepEqual(playRange(c({ start: 2 })), { kind: "looped", start: 2 * BAR, loopStart: 0, loopEnd: 8 * BAR });
  assert.deepEqual(playRange(c({ ls: 8, le: 4 })), {
    kind: "unknown",
    reason: "loop start bar 9 not before loop end bar 4",
  });
  assert.deepEqual(playRange(c({ start: 8, le: 2 })), {
    kind: "unknown",
    reason: "start bar 9 not before loop end bar 2",
  });
  // scene, loop off: endPulses is the end (D2)
  assert.deepEqual(playRange(c({ start: 2, loop: false, le: 16 })), { kind: "once", start: 2 * BAR, end: 8 * BAR });
  assert.deepEqual(playRange(c({ start: 8, loop: false })), {
    kind: "unknown",
    reason: "start bar 9 not before clip end bar 8",
  });
  // Arrange: loop fields ignored (D3); start after 0 not checked (D4a)
  assert.deepEqual(playRange(c({ scene: undefined, le: 4 })), { kind: "once", start: 0, end: 8 * BAR });
  assert.deepEqual(playRange(c({ scene: undefined, start: 2 })), {
    kind: "unknown",
    reason: "Arrange clip starts at bar 3 (not checked)",
  });
  assert.deepEqual(playRange(c({ scene: undefined, end: 0 })), {
    kind: "unknown",
    reason: "start bar 1 not before clip end bar 0",
  });
});

test("019 playedSpan and audibleNotes: first pass and loop together; all notes when unknown", () => {
  assert.deepEqual(playedSpan({ kind: "looped", start: 2 * BAR, loopStart: 0, loopEnd: 8 * BAR }), {
    start: 0,
    end: 8 * BAR,
  });
  assert.deepEqual(playedSpan({ kind: "once", start: 2 * BAR, end: 8 * BAR }), { start: 2 * BAR, end: 8 * BAR });
  assert.equal(playedSpan({ kind: "unknown", reason: "x" }), undefined);
  const notes = [0, 3 * BAR, 9 * BAR].map((time) => ({
    time,
    note: 40,
    velocity: 100,
    length: 10,
    probability: 100,
    ratchet: 1,
    muted: false,
  }));
  assert.deepEqual(
    audibleNotes({ ...c({ start: 2 }), notes } as Clip).map((n) => n.time),
    [0, 3 * BAR],
  );
  assert.deepEqual(
    audibleNotes({ ...c({ start: 2, loop: false }), notes } as Clip).map((n) => n.time),
    [3 * BAR],
  );
  assert.equal(audibleNotes({ ...c({ start: 8, le: 2 }), notes } as Clip).length, 3);
  assert.deepEqual(clipBars({ ...c({ start: 8, le: 2 }), notes } as Clip, sig), { fromBar: 1, toBar: 10 });
});

// ---- acceptance criteria ----

test("019 AC D1: moved start on the clip-start fixture plays bars 3–8 once, then 1–8", () => {
  const p = load("Berlin-34-clip-start");
  const bass = sceneClip(p, 2, "Bass 1");
  assert.equal(audibleNotes(bass).length, 9);
  const r = text(materialText(p, { scene: 2, tracks: ["Bass 1"] }));
  assert.match(r, /\nClip "Bass 1" · bars 3–8 once, then 1–8 looped\n/);
  assert.match(r, /### Bass 1 · .* · 9 notes\n/);
  assert.match(r, /\nBar 1: /);
  assert.doesNotMatch(r, /not played/);
});

test("019 AC D1: a loop end after the clip end plays to the loop end", () => {
  const b35 = load("Berlin-35");
  const trap = sceneClip(b35, 5, TRAPSOUL);
  assert.equal(audibleNotes(trap).length, 18);
  assert.match(
    text(materialText(b35, { scene: 5, tracks: ["TrapSoul"] })),
    new RegExp(`Clip "${TRAPSOUL}" · bars 1–16 looped\\n`),
  );
  const drm = sceneClip(b35, 1, "DrmSynth 1");
  const lead = sceneClip(b35, 1, "Lead 1");
  assert.deepEqual([audibleNotes(drm).length, audibleNotes(lead).length], [45, 13]);
  const s1 = text(materialText(b35, { scene: 1, tracks: ["DrmSynth", "Lead"] }));
  assert.match(s1, /Clip "DrmSynth 1" · bars 1–8 looped\n/);
  assert.match(s1, /Clip "Lead 1" · bars 1–8 looped\n/);
  const b32 = load("Berlin-32");
  const s4 = b32.scenes.find((s) => s.number === 4)!;
  assert.equal(s4.clips.length, 4);
  for (const clip of s4.clips) assert.deepEqual(clipBars(clip, sig), { fromBar: 1, toBar: 10 }, clip.name);
  assert.equal((text(materialText(b32, { scene: 4 })).match(/ · bars 1–10 looped\n/g) ?? []).length, 4);
});

test("019 AC D2: loop off ends at the stored clip end, once", () => {
  const p = load("Berlin-34-clip-start", (d) => (rawClip(d, 2, "Bass 1").loop = false));
  const r = text(materialText(p, { scene: 2, tracks: ["Bass 1"] }));
  assert.match(r, /\nClip "Bass 1" · bars 3–8 once\n2 more notes outside the played bars \(not played\)\n/);
  const t = load("Berlin-35", (d) => (rawClip(d, 5, TRAPSOUL).loop = false));
  const trap = text(materialText(t, { scene: 5, tracks: ["TrapSoul"] }));
  assert.match(
    trap,
    new RegExp(`Clip "${TRAPSOUL}" · bars 1–4 once\\n\\d+ more notes outside the played bars \\(not played\\)`),
  );
  assert.equal(audibleNotes(sceneClip(t, 5, TRAPSOUL)).length, 6);
});

test("019 AC D3: Arrange bars 5–8 show their notes; the sequence header names the sequence loop", () => {
  const p = load("Berlin-35");
  const r = text(sequenceText(p, { bars: "5-8", tracks: ["Bass"] }));
  assert.match(r, /^## Sequence 1 "Sequence 01" · bars 5–8 · sequence loop bars 1–4 · 180 BPM\n/);
  assert.match(r, /### Bass · .* · 10 notes\n/);
  assert.doesNotMatch(r, /No notes in this range/);
  assert.match(text(overviewText(p)), /1 "Sequence 01" · 8 bars · sequence loop bars 1–4 · locators/);
  // a loop over the whole sequence says nothing
  assert.doesNotMatch(text(overviewText(load("Berlin-34"))), /sequence loop/);
});

test("019 AC D4a: a range no decision covers is shown as unknown with all notes", () => {
  const p = load("Berlin-34-clip-start", (d) => {
    const raw = rawClip(d, 2, "Bass 1");
    raw.loopEndPulses = 2 * BAR; // start bar 3 after loop end bar 2
  });
  const r = text(materialText(p, { scene: 2, tracks: ["Bass 1"] }));
  assert.match(
    r,
    /\nClip "Bass 1" · bars unknown \(start bar 3 not before loop end bar 2\)\nPlayed part unknown: notes shown in full\.\n/,
  );
  assert.match(r, /### Bass 1 · .* · 9 notes\n/);
  assert.doesNotMatch(r, /not played/);
});

test("019 D4a: an Arrange clip that starts after 0 is unknown in get_sequence too", () => {
  const p = load("Berlin-35", (d) => {
    const raw = d.sequences[0].value.trackClipMaps[0].find((e: any) => e.key === "Bass").value;
    raw.startPulses = 2 * BAR;
  });
  const r = text(sequenceText(p, { bars: "1-8", tracks: ["Bass"] }));
  assert.match(
    r,
    /\nClip "[^"]+" · bars unknown \(Arrange clip starts at bar 3 \(not checked\)\)\nPlayed part unknown: notes shown in full\.\n/,
  );
});

test("019 D5: unknown ranges with starts in the same bar but other pulses differ", () => {
  const change = (start: number) => (d: any) => {
    const raw = rawClip(d, 2, "Bass 1");
    raw.loopEndPulses = 2 * BAR;
    raw.startPulses = start;
  };
  const a = sceneClip(load("Berlin-34-clip-start", change(2 * BAR)), 2, "Bass 1");
  const b = sceneClip(load("Berlin-34-clip-start", change(2 * BAR + 320)), 2, "Bass 1");
  assert.equal(playRange(a).kind, "unknown");
  assert.notEqual(a.fingerprint, b.fingerprint);
});

test("019 D1: a first pass that starts inside the loop start's bar names its position", () => {
  const p = load("Berlin-34-clip-start", (d) => (rawClip(d, 2, "Bass 1").startPulses = 1920));
  assert.match(
    text(materialText(p, { scene: 2, tracks: ["Bass 1"] })),
    /Clip "Bass 1" · from 1\.3\.000 once, then 1–8 looped\n/,
  );
});

test("019 AC D5: same notes with another start, or shifted by two bars, are not the same", () => {
  const p = load("Berlin-34-clip-start", (d) => {
    const clips = d.sharedClipMatrixData[1].clips;
    const bass1 = clips.find((c: any) => c.value.name === "Bass 1").value;
    const bass2 = clips.find((c: any) => c.value.name === "Bass 2").value;
    // Bass 2: the notes and loop of Bass 1, start at bar 1 instead of bar 3
    Object.assign(bass2, structuredClone({ ...bass1, name: "Bass 2", startPulses: 0 }));
  });
  assert.notEqual(sceneClip(p, 2, "Bass 1").fingerprint, sceneClip(p, 2, "Bass 2").fingerprint);
  assert.doesNotMatch(text(materialText(p, { scene: 2 })), /Same notes as/);

  const q = load("Berlin-34-clip-start", (d) => {
    const clips = d.sharedClipMatrixData[1].clips;
    const bass1 = clips.find((c: any) => c.value.name === "Bass 1").value;
    const bass2 = clips.find((c: any) => c.value.name === "Bass 2").value;
    const shift = (p: number) => p + 2 * BAR;
    const events = bass1.eventList.events.map((e: any) => ({ ...e, time: shift(e.time) }));
    Object.assign(bass2, {
      ...structuredClone(bass1),
      name: "Bass 2",
      startPulses: shift(bass1.startPulses),
      loopStartPulses: shift(bass1.loopStartPulses),
      loopEndPulses: shift(bass1.loopEndPulses),
      endPulses: shift(bass1.endPulses),
      eventList: { events },
    });
  });
  assert.notEqual(sceneClip(q, 2, "Bass 1").fingerprint, sceneClip(q, 2, "Bass 2").fingerprint);
  assert.match(
    text(materialText(q, { scene: 2, tracks: ["Bass 2"] })),
    /Clip "Bass 2" · bars 5–10 once, then 3–10 looped\n/,
  );
  // the unchanged copy is still the same
  const same = load("Berlin-34-clip-start", (d) => {
    const clips = d.sharedClipMatrixData[1].clips;
    const bass1 = clips.find((c: any) => c.value.name === "Bass 1").value;
    Object.assign(
      clips.find((c: any) => c.value.name === "Bass 2").value,
      structuredClone({ ...bass1, name: "Bass 2" }),
    );
  });
  assert.equal(sceneClip(same, 2, "Bass 1").fingerprint, sceneClip(same, 2, "Bass 2").fingerprint);
});

test("019 AC D5a: bars are bars of the clip; the loop line names loop start to loop end", () => {
  const p = load("Berlin-34-clip-start");
  const r = text(materialText(p, { scene: 2, tracks: ["Bass 1"], bars: "1-2" }));
  assert.match(r, /\nBar 1: /);
  assert.doesNotMatch(r, /\nBar 3: /);
  assert.match(r, /\nClip loops bars 1–8\.\n/);
  const later = text(materialText(p, { scene: 2, tracks: ["Bass 1"], bars: "9-12" }));
  assert.match(later, /Clip loops bars 1–8; later bars repeat them\./);
});

test("019 AC D6: key estimate, scene lengths", () => {
  const p = load("Berlin-35");
  const s1 = p.scenes.find((s) => s.number === 1)!;
  const lead = s1.clips.find((c) => c.name === "Lead 1")!;
  assert.ok(
    audibleNotes(lead).some((n) => n.time >= 4 * BAR),
    "Lead 1 notes of bars 5–8 count",
  );
  const cut = { ...lead, loop: { ...lead.loop, endPulses: 4 * BAR } };
  const withAll = describeKeyOfClips(p, s1.clips, sig);
  const firstFour = describeKeyOfClips(
    p,
    s1.clips.map((c) => (c === lead ? cut : c)),
    sig,
  );
  assert.notDeepEqual(withAll.estimate, firstFour.estimate);
  assert.deepEqual([s1.lengthBars, p.scenes.find((s) => s.number === 5)!.lengthBars], [8, 16]);
  const overview = text(overviewText(p));
  assert.match(overview, /scene 1 "1" +· 4 clips on [^·]+ · longest clip 8 bars/);
  assert.match(overview, /scene 5 "1" +· 5 clips on [^·]+ · longest clip 16 bars/);
  assert.match(text(materialText(p, { scene: 5 })), /^## Scene 5 "1" · 5 clips · longest clip 16 bars · /);
});
