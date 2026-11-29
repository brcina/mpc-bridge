import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { classify, discover, discoveryScript, shellQuote, transfer } from "../src/device.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { fail, fakeMpc, listingText, ok } from "./helpers.ts";

const host = "root@mpc.example";

test("003/design: failure classification from exit code and stderr", () => {
  assert.deepEqual(classify(ok(""), host), undefined);
  assert.deepEqual(classify(fail(255, "Host key verification failed."), host), { kind: "hostKey", host });
  assert.deepEqual(classify(fail(255, "root@x: Permission denied (publickey)."), host), { kind: "loginRefused", host });
  assert.deepEqual(classify(fail(255, "connect to host x port 22: Connection refused"), host), { kind: "connectionRefused", host });
  assert.deepEqual(classify(fail(255, "ssh: connect to host x port 22: Operation timed out"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(255, "Could not resolve hostname x"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(1, " cat: no such file\n"), host), { kind: "device", stderr: "cat: no such file" });
});

test("003/D6: discovery is one ssh call with BatchMode, timeout and the script on stdin", async () => {
  const mpc = fakeMpc(ok(listingText("/media/a/Projects/x.xpj", [["/media/a", "L"]], [{ path: "/media/a/Projects/x.xpj", mtime: 5 }])));
  const listing = await discover(mpc.run, { ...DEFAULT_CONFIG, host, connectTimeoutSeconds: 7, extraProjectDirs: ["/it's"] });
  assert.equal(listing.files.length, 1);
  assert.equal(mpc.calls.length, 1);
  assert.deepEqual(mpc.calls[0]!.args, ["-o", "BatchMode=yes", "-o", "ConnectTimeout=7", host, "sh", "-s"]);
  assert.match(mpc.calls[0]!.input!, /\/media\/\*\/Projects '\/nvme\/MPC Documents' '\/it'\\''s'/);
  assert.match(mpc.calls[0]!.input!, /\/data\/Settings\/MPC\/CurrentProject/);
});

test("003/D18: the discovery script skips sample folders and is valid sh", () => {
  const script = discoveryScript([]);
  assert.match(script, /-name Expansions/);
  assert.match(script, /ProjectData/);
  assert.doesNotMatch(script, /AutoSave/);
  execFileSync("sh", ["-n"], { input: script });
});

test("003/design: transfer quotes the path and returns the bytes", async () => {
  const path = "/media/a/Projects/Tom's [x] song.xpj";
  const mpc = fakeMpc(ok(""), { [path]: Buffer.from("bytes") });
  assert.equal((await transfer(mpc.run, { ...DEFAULT_CONFIG, host }, path)).toString(), "bytes");
  assert.equal(shellQuote(path), `'/media/a/Projects/Tom'\\''s [x] song.xpj'`);
  assert.equal(mpc.calls[0]!.args.at(-1), `cat ${shellQuote(path)}`);
});

test("003/design: ssh failures are thrown as typed FetchError", async () => {
  const mpc = fakeMpc(fail(255, "Host key verification failed."));
  await assert.rejects(discover(mpc.run, { ...DEFAULT_CONFIG, host }), (e: unknown) => {
    assert.ok(e instanceof FetchFailure);
    assert.deepEqual(e.error, { kind: "hostKey", host });
    return true;
  });
});
