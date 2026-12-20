import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/cli.ts";
import { INSTRUCTIONS, TOOL_TEXTS, toolHandlers } from "../src/mcp.ts";
import { overviewText } from "../src/views.ts";
import { CHANNEL_MARK, luaValue, parseCommandAnswer } from "../src/channel.ts";
import type { Deps } from "../src/source.ts";
import { FetchFailure, type WriteRefusal } from "../src/errors.ts";
import { describeRefusal } from "../src/messages.ts";
import { parseProject } from "../src/parse.ts";
import type { RawProject } from "../src/raw.ts";
import { readMatrix, findTrack, isFourFour } from "../src/slots.ts";
import { MAX_NOTES, checkShape, notesFor, planWrite, takeBackClip, writeClip, type WriteInput } from "../src/write.ts";
import { decodeXpj } from "../src/xpj.ts";
import { copyStream, listingText, local, makeXpj, ok, stateLine, tempEnv } from "./helpers.ts";

const plugin = (name: string, program: string) => ({
  name,
  program: { type: 3, name: "p", plugin: { plugin: { description: { name: program } } } },
});
const clip = (name: string, endPulses = 7680) => ({ name, endPulses, eventList: { events: [] } });

/** The project of the tests: plugin tracks Lead and Lead 2, a drum kit, a drum machine plugin, a bus; Lead has scene 1. */
function projectData(over: Partial<RawProject> & Record<string, unknown> = {}) {
  return {
    masterTempo: 120,
    tracks: [
      plugin("Lead", "Fabric"),
      plugin("Lead 2", "Fabric"),
      { name: "Drums", program: { type: 0 } },
      plugin("Synth", "DrumSynth:Multi"),
      { name: "Return 1", program: { type: 7 } },
    ],
    sequences: [
      {
        key: 0,
        value: {
          name: "Sequence 01",
          timeSignatureTrack: { timeSignatures: [{ beatsPerBar: 4, beatLength: 960, barStart: 0 }] },
          trackClipMaps: [[]],
        },
      },
    ],
    sharedClipMatrixData: [
      { clips: [{ key: "Lead", value: clip("Lead 1") }] },
      { clips: [{ key: "Lead 2", value: clip("Idea", 3840) }] },
      {},
      {},
    ],
    ...over,
  };
}

const planOf = (data: unknown) => {
  const file = decodeXpj(makeXpj(data));
  return { project: parseProject(file), raw: file.data as RawProject };
};
const base = planOf(projectData());
const notes = [
  { note: 60, start: 0, length: 1, velocity: 100 },
  { note: 64, start: 1.5, length: 0.5, velocity: 64 },
];
const input = (over: Partial<WriteInput> = {}): WriteInput => ({ track: "Lead", scene: 3, bars: 2, notes, ...over });

/** What a call throws as a refusal, or undefined when it does not throw. */
function refusal(fn: () => unknown): WriteRefusal | undefined {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof FetchFailure, String(err));
    assert.equal(err.error.kind, "refused");
    return err.error.kind === "refused" ? err.error.refusal : undefined;
  }
  return undefined;
}

test("008/D18: a track is meant by its exact name among the music tracks", () => {
  assert.equal(findTrack(base.project, "Lead").kind, "found");
  assert.equal(findTrack(base.project, "lead").kind, "unknown");
  assert.deepEqual(findTrack(base.project, "Return 1"), {
    kind: "unknown",
    known: ["Lead", "Lead 2", "Drums", "Synth"],
  });
});

test("008/D4: the matrix knows occupied and free slots, also empty clips", () => {
  const m = readMatrix(base.raw);
  assert.equal(m.scenes, 4);
  assert.ok(m.clipAt("Lead", 1));
  assert.equal(m.clipAt("Lead", 2), undefined);
  assert.deepEqual(m.free("Lead"), [2, 3, 4]);
  assert.deepEqual(m.free("Lead 2"), [1, 3, 4]);
});

test("008/D11: only 4/4 passes", () => {
  assert.equal(isFourFour(base.project), true);
  const waltz = planOf(
    projectData({
      sequences: [
        {
          key: 0,
          value: {
            name: "S",
            timeSignatureTrack: { timeSignatures: [{ beatsPerBar: 3, beatLength: 960, barStart: 0 }] },
            trackClipMaps: [[]],
          },
        },
      ],
    }),
  );
  assert.equal(isFourFour(waltz.project), false);
  assert.deepEqual(
    refusal(() => planWrite(waltz.project, waltz.raw, input())),
    { code: "timeSignature" },
  );
});

test("008/D10, D11: a plan turns beats into pulses and velocity into 0 to 1", () => {
  const plan = planWrite(base.project, base.raw, input({ name: "Idea" }));
  assert.deepEqual(plan.fields, {
    column: 0,
    row: 3,
    track: "Lead",
    pulses: 7680,
    name: "Idea",
    notes: [
      [60, 0, 100 / 127, 960],
      [64, 1440, 64 / 127, 480],
    ],
  });
  assert.equal(plan.occupied, false);
  assert.deepEqual(plan.free, [2, 3, 4]);
  const one = planWrite(
    base.project,
    base.raw,
    input({ bars: 1, notes: [{ note: 1, start: 0, length: 1 / 3, velocity: 1 }] }),
  );
  assert.equal((one.fields.notes as number[][])[0]![3], 320); // a triplet eighth is 320 pulses
  assert.equal(one.fields.pulses, 3840);
});

test("008/D4, D21: an occupied slot makes a plan that says so; the script is still asked", () => {
  const plan = planWrite(base.project, base.raw, input({ scene: 1 }));
  assert.equal(plan.occupied, true);
  assert.deepEqual(plan.free, [2, 3, 4]);
});

test("008/D18: unknown track, scene 0 and beyond the matrix are refused", () => {
  assert.deepEqual(
    refusal(() => planWrite(base.project, base.raw, input({ track: "Bass" }))),
    {
      code: "trackUnknown",
      track: "Bass",
      known: ["Lead", "Lead 2", "Drums", "Synth"],
    },
  );
  for (const scene of [0, 5, -1])
    assert.deepEqual(
      refusal(() => planWrite(base.project, base.raw, input({ scene }))),
      { code: "sceneUnknown", scene, scenes: 4 },
    );
});

test("008/D12: only plugin tracks that are no drum machines", () => {
  for (const track of ["Drums", "Synth"])
    assert.deepEqual(
      refusal(() => planWrite(base.project, base.raw, input({ track }))),
      { code: "trackType", track },
    );
});

test("008/D19: a copy keeps the length of its source and gets its own name", () => {
  const plan = planWrite(
    base.project,
    base.raw,
    input({ track: "Lead 2", scene: 3, bars: undefined, copyOf: { track: "Lead", scene: 1 } }),
  );
  assert.equal(plan.fields.pulses, undefined);
  assert.deepEqual(plan.fields.from, { column: 0, row: 1, track: "Lead" });
  assert.equal(plan.fields.name, "Lead 1 copy");
  assert.equal(
    planWrite(
      base.project,
      base.raw,
      input({ track: "Lead 2", bars: undefined, copyOf: { track: "Lead", scene: 1 }, name: "Mine" }),
    ).fields.name,
    "Mine",
  );
  // the source is shorter: the notes must fit into it
  assert.equal(
    refusal(() =>
      planWrite(base.project, base.raw, {
        ...input({ track: "Lead", scene: 3, bars: undefined, copyOf: { track: "Lead 2", scene: 2 } }),
        notes: [{ note: 60, start: 4.5, length: 1, velocity: 100 }],
      }),
    )?.code,
    "invalid",
  );
  assert.deepEqual(
    refusal(() => planWrite(base.project, base.raw, input({ bars: undefined, copyOf: { track: "Lead", scene: 3 } }))),
    {
      code: "sourceMissing",
      track: "Lead",
      scene: 3,
    },
  );
  assert.deepEqual(
    refusal(() => planWrite(base.project, base.raw, input({ bars: undefined, copyOf: { track: "Drums", scene: 1 } }))),
    {
      code: "trackType",
      track: "Drums",
    },
  );
});

test("008/D20: what a note may be", () => {
  const bad = (n: Partial<(typeof notes)[0]>, clipPulses = 7680) =>
    refusal(() => notesFor([{ ...notes[0]!, ...n }], clipPulses))?.code;
  assert.equal(bad({}), undefined);
  assert.equal(bad({ note: 128 }), "invalid");
  assert.equal(bad({ note: -1 }), "invalid");
  assert.equal(bad({ note: 60.5 }), "invalid");
  assert.equal(bad({ velocity: 0 }), "invalid");
  assert.equal(bad({ velocity: 128 }), "invalid");
  assert.equal(bad({ start: -0.25 }), "invalid");
  assert.equal(bad({ start: 8 }), "invalid"); // the clip is 8 quarters long: it starts after the end
  assert.equal(bad({ length: 0 }), "invalid");
  assert.equal(bad({ length: 0.0001 }), "invalid"); // rounds to no pulse
  assert.equal(bad({ start: 7, length: 1.5 }), "invalid"); // ends after the clip
  assert.equal(bad({ start: 7, length: 1 }), undefined); // ends exactly at the end
  assert.equal(bad({ note: Number.NaN }), "invalid");
  assert.equal(bad({ note: "60" as unknown as number }), "invalid");
});

test("008/D9, D11, D14: the shape of the request", () => {
  const code = (i: WriteInput) => refusal(() => checkShape(i))?.code;
  assert.equal(code(input()), undefined);
  assert.equal(code(input({ bars: 0 })), "invalid");
  assert.equal(code(input({ bars: 17 })), "invalid");
  assert.equal(code(input({ bars: 1.5 })), "invalid");
  assert.equal(code(input({ bars: undefined })), "invalid");
  assert.equal(code(input({ copyOf: { track: "Lead", scene: 1 } })), "invalid");
  assert.equal(code(input({ notes: [] })), "invalid");
  assert.equal(code(input({ name: "" })), "invalid");
  assert.equal(code(input({ name: "x".repeat(65) })), "invalid");
  assert.equal(code(input({ name: "two\nlines" })), "invalid");
  assert.equal(code(input({ name: 'Lead\'s "Idea" für Ä' })), undefined);
  assert.equal(code(input({ scene: 1.5 })), "invalid");
});

test(
  "008: data as Lua text; the script's own loader reads it back with nothing to call",
  { skip: spawnSync("lua5.4", ["-v"]).status !== 0 && "lua5.4 is not installed" },
  () => {
    const data = {
      a: 'Lead\'s "q" \\ x\n\u00e4\u0000',
      n: [[60, 0, 0.25, 240]],
      b: true,
      from: { column: 1, row: 2 },
      skip: undefined,
    };
    const lua = `local env = {}; local chunk = load("return " .. ${JSON.stringify(luaValue(data))}, "c", "t", env)
local v = chunk(); assert(v.a == "Lead's \\"q\\" \\\\ x\\n\\195\\164\\0", v.a); assert(v.n[1][3] == 0.25 and v.n[1][4] == 240)
assert(v.b == true and v.from.column == 1 and v.skip == nil); assert(math.type(v.from.row) == "integer"); print("ok")`;
    const r = spawnSync("lua5.4", ["-e", lua], { encoding: "utf8" });
    assert.equal(r.stdout.trim(), "ok", r.stderr);
    assert.throws(() => luaValue({ "a b": 1 }));
    assert.throws(() => luaValue(Number.NaN));
  },
);

test("008: the answers of the script", () => {
  assert.deepEqual(parseCommandAnswer("written slot=3,2 notes=12 events=12 selection=restored name=set steps=16-30"), {
    kind: "written",
    column: 3,
    row: 2,
    notes: 12,
    events: 12,
    selection: "restored",
    name: "set",
    stepsBefore: 16,
    stepsAfter: 30,
  });
  assert.deepEqual(parseCommandAnswer("taken-back slot=3,2"), { kind: "takenBack", column: 3, row: 2 });
  assert.deepEqual(parseCommandAnswer("refused occupied ours=yes"), {
    kind: "refused",
    reason: "occupied",
    ours: true,
  });
  assert.deepEqual(parseCommandAnswer("refused occupied"), { kind: "refused", reason: "occupied", ours: false });
  assert.deepEqual(parseCommandAnswer("refused failed rolled-back"), {
    kind: "refused",
    reason: "failed",
    ours: false,
    rolledBack: true,
  });
  assert.deepEqual(parseCommandAnswer("refused failed not-rolled-back"), {
    kind: "refused",
    reason: "failed",
    ours: false,
    rolledBack: false,
  });
  for (const odd of [
    "",
    "pong 3",
    "written",
    "written slot=3,2 notes=1 events=1 selection=sideways name=set steps=1-2",
  ])
    assert.deepEqual(parseCommandAnswer(odd), { kind: "failed", reason: "script is outdated" });
});

// the whole flow, with a made-up MPC -------------------------------------------------------------------------------

const open = "/media/a/Projects/Berlin-35.xpj";
const START = local(2026, 12, 20, 14, 2);

interface World {
  data: unknown;
  /** What the channel answers to `write` or `takeback`, one per call; the last one repeats. */
  answers: string[];
  /** The channel script for a command that is not a save. */
  raw?: (input: string) => string | undefined;
  /** Called after each command, with how many were sent: the project may change under the tool. */
  after?: (sent: number) => void;
}

function mpc(world: World, config: object | null = null) {
  const commands: string[] = [];
  const copies: string[] = [];
  let answered = 0;
  const deps: Deps = {
    env: tempEnv({}, config),
    now: () => new Date(START * 1000),
    run: async (args, { input }) => {
      const script = input?.toString() ?? "";
      if (script.startsWith(CHANNEL_MARK)) {
        const request =
          /request='(return \{.*\})'/.exec(script)?.[1] ?? /request='((?:[^']|'\\'')*)'/.exec(script)?.[1] ?? "";
        if (request.includes('cmd = "save"')) {
          copies.push(request);
          return ok(copyStream(makeXpj(world.data), START, 100));
        }
        commands.push(request);
        world.after?.(commands.length);
        const line = world.answers[Math.min(answered++, world.answers.length - 1)]!;
        return ok(line.startsWith("ANSWER") || /^[A-Z]+$/.test(line) ? `${line}\n` : `ANSWER ${line}\n`);
      }
      if (script.startsWith("d='")) return ok("NODIR\n");
      if (args.includes("sh")) {
        const bytes = makeXpj(world.data);
        return ok(
          listingText(open, [["/media/a", ""]], [{ path: open, mtime: START - 3600, size: bytes.length }]) +
            stateLine(100, START),
        );
      }
      return ok(makeXpj(world.data));
    },
  };
  return { deps, commands, copies };
}

const WRITTEN = "written slot=0,3 notes=2 events=2 selection=restored name=set steps=16-21";

test("008/D18: every write takes a new copy and sends the command with the notes", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const text = await writeClip(t.deps, input({ name: "Lead idea" }));
  assert.equal(text, 'Written: 2 notes into Lead, scene 3 (2 bars, 4/4), clip "Lead idea". Selection put back.');
  assert.equal(t.copies.length, 1);
  await writeClip(t.deps, input());
  assert.equal(t.copies.length, 2); // the age of 007/D5 does not apply
  assert.equal(t.commands.length, 2);
  assert.match(
    t.commands[0]!,
    /cmd = "write", protocol = 3, column = 0, row = 3, track = "Lead", pulses = 7680, name = "Lead idea", notes = \{ \{ 60, 0, 0\.78/,
  );
});

test("008/D14: the script's remarks are said: moved selection, a name that failed", async () => {
  const t = mpc({
    data: projectData(),
    answers: ["written slot=0,3 notes=2 events=2 selection=moved name=failed steps=1-4"],
  });
  const text = await writeClip(t.deps, input({ name: "X" }));
  assert.match(text, /could not be put back/);
  assert.match(text, /name could not be set/);
});

test("008/D3, D19: a copy is told as a copy", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const text = await writeClip(
    t.deps,
    input({ track: "Lead 2", scene: 3, bars: undefined, copyOf: { track: "Lead", scene: 1 } }),
  );
  assert.match(text, /^Written: copy of Lead, scene 1 with 2 notes added into Lead 2, scene 3, clip "Lead 1 copy"\./);
  assert.match(t.commands[0]!, /from = \{ column = 0, row = 1, track = "Lead" \}/);
  assert.doesNotMatch(t.commands[0]!, /pulses/);
});

test("008/D1, D16: in the read-only mode both commands refuse before anything is sent", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] }, { readOnly: true });
  assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), { code: "readOnly" });
  assert.deepEqual(await takeBackClip(t.deps).catch((e) => e.error.refusal), { code: "readOnly" });
  assert.equal(t.commands.length + t.copies.length, 0);
});

test("008/D8, D18: the states of the MPC come back as reasons; nothing is retried", async () => {
  for (const [word, reason] of [
    ["playing", "MPC is playing"],
    ["recording", "MPC is recording"],
    ["dialog", "a dialog or menu is open on the MPC"],
    ["outdated", "script is outdated"],
  ] as const) {
    const t = mpc({ data: projectData(), answers: [`refused ${word}`] });
    assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), { code: "state", reason });
    assert.equal(t.commands.length, 1, word);
  }
});

test("008/D17: a failure after the clip was made is said, and never repeated", async () => {
  const t = mpc({ data: projectData(), answers: ["refused failed rolled-back"] });
  assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), {
    code: "failed",
    rolledBack: true,
  });
  const u = mpc({ data: projectData(), answers: ["refused failed not-rolled-back"] });
  assert.deepEqual(await writeClip(u.deps, input()).catch((e) => e.error.refusal), {
    code: "failed",
    rolledBack: false,
  });
  assert.equal(t.commands.length + u.commands.length, 2);
});

test("008/D17: an answer that does not come in time may mean that the clip was written", async () => {
  const t = mpc({ data: projectData(), answers: ["TIMEOUT"] });
  assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), { code: "late" });
  assert.equal(t.commands.length, 1);
  assert.match(describeRefusal({ code: "late" }, "cli"), /may have been written after all/);
});

test("008/D20: more notes than the script takes are refused before anything is sent", async () => {
  const many = Array.from({ length: MAX_NOTES + 1 }, (_, i) => ({
    note: 60,
    start: i / 64,
    length: 1 / 64,
    velocity: 90,
  }));
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  assert.equal((await writeClip(t.deps, input({ notes: many })).catch((e) => e.error.refusal)).code, "invalid");
  assert.equal(t.commands.length + t.copies.length, 0);
});

test("008/D17: the script refuses a malformed request before changing anything; that is not a failed write", async () => {
  const t = mpc({ data: projectData(), answers: ["refused invalid"] });
  assert.equal((await writeClip(t.deps, input()).catch((e) => e.error.refusal)).code, "invalid");
});

test("008/D17: a connection that breaks while the command is out is late, not offline", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const run = t.deps.run;
  t.deps.run = async (args, o) => {
    if ((o.input?.toString() ?? "").includes('cmd = "write"')) throw new FetchFailure({ kind: "offline", host: "h" });
    return run(args, o);
  };
  assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), { code: "late" });
  const b = mpc({ data: projectData(), answers: ["TIMEOUT"] });
  assert.deepEqual(await takeBackClip(b.deps).catch((e) => e.error.refusal), { code: "late", takeBack: true });
  assert.match(describeRefusal({ code: "late", takeBack: true }, "cli"), /taken back after all/);
});

test("008: a name that could not be set is not claimed", async () => {
  const t = mpc({
    data: projectData(),
    answers: ["written slot=0,3 notes=2 events=2 selection=restored name=failed steps=1-4"],
  });
  assert.doesNotMatch(await writeClip(t.deps, input({ name: "X" })), /clip "X"/);
});

test("008: no script, and a script that does not answer", async () => {
  const t = mpc({ data: projectData(), answers: ["NOTINSTALLED"] });
  assert.deepEqual(await writeClip(t.deps, input()).catch((e) => e.error.refusal), {
    code: "state",
    reason: "script not installed",
  });
  const u = mpc({ data: projectData(), answers: ["NOANSWER"] });
  assert.deepEqual(await writeClip(u.deps, input()).catch((e) => e.error.refusal), {
    code: "state",
    reason: "script does not answer",
  });
});

test("design/Errors: the matrix changed under the command: read and plan once more, once", async () => {
  // the script refuses once with track-changed, then writes
  const t = mpc({ data: projectData(), answers: ["refused track-changed", WRITTEN] });
  assert.match(await writeClip(t.deps, input()), /^Written:/);
  assert.equal(t.copies.length, 2);
  assert.equal(t.commands.length, 2);
  // twice: that is the answer
  const u = mpc({ data: projectData(), answers: ["refused track-changed"] });
  assert.deepEqual(await writeClip(u.deps, input()).catch((e) => e.error.refusal), {
    code: "matrixChanged",
    what: "track",
  });
  assert.equal(u.commands.length, 2);
  // occupied while the copy showed a free slot: the second plan decides
  const taken = projectData({
    sharedClipMatrixData: [
      { clips: [{ key: "Lead", value: clip("Lead 1") }] },
      {},
      { clips: [{ key: "Lead", value: clip("Theirs") }] },
      {},
    ],
  });
  const world: World = { data: projectData(), answers: ["refused occupied"], after: () => (world.data = taken) };
  const v = mpc(world);
  assert.deepEqual(await writeClip(v.deps, input()).catch((e) => e.error.refusal), {
    code: "occupied",
    track: "Lead",
    scene: 3,
    free: [2, 4], // the slot asked for is not free
    ours: false,
  });
  assert.equal(v.commands.length, 2); // the second plan saw the slot occupied and still let the script say whose it is
});

test("008/D4, D21: a slot the copy shows as occupied still asks the script, which says whether it is its own", async () => {
  const t = mpc({ data: projectData(), answers: ["refused occupied ours=yes"] });
  const r = await writeClip(t.deps, input({ scene: 1 })).catch((e) => e.error.refusal);
  assert.deepEqual(r, { code: "occupied", track: "Lead", scene: 1, free: [2, 3, 4], ours: true });
  assert.equal(t.commands.length, 1); // no second try: the plan already said occupied
  assert.match(
    describeRefusal(r as WriteRefusal, "cli"),
    /Lead, scene 1 holds a clip\. It is the clip written last by this tool.*Free in Lead: scenes 2, 3, 4\./,
  );
});

test("008/D18: what the plan refuses is never sent", async () => {
  for (const [over, code] of [
    [{ track: "Bass" }, "trackUnknown"],
    [{ scene: 9 }, "sceneUnknown"],
    [{ track: "Drums" }, "trackType"],
  ] as const) {
    const t = mpc({ data: projectData(), answers: [WRITTEN] });
    assert.equal((await writeClip(t.deps, input(over)).catch((e) => e.error.refusal)).code, code);
    assert.equal(t.commands.length, 0);
  }
});

test("008/D14: an apostrophe in a name does not break the command", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  let sent = "";
  const run = t.deps.run;
  t.deps.run = async (args, o) => {
    const s = o.input?.toString() ?? "";
    if (s.startsWith(CHANNEL_MARK) && s.includes('cmd = "write"')) sent = s;
    return run(args, o);
  };
  await writeClip(t.deps, input({ name: "Lead's idea" }));
  assert.match(sent, /request='return \{ id = "[^"]+", cmd = "write", protocol = 3, .*name = "Lead'\\''s idea"/);
  // the shell reads the quoted text back as it was
  const request = /request=('(?:[^']|'\\'')*')/.exec(sent)![1]!;
  const out = spawnSync("sh", ["-c", `request=${request}; printf %s "$request"`], { encoding: "utf8" }).stdout;
  assert.match(out, /name = "Lead's idea"/);
});

test("008/D15: taking back says what the script says", async () => {
  const t = mpc({ data: projectData(), answers: ["taken-back slot=0,3"] });
  assert.match(await takeBackClip(t.deps), /^Taken back:/);
  for (const [word, why] of [
    ["nothing-to-take-back", "nothing"],
    ["history-changed", "history"],
    ["failed", "failed"],
  ] as const) {
    const u = mpc({ data: projectData(), answers: [`refused ${word}`] });
    assert.deepEqual(await takeBackClip(u.deps).catch((e) => e.error.refusal), { code: "takeBack", why });
  }
  const p = mpc({ data: projectData(), answers: ["refused playing"] });
  assert.deepEqual(await takeBackClip(p.deps).catch((e) => e.error.refusal), {
    code: "state",
    reason: "MPC is playing",
  });
  assert.equal(p.copies.length, 0); // taking back needs no copy
});

// the command line and the MCP tools ---------------------------------------------------------------------------------

async function cli(args: string[], deps: Deps) {
  let stdout = "";
  let stderr = "";
  const code = await runCli(args, deps, { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s) });
  return { code, stdout, stderr };
}

function notesFile(content: unknown) {
  const file = join(mkdtempSync(join(tmpdir(), "mpc-notes-")), "notes.json");
  writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
  return file;
}

test("008: `write` and `take-back` on the command line", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const r = await cli(
    ["write", notesFile(notes), "--track", "Lead", "--scene", "3", "--bars", "2", "--name", "Idea"],
    t.deps,
  );
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^Written: 2 notes into Lead, scene 3 \(2 bars, 4\/4\), clip "Idea"/);
  // an object with a list `notes` is fine too
  const o = await cli(["write", notesFile({ notes }), "--track", "Lead", "--scene", "3", "--bars", "1"], t.deps);
  assert.equal(o.code, 0, o.stderr);
  const copy = await cli(
    ["write", notesFile(notes), "--track", "Lead 2", "--scene", "3", "--copy-of", "Lead:1"],
    t.deps,
  );
  assert.equal(copy.code, 0, copy.stderr);
  assert.match(copy.stdout, /copy of Lead, scene 1/);

  const back = mpc({ data: projectData(), answers: ["taken-back slot=0,3"] });
  assert.match((await cli(["take-back"], back.deps)).stdout, /^Taken back/);
});

test("008: a refusal is one message on stderr with exit code 1; bad input is exit code 2", async () => {
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const occupied = await cli(
    ["write", notesFile(notes), "--track", "Lead", "--scene", "1", "--bars", "2"],
    mpc({ data: projectData(), answers: ["refused occupied"] }).deps,
  );
  assert.equal(occupied.code, 1);
  assert.match(occupied.stderr, /^Not written: Lead, scene 1 holds a clip\. Free in Lead: scenes 2, 3, 4\.\n$/);
  const unknown = await cli(["write", notesFile(notes), "--track", "Bass", "--scene", "1", "--bars", "2"], t.deps);
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /no track "Bass"\. Tracks: Lead, Lead 2, Drums, Synth/);
  for (const args of [
    ["write", notesFile("not json"), "--track", "Lead", "--scene", "3", "--bars", "2"],
    ["write", notesFile({ nope: 1 }), "--track", "Lead", "--scene", "3", "--bars", "2"],
    ["write", notesFile(notes), "--track", "Lead", "--scene", "x", "--bars", "2"],
    ["write", notesFile(notes), "--track", "Lead", "--scene", "3", "--copy-of", "Lead"],
    ["write", notesFile(notes), "--scene", "3", "--bars", "2"],
  ])
    assert.equal((await cli(args, t.deps)).code, 2, args.join(" "));
  const both = await cli(
    ["write", notesFile(notes), "--track", "Lead", "--scene", "3", "--bars", "2", "--copy-of", "Lead:1"],
    t.deps,
  );
  assert.equal(both.code, 1);
  assert.match(both.stderr, /exclude each other/);
  assert.equal(t.commands.length, 0);
});

test("008/D16: the MCP tools say what they change and no longer that the user enters ideas by hand", async () => {
  assert.doesNotMatch(INSTRUCTIONS, /enters them by hand/);
  assert.match(INSTRUCTIONS, /write it only after the user agrees/);
  for (const name of ["write_clip", "take_back_clip"] as const) {
    assert.match(TOOL_TEXTS[name].description, /^Changes the MPC:/);
    assert.match(TOOL_TEXTS[name].description, /Ask the user first/);
  }
  // the handlers turn refusals into error results, a success into a plain one
  const t = mpc({ data: projectData(), answers: [WRITTEN] });
  const h = toolHandlers(() => Promise.reject(new Error("not used")), t.deps);
  const done = await h.write_clip({ track: "Lead", scene: 3, bars: 2, notes });
  assert.equal(done.isError, undefined);
  assert.match(done.content[0]!.text, /^Written: 2 notes into Lead, scene 3/);
  const no = await h.write_clip({ track: "Bass", scene: 3, bars: 2, notes });
  assert.equal(no.isError, true);
  assert.match(no.content[0]!.text, /no track "Bass"/);
  const ro = toolHandlers(
    () => Promise.reject(new Error("x")),
    mpc({ data: projectData(), answers: [WRITTEN] }, { readOnly: true }).deps,
  );
  assert.match((await ro.take_back_clip()).content[0]!.text, /read-only mode is on/);
});

test("008/D22: the overview names every track with what is loaded, also those without notes", () => {
  const data = projectData({
    tracks: [
      {
        name: "Lead",
        program: { type: 3, name: "p", plugin: { plugin: { description: { name: "Fabric" }, presetName: "Glass" } } },
      },
      plugin("Synth", "DrumSynth:Multi"),
      { name: "Keys", program: { type: 1, name: "Rhodes" } },
      { name: "Kit", program: { type: 0, name: "808 Kit" } },
      { name: "Return 1", program: { type: 7 } },
    ],
  });
  const { project } = planOf(data);
  const view = overviewText(project);
  assert.ok("text" in view);
  const text = view.text;
  assert.match(text, /^Tracks \(all, also without notes\):$/m);
  assert.match(text, /^ {2}Lead · Plugin Fabric · preset "Glass"$/m);
  assert.match(text, /^ {2}Synth · .* · drum machine$/m);
  assert.match(text, /^ {2}Keys · Keygroup "Rhodes"$/m);
  assert.match(text, /^ {2}Kit · Drum kit "808 Kit", \d+ pads$/m);
  assert.doesNotMatch(text, /Return 1/);
  assert.match(text, /tracks with notes: none/); // the block comes in addition, not instead
});
