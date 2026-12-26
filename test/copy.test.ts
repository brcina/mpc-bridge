import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "../src/cli.ts";
import { loadCurrentProject } from "../src/current.ts";
import { FetchFailure } from "../src/errors.ts";
import { describeError } from "../src/messages.ts";
import { READ_ONLY_NOTICE, resolveSource, type Deps } from "../src/source.ts";
import type { SshResult } from "../src/ssh.ts";
import {
  copyStream,
  fail,
  fakeMidi,
  listingText,
  local,
  makeXpj,
  ok,
  sampleStream,
  songData,
  stateLine,
  tempEnv,
  wavHeader,
} from "./helpers.ts";

const open = "/media/a/Projects/Berlin-35.xpj";
const xpj = makeXpj(songData());
const START = local(2026, 11, 30, 14, 2);

interface World {
  current: string;
  currentMtime: number;
  now: number;
  script: boolean;
  app: string;
  /** What the script answers to `save`, `saved` or a refusal. */
  words: string;
  /** What the SSH call after `saved` prints; default: a copy. */
  fetch?: SshResult;
  /** What the script answers to `ping`; a reply of its own for no answer. */
  ping: string | { reply: "none" | "cut" };
  savedMtime: number;
}

function setup(over: Partial<World> = {}, config?: object) {
  const world: World = {
    current: open,
    currentMtime: 100,
    now: START,
    script: true,
    app: "start-1",
    words: "saved",
    ping: "pong 4",
    savedMtime: local(2026, 11, 28, 11, 21),
    ...over,
  };
  // this made-up MPC runs a script from before 009 unless a test says otherwise: it says nothing about the state
  const midi = fakeMidi((r) => (r.cmd === "ping" ? world.ping : r.cmd === "state" ? "refused outdated" : world.words));
  const saves = {
    get length() {
      return midi.requests.filter((r) => r.cmd === "save").length;
    },
  };
  const env = tempEnv({}, config ?? null);
  const deps: Deps = {
    env,
    midi: midi.midi,
    now: () => new Date(START * 1000),
    run: async (args, { input }) => {
      const script = input?.toString() ?? "";
      if (script.startsWith("# mpc-mate fetch")) {
        return world.fetch ?? ok(copyStream(xpj, world.now, world.currentMtime));
      }
      if (script.startsWith("d='")) return ok("NODIR\n");
      if (args.includes("sh")) {
        const files = [{ path: open, mtime: world.savedMtime, size: xpj.length }];
        const listing = listingText(world.current, [["/media/a", ""]], files);
        return ok(listing + stateLine(world.currentMtime, world.now, world.script, world.app));
      }
      return ok(xpj);
    },
  };
  const line = async (arg?: string) => (await resolveSource(arg, deps, "song")).line;
  return { world, saves, deps, line };
}

const noCopy = (why: string) => `refused ${why}`;

test("007/D3: the open project is read from a copy, named or not", async () => {
  const t = setup();
  const line = "Source: MPC · Berlin-35 · copy of 14:02 (just now) · drive 1";
  assert.equal(await t.line(), line);
  assert.equal(await t.line("berlin-35"), line);
  assert.equal(t.saves.length, 1);
  assert.deepEqual(readFileSync((await resolveSource(undefined, t.deps, "fetch")).path), xpj);
});

test("007/D5: a young copy is used again, an old one is not; 0 saves every time", async () => {
  const t = setup();
  await t.line();
  t.world.now += 29;
  await t.line();
  assert.equal(t.saves.length, 1);
  t.world.now += 1;
  await t.line();
  assert.equal(t.saves.length, 2);

  const every = setup({}, { copyMaxAgeSeconds: 0 });
  await every.line();
  await every.line();
  assert.equal(every.saves.length, 2);
});

/** The question has no answer, only the reason (D6). */
const refuses = (t: ReturnType<typeof setup>, reason: string, name: string | undefined = "Berlin-35") =>
  assert.rejects(t.line(), (e: unknown) => {
    assert.ok(e instanceof FetchFailure);
    assert.deepEqual(e.error, { kind: "noCopy", reason, ...(name ? { name } : {}) });
    return true;
  });

test("007/D9: once CurrentProject was written again, the copy is gone", async () => {
  const t = setup();
  await t.line();
  t.world.currentMtime = 101;
  t.world.words = noCopy("playing");
  await refuses(t, "MPC is playing");
});

test("007/D9: after a start of the app an older copy is gone, also when CurrentProject stayed", async () => {
  const t = setup();
  await t.line();
  t.world.app = "start-2";
  t.world.words = noCopy("playing");
  await refuses(t, "MPC is playing");
});

test("007/D9: a project loaded between discovery and the save: the copy is not used", async () => {
  const t = setup();
  t.world.fetch = ok(copyStream(xpj, START, 999));
  await refuses(t, "saving failed");
});

test("007/D6: without a new copy there is no content, an old copy and the saved file stay unread", async () => {
  const t = setup();
  await t.line();
  t.world.now += 12 * 60;
  t.world.words = noCopy("playing");
  await refuses(t, "MPC is playing");
  t.world.savedMtime = START + 60;
  await refuses(t, "MPC is playing");
});

test("007/D6: a command that fails on the MPC is a failed save, offline stays offline", async () => {
  const t = setup({ fetch: fail(1, "mkdir: no space") });
  await refuses(t, "saving failed");
  t.world.fetch = ok("COPY 1 2 3\nabcEND\n");
  await refuses(t, "saving failed");
  t.world.fetch = fail(255, "ssh: connect to host x: Operation timed out");
  await assert.rejects(t.line(), (e: unknown) => e instanceof FetchFailure && e.error.kind === "offline");
});

test("007/D6: without the script the saved file is not read either, and nothing is sent", async () => {
  const t = setup({ script: false });
  await refuses(t, "script not installed");
  assert.equal(t.saves.length, 0);
});

test("007/D7: a project that was never saved is read, and never from an old copy", async () => {
  const t = setup({ current: "" });
  assert.equal(await t.line(), "Source: MPC · unsaved project · copy of 14:02 (just now)");
  await t.line();
  assert.equal(t.saves.length, 2);
  assert.equal((await loadCurrentProject(t.deps)).project.name, "unsaved project");
  t.world.words = noCopy("recording");
  let err = "";
  const code = await runCli(["overview"], t.deps, { stdout: () => {}, stderr: (s) => (err += s) });
  // this made-up MPC runs a script from before 009: it refuses the copy, but says nothing about the state
  assert.deepEqual(
    [code, err],
    [1, "No copy of the unsaved project: MPC is recording.\nCurrent state not available: script is outdated.\n"],
  );
});

test("007/D3: an open project the search does not find is answered from the copy", async () => {
  const t = setup({ current: "/media/a/elsewhere/Other.xpj" });
  assert.equal(await t.line(), "Source: MPC · Other · copy of 14:02 (just now) · drive 1");
  t.world.now += 60;
  t.world.words = noCopy("dialog");
  await refuses(t, "a dialog or menu is open on the MPC", "Other");
});

test("007/D8: the sample lengths come with the copy", async () => {
  const wav = sampleStream([{ name: "kick.wav", bytes: wavHeader({ rate: 44100, frames: 100 }) }]);
  const t = setup({ current: "" });
  t.world.fetch = ok(copyStream(xpj, START, 100, wav));
  const { project } = await loadCurrentProject(t.deps);
  assert.notEqual(project.sampleFiles!.get("kick.wav"), "missing");
});

test("007/D11: ping says whether the script answers", async () => {
  const t = setup();
  const ping = async (answer: typeof t.world.ping) => {
    t.world.ping = answer;
    let out = "";
    const code = await runCli(["ping"], t.deps, { stdout: (s) => (out += s), stderr: (s) => (out += s) });
    return [code, out];
  };
  assert.deepEqual(await ping("pong 4"), [0, "The script on the MPC answers, script version 4.\n"]);
  const fails = async (answer: typeof t.world.ping, text: RegExp) => {
    const [code, out] = await ping(answer);
    assert.equal(code, 1);
    assert.match(String(out), text);
  };
  // 035/D1: an older script never answers over MIDI, so the message names it as a cause and what to do
  await fails(
    { reply: "none" },
    /^No answer from the MPC: script does not answer\. .*version 4\?.*mpc-mate script install <file> --restart\.\n$/,
  );
  await fails({ reply: "cut" }, /^No answer from the MPC: answer cut\. .*Ask again\.\n$/);
  await fails(
    "pong 1",
    /^No fitting answer from the MPC: script is outdated\. .*mpc-mate script install <file> --restart\.\n$/,
  );
});

test("007/D14: with readOnly the open project is read from its file, with the notice first and no call to the script", async () => {
  const t = setup({}, { readOnly: true });
  const line = await t.line();
  assert.equal(line, `${READ_ONLY_NOTICE}\nSource: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1`);
  assert.equal(t.saves.length, 0);
  assert.equal((await loadCurrentProject(t.deps)).line.split("\n")[0], READ_ONLY_NOTICE);
});

test("007/D14: with readOnly a project that was never saved is the message of 003/D3", async () => {
  const t = setup({ current: "" }, { readOnly: true });
  await assert.rejects(t.line(), (e: unknown) => e instanceof FetchFailure && e.error.kind === "noCurrentProject");
  assert.equal(t.saves.length, 0);
});

test("007/D14: the mode is read on every call, so switching needs no restart", async () => {
  const t = setup({}, { readOnly: true });
  assert.match(await t.line(), /^READ-ONLY MODE/);
  writeFileSync(join(t.deps.env.XDG_CONFIG_HOME!, "mpc-mate", "config.json"), JSON.stringify({ readOnly: false }));
  assert.equal(await t.line(), "Source: MPC · Berlin-35 · copy of 14:02 (just now) · drive 1");
  assert.equal(t.saves.length, 1);
});

test("007/D6, D14: the message names the reason, what helps and the switch, for the CLI and for the assistant", async () => {
  const t = setup({}, undefined);
  t.world.words = noCopy("playing");
  let err = "";
  const code = await runCli(["overview"], t.deps, { stdout: () => {}, stderr: (s) => (err += s) });
  assert.equal(code, 1);
  assert.equal(
    err,
    'No copy of the open project Berlin-35: MPC is playing.\nStop playback and ask again, or read the saved file: set "readOnly": true in ~/.config/mpc-mate/config.json.\nCurrent state not available: script is outdated.\n',
  );
  assert.match(
    describeError({ kind: "noCopy", reason: "MPC is playing", name: "Berlin-35" }, "mcp").message,
    /^No copy of the open project Berlin-35: MPC is playing\. .*"readOnly": true/,
  );
});

test("007/D9: what discovery could not read, and a clock that went back, make no copy young", async () => {
  const blind = setup({ app: "" });
  await blind.line();
  await blind.line();
  assert.equal(blind.saves.length, 2);

  const back = setup();
  await back.line();
  back.world.now -= 60;
  await back.line();
  assert.equal(back.saves.length, 2);
});
