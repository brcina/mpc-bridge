import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { decodeXpj } from "../src/xpj.ts";
import { parseProject } from "../src/parse.ts";
import { materialText, overviewText, sequenceText } from "../src/views.ts";
import { describeError } from "../src/messages.ts";
import type { FetchError } from "../src/errors.ts";
import { loadProject } from "../src/parse.ts";
import { makePad, makeXpj, sampleFilesOf, songData } from "./helpers.ts";
import { fixture } from "./fixture.ts";

const project = parseProject(decodeXpj(makeXpj(songData())));
const text = (r: object) => ("text" in r ? (r.text as string) : assert.fail(JSON.stringify(r)));

test("004/D14: a sequence of at most 16 bars is shown whole by default", () => {
  const r = text(sequenceText(project));
  assert.match(r, /Sequence 1 "Short"/);
  assert.doesNotMatch(r, /Choose a locator/);
});

test("004/D14: a sequence over 16 bars without a range lists locators, neutral wording", () => {
  const r = text(sequenceText(project, { sequence: 2 }));
  assert.match(r, /Choose a locator or a bar range\./);
  assert.match(r, /1 "Intro" \(bars 1–8\)/);
  assert.doesNotMatch(r, /--/);
});

test("004/D14: a locator or bars select a range; tracks narrow it", () => {
  const byLocator = text(sequenceText(project, { sequence: "long", locator: "chorus" }));
  assert.match(byLocator, /locator "Chorus"/);
  const byBars = text(sequenceText(project, { sequence: 2, bars: "1-2", tracks: ["bass"] }));
  assert.match(byBars, /Bass/);
  assert.doesNotMatch(byBars, /Kit/);
  assert.equal(
    text(sequenceText(project, { sequence: 2, locator: 2 })),
    text(sequenceText(project, { sequence: 2, locator: "Chorus" })),
  );
});

test("004/D17: not found is a normal result naming what exists", () => {
  assert.deepEqual(sequenceText(project, { sequence: 9 }), {
    notFound: 'Sequence 9 not found. Sequences: 1 "Short", 2 "Long"',
  });
  assert.match(
    (sequenceText(project, { sequence: 2, locator: "nope" }) as { notFound: string }).notFound,
    /Locators: 1 "Intro" @1/,
  );
  assert.match((sequenceText(project, { bars: "99" }) as { notFound: string }).notFound, /past the end/);
  assert.match(
    (sequenceText(project, { tracks: ["zzz"] }) as { notFound: string }).notFound,
    /Track "zzz" not found\. Tracks: 1 Kit, 2 Bass/,
  );
  assert.match(
    (materialText(project, { scene: 5 }) as { notFound: string }).notFound,
    /Scenes with content: 1 "Verse"/,
  );
});

test("020/D2: the number of an output or a return track is not found, like an unknown name", () => {
  const data = songData() as { tracks: object[] };
  data.tracks.push({ name: "Out 1,2", program: { name: "Out 1,2", type: 9 } });
  const withOutput = parseProject(decodeXpj(makeXpj(data)));
  for (const r of [sequenceText(withOutput, { tracks: [3] }), materialText(withOutput, { scene: 1, tracks: ["3"] })])
    assert.match((r as { notFound: string }).notFound, /^Track "3" not found\. Tracks: 1 Kit, 2 Bass$/);
  assert.match(text(sequenceText(withOutput, { tracks: [2] })), /Bass/);
});

test("004/D17: locator with bars, and unreadable bars, are invalid input", () => {
  assert.deepEqual(sequenceText(project, { locator: "a", bars: "1" }), {
    invalid: "locator and bars cannot be combined.",
    usage: true,
  });
  const bad = sequenceText(project, { bars: "x" });
  assert.ok("invalid" in bad && !bad.usage);
});

test("004/D13: material by name and overview", () => {
  assert.match(text(materialText(project, { scene: "verse" })), /Verse/);
  assert.match(text(overviewText(project)), /Short/);
});

test("004/D14: empty or blank track references mean all tracks", () => {
  const all = text(sequenceText(project));
  for (const tracks of [[], [""], [" ", ""]]) assert.equal(text(sequenceText(project, { tracks })), all);
  assert.equal(text(materialText(project, { scene: 1, tracks: [] })), text(materialText(project, { scene: 1 })));
  const withBlank = text(sequenceText(project, { tracks: ["bass", " "] }));
  assert.equal(withBlank, text(sequenceText(project, { tracks: ["bass"] })));
});

test("004/D17: an empty sequence reference is not found, not sequence 1", () => {
  for (const sequence of ["", "  "])
    assert.match((sequenceText(project, { sequence }) as { notFound: string }).notFound, /Sequence .* not found/);
});

test("004/D14: bars may be a number: that bar", () => {
  assert.equal(
    text(sequenceText(project, { sequence: 2, bars: 2 })),
    text(sequenceText(project, { sequence: 2, bars: "2" })),
  );
});

test("020/D4: a changed host key warns before it points to ssh-keygen", () => {
  const e: FetchError = { kind: "hostKeyChanged", host: "root@mpc.example" };
  assert.deepEqual(describeError(e, "cli"), {
    code: 3,
    message:
      "The host key of mpc.example has changed.\nIf the MPC was reflashed: ssh-keygen -R mpc.example, then connect once by hand: ssh root@mpc.example\nOtherwise do not connect: another device may pose as the MPC.",
  });
  assert.equal(
    describeError(e, "mcp").message,
    "The host key of mpc.example has changed. If the MPC was reflashed, the user must remove the old key (ssh-keygen -R mpc.example) and connect once by hand; otherwise do not connect, another device may pose as the MPC.",
  );
});

test("004/D5: MCP messages name no CLI commands and no cache", () => {
  const errors: FetchError[] = [
    { kind: "noCopy", reason: "script not installed" },
    { kind: "noCopy", reason: "MPC is playing", name: "Berlin-35" },
    { kind: "noCurrentProject" },
    { kind: "openNotFound", name: "X" },
    { kind: "offline", host: "root@mpc.example" },
    { kind: "hostKey", host: "root@mpc.example" },
    { kind: "hostKeyChanged", host: "root@mpc.example" },
    { kind: "loginRefused", host: "root@mpc.example" },
    { kind: "connectionRefused", host: "root@mpc.example" },
    { kind: "device", stderr: "boom" },
    { kind: "config", file: "/c.json", problem: "bad" },
    { kind: "invalidFile", path: "a.xpj", problem: "bad gzip" },
    { kind: "local", path: "/home/u/.cache/mpc-bridge/x.xpj", problem: "disk full" },
  ];
  for (const e of errors) assert.doesNotMatch(describeError(e, "mcp").message, /mpc-bridge [a-z]|Cached|cache/, e.kind);
  assert.equal(
    describeError({ kind: "noCopy", reason: "MPC is playing" }, "mcp").message,
    "No copy of the unsaved project: MPC is playing. Tell the user the reason. Playback must stop first.",
  );
  assert.equal(
    describeError({ kind: "offline", host: "root@mpc.example" }, "mcp").message,
    "Offline: mpc.example not reachable. Is the MPC on, on the same Wi-Fi, with developer mode enabled?",
  );
  assert.equal(
    describeError({ kind: "invalidFile", path: "a", problem: "p" }, "mcp").message,
    "Project file is not valid: p",
  );
  assert.equal(describeError({ kind: "device", stderr: "boom" }, "mcp").message, "Command on the MPC failed: boom");
});

// ---- 016: narrower queries ----

/** The synthetic song with pads on the kit: A01 and A05 share note 36, A02 is 38, A03 (40) is never played. */
function padProject() {
  const p = parseProject(decodeXpj(makeXpj(songData())));
  p.tracks[0]!.pads = [
    makePad(0, 36, ["Kick"]),
    makePad(1, 38, ["Snare"]),
    makePad(2, 40, ["Hat"]),
    makePad(4, 36, ["Kick 2"]),
  ];
  return p;
}
const kit = { tracks: ["kit"] };
const message = (r: object) =>
  "invalid" in r ? (r.invalid as string) : "notFound" in r ? (r.notFound as string) : assert.fail(JSON.stringify(r));

test("016/D3: pads needs exactly one drum kit with pads; each case says why", () => {
  const p = padProject();
  assert.deepEqual(sequenceText(p, { pads: ["A01"] }), { invalid: "pads needs the drum kit in tracks.", usage: true });
  assert.deepEqual(materialText(p, { scene: 1, pads: ["A01"] }), {
    invalid: "pads needs the drum kit in tracks.",
    usage: true,
  });
  assert.deepEqual(sequenceText(p, { pads: ["A01"], tracks: ["kit", "bass"] }), {
    invalid: "pads works on one drum kit; tracks names 2.",
    usage: true,
  });
  assert.deepEqual(sequenceText(p, { pads: ["A01"], tracks: ["bass"] }), {
    invalid: "Bass is not a drum kit; pads work on drum kits only.",
    usage: false,
  });
  p.tracks[1]!.kind = "plugin";
  p.tracks[1]!.plugin = { name: "DrumSynth:Multi" };
  assert.deepEqual(materialText(p, { scene: 1, pads: ["A01"], tracks: ["bass"] }), {
    invalid: "Bass is a drum plugin and has no pads; ask for the whole track.",
    usage: false,
  });
  p.tracks[0]!.pads = [];
  assert.deepEqual(sequenceText(p, { pads: ["A01"], ...kit }), {
    invalid: "Kit has no pads with samples.",
    usage: false,
  });
});

test("016/D3: order of checks: unknown track, then pad checks, then the range, then unknown pads", () => {
  const p = padProject();
  assert.match(message(sequenceText(p, { pads: ["A01"], tracks: ["zzz"] })), /Track "zzz" not found/);
  // long sequence: the wrong call is reported before "choose a range"
  assert.match(message(sequenceText(p, { sequence: 2, pads: ["A01"] })), /pads needs the drum kit/);
  assert.match(text(sequenceText(p, { sequence: 2, pads: ["A01"], ...kit })), /Choose a locator or a bar range/);
  // bad range before unknown pad
  assert.match(message(sequenceText(p, { bars: "99", pads: ["Clap"], ...kit })), /past the end/);
  assert.match(
    message(sequenceText(p, { bars: "1", pads: ["Clap"], ...kit })),
    /^Pad "Clap" not found in Kit\. Pads: A01 Kick, A02 Snare, A03 Hat, A05 Kick 2$/,
  );
  // without pads the order stays: range before tracks
  assert.match(message(sequenceText(p, { bars: "99", tracks: ["zzz"] })), /past the end/);
});

test("016/D4: all unknown pads are named, one unknown pad fails the call", () => {
  const p = padProject();
  assert.match(
    message(sequenceText(p, { pads: ["A01", "Clap", "Rim"], ...kit })),
    /^Pads "Clap", "Rim" not found in Kit\. Pads: /,
  );
  assert.equal("notFound" in sequenceText(p, { pads: ["Kic"], ...kit }), true);
  assert.equal("notFound" in materialText(p, { scene: 1, pads: ["A04"], ...kit }), true);
});

test("016/D3: empty pads are ignored", () => {
  const p = padProject();
  for (const pads of [[], [""], [" ", ""]]) {
    assert.equal(text(sequenceText(p, { pads })), text(sequenceText(p)));
    assert.equal(text(materialText(p, { scene: 1, pads })), text(materialText(p, { scene: 1 })));
  }
});

test("016/D6: header names the selected pads, counts cover them only, silent pads are named", () => {
  const r = text(sequenceText(padProject(), { pads: ["A02", "A03"], ...kit }));
  assert.match(r, /\n### Kit · Drum kit, 4 pads · pads A02 Snare, A03 Hat · 1 note\n/);
  assert.match(r, /\nA03 Hat: no notes in bars 1–4\n/);
  assert.match(r, /\nA02 Snare {2}\.{4}X/);
  assert.doesNotMatch(r, /Kick/);
});

test("016/D6: with pads the entry is shown even when no selected pad has notes", () => {
  const r = text(sequenceText(padProject(), { pads: ["A03"], ...kit }));
  assert.match(r, /pads A03 Hat · 0 notes\nA03 Hat: no notes in bars 1–4\nPad sound:\nA03 Hat · /);
  assert.doesNotMatch(r, /No notes in this range/);
});

test("016/D5: pads on one note are named together in the row and said once", () => {
  const r = text(sequenceText(padProject(), { pads: ["A05"], ...kit }));
  assert.match(
    r,
    /pads A05 Kick 2 · 1 note\nA01 Kick and A05 Kick 2 are on the same note \(C1\) and cannot be told apart\.\n/,
  );
  assert.equal(r.match(/cannot be told apart/g)!.length, 1);
  assert.match(r, /\nA01 Kick \/ A05 Kick 2 {2}X/);
  // without pads the row names both too, and the line is there once
  const all = text(sequenceText(padProject(), kit));
  assert.match(all, /\nA01 Kick \/ A05 Kick 2 {2}X/);
  assert.equal(all.match(/A01 Kick and A05 Kick 2 are on the same note \(C1\) and cannot be told apart\./g)!.length, 1);
  assert.match(all, /\n### Kit · Drum kit, 4 pads · \d+ notes\nA01 Kick and A05 Kick 2 are on the same note/);
  assert.equal(text(materialText(padProject(), { scene: 1, ...kit })).match(/cannot be told apart/g)!.length, 1);
  // a shared note without notes in the window is not mentioned
  const empty = padProject();
  empty.sequences[0]!.arrangement.find((c) => c.trackName === "Kit")!.notes = empty.sequences[0]!.arrangement.find(
    (c) => c.trackName === "Kit",
  )!.notes.filter((n) => n.note !== 36);
  assert.doesNotMatch(text(sequenceText(empty, kit)), /cannot be told apart/);
});

test("016/D6: a pad has the same grid resolution with and without pads", () => {
  const p = padProject();
  const roll = p.sequences[0]!.arrangement.find((c) => c.trackName === "Kit")!;
  roll.notes = [
    { time: 0, note: 36, length: 60, velocity: 100, probability: 100, ratchet: 1, muted: false },
    ...Array.from({ length: 8 }, (_, i) => ({
      time: i * 120,
      note: 38,
      length: 60,
      velocity: 100,
      probability: 100,
      ratchet: 1,
      muted: false,
    })),
  ];
  assert.match(text(sequenceText(p, { bars: 1, ...kit })), /Grid: 32th/);
  assert.match(text(sequenceText(p, { bars: 1, pads: ["A01"], ...kit })), /Grid: 32th/);
});

test("016/D8: pads combine with bars and with locator, bars with locator stays an error", () => {
  const p = padProject();
  assert.match(text(sequenceText(p, { sequence: 2, locator: "Intro", pads: ["A01"], ...kit })), /pads A01 Kick/);
  assert.match(text(sequenceText(p, { sequence: 2, bars: "1-2", pads: ["A01"], ...kit })), /pads A01 Kick/);
  assert.deepEqual(sequenceText(p, { locator: "a", bars: "1" }), {
    invalid: "locator and bars cannot be combined.",
    usage: true,
  });
});

test("016/D7: material bars: header range, cut window, bars as numbers", () => {
  const p = padProject();
  // short known samples: nothing sounds into bar 2 (a pad of unknown length would, 017)
  p.sampleFiles = sampleFilesOf(
    Object.fromEntries(["Kick", "Snare", "Hat", "Kick 2"].map((n) => [`${n}.wav`, { rate: 48000, frames: 4800 }])),
  );
  assert.match(
    text(materialText(p, { scene: 1, bars: "2" })),
    /^## Scene 1 "Verse" · 2 clips · bar 2 · 120 BPM · material\n/,
  );
  assert.equal(text(materialText(p, { scene: 1, bars: 2 })), text(materialText(p, { scene: 1, bars: "2" })));
  const r = text(materialText(p, { scene: 1, bars: "1-5" }));
  assert.match(r, /· bars 1–5 ·/);
  assert.match(r, /Clip "Clip" · bars 1–2 once\n/);
  // bar 2 has no notes: clips go into one line
  assert.match(text(materialText(p, { scene: 1, bars: "2" })), /^No notes in this range\.$/m);
  assert.match(text(materialText(p, { scene: 1, bars: "1" })), /### Kit/);
});

test("016/D7: a start past all clips that do not loop is not found with their bars; no clips keeps today's text", () => {
  const p = padProject();
  assert.deepEqual(materialText(p, { scene: 1, bars: "3" }), {
    notFound: "Bar 3 is past the end: Kit bars 1–2, Bass bars 1–2.",
  });
  assert.deepEqual(materialText(p, { scene: 1, bars: "3", tracks: ["bass"] }), {
    notFound: "Bar 3 is past the end: Bass bars 1–2.",
  });
  // a track without a clip in the scene: nothing to range over, today's text
  const lead = { ...p.tracks[1]!, index: 2, name: "Lead" };
  p.tracks.push(lead);
  const none = text(materialText(p, { scene: 1, bars: "3", tracks: ["lead"] }));
  assert.ok(none.endsWith("\nNo clips for the selected tracks."), none);
});

test("016/D7: bars after a loop end say the clip loops and show no pad lines", () => {
  const p = padProject();
  const clip = p.scenes[0]!.clips.find((c) => c.trackName === "Kit")!;
  clip.loop = { enabled: true, startPulses: 0, endPulses: 3840 };
  const r = text(materialText(p, { scene: 1, bars: "2-3", pads: ["A01", "A03"], ...kit }));
  assert.match(r, /· bars 2–3 ·/);
  assert.match(
    r,
    /### Kit · Drum kit, 4 pads · pads A01 Kick, A03 Hat\nClip "Clip" · bar 1 looped\nClip loops bar 1; later bars repeat them\.$/,
  );
  assert.doesNotMatch(r, /no notes in|same note/);
  // the loop makes the start valid even past every clip
  assert.equal("text" in materialText(p, { scene: 1, bars: "9", ...kit }), true);
  // a window that reaches into the loop shows the cut window and names silent pads
  const cut = text(materialText(p, { scene: 1, bars: "1-3", pads: ["A01", "A03"], ...kit }));
  assert.match(cut, /\nA03 Hat: no notes in bar 1\n/);
  assert.match(cut, /Clip loops bar 1; later bars repeat them\./);
});

test("016/D6: material with pads cuts notes to the window", () => {
  const p = padProject();
  const r = text(materialText(p, { scene: 1, bars: "1-2", pads: ["A01"], ...kit }));
  assert.match(r, /pads A01 Kick · 1 note\n/);
  assert.match(r, /B1 {15}B2/);
});

// ---- 016: real projects ----

const real = (name: string) => loadProject(fixture(name));

test("016/AC1, AC7: Berlin-35 TrapSoul, bars 1-2, Kick and A03: the example of the requirements", () => {
  const r = text(sequenceText(real("Berlin-35"), { bars: "1-2", tracks: ["TrapSoul"], pads: ["Kick", "A03"] }));
  // 019/D3 adds the sequence loop to the header, after the example was written
  const lines = r.split("\n").map((l) => l.trimEnd());
  assert.match(lines[0]!, / · sequence loop bars 1–4 · /);
  lines[0] = lines[0]!.replace(" · sequence loop bars 1–4", "");
  // the example of requirements.md, line by line (its "..." stands for the key line)
  const spec = readFileSync(new URL("../specs/016-narrower-queries/requirements.md", import.meta.url), "utf8");
  const example =
    /```\nget_sequence \{ "bars": "1-2", "tracks": \["TrapSoul"\], "pads": \["Kick", "A03"\] \}\n\n([^`]*)```/
      .exec(spec)![1]!
      .trimEnd()
      .split("\n");
  assert.equal(example[1], "...");
  // the example leaves out the "more notes outside the played bars" and the Grid line between header and ruler
  const shown = lines.slice(0, lines.indexOf("Pad sound:")); // 017 adds the block after the grid
  // 024/D4 adds the grid symbols to the header: the track line is found by its prefix
  const header = shown.find((l) => l.startsWith("### "));
  assert.deepEqual([shown[0], header, ...shown.slice(-4)], [example[0], example[2], ...example.slice(3)], r);
  assert.doesNotMatch(r, /Snare/);
});

test("016/D2: Berlin-35 A07 has the same shortened name in the unfiltered grid, the filtered grid and the header", () => {
  const p = real("Berlin-35");
  const kitTrack = p.tracks.find((t) => t.name.startsWith("TrapSoul"))!;
  assert.equal(kitTrack.pads[6]!.sampleNames[0], "TrapSoul-Hat-JS Pure Love FX Hat");
  const clip = p.sequences[0]!.arrangement.find((c) => c.trackName.startsWith("TrapSoul"))!;
  clip.notes = [
    { time: 0, note: kitTrack.pads[6]!.note, length: 60, velocity: 100, probability: 100, ratchet: 1, muted: false },
    ...clip.notes,
  ];
  const args = { bars: "1-2", tracks: ["TrapSoul"] };
  const unfiltered = text(sequenceText(p, args));
  const filtered = text(sequenceText(p, { ...args, pads: ["A07"] }));
  // shortening drops the shared words (TrapSoul, JS, Pure, Love), not the name's own
  assert.match(unfiltered, /\nA07 Hat FX Hat {2}/);
  assert.match(filtered, /\nA07 Hat FX Hat {2}/);
  assert.match(filtered, /· pads A07 Hat FX Hat · 1 note\n/);
});

test("016/AC2: Berlin-35 an unknown pad is not found, with the pads of the kit", () => {
  const r = sequenceText(real("Berlin-35"), { tracks: ["TrapSoul"], pads: ["Clap"] });
  assert.match(
    message(r),
    /^Pad "Clap" not found in TrapSoul-Kit-JS Pure Love 90 F#m\. Pads: A01 Kick, A02 Snare, A03 Hat, A04 Hat 2, /,
  );
});

test("016/AC3: Berlin-35 Cuts with a constructed clip: both pads on the sample are selected by the stored or the shown name", () => {
  const p = real("Berlin-35");
  const cuts = p.tracks.find((t) => t.name === "Cuts")!;
  const base = p.sequences[0]!.arrangement.find((c) => c.trackName.startsWith("TrapSoul"))!;
  p.sequences[0]!.arrangement.push({
    ...base,
    trackName: cuts.name,
    trackIndex: cuts.index,
    notes: [36, 88].map((note) => ({
      time: 0,
      note,
      length: 240,
      velocity: 100,
      probability: 100,
      ratchet: 1,
      muted: false,
    })),
  });
  for (const ref of ["A3 - Your Time Is Up (acapella)", "A3 Your Time Is Up (acapella)"]) {
    const r = text(sequenceText(p, { bars: 1, tracks: ["Cuts"], pads: [ref] }));
    assert.match(r, /pads A01 A3 Your Time Is Up \(acapella\), D05 A3 Your Time Is Up \(acapella\) · 2 notes/, ref);
  }
});

test("016/AC4: Berlin-34 Orch Snares: a pad with layers is named with the count and selected by any layer's name", () => {
  const p = real("Berlin-34");
  const snares = p.tracks.find((t) => t.name === "Acoustic-Perc-Orch Snares")!;
  const base = p.sequences[0]!.arrangement[0]!;
  p.sequences[0]!.arrangement.push({
    ...base,
    trackName: snares.name,
    trackIndex: snares.index,
    notes: [{ time: 0, note: 36, length: 240, velocity: 100, probability: 100, ratchet: 1, muted: false }],
  });
  const byLayer = text(sequenceText(p, { bars: 1, tracks: ["Orch Snares"], pads: ["Perc-Orch-Snare ST Hit 2"] }));
  assert.match(byLayer, /pads A01 ST Hit \+3 layers · 1 note/);
  assert.match(byLayer, /\nA01 ST Hit \+3 layers {2}X/);
  assert.equal(text(sequenceText(p, { bars: 1, tracks: ["Orch Snares"], pads: ["ST Hit"] })), byLayer);
});

test("016/AC8, AC5: Berlin-32 scene 2, Bass-2, bars 5-8: loop line; a drum plugin and an empty kit are rejected", () => {
  const p = real("Berlin-32");
  const r = text(materialText(p, { scene: 2, tracks: ["Bass-2"], bars: "5-8" }));
  assert.match(r, /^## Scene 2 "Verse" · 5 clips · bars 5–8 · 130 BPM · material$/m);
  assert.match(
    r,
    /Clip "Inst-Bass-F9 Filthy 808 140" · bars 1–4 looped\nClip loops bars 1–4; later bars repeat them\.$/,
  );
  assert.doesNotMatch(r, /No notes in this range/);
  assert.match(
    message(materialText(p, { scene: 2, tracks: ["Drum Synth"], pads: ["A01"] })),
    /^Drum Synth is a drum plugin and has no pads; ask for the whole track\.$/,
  );
  assert.equal(
    message(materialText(p, { scene: 2, tracks: ["Drum 004"], pads: ["A01"] })),
    "Drum 004 has no pads with samples.",
  );
});

test("016/D7: material with bars: Pitch not read names only the tracks of rendered entries", () => {
  const p = real("Berlin-32");
  const whole = text(materialText(p, { scene: 2 }));
  assert.match(whole, /^Pitch not read: shifts inside plugins \(Lead 1\) · keygroup tuning \(Bass-2\)$/m);
  // every clip with loop on loops (019/D1): in bar 9 Lead 1 repeats its loop and is named
  const looped = text(materialText(p, { scene: 2, bars: "9" }));
  assert.match(looped, /^Pitch not read: shifts inside plugins \(Lead 1\) · keygroup tuning \(Bass-2\)$/m);
  assert.match(looped, /Clip loops bars/);
  // with loop off, Lead 1 ends after bar 4 and is silent in bar 9 (changed before parsing, so the model stays whole)
  const file = decodeXpj(readFileSync(fixture("Berlin-32")));
  const scene2 = (file.data as any).sharedClipMatrixData[1].clips;
  scene2.find((c: any) => c.key === "Lead 1").value.loop = false;
  const r = text(materialText(parseProject(file), { scene: 2, bars: "9" }));
  assert.match(r, /^Pitch not read: keygroup tuning \(Bass-2\)$/m);
  assert.match(r, /\nNo notes in this range: .*Lead 1/);
  assert.doesNotMatch(r.split("\n\n")[0]!, /Lead 1/);
});

test("016/D6: material bars count hidden notes only inside the clip's window", () => {
  const r = text(materialText(real("Berlin-32"), { scene: 2, tracks: ["Bass-2"], bars: "1-2" }));
  assert.doesNotMatch(r, /more notes? outside the played bars/);
});

test("016/D4: unknown pads are de-duplicated ignoring case", () => {
  assert.match(
    message(sequenceText(padProject(), { pads: ["Clap", "clap", "CLAP"], ...kit })),
    /^Pad "Clap" not found in Kit\./,
  );
  assert.match(message(sequenceText(padProject(), { pads: ["A4", "a04", "A04"], ...kit })), /^Pad "A4" not found/);
});

test("016/D6: hidden and muted counts cover the selected pads only", () => {
  const p = padProject();
  const clip = p.sequences[0]!.arrangement.find((c) => c.trackName === "Kit")!;
  const hit = { time: 0, length: 240, velocity: 100, probability: 100, ratchet: 1, muted: false };
  clip.notes = [
    { ...hit, note: 36 },
    { ...hit, note: 38, muted: true },
    { ...hit, note: 38, time: 99999 },
    { ...hit, note: 40, time: 99999 },
    { ...hit, note: 40, time: 99999 },
  ];
  const all = text(sequenceText(p, kit));
  assert.match(all, /· 2 notes \(1 muted\)/);
  assert.match(all, /3 more notes outside the played bars/);
  const snare = text(sequenceText(p, { pads: ["A02"], ...kit }));
  assert.match(snare, /pads A02 Snare · 1 note \(1 muted\)\n1 more note outside the played bars/);
  assert.match(
    text(sequenceText(p, { pads: ["A01"], ...kit })),
    /pads A01 Kick · 1 note\n(?!.*outside the played bars)/,
  );
});

test("024/D4: the note format and the grid symbols are explained once, in the header, only when used", () => {
  const p = real("Berlin-34");
  const count = (r: string, re: RegExp) => r.split("\n").filter((l) => re.test(l)).length;
  const mixed = text(materialText(p, { scene: 1 }));
  assert.equal(count(mixed, /^Format: /), 1);
  assert.equal(count(mixed, /^Grid symbols: /), 1);
  // both before the first track block
  const firstTrack = mixed.indexOf("\n### ");
  assert.ok(mixed.indexOf("Format: ") < firstTrack && mixed.indexOf("Grid symbols: ") < firstTrack, mixed);
  // a kit keeps its own step line
  assert.match(mixed, /\nGrid: 16th notes( · m = muted \(not heard\))?\n/);
  const drums = text(materialText(p, { scene: 1, tracks: ["TrapSoul"] }));
  assert.equal(count(drums, /^Format: /), 0);
  assert.equal(count(drums, /^Grid symbols: /), 1);
  const melodic = text(materialText(p, { scene: 1, tracks: ["Bass 1"] }));
  assert.equal(count(melodic, /^Format: /), 1);
  assert.equal(count(melodic, /^Grid symbols: /), 0);
  const seq = text(sequenceText(p, { bars: "1-8" }));
  assert.equal(count(seq, /^Format: /), 1);
  assert.equal(count(seq, /^Grid symbols: /), 1);
});
