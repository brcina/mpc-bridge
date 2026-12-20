import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { controlDirFor, DEFAULT_CONFIG, type Config } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { controlPath, makeSpawnSsh, sharingOptions, ssh, type SshRunner } from "../src/ssh.ts";
import { ok } from "./helpers.ts";

const dir = () => join(mkdtempSync(join(tmpdir(), "mpc-mate-ssh-")), "cache");

function recorder() {
  const calls: { args: string[]; signal?: AbortSignal }[] = [];
  const run: SshRunner = async (args, { signal }) => {
    calls.push({ args, ...(signal && { signal }) });
    return ok("");
  };
  return { run, calls };
}

const option = (args: string[], name: string) =>
  args.find((a, i) => args[i - 1] === "-o" && a.startsWith(`${name}=`))?.slice(name.length + 1);

test("035/D7: the connection is shared and kept for sshKeepSeconds, the socket in the cache folder", async () => {
  const controlDir = dir();
  const config: Config = { ...DEFAULT_CONFIG, sshKeepSeconds: 45, controlDir };
  const { run, calls } = recorder();
  await ssh(run, config, ["true"]);
  const args = calls[0]!.args;
  assert.equal(option(args, "ControlMaster"), "auto");
  assert.equal(option(args, "ControlPersist"), "45");
  assert.equal(option(args, "ControlPath"), controlPath(controlDir, config.host));
  assert.ok(option(args, "ControlPath")!.startsWith(controlDir));
  assert.ok(existsSync(controlDir), "the folder of the socket is made");
  assert.deepEqual(args.slice(-2), [config.host, "true"]);
});

test("035/D7: sshKeepSeconds 0 opens a new connection every time", async () => {
  const { run, calls } = recorder();
  await ssh(run, { ...DEFAULT_CONFIG, sshKeepSeconds: 0, controlDir: dir() }, ["true"]);
  const args = calls[0]!.args;
  assert.equal(option(args, "ControlMaster"), undefined);
  assert.equal(option(args, "ControlPersist"), undefined);
  assert.equal(option(args, "ControlPath"), "none");
});

test("035/D7: the socket path has no space and no %, and fits a socket address, also with a long or odd folder", () => {
  const long = `/home/${"x".repeat(120)}/tmp`;
  const cases = [
    controlDirFor({ XDG_RUNTIME_DIR: "/run/user/1000" }, "/tmp", 1000),
    controlDirFor({}, "/tmp", 1000),
    controlDirFor({}, long, 1000),
    controlDirFor({ XDG_RUNTIME_DIR: long }, "/tmp", 1000),
    controlDirFor({ XDG_RUNTIME_DIR: "/run/user/my dir" }, "/tmp", 1000),
    controlDirFor({}, "/tmp/50%/x", 1000),
    controlDirFor({}, "/tmp/a b", 1000),
  ];
  for (const dir of cases) {
    const path = controlPath(dir, "root@mpc-live-iii.local");
    assert.ok(Buffer.byteLength(path) + 17 <= 104, path);
    assert.doesNotMatch(path, /[\s%]/, path);
  }
  assert.equal(cases[0], "/run/user/1000", "XDG_RUNTIME_DIR is used when it is there");
  assert.equal(cases[1], "/tmp/mpc-mate-1000", "else a folder of the user under the temp folder");
  assert.equal(cases[2], "/tmp/mpc-mate-1000", "a temp folder that is too long is not used");
  assert.notEqual(controlPath("/a", "root@one"), controlPath("/a", "root@two"));
  assert.match(controlPath("/a", "root@one"), /^\/a\/mpc-mate-[0-9a-f]{10}$/);
});

test("035/D7: the folder of the socket is made with mode 700", async () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-mate-ssh-"));
  const made = join(base, "made");
  const { run } = recorder();
  await ssh(run, { ...DEFAULT_CONFIG, controlDir: made }, ["true"]);
  assert.equal(statSync(made).mode & 0o777, 0o700);
});

test("035/D7: a folder that cannot be used is replaced by the one under the temp folder, else sharing is off", () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-mate-ssh-"));
  const config = (controlDir: string): Config => ({ ...DEFAULT_CONFIG, controlDir });
  const fallback = join(base, "fallback");
  const used = (c: Config, dir = fallback) => option(sharingOptions(c, dir), "ControlPath");
  const own = join(base, "own");
  assert.equal(used(config(own)), controlPath(own, DEFAULT_CONFIG.host), "a good folder is used");

  const open = join(base, "open");
  mkdirSync(open, { mode: 0o755 });
  chmodSync(open, 0o755);
  assert.equal(used(config(open)), controlPath(fallback, DEFAULT_CONFIG.host), "others can use it");
  assert.equal(statSync(fallback).mode & 0o777, 0o700);

  const file = join(base, "file");
  writeFileSync(file, "x");
  assert.equal(used(config(file)), controlPath(fallback, DEFAULT_CONFIG.host), "a file");
  assert.equal(used(config(join(file, "below"))), controlPath(fallback, DEFAULT_CONFIG.host), "below a file");
  const dangling = join(base, "dangling");
  symlinkSync(join(base, "nowhere"), dangling);
  assert.equal(used(config(dangling)), controlPath(fallback, DEFAULT_CONFIG.host), "a dangling link");
  const link = join(base, "link");
  symlinkSync(own, link);
  assert.equal(used(config(link)), controlPath(fallback, DEFAULT_CONFIG.host), "a link to a folder");

  // the fallback fails too: no sharing, and no error
  assert.equal(used(config(open), file), "none");
  assert.equal(used(config(open), join(file, "x")), "none");
  assert.equal(option(sharingOptions(config(open), file), "ControlMaster"), undefined);
});

test("035: every SSH call has a limit, and a call that takes longer is reported as not reachable", async () => {
  const config: Config = { ...DEFAULT_CONFIG, sshSeconds: 1 };
  let seen: AbortSignal | undefined;
  const hanging: SshRunner = (_args, { signal }) =>
    new Promise((resolve) => {
      seen = signal;
      signal?.addEventListener("abort", () => resolve({ stdout: Buffer.alloc(0), stderr: "ssh: aborted", code: 127 }));
    });
  const started = Date.now();
  await assert.rejects(
    ssh(hanging, config, ["true"]),
    (e: unknown) => e instanceof FetchFailure && e.error.kind === "offline" && e.error.host === config.host,
  );
  assert.ok(seen && Date.now() - started < 3000);
});

/** A made-up `ssh` process: its pipes and its exit are ours to move. */
function fakeChild() {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    killed: false,
    kill() {
      child.killed = true;
      return true;
    },
  });
  return child;
}

test("035: spawnSsh ends at the abort even when a grandchild keeps the pipes open", async () => {
  const child = fakeChild();
  const run = makeSpawnSsh((() => child) as never);
  const controller = new AbortController();
  const result = run(["x"], { signal: controller.signal });
  child.stdout.write("partial");
  setTimeout(() => controller.abort(), 20);
  const r = await result; // no `exit`, no `close`: the pipes stay open
  assert.equal(r.code, 255);
  assert.equal(r.stdout.toString(), "partial");
  assert.ok(child.killed);
  assert.equal((await run(["x"], { signal: AbortSignal.abort() })).code, 255, "an abort that came before");
});

test("035: spawnSsh also ends shortly after `exit` when the pipes never close", async () => {
  const child = fakeChild();
  const run = makeSpawnSsh((() => child) as never);
  const result = run(["x"], { input: "in" });
  child.stdout.write("out");
  child.emit("exit", 0, null); // `close` never comes: a kept connection holds the pipes
  const started = Date.now();
  const r = await result;
  assert.deepEqual([r.code, r.stdout.toString()], [0, "out"]);
  assert.ok(Date.now() - started < 1000);
});

test("035: spawnSsh reports a start that fails, and a normal close, once", async () => {
  const failing = fakeChild();
  const a = makeSpawnSsh((() => failing) as never)(["x"], {});
  failing.emit("error", new Error("spawn ssh ENOENT"));
  assert.deepEqual([(await a).code, (await a).stderr], [127, "ssh: spawn ssh ENOENT"]);
  const fine = fakeChild();
  const b = makeSpawnSsh((() => fine) as never)(["x"], {});
  fine.stderr.write("warn");
  fine.emit("close", 3);
  fine.emit("exit", 3, null);
  assert.deepEqual([(await b).code, (await b).stderr], [3, "warn"]);
});

test("035: the grace after `exit` is an idle grace: a late chunk is still taken, then the call ends", async () => {
  const child = fakeChild();
  const run = makeSpawnSsh((() => child) as never);
  const result = run(["x"], {});
  child.emit("exit", 0, null);
  await new Promise((r) => setTimeout(r, 120));
  child.stdout.write("late"); // still within the grace, which starts again
  await new Promise((r) => setTimeout(r, 120));
  child.stdout.write("later");
  const r = await result; // the pipes never close
  assert.deepEqual([r.code, r.stdout.toString()], [0, "latelater"]);
});

test("035: an abort after `exit` ends with the exit code, and the wording of an abort is neutral", async () => {
  const child = fakeChild();
  const controller = new AbortController();
  const run = makeSpawnSsh((() => child) as never);
  const result = run(["x"], { signal: controller.signal });
  child.stdout.write("done");
  child.emit("exit", 0, null);
  controller.abort();
  const r = await result;
  assert.deepEqual([r.code, r.stdout.toString(), r.stderr], [0, "done", ""]);
  assert.equal(child.killed, false, "nothing to stop");

  const other = fakeChild();
  const own = new AbortController();
  const pending = makeSpawnSsh((() => other) as never)(["x"], { signal: own.signal });
  own.abort();
  const stopped = await pending;
  assert.equal(stopped.code, 255);
  assert.doesNotMatch(stopped.stderr, /time limit/);
  assert.ok(other.killed);
});
