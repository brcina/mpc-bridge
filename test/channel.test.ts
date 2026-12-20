import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import {
  parseCopy,
  parseState,
  ping,
  sendCommand,
  sendReload,
  sendState,
  takeCopy,
  type ChannelRoots,
} from "../src/channel.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import type { SshRunner } from "../src/ssh.ts";
import { STATE_FIELDS, makeXpj, wavHeader } from "./helpers.ts";
import { readFileSync } from "node:fs";

/** The MPC runs BusyBox `sh`; it is used here too when it is installed. */
const SHELL = spawnSync("busybox", ["true"]).status === 0 ? ["busybox", "sh", "-s"] : ["sh", "-s"];

/**
 * A made-up MPC: the shell scripts run here with `sh`, a fake `journalctl` reads a file, and a loop plays the script:
 * it reads the command and answers as `answer` says (shell code; `$id`, `$work` and `$copy` are set).
 */
function mpc(answer: string | undefined, over: Partial<ChannelRoots> = {}, hangUp?: "close" | "term") {
  const base = mkdtempSync(join(tmpdir(), "mpc-channel-"));
  const bin = join(base, "bin");
  mkdirSync(bin);
  const journal = join(base, "journal");
  writeFileSync(journal, "");
  writeFileSync(
    join(bin, "journalctl"),
    `#!/bin/sh\ncase " $* " in\n  *' -o cat '*) cat '${journal}' ;;\n  *' -o short-unix '*) sed 's/^/1700000000.347434 mpc-live-iii az01-launch-MPC[1]: /' '${journal}' ;;\nesac\n`,
  );
  chmodSync(join(bin, "journalctl"), 0o755);
  const roots: ChannelRoots = {
    script: join(base, "mpcmate.lua"),
    currentProject: join(base, "CurrentProject"),
    work: join(base, "work"),
    copy: join(base, "copy"),
    lock: join(base, "lock"),
    takeSeconds: 3,
    saveSeconds: 3,
    reloadSeconds: 2,
    ...over,
  };
  if (!over.script) writeFileSync(roots.script, "");
  writeFileSync(roots.currentProject, "x");
  writeFileSync(join(base, "project.xpj"), makeXpj());
  writeFileSync(join(base, "kick.wav"), wavHeader({ rate: 44100, frames: 100 }));

  const player =
    answer === undefined
      ? ""
      : `work='${roots.work}'; copy='${roots.copy}'; base='${base}'; last=
while :; do
  id=$(sed -n 's/.*id = "\\([^"]*\\)".*/\\1/p' "$work/command.lua" 2>/dev/null)
  if [ -n "$id" ] && [ "$id" != "$last" ]; then
    last=$id; echo "[mpc-mate] taken $id" >> '${journal}'
    ${answer}
  fi
  sleep 0.05
done`;

  const run: SshRunner = (_args, { input }) =>
    new Promise((resolve) => {
      const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
      const script = player ? spawn("sh", ["-c", player], { stdio: "ignore", detached: true }) : undefined;
      const child = spawn(SHELL[0]!, SHELL.slice(1), { env });
      const out: Buffer[] = [];
      child.stdout.on("data", (c: Buffer) => out.push(c));
      child.stderr.on("data", () => {});
      if (hangUp)
        setTimeout(() => {
          if (hangUp === "term") child.kill("SIGTERM");
          else {
            child.stdout.destroy();
            child.stderr.destroy();
          }
        }, 700);
      child.on("close", (code) => {
        if (script?.pid) process.kill(-script.pid);
        resolve({ stdout: Buffer.concat(out), stderr: "", code: code ?? 255 });
      });
      child.stdin.end(input);
    });
  return { run, roots, base, journal };
}

const says = (text: string) => `echo "[mpc-mate] answer $id ${text}" >>`;
const saved = (journal = `"$base/journal"`) =>
  `cp "$base/project.xpj" "$copy/copy.xpj"; mkdir "$copy/copy_[ProjectData]"; cp "$base/kick.wav" "$copy/copy_[ProjectData]/"; ${says("saved")} ${journal}`;

test("007/D11: ping gets the version of the script", async () => {
  const m = mpc(`${says("pong 3")} "$base/journal"`);
  assert.deepEqual(await ping(m.run, DEFAULT_CONFIG, m.roots), { kind: "pong", version: 3 });
  assert.equal(existsSync(m.roots.work), false);
  assert.equal(existsSync(m.roots.copy), false);
});

test("007/D3, D8: a copy comes with its sample headers and nothing stays on the MPC", async () => {
  const m = mpc(saved());
  const r = await takeCopy(m.run, DEFAULT_CONFIG, m.roots);
  assert.ok(r.kind === "copy", JSON.stringify(r));
  assert.deepEqual(r.copy.xpj, makeXpj());
  assert.deepEqual(Object.keys(r.copy.samples!), ["kick.wav"]);
  assert.ok(r.copy.takenAt > 0 && r.copy.currentMtime > 0);
  assert.equal(existsSync(m.roots.work), false);
  assert.equal(existsSync(m.roots.copy), false);
});

test("007/D6: what the script refuses becomes the reason", async () => {
  for (const [why, reason] of [
    ["playing", "MPC is playing"],
    ["recording", "MPC is recording"],
    ["dialog", "a dialog or menu is open on the MPC"],
    ["outdated", "script is outdated"],
    ["failed", "saving failed"],
  ] as const) {
    const m = mpc(`${says(`refused ${why}`)} "$base/journal"`);
    assert.deepEqual(await takeCopy(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason }, why);
    assert.equal(existsSync(m.roots.work), false, why);
    assert.equal(existsSync(m.roots.copy), false, why);
  }
});

test("007/D6: without the script file there is no waiting", async () => {
  const m = mpc(undefined, { script: "/nowhere/mpcmate.lua", takeSeconds: 60 });
  assert.deepEqual(await takeCopy(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason: "script not installed" });
});

test("007/D10: a script that does not answer, and a save that takes too long", async () => {
  const silent = mpc(undefined, { takeSeconds: 1 });
  assert.deepEqual(await takeCopy(silent.run, DEFAULT_CONFIG, silent.roots), {
    kind: "failed",
    reason: "script does not answer",
  });
  assert.equal(existsSync(silent.roots.work), false, "the command is withdrawn");
  assert.equal(existsSync(silent.roots.copy), false, "the command is withdrawn");

  const slow = mpc("sleep 10", { saveSeconds: 1 });
  assert.deepEqual(await takeCopy(slow.run, DEFAULT_CONFIG, slow.roots), { kind: "failed", reason: "saving failed" });
});

test("007/D9: a project loaded while saving: the copy is not used", async () => {
  const m = mpc(`sleep 1.1; echo y > "$base/CurrentProject"; ${saved()}`);
  assert.deepEqual(await takeCopy(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason: "saving failed" });
});

test("007/D8: leftovers of an interrupted run go before the next save", async () => {
  const m = mpc(saved());
  mkdirSync(join(m.roots.copy, "copy_[ProjectData]"), { recursive: true });
  writeFileSync(join(m.roots.copy, "copy_[ProjectData]", "old.wav"), "old");
  const r = await takeCopy(m.run, DEFAULT_CONFIG, m.roots);
  assert.ok(r.kind === "copy");
  assert.deepEqual(Object.keys(r.copy.samples!), ["kick.wav"]);
});

test("007/D8, D10: a lost connection or a kill withdraws the command and cleans up", async () => {
  for (const hangUp of ["close", "term"] as const) {
    const m = mpc("sleep 30", { saveSeconds: 30 }, hangUp);
    const before = Date.now();
    await takeCopy(m.run, DEFAULT_CONFIG, m.roots).catch(() => {}); // the caller is gone
    assert.ok(Date.now() - before < 10_000, `${hangUp}: the script on the MPC ends at once`);
    assert.equal(existsSync(m.roots.work), false, hangUp);
    assert.equal(existsSync(m.roots.copy), false, hangUp);
  }
});

test("007: a late answer to a ping is no failed save", async () => {
  const m = mpc("sleep 10", { saveSeconds: 1 });
  assert.deepEqual(await ping(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason: "script does not answer" });
});

test("007/D12: two calls at the same time are both answered", async () => {
  const m = mpc(saved());
  const results = await Promise.all([1, 2].map(() => takeCopy(m.run, DEFAULT_CONFIG, m.roots)));
  assert.deepEqual(
    results.map((r) => r.kind),
    ["copy", "copy"],
  );
  assert.equal(readdirSync(m.base).includes("work"), false);
  assert.equal(readdirSync(m.base).includes("copy"), false);
});

test("007: a stream that is cut off counts as a failed save", () => {
  const failed = { kind: "failed", reason: "saving failed" };
  assert.deepEqual(parseCopy(Buffer.from("COPY 1 2 100\nshort")), failed);
  assert.deepEqual(parseCopy(Buffer.from("COPY 1 2 2\nabWAV\t10\tx.wav\n")), failed);
  assert.deepEqual(parseCopy(Buffer.from("")), failed);
});

test("008/D9, D17: a write command reaches the MPC as written, the answer comes back, nothing stays", async () => {
  const m = mpc(
    `cp "$work/command.lua" "$base/seen.lua"; ${says("written slot=3,2 notes=1 events=1 selection=restored name=set steps=1-3")} "$base/journal"`,
  );
  const answer = await sendCommand(
    m.run,
    DEFAULT_CONFIG,
    "write",
    { column: 3, row: 2, track: "Lead's", name: 'Say "hi"', notes: [[60, 0, 0.5, 240]], skipped: undefined },
    m.roots,
  );
  assert.equal(answer.kind, "written");
  const seen = readFileSync(`${m.base}/seen.lua`, "utf8");
  assert.match(
    seen,
    /cmd = "write", protocol = 3, column = 3, row = 2, track = "Lead's", name = "Say \\"hi\\"", notes = \{ \{ 60, 0, 0\.5, 240 \} \}/,
  );
  assert.doesNotMatch(seen, /skipped/);
  assert.equal(existsSync(m.roots.work), false);
});

test("008/D17: a command that was taken but not answered is late, not lost", async () => {
  const m = mpc(`echo "[mpc-mate] taken $id" >/dev/null`, { takeSeconds: 2, saveSeconds: 1 });
  assert.deepEqual(await sendCommand(m.run, DEFAULT_CONFIG, "takeback", {}, m.roots), {
    kind: "failed",
    reason: "late",
  });
  const none = mpc(undefined, { takeSeconds: 1 });
  assert.deepEqual(await sendCommand(none.run, DEFAULT_CONFIG, "takeback", {}, none.roots), {
    kind: "failed",
    reason: "script does not answer",
  });
  const bare = mpc(undefined, { script: "/does/not/exist" });
  assert.deepEqual(await sendCommand(bare.run, DEFAULT_CONFIG, "write", { column: 1 }, bare.roots), {
    kind: "failed",
    reason: "script not installed",
  });
});

const BASE_READY = "[mpc-mate] script 3 ready";

test("037/D3, D7: reload: after the answer the new ready line with its identifier is the result", async () => {
  const m = mpc(`${says("reloading")} "$base/journal"; echo "${BASE_READY} abc12345" >> "$base/journal"`);
  assert.deepEqual(await sendReload(m.run, DEFAULT_CONFIG, m.roots), {
    kind: "reloaded",
    version: 3,
    buildId: "abc12345",
  });
  assert.equal(existsSync(m.roots.work), false);
});

test("037/D7: reload: a ready line from before the command does not count", async () => {
  const m = mpc(`${says("reloading")} "$base/journal"`);
  writeFileSync(m.journal, `${BASE_READY} old00000\n`);
  assert.deepEqual(await sendReload(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason: "no ready" });
});

test("037/D4: reload: the words of the script become the reasons", async () => {
  for (const [why, reason] of [
    ["playing", "MPC is playing"],
    ["recording", "MPC is recording"],
    ["dialog", "a dialog or menu is open on the MPC"],
    ["outdated", "script is outdated"],
  ] as const) {
    const m = mpc(`${says(`refused ${why}`)} "$base/journal"`);
    assert.deepEqual(await sendReload(m.run, DEFAULT_CONFIG, m.roots), { kind: "refused", reason }, why);
  }
});

test("037/D4: reload: a failed write of the script is its own result", async () => {
  const m = mpc(`${says("reloading")} "$base/journal"; echo "[mpc-mate] reload failed first" >> "$base/journal"`);
  assert.deepEqual(await sendReload(m.run, DEFAULT_CONFIG, m.roots), { kind: "failed", reason: "reload failed" });
});

test("037/D4: reload: no script file, and a script that is silent", async () => {
  const none = mpc(undefined, { script: "/nowhere/mpcmate.lua", takeSeconds: 60 });
  assert.deepEqual(await sendReload(none.run, DEFAULT_CONFIG, none.roots), {
    kind: "failed",
    reason: "script not installed",
  });
  const silent = mpc(undefined, { takeSeconds: 1 });
  assert.deepEqual(await sendReload(silent.run, DEFAULT_CONFIG, silent.roots), {
    kind: "failed",
    reason: "script does not answer",
  });
});

/** The journal line of the state. */
const logsState = (fields = STATE_FIELDS, id = "$id") => `echo "[mpc-mate] state ${id} ${fields}" >> "$base/journal"`;

test("009/D1, D2: the state comes with the time of its journal line", async () => {
  const m = mpc(`${logsState("clip=9,9", "other")}; ${logsState()}; ${says("state")} "$base/journal"`);
  const r = await sendState(m.run, DEFAULT_CONFIG, m.roots);
  assert.deepEqual(r, {
    kind: "state",
    state: {
      at: 1700000000,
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
  assert.equal(existsSync(m.roots.work), false);
});

test("009/D1: an old script, none, or a silent one is the reason", async () => {
  const old = mpc(`${says("refused outdated")} "$base/journal"`);
  assert.deepEqual(await sendState(old.run, DEFAULT_CONFIG, old.roots), { kind: "none", reason: "script is outdated" });
  const none = mpc(undefined, { script: "/nowhere/mpcmate.lua" });
  assert.deepEqual(await sendState(none.run, DEFAULT_CONFIG, none.roots), {
    kind: "none",
    reason: "script not installed",
  });
  const broken = mpc(`${logsState("failed")}; ${says("state")} "$base/journal"`);
  assert.deepEqual(await sendState(broken.run, DEFAULT_CONFIG, broken.roots), {
    kind: "none",
    reason: "the script could not read it",
  });
  for (const m of [mpc(undefined, { takeSeconds: 1 }), mpc("sleep 10", { saveSeconds: 1 })])
    assert.deepEqual(await sendState(m.run, DEFAULT_CONFIG, m.roots), {
      kind: "none",
      reason: "script does not answer",
    });
});

test("009/D6, D7: one command brings the copy and the state, and a refused copy keeps the state", async () => {
  const both = mpc(`grep -q 'state = true' "$work/command.lua" && ${logsState()}; ${saved()}`);
  const r = await takeCopy(both.run, DEFAULT_CONFIG, both.roots, { state: true });
  assert.ok(r.kind === "copy" && r.state?.kind === "state");
  assert.deepEqual(r.copy.xpj, makeXpj());
  assert.equal(r.state.state.clipName, "Lead 2");

  const refused = mpc(`${logsState("playing=yes")}; ${says("refused playing")} "$base/journal"`);
  const no = await takeCopy(refused.run, DEFAULT_CONFIG, refused.roots, { state: true });
  assert.ok(no.kind === "failed" && no.reason === "MPC is playing" && no.state?.kind === "state");
  assert.equal(no.state.state.playing, true);

  const old = mpc(saved());
  const o = await takeCopy(old.run, DEFAULT_CONFIG, old.roots, { state: true });
  assert.ok(o.kind === "copy");
  assert.deepEqual(o.state, { kind: "none", reason: "script is outdated" });

  const silent = mpc(undefined, { takeSeconds: 1 });
  assert.deepEqual(await takeCopy(silent.run, DEFAULT_CONFIG, silent.roots, { state: true }), {
    kind: "failed",
    reason: "script does not answer",
  });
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
