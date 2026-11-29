import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runCli } from "../src/cli.ts";
import { configFile } from "../src/config.ts";
import type { SshRunner } from "../src/device.ts";
import { fail, fakeMpc, listingText, local, makeXpj, ok, tempEnv } from "./helpers.ts";

const A = "/media/disk-a/Projects";
const mounts: [string, string][] = [["/media/disk-a", ""]];
const now = new Date(2026, 10, 30, 14, 8);
const b35 = { path: `${A}/Berlin-35.xpj`, mtime: local(2026, 11, 28, 11, 21) };
const b34 = { path: `${A}/Berlin-34.xpj`, mtime: local(2026, 11, 28, 17, 39) };
const project = makeXpj();

async function cli(args: string[], run: SshRunner, env = tempEnv()) {
  let stdout = "";
  let stderr = "";
  const code = await runCli(args, { run, now: () => now, env }, { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s) });
  return { code, stdout, stderr, env };
}

const online = (current: string, files = [b35, b34]) =>
  fakeMpc(ok(listingText(current, mounts, files)), Object.fromEntries(files.map((f) => [f.path, project])));
const offline = () => fakeMpc(fail(255, "ssh: connect to host x port 22: Operation timed out"));

test("003/D9: overview of the current project starts with the source line", async () => {
  const r = await cli(["overview"], online(b35.path).run);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Source: MPC · Berlin-35 · saved 2026-11-28 11:21 \(2 days ago\) · drive 1\n/);
  assert.match(r.stdout, /Berlin-35/);
});

test("003/D9: fetch prints only the path on stdout and the source line on stderr", async () => {
  const r = await cli(["fetch"], online(b35.path).run);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim().split("\n").length, 1);
  assert.match(r.stdout, /projects\/drive-[0-9a-f]{8}\/Berlin-35\/\d{8}T\d{6}Z_saved\.xpj\n$/);
  assert.match(r.stderr, /^Source: MPC · Berlin-35 · /);
  const again = await cli(["overview", r.stdout.trim()], offline().run, r.env);
  assert.equal(again.code, 0);
  assert.match(again.stdout, /^Source: file · /);
  assert.match(again.stdout, /\nProject Berlin-35 · /);
});

test("003/D9: material takes the scene alone (current project) or source then scene", async () => {
  const one = await cli(["material", "1"], online(b35.path).run);
  assert.equal(one.code, 1);
  assert.match(one.stderr, /Scene "1" not found/);
  assert.match(one.stderr, /none/);
  const two = await cli(["material", "berlin-34", "1"], online("").run);
  assert.equal(two.code, 1);
  assert.match(two.stderr, /Scene "1" not found/);
  const none = await cli(["material"], online("").run);
  assert.equal(none.code, 2);
});

test("003/D9: usage errors exit 2, a local file makes no SSH call", async () => {
  const mpc = online(b35.path);
  assert.equal((await cli(["overview", "a", "b"], mpc.run)).code, 2);
  assert.equal((await cli(["list", "a"], mpc.run)).code, 2);
  assert.equal((await cli(["fetch", "a", "b"], mpc.run)).code, 2);
  assert.equal((await cli(["frobnicate"], mpc.run)).code, 2);
  assert.equal((await cli(["overview", "--nope"], mpc.run)).code, 2);
  assert.equal((await cli([], mpc.run)).code, 2);
  assert.equal(mpc.calls.length, 0);
  const dir = tempEnv();
  const local = join(dir.XDG_CACHE_HOME!, "Local.xpj");
  mkdirSync(dir.XDG_CACHE_HOME!, { recursive: true });
  writeFileSync(local, project);
  const r = await cli(["overview", local], mpc.run, dir);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Source: file · /);
  assert.equal(mpc.calls.length, 0);
});

test("003/D3: no open project", async () => {
  const r = await cli(["overview"], online("").run);
  assert.equal(r.code, 1);
  assert.equal(r.stdout, "");
  assert.equal(
    r.stderr,
    "No open project detected (new and not saved yet?).\nName a project: mpc-bridge overview <name> · all projects: mpc-bridge list\n",
  );
});

test("003/D2: open project not found on the drives", async () => {
  const r = await cli(["overview"], online("/media/gone/Projects/Old.xpj").run);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'Open project "Old" not found on the drives (drive removed?).\n');
});

test("003/D14: not found, with similar names suggested", async () => {
  const mpc = online("");
  assert.equal((await cli(["overview", "x"], mpc.run)).stderr, 'Project "x" not found. mpc-bridge list shows all projects.\n');
  const partial = await cli(["overview", "berlin"], mpc.run);
  assert.equal(partial.code, 1);
  assert.equal(partial.stderr, 'Project "berlin" not found. Similar: Berlin-34, Berlin-35\n');
});

test("003/D14: at most five similar names, the rest cut off", async () => {
  const files = [1, 2, 3, 4, 5, 6].map((n) => ({ ...b35, path: b35.path.replace("Berlin-35", `Berlin-${n}`) }));
  const r = await cli(["overview", "berlin"], online("", files).run);
  assert.equal(r.stderr, 'Project "berlin" not found. Similar: Berlin-1, Berlin-2, Berlin-3, Berlin-4, Berlin-5 …\n');
});

test("003/D9: a missing file", async () => {
  const r = await cli(["overview", "/nope/x.xpj"], online("").run);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, "File not found: /nope/x.xpj\n");
});

test("003/D10: offline without a name shows no song, lists the cache, exit 3", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  await cli(["fetch", "berlin-34"], online(b35.path).run, first.env);
  const r = await cli(["overview"], offline().run, first.env);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, "");
  assert.equal(
    r.stderr,
    [
      "Offline: mpc-live-iii.local not reachable, no current project.",
      "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?",
      "Cached: Berlin-34 (1 day ago), Berlin-35 (2 days ago) · mpc-bridge overview <name>",
      "",
    ].join("\n"),
  );
});

test("003/D10: offline with a name serves the cache, exit 0", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  const r = await cli(["overview", "berlin-35"], offline().run, first.env);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Source: cache \(offline\) · Berlin-35 · state of 2026-11-28 11:21 \(2 days ago\)\n/);
});

test("003/D10: offline with an uncached name, and fetch offline, exit 3 with the Wi-Fi hint", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  const expected = [
    "Offline: mpc-live-iii.local not reachable.",
    "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?",
    "",
  ].join("\n");
  const cases: [string[], string][] = [
    [["overview", "zzz"], `${expected}"zzz" is not cached.\n`],
    [["fetch", "berlin-35"], expected],
    [["fetch"], expected],
  ];
  for (const [args, stderr] of cases) {
    const r = await cli(args, offline().run, first.env);
    assert.equal(r.code, 3, args.join(" "));
    assert.equal(r.stdout, "");
    assert.equal(r.stderr, stderr);
  }
});

test("003/D15: list marks the open project", async () => {
  const r = await cli(["list"], online(b35.path).run);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Projects on mpc-live-iii\.local \(open: Berlin-35\)\n/);
  assert.match(r.stdout, /▶ Berlin-35/);
  assert.doesNotMatch(r.stdout, /▶ Berlin-34/);
});

test("003/D15: list columns, same time rule as the source line, drives not paths", async () => {
  const auto = { path: `${A}/Berlin-35_[AutoSave]/Berlin-35.xpj`, mtime: local(2026, 11, 30, 14, 2) };
  const other = { path: "/media/disk-b/Projects/Berlin-35.xpj", mtime: local(2026, 10, 2, 19, 40) };
  const files = [b35, auto, other];
  const mpc = fakeMpc(ok(listingText(b35.path, [["/media/disk-a", ""], ["/media/disk-b", ""]], files)));
  const r = await cli(["list"], mpc.run, tempEnv({ MPC_HOST: "root@mpc.example" }));
  assert.equal(r.code, 0);
  assert.equal(
    r.stdout,
    [
      "Projects on mpc.example (open: Berlin-35)",
      "  ▶ Berlin-35            saved 2026-11-28 11:21 · AutoSave 14:02  drive 1",
      "    Berlin-35            saved 2026-10-02 19:40                   drive 2",
      "",
    ].join("\n"),
  );
  assert.ok(!r.stdout.includes("/media"));
});

test("003/D2: the list header says when the open project was not found", async () => {
  const r = await cli(["list"], online("/media/gone/Projects/Old.xpj").run);
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Projects on mpc-live-iii\.local \(open: Old, not found on the drives\)\n/);
  assert.doesNotMatch(r.stdout, /▶/);
});

test("003/D10: list offline without cache says so, exit 3", async () => {
  const r = await cli(["list"], offline().run);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, "Offline: mpc-live-iii.local not reachable. No cached states.\n");
});

test("003/D10: list offline shows the cached states with age", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  const r = await cli(["list"], offline().run, first.env);
  assert.equal(
    r.stdout,
    "Offline: mpc-live-iii.local not reachable. Cached states:\n    Berlin-35            state of 2026-11-28 11:21 (2 days ago)  drive 1\n",
  );
});

test("003/D10, D14: offline, a name that is not cached is not guessed from similar cached ones", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  await cli(["fetch", "berlin-34"], online(b35.path).run, first.env);
  const r = await cli(["overview", "berlin"], offline().run, first.env);
  assert.equal(r.code, 3);
  assert.match(r.stderr, /^Offline: .* not reachable\.\n.*Wi-Fi.*\n"berlin" is not cached\. Similar: Berlin-34, Berlin-35\n$/);
  const none = await cli(["overview", "zzz"], offline().run, first.env);
  assert.match(none.stderr, /\n"zzz" is not cached\.\n$/);
});

test("003/D9: -h and --help print the usage, exit 0", async () => {
  for (const flag of ["-h", "--help"]) {
    const r = await cli([flag], online("").run);
    assert.equal(r.code, 0);
    assert.match(r.stdout, /^Usage:/);
  }
});

test("003/D9: the fetch argument is a project name, even if it ends in .xpj", async () => {
  const r = await cli(["fetch", "Berlin-35.xpj"], online("").run);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'Project "Berlin-35.xpj" not found. mpc-bridge list shows all projects.\n');
});

test("003/D16: SSH failure messages and exit codes", async () => {
  const cases: [string, number, string][] = [
    ["Host key verification failed.", 3, "SSH does not know the host key of mpc-live-iii.local yet.\nConnect once by hand and confirm: ssh root@mpc-live-iii.local\n"],
    ["root@x: Permission denied (publickey).", 3, "SSH login to root@mpc-live-iii.local refused: no matching key.\nCopy your key once: ssh-copy-id root@mpc-live-iii.local\n"],
    ["connect to host x port 22: Connection refused", 3, "mpc-live-iii.local refuses SSH connections. Is developer mode enabled?\n"],
  ];
  for (const [stderr, code, message] of cases) {
    const r = await cli(["overview"], fakeMpc(fail(255, stderr)).run);
    assert.equal(r.code, code);
    assert.equal(r.stderr, message);
  }
  // an ssh setup error is shown as it is, not mistaken for offline with a cached song
  const cached = await cli(["fetch"], online(b35.path).run);
  const setup = await cli(["overview", "berlin-35"], fakeMpc(fail(255, "Bad configuration option: foo\n")).run, cached.env);
  assert.equal(setup.code, 3);
  assert.equal(setup.stderr, "Bad configuration option: foo\n");
  const device = await cli(["list"], fakeMpc(fail(1, "sh: boom\n")).run);
  assert.equal(device.code, 3);
  assert.equal(device.stderr, "sh: boom\n");
});

test("003/D5: the host from MPC_HOST appears in the messages", async () => {
  const r = await cli(["fetch"], fakeMpc(fail(255, "Host key verification failed.")).run, tempEnv({ MPC_HOST: "root@mpc.example" }));
  assert.match(r.stderr, /host key of mpc\.example yet\.\nConnect once by hand and confirm: ssh root@mpc\.example/);
});

test("003/D13: an invalid config file exits 2 with file name and problem", async () => {
  const env = tempEnv();
  mkdirSync(dirname(configFile(env)), { recursive: true });
  writeFileSync(configFile(env), `{"cacheVersions":0}`);
  const r = await cli(["list"], online("").run, env);
  assert.equal(r.code, 2);
  assert.ok(r.stderr.startsWith(`${configFile(env)}: `));
});

test("003/D7: an invalid file exits 4 with file name and problem", async () => {
  const mpc = fakeMpc(ok(listingText(b35.path, mounts, [b35])), { [b35.path]: Buffer.from("junk") });
  const r = await cli(["overview"], mpc.run);
  assert.equal(r.code, 4);
  assert.match(r.stderr, /^Berlin-35\.xpj: not a gzip/);
});

test("003/D8: without a name the cache is not used when the MPC answers", async () => {
  const r = await cli(["overview"], online(b35.path).run);
  const again = await cli(["overview"], online(b35.path).run, r.env);
  assert.match(again.stdout, /^Source: MPC/);
});
