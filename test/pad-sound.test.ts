import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadProject } from "../src/parse.ts";
import { loadCurrentProject } from "../src/current.ts";
import { toolHandlers } from "../src/mcp.ts";
import { renderOverview } from "../src/render.ts";
import { materialText, sequenceText } from "../src/views.ts";
import type { Project } from "../src/model.ts";
import type { Deps } from "../src/source.ts";
import { fixture } from "./fixture.ts";
import { fakeMpc, listingText, ok, sampleFilesOf, sampleStream, tempEnv, wavHeader, noMidi } from "./helpers.ts";

const text = (r: object) => ("text" in r ? (r.text as string) : assert.fail(JSON.stringify(r)));

/** Berlin-34 with made-up sample files: the keys loop is 48 kHz, 687761 frames; the kick 44.1 kHz, 7327 frames. */
function berlin34(): Project {
  const p = loadProject(fixture("Berlin-34"));
  p.sampleFiles = sampleFilesOf({
    "TrapSoul-Music-JS Surreal Keys Lp 134 D#.wav": { rate: 48000, frames: 687761 },
    "TrapSoul-Kick-JS Surreal Kick.wav": { rate: 44100, frames: 7327 },
  });
  return p;
}

const KEYS =
  "A16 Music Keys Lp 134 D# · 8 bars (14.3 s) · from bar 5, sounds into bar 8, runs 4 bars past the end · warp 134 BPM · one shot · mono · sample key D# Natural Minor, sample tempo 134";

test("017/AC3: Berlin-34, A16 note in bar 5, bar 8: the example of the requirements, with and without pads", () => {
  const withPads = text(sequenceText(berlin34(), { tracks: ["TrapSoul"], pads: ["A16"], bars: "8" }));
  const spec = readFileSync(
    new URL("../specs/017-sample-length-pad-settings/requirements.md", import.meta.url),
    "utf8",
  );
  const example = /```\nget_sequence \{ "tracks": \["TrapSoul"\], "pads": \["A16"\], "bars": "8" \}\n\n([^`]*)```/
    .exec(spec)![1]!
    .trimEnd()
    .split("\n");
  const lines = withPads.split("\n");
  assert.equal(example.length, 4);
  assert.deepEqual(lines.slice(-example.length), example);
  assert.equal(example[3], KEYS);
  const without = text(sequenceText(berlin34(), { tracks: ["TrapSoul"], bars: "8" }));
  assert.ok(without.split("\n").includes(KEYS));
  assert.ok(without.split("\n").includes("A01 Kick · 0.17 s · one shot · mono"));
});

test("017/D2: a kit that only sounds into the range is shown with header and block, not on the no-notes line", () => {
  const p = berlin34();
  const kit = p.sequences[0]!.arrangement.find((c) => c.trackName.startsWith("TrapSoul"))!;
  kit.notes = kit.notes.filter((n) => n.time < 7 * 3840);
  const r = text(sequenceText(p, { tracks: ["TrapSoul", "Bass 2"], bars: "8" }));
  assert.match(r, /### TrapSoul-Kit-JS Surreal 134 D#m · Drum kit, 16 pads · 0 notes\nPad sound:\n/);
  assert.ok(r.split("\n").includes(KEYS));
  assert.doesNotMatch(r, /No notes in this range: .*TrapSoul/);
  // the kick (0.17 s) does not sound into the range; the pads without a sample file may (unknown end)
  assert.doesNotMatch(r, /A01 Kick/);
});

test("017/D2: no block in the overview, none for other tracks; sound lines only in drum kits", () => {
  const p = berlin34();
  assert.doesNotMatch(renderOverview(p), /Pad sound/);
  const bass = text(sequenceText(p, { tracks: ["Bass 2"], bars: "8" }));
  assert.doesNotMatch(bass, /Pad sound/);
});

test("017/D4: unavailable sample files are said once under the title, only when a block is shown", () => {
  const p = loadProject(fixture("Berlin-34"));
  p.sampleFiles = sampleFilesOf({}, 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  const r = text(sequenceText(p, { tracks: ["TrapSoul"], bars: "5-8" }));
  assert.equal(r.split("\n")[1], 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  assert.equal(r.split("Sample lengths unknown").length, 2);
  assert.match(r, /A16 Music Keys Lp 134 D# · warp 134 BPM · one shot · mono/);
  assert.doesNotMatch(text(sequenceText(p, { tracks: ["Bass 2"], bars: "5-8" })), /Sample lengths unknown/);
  const m = text(materialText(p, { scene: "1", tracks: ["TrapSoul"] }));
  assert.equal(m.split("\n")[1], 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
});

test("017/D3: material: the sound runs past the end of the clip's played part", () => {
  const p = berlin34();
  const r = text(materialText(p, { scene: "1", tracks: ["TrapSoul"], pads: ["A16"] }));
  assert.match(
    r,
    new RegExp(
      `Pad sound:\\nA16 Music Keys Lp 134 D# · 8 bars \\(14\\.3 s\\) · runs 4 bars past the end · warp 134 BPM`,
    ),
  );
  // with bars the window moves; the sound that started in bar 5 sounds into bar 8
  const late = text(materialText(p, { scene: "1", tracks: ["TrapSoul"], pads: ["A16"], bars: "8" }));
  assert.match(late, /· from bar 5, sounds into bar 8, runs 4 bars past the end · warp/);
  const none = text(materialText(p, { scene: "3", tracks: ["TrapSoul"], pads: ["A16"] }));
  assert.match(none, /A16 Music Keys Lp 134 D# · 8 bars \(14\.3 s\) · warp 134 BPM/);
});

test("017/D4: through the MCP tools, the headers are read once with the project file", async () => {
  const bytes = readFileSync(fixture("Berlin-34"));
  const path = "/media/disk-a/Projects/Berlin-34.xpj";
  const mpc = fakeMpc(
    ok(listingText(path, [["/media/disk-a", ""]], [{ path, mtime: 1_700_000_000, size: bytes.length }])),
    { [path]: bytes },
    ok(
      sampleStream([
        {
          name: "TrapSoul-Music-JS Surreal Keys Lp 134 D#.wav",
          bytes: wavHeader({ rate: 48000, frames: 687761, extra: ["atem", "smpl", "meta"] }),
        },
        { name: "TrapSoul-Kick-JS Surreal Kick.wav", bytes: wavHeader({ rate: 44100, frames: 7327 }) },
      ]),
    ),
  );
  const deps: Deps = { run: mpc.run, midi: noMidi, now: () => new Date(1_700_000_600_000), env: tempEnv() };
  const h = toolHandlers(() => loadCurrentProject(deps));
  const first = await h.get_sequence({ tracks: ["TrapSoul"], pads: ["A16"], bars: "8" });
  assert.ok(first.content[0]!.text.endsWith(`Pad sound:\n${KEYS}`), first.content[0]!.text);
  const callsAfterFirst = mpc.calls.length;
  await h.get_material({ scene: 1, tracks: ["TrapSoul"] });
  // one discovery call more, no transfer and no header read
  assert.equal(mpc.calls.length, callsAfterFirst + 1);
  assert.equal(mpc.calls.filter((c) => c.input?.startsWith("d='")).length, 1);
});

test("017/D2, D4: Berlin-34 --bars 8-8 without a sample folder: a carried-over hit of unknown length is not listed", () => {
  const p = loadProject(fixture("Berlin-34"));
  p.sampleFiles = sampleFilesOf({}, 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  const r = text(sequenceText(p, { tracks: ["TrapSoul"], bars: "8-8" }));
  assert.equal(r.split("\n")[1], 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  assert.doesNotMatch(r, /sample file not found|sounds into: unknown/);
  assert.match(r, /\nA01 Kick · one shot · mono\n/);
  assert.doesNotMatch(r, /\nA16 Music Keys Lp 134 D# · /);
});

test("017/D4: Berlin-34 --bars 8 without a sample folder: no pad line repeats the unknown length, the unavailable line is once", () => {
  const p = loadProject(fixture("Berlin-34"));
  p.sampleFiles = sampleFilesOf({}, 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  const r = text(sequenceText(p, { tracks: ["TrapSoul"], bars: "8" }));
  assert.equal(r.split("Sample lengths unknown").length, 2);
  assert.doesNotMatch(r, /sample file not found|sounds into: unknown/);
  assert.match(r, /Pad sound:\nA01 Kick · one shot · mono/);
});

test("017/D5: get_sequence note times are on the sequence timeline: a clip start is not added again", () => {
  const p = berlin34();
  const kit = p.sequences[0]!.arrangement.find((c) => c.trackName.startsWith("TrapSoul"))!;
  kit.startPulses = 4 * 3840;
  const r = text(sequenceText(p, { tracks: ["TrapSoul"], pads: ["A16"], bars: "8" }));
  assert.ok(r.split("\n").includes(KEYS));
});
