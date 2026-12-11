import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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

test("025/D3: minify: comments, blank lines, indentation and trailing whitespace go, code stays", () => {
  assert.equal(minifyLua(LUA, "hello.lua"), MINIFIED);
  assert.equal(
    minifyLua("a = 1 -- trailing comment stays\r\nb = 2\r\n", "x.lua"),
    "a = 1 -- trailing comment stays\nb = 2\n",
  );
});

test("025/Q3: minify: long strings and long comments are refused with file and line", () => {
  throwsScript(() => minifyLua("a = 1\nb = [[text]]\n", "x.lua"), /^x\.lua:2: \[\[ is not supported: long strings/);
  throwsScript(() => minifyLua("--[==[\nnote\n]==]\n", "x.lua"), /^x\.lua:1: long comments/);
  throwsScript(() => minifyLua("-- only\n\n", "x.lua"), /no code/);
});

test("025/D4: ini check: a good template and a good artifact pass", () => {
  assert.deepEqual(checkIni(INI, "t.ini.in", "template", "hello.lua"), []);
  const artifact = INI.replace("PLACEHOLDER", "a".repeat(64));
  assert.deepEqual(checkIni(artifact, "t.ini", "artifact", "hello.lua"), []);
});

test("025/D4: ini check: each silent refusal of the loader is named with file and line", () => {
  const bad = (change: (ini: string) => string, mode: "template" | "artifact" = "template") =>
    checkIni(change(INI), "t.ini", mode, "hello.lua")[0] ?? "";
  assert.match(
    bad((s) => s.replace("[info]", "; note\n[info]")),
    /^t\.ini:1: the first line must be exactly \[info\]/,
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
    bad((s) => s.replace("scriptVersion", "# hi\nscriptVersion")),
    /^t\.ini:5: only ; starts a comment/,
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

test("025/D5: salt: from a file, from MPC_SALT, the flag first, a trailing newline ignored", () => {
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

test("025/D5: salt: missing, wrong length, non-ASCII and open permissions are errors without the value", () => {
  throwsScript(() => readSalt(tempEnv()), /No salt found.*MPC_SALT.*--salt-file/s);
  const short = SALT.slice(1);
  assert.throws(
    () => readSalt({ MPC_SALT: short }),
    (e) => e instanceof ScriptError && /35 characters, expected 36/.test(e.message) && !e.message.includes(short),
  );
  throwsScript(() => readSalt({ MPC_SALT: "ä".repeat(36) }), /printable ASCII/);
  assert.throws(
    () => readSalt({}, saltFile(SALT, 0o644)),
    (e) => e instanceof ScriptError && /mode 644\); chmod 600/.test(e.message) && !e.message.includes(SALT),
  );
});

test("025/D2, D6: build: signs the minified script, leaves source and template alone, byte-identical on repeat", () => {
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

test("025/D6: build: a second run with another script overwrites the pair", () => {
  const { source, out } = folder();
  buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  writeFileSync(source, "print('two')\n");
  const r = buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  assert.equal(readFileSync(r.luaPath, "utf8"), "print('two')\n");
  assert.equal(r.checksum, sum("print('two')\n"));
});

test("025/D2: build: every failure leaves the output folder untouched", () => {
  const env = { MPC_SALT: SALT };
  const cases: [string, () => ReturnType<typeof folder>, Partial<Parameters<typeof buildScript>[0]>, RegExp][] = [
    ["bad ini", () => folder(LUA, INI.replace("1.0", "1.2.0")), {}, /scriptVersion "1\.2\.0"/],
    ["long string", () => folder("a = [[x]]\n"), {}, /long strings/],
    [
      "syntax error",
      () => folder(),
      { syntaxCheck: () => ({ ok: false, message: "luac5.4: stdin:2: boom" }) },
      /syntax error: luac5\.4: .*hello\.lua:4: boom/,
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

test("025/D2: build: a source that is not .lua and a missing template are named", () => {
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

test("025/Q2: build: without a Lua compiler the build goes on and warns", () => {
  const { source, out } = folder();
  const r = buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: () => ({ skipped: true }) });
  assert.match(r.warnings[0] ?? "", /syntax was not checked/);
});

test("025/D4: ini check: a ; comment line like Akai's own scripts is fine, a duplicate or a spaced line is not", () => {
  const check = (ini: string) => checkIni(ini, "t.ini", "template", "hello.lua");
  assert.deepEqual(check(INI.replace("device=", "; Info about this file\ndevice=")), []);
  assert.match(
    check(INI + "scriptVersion=1.0\n")[0] ?? "",
    /^t\.ini:7: duplicate key scriptVersion \(first at line 5\)/,
  );
  assert.match(check(INI.replace("scriptVersion=1.0", "scriptVersion = 1.0"))[0] ?? "", /^t\.ini:5: not key=value/);
  assert.match(
    check(INI.replace("script=hello.lua", "script=hello.lua "))[0] ?? "",
    /^t\.ini:4: the value of script has leading/,
  );
  assert.match(check("\ufeff" + INI)[0] ?? "", /^t\.ini:1: the first line must be exactly \[info\]/);
  assert.match(check(" " + INI)[0] ?? "", /exactly \[info\]/);
  assert.deepEqual(check(INI.replace("checksum=", "input=A\ninput=B\nchecksum=")), []);
});

test("025/D3: minify: a backslash at the end of a line is refused, an even number is not", () => {
  throwsScript(() => minifyLua('s = "abc\\\n  def"\n', "x.lua"), /^x\.lua:1: a backslash or \\z at the end of a line/);
  assert.equal(minifyLua('s = "C:\\\\"\n', "x.lua"), 's = "C:\\\\"\n');
});

test("025/D2: build: the output may not overwrite the source", () => {
  const { source, dir } = folder();
  throwsScript(
    () => buildScript({ source, outDir: dir, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /would overwrite the source/,
  );
  assert.equal(readFileSync(source, "utf8"), LUA);
});

test("025/D2: build: a syntax error is reported with the line of the source, not of the minified text", () => {
  const { source, out } = folder(["-- one", "", "", "local a = 1", "", "oops oops"].join("\n"));
  const luac: SyntaxCheck = () => ({ ok: false, message: "luac5.4: stdin:2: syntax error near 'oops'" });
  throwsScript(
    () => buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: luac }),
    /syntax error: luac5\.4: .*hello\.lua:6: syntax error near 'oops'/,
  );
  assert.equal(existsSync(out), false);
});

test("025/D2: build: input that is not valid UTF-8 or not a file is an error naming the path", () => {
  const bytes = folder();
  writeFileSync(bytes.source, Buffer.from([0x70, 0x72, 0x69, 0x6e, 0x74, 0x28, 0x22, 0xe9, 0x22, 0x29]));
  throwsScript(
    () => buildScript({ source: bytes.source, outDir: bytes.out, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /hello\.lua: not valid UTF-8/,
  );
  const asDir = folder();
  mkdirSync(join(asDir.dir, "dir.lua"));
  writeFileSync(join(asDir.dir, "dir.ini.in"), INI.replace("hello.lua", "dir.lua"));
  throwsScript(
    () =>
      buildScript({ source: join(asDir.dir, "dir.lua"), outDir: asDir.out, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /dir\.lua: is a folder, not a file/,
  );
  assert.equal(existsSync(bytes.out), false);
});

test("025/D5: salt: MPC_SALT beats the config folder, an empty MPC_SALT counts as unset, a missing flag file is a ScriptError", () => {
  const env = tempEnv({ MPC_SALT: "y".repeat(36) });
  const home = join(env.XDG_CONFIG_HOME!, "mpc-bridge");
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, "salt"), SALT, { mode: 0o600 });
  assert.equal(readSalt(env).toString(), "y".repeat(36));
  assert.equal(readSalt({ ...env, MPC_SALT: "" }).toString(), SALT);
  throwsScript(() => readSalt(env, join(home, "missing")), /missing: not found/);
});

test("025/D5: build: the salt is in no written file and in no error message", () => {
  const { source, out } = folder();
  const r = buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: ok });
  assert.ok(!readFileSync(r.luaPath, "latin1").includes(SALT));
  assert.ok(!readFileSync(r.iniPath, "latin1").includes(SALT));
  const odd = "é".repeat(36);
  assert.throws(
    () => readSalt({ MPC_SALT: odd }),
    (e) => e instanceof ScriptError && !e.message.includes(odd),
  );
});

test("025/D2: build: an unclosed block is reported at the source lines, also inside 'to close at line N'", () => {
  const luac =
    (message: string): SyntaxCheck =>
    () => ({ ok: false, message });
  const run = (lua: string, message: string) => {
    const { source, out } = folder(lua);
    return () => buildScript({ source, outDir: out, env: { MPC_SALT: SALT }, syntaxCheck: luac(message) });
  };
  throwsScript(
    run(
      "-- a\n-- b\n-- c\nfunction f()\n",
      "luac5.4: stdin:2: 'end' expected (to close 'function' at line 1) near <eof>",
    ),
    /hello\.lua:5: 'end' expected \(to close 'function' at line 4\) near <eof>/,
  );
  throwsScript(
    run(
      "-- a\n-- b\n-- c\nx = 1\nif x then\n",
      "luac5.4: stdin:3: 'end' expected (to close 'if' at line 2) near <eof>",
    ),
    /hello\.lua:6: 'end' expected \(to close 'if' at line 5\) near <eof>/,
  );
});

test("025/D2, D4: build: a BOM in the template or the source is refused, not dropped", () => {
  const withBom = folder(LUA, "﻿" + INI);
  throwsScript(
    () => buildScript({ source: withBom.source, outDir: withBom.out, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /hello\.ini\.in:1: the first line must be exactly \[info\]/,
  );
  const bomSource = folder("﻿" + LUA);
  throwsScript(
    () => buildScript({ source: bomSource.source, outDir: bomSource.out, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /hello\.lua: starts with a byte order mark/,
  );
  assert.equal(existsSync(withBom.out) || existsSync(bomSource.out), false);
});

test("025/D2: build: an output folder that is a link to the source folder is refused", () => {
  const { source, dir } = folder();
  const link = join(dir, "link");
  symlinkSync(dir, link, "dir");
  throwsScript(
    () => buildScript({ source, outDir: link, env: { MPC_SALT: SALT }, syntaxCheck: ok }),
    /would overwrite the source/,
  );
  assert.equal(readFileSync(source, "utf8"), LUA);
});

test("025/D3: minify: a \\z at the end of a line continues a string too", () => {
  throwsScript(() => minifyLua('s = "a\\z\n  -- b"\n', "x.lua"), /^x\.lua:1: a backslash or \\z at the end of a line/);
  assert.equal(minifyLua('s = "a\\\\z"\n', "x.lua"), 's = "a\\\\z"\n');
});

test("025/D4: ini check: an unknown key with digits is named as such; 025/D5: a folder as salt file is not a salt file", () => {
  assert.match(
    checkIni(INI.replace("device=", "dev2="), "t.ini", "template", "hello.lua")[0] ?? "",
    /unknown key "dev2"/,
  );
  throwsScript(() => readSalt({}, mkdtempSync(join(tmpdir(), "mpc-bridge-salt-"))), /is not a file/);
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

test("025/D1, D5: cli: script build prints the result, never the salt, and needs no device", async () => {
  const { source, out } = folder();
  const r = await cli(["script", "build", source, "--out", out], { MPC_SALT: SALT });
  assert.equal(r.code, 0);
  assert.match(r.stdout, /^Built .*hello\.lua \(\d+ bytes, source \d+\) and .*hello\.ini\nchecksum [0-9a-f]{64}\n$/);
  assert.ok(r.stdout.includes(sum(MINIFIED)));
  assert.ok(!(r.stdout + r.stderr).includes(SALT));
});

test("025/D4, D5: cli: errors exit 1 with the message, the salt stays out of every output", async () => {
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

test("025/Q2: cli: a missing syntax compiler warns on stderr and still builds", async () => {
  const { source, out } = folder();
  const r = await cli(["script", "build", source, "--out", out], { MPC_SALT: SALT }, () => ({ skipped: true }));
  assert.equal(r.code, 0);
  assert.match(r.stderr, /syntax was not checked/);
});
