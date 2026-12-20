import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_CONFIG, type Config } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { controlPath, ssh, type SshRunner } from "../src/ssh.ts";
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

test("035/D7: the socket path stays under the 104 bytes of a socket address, also in a long cache folder", () => {
  for (const base of ["/home/u/.cache/mpc-mate", `/home/${"x".repeat(120)}/.cache/mpc-mate`]) {
    const path = controlPath(base, "root@mpc-live-iii.local");
    assert.ok(Buffer.byteLength(path) + 17 <= 104, path);
  }
  assert.notEqual(controlPath("/a", "root@one"), controlPath("/a", "root@two"));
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
