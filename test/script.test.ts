import { noMidi } from "./helpers.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runCli } from "../src/cli.ts";
import { describeRefusal } from "../src/messages.ts";
import { checkIni, ScriptError } from "../src/script.ts";
import { buildScript, type SyntaxCheck } from "../tools/script/build.ts";

const LUA = [
  "-- a comment",
  'local BUILD_ID = "dev" -- set by the build',
  "local x = 1",
  "  if x then",
  "    print('hi')   ",
  "  end",
  "",
].join("\n");
const INI = [
  "[info]",
  "device=Test",
  "manufacturer=Test",
  "input=Port A,Port B",
  "output=Port A,Port B",
  "script=hello.lua",
  "scriptVersion=1.0",
  "",
].join("\n");
const ok: SyntaxCheck = () => ({ ok: true });
const id = (lua: string) => createHash("sha256").update(lua).digest("hex").slice(0, 8);
const built = (lua: string) => lua.replace('local BUILD_ID = "dev"', `local BUILD_ID = "${id(lua)}"`);

function folder(lua = LUA, ini = INI): { dir: string; source: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-script-"));
  const source = join(dir, "hello.lua");
  writeFileSync(source, lua);
  writeFileSync(join(dir, "hello.ini.in"), ini);
  return { dir, source, out: join(dir, "build") };
}

const throwsScript = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (e) => e instanceof ScriptError && pattern.test(e.message));
const first = (ini: string) => checkIni(ini, "t.ini", "hello.lua").problems[0] ?? "";

test("037/D2: ini check: a good file passes without warnings", () => {
  assert.deepEqual(checkIni(INI, "t.ini", "hello.lua"), { problems: [], warnings: [] });
});

test("037/D2: ini check: a checksum line is refused, missing ports only warn", () => {
  assert.match(first(INI + "checksum=abc\n"), /^t\.ini:8: a checksum line makes the script a signed one/);
  const noPorts = checkIni(INI.replace(/^(input|output)=.*\n/gm, ""), "t.ini", "hello.lua");
  assert.deepEqual(noPorts.problems, []);
  assert.equal(noPorts.warnings.length, 2);
  assert.match(
    noPorts.warnings[0] ?? "",
    /no input= line; the script then loads at the start of the app but not on a rescan/,
  );
});

test("025/D4: ini check: each silent refusal of the loader is named with file and line", () => {
  const bad = (change: (ini: string) => string) => first(change(INI));
  assert.match(
    bad((s) => s.replace("[info]", "; note\n[info]")),
    /^t\.ini:1: the first line must be exactly \[info\]/,
  );
  assert.match(
    bad((s) => s.replace("1.0", "1.2.0")),
    /^t\.ini:7: scriptVersion "1\.2\.0" is not MAJOR\.MINOR/,
  );
  assert.match(
    bad((s) => s.replace("1.0", "1.2")),
    /^t\.ini:7: .*not device-verified/,
  );
  assert.match(
    bad((s) => s.replace("device=Test\n", "")),
    /^t\.ini: missing device=/,
  );
  assert.match(
    bad((s) => s.replace("hello.lua", "other.lua")),
    /^t\.ini:6: script must be hello\.lua/,
  );
  assert.match(
    bad((s) => s.replace("scriptVersion", "# hi\nscriptVersion")),
    /^t\.ini:7: only ; starts a comment/,
  );
  assert.match(
    bad((s) => s.replace("device=Test", "devce=Test")),
    /^t\.ini:2: unknown key "devce"/,
  );
  assert.match(
    bad((s) => s + "[other]\n"),
    /^t\.ini:8: unexpected section \[other\]/,
  );
});

test("025/D4: ini check: a ; comment line is fine, a duplicate or a spaced line is not, input and output may repeat", () => {
  assert.deepEqual(checkIni(INI.replace("device=", "; Info\ndevice="), "t.ini", "hello.lua").problems, []);
  assert.deepEqual(checkIni(INI.replace("input=", "input=A\ninput="), "t.ini", "hello.lua").problems, []);
  assert.match(first(INI + "scriptVersion=1.0\n"), /^t\.ini:8: duplicate key scriptVersion \(first at line 7\)/);
  assert.match(first(INI.replace("scriptVersion=1.0", "scriptVersion = 1.0")), /^t\.ini:7: not key=value/);
  assert.match(
    first(INI.replace("script=hello.lua", "script=hello.lua ")),
    /^t\.ini:6: the value of script has leading/,
  );
  assert.match(first("\ufeff" + INI), /^t\.ini:1: the first line must be exactly \[info\]/);
  assert.match(first(INI.replace("device=", "dev2=")), /unknown key "dev2"/);
});

test("037/D1, D7: build: copies the source with the identifier of the source, the template as it is", () => {
  const { source, dir, out } = folder();
  const run = () => buildScript({ source, outDir: out, syntaxCheck: ok });
  const r = run();
  assert.equal(r.buildId, id(LUA));
  assert.equal(readFileSync(r.luaPath, "utf8"), built(LUA));
  assert.equal(readFileSync(r.iniPath, "utf8"), INI);
  assert.equal(r.bytes, Buffer.byteLength(built(LUA)));
  assert.equal(readFileSync(source, "utf8"), LUA);
  assert.equal(readFileSync(join(dir, "hello.ini.in"), "utf8"), INI);
  const bytes = [readFileSync(r.luaPath), readFileSync(r.iniPath)];
  const again = run();
  assert.deepEqual([readFileSync(again.luaPath), readFileSync(again.iniPath)], bytes);
});

test("037/D7: build: the same source gives the same identifier, another source another", () => {
  const { source, out } = folder();
  const a = buildScript({ source, outDir: out, syntaxCheck: ok });
  writeFileSync(source, LUA + "-- changed\n");
  const b = buildScript({ source, outDir: out, syntaxCheck: ok });
  assert.notEqual(a.buildId, b.buildId);
  assert.equal(b.buildId, id(LUA + "-- changed\n"));
});

test("037/D7: build: a source without the BUILD_ID line is an error and writes nothing", () => {
  const f = folder("print('x')\n");
  throwsScript(() => buildScript({ source: f.source, outDir: f.out, syntaxCheck: ok }), /no line `local BUILD_ID/);
  assert.equal(existsSync(f.out), false);
});

test("037/D2: build: a checksum in the template is refused, missing ports warn", () => {
  const signed = folder(LUA, INI + "checksum=" + "a".repeat(64) + "\n");
  throwsScript(() => buildScript({ source: signed.source, outDir: signed.out, syntaxCheck: ok }), /a checksum line/);
  const lone = folder(LUA, INI.replace(/^(input|output)=.*\n/gm, ""));
  const r = buildScript({ source: lone.source, outDir: lone.out, syntaxCheck: ok });
  assert.equal(r.warnings.filter((w) => /not on a rescan/.test(w)).length, 2);
});

test("025/D2: build: every failure leaves the output folder untouched", () => {
  const cases: [string, () => ReturnType<typeof folder>, Partial<Parameters<typeof buildScript>[0]>, RegExp][] = [
    ["bad ini", () => folder(LUA, INI.replace("1.0", "1.2.0")), {}, /scriptVersion "1\.2\.0"/],
    ["empty source", () => folder(""), {}, /hello\.lua: is empty/],
    [
      "syntax error",
      () => folder(),
      { syntaxCheck: () => ({ ok: false, message: "luac5.4: stdin:4: boom" }) },
      /syntax error: luac5\.4: .*hello\.lua:4: boom/,
    ],
    [
      "no template",
      () => {
        const f = folder();
        return { ...f, source: join(f.dir, "other.lua") };
      },
      {},
      /other\.lua: not found/,
    ],
  ];
  for (const [label, make, extra, pattern] of cases) {
    const f = make();
    assert.throws(
      () => buildScript({ source: f.source, outDir: f.out, syntaxCheck: ok, ...extra }),
      (e) => e instanceof ScriptError && pattern.test(e.message),
      label,
    );
    assert.equal(existsSync(f.out), false, `${label}: nothing written`);
  }
});

test("025/D2: build: a source that is not .lua and a missing template are named", () => {
  const f = folder();
  throwsScript(() => buildScript({ source: join(f.dir, "hello.txt"), outDir: f.out }), /must be a \.lua file/);
  writeFileSync(join(f.dir, "lone.lua"), "print(1)\n");
  throwsScript(() => buildScript({ source: join(f.dir, "lone.lua"), outDir: f.out }), /lone\.ini\.in: not found/);
});

test("025/Q2: build: without a Lua compiler the build goes on and warns", () => {
  const { source, out } = folder();
  const r = buildScript({ source, outDir: out, syntaxCheck: () => ({ skipped: true }) });
  assert.match(r.warnings[0] ?? "", /syntax was not checked/);
});

test("025/D2: build: the output may not overwrite the source, not even through a link", () => {
  const { source, dir } = folder();
  throwsScript(() => buildScript({ source, outDir: dir, syntaxCheck: ok }), /would overwrite the source/);
  const link = join(dir, "link");
  symlinkSync(dir, link, "dir");
  throwsScript(() => buildScript({ source, outDir: link, syntaxCheck: ok }), /would overwrite the source/);
  assert.equal(readFileSync(source, "utf8"), LUA);
});

test("025/D2: build: a template that is not valid UTF-8, or a source that is a folder, is an error naming the path", () => {
  const bad = folder();
  writeFileSync(join(bad.dir, "hello.ini.in"), Buffer.from([0x5b, 0x69, 0x6e, 0x66, 0x6f, 0x5d, 0x0a, 0xe9]));
  throwsScript(
    () => buildScript({ source: bad.source, outDir: bad.out, syntaxCheck: ok }),
    /hello\.ini\.in: not valid UTF-8/,
  );
  const asDir = folder();
  mkdirSync(join(asDir.dir, "dir.lua"));
  writeFileSync(join(asDir.dir, "dir.ini.in"), INI.replace("hello.lua", "dir.lua"));
  throwsScript(
    () => buildScript({ source: join(asDir.dir, "dir.lua"), outDir: asDir.out, syntaxCheck: ok }),
    /dir\.lua: is a folder, not a file/,
  );
  assert.equal(existsSync(bad.out) || existsSync(asDir.out), false);
});

test("025/D2: build: a syntax error names the source file, and luac sees the bytes of the source", () => {
  const { source, out } = folder(["-- one", 'local BUILD_ID = "dev"', "oops oops"].join("\n"));
  let seen: Buffer = Buffer.alloc(0);
  const luac: SyntaxCheck = (code) => {
    seen = code;
    return { ok: false, message: "luac5.4: stdin:3: syntax error near 'oops'" };
  };
  throwsScript(
    () => buildScript({ source, outDir: out, syntaxCheck: luac }),
    /^syntax error: luac5\.4: .*hello\.lua:3/,
  );
  assert.deepEqual(seen, readFileSync(source));
  assert.equal(existsSync(out), false);
});

test("025/D2, D4: build: a BOM in the template or the source is refused, not dropped", () => {
  const withBom = folder(LUA, "\ufeff" + INI);
  throwsScript(
    () => buildScript({ source: withBom.source, outDir: withBom.out, syntaxCheck: ok }),
    /hello\.ini\.in:1: the first line must be exactly \[info\]/,
  );
  const bomSource = folder("\ufeff" + LUA);
  throwsScript(
    () => buildScript({ source: bomSource.source, outDir: bomSource.out, syntaxCheck: ok }),
    /hello\.lua: starts with a byte order mark/,
  );
  assert.equal(existsSync(withBom.out) || existsSync(bomSource.out), false);
});

/** Runs `npm run build-script` in a folder that looks like the repo. */
function buildCommand(lua: string | undefined, env = process.env) {
  const dir = mkdtempSync(join(tmpdir(), "mpc-mate-script-"));
  mkdirSync(join(dir, "src", "mpc"), { recursive: true });
  if (lua !== undefined) writeFileSync(join(dir, "src", "mpc", "mpcmate.lua"), lua);
  writeFileSync(join(dir, "src", "mpc", "mpcmate.ini.in"), INI.replace("hello.lua", "mpcmate.lua"));
  const tool = fileURLToPath(new URL("../tools/build-script.ts", import.meta.url));
  return { dir, ...spawnSync(process.execPath, [tool], { cwd: dir, encoding: "utf8", env }) };
}

test("041/D2: build-script writes the pair into build/ and prints the identifier", () => {
  const r = buildCommand(LUA);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Built build\/mpcmate\.lua \(\d+ bytes\) and build\/mpcmate\.ini\nidentifier [0-9a-f]{8}\n$/);
  assert.ok(r.stdout.includes(id(LUA)));
  assert.equal(readFileSync(join(r.dir, "build", "mpcmate.lua"), "utf8"), built(LUA));
});

test("041/D2: build-script ends with exit code 1 and the reason, and writes nothing", () => {
  const r = buildCommand(undefined);
  assert.equal(r.status, 1);
  assert.equal(r.stderr, "src/mpc/mpcmate.lua: not found.\n");
  assert.equal(existsSync(join(r.dir, "build")), false);
});

test("025/Q2: build-script without a Lua compiler warns on stderr and still builds", () => {
  const r = buildCommand(LUA, { PATH: mkdtempSync(join(tmpdir(), "mpc-mate-empty-")) });
  assert.equal(r.status, 0);
  assert.match(r.stderr, /syntax was not checked/);
});

test("041/D1, D2: script deploy and script build are unknown commands", async () => {
  for (const old of ["deploy", "build"]) {
    let stderr = "";
    const run = async () => {
      throw new Error("must not touch the device");
    };
    const code = await runCli(
      ["script", old, "x.lua"],
      { run, midi: noMidi, now: () => new Date(), env: {} },
      { stdout: () => {}, stderr: (s) => (stderr += s) },
    );
    assert.equal(code, 2);
    assert.match(stderr, new RegExp(`unknown command '${old}'`));
  }
});

test("041/D4: the help for a missing, silent or outdated script names the command with its file", () => {
  for (const reason of ["script not installed", "script does not answer", "script is outdated"] as const)
    assert.match(describeRefusal({ code: "state", reason }, "cli"), /mpc-mate script install <file> --restart/);
});

test("041/D4: every text of the tool that names script install names the file", () => {
  const src = fileURLToPath(new URL("../src/", import.meta.url));
  for (const file of readdirSync(src).filter((f) => f.endsWith(".ts"))) {
    const text = readFileSync(join(src, file), "utf8");
    assert.doesNotMatch(text, /script (deploy|build)\b/, file);
    assert.doesNotMatch(text, /mpc-mate script install (?!<file>|\$\{quoted\})/, file);
  }
});

test("037/D7: build: a source that is not UTF-8 is copied byte for byte, with the identifier in place", () => {
  const bytes = Buffer.concat([Buffer.from('local BUILD_ID = "dev"\n-- '), Buffer.from([0xff, 0xe9, 0x0a])]);
  const { source, out } = folder();
  writeFileSync(source, bytes);
  const r = buildScript({ source, outDir: out, syntaxCheck: ok });
  const written = readFileSync(r.luaPath);
  assert.deepEqual(written.subarray(written.length - 3), Buffer.from([0xff, 0xe9, 0x0a]));
  assert.match(written.toString("latin1"), new RegExp(`^local BUILD_ID = "${r.buildId}"`));
});
