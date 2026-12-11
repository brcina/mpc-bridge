import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { parseProject, loadProject } from "../src/parse.ts";
import { pitchShift, shiftNotes } from "../src/model.ts";
import { fingerprint, sameNotes } from "../src/content.ts";
import { describeKey, fittingScales, keyTag, scaleNotes, SCALES } from "../src/theory.ts";
import { selectRange, type ChosenRange } from "../src/range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene } from "../src/render.ts";
import type { Clip, Note, PlayRange, Project } from "../src/model.ts";
import { fixture as sample } from "./fixture.ts";

const noteEvent = (time: number, note: number, velocity = 0.5, length = 240) => ({
  version: 2,
  time,
  type: 3,
  muted: false,
  note: { note, velocity, length, probability: 100, ratchet: 1 },
});
const autoEvent = (time: number, value: number) => ({
  time,
  type: 1,
  automation: { parameter: 114, value, note: 256 },
});

const rawClip = (events: unknown[], extra: Record<string, unknown> = {}) => ({
  name: "Clip",
  startPulses: 0,
  endPulses: 7680,
  loop: false,
  eventList: { events },
  ...extra,
});

const pad = (n: number) => String(n).padStart(2, "0");
const track = (name: string, type = 3) => ({ name, program: { name, type } });

interface Build {
  locators?: { bar: number; name: string }[];
  lengthBars?: number;
  arrange?: Record<string, unknown[]>;
  scenes?: { name: string; clips: Record<string, unknown[]> }[];
  /** `null` leaves the Pad Perform block out of the file. */
  pad?: Record<string, unknown> | null;
  seqName?: string;
}

function build(b: Build = {}): Project {
  const names = ["Kit", "Bass", "Sub"];
  const slots = Array.from({ length: 6 }, (_, i) => b.locators?.[i]);
  const data = {
    tracks: [track("Kit", 0), track("Bass"), track("Sub")],
    padPerformSettings: b.pad === null ? undefined : (b.pad ?? { baseNote: "C", scaleType: "Major", startOctave: 2 }),
    sequences: [
      {
        key: 0,
        value: {
          name: b.seqName ?? "Seq",
          lengthBars: b.lengthBars ?? 4,
          lengthPulses: (b.lengthBars ?? 4) * 3840,
          locators: {
            positions: slots.map((l) => ({ bar: l ? l.bar : -1, beat: 0, pulse: 0 })),
            names: slots.map((l, i) => l?.name ?? String(i + 1)),
            colours: slots.map(() => 0),
          },
          trackClipMaps: [
            names.map((key) => ({
              key,
              value: rawClip(b.arrange?.[key] ?? [], { endPulses: 3840 * (b.lengthBars ?? 4) }),
            })),
          ],
        },
      },
    ],
    sharedClipMatrixData: Array.from({ length: Math.max(8, b.scenes?.length ?? 0) }, (_, i) => {
      const s = b.scenes?.[i];
      return {
        name: s?.name ?? String(i + 1),
        optionalColour: 0,
        clips: names.map((key) => ({ key, value: rawClip(s?.clips[key] ?? []) })),
      };
    }),
  };
  return parseProject({
    header: { magic: "ACVS", firmware: "3.10.1.12", objectType: "", encoding: "json", platform: "" },
    data,
  });
}

const seqOf = (p: Project) => p.sequences[0]!;

// --- locators (012/D3, D4) ---

test("locators: none", () => {
  assert.deepEqual(seqOf(build()).locators, []);
});

test("locators: 0-based file bars become 1-based, sorted by bar; past the end is ignored", () => {
  const p = build({
    lengthBars: 8,
    locators: [
      { bar: 5, name: "Drop" },
      { bar: 0, name: "Intro" },
      { bar: 8, name: "Gone" },
      { bar: 20, name: "Gone 2" },
    ],
  });
  assert.deepEqual(seqOf(p).locators, [
    { name: "Intro", bar: 1, slot: 2 },
    { name: "Drop", bar: 6, slot: 1 },
  ]);
  assert.deepEqual(seqOf(p).locatorNotices, []);
});

test("locators: two on the same bar give a notice and the lower slot wins", () => {
  const p = build({
    lengthBars: 8,
    locators: [
      { bar: 2, name: "Chorus" },
      { bar: 2, name: "Verse" },
    ],
  });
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
  assert.deepEqual(
    p.scenes.map((s) => [s.number, s.name, s.clips.length, s.lengthBars]),
    [[2, "B", 2, 2]],
  );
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
  assert.deepEqual(
    p.scenes.map((s) => s.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(resolveScene(p, "10")?.name, "S10");
});

// --- fingerprint (012/D6) ---

const noteOf = (time: number, note: number, velocity = 64): Note => ({
  time,
  note,
  length: 240,
  velocity,
  probability: 100,
  ratchet: 1,
  muted: false,
});
const range: PlayRange = { kind: "once", start: 0, end: 3840 };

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
  const p = build({
    arrange: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40), autoEvent(0, 0.5)], Kit: [autoEvent(0, 0.5)] },
  });
  const [bass, sub, pad] = ["Bass", "Sub", "Kit"].map((name) =>
    seqOf(p).arrangement.find((c) => c.trackName === name)!,
  ) as [Clip, Clip, Clip];
  assert.equal(bass.fingerprint, sub.fingerprint);
  assert.equal(pad.fingerprint, "");
});

test("fingerprint: a shifted copy or another playback is not the same (019/D5)", () => {
  const shifted: PlayRange = { kind: "once", start: 960, end: 3840 + 960 };
  assert.notEqual(fingerprint([noteOf(960, 40)], shifted), fingerprint([noteOf(0, 40)], range));
  const looped: PlayRange = { kind: "looped", start: 0, loopStart: 0, loopEnd: 3840 };
  assert.notEqual(fingerprint([noteOf(0, 40)], looped), fingerprint([noteOf(0, 40)], range));
  const later: PlayRange = { kind: "looped", start: 1920, loopStart: 0, loopEnd: 3840 };
  assert.notEqual(fingerprint([noteOf(0, 40)], later), fingerprint([noteOf(0, 40)], looped));
  assert.equal(fingerprint([noteOf(0, 40)], looped), fingerprint([noteOf(0, 40)], { ...looped }));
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
  assert.deepEqual(
    notes.map((n) => [n.note, n.velocity, n.muted]),
    [
      [40, 64, false],
      [41, 64, true],
      [42, 0, true],
    ],
  );
});

// --- Pad Perform and key (012/D11) ---

test("padPerform: mapped as is, absent for Chromatic or missing", () => {
  assert.deepEqual(build({ pad: { baseNote: "C#", scaleType: "Natural Minor", startOctave: 2 } }).padPerform, {
    root: "C#",
    scale: "Natural Minor",
  });
  assert.equal(build({ pad: { baseNote: "C#", scaleType: "Chromatic", startOctave: 2 } }).padPerform, undefined);
  assert.equal(build({ pad: {} }).padPerform, undefined);
});

test("020/D1, 023/D4: a missing Pad Perform block is reported as unknown, Chromatic as unknown too", () => {
  const missing = build({ pad: null });
  assert.equal(missing.padPerform, undefined);
  assert.equal(missing.padPerformMissing, true);
  assert.match(renderOverview(missing), /key unknown: Pad Perform settings missing in the file/);
  assert.doesNotMatch(renderOverview(missing), /no key set/);
  assert.equal(build({ pad: { baseNote: "C#" } }).padPerformMissing, true);
  const chromatic = build({ pad: { baseNote: "C", scaleType: "Chromatic", startOctave: 2 } });
  assert.equal(chromatic.padPerformMissing, false);
  assert.equal(chromatic.padPerformChromatic, true);
  assert.match(
    renderOverview(chromatic),
    /key unknown: Pad Perform saved as Chromatic, which the MPC also stores for Blues, Flamenco, Gypsy, Hungarian Gypsy, Persian, Major Bebop and Whole Tone\n/,
  );
});

test("023/D5: the scale table holds the MPC's saved scales and the six recorded from its pads", () => {
  assert.equal(Object.keys(SCALES).length, 19);
  assert.deepEqual(SCALES["Aeolian"], SCALES["Natural Minor"]);
  assert.deepEqual(SCALES["Hungarian Gypsy"], [0, 2, 3, 6, 7, 8, 11]);
  assert.deepEqual(SCALES["Major Bebop"], [0, 2, 4, 5, 7, 8, 9, 11]);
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
  const p = build({
    pad: { baseNote: "H", scaleType: "Major", startOctave: 2 },
    arrange: { Bass: [noteEvent(0, 49)] },
  });
  const facts = describeKey(p, seqOf(p));
  assert.equal(facts.rootKnown, false);
  assert.match(renderOverview(p), /root "H" is not recognised/);
  assert.doesNotMatch(renderOverview(p), /scale ".*" is not known/);
});

test("key: unknown scale, and no Pad Perform", () => {
  const unknown = build({
    pad: { baseNote: "C", scaleType: "Hirajoshi", startOctave: 2 },
    arrange: { Bass: [noteEvent(0, 49)] },
  });
  const f = describeKey(unknown, seqOf(unknown));
  assert.equal(f.scaleKnown, false);
  assert.deepEqual(f.outside, []);
  const none = build({ pad: { baseNote: "C", scaleType: "Chromatic" } });
  assert.equal(describeKey(none, seqOf(none)).declared, undefined);
  assert.match(renderOverview(none), /key unknown: Pad Perform saved as Chromatic/);
  assert.match(renderOverview(none), /too few notes for an estimate/);
});

// --- selectRange (012/D13) ---

test("selectRange: locator by name, by slot, and the last locator runs to the end", () => {
  const p = build({
    lengthBars: 20,
    locators: [
      { bar: 0, name: "Intro" },
      { bar: 8, name: "Drop" },
    ],
  });
  const seq = seqOf(p);
  assert.deepEqual(selectRange(seq, { locator: "intro" }), {
    kind: "range",
    startBar: 1,
    endBar: 8,
    label: 'locator "Intro"',
    notice: undefined,
  });
  assert.deepEqual(selectRange(seq, { locator: "DROP" }), {
    kind: "range",
    startBar: 9,
    endBar: 20,
    label: 'locator "Drop"',
    notice: undefined,
  });
  const bySlot = selectRange(seq, { locator: "2" });
  assert.equal(bySlot.kind === "range" && bySlot.startBar, 9);
  assert.equal(selectRange(seq, { locator: "nope" }).kind, "error");
});

test("selectRange: a name wins over a slot number", () => {
  const p = build({
    lengthBars: 20,
    locators: [
      { bar: 0, name: "2" },
      { bar: 8, name: "B" },
    ],
  });
  const sel = selectRange(seqOf(p), { locator: "2" });
  assert.equal(sel.kind === "range" && sel.startBar, 1);
});

test("selectRange: duplicate names use the first with a notice", () => {
  const p = build({
    lengthBars: 20,
    locators: [
      { bar: 0, name: "X" },
      { bar: 8, name: "x" },
    ],
  });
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
  assert.deepEqual(selectRange(seq, { bars: "1", locator: "a" }), {
    kind: "error",
    message: "locator and bars cannot be combined.",
    invalid: true,
    usage: true,
  });
  const missing = selectRange(seq, { locator: "nope" });
  assert.ok(missing.kind === "error" && !missing.usage);
});

test("selectRange: default is the whole sequence up to 16 bars, otherwise choose", () => {
  assert.deepEqual(selectRange(seqOf(build({ lengthBars: 16 }))), {
    kind: "range",
    startBar: 1,
    endBar: 16,
    label: "whole sequence",
  });
  assert.deepEqual(selectRange(seqOf(build({ lengthBars: 17 }))), { kind: "choose" });
});

// --- rendering ---

test("renderSequence: more than 16 bars without a range shows length and locators, no notes", () => {
  const p = build({
    lengthBars: 32,
    locators: [
      { bar: 0, name: "Intro" },
      { bar: 16, name: "Drop" },
    ],
    arrange: { Bass: [noteEvent(0, 40)] },
  });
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
    locators: [
      { bar: 2, name: "A" },
      { bar: 2, name: "B" },
      { bar: 4, name: "7" },
    ],
    scenes: [{ name: "S", clips: { Bass: [noteEvent(0, 40)], Sub: [noteEvent(0, 40)] } }],
  });
  const overview = renderOverview(p);
  assert.match(overview, /locators: A @3 · "7" @5/);
  assert.match(overview, /notice: locators 1 "A" and 2 "B" are both at bar 3/);
  assert.match(overview, /scene 1 "S" · 2 clips on Bass, Sub · longest clip 2 bars · Sub: same notes as Bass/);
  const material = renderMaterial(p, p.scenes[0]!);
  assert.match(material, /Same notes as Bass \(shown above\)/);
  assert.match(material, /### Bass .* 1 note\b/);
});

// --- real projects (test/fixtures/) ---

test("real: Berlin-32-locators has six locators with their bars", () => {
  const p = loadProject(sample("Berlin-32-locators"));
  assert.equal(seqOf(p).lengthBars, 93);
  assert.deepEqual(
    seqOf(p).locators.map((l) => `${l.name}@${l.bar}`),
    ["Intro@1", "Bridge@9", "Chorus@19", "Verse@51", "5@72", "6@79"],
  );
  assert.match(renderOverview(p), /locators: Intro @1 · Bridge @9 · Chorus @19 · Verse @51 · "5" @72 · "6" @79/);
  assert.deepEqual(p.padPerform, { root: "C#", scale: "Natural Minor" });
  assert.deepEqual(
    p.scenes.map((s) => `${s.number}:${s.name}`),
    ["1:Chorus", "2:Verse", "3:Intro", "4:Bridge", "5:1"],
  );
  const range = selectRange(seqOf(p), { locator: "Chorus" });
  assert.deepEqual(
    [range.kind, range.kind === "range" && range.startBar, range.kind === "range" && range.endBar],
    ["range", 19, 50],
  );
  assert.match(renderSequence(p, seqOf(p), range as ChosenRange), /### Bass-2/);
});

test("real: Berlin-35: Sub plays the same notes as Bass", () => {
  const p = loadProject(sample("Berlin-35"));
  assert.deepEqual([...sameNotes(p.scenes.find((s) => s.number === 5)!.clips)], [["Sub", "Bass"]]);
});

test("real: Berlin-32 has named scenes and Pad Perform", () => {
  const p = loadProject(sample("Berlin-32"));
  assert.deepEqual(
    p.scenes.map((s) => s.name),
    ["Chorus", "Verse", "Intro", "Bridge", "1"],
  );
  assert.equal(p.padPerform?.root, "C#");
  const material = renderMaterial(p, resolveScene(p, "2")!);
  assert.match(material, /## Scene 2 "Verse"/);
  assert.match(material, /Clip ".*" · bars 1–8/);
  assert.match(material, /\d+ automation events/);
  assert.match(material, /Grid: 16th notes/);
});

test("real: Berlin-28 has a long arrangement and D# natural minor", () => {
  const p = loadProject(sample("Berlin-28"));
  assert.equal(seqOf(p).lengthBars, 47);
  assert.deepEqual(p.padPerform, { root: "D#", scale: "Natural Minor" });
  assert.equal(selectRange(seqOf(p)).kind, "choose");
});

// --- CLI exit codes ---

test("cli: exit codes", () => {
  const run = (...args: string[]) =>
    spawnSync("node", ["src/cli.ts", ...args], { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" });
  const file = sample("Berlin-35");
  assert.equal(run("overview", file).status, 0);
  assert.equal(run("sequence", file, "--locator", "nope").status, 1);
  assert.equal(run("sequence", file, "--track", "nope").status, 1);
  assert.equal(run("material", file, "nope").status, 1);
  assert.equal(run("sequence", file, "--locator", "a", "--bars", "1").status, 2);
  assert.equal(run("bogus", file).status, 2);
});

// --- sounding pitch (015) ---

interface RawT {
  name: string;
  type?: number;
  transposition?: number;
  velocityScale?: number;
  plugin?: string;
  keygroupTranspose?: number;
  mute?: boolean;
  notes?: number[];
}

/** Song with one clip per track (all notes at time 0, one bar), a sequence transpose and Pad Perform. */
function buildShifted(
  tracks: RawT[],
  opts: { seqTranspose?: number; pad?: Record<string, unknown> | null } = {},
): Project {
  const clipOf = (t: RawT) =>
    rawClip(
      (t.notes ?? []).map((n) => noteEvent(0, n, 0.5, 960)),
      { endPulses: 3840 },
    );
  const data = {
    tracks: tracks.map((t) => ({
      name: t.name,
      transposition: t.transposition,
      velocityScale: t.velocityScale,
      mute: t.mute,
      program: {
        name: t.name,
        type: t.type ?? 3,
        ...(t.plugin && { plugin: { plugin: { description: { name: t.plugin }, presetName: "" } } }),
        ...(t.keygroupTranspose !== undefined && { keygroup: { transpose: t.keygroupTranspose } }),
      },
    })),
    padPerformSettings:
      opts.pad === null
        ? { baseNote: "C", scaleType: "Chromatic" }
        : (opts.pad ?? { baseNote: "C", scaleType: "Major" }),
    sequences: [
      {
        key: 0,
        value: {
          name: "Seq",
          lengthBars: 1,
          lengthPulses: 3840,
          transposition: opts.seqTranspose,
          locators: { positions: [], names: [], colours: [] },
          trackClipMaps: [tracks.map((t) => ({ key: t.name, value: clipOf(t) }))],
        },
      },
    ],
    sharedClipMatrixData: [{ name: "S", clips: tracks.map((t) => ({ key: t.name, value: clipOf(t) })) }],
  };
  return parseProject({
    header: { magic: "ACVS", firmware: "3.10.1.12", objectType: "", encoding: "json", platform: "" },
    data,
  });
}

const full = (p: Project) => renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);

test("pitchShift: one rule per track kind", () => {
  const p = buildShifted(
    [
      { name: "Kit", type: 0, transposition: 5 },
      { name: "DrumSynth", plugin: "DrumSynth:Multi", transposition: 5 },
      { name: "Plug", plugin: "Hype", transposition: 12 },
      { name: "Key", type: 1, transposition: 3, keygroupTranspose: 12 },
      { name: "Midi", type: 4, transposition: 2 },
      { name: "Cv", type: 5 },
      { name: "Aud", type: 6, transposition: 7 },
    ],
    { seqTranspose: 16 },
  );
  const shifts = Object.fromEntries(p.tracks.map((t) => [t.name, pitchShift(t, seqOf(p))]));
  assert.deepEqual(shifts.Kit, { semitones: 0 });
  assert.deepEqual(shifts.DrumSynth, { semitones: 0 });
  assert.deepEqual(shifts.Plug, { semitones: 28, unread: "plugin" });
  assert.deepEqual(shifts.Key, { semitones: 31, unread: "keygroup" });
  assert.deepEqual(shifts.Midi, { semitones: 18, unread: "external" });
  assert.deepEqual(shifts.Cv, { semitones: 16, unread: "external" });
  assert.deepEqual(shifts.Aud, { semitones: 0 });
  const other = buildShifted([{ name: "Ret", type: 7, transposition: 5 }], { seqTranspose: 16 });
  assert.deepEqual(pitchShift(other.tracks[0]!, seqOf(other)), { semitones: 0 });
  assert.equal(pitchShift(p.tracks[2]!).semitones, 12);
  assert.equal(p.tracks[3]!.keygroupTranspose, 12);
  assert.equal(p.tracks[0]!.keygroupTranspose, 0);
});

test("pitchShift: keygroup +3 with Global +12 gives +15", () => {
  const p = buildShifted([{ name: "Key", type: 1, transposition: 3, keygroupTranspose: 12, notes: [60] }]);
  assert.equal(pitchShift(p.tracks[0]!, seqOf(p)).semitones, 15);
  assert.match(full(p), /### Key · Keygroup · transpose \+15 \(chords and key include it\)/);
});

test("pitchShift: missing fields default to 0 and 1; shiftNotes copies", () => {
  const p = buildShifted([{ name: "Plug", plugin: "Hype" }]);
  assert.equal(seqOf(p).transposition, 0);
  assert.equal(p.tracks[0]!.velocityScale, 1);
  const notes = [noteOf(0, 60)];
  assert.equal(shiftNotes(notes, 2)[0]!.note, 62);
  assert.equal(notes[0]!.note, 60);
});

test("015: C E G at +2 is named D major; the key line is the same in overview, sequence and material", () => {
  const p = buildShifted([{ name: "Keys", plugin: "Hype", transposition: 2, notes: [60, 64, 67] }], { pad: null });
  assert.match(full(p), /\[C3 E3 G3\] D 1\/4/);
  assert.match(full(p), /Range C3–G3, sounds D3–A3 · pitch classes by weight: D F# A · sounds like D major/);
  const est = "estimate from notes: D major";
  assert.ok(full(p).includes(est));
  assert.ok(renderOverview(p).includes(est));
  assert.ok(renderMaterial(p, p.scenes[0]!).includes(est));
});

test("015: track and sequence transpose add up; a plain track has no transpose or velocity part", () => {
  const p = buildShifted(
    [
      { name: "Keys", plugin: "Hype", transposition: 12, notes: [60] },
      { name: "Bass", plugin: "Hype", notes: [40] },
    ],
    { seqTranspose: 16 },
  );
  const text = full(p);
  assert.match(text, /### Keys · Plugin Hype · transpose \+28 \(chords and key include it\) · 1 note/);
  assert.match(text, /### Bass · Plugin Hype · transpose \+16 /);
  const plain = buildShifted([{ name: "Bass", plugin: "Hype", notes: [40] }]);
  assert.match(full(plain), /### Bass · Plugin Hype · 1 note\nRange E1 · /);
  assert.doesNotMatch(full(plain), /transpose|velocity/);
});

test("015: drum kit and drum plugin show no transpose in a shifted sequence", () => {
  const p = buildShifted(
    [
      { name: "Kit", type: 0, transposition: 3, notes: [36] },
      { name: "Synth", plugin: "DrumSynth:Multi", notes: [36] },
    ],
    { seqTranspose: 16 },
  );
  assert.doesNotMatch(full(p), /transpose/);
  assert.doesNotMatch(full(p), /Pitch not read/);
  assert.doesNotMatch(renderOverview(p), /transpose|Pitch not read/);
  // key line and drum grid do not depend on the sequence transpose, with a plugin track present
  const drumPart = (seqTranspose: number) => {
    const q = buildShifted(
      [
        { name: "Kit", type: 0, notes: [36] },
        { name: "Synth", plugin: "DrumSynth:Multi", notes: [38] },
        { name: "Plug", plugin: "Hype", notes: [60] },
      ],
      { seqTranspose },
    );
    const lines = full(q).split("\n");
    const block = (name: string) => {
      const i = lines.findIndex((l) => l.startsWith(`### ${name} `));
      const end = lines.findIndex((l, j) => j > i && l.startsWith("### "));
      return lines.slice(i, end < 0 ? undefined : end).join("\n");
    };
    return { kit: block("Kit"), synth: block("Synth") };
  };
  // the drums add nothing to the key line: with them it equals the line of the plugin track alone, at any transpose
  const keyLineOf = (seqTranspose: number, drums: boolean) => {
    const plug = { name: "Plug", plugin: "Hype", notes: [60, 64, 67, 69] };
    const kit = [
      { name: "Kit", type: 0, notes: [37, 42] },
      { name: "Synth", plugin: "DrumSynth:Multi", notes: [39] },
    ];
    const q = buildShifted(drums ? [...kit, plug] : [plug], { seqTranspose });
    return full(q)
      .split("\n")
      .find((l) => l.startsWith("Whole sequence"));
  };
  for (const t of [0, 16]) {
    assert.ok(keyLineOf(t, true));
    assert.equal(keyLineOf(t, true), keyLineOf(t, false));
  }
  const a = drumPart(0),
    b = drumPart(16);
  assert.equal(b.kit, a.kit);
  assert.equal(b.synth, a.synth);
  assert.match(a.kit, /Grid|\|/);
});

test("015/AC4: keygroup and MIDI tracks at transposition 0 and velocity 1 look as before", () => {
  const p = buildShifted([
    { name: "Key", type: 1, transposition: 0, velocityScale: 1, notes: [60] },
    { name: "Midi", type: 4, transposition: 0, velocityScale: 1, notes: [62] },
  ]);
  const text = full(p);
  assert.match(text, /### Key · Keygroup · 1 note\nRange C3 · /);
  assert.match(text, /### Midi · MIDI · 1 note\nRange D3 · /);
  assert.doesNotMatch(text, /transpose|velocity|sounds /);
});

test("015: velocity under 0.5 % rounding to 100 % is not shown", () => {
  const p = buildShifted([
    { name: "Kit", type: 0, velocityScale: 0.996, notes: [36] },
    { name: "Plug", plugin: "Hype", velocityScale: 1.004, notes: [40] },
  ]);
  assert.doesNotMatch(full(p), /velocity/);
  const q = buildShifted([{ name: "Kit", type: 0, velocityScale: 0.99, notes: [36] }]);
  assert.match(full(q), /velocity 99%/);
  const r = buildShifted([{ name: "Kit", type: 0, velocityScale: 1.5, notes: [36] }]);
  assert.match(full(r), /velocity 150%/);
});

test("015: velocity is shown in percent, midiMonitorable nowhere", () => {
  const p = buildShifted([{ name: "Kit", type: 0, velocityScale: 0.7, notes: [36] }]);
  assert.match(full(p), /### Kit · Drum kit, 0 pads · velocity 70% · 1 note/);
  assert.doesNotMatch(full(p), /midiMonitorable/);
});

test("015/D9: a non-octave shift outside Pad Perform is reported and warned about, an octave is not", () => {
  const pad = { baseNote: "D#", scaleType: "Natural Minor" };
  const p = buildShifted(
    [
      { name: "A", plugin: "Hype", transposition: 1, notes: [63, 66, 70] },
      { name: "B", plugin: "Hype", transposition: 12, notes: [63, 66, 70] },
    ],
    { pad },
  );
  const text = full(p);
  assert.match(text, /outside the scale: .*; A\)/);
  assert.equal(text.match(/is not whole octaves/g)?.length, 1);
  assert.match(text, /### A .*\nTranspose \+1 is not whole octaves: pads in the Pad Perform scale sound outside it\./);
  assert.doesNotMatch(text, /Transpose \+12/);
  const none = buildShifted([{ name: "A", plugin: "Hype", transposition: 1, notes: [63] }], { pad: null });
  assert.doesNotMatch(full(none), /whole octaves/);
});

test("015/D5, D7: one 'Pitch not read' line per result, only shown tracks, none when nothing is unread", () => {
  const p = buildShifted([
    { name: "Bass", plugin: "Hype", notes: [40] },
    { name: "Keys", plugin: "Hype", mute: true, notes: [40] },
    { name: "Key", type: 1, notes: [40] },
    { name: "Midi", type: 4, notes: [40] },
    { name: "Kit", type: 0, notes: [36] },
  ]);
  const line = "Pitch not read: shifts inside plugins (Bass, Keys) · keygroup tuning (Key) · external gear (Midi)";
  assert.equal(
    full(p)
      .split("\n")
      .filter((l) => l.startsWith("Pitch not read")).length,
    1,
  );
  assert.ok(full(p).split("\n").includes(line));
  assert.ok(renderOverview(p).split("\n").includes(line));
  assert.ok(renderMaterial(p, p.scenes[0]!).split("\n").includes(line));
  const narrow = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange, [p.tracks[1]!, p.tracks[4]!]);
  assert.ok(narrow.includes("Pitch not read: shifts inside plugins (Keys)\n"), narrow);
  assert.doesNotMatch(narrow, /keygroup/);
  const none = buildShifted([
    { name: "Kit", type: 0, notes: [36] },
    { name: "Aud", type: 6, notes: [60] },
  ]);
  assert.match(full(none), /### Aud /);
  assert.doesNotMatch(full(none), /Pitch not read/);
  assert.doesNotMatch(renderOverview(none), /Pitch not read/);
});

test("015/D8: same notes with different shifts say so", () => {
  const tracks = (sub: number) => [
    { name: "Bass", plugin: "Hype", transposition: -13, notes: [49] },
    { name: "Sub", plugin: "Hype", transposition: sub, notes: [49] },
  ];
  const p = buildShifted(tracks(-12));
  assert.match(renderOverview(p), /Sub: same notes as Bass, but transpose -12 vs -13/);
  assert.match(full(p), /Same notes as Bass \(shown above\), but transpose -12 vs -13\./);
  assert.match(renderMaterial(p, p.scenes[0]!), /Same notes as Bass \(shown above\), but transpose -12 vs -13\./);
  const equal = buildShifted(tracks(-13));
  assert.doesNotMatch(renderOverview(equal), /but transpose/);
  assert.match(full(equal), /Same notes as Bass \(shown above\)\./);
});

test("015: the track tags of each sequence block in the overview use that sequence's transpose", () => {
  const p = buildShifted([
    { name: "Plug", plugin: "Hype", transposition: 12, notes: [60] },
    { name: "Kit", type: 0, notes: [36] },
  ]);
  const a = { ...seqOf(p), transposition: 0 };
  const b = { ...a, index: 1, name: "B", transposition: 16 };
  p.sequences = [a, b];
  const lines = renderOverview(p).split("\n");
  const tagsOf = (name: string) => lines[lines.findIndex((l) => l.includes(`"${name}"`)) + 1]!;
  assert.match(tagsOf("Seq"), /Plug \(.*transpose \+12/);
  assert.match(tagsOf("B"), /Plug \(.*transpose \+28/);
});

test("015/D10: the overview track tag carries the shift", () => {
  const p = buildShifted([{ name: "Pad", plugin: "OPx-4", transposition: 24, notes: [63] }]);
  assert.match(renderOverview(p), /Pad \(OPx-4, transpose \+24\)/);
});

test("real 015: Berlin-34 Pad and Keys", () => {
  const p = loadProject(sample("Berlin-34"));
  const text = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);
  assert.match(text, /### Pad · Plugin OPx-4 · .*transpose \+24 \(chords and key include it\) · \d+ notes?/);
  assert.match(text, /### Keys · .*transpose \+12 \(chords and key include it\)/);
  // Keys: written D#0–A#0, +12
  assert.match(text, /### Keys · [^\n]*\n(?:[^\n]*\n)*?Range D#0–A#0, sounds D#1–A#1/);
  const scene = renderMaterial(p, resolveScene(p, 2)!);
  assert.ok(
    scene.includes('### Pad · Plugin OPx-4 · preset "Osmocoat" · transpose +24 (chords and key include it) · 30 notes'),
    scene,
  );
  assert.match(scene, /Range D#0–A#0, sounds D#2–A#2/);
  const overview = renderOverview(p);
  assert.match(overview, /Pad \(.*transpose \+24.*\)/);
  assert.match(overview, /Keys \(.*transpose \+12.*\)/);
});

test("real 015: Berlin-35 Bass, Sub, Lead and the shifted estimate", () => {
  const p = loadProject(sample("Berlin-35"));
  const text = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);
  assert.match(text, /### Bass · .*transpose -13 /);
  assert.match(text, /### Sub · .*transpose -12 /);
  assert.match(text, /### Lead · .*transpose \+12 /);
  assert.match(text, /Same notes as Bass \(shown above\), but transpose -12 vs -13\./);
  assert.match(renderOverview(p), /Sub: same notes as Bass, but transpose -12 vs -13/);
  // bars 5–8 of the Arrange play too (019/D3): 0.62 with bars 1–4 only
  assert.match(text, /estimate from notes: C# minor \(.*fit 0\.63\)/);
});

test("023/D8: keyTag reads [root scale] from a name, case and spaces aside", () => {
  assert.deepEqual(keyTag("Verse [C# Hungarian Gypsy]"), { key: { root: "C#", scale: "Hungarian Gypsy" } });
  // the MPC's keyboard has no square brackets: ## marks a tag too, a sharp root inside is fine
  assert.deepEqual(keyTag("Intro ##D# Hungarian Gypsy##"), { key: { root: "D#", scale: "Hungarian Gypsy" } });
  assert.deepEqual(keyTag("##F# major## take 2"), { key: { root: "F#", scale: "Major" } });
  assert.deepEqual(keyTag("Intro ##D# Hungarian Gipsy##"), {
    error: 'key tag "##D# Hungarian Gipsy##" not read: expected ##root scale## with a scale from the Pad Perform list',
  });
  assert.equal(keyTag("Intro ##D# Hungarian Gypsy"), undefined);
  // the space after the root is optional
  assert.deepEqual(keyTag("Intro ##D#Hungarian Gypsy##"), { key: { root: "D#", scale: "Hungarian Gypsy" } });
  assert.deepEqual(keyTag("##CMajor##"), { key: { root: "C", scale: "Major" } });
  assert.deepEqual(keyTag("##EbMajor##"), { key: { root: "Eb", scale: "Major" } });
  assert.deepEqual(keyTag("##EBlues##"), { key: { root: "E", scale: "Blues" } });
  assert.deepEqual(keyTag("##Ebblues##"), { key: { root: "Eb", scale: "Blues" } });
  assert.deepEqual(keyTag("##E#Major##"), {
    error: 'key tag "##E#Major##" not read: expected ##root scale## with a scale from the Pad Perform list',
  });
  assert.deepEqual(keyTag("Bridge [a  dorian]"), { key: { root: "A", scale: "Dorian" } });
  assert.deepEqual(keyTag("Chorus [Eb Major]"), { key: { root: "Eb", scale: "Major" } });
  assert.equal(keyTag("Late Night Blues"), undefined);
  assert.deepEqual(keyTag("Bridge [A Dorien]"), {
    error: 'key tag "[A Dorien]" not read: expected ##root scale## with a scale from the Pad Perform list',
  });
  assert.deepEqual(keyTag("Take [2]"), {
    error: 'key tag "[2]" not read: expected ##root scale## with a scale from the Pad Perform list',
  });
  assert.deepEqual(keyTag("X [H Major]"), {
    error: 'key tag "[H Major]" not read: expected ##root scale## with a scale from the Pad Perform list',
  });
});

test("023/D8: a tag in a scene or sequence name sets that line's key before Pad Perform", () => {
  const notes = [noteEvent(0, 60), noteEvent(960, 62), noteEvent(1920, 63)];
  const p = build({
    seqName: "Verse [D Dorian]",
    pad: { baseNote: "C", scaleType: "Chromatic", startOctave: 2 },
    arrange: { Bass: notes },
    scenes: [
      { name: "Bridge ##C Natural Minor##", clips: { Bass: notes } },
      { name: "Intro [C Dorien]", clips: { Bass: notes } },
      { name: "Late Night Blues", clips: { Bass: notes } },
    ],
  });
  const scene = (i: number) => renderMaterial(p, p.scenes[i]!).split("\n")[1]!;
  assert.match(
    scene(0),
    /^Whole scene: key C Natural Minor \(scene name: C D D# F G G# A#\) · no notes outside the scale/,
  );
  assert.match(
    scene(1),
    /^Whole scene: key tag "\[C Dorien\]" not read: expected ##root scale## with a scale from the Pad Perform list · key unknown: Pad Perform saved as Chromatic/,
  );
  assert.match(scene(2), /^Whole scene: key unknown: Pad Perform saved as Chromatic/);
  const seq = renderSequence(p, seqOf(p), selectRange(seqOf(p)) as ChosenRange);
  // D Dorian has no D#: the note 63 is outside
  assert.match(seq, /Whole sequence: key D Dorian \(sequence name: D E F G A B C\) · outside the scale: D# /);
  // the project line keeps Pad Perform; the overview's line for the sequence uses its tag
  const overview = renderOverview(p);
  assert.match(overview.split("\n")[0]!, /key unknown: Pad Perform saved as Chromatic/);
  assert.match(overview, /\n {5}key D Dorian \(sequence name: D E F G A B C\) · outside the scale: D# /);
  const bad = renderOverview(build({ seqName: "Verse [D Dorien]", arrange: { Bass: notes } }));
  assert.match(
    bad,
    /\n {5}key tag "\[D Dorien\]" not read: expected ##root scale## with a scale from the Pad Perform list · /,
  );
});

test("023/D9: fittingScales lists every scale and root holding all notes, common scales first", () => {
  const n = (...pcs: number[]) =>
    pcs.map((pc) => ({
      time: 0,
      note: 60 + pc,
      velocity: 100,
      length: 240,
      probability: 100,
      ratchet: 1,
      muted: false,
    }));
  const fits = fittingScales(n(0, 2, 4, 5, 7, 9, 11));
  assert.deepEqual(fits.slice(0, 2), ["C Major", "A Natural Minor"]);
  assert.ok(!fits.some((f) => f.includes("Aeolian")));
  assert.ok(fits.includes("D Dorian"));
  // the same seven notes: G Flamenco is a mode of C Hungarian Gypsy, so both fit
  assert.deepEqual(fittingScales(n(0, 2, 3, 6, 7, 8, 11)), ["G Flamenco", "C Hungarian Gypsy"]);
  assert.deepEqual(fittingScales(n(0, 1, 2, 3, 4)), []);
});

test("023/D9: the key line names the fitting scales, at most five, or none", () => {
  const notes = (pcs: number[]) => pcs.map((pc, i) => noteEvent(i * 480, 60 + pc));
  const line = (pcs: number[]) => {
    const p = build({ scenes: [{ name: "S", clips: { Bass: notes(pcs) } }] });
    return renderMaterial(p, p.scenes[0]!).split("\n")[1]!;
  };
  assert.match(line([0, 2, 3, 6, 7, 8, 11]), / · notes fit: G Flamenco, C Hungarian Gypsy$/);
  assert.match(
    line([0, 4, 7]),
    / · notes fit: C Major, F Major, G Major, D Natural Minor, E Natural Minor \(\+\d+ more\)$/,
  );
  assert.match(line([0, 1, 2, 3, 4]), / · notes fit no scale in the table$/);
  assert.doesNotMatch(line([0, 4]), /notes fit/);
});

test("023/D5: Aeolian set in Pad Perform is checked like Natural Minor", () => {
  const p = build({
    pad: { baseNote: "A", scaleType: "Aeolian", startOctave: 2 },
    arrange: { Bass: [noteEvent(0, 57), noteEvent(960, 61)] },
  });
  const f = describeKey(p, seqOf(p));
  assert.equal(f.scaleKnown, true);
  assert.deepEqual(
    f.outside.map((o) => o.pitchClass),
    ["C#"],
  );
});

test("024/D7: key lines name the scale's notes, from Pad Perform and from a tag", () => {
  assert.equal(scaleNotes({ root: "D#", scale: "Hungarian Gypsy" }), "D# F F# A A# B D");
  assert.equal(scaleNotes({ root: "Eb", scale: "Major" }), "D# F G G# A# C D");
  assert.equal(scaleNotes({ root: "C", scale: "Hirajoshi" }), undefined);
  const p = build({ pad: { baseNote: "D#", scaleType: "Harmonic Minor", startOctave: 2 } });
  assert.match(renderOverview(p).split("\n")[0]!, /key D# Harmonic Minor \(Pad Perform: D# F F# G# A# B D\)$/);
  // an unknown scale keeps the plain source
  const odd = build({ pad: { baseNote: "C", scaleType: "Hirajoshi", startOctave: 2 } });
  assert.match(renderOverview(odd).split("\n")[0]!, /key C Hirajoshi \(Pad Perform\)$/);
});

test("024/D7: a key tag in a sequence name names the scale's notes in the overview", () => {
  const p = build({});
  p.sequences[0]!.name = "Verse ##Eb Major##";
  assert.match(renderOverview(p), /key Eb Major \(sequence name: D# F G G# A# C D\)/);
});
