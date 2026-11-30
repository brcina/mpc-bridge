import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXpj } from "../src/xpj.ts";
import { parseProject } from "../src/parse.ts";
import { materialText, overviewText, sequenceText } from "../src/views.ts";
import { describeError } from "../src/messages.ts";
import type { FetchError } from "../src/errors.ts";
import { makeXpj, songData } from "./helpers.ts";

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
  assert.equal(text(sequenceText(project, { sequence: 2, locator: 2 })), text(sequenceText(project, { sequence: 2, locator: "Chorus" })));
});

test("004/D17: not found is a normal result naming what exists", () => {
  assert.deepEqual(sequenceText(project, { sequence: 9 }), { notFound: 'Sequence 9 not found. Sequences: 1 "Short", 2 "Long"' });
  assert.match((sequenceText(project, { sequence: 2, locator: "nope" }) as { notFound: string }).notFound, /Locators: 1 "Intro" @1/);
  assert.match((sequenceText(project, { bars: "99" }) as { notFound: string }).notFound, /past the end/);
  assert.match((sequenceText(project, { tracks: ["zzz"] }) as { notFound: string }).notFound, /Track "zzz" not found\. Tracks: 1 Kit, 2 Bass/);
  assert.match((materialText(project, { scene: 5 }) as { notFound: string }).notFound, /Scenes with content: 1 "Verse"/);
});

test("004/D17: locator with bars, and unreadable bars, are invalid input", () => {
  assert.deepEqual(sequenceText(project, { locator: "a", bars: "1" }), { invalid: "locator and bars cannot be combined.", usage: true });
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
  for (const sequence of ["", "  "]) assert.match((sequenceText(project, { sequence }) as { notFound: string }).notFound, /Sequence .* not found/);
});

test("004/D14: bars may be a number: that bar", () => {
  assert.equal(text(sequenceText(project, { sequence: 2, bars: 2 })), text(sequenceText(project, { sequence: 2, bars: "2" })));
});

test("004/D5: MCP messages name no CLI commands and no cache", () => {
  const errors: FetchError[] = [
    { kind: "noCurrentProject" },
    { kind: "openNotFound", name: "X" },
    { kind: "offline", host: "root@mpc.example" },
    { kind: "hostKey", host: "root@mpc.example" },
    { kind: "loginRefused", host: "root@mpc.example" },
    { kind: "connectionRefused", host: "root@mpc.example" },
    { kind: "device", stderr: "boom" },
    { kind: "config", file: "/c.json", problem: "bad" },
    { kind: "invalidFile", path: "a.xpj", problem: "bad gzip" },
  ];
  for (const e of errors) assert.doesNotMatch(describeError(e, "mcp").message, /mpc-bridge|Cached|cache/, e.kind);
  assert.equal(describeError({ kind: "noCurrentProject" }, "mcp").message, "No open project detected on the MPC (new and not saved yet?). Ask the user to save it once.");
  assert.equal(describeError({ kind: "offline", host: "root@mpc.example" }, "mcp").message, "Offline: mpc.example not reachable. Is the MPC on, on the same Wi-Fi, with developer mode enabled?");
  assert.equal(describeError({ kind: "invalidFile", path: "a", problem: "p" }, "mcp").message, "Project file is not valid: p");
  assert.equal(describeError({ kind: "device", stderr: "boom" }, "mcp").message, "Command on the MPC failed: boom");
});
