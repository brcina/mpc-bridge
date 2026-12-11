import { test } from "node:test";
import assert from "node:assert/strict";
import { hits, padLength, soundBlock, soundLine, type Window } from "../src/sound.ts";
import type { Layer, Note, Pad } from "../src/model.ts";
import { makeKit, makePad, sampleFilesOf } from "./helpers.ts";

const BAR = 3840;
const sig = { beatsPerBar: 4, beatLength: 960, barStart: 0 };
const note = (time: number, n = 36, length = 480, extra: Partial<Note> = {}): Note => ({
  time,
  note: n,
  length,
  velocity: 100,
  probability: 100,
  ratchet: 1,
  muted: false,
  ...extra,
});
const layer = (over: Partial<Layer> = {}): Layer => ({
  sampleName: "S",
  sampleFile: "s.wav",
  sliceIndex: 129,
  start: 0,
  end: 0,
  sampleTrim: false,
  loopMode: 0,
  loopRepeats: 0,
  tune: 0,
  ...over,
});
/** A pad with one layer; the sample `s.wav` is 48 kHz, 96000 frames = 2 s unless `files` says otherwise. */
const padOf = (over: Partial<Pad> = {}, l: Partial<Layer> = {}): Pad =>
  makePad(0, 36, ["S"], { layers: [layer(l)], ...over });
const files = sampleFilesOf({ "s.wav": { rate: 48000, frames: 96000 } });
/** At 120 BPM 2 s are one bar. */
const BPM = 120;

test("017/D3: length is End − Start + 1 frames at the file's rate", () => {
  const f = sampleFilesOf({ "kick.wav": { rate: 44100, frames: 7327 }, "keys.wav": { rate: 48000, frames: 687761 } });
  const kick = padLength(padOf({}, { sampleFile: "kick.wav", end: 7326 }), f, 134);
  assert.equal(kick.seconds!.max.toFixed(4), (7327 / 44100).toFixed(4));
  assert.deepEqual(kick.notes, []);
  const keys = padLength(padOf({}, { sampleFile: "keys.wav", end: 687760, start: 0 }), f, 134);
  assert.equal(keys.seconds!.min.toFixed(2), "14.33");
  assert.equal(Math.round((keys.pulses!.min / 960) * 1000) / 1000, 32);
  // Start counts: frames 1000..1999 are 1000 frames
  const part = padLength(padOf({}, { start: 1000, end: 1999 }), files, BPM);
  assert.equal(part.seconds!.max, 1000 / 48000);
});

test("017/D3: End 0 takes the WAV's length; slice All uses the whole sample, Start unused", () => {
  assert.equal(padLength(padOf({}, { end: 0 }), files, BPM).seconds!.max, 2);
  assert.equal(padLength(padOf({}, { end: 0, start: 48000 }), files, BPM).seconds!.max, 1);
  assert.equal(padLength(padOf({}, { sliceIndex: 128, start: 48000, end: 0 }), files, BPM).seconds!.max, 2);
  assert.equal(padLength(padOf({}, { sliceIndex: 128, start: 48000, end: 47999 }), files, BPM).seconds!.max, 1);
});

test("017/D3: warp with BPM Sync is bars at the pad tempo, seconds at the sequence tempo", () => {
  const pad = padOf({ warp: true, bpmSync: true, tempo: 60 }); // 2 s at 60 BPM = 2 beats
  for (const bpm of [60, 120]) {
    const l = padLength(pad, files, bpm);
    assert.equal(l.pulses!.max, 1920);
    assert.equal(l.seconds!.max, (2 * 60) / bpm);
  }
  // a pad tempo of 20 (the default) is computed as given
  assert.equal(padLength(padOf({ warp: true, tempo: 20 }), files, 120).pulses!.max, (2 * 20 * 960) / 60);
});

test("017/D3: layers that differ are a range of min and max", () => {
  const f = sampleFilesOf({ "a.wav": { rate: 48000, frames: 48000 }, "b.wav": { rate: 48000, frames: 96000 } });
  const pad = padOf({ layers: [layer({ sampleFile: "a.wav" }), layer({ sampleFile: "b.wav" })] });
  const l = padLength(pad, f, BPM);
  assert.deepEqual(l.seconds, { min: 1, max: 2 });
});

test("017/D3, D9: every reason a length is unknown", () => {
  const reason = (pad: Pad, f = files) => padLength(pad, f, BPM);
  assert.deepEqual(reason(padOf({}, { sliceIndex: 2 })), { notes: ["slice 3 not in the sample file"] });
  assert.deepEqual(reason(padOf({}, { sliceIndex: 131 })), { notes: ["slice setting 131"] });
  assert.deepEqual(reason(padOf({}, { sampleTrim: true })), { notes: ["sample start/end"] });
  assert.deepEqual(reason(padOf({}, { sampleFile: "gone.wav" })), { notes: ["sample file not found"] });
  assert.deepEqual(reason(padOf({}), sampleFilesOf({ "s.wav": "unreadable" })), { notes: ["sample file not found"] });
  assert.deepEqual(reason(padOf({}, { end: 0 }), sampleFilesOf({ "s.wav": { rate: 48000 } })), {
    notes: ["sample file not found"],
  });
  assert.deepEqual(reason(padOf({ warp: true, bpmSync: false })), { notes: ["stretch"] });
});

test("021/D1: with Warp off, tune changes the length like tape; pad and layer tune add up", () => {
  const seconds = (pad: Pad) => padLength(pad, files, BPM).seconds!.max;
  assert.equal(seconds(padOf({}, { tune: -12 })), 4);
  assert.equal(seconds(padOf({}, { tune: 12 })), 1);
  assert.equal(seconds(padOf({ tune: 7 }, { tune: 5 })), 1);
  assert.equal(seconds(padOf({}, { tune: -3 })).toFixed(4), (2 * 2 ** (3 / 12)).toFixed(4));
  assert.equal(seconds(padOf({}, { tune: 0.7 })).toFixed(4), (2 * 2 ** (-0.7 / 12)).toFixed(4));
  // with Warp on, tune does not change the length
  const warped = padLength(padOf({ warp: true, bpmSync: true, tempo: 60 }, { tune: -12 }), files, BPM);
  assert.equal(warped.pulses!.max, 1920);
  assert.equal(warped.tune, undefined);
  assert.deepEqual(padLength(padOf({}, { tune: -12 }), files, BPM).notes, []);
});

test("021/D3: a chop slice has the length of its slice in the sample file, then tune applies", () => {
  const chopped = sampleFilesOf({
    "s.wav": {
      rate: 48000,
      frames: 96000,
      slices: [
        [0, 24000],
        [24000, 72000],
      ],
    },
  });
  assert.equal(padLength(padOf({}, { sliceIndex: 1 }), chopped, BPM).seconds!.max, 1);
  assert.equal(padLength(padOf({}, { sliceIndex: 0, tune: -12 }), chopped, BPM).seconds!.max, 1);
  assert.deepEqual(padLength(padOf({}, { sliceIndex: 2 }), chopped, BPM), {
    notes: ["slice 3 not in the sample file"],
  });
  assert.deepEqual(padLength(padOf({}, { sliceIndex: 0, sampleFile: "gone.wav" }), chopped, BPM), {
    notes: ["sample file not found"],
  });
});

const len = (pad: Pad) => padLength(pad, files, BPM); // 2 s = 1 bar = 3840 pulses

test("017/D5: one shot plays the length, also with a sample loop", () => {
  const pad = padOf({}, { loopMode: 1 });
  assert.deepEqual(
    hits(pad, [note(0)], len(pad)).map((h) => [h.time, h.start, h.end]),
    [[0, 0, BAR]],
  );
});

test("017/D5: note on is the note length at most the length; with a loop the note length", () => {
  const on = padOf({ triggerMode: 2 });
  assert.equal(hits(on, [note(0, 36, 480)], len(on))[0]!.end, 480);
  assert.equal(hits(on, [note(0, 36, 9999)], len(on))[0]!.end, BAR);
  const loop = padOf({ triggerMode: 2 }, { loopMode: 1 });
  assert.equal(hits(loop, [note(0, 36, 9999)], len(loop))[0]!.end, 9999);
});

test("017/D5, 023/D6: note off starts at the note's end; Pad Loop does not loop it", () => {
  const off = padOf({ triggerMode: 1 });
  const h = hits(off, [note(960, 36, 480)], len(off))[0]!;
  assert.deepEqual([h.time, h.start, h.end], [960, 1440, 1440 + BAR]);
  const loop = padOf({ triggerMode: 1 }, { loopMode: 2 });
  const l = hits(loop, [note(0, 36, 480)], len(loop))[0]!;
  assert.deepEqual([l.start, l.end, l.unknown], [480, 480 + BAR, undefined]);
});

test("017/D5, D9: toggle and unseen trigger modes are unknown", () => {
  const t = padOf({ triggerMode: 3 });
  assert.deepEqual(
    [hits(t, [note(0)], len(t))[0]!.end, hits(t, [note(0)], len(t))[0]!.unknown],
    ["unknown", "sounds into: unknown (toggle)"],
  );
  const x = padOf({ triggerMode: 5 });
  assert.equal(hits(x, [note(0)], len(x))[0]!.unknown, "trigger mode 5 unknown");
});

test("017/D5: mono cuts at the next note on the pad, poly does not; other pads and muted notes are ignored", () => {
  const notes = [note(0), note(960), note(500, 38), note(1500, 36, 480, { muted: true })];
  const mono = padOf({ monophonic: true });
  assert.deepEqual(
    hits(mono, notes, len(mono)).map((h) => h.end),
    [960, BAR + 960],
  );
  const poly = padOf({ monophonic: false });
  assert.deepEqual(
    hits(poly, notes, len(poly)).map((h) => h.end),
    [BAR, BAR + 960],
  );
  // the offset moves times onto the timeline
  assert.equal(hits(poly, [note(0)], len(poly), 7680)[0]!.start, 7680);
});

test("017/D5: an unknown length gives an unknown end", () => {
  const pad = padOf({}, { sampleFile: "gone.wav" });
  assert.equal(hits(pad, [note(0)], len(pad))[0]!.end, "unknown");
});

const win = (fromBar: number, toBar: number, timelineBars: number): Window => ({
  start: (fromBar - 1) * BAR,
  end: toBar * BAR,
  timelineEnd: timelineBars * BAR,
  ts: sig,
});

/** Berlin-34 keys loop: 8 bars at the pad tempo whatever the sequence runs at. */
const keys = (over: Partial<Pad> = {}) =>
  makePad(15, 51, ["Music Keys Lp 134 D#"], {
    warp: true,
    bpmSync: true,
    tempo: 134,
    monophonic: true,
    polyphony: 1,
    layers: [layer({ sampleName: "Music Keys Lp 134 D#", sampleFile: "keys.wav", end: 687760 })],
    ...over,
  });
const keysFiles = sampleFilesOf({ "keys.wav": { rate: 48000, frames: 687761 } });
const keysKit = (pad = keys()) =>
  makeKit([pad], [{ name: "Music Keys Lp 134 D#", tempo: 134, rootNote: 60, key: "D# Natural Minor" }]);

test("017/D3: the example line of the requirements", () => {
  const pad = keys();
  const track = keysKit(pad);
  const length = padLength(pad, keysFiles, 134);
  const hs = hits(pad, [note(4 * BAR, 51, 480)], length);
  assert.equal(
    soundLine(pad, track, hs, length, win(8, 8, 8)),
    "A16 Music Keys Lp 134 D# · 8 bars (14.3 s) · from bar 5, sounds into bar 8, runs 4 bars past the end · warp 134 BPM · one shot · mono · sample key D# Natural Minor, sample tempo 134",
  );
});

test("017/D3: sounds into bars 8–9 inside the window, may sound into with layers of different length", () => {
  const pad = keys();
  const track = keysKit(pad);
  const length = padLength(pad, keysFiles, 134);
  const hs = hits(pad, [note(4 * BAR, 51)], length);
  const line = soundLine(pad, track, hs, length, win(8, 9, 12));
  assert.match(line, /from bar 5, sounds into bars 8–9 · warp/);
  assert.doesNotMatch(line, /past the end/);
  const f = sampleFilesOf({ "a.wav": { rate: 48000, frames: 48000 }, "b.wav": { rate: 48000, frames: 192000 } });
  const two = padOf({ layers: [layer({ sampleFile: "a.wav" }), layer({ sampleFile: "b.wav" })] });
  const l = padLength(two, f, BPM);
  assert.match(
    soundLine(two, makeKit([two]), hits(two, [note(0)], l), l, win(2, 2, 8)),
    /A01 S · 2 beats–2 bars \(1\.0–4\.0 s\) · from bar 1, may sound into bar 2 · /,
  );
});

test("017/D3: ranges: one value when both ends round alike, up to when the shortest is under a beat, never 0 beats", () => {
  const f = sampleFilesOf({
    a: { rate: 48000, frames: 24480 },
    b: { rate: 48000, frames: 32640 },
    c: { rate: 48000, frames: 21600 },
    d: { rate: 48000, frames: 46560 },
  });
  const line = (...names: string[]) => {
    const p = padOf({ layers: names.map((n) => layer({ sampleFile: n })) });
    const l = padLength(p, f, BPM);
    return soundLine(p, makeKit([p]), [], l, win(1, 1, 16)).split(" · ")[1];
  };
  assert.equal(line("a", "b"), "1 beat (0.51–0.68 s)");
  assert.equal(line("c", "d"), "up to 2 beats (0.45–0.97 s)");
  assert.equal(line("c", "a"), "up to 1 beat (0.45–0.51 s)");
});

test("017/D3: no sounds-into text for a hit that starts in the window; runs 1 bar past the end is singular", () => {
  const pad = keys();
  const length = padLength(pad, keysFiles, 134);
  const hs = hits(pad, [note(4 * BAR, 51)], length);
  const line = soundLine(pad, keysKit(pad), hs, length, win(5, 8, 8));
  assert.match(line, /8 bars \(14\.3 s\) · runs 4 bars past the end · warp/);
  const hs1 = hits(pad, [note(5 * BAR, 51)], length);
  assert.match(soundLine(pad, keysKit(pad), hs1, length, win(6, 8, 5)), /runs 8 bars past the end/);
  const short = padOf();
  const l = len(short);
  assert.match(soundLine(short, makeKit([short]), hits(short, [note(0)], l), l, win(1, 1, 1)), /1 bar \(2\.0 s\)/);
  assert.match(
    soundLine(short, makeKit([short]), hits(short, [note(BAR / 2)], l), l, win(1, 1, 1)),
    /runs 1 bar past the end/,
  );
});

test("017/D3: number formats", () => {
  const line = (frames: number, bpm = 120) => {
    const p = padOf({}, { end: frames - 1 });
    const f = sampleFilesOf({ "s.wav": { rate: 48000, frames: 96000 * 8 } });
    const l = padLength(p, f, bpm);
    return soundLine(p, makeKit([p]), [], l, win(1, 1, 16)).split(" · ")[1];
  };
  assert.equal(line(8160), "0.17 s"); // 0.17 s = 0.34 beats
  assert.equal(line(48000 * 1.5), "3 beats (1.5 s)");
  assert.equal(line(48000 * 3), "1 bar 2 beats (3.0 s)");
  assert.equal(line(48000 * 2), "1 bar (2.0 s)");
  assert.equal(line(48000 * 16), "8 bars (16.0 s)");
  assert.equal(line(48000 * 0.5), "1 beat (0.50 s)");
});

test("017/D3, D9: unknown lengths keep the rest of the line", () => {
  const pad = padOf({ warp: true, bpmSync: false, tempo: 134.4 });
  const track = makeKit([pad]);
  const line = soundLine(pad, track, [], padLength(pad, files, BPM), win(1, 1, 1));
  assert.equal(line, "A01 S · length unknown (stretch) · warp 134 BPM, no BPM Sync · one shot · poly");
  const chop = padOf({}, { sliceIndex: 2 });
  assert.match(
    soundLine(chop, makeKit([chop]), [], padLength(chop, files, BPM), win(1, 1, 1)),
    /length unknown \(slice 3 not in the sample file\)/,
  );
});

test("021/D2, 024/D10: the tune is said in the length part: one value, a range, none with Warp on", () => {
  const lineOf = (pad: Pad) => soundLine(pad, makeKit([pad]), [], len(pad), win(1, 1, 2));
  assert.match(lineOf(padOf({}, { tune: -12 })), /^A01 S · 2 bars \(4\.0 s\) \(with tune -12\) · one shot/);
  assert.match(lineOf(padOf({ tune: 1 }, { tune: -0.3 })), / \(with tune \+0\.7\) · /);
  assert.match(lineOf(padOf({}, { tune: 0.123 })), / \(with tune \+0\.12\) · /);
  const two = padOf({ layers: [layer({ tune: -3 }), layer({ tune: 2 })] });
  assert.match(lineOf(two), / \(with tune -3 to \+2\) · /);
  assert.doesNotMatch(lineOf(padOf({ warp: true, bpmSync: true, tempo: 120 }, { tune: -12 })), /tune/);
  assert.doesNotMatch(lineOf(padOf({})), /tune/);
  // a float rest near 0 is no tune
  assert.doesNotMatch(lineOf(padOf({ tune: 0.1 }, { tune: -0.104 })), /tune/);
});

test("017/D3, D5, 024/D8: trigger mode parts: note on lengths, note off, toggle, unknown value, loops", () => {
  const lineOf = (pad: Pad, notes: Note[], w = win(1, 1, 8)) => {
    const l = len(pad);
    return soundLine(pad, makeKit([pad]), hits(pad, notes, l), l, w);
  };
  assert.match(
    lineOf(padOf({ triggerMode: 2 }), [note(0, 36, 120), note(960, 36, 960)]),
    / · note on · notes 1\/32–1\/4 long · poly$/,
  );
  assert.match(lineOf(padOf({ triggerMode: 2 }), [note(0, 36, 960)]), / · note on · notes 1\/4 long · poly$/);
  assert.match(
    lineOf(padOf({ triggerMode: 1 }), [note(0)]),
    / · note off · starts when the note ends, plays once · poly$/,
  );
  assert.match(
    lineOf(padOf({ triggerMode: 1 }, { loopMode: 1 }), [note(0)]),
    / · note off · starts when the note ends, plays once \(Pad Loop does not loop note off\) · poly$/,
  );
  assert.match(
    lineOf(padOf({ triggerMode: 3 }), [note(0)]),
    /1 bar \(2\.0 s\) · sounds into: unknown \(toggle\) · toggle · poly$/,
  );
  assert.match(lineOf(padOf({ triggerMode: 5 }), [note(0)]), / · trigger mode 5 unknown · poly$/);
  assert.match(
    lineOf(padOf({ triggerMode: 2 }, { loopMode: 2, loopRepeats: 4 }), [note(0, 36, 960)]),
    / · note on · notes 1\/4 long · loops 4× · poly$/,
  );
  assert.match(lineOf(padOf({ triggerMode: 3 }, { loopMode: 1 }), [note(0)]), / · toggle · loops · poly$/);
  // a loop with Slice All, or on a one shot pad, is not shown
  assert.doesNotMatch(lineOf(padOf({ triggerMode: 2 }, { loopMode: 1, sliceIndex: 128 }), [note(0)]), /loops/);
  assert.doesNotMatch(lineOf(padOf({}, { loopMode: 1 }), [note(0)]), /loops/);
});

test("017/D3: voices", () => {
  const voices = (over: Partial<Pad>) => {
    const p = padOf(over);
    return soundLine(p, makeKit([p]), [], len(p), win(1, 1, 8))
      .split(" · ")
      .at(-1);
  };
  assert.equal(voices({ monophonic: true, polyphony: 1 }), "mono");
  assert.equal(voices({ monophonic: true, polyphony: 0 }), "mono");
  assert.equal(voices({ monophonic: false, polyphony: 0 }), "poly");
  assert.equal(voices({ monophonic: false, polyphony: 4 }), "poly 4");
});

test("017/D3: mute group with members, mute targets and simultaneous play in both directions", () => {
  const kick = makePad(0, 36, ["Pack-Kick-XY Kick"], { muteTargets: [15], simultTargets: [2] });
  const hat = makePad(2, 38, ["Pack-Hat-XY Hat"], { muteGroup: 1 });
  const hat2 = makePad(3, 39, ["Pack-Hat-XY Hat 2"], { muteGroup: 1 });
  const bass = makePad(15, 51, ["Pack-Bass-XY Bass"], { simultTargets: [20] });
  const kit = makeKit([kick, hat, hat2, bass]);
  const line = (p: Pad) =>
    soundLine(p, kit, [], len(p), win(1, 1, 8))
      .split(" · ")
      .slice(3);
  assert.deepEqual(line(kick), ["poly", "cuts A16 Bass", "also plays A03 Hat (not counted)"]);
  assert.deepEqual(line(hat), ["poly", "mute group 1 with A04 Hat 2", "played by A01 Kick"]);
  assert.deepEqual(line(bass), ["poly", "cut by A01 Kick", "also plays B05 (not counted)"]);
  assert.deepEqual(line(makePad(9, 45, ["x"], { muteGroup: 2 })), ["poly", "mute group 2"]);
});

test("017/D3, D7: sample key and tempo of the first layer, defaults left out", () => {
  const lineFor = (info: { key?: string; tempo?: number }) => {
    const p = padOf();
    return soundLine(p, makeKit([p], [{ name: "S", ...info }]), [], len(p), win(1, 1, 8));
  };
  assert.match(
    lineFor({ key: "D# Natural Minor", tempo: 154.063 }),
    / · poly · sample key D# Natural Minor, sample tempo 154$/,
  );
  assert.match(lineFor({ key: "F# Natural Minor", tempo: 20 }), / · poly · sample key F# Natural Minor$/);
  assert.match(lineFor({ key: "C Major", tempo: 134 }), / · poly · sample tempo 134$/);
  for (const info of [{ key: "C Major", tempo: 20 }, { key: "", tempo: 0 }, {}])
    assert.match(lineFor(info), / · poly$/);
  const p = padOf();
  assert.match(soundLine(p, makeKit([p]), [], len(p), win(1, 1, 8)), / · poly$/);
});

test("017/D2: the block lists pads with a shown note or sounding into the window, or the selected ones", () => {
  const a = makePad(0, 36, ["Pack-Kick-XY Kick"], { layers: [layer({ end: 4799 })] }); // 0.1 s
  const b = makePad(1, 37, ["Pack-Snare-XY Snare"], { layers: [layer({})] }); // 2 s = 1 bar
  const c = makePad(2, 38, ["Pack-Hat-XY Hat"], { layers: [layer({})] });
  const kit = makeKit([a, b, c]);
  const all = [note(0, 36), note(0, 37), note(0, 38)];
  const input = { track: kit, notes: all, files, bpm: BPM, window: win(2, 2, 8) };
  // bar 2: nothing starts; the snare and the hat (1 bar) have ended exactly at the window start
  assert.deepEqual(soundBlock({ ...input, shown: [] }), []);
  const long = { ...input, files: sampleFilesOf({ "s.wav": { rate: 48000, frames: 144000 } }) }; // 3 s = 1.5 bars
  const block = soundBlock({ ...long, shown: [] });
  assert.equal(block[0], "Pad sound:");
  assert.deepEqual(
    block.slice(1).map((l) => l.slice(0, 3)),
    ["A02", "A03"],
  ); // the 3 s pads sound into bar 2, the kick (0.1 s) does not
  const heads = (lines: string[]) => lines.map((l) => l.slice(0, 3));
  assert.deepEqual(heads(soundBlock({ ...input, shown: [note(BAR, 38)], notes: [note(BAR, 38)] })), ["Pad", "A03"]);
  assert.deepEqual(heads(soundBlock({ ...input, shown: [], focus: [b] })), ["Pad", "A02"]);
});

test("017/D2, D5: a hit of unknown end that started before the window sounds into: unknown, unless a mono cut or a mute group ended it", () => {
  const block = (pad: Pad, notes: Note[], over: Partial<Parameters<typeof soundBlock>[0]> = {}, kit = makeKit([pad])) =>
    soundBlock({ track: kit, notes, shown: [], files, bpm: BPM, window: win(3, 3, 8), ...over });
  const toggle = padOf({ triggerMode: 3 });
  assert.match(
    block(toggle, [note(0)])[1]!,
    /^A01 S · 1 bar \(2\.0 s\) · from bar 1, sounds into: unknown \(toggle\) · toggle · poly$/,
  );
  const gone = padOf({}, { sampleFile: "gone.wav" });
  assert.match(
    block(gone, [note(BAR)])[1]!,
    /length unknown \(sample file not found\) · from bar 2, sounds into: unknown · one shot/,
  );
  // a toggle hit in the window has no "from bar"
  assert.match(
    block(toggle, [note(2 * BAR)], { shown: [note(2 * BAR)] })[1]!,
    /1 bar \(2\.0 s\) · sounds into: unknown \(toggle\) · toggle/,
  );
  // mono: a later note before the window cuts it; at the window start it is over too
  const mono = padOf({ monophonic: true }, { sampleFile: "gone.wav" });
  assert.deepEqual(block(mono, [note(0), note(BAR)]).slice(1).length, 1); // the second note is the one that is unknown
  assert.match(block(mono, [note(0), note(BAR)])[1]!, /from bar 2, sounds into: unknown/);
  assert.deepEqual(block(mono, [note(0), note(2 * BAR)]), []);
  // a mute group partner playing after the hit ends it
  const a = makePad(0, 36, ["S"], { layers: [layer({ sampleFile: "gone.wav" })], muteGroup: 1 });
  const b = makePad(1, 37, ["S"], { layers: [layer()], muteGroup: 1 });
  assert.equal(block(a, [note(0), note(BAR, 37)], {}, makeKit([a, b])).filter((l) => l.startsWith("A01")).length, 0);
  assert.equal(block(a, [note(0)], {}, makeKit([a, b])).filter((l) => l.startsWith("A01")).length, 1);
});

test("017/D5: poly sounds into: the hit with the largest end counts", () => {
  // 2 s = 1 bar at 120 BPM; a 9-bar sample
  const long = sampleFilesOf({ "s.wav": { rate: 48000, frames: 48000 * 18 } });
  // the first note ends with bar 9, the second (bar 6) at bar 8.5
  const on = padOf({ triggerMode: 2, monophonic: false });
  const l2 = padLength(on, long, BPM);
  const hs2 = hits(on, [note(0, 36, 9 * BAR), note(5 * BAR, 36, 2.5 * BAR)], l2);
  assert.match(soundLine(on, makeKit([on]), hs2, l2, win(8, 10, 20)), /from bar 1, sounds into bars 8–9 /);
});

test("017/D3: sounds into has the slack of past the end: a frame past a bar line does not sound into that bar", () => {
  const f = sampleFilesOf({ "s.wav": { rate: 48000, frames: 96000 + 1 } }); // 1 bar and one frame
  const pad = padOf({}, { end: 0 });
  const l = padLength(pad, f, BPM);
  const hs = hits(pad, [note(0)], l);
  assert.doesNotMatch(soundLine(pad, makeKit([pad]), hs, l, win(2, 2, 8)), /sounds into/);
  assert.equal(
    soundBlock({ track: makeKit([pad]), notes: [note(0)], shown: [], files: f, bpm: BPM, window: win(2, 2, 8) }).length,
    0,
  );
});

test("017/D3: warp with BPM Sync and pad tempo 0 is length unknown (pad tempo 0)", () => {
  const pad = padOf({ warp: true, bpmSync: true, tempo: 0 });
  assert.match(
    soundLine(pad, makeKit([pad]), [], len(pad), win(1, 1, 1)),
    /length unknown \(pad tempo 0\) · warp 0 BPM/,
  );
});

const noFolder = { ...sampleFilesOf({}), unavailable: "Sample lengths unknown: no folder." };
const blockNoFolder = (pad: Pad, notes: Note[], w = win(1, 1, 8)) =>
  soundBlock({ track: makeKit([pad]), notes, shown: notes, files: noFolder, bpm: BPM, window: w });

test("017/D4: sample folder missing: hits whose end never needed the sample keep their text", () => {
  const on = padOf({ triggerMode: 2 });
  assert.match(
    blockNoFolder(on, [note(0, 36, 240), note(960, 36, 960)])[1]!,
    / · note on · notes 1\/16–1\/4 long · poly$/,
  );
  const loop = padOf({ triggerMode: 2 }, { loopMode: 1 });
  assert.match(blockNoFolder(loop, [note(0, 36, 1.5 * BAR)], win(2, 2, 8))[1]!, /from bar 1, sounds into bar 2/);
});

test("017/D4: sample folder missing: stretch and pad tempo 0 keep their text", () => {
  assert.match(blockNoFolder(padOf({ warp: true, bpmSync: false }), [note(0)])[1]!, /length unknown \(stretch\)/);
  assert.match(
    blockNoFolder(padOf({ warp: true, bpmSync: true, tempo: 0 }), [note(0)])[1]!,
    /length unknown \(pad tempo 0\)/,
  );
});

test("017/D3, D4: a reason other than 'sample file not found' wins across layers", () => {
  const pad = padOf({ layers: [layer(), layer({ sampleTrim: true })] });
  assert.deepEqual(padLength(pad, noFolder, BPM).notes, ["sample start/end"]);
  assert.match(blockNoFolder(pad, [note(0)])[1]!, /length unknown \(sample start\/end\)/);
});

test("023/D1: a Note Off note cut at the loop end gives an unknown start", () => {
  const off = padOf({ triggerMode: 1 });
  const cut = { ...note(0, 36, 480), length: 240, writtenLength: 480 };
  const h = hits(off, [cut], len(off))[0]!;
  assert.deepEqual(
    [h.end, h.unknown],
    ["unknown", "starts when the note ends, unknown when the note is cut at the loop end"],
  );
  // 024/D8: the pad line says so instead of "plays once"
  const line = soundLine(off, makeKit([off]), [h], len(off), win(1, 1, 8));
  assert.match(line, / · note off · starts when the note ends, unknown when the note is cut at the loop end · /);
  assert.doesNotMatch(line, /plays once/);
});
