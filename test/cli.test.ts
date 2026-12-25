import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCli } from "../src/cli.ts";
import { configFile } from "../src/config.ts";
import type { SshRunner } from "../src/ssh.ts";
import { loadProject } from "../src/parse.ts";
import { localSampleFiles, wantedFiles } from "../src/samples.ts";
import { materialText, sequenceText } from "../src/views.ts";
import { fixture } from "./fixture.ts";
import { fail, fakeMpc, listingText, local, makeXpj, ok, tempEnv, wavHeader, noMidi } from "./helpers.ts";

const A = "/media/disk-a/Projects";
const mounts: [string, string][] = [["/media/disk-a", ""]];
const now = new Date(2026, 10, 30, 14, 8);
const b35 = { path: `${A}/Berlin-35.xpj`, mtime: local(2026, 11, 28, 11, 21) };
const b34 = { path: `${A}/Berlin-34.xpj`, mtime: local(2026, 11, 28, 17, 39) };
const project = makeXpj();

async function cli(args: string[], run: SshRunner, env = tempEnv()) {
  let stdout = "";
  let stderr = "";
  const code = await runCli(
    args,
    { run, midi: noMidi, now: () => now, env },
    { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s) },
  );
  return { code, stdout, stderr, env };
}

const online = (current: string, files = [b35, b34]) =>
  fakeMpc(
    ok(
      listingText(
        current,
        mounts,
        files.map((f) => ({ size: project.length, ...f })),
      ),
    ),
    Object.fromEntries(files.map((f) => [f.path, project])),
  );
const offline = () => fakeMpc(fail(255, "ssh: connect to host x port 22: Operation timed out"));

test("003/D9: overview of the current project starts with the source line", async () => {
  const r = await cli(["overview"], online(b35.path).run);
  assert.equal(r.code, 0);
  assert.match(
    r.stdout,
    /^READ-ONLY MODE: [^\n]*\nSource: MPC · Berlin-35 · saved 2026-11-28 11:21 \(2 days ago\) · drive 1\n/,
  );
  assert.match(r.stdout, /Berlin-35/);
});

test("003/D9: fetch prints only the path on stdout and the source line on stderr", async () => {
  const r = await cli(["fetch"], online(b35.path).run);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim().split("\n").length, 1);
  assert.match(r.stdout, /mpc-mate\/drive-[0-9a-f]{8}\/Berlin-35\.xpj\n$/);
  assert.match(r.stderr, /^READ-ONLY MODE: [^\n]*\nSource: MPC · Berlin-35 · /);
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

test("020/D3: an empty project name is a usage error and asks nothing of the MPC", async () => {
  const mpc = online(b35.path);
  for (const args of [
    ["overview", ""],
    ["fetch", " "],
    ["sequence", ""],
    ["material", "", "1"],
  ]) {
    const r = await cli(args, mpc.run);
    assert.equal(r.code, 2, args.join(" "));
    assert.equal(r.stderr, "Project name is empty.\n");
  }
  assert.equal(mpc.calls.length, 0);
});

test("020/D5: a local file that cannot be read or written exits 5 with one line", async () => {
  // cache path runs through a file: the local copy cannot be written
  const env = tempEnv();
  mkdirSync(dirname(env.XDG_CACHE_HOME!), { recursive: true });
  writeFileSync(env.XDG_CACHE_HOME!, "not a folder");
  const cache = await cli(["overview"], online(b35.path).run, env);
  assert.equal(cache.code, 5);
  assert.match(cache.stderr, /^Local error: .+: a part of the path is a file, not a folder\n$/);

  // a local .xpj without read permission is no invalid .xpj
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-020-"));
  const locked = join(dir, "Locked.xpj");
  writeFileSync(locked, project);
  chmodSync(locked, 0o000);
  try {
    const r = await cli(["overview", locked], offline().run);
    assert.equal(r.code, 5);
    assert.equal(r.stderr, `Local error: ${locked}: permission denied\n`);
  } finally {
    chmodSync(locked, 0o644);
  }

  const through = join(dir, "notes.txt");
  writeFileSync(through, "x");
  // a path through a file is simply not found (Node treats ENOTDIR like a missing file here)
  const r = await cli(["overview", join(through, "x.xpj")], offline().run);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, `File not found: ${join(through, "x.xpj")}\n`);
});

test("020/D5: any other unexpected error exits 5 with one line, no stack trace", async () => {
  const boom: SshRunner = () => {
    throw new Error("boom");
  };
  const r = await cli(["list"], boom);
  assert.equal(r.code, 5);
  assert.equal(r.stderr, "Unexpected error: boom\n");
});

test("020/D6: a bad character reference in CurrentProject means the open project is not found", async () => {
  const r = await cli(["overview"], online(`${A}/Berlin&#99999999;.xpj`).run);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /^Open project "Berlin&#99999999;" not found on the drives/);
});

test("003/D3: no open project", async () => {
  const r = await cli(["overview"], online("").run);
  assert.equal(r.code, 1);
  assert.equal(r.stdout, "");
  assert.equal(
    r.stderr,
    "No open project detected (new and not saved yet?).\nName a project: mpc-mate overview <name> · all projects: mpc-mate list\n",
  );
});

test("003/D2: open project not found on the drives", async () => {
  const r = await cli(["overview"], online("/media/gone/Projects/Old.xpj").run);
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'Open project "Old" not found on the drives (drive removed?).\n');
});

test("003/D14: not found, with similar names suggested", async () => {
  const mpc = online("");
  assert.equal(
    (await cli(["overview", "x"], mpc.run)).stderr,
    'Project "x" not found. mpc-mate list shows all projects.\n',
  );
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

test("003/D10: MPC off: no song, not even a fetched one, exit 3 with the Wi-Fi hint", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  const expected = [
    "Offline: mpc-live-iii.local not reachable.",
    "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?",
    "",
  ].join("\n");
  for (const args of [["overview"], ["overview", "berlin-35"], ["fetch", "berlin-35"], ["fetch"], ["list"]]) {
    const r = await cli(args, offline().run, first.env);
    assert.equal(r.code, 3, args.join(" "));
    assert.equal(r.stdout, "");
    assert.equal(r.stderr, expected);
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
  const mpc = fakeMpc(
    ok(
      listingText(
        b35.path,
        [
          ["/media/disk-a", ""],
          ["/media/disk-b", ""],
        ],
        files,
      ),
    ),
  );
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
  assert.equal(r.stderr, 'Project "Berlin-35.xpj" not found. mpc-mate list shows all projects.\n');
});

test("003/D16: SSH failure messages and exit codes", async () => {
  const cases: [string, number, string][] = [
    [
      "Host key verification failed.",
      3,
      "SSH does not know the host key of mpc-live-iii.local yet.\nConnect once by hand and confirm: ssh root@mpc-live-iii.local\n",
    ],
    [
      "root@x: Permission denied (publickey).",
      3,
      "SSH login to root@mpc-live-iii.local refused: no matching key.\nCopy your key once: ssh-copy-id root@mpc-live-iii.local\n",
    ],
    [
      "connect to host x port 22: Connection refused",
      3,
      "mpc-live-iii.local refuses SSH connections. Is developer mode enabled?\n",
    ],
  ];
  for (const [stderr, code, message] of cases) {
    const r = await cli(["overview"], fakeMpc(fail(255, stderr)).run);
    assert.equal(r.code, code);
    assert.equal(r.stderr, message);
  }
  // an ssh setup error is shown as ssh printed it, not as offline
  const cached = await cli(["fetch"], online(b35.path).run);
  const setup = await cli(
    ["overview", "berlin-35"],
    fakeMpc(fail(255, "Bad configuration option: foo\n")).run,
    cached.env,
  );
  assert.equal(setup.code, 3);
  assert.equal(setup.stderr, "Bad configuration option: foo\n");
  const device = await cli(["list"], fakeMpc(fail(1, "sh: boom\n")).run);
  assert.equal(device.code, 3);
  assert.equal(device.stderr, "sh: boom\n");
});

test("003/D5: the host from MPC_HOST appears in the messages", async () => {
  const r = await cli(
    ["fetch"],
    fakeMpc(fail(255, "Host key verification failed.")).run,
    tempEnv({ MPC_HOST: "root@mpc.example" }),
  );
  assert.match(r.stderr, /host key of mpc\.example yet\.\nConnect once by hand and confirm: ssh root@mpc\.example/);
});

test("003/D13: an invalid config file exits 2 with file name and problem", async () => {
  const env = tempEnv();
  mkdirSync(dirname(configFile(env)), { recursive: true });
  writeFileSync(configFile(env), `{"connectTimeoutSeconds":0}`);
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

test("003/D8: a second fetch of an unchanged project prints the same path without a transfer", async () => {
  const first = await cli(["fetch"], online(b35.path).run);
  const mpc = online(b35.path);
  const again = await cli(["fetch"], mpc.run, first.env);
  assert.equal(again.stdout, first.stdout);
  assert.equal(mpc.calls.filter((c) => !c.args.includes("sh")).length, 0);
});

test("016/D10, AC5, AC11: --pad and material --bars give the views' text; --pad needs one --track", async () => {
  const file = fixture("Berlin-35");
  const mpc = online(b35.path);
  const ok = await cli(["sequence", file, "--bars", "1-2", "--track", "TrapSoul", "--pad", "Kick,A03"], mpc.run);
  assert.equal(ok.code, 0);
  const viewText = (r: object) => ("text" in r ? (r.text as string) : assert.fail(JSON.stringify(r)));
  const [line] = ok.stdout.split("\n");
  assert.match(line!, /Berlin-35/);
  const withSamples = (path: string) => {
    const project = loadProject(path);
    project.sampleFiles = localSampleFiles(path, project.name!, wantedFiles(project));
    return project;
  };
  assert.equal(
    ok.stdout,
    `${line}\n${viewText(sequenceText(withSamples(file), { bars: "1-2", tracks: ["TrapSoul"], pads: ["Kick", "A03"] }))}\n`,
  );
  const noTrack = await cli(["sequence", file, "--pad", "Kick"], mpc.run);
  assert.equal(noTrack.code, 2);
  assert.equal(noTrack.stderr, "pads needs the drum kit in tracks.\n");
  assert.equal((await cli(["sequence", file, "--track", "TrapSoul,Bass", "--pad", "Kick"], mpc.run)).code, 2);
  const unknown = await cli(["sequence", file, "--track", "TrapSoul", "--pad", "Clap"], mpc.run);
  assert.equal(unknown.code, 1);
  assert.match(unknown.stderr, /^Pad "Clap" not found in TrapSoul-Kit-JS Pure Love 90 F#m\. Pads: A01 Kick, /);
  assert.equal((await cli(["sequence", file, "--track", "Bass", "--pad", "A01"], mpc.run)).code, 1);
  const material = await cli(["material", fixture("Berlin-32"), "2", "--track", "Bass-2", "--bars", "5-8"], mpc.run);
  assert.equal(material.code, 0);
  const [mline] = material.stdout.split("\n");
  assert.match(mline!, /Berlin-32/);
  assert.equal(
    material.stdout,
    `${mline}\n${viewText(materialText(withSamples(fixture("Berlin-32")), { scene: "2", tracks: ["Bass-2"], bars: "5-8" }))}\n`,
  );
  assert.match(material.stdout, /Clip loops bars 1–4; later bars repeat them\./);
  const padded = await cli(["material", file, "1", "--track", "TrapSoul", "--pad", "Kick"], mpc.run);
  assert.equal(padded.code, 0);
  const [pline] = padded.stdout.split("\n");
  assert.match(pline!, /Berlin-35/);
  assert.equal(
    padded.stdout,
    `${pline}\n${viewText(materialText(withSamples(file), { scene: "1", tracks: ["TrapSoul"], pads: ["Kick"] }))}\n`,
  );
  assert.equal((await cli(["material", fixture("Berlin-32"), "2", "--bars", "x"], mpc.run)).code, 1);
  assert.equal(mpc.calls.length, 0);
});

test("017/D4: a project file copied alone (as fetch does) says why lengths are missing; with its WAV folder lengths show", async () => {
  const base = mkdtempSync(join(tmpdir(), "mpc-mate-017-"));
  const copy = join(base, "Berlin-34.xpj");
  copyFileSync(fixture("Berlin-34"), copy);
  const args = ["sequence", copy, "--bars", "8", "--track", "TrapSoul", "--pad", "A16"];
  const alone = await cli(args, offline().run);
  assert.equal(alone.code, 0);
  assert.match(alone.stdout, /\nSample lengths unknown: no folder "Berlin-34_\[ProjectData\]" next to the file\.\n/);
  assert.match(alone.stdout, /A16 Music Keys Lp 134 D# · warp 134 BPM · one shot · mono/);
  assert.doesNotMatch(alone.stdout, /sample file not found|sounds into: unknown/);
  assert.doesNotMatch(alone.stdout, /No notes in this range/);
  const dir = join(base, "Berlin-34_[ProjectData]");
  mkdirSync(dir);
  writeFileSync(join(dir, "TrapSoul-Music-JS Surreal Keys Lp 134 D#.wav"), wavHeader({ rate: 48000, frames: 687761 }));
  const full = await cli(args, offline().run);
  assert.doesNotMatch(full.stdout, /Sample lengths unknown/);
  assert.match(
    full.stdout,
    /A16 Music Keys Lp 134 D# · 8 bars \(14\.3 s\) · from bar 5, sounds into bar 8, runs 4 bars past the end/,
  );
});
