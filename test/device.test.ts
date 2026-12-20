import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildProjects, driveInfo, parseListing } from "../src/projects.ts";
import {
  discover,
  discoveryScript,
  parseSampleHeaders,
  readSampleHeaders,
  sampleHeadersScript,
  transfer,
} from "../src/device.ts";
import { classify, shellQuote, type SshRunner } from "../src/ssh.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import { FetchFailure } from "../src/errors.ts";
import { fail, fakeMpc, listingText, ok, sampleStream, wavHeader } from "./helpers.ts";

const host = "root@mpc.example";

test("003/D16: failure classification from exit code and stderr", () => {
  assert.deepEqual(classify(ok(""), host), undefined);
  assert.deepEqual(classify(fail(255, "Host key verification failed."), host), { kind: "hostKey", host });
  const changed =
    "@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n" +
    "@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nHost key verification failed.";
  assert.deepEqual(classify(fail(255, changed), host), { kind: "hostKeyChanged", host }, "020/D4");
  assert.deepEqual(classify(fail(255, "root@x: Permission denied (publickey)."), host), { kind: "loginRefused", host });
  assert.deepEqual(classify(fail(255, "connect to host x port 22: Connection refused"), host), {
    kind: "connectionRefused",
    host,
  });
  assert.deepEqual(classify(fail(255, "ssh: connect to host x port 22: Operation timed out"), host), {
    kind: "offline",
    host,
  });
  assert.deepEqual(classify(fail(255, "Could not resolve hostname x"), host), { kind: "offline", host });
  assert.deepEqual(classify(fail(255, "ssh: connect to host x port 22: No route to host"), host), {
    kind: "offline",
    host,
  });
  assert.deepEqual(classify(fail(255, "Timeout, server x not responding."), host), { kind: "offline", host });
  // not a network problem: shown as it is, never the cache (D10)
  assert.deepEqual(classify(fail(255, "/home/u/.ssh/config line 3: Bad configuration option: foo\n"), host), {
    kind: "device",
    stderr: "/home/u/.ssh/config line 3: Bad configuration option: foo",
  });
  assert.deepEqual(classify(fail(1, " cat: no such file\n"), host), { kind: "device", stderr: "cat: no such file" });
});

test("003/D6: discovery is one ssh call with BatchMode, timeout and the script on stdin", async () => {
  const mpc = fakeMpc(
    ok(listingText("/media/a/Projects/x.xpj", [["/media/a", "L"]], [{ path: "/media/a/Projects/x.xpj", mtime: 5 }])),
  );
  const listing = await discover(mpc.run, {
    ...DEFAULT_CONFIG,
    host,
    connectTimeoutSeconds: 7,
    extraProjectDirs: ["/it's"],
  });
  assert.equal(listing.files.length, 1);
  assert.equal(mpc.calls.length, 1);
  assert.deepEqual(mpc.calls[0]!.args, [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=7",
    "-o",
    "ServerAliveInterval=3",
    "-o",
    "ServerAliveCountMax=2",
    host,
    "sh",
    "-s",
  ]);
  assert.match(mpc.calls[0]!.input!, /for d in '\/nvme\/MPC Documents' '\/it'\\''s'; do/);
  assert.match(mpc.calls[0]!.input!, /xpj "\$d\/Projects"/);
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
  writeFileSync(
    settings,
    `<?xml version="1.0"?>\n<PROPERTIES>\n  <VALUE name="lastProjectPath" val="${base}/media/disk-a/Projects/Tom&apos;s song.xpj"/>\n</PROPERTIES>\n`,
  );

  writeFileSync(join(base, "mounts"), `/dev/sdz1 ${base}/media/disk-a exfat rw 0 0\n`);
  const script = discoveryScript([], {
    media: join(base, "media"),
    nvme: join(base, "nvme"),
    currentProject: settings,
    mounts: join(base, "mounts"),
    byLabel: join(base, "by-label"),
  });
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
    assert.deepEqual(
      listing.mounts.map((m) => m.path),
      [join(base, "media/disk-a")],
    );
    assert.equal(buildProjects(listing).open?.name, "Tom's song");
    assert.ok(listing.files.every((f) => f.size === 1));
  } finally {
    chmodSync(join(base, "media/disk-a/Projects/locked"), 0o755);
  }
});

test("020/D7: the script lists only mount points and finds the label of a mount path with a space", () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-bridge-drives-"));
  for (const d of ["media/My SSD", "media/back\\slash", "media/stick", "media/not-mounted/Projects", "by-label", "dev"])
    mkdirSync(join(base, d), { recursive: true });
  writeFileSync(join(base, "dev/sdb1"), "");
  writeFileSync(join(base, "dev/sdc1"), "");
  writeFileSync(join(base, "dev/sdd1"), "");
  // a plain folder under /media is no drive: its projects are not listed either
  writeFileSync(join(base, "media/not-mounted/Projects/Stale.xpj"), "x");
  symlinkSync(join(base, "dev/sdd1"), join(base, "by-label/Back"));
  symlinkSync(join(base, "dev/sdb1"), join(base, "by-label/Black\\x20SSD"));
  // /proc/mounts writes a space in a path as \040
  writeFileSync(
    join(base, "mounts"),
    [
      `${base}/dev/sdb1 ${base.replace(/ /g, "\\040")}/media/My\\040SSD exfat rw 0 0`,
      `${base}/dev/sdc1 ${base.replace(/ /g, "\\040")}/media/stick vfat rw 0 0`,
      // a backslash is \134; awk -v would also read "\s" in the path as an escape
      `${base}/dev/sdd1 ${base.replace(/ /g, "\\040")}/media/back\\134slash exfat rw 0 0`,
      "",
    ].join("\n"),
  );
  const script = discoveryScript([], {
    media: join(base, "media"),
    nvme: join(base, "nvme"),
    currentProject: join(base, "none"),
    mounts: join(base, "mounts"),
    byLabel: join(base, "by-label"),
  });
  const listing = parseListing(execFileSync("sh", ["-s"], { input: script, encoding: "utf8" }));
  assert.deepEqual(listing.mounts, [
    { path: join(base, "media/My SSD"), label: "Black SSD" },
    { path: join(base, "media/back\\slash"), label: "Back" },
    { path: join(base, "media/stick"), label: "" },
  ]);
  assert.deepEqual(listing.files, []);
  // the only unlabelled drive is drive 1, whatever sorts before it
  assert.equal(driveInfo(join(base, "media/stick/Projects/a.xpj"), listing.mounts).label, "drive 1");
});

// ---- 017: WAV headers over SSH ----

test("017/D4: the header script quotes the folder and is valid sh", () => {
  const script = sampleHeadersScript("/media/a/Projects/Tom's [x]_[ProjectData]");
  assert.match(script, /^d='\/media\/a\/Projects\/Tom'\\''s \[x\]_\[ProjectData\]'\n/);
  execFileSync("sh", ["-n"], { input: script });
});

test("017/D4: the script run with local sh gives each header, shorter and longer than 4096 bytes", async () => {
  const dir = join(mkdtempSync(join(tmpdir(), "mpc-bridge-wav-")), "Tom's [x]_[ProjectData]");
  mkdirSync(dir);
  const small = wavHeader({ rate: 44100, frames: 7327 });
  const big = Buffer.concat([
    wavHeader({ rate: 48000, frames: 687761, extra: ["atem", "smpl", "meta"] }),
    Buffer.alloc(9000, 7),
  ]);
  writeFileSync(join(dir, "Kick one.wav"), small);
  writeFileSync(join(dir, "Keys $1.WAV"), big);
  writeFileSync(join(dir, "Garbage.wav"), Buffer.from("this is not a wav"));
  writeFileSync(join(dir, "notes.txt"), "ignored");
  const run: SshRunner = async (_args, { input }) => ({
    stdout: execFileSync("sh", ["-s"], { input }),
    stderr: "",
    code: 0,
  });
  const files = await readSampleHeaders(run, { ...DEFAULT_CONFIG, host }, dir);
  assert.deepEqual(files, {
    "Kick one.wav": { rate: 44100, frames: 7327 },
    "Keys $1.WAV": { rate: 48000, frames: 687761 },
    "Garbage.wav": "unreadable",
  });
});

test("021/D4: the script reads 16384 bytes, enough for a long atem chunk before the data chunk", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpc-bridge-wav21-"));
  const chopped = Buffer.concat([
    wavHeader({
      rate: 44100,
      frames: 377598,
      slices: [
        [2, 14569],
        [14569, 26246],
      ],
      atemPad: 11800,
    }),
    Buffer.alloc(20000, 7),
  ]);
  writeFileSync(join(dir, "Loop.WAV"), chopped);
  const run: SshRunner = async (_args, { input }) => ({
    stdout: execFileSync("sh", ["-s"], { input }),
    stderr: "",
    code: 0,
  });
  assert.match(sampleHeadersScript(dir), /bs=16384 count=1/);
  assert.deepEqual(await readSampleHeaders(run, { ...DEFAULT_CONFIG, host }, dir), {
    "Loop.WAV": {
      rate: 44100,
      frames: 377598,
      slices: [
        [2, 14569],
        [14569, 26246],
      ],
    },
  });
});

test("017/D4: no folder is undefined; the headers are read in one ssh call", async () => {
  const mpc = fakeMpc(ok(""), {}, ok("NODIR\n"));
  assert.equal(
    await readSampleHeaders(mpc.run, { ...DEFAULT_CONFIG, host }, "/media/a/Projects/x_[ProjectData]"),
    undefined,
  );
  assert.equal(mpc.calls.length, 1);
  assert.deepEqual(mpc.calls[0]!.args.slice(-2), ["sh", "-s"]);
});

test("017/D4: a stream is split by the announced lengths; a cut-off stream throws, a short last body is unreadable", () => {
  const a = wavHeader({ rate: 48000, frames: 10 });
  const b = wavHeader({ rate: 44100, frames: 20 });
  const stream = sampleStream([
    { name: "a.wav", bytes: a },
    { name: "b.wav", bytes: b },
  ]);
  assert.deepEqual(parseSampleHeaders(stream), {
    "a.wav": { rate: 48000, frames: 10 },
    "b.wav": { rate: 44100, frames: 20 },
  });
  // no END: cut off anywhere
  assert.throws(() => parseSampleHeaders(stream.subarray(0, stream.length - 4)));
  assert.throws(() => parseSampleHeaders(stream.subarray(0, stream.length - 9)));
  assert.throws(() => parseSampleHeaders(Buffer.alloc(0)));
  // a header line that does not parse
  assert.throws(() => parseSampleHeaders(Buffer.concat([Buffer.from("junk\n"), Buffer.from("END\n")])));
  // END present, last body short
  const shortLast = Buffer.concat([stream.subarray(0, stream.length - 4 - 5), Buffer.from("END\n")]);
  assert.deepEqual(parseSampleHeaders(shortLast), { "a.wav": { rate: 48000, frames: 10 }, "b.wav": "unreadable" });
  assert.deepEqual(parseSampleHeaders(Buffer.from("END\n")), {});
});

test("007: discovery reports the time of CurrentProject, the clock and the script", () => {
  const listing = parseListing("CURRENT\t\nSTATE\t100\t200\t1\tabc\n");
  assert.deepEqual([listing.currentMtime, listing.now, listing.script, listing.app], [100, 200, true, "abc"]);
  const empty = parseListing("CURRENT\t\nSTATE\t\t200\t0\n");
  assert.deepEqual([empty.currentMtime, empty.script], [0, false]);
});
