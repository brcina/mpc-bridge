import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatAge, formatTime, listProjects, resolveSource, type Deps } from "../src/source.ts";
import { cacheDir } from "../src/config.ts";
import { FetchFailure, type FetchError } from "../src/errors.ts";
import { fail, fakeMpc, listingText, local, makeXpj, noMidi, ok, tempEnv } from "./helpers.ts";

const A = "/media/disk-a/Projects";
const B = "/media/disk-b/Projects";
const mounts: [string, string][] = [
  ["/media/disk-a", ""],
  ["/media/disk-b", ""],
];
const now = new Date(2026, 10, 30, 14, 8);
const xpj = makeXpj();

function setup(
  current: string,
  files: { path: string; mtime: number }[],
  extra: Record<string, string> = {},
  config: object | null = { readOnly: true },
) {
  // the listed size is the real one, as on the MPC, so the transfer check (D8) sees an unchanged file
  const listed = files.map((f) => ({ size: xpj.length, ...f }));
  const mpc = fakeMpc(ok(listingText(current, mounts, listed)), Object.fromEntries(files.map((f) => [f.path, xpj])));
  const deps: Deps = { run: mpc.run, midi: noMidi, now: () => now, env: tempEnv(extra, config) };
  return { mpc, deps };
}

const errorOf = async (p: Promise<unknown>): Promise<FetchError> => {
  try {
    await p;
  } catch (err) {
    assert.ok(err instanceof FetchFailure);
    return err.error;
  }
  assert.fail("expected a FetchFailure");
};

const saved = { path: `${A}/Berlin-35.xpj`, mtime: local(2026, 11, 28, 11, 21) };
const auto = { path: `${A}/Berlin-35_[AutoSave]/Berlin-35.xpj`, mtime: local(2026, 11, 30, 14, 2) };

test("003/D12: ages are rounded down, future times are just now", () => {
  const t = (ms: number) => formatAge(new Date(now.getTime() - ms), now);
  assert.equal(t(30_000), "just now");
  assert.equal(t(-5 * 60_000), "just now");
  assert.equal(t(59 * 60_000 + 59_000), "59 min ago");
  assert.equal(t(60 * 60_000), "1 h ago");
  assert.equal(t(23 * 3_600_000 + 59 * 60_000), "23 h ago");
  assert.equal(t(24 * 3_600_000), "1 day ago");
  assert.equal(t(47 * 3_600_000), "1 day ago");
  assert.equal(t(48 * 3_600_000), "2 days ago");
});

test("003/D12: times are HH:MM today, else date and time", () => {
  assert.equal(formatTime(new Date(2026, 10, 30, 9, 5), now), "09:05");
  assert.equal(formatTime(new Date(2026, 10, 29, 9, 5), now), "2026-11-29 09:05");
});

test("003/D11: source line says AutoSave of HH:MM (age) when AutoSave is newer", async () => {
  const { deps } = setup(saved.path, [saved, auto]);
  const s = await resolveSource(undefined, deps, "song");
  assert.equal(
    s.line,
    "READ-ONLY MODE: unsaved changes are not visible and no clips can be written\nSource: MPC · Berlin-35 · AutoSave of 14:02 (6 min ago) · drive 1",
  );
});

test("003/D11: source line says newer than AutoSave when the saved file wins", async () => {
  const { deps } = setup(saved.path, [saved, { ...auto, mtime: local(2026, 11, 28, 10, 0) }]);
  const s = await resolveSource("berlin-35", deps, "song");
  assert.equal(
    s.line,
    "READ-ONLY MODE: unsaved changes are not visible and no clips can be written\nSource: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1 · newer than AutoSave",
  );
});

test("003/D11: a saved file without AutoSave has no suffix", async () => {
  const { deps } = setup("", [saved]);
  assert.equal(
    (await resolveSource("berlin-35", deps, "song")).line,
    "Source: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1",
  );
});

test("003/D3, 007/D14: in read-only mode a project without a path is an error, not a guess", async () => {
  const { deps } = setup("", [saved]);
  assert.deepEqual(await errorOf(resolveSource(undefined, deps, "song")), {
    kind: "noCurrentProject",
  });
});

test("003/D2: open project not on the drives", async () => {
  const { deps } = setup("/media/gone/Projects/Old.xpj", [saved]);
  assert.deepEqual(await errorOf(resolveSource(undefined, deps, "song")), { kind: "openNotFound", name: "Old" });
});

test("003/D14: an unknown name is not found, with similar names suggested", async () => {
  const { deps } = setup("", [saved, { path: `${A}/Berlin-34.xpj`, mtime: 5 }]);
  assert.deepEqual(await errorOf(resolveSource("x", deps, "song")), { kind: "notFound", name: "x", similar: [] });
  assert.deepEqual(await errorOf(resolveSource("berlin", deps, "song")), {
    kind: "notFound",
    name: "berlin",
    similar: ["Berlin-34", "Berlin-35"],
  });
});

test("003/D8: one local copy; unchanged size and mtime skip the transfer, a change transfers again", async () => {
  const { mpc, deps } = setup(saved.path, [saved]);
  const a = await resolveSource(undefined, deps, "fetch");
  const b = await resolveSource(undefined, deps, "fetch");
  assert.equal(a.path, b.path);
  assert.match(a.path, /\/drive-[0-9a-f]{8}\/Berlin-35\.xpj$/);
  assert.equal(Math.floor(statSync(a.path).mtimeMs / 1000), saved.mtime);
  const transfers = () => mpc.calls.filter((c) => !c.args.includes("sh")).length;
  assert.equal(transfers(), 1);
  const changed = setup(saved.path, [{ ...saved, mtime: saved.mtime + 60 }]);
  await resolveSource(undefined, { ...changed.deps, env: deps.env }, "fetch");
  assert.equal(changed.mpc.calls.filter((c) => !c.args.includes("sh")).length, 1);
});

test("003/D1: only discovery and cat run on the MPC", async () => {
  const { mpc, deps } = setup(saved.path, [saved]);
  await resolveSource(undefined, deps, "fetch");
  for (const c of mpc.calls) assert.ok(c.args.includes("sh") || /^cat '/.test(c.args.at(-1)!));
});

test("003/D9: a local file makes no SSH call and needs no config", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-file-"));
  const file = join(dir, "Local.xpj");
  writeFileSync(file, xpj);
  utimesSync(file, now, new Date(2026, 10, 28, 11, 21));
  const { mpc, deps } = setup("", [], { XDG_CONFIG_HOME: dir }, null);
  writeFileSync(join(dir, "mpc-mate"), "not a folder");
  const s = await resolveSource(file, deps, "song");
  assert.equal(s.line, `Source: file · ${file} · modified 2026-11-28 11:21 (2 days ago)`);
  assert.equal(s.name, "Local");
  assert.equal(mpc.calls.length, 0);
});

test("003/D9: a missing .xpj file is fileNotFound, a name is a project", async () => {
  const { mpc, deps } = setup("", [saved]);
  assert.deepEqual(await errorOf(resolveSource("/nope/Gone.xpj", deps, "song")), {
    kind: "fileNotFound",
    path: "/nope/Gone.xpj",
  });
  assert.equal(mpc.calls.length, 0);
});

test("003/D10: MPC off is offline, also with a name or a local copy from before", async () => {
  const { deps } = setup(saved.path, [saved]);
  await resolveSource(undefined, deps, "fetch");
  const offline = { ...deps, run: fakeMpc(fail(255, "Operation timed out")).run };
  assert.equal((await errorOf(resolveSource(undefined, offline, "song"))).kind, "offline");
  assert.equal((await errorOf(resolveSource("berlin-35", offline, "song"))).kind, "offline");
  assert.equal((await errorOf(resolveSource("berlin-35", offline, "fetch"))).kind, "offline");
});

test("003/D16: an unknown host key is reported as such", async () => {
  const { deps } = setup(saved.path, [saved]);
  await resolveSource(undefined, deps, "fetch");
  const strange = { ...deps, run: fakeMpc(fail(255, "Host key verification failed.")).run };
  assert.equal((await errorOf(resolveSource("berlin-35", strange, "song"))).kind, "hostKey");
});

test("003/D7: an invalid transferred file is reported and not saved", async () => {
  const mpc = fakeMpc(ok(listingText(saved.path, mounts, [saved])), { [saved.path]: Buffer.from("junk") });
  const deps: Deps = { run: mpc.run, midi: noMidi, now: () => now, env: tempEnv() };
  const e = await errorOf(resolveSource(undefined, deps, "fetch"));
  assert.equal(e.kind, "invalidFile");
  const files = existsSync(cacheDir(deps.env)) ? readdirSync(cacheDir(deps.env), { recursive: true }) : [];
  assert.deepEqual(
    files.filter((f) => String(f).endsWith(".xpj")),
    [],
  );
});

test("003/D15: listProjects returns structured data, the open project and no mount paths", async () => {
  const { deps } = setup(saved.path, [saved, auto, { path: `${B}/Berlin-35.xpj`, mtime: local(2026, 10, 2, 19, 40) }], {
    MPC_HOST: "root@mpc.example",
  });
  const list = await listProjects(deps);
  assert.equal(list.host, "root@mpc.example");
  assert.equal(list.open?.name, "Berlin-35");
  assert.equal(list.open?.drive, "drive 1");
  assert.deepEqual(
    list.projects.map((p) => p.drive),
    ["drive 1", "drive 2"],
  );
  assert.ok(list.projects.every((p) => /^drive-[0-9a-f]{8}$/.test(p.driveKey)));
});

test("003/D10: listProjects throws offline", async () => {
  const { deps } = setup(saved.path, [saved]);
  const offline = { ...deps, run: fakeMpc(fail(255, "Operation timed out")).run };
  assert.equal((await errorOf(listProjects(offline))).kind, "offline");
});

test("003/D17: the cache key of an unlabelled drive does not depend on the position or show the mount path", async () => {
  const both = setup(saved.path, [saved, { path: `${B}/Berlin-35.xpj`, mtime: 5 }]);
  const keyB = (await listProjects(both.deps)).projects.find((p) => p.drive === "drive 2")!.driveKey;
  const only = fakeMpc(ok(listingText("", [["/media/disk-b", ""]], [{ path: `${B}/Berlin-35.xpj`, mtime: 5 }])));
  const alone = (await listProjects({ ...both.deps, run: only.run })).projects[0]!;
  assert.equal(alone.drive, "drive 1");
  assert.equal(alone.driveKey, keyB);
  assert.ok(!keyB.includes("disk-b"));
});

test("003/D11: on a tie the saved file wins without the newer-than note", async () => {
  const { deps } = setup("", [saved, { ...auto, mtime: saved.mtime }]);
  assert.equal(
    (await resolveSource("berlin-35", deps, "song")).line,
    "Source: MPC · Berlin-35 · saved 2026-11-28 11:21 (2 days ago) · drive 1",
  );
});

test("017/D4: the source says where the sample files are: on the MPC next to the .xpj, also for an AutoSave", async () => {
  const older = { ...auto, mtime: local(2026, 11, 28, 10, 0) };
  const viaSaved = await resolveSource("berlin-35", setup(saved.path, [saved, older]).deps, "song");
  assert.deepEqual(viaSaved.samples, {
    kind: "device",
    cacheFile: `${viaSaved.path}.samples.json`,
    dir: `${A}/Berlin-35_[ProjectData]`,
    xpj: { mtime: saved.mtime, size: xpj.length },
  });
  // an AutoSave folder has its own sample folder next to its .xpj
  const viaAuto = await resolveSource("berlin-35", setup(saved.path, [saved, auto]).deps, "song");
  assert.equal(
    viaAuto.samples.kind === "device" && viaAuto.samples.dir,
    `${A}/Berlin-35_[AutoSave]/Berlin-35_[ProjectData]`,
  );
});

test("017/D4: a local file's samples are looked up next to it", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-file-"));
  const file = join(dir, "Local.xpj");
  writeFileSync(file, xpj);
  const { deps } = setup("", []);
  assert.deepEqual((await resolveSource(file, deps, "song")).samples, { kind: "local", xpjPath: file });
});

test("007/D3: in the default mode another project is read from its file, with no call to the script and no notice", async () => {
  const other = { path: `${A}/Berlin-34.xpj`, mtime: local(2026, 11, 27, 9, 0) };
  const { mpc, deps } = setup(saved.path, [saved, other], {}, null);
  const s = await resolveSource("berlin-34", deps, "song");
  assert.equal(s.line, "Source: MPC · Berlin-34 · saved 2026-11-27 09:00 (3 days ago) · drive 1");
  assert.equal(
    mpc.calls.some((c) => c.input?.startsWith("# mpc-mate channel")),
    false,
  );
  // the open project in the same mode gives no content without the script
  await assert.rejects(resolveSource(undefined, deps, "song"), (e: unknown) => e instanceof FetchFailure);
});

test("035: the overview of the open project names a missing cable before the first SSH call, so a cold connection costs nothing", async () => {
  const { mpc, deps } = setup("", [], {}, null);
  const started = Date.now();
  assert.deepEqual(await errorOf(resolveSource(undefined, { ...deps, cable: () => false }, "fetch", { state: true })), {
    kind: "noCable",
  });
  assert.deepEqual(mpc.calls, [], "no SSH call");
  assert.ok(Date.now() - started < 1000);
  // a named project that is not the open one needs no cable; read-only mode needs none either
  const named = setup(`${A}/Berlin-35.xpj`, [saved], {}, null);
  await resolveSource("Berlin-35", { ...named.deps, cable: () => false }, "fetch").catch(() => {});
  assert.ok(named.mpc.calls.length > 0, "a named project goes to the MPC");
  const readOnly = setup(`${A}/Berlin-35.xpj`, [saved]);
  await resolveSource(undefined, { ...readOnly.deps, cable: () => false }, "fetch");
  assert.ok(readOnly.mpc.calls.length > 0);
});
