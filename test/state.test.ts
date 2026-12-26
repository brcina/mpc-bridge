import { test } from "node:test";
import assert from "node:assert/strict";
import { parseState } from "../src/channel.ts";
import { runCli } from "../src/cli.ts";
import { loadCurrentProject } from "../src/current.ts";
import { describeState } from "../src/state.ts";
import { INSTRUCTIONS, TOOL_TEXTS, toolHandlers } from "../src/mcp.ts";
import type { Deps } from "../src/source.ts";
import {
  copyStream,
  fail,
  fakeMidi,
  listingText,
  STATE_FIELDS,
  local,
  makeXpj,
  ok,
  songData,
  stateLine,
  tempEnv,
  type ScriptReply,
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

/** A made-up MPC: what the script answers to `state` and `save` over MIDI, and what the SSH calls print. */
function setup(
  over: {
    /** The answer to `state`. */
    state?: ScriptReply;
    /** The words of the answer to `save`. */
    save?: string;
    script?: boolean;
  } = {},
  config: object | null = null,
) {
  const world = {
    state: { words: "state", state: STATE_FIELDS } as ScriptReply,
    save: "saved",
    script: true,
    ...over,
  };
  const midi = fakeMidi((r) => (r.cmd === "state" ? world.state : r.cmd === "ping" ? "pong 4" : world.save));
  const deps: Deps = {
    env: tempEnv({}, config),
    midi: midi.midi,
    now: () => new Date(NOW * 1000),
    run: async (args, { input }) => {
      const script = input?.toString() ?? "";
      if (script.startsWith("# mpc-mate fetch")) return ok(copyStream(xpj, NOW, 100));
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
  return { world, midi, commands: () => midi.requests.map((r) => r.cmd), deps, cli, tools };
}
const textOf = (r: { content: { text: string }[] }) => r.content[0]!.text;

test("009/D4, D6: the overview starts with the line, read together with the copy", async () => {
  const t = setup();
  const r = await t.cli("overview");
  assert.equal(r.code, 0);
  assert.ok(r.out.startsWith(`${STATE}\nSource: MPC · Berlin-35 · copy of 14:02`), r.out.slice(0, 600));
  assert.deepEqual(t.commands(), ["state", "save"]);
  // a young copy is used again: the state is asked alone
  assert.ok(textOf(await t.tools.get_overview()).startsWith(`${STATE}\nSource:`));
  assert.deepEqual(t.commands(), ["state", "save", "state"]);
  assert.equal(t.midi.state.opened.length, 2, "one port for state and save, one for the state alone");
});

test("009/D4: only the overview of the open project asks for the state", async () => {
  const t = setup();
  assert.ok((await t.cli("sequence")).out.startsWith("Source:"));
  assert.ok(textOf(await t.tools.get_material({ scene: 1 })).startsWith("Source:"));
  assert.deepEqual(t.commands(), ["ping", "save"], "no state, so a ping first");
  const readOnly = setup({}, { readOnly: true });
  assert.ok((await readOnly.cli("overview")).out.startsWith("READ-ONLY MODE"));
  assert.deepEqual(readOnly.commands(), []);
});

test("009/D4: calls at the same time: the overview has its line, the others do not", async () => {
  const t = setup();
  const [overview, sequence] = await Promise.all([t.tools.get_overview(), t.tools.get_sequence({})]);
  assert.ok(textOf(overview).startsWith(STATE));
  assert.ok(textOf(sequence).startsWith("Source:"));
  assert.deepEqual(t.commands(), ["state", "save"]);
  const other = setup();
  const [, late] = await Promise.all([other.tools.get_sequence({}), other.tools.get_overview()]);
  assert.ok(textOf(late).startsWith(STATE));
  assert.deepEqual(other.commands(), ["ping", "save", "state"], "one save, its copy is used again");
});

test("009/D7: the overview waits for another read: refused, it still asks for the state; offline, it fails once", async () => {
  const t = setup({ save: "refused playing" });
  const [, overview] = await Promise.all([t.tools.get_sequence({}), t.tools.get_overview()]);
  assert.ok(textOf(overview).endsWith(`\n${STATE}`), textOf(overview));
  assert.deepEqual(t.commands(), ["ping", "save", "state", "save"]);

  let calls = 0;
  const offline: Deps = { ...t.deps, run: async () => (calls++, fail(255, "Connection reset")) };
  const tools = toolHandlers((options) => loadCurrentProject(offline, options), offline);
  const results = await Promise.all([tools.get_sequence({}), tools.get_overview()]);
  assert.ok(results.every((r) => r.isError && textOf(r).startsWith("Offline")));
  assert.equal(calls, 1);
});

test("009/D7: a refused overview still says what is in front of the user", async () => {
  const t = setup({ save: "refused dialog" });
  const cli = await t.cli("overview");
  assert.equal(cli.code, 1);
  assert.match(cli.err, /^No copy of the open project Berlin-35: a dialog or menu is open on the MPC\./);
  assert.ok(cli.err.endsWith(`\n${STATE}\n`), cli.err);
  const tool = await t.tools.get_overview();
  assert.equal(tool.isError, true);
  assert.ok(textOf(tool).endsWith(`\n${STATE}`));
});

test("009/D4: without a state the overview works and names the reason", async () => {
  const old = setup({ state: "refused outdated" });
  const first = await old.cli("overview");
  assert.equal(first.code, 0);
  assert.match(first.out, /^Current state not available: script is outdated\.\nSource: MPC/);
  assert.match((await old.cli("overview")).out, /^Current state not available: script is outdated\.\nSource: MPC/);
  const gone = setup();
  await gone.cli("overview");
  gone.world.state = { reply: "none" };
  assert.match((await gone.cli("overview")).out, /^Current state not available: no answer in time\.\nSource: MPC/);
  gone.world.script = false;
  assert.match((await gone.cli("overview")).out, /^Current state not available: script not installed\.\nSource: MPC/);
  // an outdated script that refuses the copy for its age is told once
  const refused = setup({ state: "refused outdated", save: "refused outdated" });
  assert.doesNotMatch((await refused.cli("overview")).err, /Current state/);
});

test("035/D1: the overview needs the cable, with a young copy as well, and names it", async () => {
  const t = setup();
  await t.cli("overview");
  let err = "";
  const gone = { ...t.deps, midi: fakeMidi(() => "x", { openError: { kind: "noCable" } }).midi };
  for (const run of [
    () => runCli(["overview"], gone, { stdout: () => {}, stderr: (s) => (err += s) }),
    () => runCli(["state"], gone, { stdout: () => {}, stderr: (s) => (err += s) }),
  ]) {
    err = "";
    assert.equal(await run(), 3);
    assert.match(err, /^No USB MIDI connection to the MPC: plug in the USB cable \(MPC Live III MIDI 1 not found\)\./);
  }
});

test("035: without the cable a young copy still serves what asks for no state", async () => {
  const t = setup();
  await t.cli("sequence"); // makes the copy
  const before = t.commands().length;
  const gone = { ...t.deps, cable: () => false, midi: fakeMidi(() => "x", { openError: { kind: "noCable" } }).midi };
  let out = "";
  assert.equal(await runCli(["sequence"], gone, { stdout: (s) => (out += s), stderr: () => {} }), 0);
  assert.match(out, /^Source: MPC/);
  assert.equal(t.commands().length, before, "nothing was asked over MIDI");
  const tools = toolHandlers((options) => loadCurrentProject(gone, options), gone);
  assert.ok(textOf(await tools.get_sequence({})).startsWith("Source:"));
  // the overview asks for the state, which needs the cable
  assert.equal(await runCli(["overview"], gone, { stdout: () => {}, stderr: () => {} }), 3);
});

test("035: a state that does not come says what may be wrong, not only to ask again", async () => {
  const t = setup({ state: { reply: "none" } });
  await t.cli("sequence");
  const r = await t.cli("state");
  assert.equal(r.code, 1);
  assert.match(r.err, /no answer in time\. If the script does not answer at all .*script install <file> --restart/);
  assert.doesNotMatch(r.err, /Asking again may help/);
});

test("009/D4: `state` and get_current_state say it, or why not", async () => {
  const t = setup();
  assert.deepEqual(await t.cli("state"), { code: 0, out: `${STATE}\n`, err: "" });
  assert.equal(textOf(await t.tools.get_current_state()), STATE);
  assert.deepEqual(t.commands(), ["state", "state"]);
  t.world.state = "refused outdated";
  const old = await t.cli("state");
  assert.equal(old.code, 1);
  assert.match(old.err, /^Current state not available: script is outdated\. Install the current script/);
  const tool = await t.tools.get_current_state();
  assert.equal(tool.isError, true);
  assert.match(textOf(tool), /must be replaced by the current one/);
  const readOnly = setup({}, { readOnly: true });
  assert.match((await readOnly.cli("state")).err, /^Current state not available: read-only mode is on\./);
  assert.deepEqual(readOnly.commands(), []);
});

test("009/D4, D5: the assistant is told when to call it and that the sequence is not in it", () => {
  assert.match(INSTRUCTIONS, /"this clip", "here" or "what I have open", call get_current_state/);
  assert.match(INSTRUCTIONS, /call it too when the overview was refused/);
  assert.match(INSTRUCTIONS, /while the MPC plays say that you do not know it and ask the user to stop/);
  assert.match(INSTRUCTIONS, /the line is right: it is newer/);
  assert.match(TOOL_TEXTS.get_current_state.description, /which sequence is selected \(known only from a copy/);
});
