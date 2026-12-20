/** Builds a Lua device script without a device: check the `.ini` for silent refusals, put the identifier of the source into the script. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { localError } from "./errors.ts";

/** A problem with the script or its inputs, worded for the user. */
export class ScriptError extends Error {}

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

const INI_KEYS = new Set(["device", "manufacturer", "script", "scriptVersion", "input", "output"]);
/** The line of the script that `script build` fills with the identifier of the source (037/D7). */
const BUILD_ID_LINE = /^local BUILD_ID = "[^"\n]*"/m;
/** Only versions seen to load on a device; the loader skips others without a word. */
const SCRIPT_VERSIONS = ["1.0"];

/**
 * Everything in an `.ini` the loader might skip silently, as `file:line: problem`. Strict where the loader is unknown.
 * `warnings` are what loads but not on a rescan (no ports).
 */
export function checkIni(text: string, file: string, script: string): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  if (lines[0] !== "[info]") problems.push(`${file}:1: the first line must be exactly [info]`);
  const found = new Map<string, { value: string; line: number }>();
  lines.forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    if (i === 0 || line.trim() === "" || line.startsWith(";")) return;
    if (line.startsWith("#")) return void problems.push(`${at}: only ; starts a comment`);
    if (line.startsWith("[")) return void problems.push(`${at}: unexpected section ${line}, only [info] is read`);
    const m = /^([^=\s]+)=(.*)$/.exec(line);
    if (!m) return void problems.push(`${at}: not key=value (no space before the key or around =)`);
    const [, key = "", value = ""] = m;
    if (key === "checksum") {
      return void problems.push(
        `${at}: a checksum line makes the script a signed one; unsigned scripts have none (037/D1)`,
      );
    }
    if (!INI_KEYS.has(key)) return void problems.push(`${at}: unknown key "${key}"`);
    if (value !== value.trim()) return void problems.push(`${at}: the value of ${key} has leading or trailing space`);
    const first = found.get(key);
    if (first && key !== "input" && key !== "output") {
      return void problems.push(`${at}: duplicate key ${key} (first at line ${first.line})`);
    }
    found.set(key, { value, line: i + 1 });
  });
  for (const key of ["device", "manufacturer", "script", "scriptVersion"]) {
    if (!found.has(key)) problems.push(`${file}: missing ${key}=`);
  }
  const version = found.get("scriptVersion");
  if (version) {
    const at = `${file}:${version.line}`;
    if (!/^\d+\.\d+$/.test(version.value)) {
      problems.push(
        `${at}: scriptVersion "${version.value}" is not MAJOR.MINOR (semver such as 1.2.0 is skipped silently)`,
      );
    } else if (!SCRIPT_VERSIONS.includes(version.value)) {
      problems.push(
        `${at}: scriptVersion "${version.value}" is not device-verified, use ${SCRIPT_VERSIONS.join(" or ")}`,
      );
    }
  }
  const named = found.get("script");
  if (named && named.value !== script) {
    problems.push(`${file}:${named.line}: script must be ${script}, the file the build writes next to this one`);
  }
  for (const key of ["input", "output"]) {
    if (!found.has(key)) {
      warnings.push(`${file}: no ${key}= line; the script then loads at the start of the app but not on a rescan`);
    }
  }
  return { problems, warnings };
}

/** A failed file operation as a `ScriptError` with the path, so it ends the run as an error of the input. */
export function readable<T>(path: string, read: () => T): T {
  try {
    return read();
  } catch (err) {
    const e = localError(err);
    throw new ScriptError(`${path}: ${e?.kind === "local" ? e.problem : "cannot be read"}.`);
  }
}

/** The file as UTF-8 text; invalid bytes are an error, since decoding would replace them without a word. */
export function readUtf8(path: string): string {
  const bytes = readable(path, () => readFileSync(path));
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new ScriptError(`${path}: not valid UTF-8.`);
  }
}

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
    throw new ScriptError(`${luaPath} would overwrite the source: choose another --out folder.`);
  }
  const warnings: string[] = [...checked.warnings];
  const syntax = (opts.syntaxCheck ?? luacCheck)(lua);
  if ("skipped" in syntax) warnings.push("No Lua compiler (luac) found: the syntax was not checked.");
  else if (!syntax.ok) throw new ScriptError(`syntax error: ${syntax.message.replace(/stdin:/g, `${opts.source}:`)}`);

  if (!BUILD_ID_LINE.test(lua.toString("latin1"))) {
    throw new ScriptError(`${opts.source}: no line \`local BUILD_ID = "..."\`; deploy could not tell which text runs.`);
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
