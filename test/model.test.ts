import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseProject, loadProject } from "../src/parse.ts";
import { fingerprint, sameNotes } from "../src/content.ts";
import { describeKey, SCALES } from "../src/theory.ts";
import { selectRange, type ChosenRange } from "../src/range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene } from "../src/render.ts";
import type { Clip, Note, Project } from "../src/model.ts";

const noteEvent = (time: number, note: number, velocity = 0.5, length = 240) => ({
  version: 2, time, type: 3, muted: false,
  note: { note, velocity, length, probability: 100, ratchet: 1 },
});
const autoEvent = (time: number, value: number) => ({ time, type: 1, automation: { parameter: 114, value, note: 256 } });

const rawClip = (events: unknown[], extra: Record<string, unknown> = {}) => ({
  name: "Clip", startPulses: 0, endPulses: 7680, loop: false, eventList: { events }, ...extra,
});

const pad = (n: number) => String(n).padStart(2, "0");
const track = (name: string, type = 3) => ({ name, program: { name, type } });

interface Build {
  locators?: { bar: number; name: string }[];
  lengthBars?: number;
  arrange?: Record<string, unknown[]>;
  scenes?: { name: string; clips: Record<string, unknown[]> }[];
  pad?: Record<string, unknown>;
}

function build(b: Build = {}): Project {
  const names = ["Kit", "Bass", "Sub"];
  const slots = Array.from({ length: 6 }, (_, i) => b.locators?.[i]);
  const data = {
    tracks: [track("Kit", 0), track("Bass"), track("Sub")],
    padPerformSettings: b.pad ?? { baseNote: "C", scaleType: "Major", startOctave: 2 },
    sequences: [{
      key: 0,
      value: {
        name: "Seq", lengthBars: b.lengthBars ?? 4, lengthPulses: (b.lengthBars ?? 4) * 3840,
        locators: {
          positions: slots.map((l) => ({ bar: l ? l.bar : -1, beat: 0, pulse: 0 })),
          names: slots.map((l, i) => l?.name ?? String(i + 1)),
          colours: slots.map(() => 0),
        },
        trackClipMaps: [names.map((key) => ({ key, value: rawClip(b.arrange?.[key] ?? [], { endPulses: 3840 * (b.lengthBars ?? 4) }) }))],
      },
    }],
    sharedClipMatrixData: Array.from({ length: Math.max(8, b.scenes?.length ?? 0) }, (_, i) => {
      const s = b.scenes?.[i];
      return { name: s?.name ?? String(i + 1), optionalColour: 0, clips: names.map((key) => ({ key, value: rawClip(s?.clips[key] ?? []) })) };
    }),
  };
  return parseProject({ header: { magic: "ACVS", firmware: "3.10.1.12", objectType: "", encoding: "json", platform: "" }, data });
}

const seqOf = (p: Project) => p.sequences[0]!;

// --- locators (012/D3, D4) ---

test("locators: none", () => {
  assert.deepEqual(seqOf(build()).locators, []);
});

test("locators: 0-based file bars become 1-based, sorted by bar; past the end is ignored", () => {
  const p = build({ lengthBars: 8, locators: [{ bar: 5, name: "Drop" }, { bar: 0, name: "Intro" }, { bar: 8, name: "Gone" }, { bar: 20, name: "Gone 2" }] });
  assert.deepEqual(seqOf(p).locators, [
    { name: "Intro", bar: 1, slot: 2 },
    { name: "Drop", bar: 6, slot: 1 },
  ]);
  assert.deepEqual(seqOf(p).locatorNotices, []);
});

test("locators: two on the same bar give a notice and the lower slot wins", () => {
  const p = build({ lengthBars: 8, locators: [{ bar: 2, name: "Chorus" }, { bar: 2, name: "Verse" }] });
  assert.deepEqual(seqOf(p).locators, [{ name: "Chorus", bar: 3, slot: 1 }]);
  assert.deepEqual(seqOf(p).locatorNotices, ['locators 1 "Chorus" and 2 "Verse" are both at bar 3']);
});

// --- scenes (012/D5) ---

test("scenes: empty rows are dropped, numbering is 1-8, length is the longest play range", () => {
  const p = build({
    scenes: [
      { name: "A", clips: {} },
      { name: "B", clips: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)] } },
      { name: "C", clips: { Bass: [noteEvent(10000, 40)] } }, // only a note past the clip end
    ],
  });
  assert.deepEqual(p.scenes.map((s) => [s.number, s.name, s.clips.length, s.lengthBars]), [[2, "B", 2, 2]]);
  assert.equal(p.scenes[0]!.clips[0]!.scene, 2);
  assert.equal(resolveScene(p, "b")?.number, 2);
  assert.equal(resolveScene(p, "2")?.name, "B");
  assert.equal(resolveScene(p, "1"), undefined);
});

test("scenes: a clip with only automation is not content", () => {
  const p = build({ scenes: [{ name: "A", clips: { Bass: [autoEvent(0, 0.5)] } }] });
  assert.equal(p.scenes.length, 0);
});

test("scenes: more than 8 rows are read", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ name: `S${i + 1}`, clips: { Bass: [noteEvent(0, 40)] } }));
  const p = build({ scenes: rows });
  assert.deepEqual(p.scenes.map((s) => s.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(resolveScene(p, "10")?.name, "S10");
});

// --- fingerprint (012/D6) ---

const noteOf = (time: number, note: number, velocity = 64): Note => ({ time, note, length: 240, velocity, probability: 100, ratchet: 1, muted: false });
const range = { start: 0, end: 3840 };

test("fingerprint: equal content, different names and colours", () => {
  const p = build({ arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)] } });
  const [bass, sub] = [p.sequences[0]!.arrangement[1]!, p.sequences[0]!.arrangement[2]!];
  assert.notEqual(bass.fingerprint, "");
  assert.equal(bass.fingerprint, sub.fingerprint);
  assert.equal(bass.fingerprint.length, 16);
});

test("fingerprint: a changed velocity changes it, empty gives an empty string, events past the end are ignored", () => {
  const a = fingerprint([noteOf(0, 40, 64)], range);
  assert.notEqual(a, fingerprint([noteOf(0, 40, 65)], range));
  assert.equal(fingerprint([], range), "");
  assert.equal(fingerprint([noteOf(5000, 40)], range), "");
  assert.equal(a, fingerprint([noteOf(0, 40, 64), noteOf(5000, 41)], range));
});

test("fingerprint: automation is not part of it", () => {
  const p = build({ arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40), autoEvent(0, 0.5)], Kit: [autoEvent(0, 0.5)] } });
  const [bass, sub, pad] = ["Bass", "Sub", "Kit"].map((name) => seqOf(p).arrangement.find((c) => c.trackName === name)!) as [Clip, Clip, Clip];
  assert.equal(bass.fingerprint, sub.fingerprint);
  assert.equal(pad.fingerprint, "");
});

test("fingerprint: independent of the clip start", () => {
  assert.equal(fingerprint([noteOf(960, 40)], { start: 960, end: 5000 }), fingerprint([noteOf(0, 40)], range));
});

test("sameNotes: equal clips on two tracks, not different ones or empty ones", () => {
  const p = build({ arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)], Kit: [noteEvent(0, 36)] } });
  assert.deepEqual([...sameNotes(seqOf(p).arrangement)], [["Sub", "Bass"]]);
  const q = build({ arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 41)] } });
  assert.equal(sameNotes(seqOf(q).arrangement).size, 0);
  assert.equal(sameNotes([] as Clip[]).size, 0);
});

test("muted: the muted flag and velocity 0 both mark a note muted", () => {
  const muted = { ...noteEvent(960, 41), muted: true };
  const p = build({ arrange: { Bass: [noteEvent(0, 40), muted, noteEvent(1920, 42, 0)] } });
  const notes = seqOf(p).arrangement.find((c) => c.trackName === "Bass")!.notes;
  assert.deepEqual(notes.map((n) => [n.note, n.velocity, n.muted]), [[40, 64, false], [41, 64, true], [42, 0, true]]);
});

// --- Pad Perform and key (012/D11) ---

test("padPerform: mapped as is, absent for Chromatic or missing", () => {
  assert.deepEqual(build({ pad: { baseNote: "C#", scaleType: "Natural Minor", startOctave: 2 } }).padPerform, { root: "C#", scale: "Natural Minor" });
  assert.equal(build({ pad: { baseNote: "C#", scaleType: "Chromatic", startOctave: 2 } }).padPerform, undefined);
  assert.equal(build({ pad: {} }).padPerform, undefined);
});

test("scale table covers the usual scales", () => {
  assert.equal(Object.keys(SCALES).length, 12);
});

test("key: notes outside the scale with share, bars and tracks", () => {
  // C major; Bass plays C and one C# (a bar 3 note), Sub plays E twice
  const p = build({
    arrange: {
      Bass: [noteEvent(0, 48, 0.5, 960), noteEvent(3840 * 2, 49, 0.5, 960), noteEvent(3840 * 3, 49, 0.5, 960)],
      Sub: [noteEvent(0, 52, 0.5, 960), noteEvent(960, 52, 0.5, 960)],
      Kit: [noteEvent(0, 37, 0.5, 960)], // drums are ignored
    },
  });
  const facts = describeKey(p, seqOf(p));
  assert.equal(facts.scaleKnown, true);
  assert.equal(facts.outside.length, 1);
  const o = facts.outside[0]!;
  assert.equal(o.pitchClass, "C#");
  assert.ok(Math.abs(o.share - 2 / 5) < 1e-9);
  assert.deepEqual(o.bars, [[3, 4]]);
  assert.deepEqual(o.tracks, ["Bass"]);
});

test("key: an unrecognised root is reported as the root, not the scale", () => {
  const p = build({ pad: { baseNote: "H", scaleType: "Major", startOctave: 2 }, arrange: { Bass: [noteEvent(0, 49)] } });
  const facts = describeKey(p, seqOf(p));
  assert.equal(facts.rootKnown, false);
  assert.match(renderOverview(p), /root "H" is not recognised/);
  assert.doesNotMatch(renderOverview(p), /scale ".*" is not known/);
});

test("key: unknown scale, and no Pad Perform", () => {
  const unknown = build({ pad: { baseNote: "C", scaleType: "Hirajoshi", startOctave: 2 }, arrange: { Bass: [noteEvent(0, 49)] } });
  const f = describeKey(unknown, seqOf(unknown));
  assert.equal(f.scaleKnown, false);
  assert.deepEqual(f.outside, []);
  const none = build({ pad: { baseNote: "C", scaleType: "Chromatic" } });
  assert.equal(describeKey(none, seqOf(none)).declared, undefined);
  assert.match(renderOverview(none), /no key set in Pad Perform/);
  assert.match(renderOverview(none), /too few notes for an estimate/);
});

// --- selectRange (012/D13) ---

test("selectRange: locator by name, by slot, and the last locator runs to the end", () => {
  const p = build({ lengthBars: 20, locators: [{ bar: 0, name: "Intro" }, { bar: 8, name: "Drop" }] });
  const seq = seqOf(p);
  assert.deepEqual(selectRange(seq, { locator: "intro" }), { kind: "range", startBar: 1, endBar: 8, label: 'locator "Intro"', notice: undefined });
  assert.deepEqual(selectRange(seq, { locator: "DROP" }), { kind: "range", startBar: 9, endBar: 20, label: 'locator "Drop"', notice: undefined });
  const bySlot = selectRange(seq, { locator: "2" });
  assert.equal(bySlot.kind === "range" && bySlot.startBar, 9);
  assert.equal(selectRange(seq, { locator: "nope" }).kind, "error");
});

test("selectRange: a name wins over a slot number", () => {
  const p = build({ lengthBars: 20, locators: [{ bar: 0, name: "2" }, { bar: 8, name: "B" }] });
  const sel = selectRange(seqOf(p), { locator: "2" });
  assert.equal(sel.kind === "range" && sel.startBar, 1);
});

test("selectRange: duplicate names use the first with a notice", () => {
  const p = build({ lengthBars: 20, locators: [{ bar: 0, name: "X" }, { bar: 8, name: "x" }] });
  const sel = selectRange(seqOf(p), { locator: "x" });
  assert.ok(sel.kind === "range" && sel.notice);
});

test("selectRange: bars single, range, clamped, past the end, both options", () => {
  const seq = seqOf(build({ lengthBars: 20 }));
  assert.deepEqual(selectRange(seq, { bars: "17" }), { kind: "range", startBar: 17, endBar: 17, label: "" });
  assert.deepEqual(selectRange(seq, { bars: "17-32" }), { kind: "range", startBar: 17, endBar: 20, label: "" });
  assert.equal(selectRange(seq, { bars: "21" }).kind, "error");
  assert.equal(selectRange(seq, { bars: "x" }).kind, "error");
  assert.equal(selectRange(seq, { bars: "5-2" }).kind, "error");
  assert.equal(selectRange(seq, { bars: "1", locator: "a" }).kind, "error");
});

test("the sequence header names a bar range once", () => {
  const p = build({ lengthBars: 20 });
  const text = renderSequence(p, seqOf(p), selectRange(seqOf(p), { bars: "17-20" }) as ChosenRange);
  assert.match(text, /^## Sequence 1 "[^"]*" · bars 17–20 · /);
});

test("selectRange: only the combined options are a usage error", () => {
  const seq = seqOf(build({ lengthBars: 20 }));
  assert.deepEqual(selectRange(seq, { bars: "1", locator: "a" }), { kind: "error", message: "locator and bars cannot be combined.", invalid: true, usage: true });
  const missing = selectRange(seq, { locator: "nope" });
  assert.ok(missing.kind === "error" && !missing.usage);
});

test("selectRange: default is the whole sequence up to 16 bars, otherwise choose", () => {
  assert.deepEqual(selectRange(seqOf(build({ lengthBars: 16 }))), { kind: "range", startBar: 1, endBar: 16, label: "whole sequence" });
  assert.deepEqual(selectRange(seqOf(build({ lengthBars: 17 }))), { kind: "choose" });
});

// --- rendering ---

test("renderSequence: more than 16 bars without a range shows length and locators, no notes", () => {
  const p = build({ lengthBars: 32, locators: [{ bar: 0, name: "Intro" }, { bar: 16, name: "Drop" }], arrange: { Bass: [noteEvent(0, 40)] } });
  const text = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);
  assert.match(text, /32 bars/);
  assert.match(text, /1 "Intro" \(bars 1–16\)/);
  assert.match(text, /2 "Drop" \(bars 17–32\)/);
  assert.doesNotMatch(text, /Bar 1:/);
});

test("renderSequence: same notes are shown once; with --track Sub alone, Sub's notes are shown", () => {
  const p = build({ arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)] } });
  const all = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);
  assert.match(all, /### Sub .* 1 note\nSame notes as Bass \(shown above\)\.\n/);
  assert.equal(all.match(/Bar 1:/g)?.length, 1);
  const sub = p.tracks.find((t) => t.name === "Sub")!;
  const only = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange, [sub]);
  assert.match(only, /Same notes as Bass \(not selected\)\.\n[\s\S]*Bar 1:/);
});

test("renderSequence: one note is not '1 notes'", () => {
  const p = build({ arrange: { Bass: [noteEvent(0, 40)] } });
  assert.match(renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange), /### Bass .* 1 note\n/);
});

test("renderSequence: only notes inside the window, positions stay absolute", () => {
  const p = build({ lengthBars: 32, arrange: { Bass: [noteEvent(0, 40), noteEvent(3840 * 17, 41)] } });
  const text = renderSequence(p, seqOf(p), selectRange(seqOf(p), { bars: "18" }) as ChosenRange);
  assert.match(text, /Bar 18: 1 F/);
  assert.doesNotMatch(text, /Bar 1:/);
});

test("renderOverview and renderMaterial: notices and identical clips", () => {
  const p = build({
    lengthBars: 8,
    locators: [{ bar: 2, name: "A" }, { bar: 2, name: "B" }, { bar: 4, name: "7" }],
    scenes: [{ name: "S", clips: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)] } }],
  });
  const overview = renderOverview(p);
  assert.match(overview, /locators: A @3 · "7" @5/);
  assert.match(overview, /notice: locators 1 "A" and 2 "B" are both at bar 3/);
  assert.match(overview, /scene 1 "S" · 2 clips on Bass, Sub · 2 bars · Sub: same notes as Bass/);
  const material = renderMaterial(p, p.scenes[0]!);
  assert.match(material, /Same notes as Bass \(shown above\)/);
  assert.match(material, /### Bass .* 1 note\b/);
});

// --- real projects (samples/ is git-ignored) ---

const sample = (name: string) => new URL(`../samples/${name}.xpj`, import.meta.url).pathname;
const has = (name: string) => !existsSync(sample(name)) && `samples/${name}.xpj missing`;

test("real: Berlin-32-locators has six locators with their bars", { skip: has("Berlin-32-locators") }, () => {
  const p = loadProject(sample("Berlin-32-locators"));
  assert.equal(seqOf(p).lengthBars, 93);
  assert.deepEqual(seqOf(p).locators.map((l) => `${l.name}@${l.bar}`), ["Intro@1", "Bridge@9", "Chorus@19", "Verse@51", "5@72", "6@79"]);
  assert.match(renderOverview(p), /locators: Intro @1 · Bridge @9 · Chorus @19 · Verse @51 · "5" @72 · "6" @79/);
  assert.deepEqual(p.padPerform, { root: "C#", scale: "Natural Minor" });
  assert.deepEqual(p.scenes.map((s) => `${s.number}:${s.name}`), ["1:Chorus", "2:Verse", "3:Intro", "4:Bridge", "5:1"]);
  const range = selectRange(seqOf(p), { locator: "Chorus" });
  assert.deepEqual([range.kind, range.kind === "range" && range.startBar, range.kind === "range" && range.endBar], ["range", 19, 50]);
  assert.match(renderSequence(p, seqOf(p), range as ChosenRange), /### Bass-2/);
});

test("real: Berlin-35: Sub plays the same notes as Bass", { skip: has("Berlin-35") }, () => {
  const p = loadProject(sample("Berlin-35"));
  assert.deepEqual([...sameNotes(p.scenes.find((s) => s.number === 5)!.clips)], [["Sub", "Bass"]]);
});

test("real: Berlin-32 has named scenes and Pad Perform", { skip: has("Berlin-32") }, () => {
  const p = loadProject(sample("Berlin-32"));
  assert.deepEqual(p.scenes.map((s) => s.name), ["Chorus", "Verse", "Intro", "Bridge", "1"]);
  assert.equal(p.padPerform?.root, "C#");
  const material = renderMaterial(p, resolveScene(p, "2")!);
  assert.match(material, /## Scene 2 "Verse"/);
  assert.match(material, /Clip ".*" · bars 1–8/);
  assert.match(material, /\d+ automation events/);
  assert.match(material, /Grid: 16th notes/);
});

test("real: Berlin-28 has a long arrangement and D# natural minor", { skip: has("Berlin-28") }, () => {
  const p = loadProject(sample("Berlin-28"));
  assert.equal(seqOf(p).lengthBars, 47);
  assert.deepEqual(p.padPerform, { root: "D#", scale: "Natural Minor" });
  assert.equal(selectRange(seqOf(p)).kind, "choose");
});

// --- CLI exit codes ---

test("cli: exit codes", { skip: has("Berlin-35") }, () => {
  const run = (...args: string[]) => spawnSync("node", ["src/cli.ts", ...args], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  const file = "samples/Berlin-35.xpj";
  assert.equal(run("overview", file).status, 0);
  assert.equal(run("sequence", file, "--locator", "nope").status, 1);
  assert.equal(run("sequence", file, "--track", "nope").status, 1);
  assert.equal(run("material", file, "nope").status, 1);
  assert.equal(run("sequence", file, "--locator", "a", "--bars", "1").status, 2);
  assert.equal(run("bogus", file).status, 2);
});
