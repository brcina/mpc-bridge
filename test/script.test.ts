import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli } from "../src/cli.ts";
import { buildScript, checkIni, minifyLua, readSalt, ScriptError, type SyntaxCheck } from "../src/script.ts";
import { tempEnv } from "./helpers.ts";

// 36 plain ASCII characters, made up for the tests
const SALT = "test-salt-0123456789-abcdefghijklmno";
const LUA = ["-- a comment", "", "local x = 1", "  if x then", "    print('hi')   ", "  end", ""].join("\n");
const MINIFIED = "local x = 1\nif x then\nprint('hi')\nend\n";
const INI = [
  "[info]",
  "device=Test",
  "manufacturer=Test",
  "script=hello.lua",
  "scriptVersion=1.0",
  "checksum=PLACEHOLDER",
  "",
].join("\n");
const ok: SyntaxCheck = () => ({ ok: true });
const sum = (lua: string, salt = SALT) => createHash("sha256").update(lua).update(salt).digest("hex");

function folder(lua = LUA, ini = INI): { dir: string; source: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "mpc-bridge-script-"));
  const source = join(dir, "hello.lua");
  writeFileSync(source, lua);
  writeFileSync(join(dir, "hello.ini.in"), ini);
  return { dir, source, out: join(dir, "build") };
}

function saltFile(content = SALT, mode = 0o600): string {
  const file = join(mkdtempSync(join(tmpdir(), "mpc-bridge-salt-")), "salt");
  writeFileSync(file, content);
  chmodSync(file, mode);
  return file;
}

const throwsScript = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (e) => e instanceof ScriptError && pattern.test(e.message));

test("minify: comments, blank lines, indentation and trailing whitespace go, code stays", () => {
  assert.equal(minifyLua(LUA, "hello.lua"), MINIFIED);
  assert.equal(
    minifyLua("a = 1 -- trailing comment stays\r\nb = 2\r\n", "x.lua"),
    "a = 1 -- trailing comment stays\nb = 2\n",
  );
});

test("minify: long strings and long comments are refused with file and line", () => {
  throwsScript(() => minifyLua("a = 1\nb = [[text]]\n", "x.lua"), /^x\.lua:2: long strings/);
  throwsScript(() => minifyLua("--[==[\nnote\n]==]\n", "x.lua"), /^x\.lua:1: long comments/);
  throwsScript(() => minifyLua("-- only\n\n", "x.lua"), /no code/);
});

test("ini check: a good template and a good artifact pass", () => {
  assert.deepEqual(checkIni(INI, "t.ini.in", "template", "hello.lua"), []);
  const artifact = INI.replace("PLACEHOLDER", "a".repeat(64));
  assert.deepEqual(checkIni(artifact, "t.ini", "artifact", "hello.lua"), []);
});

test("ini check: each silent refusal of the loader is named with file and line", () => {
  const bad = (change: (ini: string) => string, mode: "template" | "artifact" = "template") =>
    checkIni(change(INI), "t.ini", mode, "hello.lua")[0] ?? "";
  assert.match(
    bad((s) => s.replace("[info]", "; note\n[info]")),
    /^t\.ini:1: the first line must be \[info\]/,
  );
  assert.match(
    bad((s) => s.replace("1.0", "1.2.0")),
    /^t\.ini:5: scriptVersion "1\.2\.0" is not MAJOR\.MINOR/,
  );
  assert.match(
    bad((s) => s.replace("1.0", "1.2")),
    /^t\.ini:5: .*not device-verified/,
  );
  assert.match(
    bad((s) => s.replace("device=Test\n", "")),
    /^t\.ini: missing device=/,
  );
  assert.match(
    bad((s) => s.replace("hello.lua", "other.lua")),
    /^t\.ini:4: script must be hello\.lua/,
  );
  assert.match(
    bad((s) => s.replace("scriptVersion", "; hi\nscriptVersion")),
    /^t\.ini:5: comment lines/,
  );
  assert.match(
    bad((s) => s.replace("device=Test", "devce=Test")),
    /^t\.ini:2: unknown key "devce"/,
  );
  assert.match(
    bad((s) => s + "[other]\n"),
    /^t\.ini:7: unexpected section \[other\]/,
  );
  assert.match(
    bad((s) => s.replace("PLACEHOLDER", "abc")),
    /^t\.ini:6: checksum must be PLACEHOLDER/,
  );
  assert.match(
    bad((s) => s, "artifact"),
    /^t\.ini:6: checksum is not 64 lowercase hex/,
  );
});

test("salt: from a file, from MPC_SALT, the flag first, a trailing newline ignored", () => {
  assert.equal(readSalt({}, saltFile()).toString(), SALT);
  assert.equal(readSalt({}, saltFile(SALT + "\n")).toString(), SALT);
  assert.equal(readSalt({ MPC_SALT: SALT }).toString(), SALT);
  assert.equal(readSalt({ MPC_SALT: "x".repeat(36) }, saltFile()).toString(), SALT);
  const env = tempEnv();
  const home = join(env.XDG_CONFIG_HOME!, "mpc-bridge");
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, "salt"), SALT, { mode: 0o600 });
  assert.equal(readSalt(env).toString(), SALT);
});

test("salt: missing, wrong length, non-ASCII and open permissions are errors without the value", () => {
  throwsScript(() => readSalt(tempEnv()), /No salt found.*MPC_SALT.*--salt-file/s);
  const short = SALT.slice(1);
  assert.throws(
    () => readSalt({ MPC_SALT: short }),
    (e) => e instanceof ScriptError && /35 characters, expected 36/.test(e.message) && !e.message.includes(short),
  );
  throwsScript(() => readSalt({ MPC_SALT: "ä".repeat(36) }), /plain ASCII/);
  assert.throws(
    () => readSalt({}, saltFile(SALT, 0o644)),
    (e) => e instanceof ScriptError && /mode 644\); chmod 600/.test(e.message) && !e.message.includes(SALT),
  );
});

test("build: signs the minified script, leaves source and template alone, byte-identical on repeat", () => {
  const { source, dir, out } = folder();
  const run = () => buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  const first = run();
  assert.equal(readFileSync(first.luaPath, "utf8"), MINIFIED);
  assert.equal(first.checksum, sum(MINIFIED));
  assert.equal(readFileSync(first.iniPath, "utf8"), INI.replace("PLACEHOLDER", first.checksum));
  assert.deepEqual([first.sourceBytes, first.artifactBytes], [LUA.length, MINIFIED.length]);
  assert.equal(readFileSync(source, "utf8"), LUA);
  assert.equal(readFileSync(join(dir, "hello.ini.in"), "utf8"), INI);
  const bytes = [readFileSync(first.luaPath), readFileSync(first.iniPath)];
  const second = run();
  assert.deepEqual([readFileSync(second.luaPath), readFileSync(second.iniPath)], bytes);
});

test("build: a second run with another script overwrites the pair", () => {
  const { source, out } = folder();
  buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  writeFileSync(source, "print('two')\n");
  const r = buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  assert.equal(readFileSync(r.luaPath, "utf8"), "print('two')\n");
  assert.equal(r.checksum, sum("print('two')\n"));
});

test("build: every failure leaves the output folder untouched", () => {
  const env = { MPC_SALT: SALT };
  const cases: [string, () => ReturnType<typeof folder>, Partial<Parameters<typeof buildScript>[0]>, RegExp][] = [
    ["bad ini", () => folder(LUA, INI.replace("1.0", "1.2.0")), {}, /scriptVersion "1\.2\.0"/],
    ["long string", () => folder("a = [[x]]\n"), {}, /long strings/],
    [
      "syntax error",
      () => folder(),
      { syntaxCheck: () => ({ ok: false, message: "-:1: boom" }) },
      /syntax error: -:1: boom/,
    ],
    ["no salt", () => folder(), { env: tempEnv() }, /No salt found/],
    [
      "no template",
      () => {
        const f = folder();
        writeFileSync(join(f.dir, "hello.ini.in"), INI);
        return { ...f, source: join(f.dir, "other.lua") };
      },
      {},
      /other\.lua: not found/,
    ],
  ];
  for (const [label, make, extra, pattern] of cases) {
    const f = make();
    assert.throws(
      () => buildScript({ source: f.source, outDir: f.out, env, syntaxCheck: ok, ...extra }),
      (e) => e instanceof ScriptError && pattern.test(e.message),
      label,
    );
    assert.equal(existsSync(f.out), false, `${label}: nothing written`);
  }
});

test("build: a source that is not .lua and a missing template are named", () => {
  const f = folder();
  throwsScript(
    () => buildScript({ source: join(f.dir, "hello.txt"), outDir: f.out, env: { MPC_SALT: SALT } }),
    /must be a \.lua file/,
  );
  writeFileSync(join(f.dir, "lone.lua"), "print(1)\n");
  throwsScript(
    () => buildScript({ source: join(f.dir, "lone.lua"), outDir: f.out, env: { MPC_SALT: SALT } }),
    /lone\.ini\.in: not found/,
  );
});

test("build: without a Lua compiler the build goes on and warns", () => {
  const { source, out } = folder();
  const r = buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: () => ({ skipped: true }) });
  assert.match(r.warnings[0] ?? "", /syntax was not checked/);
});

async function cli(args: string[], env: Record<string, string | undefined>, syntaxCheck: SyntaxCheck = ok) {
  let stdout = "";
  let stderr = "";
  const run = async () => {
    throw new Error("script build must not touch the device");
  };
  const code = await runCli(
    args,
    { run, now: () => new Date(), env, syntaxCheck },
    { stdout: (s) => (stdout += s), stderr: (s) => (stderr += s) },
  );
  return { code, stdout, stderr };
}

test("cli: script build prints the result, never the salt, and needs no device", async () => {
  const { source, out } = folder();
  const r = await cli(["script", "build", source, "--out", out], { MPC_SALT: SALT });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Built .*hello\.lua \(\d+ bytes, source \d+\) and .*hello\.ini\nchecksum [0-9a-f]{64}\n$/);
  assert.ok(r.stdout.includes(sum(MINIFIED)));
  assert.ok(!(r.stdout + r.stderr).includes(SALT));
});

test("cli: errors exit 1 with the message, the salt stays out of every output", async () => {
  const bad = folder(LUA, INI.replace("1.0", "1.2.0"));
  const r = await cli(["script", "build", bad.source, "--out", bad.out], { MPC_SALT: SALT });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /hello\.ini\.in:5: scriptVersion "1\.2\.0"/);
  const noSalt = folder();
  const n = await cli(["script", "build", noSalt.source, "--out", noSalt.out], {
    XDG_CONFIG_HOME: join(noSalt.dir, "none"),
  });
  assert.equal(n.code, 1);
  assert.match(n.stderr, /No salt found/);
  assert.ok(!(r.stdout + r.stderr + n.stdout + n.stderr).includes(SALT));
});

test("cli: a missing syntax compiler warns on stderr and still builds", async () => {
  const { source, out } = folder();
  const r = await cli(["script", "build", source, "--out", out], { MPC_SALT: SALT }, () => ({ skipped: true }));
  assert.equal(r.code, 0);
  assert.match(r.stderr, /syntax was not checked/);
});
