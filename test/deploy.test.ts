import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCli } from "../src/cli.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import {
  deployScript,
  installScript,
  otherScripts,
  prepareScript,
  PROBLEMS,
  readBuiltScript,
  reloadProblem,
  restartScript,
  uninstallScript,
} from "../src/deploy.ts";
import type { SshRunner } from "../src/ssh.ts";
import { fail, tempEnv } from "./helpers.ts";

const DEVICES = "nvme/MPC Documents/Devices";
const OURS = `${DEVICES}/mpc-mate`;
const STAGING = "tmp/mpc-mate-deploy";
// with a byte that is no UTF-8, to see that the file goes over unchanged
const LUA = Buffer.concat([
  Buffer.from('local BUILD_ID = "b1d2c3e4"\nprint("[mpc-mate] hello")\n-- '),
  Buffer.from([0xff, 0x0a]),
]);

interface FakeDevice {
  root: string;
  run: SshRunner;
  /** Remote commands that were run, the scripts as "sh". */
  calls: string[];
  restarts: () => number;
}

/**
 * An MPC in a folder: the scripts run with the local `sh` and the paths moved below `root`; `systemctl`, `journalctl` and
 * `sleep` are fakes. `breakAt` is the number of the call that fails as a lost connection.
 */
function device(
  o: {
    journal?: string;
    active?: boolean;
    breakAt?: number;
    cutFile?: string;
    noCopy?: boolean;
    documents?: boolean;
    crashed?: "loading" | "after";
  } = {},
): FakeDevice {
  const root = mkdtempSync(join(tmpdir(), "mpc-mate-deploy-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(root, "tmp"));
  if (o.documents !== false) mkdirSync(join(root, "nvme/MPC Documents"), { recursive: true });
  const fake = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  writeFileSync(join(root, "journal"), o.journal ?? "");
  fake(
    "systemctl",
    `case "$1" in
restart) echo x >> '${root}/restarts' ;;
show) echo id-$(wc -l < '${root}/restarts' | tr -d ' ') ;;
is-active) exit ${o.active === false ? 3 : 0} ;;
esac`,
  );
  // each journal line starts with the id of the start it belongs to
  fake("journalctl", `for a; do id=$a; done\nsed -n "s/^\${id#_SYSTEMD_INVOCATION_ID=} //p" '${root}/journal'`);
  // after a crash the unit is started again, under a new invocation id
  const when = o.crashed === "after" ? "-gt" : "-eq"; // the settle time, or the first second of waiting
  fake("sleep", o.crashed ? `[ "$1" ${when} 1 ] && echo x >> '${root}/restarts'; exit 0` : "exit 0");
  if (o.noCopy) fake("cp", "exit 1");
  const calls: string[] = [];
  const local = (text: string) => text.replace(/'\/(nvme|tmp)\//g, (_, top) => `'${root}/${top}/`);
  const run: SshRunner = async (args, { input }) => {
    const remote = args.slice(args.indexOf(DEFAULT_CONFIG.host) + 1);
    const command = remote.join(" ");
    calls.push(command.startsWith("sh") ? "sh" : command);
    if (calls.length === o.breakAt) return fail(255, "Connection closed by remote host");
    const cut = o.cutFile !== undefined && command.includes(o.cutFile);
    const script = command.startsWith("sh") ? local(String(input)) : input;
    const r = spawnSync("sh", command.startsWith("sh") ? ["-s"] : ["-c", local(command)], {
      input: cut ? Buffer.from(input ?? "").subarray(0, 5) : script,
      env: { PATH: `${bin}:${process.env.PATH}` },
    });
    return { stdout: r.stdout, stderr: r.stderr.toString(), code: r.status ?? 255 };
  };
  const restarts = () =>
    existsSync(join(root, "restarts")) ? readFileSync(join(root, "restarts"), "utf8").trim().split("\n").length : 0;
  return { root, run, calls, restarts };
}

function built(name = "hello", script = `${name}.lua`): string {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-built-"));
  writeFileSync(join(dir, `${name}.lua`), LUA);
  const ini = ["[info]", "device=Test", "manufacturer=Test", `script=${script}`, "scriptVersion=1.0"];
  writeFileSync(join(dir, `${name}.ini`), [...ini, "input=A", "output=A", ""].join("\n"));
  return join(dir, `${name}.lua`);
}

async function cli(mpc: FakeDevice, ...argv: string[]) {
  let stdout = "";
  let stderr = "";
  const deps = { run: mpc.run, now: () => new Date(), env: tempEnv() };
  const code = await runCli(["script", ...argv], deps, {
    stdout: (s) => void (stdout += s),
    stderr: (s) => void (stderr += s),
  });
  return { code, stdout, stderr };
}

/** Puts a file into the fake MPC. */
function put(mpc: FakeDevice, path: string, content = "old"): void {
  mkdirSync(dirname(join(mpc.root, path)), { recursive: true });
  writeFileSync(join(mpc.root, path), content);
}
const ls = (mpc: FakeDevice, path: string) =>
  existsSync(join(mpc.root, path)) ? readdirSync(join(mpc.root, path)).sort() : undefined;

test("026: every answer word of the scripts is a success or has a message", () => {
  const script = { name: "hello", lua: LUA, ini: Buffer.from("x"), buildId: "b1d2c3e4" };
  const texts = [
    prepareScript(),
    installScript(script),
    uninstallScript(),
    restartScript("script"),
    restartScript("app"),
  ];
  const words = new Set(texts.flatMap((t) => [...t.matchAll(/echo "?([A-Z]+)/g)].map((m) => m[1] ?? "")));
  const successes = ["OK", "NONE", "REMOVED", "LOADED", "UP"];
  assert.deepEqual([...words].sort(), [...successes, ...Object.keys(PROBLEMS)].sort());
});

test("037/D5: a first deploy copies both files unchanged, does not wait for a reload and says what to do once", async () => {
  const mpc = device();
  const file = built();
  const r = await cli(mpc, "deploy", file);
  assert.equal(r.stderr, "");
  assert.equal(r.code, 0);
  assert.equal(
    r.stdout,
    `Copied hello to the MPC.\nInstalled for the first time. The app loads it at its next start: save the project, then mpc-mate script deploy ${file} --restart (or switch Unverified Controller Scripts off and on in Preferences). If a script was running before (after script remove), mpc-mate script reload is enough.\n`,
  );
  assert.deepEqual(ls(mpc, OURS), ["hello.ini", "hello.lua"]);
  assert.deepEqual(readFileSync(join(mpc.root, OURS, "hello.lua")), LUA);
  assert.equal(ls(mpc, STAGING), undefined, "nothing left in /tmp");
  assert.equal(mpc.restarts(), 0);
});

test("026/D2: a missing or wrong .ini is an error before the MPC is touched", async () => {
  const mpc = device();
  const other = await cli(mpc, "deploy", built("hello", "other.lua"));
  assert.equal(other.code, 1);
  assert.match(other.stderr, /hello\.ini:4: script must be hello\.lua/);
  const source = join(mkdtempSync(join(tmpdir(), "mpc-mate-built-")), "hello.lua");
  assert.match((await cli(mpc, "deploy", source)).stderr, /hello\.lua: not found/);
  writeFileSync(source, LUA);
  const unbuilt = await cli(mpc, "deploy", source);
  assert.equal(unbuilt.code, 1);
  assert.match(unbuilt.stderr, /hello\.ini: not found; run script build first/);
  assert.match((await cli(mpc, "deploy", source.replace(".lua", ".ini"))).stderr, /must be the \.lua file/);
  assert.deepEqual(mpc.calls, []);
});

test("026/D5, D6: deploy leaves only the new script, also over one with another name, and no other folder changes", async () => {
  const mpc = device();
  put(mpc, `${OURS}/old.lua`);
  put(mpc, `${OURS}/old.ini`);
  put(mpc, `${OURS}/notes/x.txt`);
  put(mpc, `${DEVICES}/Other Controller/a.lua`);
  put(mpc, `${STAGING}/stale.lua`);
  assert.equal((await cli(mpc, "deploy", built())).code, 0);
  assert.deepEqual(ls(mpc, OURS), ["hello.ini", "hello.lua"]);
  assert.deepEqual(ls(mpc, `${DEVICES}/Other Controller`), ["a.lua"]);
});

test("026/D6: a connection lost on the way leaves the old script as it was", async () => {
  for (const breakAt of [1, 2, 3, 4, 5]) {
    const mpc = device({ breakAt });
    put(mpc, `${OURS}/old.lua`);
    const r = await cli(mpc, "deploy", built());
    assert.equal(r.code, 3, `call ${breakAt}`);
    assert.match(r.stderr, /not reachable/);
    assert.equal(r.stdout, "");
    assert.deepEqual(ls(mpc, OURS), ["old.lua"], `call ${breakAt}`);
  }
});

test("026/D6: a file that arrives incomplete is noticed and nothing is replaced", async () => {
  for (const cutFile of ["hello.lua", "hello.ini"]) {
    const mpc = device({ cutFile });
    put(mpc, `${OURS}/old.lua`);
    const r = await cli(mpc, "deploy", built());
    assert.equal(r.code, 1);
    assert.equal(r.stderr, "The copy on the MPC is damaged, nothing was changed. Try again.\n");
    assert.deepEqual(ls(mpc, OURS), ["old.lua"]);
  }
});

test("026/D6: a drive that cannot be written leaves no script and says so", async () => {
  const mpc = device({ noCopy: true });
  put(mpc, `${OURS}/old.lua`);
  const r = await cli(mpc, "deploy", built());
  assert.equal(r.code, 1);
  assert.equal(r.stderr, "The script could not be written to the drive of the MPC. No script is installed now.\n");
  assert.equal(ls(mpc, OURS), undefined);
});

test("026: a script for the MPC that is cut off on its way does nothing", async () => {
  const mpc = device();
  put(mpc, `${OURS}/old.lua`);
  const text = uninstallScript({ documents: join(mpc.root, "nvme/MPC Documents"), staging: join(mpc.root, STAGING) });
  for (let n = 0; n < text.length - "main\n".length; n += 7) spawnSync("sh", ["-s"], { input: text.slice(0, n) });
  assert.deepEqual(ls(mpc, OURS), ["old.lua"]);
});

test("026: no MPC Documents folder is an error of its own", async () => {
  const r = await cli(device({ documents: false }), "deploy", built());
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'No "MPC Documents" folder on the internal drive of the MPC.\n');
});

test("026/D4: deploy --restart shows the first line of the script from this start", async () => {
  const mpc = device({
    journal: "id-0 [mpc-mate] old\nid-1 something\nid-1 [mpc-mate] hello 1\nid-1 [mpc-mate] two\n",
  });
  const r = await cli(mpc, "deploy", built(), "--restart");
  assert.equal(r.stderr, "");
  assert.equal(r.stdout, "Copied hello to the MPC. Restarting the MPC app ...\nLoaded: [mpc-mate] hello 1\n");
  assert.equal(r.code, 0);
  assert.equal(mpc.restarts(), 1);
});

test("026/D4: a script that does not load is an error, and a line from an earlier start does not count", async () => {
  const r = await cli(device({ journal: "id-0 [mpc-mate] old\nid-1 other\n" }), "deploy", built(), "--restart");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^Copied hello/);
  assert.match(r.stderr, /the script did not print its first line.*Enable Enhancements/);
});

test("026: an app that does not come back is an error, with the way to take the script off", async () => {
  const r = await cli(device({ active: false }), "deploy", built(), "--restart");
  assert.equal(r.code, 1);
  assert.match(
    r.stderr,
    /did not come back within 30 seconds\.\nTake the script off again: mpc-mate script remove --restart/,
  );
});

test("026/D1, D5: remove deletes only our folder; without a script it says so and restarts nothing without --restart", async () => {
  const mpc = device();
  put(mpc, `${OURS}/hello.lua`);
  put(mpc, `${DEVICES}/Other Controller/a.lua`);
  const r = await cli(mpc, "remove");
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Removed hello from the MPC\. The running script keeps running until the app starts again/);
  assert.deepEqual(ls(mpc, DEVICES), ["Other Controller"]);
  const again = await cli(mpc, "remove");
  assert.equal(again.code, 0);
  assert.equal(again.stdout, "There is no script of mpc-mate on the MPC.\n");
  assert.equal(mpc.restarts(), 0);
  const stop = await cli(mpc, "remove", "--restart");
  assert.equal(stop.code, 0);
  assert.match(stop.stdout, /^There is no script of mpc-mate on the MPC\. Restarting the MPC app \.\.\.\n/);
  assert.equal(mpc.restarts(), 1, "a script deleted before stops only with a restart");
});

test("026/D4: an app that stops right after the script loaded is an error", async () => {
  const journal = "id-1 [mpc-mate] hello 1\n";
  for (const broken of [
    { journal, active: false },
    { journal, crashed: "after" as const },
    { journal: "", crashed: "loading" as const }, // gone again before a line of it could be read
  ]) {
    const r = await cli(device(broken), "deploy", built(), "--restart");
    assert.equal(r.code, 1);
    assert.doesNotMatch(r.stdout, /Loaded/);
    assert.match(r.stderr, /stopped again after the restart.*\nTake the script off again/);
  }
});

test("026/D3: remove --restart restarts and waits for the app", async () => {
  const mpc = device();
  put(mpc, `${OURS}/hello.lua`);
  const r = await cli(mpc, "remove", "--restart");
  assert.equal(
    r.stdout,
    "Removed hello from the MPC. Restarting the MPC app ...\nThe MPC app is running again, without the script.\n",
  );
  assert.equal(mpc.restarts(), 1);
  const down = device({ active: false });
  put(down, `${OURS}/hello.lua`);
  const d = await cli(down, "remove", "--restart");
  assert.equal(d.code, 1);
  assert.equal(d.stderr, "The MPC app did not come back within 30 seconds.\n");
});

test("037/D5: --no-reload only copies, and says how to load the new script", async () => {
  const mpc = device();
  put(mpc, `${OURS}/mpcmate.lua`, "old");
  const r = await cli(mpc, "deploy", built(), "--no-reload");
  assert.equal(r.code, 0);
  assert.equal(
    r.stdout,
    "Copied hello to the MPC.\nThe running script is not changed. Load the new one with: mpc-mate script reload\n",
  );
  assert.deepEqual(ls(mpc, OURS), ["hello.ini", "hello.lua"]);
  assert.equal(mpc.restarts(), 0);
});

test("037/D4: every failed reload has a text of its own", () => {
  const texts = [
    reloadProblem({ kind: "refused", reason: "MPC is playing" }),
    reloadProblem({ kind: "refused", reason: "a dialog or menu is open on the MPC" }),
    reloadProblem({ kind: "refused", reason: "script is outdated" }),
    reloadProblem({ kind: "failed", reason: "script not installed" }),
    reloadProblem({ kind: "failed", reason: "script does not answer" }),
    reloadProblem({ kind: "failed", reason: "no ready" }),
    reloadProblem({ kind: "failed", reason: "reload failed" }),
  ];
  assert.equal(new Set(texts).size, texts.length);
  assert.match(texts[0]!, /Not reloaded: MPC is playing\. Run mpc-mate script reload when the MPC is quiet/);
  assert.match(texts[2]!, /does not know reload/);
  assert.match(texts[4]!, /Enable Enhancements/);
  assert.match(texts[5]!, /renamed by a firmware update/);
  assert.match(texts[6]!, /switch it on in Preferences/);
  for (const t of texts) assert.doesNotMatch(t, /salt/i);
});

test("037/D1: no text of the failures asks about the salt", () => {
  for (const text of Object.values(PROBLEMS)) assert.doesNotMatch(text, /salt/i);
});

test("037/D3: reload --help and deploy --help name the side effect on other scripts", async () => {
  for (const command of ["reload", "deploy"]) {
    const r = await cli(device(), command, "--help");
    assert.match(r.stdout, /every unsigned script on the MPC/, command);
  }
});

/** A device that only answers what the flow asks, one answer per kind of call; `calls` lists what was asked. */
function stub(o: { ping?: string; reload?: string; others?: number } = {}) {
  const calls: string[] = [];
  const run: SshRunner = async (_args, { input }) => {
    const text = String(input ?? "");
    const say = (out: string) => ({ stdout: Buffer.from(`${out}\n`), stderr: "", code: 0 });
    if (text.includes('cmd = "ping"')) return (calls.push("ping"), say(o.ping ?? "ANSWER pong 3"));
    if (text.includes('cmd = "reload"'))
      return (calls.push("reload"), say(o.reload ?? "READY [mpc-mate] script 3 ready b1d2c3e4"));
    if (text.includes("OTHERS")) return (calls.push("others"), say(`OTHERS ${o.others ?? 0}`));
    calls.push("copy");
    return say("OK");
  };
  return { run, calls, device: { run, calls: [] as string[], root: "", restarts: () => 0 } as FakeDevice };
}

test("037/D5, D7: deploy of a running script copies, reloads, compares the identifier and counts the others", async () => {
  const d = stub({ others: 2 });
  const out = await deployScript(d.run, DEFAULT_CONFIG, readBuiltScript(built()));
  assert.deepEqual(out, { kind: "reloaded", version: 3, buildId: "b1d2c3e4", others: 2 });
  assert.equal(d.calls[0], "ping", "the ping comes before the copy");
  assert.ok(d.calls.indexOf("copy") > 0 && d.calls.indexOf("reload") > d.calls.lastIndexOf("copy"));
});

test("037/D7: a script that runs another text than the one copied is an error", async () => {
  const d = stub({ reload: "READY [mpc-mate] script 3 ready 00000000" });
  await assert.rejects(
    deployScript(d.run, DEFAULT_CONFIG, readBuiltScript(built())),
    /not the one that was copied \(b1d2c3e4\)/,
  );
});

test("037/D5, Q4: an old script, none installed and none running are told apart, and only the first reloads", async () => {
  const old = stub({ reload: "ANSWER refused outdated" });
  assert.deepEqual(await deployScript(old.run, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "reload",
    result: { kind: "refused", reason: "script is outdated" },
  });
  const none = stub({ ping: "NOTINSTALLED" });
  assert.deepEqual(await deployScript(none.run, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "not-installed",
  });
  const silent = stub({ ping: "NOANSWER" });
  assert.deepEqual(await deployScript(silent.run, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "not-running",
  });
  assert.ok(!none.calls.includes("reload") && !silent.calls.includes("reload"));
});

test("037/D5: --no-reload does not even ping", async () => {
  const d = stub();
  assert.deepEqual(await deployScript(d.run, DEFAULT_CONFIG, readBuiltScript(built()), { reload: false }), {
    kind: "copied",
    why: "no-reload",
  });
  assert.ok(!d.calls.includes("ping") && !d.calls.includes("reload"));
});

test("037/D4: cli: script reload prints the ready line and the note; a failure exits 1; deploy exits 1 when the reload failed", async () => {
  const ok = await cli(stub({ others: 1 }).device, "reload");
  assert.equal(ok.code, 0);
  assert.equal(
    ok.stdout,
    "Script reloaded: [mpc-mate] script 3 ready b1d2c3e4\nA reload loads every unsigned script on the MPC again, not only this one.\n",
  );
  const alone = await cli(stub({ others: 0 }).device, "reload");
  assert.equal(alone.stdout, "Script reloaded: [mpc-mate] script 3 ready b1d2c3e4\n");
  const none = await cli(stub({ reload: "NOREADY" }).device, "reload");
  assert.equal(none.code, 1);
  assert.match(none.stderr, /did not report within 30 seconds/);
  const deployed = await cli(stub({ reload: "NOREADY" }).device, "deploy", built());
  assert.equal(deployed.code, 1);
  assert.match(deployed.stdout, /^Copied hello to the MPC\./);
  assert.match(deployed.stderr, /did not report within 30 seconds/);
  const busy = await cli(stub({ reload: "ANSWER refused playing" }).device, "deploy", built());
  assert.equal(busy.code, 0, "a busy MPC is no failure of the deploy");
  assert.match(busy.stdout, /Not reloaded: MPC is playing/);
});

test("037/D2: a built script without its BUILD_ID line is refused by deploy", () => {
  const file = built();
  writeFileSync(file, "print(1)\n");
  assert.throws(() => readBuiltScript(file), /was not made by script build/);
});

test("037/D3: otherScripts counts the folders of other scripts, also with a space in the path", async () => {
  const mpc = device();
  put(mpc, `${OURS}/hello.lua`);
  put(mpc, `${DEVICES}/Other Controller/a.lua`);
  put(mpc, `${DEVICES}/second/a.lua`);
  assert.equal(await otherScripts(mpc.run, DEFAULT_CONFIG), 2);
});
