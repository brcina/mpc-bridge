import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { loadProject } from "../src/parse.ts";
import { sequenceText } from "../src/views.ts";
import { fixture } from "./fixture.ts";
import { INSTRUCTIONS, TOOL_TEXTS, toolHandlers } from "../src/mcp.ts";
import { assistantDocs } from "../tools/docs/assistant-interface.ts";

/** What the assistant is told: the instructions and every tool description (024/D3). */
const ALL_TEXTS = [INSTRUCTIONS, ...Object.values(TOOL_TEXTS).map((t) => t.description)].join("\n\n");
import { loadCurrentProject } from "../src/current.ts";
import { runCli } from "../src/cli.ts";
import { FetchFailure } from "../src/errors.ts";
import { fail, fakeMpc, isSamplesCall, listingText, makeXpj, ok, songData, tempEnv, noMidi } from "./helpers.ts";
import type { Deps } from "../src/source.ts";

const A = "/media/disk-a/Projects";
const song = { path: `${A}/Song.xpj`, mtime: 1_700_000_000 };
const now = new Date(1_700_000_600_000);

function online(current = song.path, bytes = makeXpj(songData())) {
  const listed = { ...song, size: bytes.length };
  const mpc = fakeMpc(ok(listingText(current, [["/media/disk-a", ""]], [listed])), { [song.path]: bytes });
  const deps: Deps = { run: mpc.run, midi: noMidi, now: () => now, env: tempEnv() };
  return { mpc, deps };
}

const handlers = (deps: Deps) => toolHandlers(() => loadCurrentProject(deps));
const text = (r: { content: { text: string }[] }) => r.content[0]!.text;

test("004/D11, 007/D14: every result starts with the source line, after the read-only notice", async () => {
  const { deps } = online();
  const h = handlers(deps);
  for (const r of [await h.get_overview(), await h.get_sequence({}), await h.get_material({ scene: 1 })]) {
    assert.equal(r.isError, undefined);
    assert.match(text(r), /^READ-ONLY MODE: [^\n]*\nSource: MPC · Song · saved .* \(10 min ago\) · drive 1\n/);
  }
});

test("004/D14: get_sequence defaults: whole when short, locators when over 16 bars", async () => {
  const h = handlers(online().deps);
  assert.doesNotMatch(text(await h.get_sequence({})), /Choose a locator/);
  const long = text(await h.get_sequence({ sequence: "Long" }));
  assert.match(long, /Choose a locator or a bar range\./);
  assert.match(long, /"Chorus"/);
  assert.match(text(await h.get_sequence({ sequence: 2, locator: "Chorus", tracks: ["bass"] })), /locator "Chorus"/);
});

test("004/D17: not found is a normal result, invalid input an error result", async () => {
  const h = handlers(online().deps);
  const missing = await h.get_sequence({ sequence: 9 });
  assert.equal(missing.isError, undefined);
  assert.match(text(missing), /Sequence 9 not found\. Sequences: 1 "Short", 2 "Long"/);
  assert.equal((await h.get_material({ scene: 7 })).isError, undefined);
  const both = await h.get_sequence({ locator: "a", bars: "1" });
  assert.equal(both.isError, true);
  assert.equal(text(both), "locator and bars cannot be combined.");
  assert.equal((await h.get_sequence({ bars: "x" })).isError, true);
});

test("004/D5: errors are only the message, flagged as errors", async () => {
  const cases: [Deps, RegExp][] = [
    [
      { ...online().deps, run: fakeMpc(fail(255, "Operation timed out")).run },
      /^Offline: mpc-live-iii\.local not reachable\. Is the MPC on/,
    ],
    [online("").deps, /^No open project detected on the MPC/],
    [
      { ...online().deps, run: fakeMpc(fail(255, "Host key verification failed.")).run },
      /^SSH does not know the host key/,
    ],
    [online("/media/gone/Projects/Old.xpj").deps, /^Open project "Old" not found/],
    [online(song.path, Buffer.from("junk")).deps, /^Project file is not valid: /],
  ];
  for (const [deps, pattern] of cases) {
    const r = await handlers(deps).get_overview();
    assert.equal(r.isError, true);
    assert.match(text(r), pattern);
    assert.ok(!text(r).includes("Source:"));
  }
});

test("004/D5: offline never serves the cache", async () => {
  const { deps } = online();
  await handlers(deps).get_overview();
  const offline = { ...deps, run: fakeMpc(fail(255, "Operation timed out")).run };
  const r = await handlers(offline).get_overview();
  assert.equal(r.isError, true);
  assert.doesNotMatch(text(r), /cache|Song/i);
});

test("004/D4: every call asks the MPC; an unchanged file is transferred and parsed once", async () => {
  const { mpc, deps } = online();
  const h = handlers(deps);
  await h.get_overview();
  await h.get_sequence({});
  await h.get_material({ scene: 1 });
  assert.equal(mpc.calls.filter((c) => c.args.includes("sh") && !isSamplesCall(c.input)).length, 3);
  assert.equal(mpc.calls.filter((c) => !c.args.includes("sh")).length, 1);
  // the sample headers are read once with the transfer, not on every call (017/D4)
  assert.equal(mpc.calls.filter((c) => isSamplesCall(c.input)).length, 1);
  const a = await loadCurrentProject(deps);
  const b = await loadCurrentProject(deps);
  assert.equal(a.project.tracks, b.project.tracks);
});

test("004/D4: a changed file is parsed again", async () => {
  const first = online();
  const a = await loadCurrentProject(first.deps);
  const other = fakeMpc(ok(listingText(song.path, [["/media/disk-a", ""]], [{ ...song, mtime: song.mtime + 60 }])), {
    [song.path]: makeXpj({ ...(songData() as object), masterTempo: 99 }),
  });
  const b = await loadCurrentProject({ ...first.deps, run: other.run });
  assert.notEqual(a.project, b.project);
  assert.equal(b.project.masterTempo, 99);
});

test("004/D4: tool calls at the same time ask the MPC once, a later call asks again", async () => {
  const { mpc, deps } = online();
  const h = handlers(deps);
  await Promise.all([h.get_overview(), h.get_sequence({}), h.get_material({ scene: 1 })]);
  // discovery, transfer, sample headers
  assert.equal(mpc.calls.length, 3);
  await h.get_overview();
  assert.equal(mpc.calls.length, 4);
});

test("004/D4: the same content under another name shows the new name", async () => {
  const a = await loadCurrentProject(online().deps);
  const path = song.path.replace(/[^/]+\.xpj$/, "Copy.xpj");
  const bytes = makeXpj(songData());
  const copy = fakeMpc(ok(listingText(path, [["/media/disk-a", ""]], [{ ...song, path, size: bytes.length }])), {
    [path]: bytes,
  });
  const b = await loadCurrentProject({ run: copy.run, midi: noMidi, now: () => now, env: tempEnv() });
  assert.notEqual(a.project.name, "Copy");
  assert.equal(b.project.name, "Copy");
});

test("004/D16: the instructions do not take the changing age for a change of the song", () => {
  assert.match(INSTRUCTIONS, /A new copy time or the age in brackets alone is no reason to/);
});

test("004/D20: sequence and scene results name the key for the whole sequence or scene", async () => {
  const h = handlers(online().deps);
  const overview = text(await h.get_overview());
  const declared = /(key \S+ [^·\n]+ \(Pad Perform[^)]*\)|key unknown: [^\n]+?)(?= · |\n)/.exec(overview)![1]!;
  const seq = text(await h.get_sequence({ sequence: 2, locator: "Chorus", tracks: ["bass"] }));
  assert.ok(seq.includes(`Whole sequence: ${declared} · `), seq);
  assert.ok(text(await h.get_material({ scene: 1 })).includes(`Whole scene: ${declared} · `));
});

test("004/D17: blank optional references count as not given, a blank scene matches nothing", async () => {
  const h = handlers(online().deps);
  assert.equal(
    text(await h.get_sequence({ sequence: 2, locator: "", bars: " " })),
    text(await h.get_sequence({ sequence: 2 })),
  );
  const range = await h.get_sequence({ sequence: 2, bars: "1", locator: "" });
  assert.equal(range.isError, undefined);
  assert.match(text(await h.get_material({ scene: " " })), /not found/);
});

test("004/D5: loadCurrentProject throws typed errors", async () => {
  await assert.rejects(
    loadCurrentProject(online("").deps),
    (e: unknown) => e instanceof FetchFailure && e.error.kind === "noCurrentProject",
  );
});

test("004/D11: tool text equals the CLI output for the same arguments", async () => {
  const { deps } = online();
  const h = handlers(deps);
  const cli = async (args: string[]) => {
    let out = "";
    const code = await runCli(args, deps, { stdout: (s) => (out += s), stderr: () => {} });
    assert.equal(code, 0);
    return out;
  };
  assert.equal(text(await h.get_overview()) + "\n", await cli(["overview"]));
  assert.equal(
    text(await h.get_sequence({ sequence: 2, locator: "Chorus", tracks: ["bass"] })) + "\n",
    await cli(["sequence", "--seq", "2", "--locator", "Chorus", "--track", "bass"]),
  );
  assert.equal(text(await h.get_sequence({ sequence: 2 })) + "\n", await cli(["sequence", "--seq", "2"]));
  assert.equal(text(await h.get_material({ scene: 1 })) + "\n", await cli(["material", "1"]));
  assert.equal(text(await h.get_sequence({})) + "\n", await cli(["sequence"]));
  assert.equal(
    text(await h.get_sequence({ bars: "1-2", tracks: [2] })) + "\n",
    await cli(["sequence", "--bars", "1-2", "--track", "2"]),
  );
  assert.equal(text(await h.get_sequence({ bars: 2 })) + "\n", await cli(["sequence", "--bars", "2"]));
  assert.equal(text(await h.get_sequence({ tracks: [""] })) + "\n", await cli(["sequence", "--track", ""]));
});

test("004/D16: the instructions say what to do", async () => {
  // 024/D3: checked in the generated document, which holds the instructions and the tool descriptions
  const doc = await assistantDocs();
  assert.match(doc, /Call get_overview first/);
  assert.match(doc, /Pad Perform/);
  assert.match(doc, /"sounds" part of its range line/);
  assert.match(doc, /"Pitch not read"/);
  assert.match(doc, /how old/);
  assert.match(doc, /do not load all notes/);
  assert.match(doc, /Answer each new question .* from a fresh tool call/);
});

test("004/D6: stdio smoke test: initialize and tools/list, only protocol on stdout", async () => {
  const env = { ...process.env, ...tempEnv({ MPC_HOST: "nobody@invalid.invalid" }) };
  const child = spawn(process.execPath, ["src/cli.ts", "mcp"], { cwd: new URL("..", import.meta.url).pathname, env });
  let stdout = "";
  let stderr = "";
  child.stdout.on("data", (c: Buffer) => (stdout += c));
  child.stderr.on("data", (c: Buffer) => (stderr += c));
  const send = (m: object) => child.stdin.write(JSON.stringify(m) + "\n");
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve));

  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_material", arguments: {} } });
  send({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "get_sequence", arguments: { track: ["Bass"] } },
  });
  const deadline = Date.now() + 15_000;
  while (!(/"id":3/.test(stdout) && /"id":4/.test(stdout)) && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 50));
  child.stdin.end();
  assert.equal(await exited, 0, stderr);

  const messages = stdout
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { jsonrpc: string; id?: number; result?: any; error?: unknown });
  assert.ok(messages.every((m) => m.jsonrpc === "2.0"));
  const init = messages.find((m) => m.id === 1)!.result;
  assert.equal(init.serverInfo.name, "mpc-mate");
  assert.match(init.instructions, /Call get_overview first/);
  const tools = messages.find((m) => m.id === 2)!.result.tools as {
    name: string;
    annotations: { readOnlyHint: boolean };
  }[];
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    "get_current_state",
    "get_material",
    "get_overview",
    "get_sequence",
    "take_back_clip",
    "write_clip",
  ]);
  // the tools that change the MPC are not marked read-only, so that a client can ask the user first (008/D16)
  const writing = new Set(["write_clip", "take_back_clip"]);
  assert.ok(tools.every((t) => t.annotations.readOnlyHint === !writing.has(t.name)));
  // a call that fails the schema (scene missing) is rejected before any handler, so no ssh runs
  const bad = messages.find((m) => m.id === 3)!;
  assert.ok(bad.error || bad.result?.isError === true, JSON.stringify(bad));
  // a misspelled argument is named, not dropped
  assert.match(JSON.stringify(messages.find((m) => m.id === 4)), /nrecognized key.*track/);
});

test("016/D9, D10: the tools take pads and material bars, with the descriptions of D9", async () => {
  const { deps } = online();
  const h = handlers(deps);
  // accepted by the handlers and the same text as the CLI
  const bad = await h.get_sequence({ pads: ["A01"] });
  assert.equal(bad.isError, true);
  assert.match(text(bad), /^pads needs the drum kit in tracks\.$/);
  assert.doesNotMatch(text(bad), /mpc-mate|--/);
  const bars = await h.get_material({ scene: 1, bars: "1" });
  assert.match(text(bars), /· bar 1 ·/);
  // a call with tracks and pads gives the view's text behind the source line
  const real = loadProject(fixture("Berlin-35"));
  const args = { bars: "1-2", tracks: ["TrapSoul"], pads: ["Kick", "A03"] };
  const ph = toolHandlers(async () => ({ project: real, line: "Source: test" }));
  const good = await ph.get_sequence(args);
  assert.equal(good.isError, undefined);
  const view = sequenceText(real, args);
  assert.equal(text(good), `Source: test\n${"text" in view ? view.text : assert.fail(JSON.stringify(view))}`);
});

test("016/D9: the schemas accept pads and, for get_material, bars", async () => {
  const env = { ...process.env, ...tempEnv({ MPC_HOST: "nobody@invalid.invalid" }) };
  const child = spawn(process.execPath, ["src/cli.ts", "mcp"], { cwd: new URL("..", import.meta.url).pathname, env });
  let stdout = "";
  child.stdout.on("data", (c: Buffer) => (stdout += c));
  const send = (m: object) => child.stdin.write(JSON.stringify(m) + "\n");
  const exited = new Promise<number | null>((resolve) => child.on("close", resolve));
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  const deadline = Date.now() + 15_000;
  while (!/"id":2/.test(stdout) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  child.stdin.end();
  await exited;
  const messages = stdout
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { id?: number; result?: any });
  const tools = messages.find((m) => m.id === 2)!.result.tools as {
    name: string;
    description: string;
    inputSchema: { properties: Record<string, { description?: string }> };
  }[];
  const props = (name: string) => tools.find((t) => t.name === name)!.inputSchema.properties;
  assert.ok(props("get_sequence").pads && props("get_material").pads && props("get_material").bars);
  assert.match(
    props("get_sequence").pads!.description!,
    /label like A01, or the exact pad or sample name from an earlier result; no partial match, unlike tracks\./,
  );
  assert.match(props("get_material").pads!.description!, /no partial match, unlike tracks/);
  assert.match(props("get_material").bars!.description!, /numbered as the result shows them/);
  assert.match(props("get_sequence").bars!.description!, /as the result shows them/);
  assert.match(
    tools.find((t) => t.name === "get_material")!.description,
    /With one track in tracks, that track's clip in the scene alone\./,
  );
  for (const name of ["get_sequence", "get_material"]) {
    const d = tools.find((t) => t.name === name)!.description;
    assert.match(d, /Drum kits get a block "Pad sound" under their grid/);
    assert.match(d, /sample length, without envelope/);
    assert.match(d, /sample key is detected by the MPC and unreliable for percussion one-shots/);
  }
  assert.doesNotMatch(tools.find((t) => t.name === "get_overview")!.description, /Pad sound/);
});

test("023/D11: the instructions name the key tag as the user's own statement and the fit line as no choice", async () => {
  // 024/D3: checked in the generated document, which holds the instructions and the tool descriptions
  const doc = await assistantDocs();
  assert.match(doc, /key tag in a sequence or scene name/);
  assert.match(doc, /goes before Pad Perform/);
  assert.match(doc, /"notes fit" lists every scale that holds all notes played, not a choice/);
});

test("024/D3: what belongs to one tool is in its description; the server sends the texts of TOOL_TEXTS", () => {
  assert.match(TOOL_TEXTS.get_overview.description, /overview is enough; do not load all notes/);
  for (const t of [TOOL_TEXTS.get_sequence, TOOL_TEXTS.get_material]) {
    assert.match(t.description, /"velocity N%"/);
    assert.match(t.description, /Note off: the sound starts when the note ends and plays once\./);
  }
  assert.doesNotMatch(INSTRUCTIONS, /velocity N%|do not load all notes/);
  // nothing lost: the sentences of 004/D16 and 023/D11 are still said somewhere
  for (const re of [/Call get_overview first/, /"Pitch not read"/, /goes before Pad Perform/, /not a choice/])
    assert.match(ALL_TEXTS, re);
});
