import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cachedSampleFiles, loadSampleFiles, localSampleFiles, wantedFiles, type SampleCache } from "../src/samples.ts";
import type { ResolvedSource } from "../src/source.ts";
import { fail, fakeMpc, makeKit, makePad, ok, sampleStream, tempEnv, wavHeader, noMidi } from "./helpers.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "mpc-mate-samples-"));

test("017/D4: local files: found, missing, unreadable, other case of the name", () => {
  const base = tmp();
  const dir = join(base, "Song_[ProjectData]");
  mkdirSync(dir);
  writeFileSync(join(dir, "Kick.wav"), wavHeader({ rate: 44100, frames: 7327 }));
  writeFileSync(join(dir, "Loop.WAV"), wavHeader({ rate: 48000, frames: 687761, extra: ["atem", "meta"] }));
  writeFileSync(join(dir, "Broken.wav"), "not a wav");
  const files = localSampleFiles(join(base, "Song.xpj"), "Song", ["Kick.wav", " loop.wav ", "Broken.wav", "Gone.wav"]);
  assert.deepEqual(files.get("Kick.wav"), { rate: 44100, frames: 7327 });
  assert.deepEqual(files.get("loop.wav"), { rate: 48000, frames: 687761 });
  assert.deepEqual(files.get("Loop.WAV"), { rate: 48000, frames: 687761 });
  assert.equal(files.get("Broken.wav"), "unreadable");
  assert.equal(files.get("Gone.wav"), "missing");
  assert.equal(files.get("never asked.wav"), "missing");
  assert.equal(files.unavailable, undefined);
});

test("017/D4: no sample folder next to the file says so", () => {
  const files = localSampleFiles(join(tmp(), "Berlin-34.xpj"), "Berlin-34", ["a.wav"]);
  assert.equal(files.unavailable, 'Sample lengths unknown: no folder "Berlin-34_[ProjectData]" next to the file.');
  assert.equal(files.get("a.wav"), "missing");
});

test("017/D4: a header is read once until the file changes (path, size, mtime)", () => {
  const base = tmp();
  const dir = join(base, "S_[ProjectData]");
  mkdirSync(dir);
  const file = join(dir, "a.wav");
  const first = wavHeader({ rate: 44100, frames: 10 });
  writeFileSync(file, first);
  const t = new Date(1_700_000_000_000);
  utimesSync(file, t, t);
  const get = () => localSampleFiles(join(base, "S.xpj"), "S", ["a.wav"]).get("a.wav");
  assert.deepEqual(get(), { rate: 44100, frames: 10 });
  // same size and mtime, other content: the kept result is used (so the file was not read again)
  writeFileSync(file, wavHeader({ rate: 48000, frames: 10 }));
  utimesSync(file, t, t);
  assert.deepEqual(get(), { rate: 44100, frames: 10 });
  // another mtime: read again
  utimesSync(file, new Date(t.getTime() + 5000), new Date(t.getTime() + 5000));
  assert.deepEqual(get(), { rate: 48000, frames: 10 });
});

test("017: wantedFiles lists each layer file once", () => {
  const kit = makeKit([makePad(0, 36, ["A"]), makePad(1, 37, ["A", "B"])]);
  assert.deepEqual(wantedFiles({ tracks: [kit] }).sort(), ["A.wav", "B.wav"]);
});

test("017/D4: cache lookup is exact first, then ignoring case; reason is kept", () => {
  const cache: SampleCache = {
    xpj: { mtime: 1, size: 2 },
    files: { "Kick.wav": { rate: 44100 }, "Bad.wav": "unreadable" },
  };
  const files = cachedSampleFiles(cache);
  assert.deepEqual(files.get("kick.WAV"), { rate: 44100 });
  assert.equal(files.get("Bad.wav"), "unreadable");
  assert.equal(files.get("none.wav"), "missing");
  assert.equal(cachedSampleFiles(undefined, "why").unavailable, "why");
});

const song = "/media/disk-a/Projects/Song.xpj";
function deviceSource(env: ReturnType<typeof tempEnv>, xpj = { mtime: 100, size: 5000 }): ResolvedSource {
  const base = tmp();
  return {
    path: join(base, "Song.xpj"),
    name: "Song",
    label: "Song.xpj",
    line: "Source: MPC",
    samples: {
      kind: "device",
      cacheFile: join(base, "Song.xpj.samples.json"),
      dir: "/media/disk-a/Projects/Song_[ProjectData]",
      xpj,
    },
  };
}
const project = { tracks: [makeKit([makePad(0, 36, ["Kick"])])] };
const stream = sampleStream([{ name: "Kick.wav", bytes: wavHeader({ rate: 48000, frames: 100 }) }]);
const deps = (run: ReturnType<typeof fakeMpc>["run"], env = tempEnv()) => ({
  run,
  midi: noMidi,
  now: () => new Date(),
  env,
});

test("017/D4: on the MPC the headers are read once per project file, then served from the cache file", async () => {
  const mpc = fakeMpc(ok(""), {}, ok(stream));
  const source = deviceSource(tempEnv());
  const first = await loadSampleFiles(source, deps(mpc.run), project);
  assert.deepEqual(first.get("Kick.wav"), { rate: 48000, frames: 100 });
  assert.equal(mpc.calls.length, 1);
  assert.match(mpc.calls[0]!.input!, /Song_\\\[ProjectData\\\]|Song_\[ProjectData\]/);
  const again = await loadSampleFiles(source, deps(mpc.run), project);
  assert.deepEqual(again.get("Kick.wav"), { rate: 48000, frames: 100 });
  assert.equal(mpc.calls.length, 1);
  // the project file changed (saved on the MPC): read again
  if (source.samples.kind !== "device") throw new Error("device source expected");
  const saved: ResolvedSource = { ...source, samples: { ...source.samples, xpj: { mtime: 200, size: 5000 } } };
  await loadSampleFiles(saved, deps(mpc.run), project);
  assert.equal(mpc.calls.length, 2);
});

test("021/D5: a cache written before 021 (no version) is read again once", async () => {
  const source = deviceSource(tempEnv());
  if (source.samples.kind !== "device") throw new Error("device source expected");
  mkdirSync(dirname(source.samples.cacheFile), { recursive: true });
  const old = { xpj: source.samples.xpj, files: { "Kick.wav": { rate: 48000, frames: 1 } } };
  writeFileSync(source.samples.cacheFile, JSON.stringify(old));
  const mpc = fakeMpc(ok(""), {}, ok(stream));
  assert.deepEqual((await loadSampleFiles(source, deps(mpc.run), project)).get("Kick.wav"), {
    rate: 48000,
    frames: 100,
  });
  assert.equal(mpc.calls.length, 1);
  await loadSampleFiles(source, deps(mpc.run), project);
  assert.equal(mpc.calls.length, 1);
});

test("017/D4: a failed read gives the reason, writes no cache and is tried again", async () => {
  const bad = fakeMpc(ok(""), {}, fail(255, "ssh: connect to host x port 22: Connection timed out"));
  const source = deviceSource(tempEnv());
  const files = await loadSampleFiles(source, deps(bad.run), project);
  assert.equal(files.unavailable, "Sample lengths unknown: the sample files could not be read from the MPC.");
  assert.equal(files.get("Kick.wav"), "missing");
  if (source.samples.kind !== "device") throw new Error("device source expected");
  assert.equal(existsSync(source.samples.cacheFile), false);
  const good = fakeMpc(ok(""), {}, ok(stream));
  assert.deepEqual((await loadSampleFiles(source, deps(good.run), project)).get("Kick.wav"), {
    rate: 48000,
    frames: 100,
  });
  assert.equal(good.calls.length, 1);
});

test("017/D4: no folder on the MPC is said and remembered", async () => {
  const mpc = fakeMpc(ok(""), {}, ok("NODIR\n"));
  const source = deviceSource(tempEnv());
  const text = 'Sample lengths unknown: no folder "Song_[ProjectData]" on the MPC.';
  assert.equal((await loadSampleFiles(source, deps(mpc.run), project)).unavailable, text);
  assert.equal((await loadSampleFiles(source, deps(mpc.run), project)).unavailable, text);
  assert.equal(mpc.calls.length, 1);
});

test("017/D4: a damaged cache file is read again; a local source reads no SSH", async () => {
  const mpc = fakeMpc(ok(""), {}, ok(stream));
  const source = deviceSource(tempEnv());
  if (source.samples.kind !== "device") throw new Error("device source expected");
  writeFileSync(source.samples.cacheFile, "{ not json");
  assert.deepEqual((await loadSampleFiles(source, deps(mpc.run), project)).get("Kick.wav"), {
    rate: 48000,
    frames: 100,
  });
  assert.equal(JSON.parse(readFileSync(source.samples.cacheFile, "utf8")).xpj.mtime, 100);
  const calls = mpc.calls.length;
  const local: ResolvedSource = { ...source, samples: { kind: "local", xpjPath: join(tmp(), "Song.xpj") } };
  assert.match(
    (await loadSampleFiles(local, deps(mpc.run), project)).unavailable!,
    /^Sample lengths unknown: no folder "Song_\[ProjectData\]" next to the file\.$/,
  );
  assert.equal(mpc.calls.length, calls);
});
