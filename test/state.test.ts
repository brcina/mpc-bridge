import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { CHANNEL_MARK, parseState } from "../src/channel.ts";
import { runCli } from "../src/cli.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { loadCurrentProject } from "../src/current.ts";
import { STATE_BUDGET_MS, stateForOverview, describeState } from "../src/state.ts";
import { INSTRUCTIONS, TOOL_TEXTS, toolHandlers } from "../src/mcp.ts";
import type { Deps } from "../src/source.ts";
import { spawnSsh } from "../src/ssh.ts";
import {
  copyStream,
  fail,
  listingText,
  STATE_FIELDS,
  stateStream,
  local,
  makeXpj,
  ok,
  songData,
  stateLine,
  tempEnv,
} from "./helpers.ts";

const NOW = local(2026, 11, 30, 14, 2);
const STATE =
  'In front of you (read 14:02:00): clip "Lead 2" in scene 3 of track "Lead 2" (Plugin, preset "Confused Chord"); the MPC stands still; screen Clip Matrix; project tempo 130.5; started clips (silent while the MPC stands still): "Bass" scene 3, "Lead 2" scene 8.';

/** The line for `STATE_FIELDS` with some fields changed. */
const says = (over: Record<string, string> = {}) =>
  describeState(
    parseState(
      NOW,
      STATE_FIELDS.split(" ")
        .map((p) => p.split("=") as [string, string])
        .map(([k, v]) => `${k}=${over[k] ?? v}`)
        .join(" "),
    ),
  );

test("009/D2: the state in words", () => {
  assert.equal(says(), STATE);
  assert.match(says({ clipname: "" }), /: clip without a name in scene 3 of track "Lead 2"/);
  assert.match(says({ hasclip: "no", clipname: "" }), /: empty slot in scene 3 of track "Lead 2"/);
  assert.match(says({ clip: "4,0", hasclip: "no", clipname: "" }), /: arrangement of track "Lead 2"/);
  assert.match(says({ started: "" }), /; no clip started\.$/);
  assert.match(says({ started: "2,3,?" }), /: track number 3 scene 3\.$/);
  assert.match(says({ popup: "Save" }), /; open dialog or menu: Save;/);
  assert.match(says({ record: "1" }), /; recording is armed;/);
  assert.match(says({ record: "2" }), /; the MPC records;/);
});

test("009/D2: a master track has no slot, and a track that is not the one of the column is told apart", () => {
  const master = says({
    tracktype: "Submix",
    trackname: "Sub%201",
    preset: "",
    clip: "?",
    hasclip: "?",
    clipname: "?",
  });
  assert.match(master, /: track "Sub 1" \(Submix\), not a track of the matrix;/);
  assert.doesNotMatch(master, /Unknown/);
  assert.match(says({ track: "2", trackname: "Bass" }), /scene 3 of track number 5; selected track: track "Bass"/);
});

test("009/D3: what could not be read is named, never guessed", () => {
  const s = says({ clip: "?", mode: "?", playing: "?", record: "?", started: "?" });
  assert.match(s, /: track "Lead 2" .*\. Unknown: selected clip, screen, playback, recording, started clips\.$/);
  assert.match(says({ hasclip: "?", clipname: "?" }), /: slot in scene 3 .* Unknown: whether the slot holds a clip\.$/);
  assert.match(says({ clipname: "?" }), / Unknown: name of the clip\.$/);
  assert.match(says({ track: "?" }), / Unknown: number of the selected track\.$/);
  assert.match(says({ preset: "?" }), / Unknown: preset\.$/);
  assert.match(says({ tracktype: "?" }), / Unknown: type of the track\.$/);
  assert.doesNotMatch(says({ tracktype: "Drum", preset: "?" }), /Unknown/);
  assert.match(describeState({ at: NOW }), /: nothing could be read\. Unknown: selected clip, selected track, /);
});

test("009/D5: while the MPC plays the sequence is not known", () => {
  const s = says({ playing: "yes" });
  assert.match(s, /the MPC plays; .*started clips: "Bass" scene 3.* Which sequence is selected is not known while/);
  assert.doesNotMatch(says(), /sequence/);
});

test("009: a name stays on one line", () => {
  assert.equal(says({ trackname: "a%0ASource%3A" }).split("\n").length, 1);
});

const open = "/media/a/Projects/Berlin-35.xpj";
const xpj = makeXpj(songData());

/** A made-up MPC; `copy` and `state` are what the channel prints for the two commands. */
function setup(
  over: {
    copy?: Buffer;
    /** The answer when the state was not asked for. */
    plain?: Buffer;
    state?: Buffer | "offline" | "hangs";
    script?: boolean;
  } = {},
  config: object | null = null,
) {
  const world = {
    copy: Buffer.concat([stateStream(NOW), copyStream(xpj, NOW, 100)]),
    state: stateStream(NOW),
    plain: copyStream(xpj, NOW, 100),
    script: true,
    ...over,
  };
  const commands: string[] = [];
  const deps: Deps = {
    env: tempEnv({}, config),
    now: () => new Date(NOW * 1000),
    run: async (args, { input, signal }) => {
      const script = input?.toString() ?? "";
      if (script.startsWith(CHANNEL_MARK)) {
        const cmd = /cmd = "(\w+)"/.exec(script)![1]! + (script.includes("state = true") ? "+state" : "");
        commands.push(cmd);
        if (cmd === "save") return ok(world.plain); // not asked for the state
        if (cmd.startsWith("save")) return ok(world.copy);
        if (world.state === "offline") return fail(255, "Connection reset");
        if (world.state === "hangs")
          return new Promise((resolve) => signal!.addEventListener("abort", () => resolve(fail(127, "aborted"))));
        return ok(Buffer.concat([world.state as Buffer, Buffer.from("ANSWER state\n")]));
      }
      if (script.startsWith("d='")) return ok("NODIR\n");
      if (args.includes("sh")) {
        const files = [{ path: open, mtime: NOW - 60, size: xpj.length }];
        return ok(listingText(open, [["/media/a", ""]], files) + stateLine(100, NOW, world.script));
      }
      return ok(xpj);
    },
  };
  const cli = async (...args: string[]) => {
    let out = "";
    let err = "";
    const code = await runCli(args, deps, { stdout: (s) => (out += s), stderr: (s) => (err += s) });
    return { code, out, err };
  };
  const tools = toolHandlers((options) => loadCurrentProject(deps, options), deps);
  return { world, commands, deps, cli, tools };
}
const textOf = (r: { content: { text: string }[] }) => r.content[0]!.text;

test("009/D4, D6: the overview starts with the line, read together with the copy", async () => {
  const t = setup();
  const r = await t.cli("overview");
  assert.equal(r.code, 0);
  assert.ok(r.out.startsWith(`${STATE}\nSource: MPC · Berlin-35 · copy of 14:02`), r.out.slice(0, 600));
  assert.deepEqual(t.commands, ["save+state"]);
  // a young copy is used again: the state is asked alone
  assert.ok(textOf(await t.tools.get_overview()).startsWith(`${STATE}\nSource:`));
  assert.deepEqual(t.commands, ["save+state", "state"]);
});

test("009/D4: only the overview of the open project asks for the state", async () => {
  const t = setup();
  assert.ok((await t.cli("sequence")).out.startsWith("Source:"));
  assert.ok(textOf(await t.tools.get_material({ scene: 1 })).startsWith("Source:"));
  assert.deepEqual(t.commands, ["save"]);
  const readOnly = setup({}, { readOnly: true });
  assert.ok((await readOnly.cli("overview")).out.startsWith("READ-ONLY MODE"));
  assert.deepEqual(readOnly.commands, []);
});

test("009/D4: calls at the same time: the overview has its line, the others do not", async () => {
  const t = setup();
  const [overview, sequence] = await Promise.all([t.tools.get_overview(), t.tools.get_sequence({})]);
  assert.ok(textOf(overview).startsWith(STATE));
  assert.ok(textOf(sequence).startsWith("Source:"));
  assert.deepEqual(t.commands, ["save+state"]);
  const other = setup();
  const [, late] = await Promise.all([other.tools.get_sequence({}), other.tools.get_overview()]);
  assert.ok(textOf(late).startsWith(STATE));
  assert.deepEqual(other.commands, ["save", "state"], "one save, its copy is used again");
});

test("009/D7: the overview waits for another read: refused, it still asks for the state; offline, it fails once", async () => {
  const t = setup({
    copy: Buffer.concat([stateStream(NOW), Buffer.from("ANSWER refused playing\n")]),
    plain: Buffer.from("ANSWER refused playing\n"),
  });
  const [, overview] = await Promise.all([t.tools.get_sequence({}), t.tools.get_overview()]);
  assert.ok(textOf(overview).endsWith(`\n${STATE}`), textOf(overview));
  assert.deepEqual(t.commands, ["save", "save+state"]);

  let calls = 0;
  const offline: Deps = { ...t.deps, run: async () => (calls++, fail(255, "Connection reset")) };
  const tools = toolHandlers((options) => loadCurrentProject(offline, options), offline);
  const results = await Promise.all([tools.get_sequence({}), tools.get_overview()]);
  assert.ok(results.every((r) => r.isError && textOf(r).startsWith("Offline")));
  assert.equal(calls, 1);
});

test("009/D7: a refused overview still says what is in front of the user", async () => {
  const t = setup({ copy: Buffer.concat([stateStream(NOW), Buffer.from("ANSWER refused dialog\n")]) });
  const cli = await t.cli("overview");
  assert.equal(cli.code, 1);
  assert.match(cli.err, /^No copy of the open project Berlin-35: a dialog or menu is open on the MPC\./);
  assert.ok(cli.err.endsWith(`\n${STATE}\n`), cli.err);
  const tool = await t.tools.get_overview();
  assert.equal(tool.isError, true);
  assert.ok(textOf(tool).endsWith(`\n${STATE}`));
});

test("009/D4: without a state the overview works and names the reason", async () => {
  const old = setup({ copy: copyStream(xpj, NOW, 100), state: Buffer.alloc(0) });
  const first = await old.cli("overview");
  assert.equal(first.code, 0);
  assert.match(first.out, /^Current state not available: script is outdated\.\nSource: MPC/);
  assert.match((await old.cli("overview")).out, /^Current state not available: script is outdated\.\nSource: MPC/);
  const gone = setup();
  await gone.cli("overview");
  gone.world.state = "offline";
  assert.match((await gone.cli("overview")).out, /^Current state not available: script does not answer\.\nSource: MPC/);
  gone.world.script = false;
  assert.match((await gone.cli("overview")).out, /^Current state not available: script not installed\.\nSource: MPC/);
  // an outdated script that refuses the copy for its age is told once
  const refused = setup({ copy: Buffer.from("ANSWER refused outdated\n") });
  assert.doesNotMatch((await refused.cli("overview")).err, /Current state/);
});

test("009/D6: a state that takes too long is cut off", async () => {
  const t = setup({ state: "hangs" });
  assert.deepEqual(await stateForOverview(t.deps, DEFAULT_CONFIG, 20), { kind: "none", reason: "no answer in time" });
  assert.equal(STATE_BUDGET_MS, 3000);
  // and the real ssh ends with it
  const bin = mkdtempSync(join(tmpdir(), "mpc-ssh-"));
  writeFileSync(join(bin, "ssh"), "#!/bin/sh\nexec sleep 20\n");
  chmodSync(join(bin, "ssh"), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${path}`;
  try {
    const before = Date.now();
    const r = await stateForOverview({ ...t.deps, run: spawnSsh }, DEFAULT_CONFIG, 100);
    assert.deepEqual(r, { kind: "none", reason: "no answer in time" });
    assert.ok(Date.now() - before < 5000);
  } finally {
    process.env.PATH = path;
  }
});

test("009/D4: `state` and get_current_state say it, or why not", async () => {
  const t = setup();
  assert.deepEqual(await t.cli("state"), { code: 0, out: `${STATE}\n`, err: "" });
  assert.equal(textOf(await t.tools.get_current_state()), STATE);
  assert.deepEqual(t.commands, ["state", "state"]);
  t.world.state = Buffer.alloc(0);
  const old = await t.cli("state");
  assert.equal(old.code, 1);
  assert.match(old.err, /^Current state not available: script is outdated\. Install the current script/);
  const tool = await t.tools.get_current_state();
  assert.equal(tool.isError, true);
  assert.match(textOf(tool), /must be replaced by the current one/);
  const readOnly = setup({}, { readOnly: true });
  assert.match((await readOnly.cli("state")).err, /^Current state not available: read-only mode is on\./);
  assert.deepEqual(readOnly.commands, []);
});

test("009/D4, D5: the assistant is told when to call it and that the sequence is not in it", () => {
  assert.match(INSTRUCTIONS, /"this clip", "here" or "what I have open", call get_current_state/);
  assert.match(INSTRUCTIONS, /call it too when the overview was refused/);
  assert.match(INSTRUCTIONS, /while the MPC plays say that you do not know it and ask the user to stop/);
  assert.match(INSTRUCTIONS, /the line is right: it is newer/);
  assert.match(TOOL_TEXTS.get_current_state.description, /which sequence is selected \(known only from a copy/);
});
