import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fetchScript,
  parseCommandAnswer,
  parseCopy,
  parseState,
  ping,
  PROTOCOL,
  sendCommand,
  sendReload,
  sendState,
  takeCopy,
  withPort,
  type ChannelDeps,
  type ChannelRoots,
} from "../src/channel.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import type { SshRunner } from "../src/ssh.ts";
import {
  STATE_FIELDS,
  copyStream,
  fakeMidi,
  makeXpj,
  ok,
  wavHeader,
  type ScriptReply,
  type ScriptRequest,
} from "./helpers.ts";

const NOW = new Date(1_700_000_000_000);
const xpj = makeXpj();

/** What an install leaves on the MPC, and what the script saved. */
function fakeSsh(stream: Buffer = copyStream(xpj, 1_700_000_000, 100)) {
  const calls: string[] = [];
  const run: SshRunner = async (_args, { input }) => {
    calls.push(String(input));
    return ok(stream);
  };
  return { run, calls };
}

function deps(script?: Parameters<typeof fakeMidi>[0], stream?: Buffer) {
  const midi = fakeMidi(script);
  const ssh = fakeSsh(stream);
  const channel: ChannelDeps = { run: ssh.run, midi: midi.midi, now: () => NOW };
  return { channel, midi, ssh };
}

/** A script that answers `ping` and, to anything else, as `script` does. */
const withPong =
  (script: (r: ScriptRequest) => ScriptReply): ((r: ScriptRequest) => ScriptReply) =>
  (r) =>
    r.cmd === "ping" ? "pong 4" : script(r);

test("035: a request is a Lua table of the protocol, and the port is open only while it is used", async () => {
  const { channel, midi } = deps(() => "pong 4");
  assert.deepEqual(await withPort(channel.midi, DEFAULT_CONFIG, (port) => ping(port, DEFAULT_CONFIG)), {
    kind: "pong",
    version: 4,
  });
  assert.equal(PROTOCOL, 4);
  const r = midi.requests[0]!;
  assert.match(r.text, /^return \{ id = "[\w-]+", cmd = "ping", protocol = 4 \}$/);
  assert.equal(r.timeoutMs, 2000, "answerSeconds");
  assert.deepEqual(midi.state.opened, [70_000], "saveSeconds plus 10 s for another program that holds the port");
  assert.equal(midi.state.closed, 1);
});

test("035: the port is given back when the work fails, and a missing cable stops before anything is sent", async () => {
  const { channel, midi } = deps();
  await assert.rejects(
    withPort(channel.midi, DEFAULT_CONFIG, async () => {
      throw new Error("boom");
    }),
    /boom/,
  );
  assert.equal(midi.state.closed, 1);
  const none = fakeMidi(() => "pong 4", { openError: { kind: "noCable" } });
  await assert.rejects(
    withPort(none.midi, DEFAULT_CONFIG, (port) => ping(port, DEFAULT_CONFIG)),
    (e: unknown) => e instanceof FetchFailure && e.error.kind === "noCable",
  );
  assert.deepEqual(none.requests, []);
});

test("035/D1: a ping without an answer, with a part missing, or from an older script is the reason", async () => {
  const run = (reply: ScriptReply) => {
    const { channel } = deps(() => reply);
    return withPort(channel.midi, DEFAULT_CONFIG, (port) => ping(port, DEFAULT_CONFIG));
  };
  assert.deepEqual(await run({ reply: "none" }), { kind: "failed", reason: "script does not answer" });
  assert.deepEqual(await run({ reply: "cut" }), { kind: "failed", reason: "answer cut" });
  assert.deepEqual(await run("something else"), { kind: "failed", reason: "script is outdated" });
});

test("007/D3, D8: a copy: save over MIDI with the time of `saveSeconds`, then one SSH call, with its sample headers", async () => {
  const wav = wavHeader({ rate: 44100, frames: 100 });
  const stream = Buffer.concat([
    Buffer.from(`COPY 1700000000 100 ${xpj.length}\n`),
    xpj,
    Buffer.from(`WAV\t${wav.length}\tkick.wav\n`),
    wav,
    Buffer.from("END\n"),
  ]);
  const { channel, midi, ssh } = deps(
    withPong(() => "saved"),
    stream,
  );
  const r = await takeCopy(channel, DEFAULT_CONFIG);
  assert.ok(r.kind === "copy", JSON.stringify(r));
  assert.deepEqual(r.copy.xpj, xpj);
  assert.deepEqual(Object.keys(r.copy.samples!), ["kick.wav"]);
  assert.equal(r.copy.takenAt, 1_700_000_000);
  assert.equal(r.copy.currentMtime, 100);
  assert.deepEqual(
    midi.requests.map((q) => q.cmd),
    ["ping", "save"],
    "without a state the script is pinged first",
  );
  assert.equal(midi.requests[0]!.timeoutMs, 2000, "answerSeconds");
  assert.equal(midi.requests[1]!.timeoutMs, 60_000, "saveSeconds");
  assert.equal(ssh.calls.length, 1, "one SSH call for the copy and the headers");
  assert.equal(midi.state.closed, 1);
});

test("007/D6: what the script refuses becomes the reason, and nothing is fetched", async () => {
  for (const [why, reason] of [
    ["playing", "MPC is playing"],
    ["recording", "MPC is recording"],
    ["dialog", "a dialog or menu is open on the MPC"],
    ["outdated", "script is outdated"],
    ["failed", "saving failed"],
  ] as const) {
    const { channel, ssh } = deps(withPong(() => `refused ${why}`));
    assert.deepEqual(await takeCopy(channel, DEFAULT_CONFIG), { kind: "failed", reason }, why);
    assert.deepEqual(ssh.calls, [], why);
  }
});

test("007/D10: a save without an answer is a failed save, and an answer that arrives cut", async () => {
  const silent = deps(withPong(() => ({ reply: "none" })));
  assert.deepEqual(await takeCopy(silent.channel, DEFAULT_CONFIG), { kind: "failed", reason: "saving failed" });
  assert.deepEqual(silent.ssh.calls, []);
  const cut = deps(withPong(() => ({ reply: "cut" })));
  assert.deepEqual(await takeCopy(cut.channel, DEFAULT_CONFIG), { kind: "failed", reason: "answer cut" });
});

test("035: a script that does not even answer the ping is not blamed on the save, and nothing is saved", async () => {
  const none = deps(() => ({ reply: "none" }));
  assert.deepEqual(await takeCopy(none.channel, DEFAULT_CONFIG), { kind: "failed", reason: "script does not answer" });
  assert.deepEqual(
    none.midi.requests.map((q) => [q.cmd, q.timeoutMs]),
    [["ping", 2000]],
    "no save is sent to a script that is not there",
  );
  assert.deepEqual(none.ssh.calls, []);
  const cut = deps(() => ({ reply: "cut" }));
  assert.deepEqual(await takeCopy(cut.channel, DEFAULT_CONFIG), { kind: "failed", reason: "answer cut" });
});

test("007/D9: a project loaded while saving: the copy is not used (by time, not by two readings)", () => {
  // the MPC says: now 1000, CurrentProject written at 996; the save was sent 3 s ago (and one second of margin)
  const copy = (mtime: number, since: number) => parseCopy(copyStream(xpj, 1000, mtime), since).kind;
  assert.equal(copy(996, 3), "failed", "written after the save was sent");
  assert.equal(copy(997, 3), "failed");
  assert.equal(copy(995, 3.2), "failed", "a fraction of a second counts as the next whole second");
  assert.equal(copy(995, 3), "copy", "before the save, with a margin");
  assert.equal(copy(100, 3), "copy", "long before");
  assert.equal(copy(0, 3), "copy", "a file that could not be read proves nothing");
});

test("007: a stream that is cut off counts as a failed save", () => {
  const failed = { kind: "failed", reason: "saving failed" };
  assert.deepEqual(parseCopy(Buffer.from("COPY 1 2 100\nshort"), 0), failed);
  assert.deepEqual(parseCopy(Buffer.from("COPY 1 2 2\nabWAV\t10\tx.wav\n"), 0), failed);
  assert.deepEqual(parseCopy(Buffer.from(""), 0), failed);
});

/** The fetch script really runs here, with `sh` (BusyBox when it is installed), against a folder that stands for the MPC. */
test("007/D8, 035: the fetch brings the copy and its sample headers and deletes both, the folder stays", () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-fetch-"));
  const roots: ChannelRoots = { currentProject: join(base, "CurrentProject"), copy: join(base, "mpc-mate") };
  mkdirSync(join(roots.copy, "copy_[ProjectData]"), { recursive: true });
  writeFileSync(join(roots.copy, "copy.xpj"), xpj);
  writeFileSync(join(roots.copy, "copy_[ProjectData]", "kick.wav"), wavHeader({ rate: 44100, frames: 100 }));
  writeFileSync(roots.currentProject, "x");
  utimesSync(roots.currentProject, 1_600_000_000, 1_600_000_000);
  const shell = spawnSync("busybox", ["true"]).status === 0 ? ["busybox", "sh", "-s"] : ["sh", "-s"];
  const run = spawnSync(shell[0]!, shell.slice(1), { input: fetchScript(roots) });
  assert.equal(run.status, 0, String(run.stderr));
  const r = parseCopy(run.stdout, 0);
  assert.ok(r.kind === "copy", JSON.stringify(r));
  assert.deepEqual(r.copy.xpj, xpj);
  assert.deepEqual(Object.keys(r.copy.samples!), ["kick.wav"]);
  assert.ok(r.copy.takenAt > 1_700_000_000 && r.copy.currentMtime > 0);
  assert.deepEqual(readdirSync(roots.copy), [], "nothing of the copy stays; the folder does");
  // without a copy the call fails: nothing is made up
  assert.notEqual(spawnSync(shell[0]!, shell.slice(1), { input: fetchScript(roots) }).status, 0);
  assert.ok(existsSync(roots.copy));
});

test("035: the SSH call after `saved` that fails is a failed save", async () => {
  const failing: SshRunner = async () => ({ stdout: Buffer.alloc(0), stderr: "stat: can't stat", code: 1 });
  const midi = fakeMidi(withPong(() => "saved"));
  await assert.rejects(
    takeCopy({ run: failing, midi: midi.midi, now: () => NOW }, DEFAULT_CONFIG),
    (e: unknown) => e instanceof FetchFailure && e.error.kind === "device",
  );
  assert.equal(midi.state.closed, 1);
});

test("008/D9, D17: a write request reaches the script as written, the answer comes back", async () => {
  const { channel, midi } = deps(
    () => "written slot=3,2 notes=1 events=1 selection=restored name=set steps=1-3 length=unknown",
  );
  const answer = await withPort(channel.midi, DEFAULT_CONFIG, (port) =>
    sendCommand(port, DEFAULT_CONFIG, "write", {
      track: "Lead's",
      row: 2,
      name: 'Say "hi"\\',
      notes: [[60, 0, 0.5, 240]],
      skipped: undefined,
    }),
  );
  assert.deepEqual(answer, {
    kind: "written",
    column: 3,
    row: 2,
    notes: 1,
    events: 1,
    selection: "restored",
    name: "set",
    stepsBefore: 1,
    stepsAfter: 3,
    lengthUnknown: true,
  });
  const text = midi.requests[0]!.text;
  assert.match(
    text,
    /cmd = "write", protocol = 4, track = "Lead's", row = 2, name = "Say \\"hi\\"\\\\", notes = \{ \{ 60, 0, 0\.5, 240 \} \} \}$/,
  );
  assert.doesNotMatch(text, /skipped/);
  assert.deepEqual(midi.requests[0]!.fields.notes, [[60, 0, 0.5, 240]]);
  assert.equal(midi.requests[0]!.timeoutMs, 2000);
});

test("008/D17: a command without an answer, cut, or on a cable that went away is late, not lost; one too large is refused", async () => {
  for (const reply of [{ reply: "none" }, { reply: "cut" }, { throws: { kind: "noCable" } }] as const) {
    const { channel } = deps(() => reply);
    const answer = await withPort(channel.midi, DEFAULT_CONFIG, (port) =>
      sendCommand(port, DEFAULT_CONFIG, "takeback", {}),
    );
    assert.deepEqual(answer, { kind: "failed", reason: "late" }, JSON.stringify(reply));
  }
  const { channel } = deps(() => ({ throws: { kind: "requestTooLarge", bytes: 20000, limit: 16384 } }));
  await assert.rejects(
    withPort(channel.midi, DEFAULT_CONFIG, (port) => sendCommand(port, DEFAULT_CONFIG, "write", {})),
    (e: unknown) => e instanceof FetchFailure && e.error.kind === "requestTooLarge",
  );
});

test("035: what the MPC said is taken from the end of an answer", () => {
  const failed = parseCommandAnswer("refused failed rolled-back reason=fails%3A%20CreateNoteEvent");
  assert.equal(failed.kind === "refused" && failed.detail, "fails: CreateNoteEvent");
  const named = parseCommandAnswer("written slot=3,2 notes=3 events=3 selection=restored name=failed steps=1-4 reason=bad%20name");
  assert.equal(named.kind === "written" && named.nameReason, "bad name");
});

test("035: the refusals of the script carry what the tool needs to say why", () => {
  assert.deepEqual(parseCommandAnswer("refused occupied free=1,3,4 ours=yes"), {
    kind: "refused",
    reason: "occupied",
    ours: true,
    free: [1, 3, 4],
  });
  assert.deepEqual(parseCommandAnswer("refused occupied free="), {
    kind: "refused",
    reason: "occupied",
    ours: false,
    free: [],
  });
  assert.deepEqual(parseCommandAnswer("refused track-unknown track=Le%27a known=Kit,Lead%202,Le%27a%0Ax"), {
    kind: "refused",
    reason: "track-unknown",
    ours: false,
    track: "Le'a",
    known: ["Kit", "Lead 2", "Le'a\nx"],
  });
  assert.deepEqual(parseCommandAnswer("refused row-unknown rows=8 scene=9"), {
    kind: "refused",
    reason: "row-unknown",
    ours: false,
    scenes: 8,
    scene: 9,
  });
  assert.deepEqual(parseCommandAnswer("refused track-type track=Kit type=Drum"), {
    kind: "refused",
    reason: "track-type",
    ours: false,
    track: "Kit",
    type: "Drum",
  });
  assert.deepEqual(parseCommandAnswer("refused failed rolled-back"), {
    kind: "refused",
    reason: "failed",
    ours: false,
    rolledBack: true,
  });
  assert.deepEqual(parseCommandAnswer("refused source-missing"), {
    kind: "refused",
    reason: "source-missing",
    ours: false,
  });
  assert.deepEqual(parseCommandAnswer("refused too-large"), { kind: "refused", reason: "too-large", ours: false });
  assert.deepEqual(parseCommandAnswer("taken-back slot=3,2"), { kind: "takenBack", column: 3, row: 2 });
  assert.deepEqual(parseCommandAnswer("what is this"), { kind: "failed", reason: "script is outdated" });
});

const reload = async (script: (r: { cmd: string }) => ScriptReply, ready: string[] = []) => {
  const midi = fakeMidi(script, { ready });
  const result = await withPort(midi.midi, DEFAULT_CONFIG, (port) => sendReload(port, DEFAULT_CONFIG));
  return { result, midi };
};

test("037/D3, D7: reload: after the answer the `ready` of the new script with its identifier is the result", async () => {
  const { result, midi } = await reload(() => "reloading", ["ready 4 abc12345"]);
  assert.deepEqual(result, { kind: "reloaded", version: 4, buildId: "abc12345" });
  assert.deepEqual(midi.state.waited, [30_000], "reloadSeconds");
});

test("037/D4: reload: the words of the script become the reasons", async () => {
  for (const [why, reason] of [
    ["playing", "MPC is playing"],
    ["recording", "MPC is recording"],
    ["dialog", "a dialog or menu is open on the MPC"],
    ["outdated", "script is outdated"],
  ] as const) {
    assert.deepEqual((await reload(() => `refused ${why}`)).result, { kind: "refused", reason }, why);
  }
});

test("037/D4: reload: no ready, a failed write of the script, and a script that is silent", async () => {
  assert.deepEqual((await reload(() => "reloading")).result, { kind: "failed", reason: "no ready" });
  assert.deepEqual((await reload(() => "reloading", ["reload failed first"])).result, {
    kind: "failed",
    reason: "reload failed",
  });
  assert.deepEqual((await reload(() => "reloading", ["reload failed second"])).result, {
    kind: "failed",
    reason: "reload failed",
  });
  assert.deepEqual((await reload(() => ({ reply: "none" }))).result, {
    kind: "failed",
    reason: "script does not answer",
  });
  assert.deepEqual((await reload(() => "pong 4")).result, { kind: "failed", reason: "script does not answer" });
});

const asState = async (script: () => ScriptReply) => {
  const { channel } = deps(script);
  return withPort(channel.midi, DEFAULT_CONFIG, (port) => sendState(port, DEFAULT_CONFIG, channel.now));
};

test("009/D1, D2: the state comes with the time of the computer when the answer arrived", async () => {
  const r = await asState(() => ({ words: "state", state: STATE_FIELDS }));
  assert.deepEqual(r, {
    kind: "state",
    state: {
      at: 1_700_000_000,
      slot: { column: 4, row: 3 },
      hasClip: true,
      clipName: "Lead 2",
      track: 4,
      trackName: "Lead 2",
      trackType: "Plugin",
      preset: "Confused Chord",
      mode: "Clip Matrix",
      popup: "No Popup",
      playing: false,
      record: "off",
      tempo: 130.5,
      started: [
        { column: 2, row: 3, trackName: "Bass" },
        { column: 4, row: 8, trackName: "Lead 2" },
      ],
    },
  });
});

test("009/D1: an old script, a state that could not be read, and a script that is silent are the reason", async () => {
  assert.deepEqual(await asState(() => "refused outdated"), { kind: "none", reason: "script is outdated" });
  assert.deepEqual(await asState(() => ({ words: "state", state: "failed" })), {
    kind: "none",
    reason: "the script could not read it",
  });
  assert.deepEqual(await asState(() => ({ reply: "none" })), { kind: "none", reason: "no answer in time" });
  assert.deepEqual(await asState(() => ({ reply: "cut" })), { kind: "none", reason: "answer cut" });
});

test("009/D6, D7: the copy comes with the state, asked first, and a refused copy keeps the state", async () => {
  const both = deps((r) => (r.cmd === "state" ? { words: "state", state: STATE_FIELDS } : "saved"));
  const r = await takeCopy(both.channel, DEFAULT_CONFIG, undefined, { state: true });
  assert.ok(r.kind === "copy" && r.state?.kind === "state");
  assert.deepEqual(r.copy.xpj, xpj);
  assert.equal(r.state.state.clipName, "Lead 2");
  assert.deepEqual(
    both.midi.requests.map((q) => q.cmd),
    ["state", "save"],
  );
  assert.equal(both.midi.state.opened.length, 1, "one port for both");

  const refused = deps((r) => (r.cmd === "state" ? { words: "state", state: "playing=yes" } : "refused playing"));
  const no = await takeCopy(refused.channel, DEFAULT_CONFIG, undefined, { state: true });
  assert.ok(no.kind === "failed" && no.reason === "MPC is playing" && no.state?.kind === "state");
  assert.equal(no.state.state.playing, true);

  const old = deps((r) => (r.cmd === "state" ? "refused outdated" : "saved"));
  const o = await takeCopy(old.channel, DEFAULT_CONFIG, undefined, { state: true });
  assert.ok(o.kind === "copy");
  assert.deepEqual(o.state, { kind: "none", reason: "script is outdated" });

  const silent = deps(() => ({ reply: "none" }));
  assert.deepEqual(await takeCopy(silent.channel, DEFAULT_CONFIG, undefined, { state: true }), {
    kind: "failed",
    reason: "script does not answer",
  });
  assert.equal(silent.midi.requests.length, 1, "a script that does not answer is not asked for a save as well");
});

test("009/D1, D3: names come through as typed, what was not read is missing", () => {
  const s = parseState(
    1,
    "clip=4,0 clipname= trackname=a%20b%3B%22c%22%0A%C3%BC%F0%9F%98%80 tracktype=? track=? playing=? record=7 tempo=x started=1,2;x later=1 mode=a mode=b popup=%FF preset=%3F",
  );
  assert.deepEqual(Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)), {
    at: 1,
    slot: { column: 4, row: 0 },
    clipName: "",
    trackName: 'a b;"c"\nü😀',
    preset: "?",
  });
  assert.deepEqual(parseState(1, "started=").started, []);
  assert.deepEqual(parseState(1, "started=0,1,a%2Cb%3B;2,3,?").started, [
    { column: 0, row: 1, trackName: "a,b;" },
    { column: 2, row: 3, trackName: undefined },
  ]);
});

test("007/D9, 035: the check of a copy against a project loaded meanwhile follows the injected clock", async () => {
  // the MPC says: copy taken at 1000, CurrentProject written at 995, i.e. 5 s before the copy
  const stream = copyStream(xpj, 1000, 995);
  const run = async (secondsBetween: number) => {
    const ticks = [1_700_000_000_000, 1_700_000_000_000 + secondsBetween * 1000];
    const { channel } = deps(
      withPong(() => "saved"),
      stream,
    );
    // the clock is read when the save is sent and when the copy has been fetched
    const clocked: ChannelDeps = { ...channel, now: () => new Date(ticks.shift() ?? ticks[1]!) };
    return (await takeCopy(clocked, DEFAULT_CONFIG)).kind;
  };
  assert.equal(await run(1), "copy", "1 s since the save was sent: written before it, so the copy is of this project");
  assert.equal(await run(10), "failed", "10 s since: the file may have been written after the save was sent");
});

test("009/D4: `at` of a state is the clock of the computer when the answer arrived", async () => {
  const { channel } = deps(() => ({ words: "state", state: STATE_FIELDS }));
  const answer = await withPort(channel.midi, DEFAULT_CONFIG, (port) =>
    sendState(port, DEFAULT_CONFIG, () => new Date(1_800_000_123_456)),
  );
  assert.equal(answer.kind === "state" && answer.state.at, 1_800_000_123);
});
