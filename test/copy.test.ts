import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "../src/cli.ts";
import { CHANNEL_MARK } from "../src/channel.ts";
import { loadCurrentProject } from "../src/current.ts";
import { FetchFailure } from "../src/errors.ts";
import { resolveSource, type Deps } from "../src/source.ts";
import type { SshResult } from "../src/ssh.ts";
import {
  copyStream,
  fail,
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
  /** What the channel script answers; default: a copy. */
  answer?: SshResult;
  savedMtime: number;
}

function setup(over: Partial<World> = {}, config?: object) {
  const world: World = {
    current: open,
    currentMtime: 100,
    now: START,
    script: true,
    app: "start-1",
    savedMtime: local(2026, 11, 28, 11, 21),
    ...over,
  };
  const saves: number[] = [];
  const env = tempEnv();
  if (config) {
    mkdirSync(join(env.XDG_CONFIG_HOME!, "mpc-bridge"), { recursive: true });
    writeFileSync(join(env.XDG_CONFIG_HOME!, "mpc-bridge", "config.json"), JSON.stringify(config));
  }
  const deps: Deps = {
    env,
    now: () => new Date(START * 1000),
    run: async (args, { input }) => {
      const script = input?.toString() ?? "";
      if (script.startsWith(CHANNEL_MARK)) {
        saves.push(world.now);
        return world.answer ?? ok(copyStream(xpj, world.now, world.currentMtime));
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

const noCopy = (why: string) => ok(`ANSWER refused ${why}\n`);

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

test("007/D9: once CurrentProject was written again, the copy is gone", async () => {
  const t = setup();
  await t.line();
  t.world.currentMtime = 101;
  t.world.answer = noCopy("playing");
  assert.equal(await t.line(), "Source: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1 · no copy: MPC is playing");
});

test("007/D9: after a start of the app an older copy is gone, also when CurrentProject stayed", async () => {
  const t = setup();
  await t.line();
  t.world.app = "start-2";
  t.world.answer = noCopy("playing");
  assert.match(await t.line(), /· saved .* · no copy: MPC is playing$/);
});

test("007/D9: a project loaded between discovery and the save: the copy is not used", async () => {
  const t = setup();
  t.world.answer = ok(copyStream(xpj, START, 999));
  assert.match(await t.line(), /· saved .* · no copy: saving failed$/);
});

test("007/D6: without a new copy the newest of copy and saved file, with the reason", async () => {
  const t = setup();
  await t.line();
  t.world.now += 12 * 60;
  t.world.answer = noCopy("playing");
  assert.equal(await t.line(), "Source: MPC · Berlin-35 · copy of 14:02 (12 min ago) · drive 1 · no copy: MPC is playing");
  t.world.savedMtime = START + 60;
  assert.match(await t.line(), /· saved \S+ \S+.*· drive 1 · no copy: MPC is playing$/);
});

test("007/D6: a command that fails on the MPC is a failed save, offline stays offline", async () => {
  const t = setup({ answer: fail(1, "mkdir: no space") });
  assert.match(await t.line(), /· no copy: saving failed$/);
  t.world.answer = ok("COPY 1 2 3\nabcEND\n");
  assert.match(await t.line(), /· no copy: saving failed$/);
  t.world.answer = fail(255, "ssh: connect to host x: Operation timed out");
  await assert.rejects(t.line(), (e: unknown) => e instanceof FetchFailure && e.error.kind === "offline");
});

test("007/D7: a project that was never saved is read, and never from an old copy", async () => {
  const t = setup({ current: "" });
  assert.equal(await t.line(), "Source: MPC · unsaved project · copy of 14:02 (just now)");
  await t.line();
  assert.equal(t.saves.length, 2);
  assert.equal((await loadCurrentProject(t.deps)).project.name, "unsaved project");
  t.world.answer = noCopy("recording");
  let err = "";
  const code = await runCli(["overview"], t.deps, { stdout: () => {}, stderr: (s) => (err += s) });
  assert.deepEqual([code, err], [1, "No copy of the unsaved project: MPC is recording.\n"]);
});

test("007/D3: an open project the search does not find is answered from the copy", async () => {
  const t = setup({ current: "/media/a/elsewhere/Other.xpj" });
  assert.equal(await t.line(), "Source: MPC · Other · copy of 14:02 (just now) · drive 1");
  t.world.now += 60;
  t.world.answer = noCopy("dialog");
  assert.match(await t.line(), /copy of .* · no copy: a dialog or menu is open on the MPC$/);
  t.world.currentMtime++;
  await assert.rejects(t.line(), (e: unknown) => e instanceof FetchFailure && e.error.kind === "openNotFound");
});

test("007/D8: the sample lengths come with the copy", async () => {
  const wav = sampleStream([{ name: "kick.wav", bytes: wavHeader({ rate: 44100, frames: 100 }) }]);
  const t = setup({ current: "" });
  t.world.answer = ok(copyStream(xpj, START, 100, wav));
  const { project } = await loadCurrentProject(t.deps);
  assert.notEqual(project.sampleFiles!.get("kick.wav"), "missing");
});

test("007/D11: ping says whether the script answers", async () => {
  const t = setup();
  const ping = async (answer: string) => {
    t.world.answer = ok(answer);
    let out = "";
    const code = await runCli(["ping"], t.deps, { stdout: (s) => (out += s), stderr: (s) => (out += s) });
    return [code, out];
  };
  assert.deepEqual(await ping("ANSWER pong 1\n"), [0, "The script on the MPC answers, script version 1.\n"]);
  assert.deepEqual(await ping("NOTINSTALLED\n"), [1, "No answer from the MPC: script not installed.\n"]);
  assert.deepEqual(await ping("NOANSWER\n"), [1, "No answer from the MPC: script does not answer.\n"]);
  assert.deepEqual(await ping("ANSWER pong 2\n"), [1, "No fitting answer from the MPC: script is outdated.\n"]);
});
