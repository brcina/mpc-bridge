/** Builds a Lua device script without a device: check the `.ini` for silent refusals, put the identifier of the source into the script. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { checkIni, readable, readUtf8, ScriptError } from "../../src/script.ts";

export type SyntaxResult = { ok: true } | { ok: false; message: string } | { skipped: true };
export type SyntaxCheck = (code: Buffer) => SyntaxResult;

export interface BuildOptions {
  source: string;
  outDir: string;
  syntaxCheck?: SyntaxCheck;
}

export interface BuildResult {
  luaPath: string;
  iniPath: string;
  buildId: string;
  bytes: number;
  warnings: string[];
}

/** The line of the script that the build fills with the identifier of the source (037/D7). */
const BUILD_ID_LINE = /^local BUILD_ID = "[^"\n]*"/m;

/** `luac -p` when a Lua compiler is installed; without one the check is skipped. */
export function luacCheck(code: Buffer): SyntaxResult {
  for (const bin of ["luac5.4", "luac"]) {
    const run = spawnSync(bin, ["-p", "-"], { input: code, encoding: "utf8" });
    if (run.error) continue;
    return run.status === 0 ? { ok: true } : { ok: false, message: run.stderr.trim() };
  }
  return { skipped: true };
}

/** The same path, or the same file through a link (the output folder or the source may be one). */
function sameFile(a: string, b: string): boolean {
  if (resolve(a) === resolve(b)) return true;
  try {
    const x = statSync(a);
    const y = statSync(b);
    return x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

export function buildScript(opts: BuildOptions): BuildResult {
  if (!opts.source.endsWith(".lua")) throw new ScriptError(`${opts.source}: the source must be a .lua file.`);
  const name = basename(opts.source, ".lua");
  const luaName = `${name}.lua`;
  const templatePath = join(dirname(opts.source), `${name}.ini.in`);
  if (!existsSync(opts.source)) throw new ScriptError(`${opts.source}: not found.`);
  if (!existsSync(templatePath))
    throw new ScriptError(`${templatePath}: not found; the .ini template sits next to the source.`);

  const template = readUtf8(templatePath);
  const checked = checkIni(template, templatePath, luaName);
  if (checked.problems.length) throw new ScriptError(checked.problems.join("\n"));

  const lua = readable(opts.source, () => readFileSync(opts.source));
  if (lua.length === 0) throw new ScriptError(`${opts.source}: is empty.`);
  if (lua.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))) {
    throw new ScriptError(`${opts.source}: starts with a byte order mark (BOM); save it without.`);
  }
  const luaPath = join(opts.outDir, luaName);
  if (sameFile(luaPath, opts.source)) {
    throw new ScriptError(`${luaPath} would overwrite the source: choose another folder.`);
  }
  const warnings: string[] = [...checked.warnings];
  const syntax = (opts.syntaxCheck ?? luacCheck)(lua);
  if ("skipped" in syntax) warnings.push("No Lua compiler (luac) found: the syntax was not checked.");
  else if (!syntax.ok) throw new ScriptError(`syntax error: ${syntax.message.replace(/stdin:/g, `${opts.source}:`)}`);

  if (!BUILD_ID_LINE.test(lua.toString("latin1"))) {
    throw new ScriptError(`${opts.source}: no line \`local BUILD_ID = "..."\`; script install could not tell which text runs.`);
  }
  const buildId = createHash("sha256").update(lua).digest("hex").slice(0, 8);
  // latin1 both ways keeps every byte of the source as it is, also one that is no UTF-8
  const built = Buffer.from(lua.toString("latin1").replace(BUILD_ID_LINE, `local BUILD_ID = "${buildId}"`), "latin1");
  const iniPath = join(opts.outDir, `${name}.ini`);

  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(luaPath, built);
  writeFileSync(iniPath, template);
  return {
    luaPath,
    iniPath,
    buildId,
    bytes: built.length,
    warnings,
  };
}
