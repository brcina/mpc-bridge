import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCli } from "../src/cli.ts";
import { DEFAULT_CONFIG } from "../src/config.ts";
import {
  appIsUp,
  installAndReload,
  installScript,
  otherScripts,
  prepareScript,
  PROBLEMS,
  readBuiltScript,
  reloadProblem,
  restartScript,
  stillRunning,
  uninstallScript,
} from "../src/install.ts";
import type { SshRunner } from "../src/ssh.ts";
import { fail, fakeMidi, tempEnv, type ScriptReply } from "./helpers.ts";

const DEVICES = "nvme/MPC Documents/Devices";
const OURS = `${DEVICES}/mpc-mate`;
const STAGING = "tmp/mpc-mate-install";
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
  /** The waits the tool asked for, in ms; none of them really takes time. */
  sleeps: number[];
  /** The USB MIDI port of this MPC: the script is not running unless the test says it answers. */
  midi: ReturnType<typeof fakeMidi>;
}

/**
 * An MPC in a folder: the scripts run with the local `sh` and the paths moved below `root`; `systemctl`, `journalctl` and
 * `sleep` are fakes. `breakAt` is the number of the call that fails as a lost connection.
 */
function device(
  o: {
    active?: boolean;
    /** The app starts again by itself after the restart. */
    crashed?: boolean;
    breakAt?: number;
    cutFile?: string;
    noCopy?: boolean;
    documents?: boolean;
    /** What the script answers to a request; default: nothing. */
    script?: (cmd: string) => ScriptReply;
    /** What it says on its own. */
    ready?: string[];
    openError?: { kind: "noCable" };
  } = {},
): FakeDevice {
  const root = mkdtempSync(join(tmpdir(), "mpc-mate-install-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(root, "tmp"));
  if (o.documents !== false) mkdirSync(join(root, "nvme/MPC Documents"), { recursive: true });
  const fake = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  fake(
    "systemctl",
    `case "$1" in
restart) echo x >> '${root}/restarts' ;;
show) echo x >> '${root}/shows'
  # a start that is another one at the second look: the app stopped and came up again
  echo id-$(wc -l < '${root}/restarts' | tr -d ' ')$([ ${o.crashed ? 1 : 0} = 1 ] && [ "$(wc -l < '${root}/shows' | tr -d ' ')" -gt 1 ] && echo -again) ;;
is-active) exit ${o.active === false ? 3 : 0} ;;
esac`,
  );
  fake("sleep", "exit 0");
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
  const midi = fakeMidi((r) => o.script?.(r.cmd) ?? { reply: "none" }, {
    onDrain: () => calls.push("drain"),
    ready: o.ready ?? [],
    ...(o.openError && { openError: o.openError }),
  });
  return { root, run, calls, restarts, midi, sleeps: [] };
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
  const deps = {
    run: mpc.run,
    midi: mpc.midi.midi,
    now: () => new Date(),
    sleep: async (ms: number) => void mpc.sleeps.push(ms),
    env: tempEnv(),
  };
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
    appIsUp(),
    stillRunning("id-1"),
  ];
  const words = new Set(texts.flatMap((t) => [...t.matchAll(/echo "?([A-Z]+)/g)].map((m) => m[1] ?? "")));
  const successes = ["OK", "NONE", "REMOVED", "RESTARTED", "STILLUP", "UP"];
  assert.deepEqual([...words].sort(), [...successes, ...Object.keys(PROBLEMS)].sort());
});

test("037/D5: a first install copies both files unchanged, does not wait for a reload and says what to do once", async () => {
  const mpc = device();
  const file = built();
  const r = await cli(mpc, "install", file);
  assert.equal(r.stderr, "");
  assert.equal(r.code, 0);
  assert.equal(
    r.stdout,
    `Copied hello to the MPC.\nInstalled for the first time. The app loads it at its next start: save the project, then mpc-mate script install ${file} --restart (or switch Unverified Controller Scripts off and on in Preferences). If a script was running before (after script remove), mpc-mate script reload is enough.\n`,
  );
  assert.deepEqual(ls(mpc, OURS), ["hello.ini", "hello.lua"]);
  assert.deepEqual(readFileSync(join(mpc.root, OURS, "hello.lua")), LUA);
  assert.equal(ls(mpc, STAGING), undefined, "nothing left in /tmp");
  assert.equal(mpc.restarts(), 0);
});

test("026/D2: a missing or wrong .ini is an error before the MPC is touched", async () => {
  const mpc = device();
  const other = await cli(mpc, "install", built("hello", "other.lua"));
  assert.equal(other.code, 1);
  assert.match(other.stderr, /hello\.ini:4: script must be hello\.lua/);
  const source = join(mkdtempSync(join(tmpdir(), "mpc-mate-built-")), "hello.lua");
  assert.match((await cli(mpc, "install", source)).stderr, /hello\.lua: not found/);
  writeFileSync(source, LUA);
  const unbuilt = await cli(mpc, "install", source);
  assert.equal(unbuilt.code, 1);
  assert.match(unbuilt.stderr, /hello\.ini: not found; it belongs next to the \.lua file/);
  assert.match((await cli(mpc, "install", source.replace(".lua", ".ini"))).stderr, /must be the \.lua file/);
  assert.deepEqual(mpc.calls, []);
});

test("026/D5, D6: install leaves only the new script, also over one with another name, and no other folder changes", async () => {
  const mpc = device();
  put(mpc, `${OURS}/old.lua`);
  put(mpc, `${OURS}/old.ini`);
  put(mpc, `${OURS}/notes/x.txt`);
  put(mpc, `${DEVICES}/Other Controller/a.lua`);
  put(mpc, `${STAGING}/stale.lua`);
  assert.equal((await cli(mpc, "install", built())).code, 0);
  assert.deepEqual(ls(mpc, OURS), ["hello.ini", "hello.lua"]);
  assert.deepEqual(ls(mpc, `${DEVICES}/Other Controller`), ["a.lua"]);
});

test("026/D6: a connection lost on the way leaves the old script as it was", async () => {
  for (const breakAt of [1, 2, 3, 4]) {
    const mpc = device({ breakAt });
    put(mpc, `${OURS}/old.lua`);
    const r = await cli(mpc, "install", built());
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
    const r = await cli(mpc, "install", built());
    assert.equal(r.code, 1);
    assert.equal(r.stderr, "The copy on the MPC is damaged, nothing was changed. Try again.\n");
    assert.deepEqual(ls(mpc, OURS), ["old.lua"]);
  }
});

test("026/D6: a drive that cannot be written leaves no script and says so", async () => {
  const mpc = device({ noCopy: true });
  put(mpc, `${OURS}/old.lua`);
  const r = await cli(mpc, "install", built());
  assert.equal(r.code, 1);
  assert.equal(r.stderr, "The script could not be written to the drive of the MPC. No script is installed now.\n");
  assert.equal(ls(mpc, OURS), undefined);
});

test("026: a script for the MPC that is cut off on its way does nothing", async () => {
  const mpc = device();
  put(mpc, `${OURS}/old.lua`);
  const text = uninstallScript({
    documents: join(mpc.root, "nvme/MPC Documents"),
    staging: join(mpc.root, STAGING),
    copy: join(mpc.root, "nvme/mpc-mate"),
  });
  for (let n = 0; n < text.length - "main\n".length; n += 7) spawnSync("sh", ["-s"], { input: text.slice(0, n) });
  assert.deepEqual(ls(mpc, OURS), ["old.lua"]);
});

test("026: no MPC Documents folder is an error of its own", async () => {
  const r = await cli(device({ documents: false }), "install", built());
  assert.equal(r.code, 1);
  assert.equal(r.stderr, 'No "MPC Documents" folder on the internal drive of the MPC.\n');
});

test("026/D4, 035: install --restart shows the `ready` of the new script, over MIDI", async () => {
  const mpc = device({ ready: ["ready 4 b1d2c3e4"] });
  const r = await cli(mpc, "install", built(), "--restart");
  assert.equal(r.stderr, "");
  assert.equal(
    r.stdout,
    "Copied hello to the MPC. Restarting the MPC app ...\nLoaded: [mpc-mate] script 4 ready b1d2c3e4\n",
  );
  assert.equal(r.code, 0);
  assert.equal(mpc.restarts(), 1);
  // what is left until the deadline: the clock runs on for a few ms before the wait starts
  const [waited = 0, ...more] = mpc.midi.state.waited;
  assert.ok(waited > 29_000 && waited <= 30_000, `reloadSeconds: ${waited}`);
  assert.deepEqual(more, []);
  assert.equal(mpc.midi.state.closed, 1);
});

test("035: --restart reads no journal: the calls to the MPC are the copy and the restart", async () => {
  const mpc = device({ ready: ["ready 4 b1d2c3e4"] });
  await cli(mpc, "install", built(), "--restart");
  assert.ok(mpc.calls.every((c) => !c.includes("journalctl")));
  assert.equal(mpc.midi.requests.length, 0, "the ready comes on its own, nothing is asked");
});

test("035/D1: install --restart without the cable changes nothing on the MPC and says so at once", async () => {
  const mpc = device({ openError: { kind: "noCable" } });
  const r = await cli(mpc, "install", built(), "--restart");
  assert.equal(r.code, 3);
  assert.match(r.stderr, /No USB MIDI connection to the MPC/);
  assert.equal(r.stdout, "", "nothing was copied");
  assert.deepEqual(mpc.calls, [], "not one call to the MPC, before the port is open");
  assert.equal(ls(mpc, OURS), undefined);
  assert.equal(mpc.restarts(), 0);
});

test("035: --restart drains the port after the copy and right before the restart", async () => {
  const mpc = device({ ready: ["ready 4 b1d2c3e4"] });
  await cli(mpc, "install", built(), "--restart");
  assert.equal(mpc.midi.state.drained, 1);
  // prepare, the two files, install; then the drain; then the restart and the look afterwards
  assert.deepEqual(
    mpc.calls.map((c) => (c.startsWith("cat") ? "cat" : c)),
    ["sh", "cat", "cat", "sh", "drain", "sh", "sh"],
  );
});

test("035: the wait after `ready` is made here, so the SSH call for the look is short", async () => {
  const mpc = device({ ready: ["ready 4 b1d2c3e4"] });
  const deps = { run: mpc.run, midi: mpc.midi.midi, now: () => new Date(), env: tempEnv({}, { sshSeconds: 1 }) };
  const sleeps: number[] = [];
  const code = await runCli(
    ["script", "install", built(), "--restart"],
    { ...deps, sleep: async (ms) => void sleeps.push(ms) },
    {
      stdout: () => {},
      stderr: () => {},
    },
  );
  assert.equal(code, 0);
  assert.deepEqual(sleeps, [5000], "SETTLE_SECONDS, once");
  assert.doesNotMatch(stillRunning("x"), /sleep/, "nothing on the MPC waits");
});

test("035: only the `ready` of the script that was built counts; others are waited through", async () => {
  const mpc = device({ ready: ["ready 4 someone-else", "ready 4 b1d2c3e4"] });
  const r = await cli(mpc, "install", built(), "--restart");
  assert.equal(r.code, 0);
  assert.equal(r.stdout.split("\n")[1], "Loaded: [mpc-mate] script 4 ready b1d2c3e4");
  const other = await cli(device({ ready: ["ready 4 someone-else"] }), "install", built(), "--restart");
  assert.equal(other.code, 1, "the wrong script said ready, the right one never did");
  assert.match(
    other.stderr,
    /^The script that runs \(someone-else\) is not the one that was copied \(b1d2c3e4\)\. Look at the journal/,
  );
  const none = await cli(device({ ready: [] }), "install", built(), "--restart");
  assert.match(none.stderr, /did not say ready over USB MIDI/, "no ready at all stays as it was");
});

test("026, 035: after `ready` the app must still be the same start; else it stopped again", async () => {
  const stable = device({ ready: ["ready 4 b1d2c3e4"] });
  assert.equal((await cli(stable, "install", built(), "--restart")).code, 0);
  assert.deepEqual(stable.calls.slice(-1), ["sh"], "one more look after ready");
  const crashed = device({ ready: ["ready 4 b1d2c3e4"], crashed: true });
  const r = await cli(crashed, "install", built(), "--restart");
  assert.equal(r.code, 1);
  assert.match(r.stderr, /stopped again after the restart.*\nTake the script off again/);
  const down = device({ ready: ["ready 4 b1d2c3e4"], active: false });
  assert.match((await cli(down, "install", built(), "--restart")).stderr, /stopped again after the restart/);
});

test("026/D4: a script that does not load is an error", async () => {
  const r = await cli(device({ ready: [] }), "install", built(), "--restart");
  assert.equal(r.code, 1);
  assert.match(r.stdout, /^Copied hello/);
  assert.match(r.stderr, /did not say ready over USB MIDI.*Enable Enhancements/);
});

test("026: an app that does not come back is an error, with the way to take the script off", async () => {
  const r = await cli(device({ active: false }), "install", built(), "--restart");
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
  assert.match(
    r.stdout,
    /^Removed hello from the MPC\. The running script keeps running and answering until the app starts again/,
  );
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
  const r = await cli(mpc, "install", built(), "--no-reload");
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
    reloadProblem({ kind: "refused", reason: "MPC is playing" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "refused", reason: "a dialog or menu is open on the MPC" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "refused", reason: "script is outdated" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "failed", reason: "script not installed" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "failed", reason: "script does not answer" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "failed", reason: "no ready" }, DEFAULT_CONFIG),
    reloadProblem({ kind: "failed", reason: "reload failed" }, DEFAULT_CONFIG),
  ];
  assert.equal(new Set(texts).size, texts.length);
  assert.match(texts[0]!, /Not reloaded: MPC is playing\. Run mpc-mate script reload when the MPC is quiet/);
  assert.match(texts[2]!, /does not know reload/);
  assert.match(texts[4]!, /older than version 4.*Enable Enhancements/);
  assert.match(texts[5]!, /renamed by a firmware update/);
  assert.match(texts[6]!, /switch it on in Preferences/);
  for (const i of [2, 3, 4]) assert.match(texts[i]!, /mpc-mate script install <file> --restart/);
  for (const t of texts) assert.doesNotMatch(t, /salt/i);
});

test("037/D1: no text of the failures asks about the salt", () => {
  for (const text of Object.values(PROBLEMS)) assert.doesNotMatch(text, /salt/i);
});

test("037/D3: reload --help and install --help name the side effect on other scripts", async () => {
  for (const command of ["reload", "install"]) {
    const r = await cli(device(), command, "--help");
    assert.match(r.stdout, /every unsigned script on the MPC/, command);
  }
});

/** A device that only answers what the flow asks: the script over MIDI, and one answer per kind of SSH call. */
function stub(
  o: { ping?: ScriptReply; reload?: ScriptReply; ready?: string[]; others?: number; installed?: boolean } = {},
) {
  const calls: string[] = [];
  const midi = fakeMidi((r) => (r.cmd === "ping" ? (o.ping ?? "pong 4") : (o.reload ?? "reloading")), {
    ready: o.ready ?? ["ready 4 b1d2c3e4"],
  });
  const run: SshRunner = async (_args, { input }) => {
    const text = String(input ?? "");
    const say = (out: string) => ({ stdout: Buffer.from(`${out}\n`), stderr: "", code: 0 });
    if (text.includes("OTHERS")) return (calls.push("others"), say(`OTHERS ${o.others ?? 0}`));
    if (text.includes("installed=0")) return (calls.push("prepare"), say(`OK ${o.installed === false ? 0 : 1}`));
    calls.push("copy");
    return say("OK");
  };
  const channel = { run, midi: midi.midi, now: () => new Date() };
  const order = () => [...calls.slice(0, 0), ...midi.requests.map((r) => r.cmd)];
  return {
    run,
    calls,
    midi,
    channel,
    order,
    device: { run, calls: [] as string[], root: "", restarts: () => 0, midi } as FakeDevice,
  };
}

test("037/D5, D7: install of a running script pings, copies, reloads, compares the identifier and counts the others", async () => {
  const d = stub({ others: 2 });
  const out = await installAndReload(d.channel, DEFAULT_CONFIG, readBuiltScript(built()));
  assert.deepEqual(out, { kind: "reloaded", version: 4, buildId: "b1d2c3e4", others: 2 });
  assert.deepEqual(d.order(), ["ping", "reload"]);
  assert.deepEqual(d.calls, ["prepare", "copy", "copy", "copy", "others"]);
  assert.equal(d.midi.state.opened.length, 1, "one port for the ping and the reload");
  assert.equal(d.midi.state.closed, 1);
});

test("037/D7: a script that runs another text than the one copied is an error", async () => {
  const d = stub({ ready: ["ready 4 00000000"] });
  await assert.rejects(
    installAndReload(d.channel, DEFAULT_CONFIG, readBuiltScript(built())),
    /not the one that was copied \(b1d2c3e4\)/,
  );
});

test("037/D5, Q4: an old script, none installed and none running are told apart, and only the first reloads", async () => {
  const old = stub({ reload: "refused outdated" });
  assert.deepEqual(await installAndReload(old.channel, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "reload",
    result: { kind: "refused", reason: "script is outdated" },
  });
  // no answer to the ping, and no script file before the copy
  const none = stub({ ping: { reply: "none" }, installed: false });
  assert.deepEqual(await installAndReload(none.channel, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "not-installed",
  });
  // no answer, with a script file there: the app does not run it (or it is older than version 4)
  const silent = stub({ ping: { reply: "none" } });
  assert.deepEqual(await installAndReload(silent.channel, DEFAULT_CONFIG, readBuiltScript(built())), {
    kind: "copied",
    why: "not-running",
  });
  assert.deepEqual(none.order(), ["ping"]);
  assert.deepEqual(silent.order(), ["ping"]);
});

test("037/D5: --no-reload does not even open the port", async () => {
  const d = stub();
  assert.deepEqual(await installAndReload(d.channel, DEFAULT_CONFIG, readBuiltScript(built()), { reload: false }), {
    kind: "copied",
    why: "no-reload",
  });
  assert.deepEqual(d.midi.state.opened, []);
  assert.deepEqual(d.order(), []);
});

test("037/D4: cli: script reload prints the ready line and the note; a failure exits 1; install exits 1 when the reload failed", async () => {
  const ok = await cli(stub({ others: 1 }).device, "reload");
  assert.equal(ok.code, 0);
  assert.equal(
    ok.stdout,
    "Script reloaded: [mpc-mate] script 4 ready b1d2c3e4\nA reload loads every unsigned script on the MPC again, not only this one.\n",
  );
  const alone = await cli(stub({ others: 0 }).device, "reload");
  assert.equal(alone.stdout, "Script reloaded: [mpc-mate] script 4 ready b1d2c3e4\n");
  const none = await cli(stub({ ready: [] }).device, "reload");
  assert.equal(none.code, 1);
  assert.match(none.stderr, /did not report within 30 seconds/);
  const installed = await cli(stub({ ready: [] }).device, "install", built());
  assert.equal(installed.code, 1);
  assert.match(installed.stdout, /^Copied hello to the MPC\./);
  assert.match(installed.stderr, /did not report within 30 seconds/);
  const busy = await cli(stub({ reload: "refused playing" }).device, "install", built());
  assert.equal(busy.code, 0, "a busy MPC is no failure of the install");
  assert.match(busy.stdout, /Not reloaded: MPC is playing/);
  const failed = await cli(stub({ ready: ["reload failed second"] }).device, "reload");
  assert.equal(failed.code, 1);
  assert.match(failed.stderr, /could not switch the setting/);
});

test("035/D1: reload and install without the cable name it and change nothing", async () => {
  for (const argv of [["reload"], ["install", built()]]) {
    const mpc = device({ openError: { kind: "noCable" } });
    const r = await cli(mpc, ...argv);
    assert.equal(r.code, 3, argv[0]);
    assert.match(r.stderr, /plug in the USB cable/);
    assert.equal(mpc.calls.length, 0, `${argv[0]}: nothing copied`);
  }
});

test("037/D2: a built script without its BUILD_ID line is refused by install", () => {
  const file = built();
  writeFileSync(file, "print(1)\n");
  assert.throws(() => readBuiltScript(file), /is not a built script/);
});

test("037/D3: otherScripts counts the folders of other scripts, also with a space in the path", async () => {
  const mpc = device();
  put(mpc, `${OURS}/hello.lua`);
  put(mpc, `${DEVICES}/Other Controller/a.lua`);
  put(mpc, `${DEVICES}/second/a.lua`);
  assert.equal(await otherScripts(mpc.run, DEFAULT_CONFIG), 2);
});
