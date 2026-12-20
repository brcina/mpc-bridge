import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { parseCopy, ping, takeCopy, type ChannelRoots } from "../src/channel.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import type { SshRunner } from "../src/ssh.ts";
import { makeXpj, wavHeader } from "./helpers.ts";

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
  writeFileSync(join(bin, "journalctl"), `#!/bin/sh\ncat '${journal}'\n`);
  chmodSync(join(bin, "journalctl"), 0o755);
  const roots: ChannelRoots = {
    script: join(base, "mpcbridge.lua"),
    currentProject: join(base, "CurrentProject"),
    work: join(base, "work"),
    copy: join(base, "copy"),
    lock: join(base, "lock"),
    takeSeconds: 3,
    saveSeconds: 3,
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
    last=$id; echo "[mpc-bridge] taken $id" >> '${journal}'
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

const says = (text: string) => `echo "[mpc-bridge] answer $id ${text}" >>`;
const saved = (journal = `"$base/journal"`) =>
  `cp "$base/project.xpj" "$copy/copy.xpj"; mkdir "$copy/copy_[ProjectData]"; cp "$base/kick.wav" "$copy/copy_[ProjectData]/"; ${says("saved")} ${journal}`;

test("007/D11: ping gets the version of the script", async () => {
  const m = mpc(`${says("pong 1")} "$base/journal"`);
  assert.deepEqual(await ping(m.run, DEFAULT_CONFIG, m.roots), { kind: "pong", version: 1 });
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
  const m = mpc(undefined, { script: "/nowhere/mpcbridge.lua", takeSeconds: 60 });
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
