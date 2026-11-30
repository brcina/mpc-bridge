import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildProjects, parseListing } from "../src/projects.ts";
import { classify, discover, discoveryScript, shellQuote, transfer } from "../src/device.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { fail, fakeMpc, listingText, ok } from "./helpers.ts";

const host = "root@mpc.example";

test("003/D16: failure classification from exit code and stderr", () => {
  assert.deepEqual(classify(ok(""), host), undefined);
  assert.deepEqual(classify(fail(255, "Host key verification failed."), host), { kind: "hostKey", host });
  assert.deepEqual(classify(fail(255, "root@x: Permission denied (publickey)."), host), { kind: "loginRefused", host });
  assert.deepEqual(classify(fail(255, "connect to host x port 22: Connection refused"), host), { kind: "connectionRefused", host });
  assert.deepEqual(classify(fail(255, "ssh: connect to host x port 22: Operation timed out"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(255, "Could not resolve hostname x"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(255, "ssh: connect to host x port 22: No route to host"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(255, "Timeout, server x not responding."), host), { kind: "offline", host });
  // not a network problem: shown as it is, never the cache (D10)
  assert.deepEqual(classify(fail(255, "/home/u/.ssh/config line 3: Bad configuration option: foo\n"), host), {
    kind: "device", stderr: "/home/u/.ssh/config line 3: Bad configuration option: foo",
  });
  assert.deepEqual(classify(fail(1, " cat: no such file\n"), host), { kind: "device", stderr: "cat: no such file" });
});

test("003/D6: discovery is one ssh call with BatchMode, timeout and the script on stdin", async () => {
  const mpc = fakeMpc(ok(listingText("/media/a/Projects/x.xpj", [["/media/a", "L"]], [{ path: "/media/a/Projects/x.xpj", mtime: 5 }])));
  const listing = await discover(mpc.run, { ...DEFAULT_CONFIG, host, connectTimeoutSeconds: 7, extraProjectDirs: ["/it's"] });
  assert.equal(listing.files.length, 1);
  assert.equal(mpc.calls.length, 1);
  assert.deepEqual(mpc.calls[0]!.args, [
    "-o", "BatchMode=yes", "-o", "ConnectTimeout=7", "-o", "ServerAliveInterval=3", "-o", "ServerAliveCountMax=2", host, "sh", "-s",
  ]);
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

test("003/D6: transfer quotes the path and returns the bytes", async () => {
  const path = "/media/a/Projects/Tom's [x] song.xpj";
  const mpc = fakeMpc(ok(""), { [path]: Buffer.from("bytes") });
  assert.equal((await transfer(mpc.run, { ...DEFAULT_CONFIG, host }, path)).toString(), "bytes");
  assert.equal(shellQuote(path), `'/media/a/Projects/Tom'\\''s [x] song.xpj'`);
  assert.equal(mpc.calls[0]!.args.at(-1), `cat ${shellQuote(path)}`);
});

test("003/D10: ssh failures are thrown as typed FetchError", async () => {
  const mpc = fakeMpc(fail(255, "Host key verification failed."));
  await assert.rejects(discover(mpc.run, { ...DEFAULT_CONFIG, host }), (e: unknown) => {
    assert.ok(e instanceof FetchFailure);
    assert.deepEqual(e.error, { kind: "hostKey", host });
    return true;
  });
});

test("003/D6: the remote cat command copes with spaces, brackets and quotes (run with local sh)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpc-bridge-cat-"));
  const path = join(dir, "Tom's [x] song $HOME.xpj");
  writeFileSync(path, "payload");
  const run = async (args: string[]) => ({
    stdout: execFileSync("sh", ["-c", args.at(-1)!]),
    stderr: "",
    code: 0,
  });
  assert.equal((await transfer(run, { ...DEFAULT_CONFIG, host }, path)).toString(), "payload");
});

test("003/D18: the discovery script run with local sh lists the right files and exits 0", () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-bridge-disc-"));
  const put = (rel: string) => {
    const file = join(base, rel);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, "x");
  };
  put("media/disk-a/Projects/Berlin 35.xpj");
  put("media/disk-a/Projects/Berlin 35_[AutoSave]/Berlin 35.xpj");
  put("media/disk-a/Projects/Tom's song.xpj");
  put("media/disk-a/Projects/#1 candidates/Cand.xpj");
  put("media/disk-a/Projects/Berlin 35_[ProjectData]/inner.xpj");
  put("media/disk-a/Projects/Expansions/pack.xpj");
  put("media/disk-a/Projects/readme.txt");
  put("media/disk-a/Other/not-searched.xpj");
  put("nvme/MPC Documents/Projects/Internal.xpj");
  mkdirSync(join(base, "media/disk-a/Projects/locked"));
  put("media/disk-a/Projects/locked/hidden.xpj"); // unreadable unless the tests run as root (then it is listed)
  chmodSync(join(base, "media/disk-a/Projects/locked"), 0o000);
  mkdirSync(join(base, "settings"));
  const settings = join(base, "settings/CurrentProject");
  writeFileSync(settings, `<?xml version="1.0"?>\n<PROPERTIES>\n  <VALUE name="lastProjectPath" val="${base}/media/disk-a/Projects/Tom&apos;s song.xpj"/>\n</PROPERTIES>\n`);

  const script = discoveryScript([], { media: join(base, "media"), nvme: join(base, "nvme"), currentProject: settings });
  try {
    const out = execFileSync("sh", ["-s"], { input: script, encoding: "utf8" });
    const listing = parseListing(out);
    const names = listing.files
      .map((f) => f.path.slice(base.length + 1))
      .filter((n) => !n.endsWith("/hidden.xpj"))
      .sort();
    assert.deepEqual(names, [
      "media/disk-a/Projects/#1 candidates/Cand.xpj",
      "media/disk-a/Projects/Berlin 35.xpj",
      "media/disk-a/Projects/Berlin 35_[AutoSave]/Berlin 35.xpj",
      "media/disk-a/Projects/Tom's song.xpj",
      "nvme/MPC Documents/Projects/Internal.xpj",
    ]);
    assert.equal(listing.current, `${base}/media/disk-a/Projects/Tom's song.xpj`);
    assert.deepEqual(listing.mounts.map((m) => m.path), [join(base, "media/disk-a")]);
    assert.equal(buildProjects(listing).open?.name, "Tom's song");
    assert.ok(listing.files.every((f) => f.size === 1));
  } finally {
    chmodSync(join(base, "media/disk-a/Projects/locked"), 0o755);
  }
});
