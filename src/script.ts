/** Builds a signed Lua device script without a device: minify, check the `.ini` for silent refusals, sign `sha256(lua ‖ salt)`. */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { configFile } from "./config.ts";
import { localError } from "./errors.ts";

/** A problem with the script or its inputs, worded for the user. */
export class ScriptError extends Error {}

export type SyntaxResult = { ok: true } | { ok: false; message: string } | { skipped: true };
export type SyntaxCheck = (code: string) => SyntaxResult;

export interface BuildOptions {
  source: string;
  outDir: string;
  saltFile?: string;
  env: Record<string, string | undefined>;
  syntaxCheck?: SyntaxCheck;
}

export interface BuildResult {
  luaPath: string;
  iniPath: string;
  checksum: string;
  sourceBytes: number;
  artifactBytes: number;
  warnings: string[];
}

const SALT_LENGTH = 36;
const PLACEHOLDER = "PLACEHOLDER";
const INI_KEYS = new Set(["device", "manufacturer", "script", "scriptVersion", "input", "output", "checksum"]);
/** Only versions seen to load on a device; the loader skips others without a word. */
const SCRIPT_VERSIONS = ["1.0"];

/** Strips full-line comments, blank lines, indentation and trailing whitespace; refuses what that cannot handle. */
export function minifyLua(source: string, file: string): string {
  return minify(source, file).text;
}

/** The minified text, and for each of its lines the line it came from (luac reports lines of the minified text). */
function minify(source: string, file: string): { text: string; lines: number[] } {
  const kept: string[] = [];
  const lines: number[] = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    const at = `${file}:${i + 1}`;
    if (/^\s*--\[=*\[/.test(line)) throw new ScriptError(`${at}: long comments (--[[ ]]) are not supported`);
    if (/^\s*(--|$)/.test(line)) return;
    if (/\[=*\[/.test(line)) {
      throw new ScriptError(
        `${at}: [[ is not supported: long strings and long comments, also inside a string or comment`,
      );
    }
    if (/(?<!\\)(\\\\)*\\z?$/.test(line)) {
      throw new ScriptError(`${at}: a backslash or \\z at the end of a line (string continuation) is not supported`);
    }
    kept.push(line.replace(/^\s+/, ""));
    lines.push(i + 1);
  });
  if (kept.length === 0) throw new ScriptError(`${file}: no code, only comments or blank lines`);
  return { text: kept.join("\n") + "\n", lines };
}

/** Everything in an `.ini` the loader might skip silently, as `file:line: problem`. Strict where the loader is unknown. */
export function checkIni(text: string, file: string, mode: "template" | "artifact", script: string): string[] {
  const problems: string[] = [];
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
    if (!INI_KEYS.has(key)) return void problems.push(`${at}: unknown key "${key}"`);
    if (value !== value.trim()) return void problems.push(`${at}: the value of ${key} has leading or trailing space`);
    const first = found.get(key);
    if (first && key !== "input" && key !== "output") {
      return void problems.push(`${at}: duplicate key ${key} (first at line ${first.line})`);
    }
    found.set(key, { value, line: i + 1 });
  });
  for (const key of ["device", "manufacturer", "script", "scriptVersion", "checksum"]) {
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
  const sum = found.get("checksum");
  if (sum) {
    const at = `${file}:${sum.line}`;
    if (mode === "template" && sum.value !== PLACEHOLDER)
      problems.push(`${at}: checksum must be ${PLACEHOLDER} in the template`);
    if (mode === "artifact" && !/^[0-9a-f]{64}$/.test(sum.value))
      problems.push(`${at}: checksum is not 64 lowercase hex digits`);
  }
  return problems;
}

/** The salt: `--salt-file`, else `MPC_SALT`, else `<config folder>/salt`. Never put into a message. */
export function readSalt(env: Record<string, string | undefined>, saltFile?: string): Buffer {
  let raw: string;
  if (saltFile !== undefined) {
    raw = readSaltFile(saltFile);
  } else if (env.MPC_SALT) {
    raw = env.MPC_SALT;
  } else {
    const file = join(dirname(configFile(env)), "salt");
    if (!existsSync(file)) {
      throw new ScriptError(
        `No salt found (looked for ${file}). Read it from your MPC with specs/005-script-signing/tools/find_salt.py, or set MPC_SALT, or pass --salt-file.`,
      );
    }
    raw = readSaltFile(file);
  }
  const salt = raw.replace(/\r?\n$/, "");
  if (salt.length !== SALT_LENGTH)
    throw new ScriptError(`The salt has ${salt.length} characters, expected ${SALT_LENGTH}.`);
  if (!/^[\x20-\x7e]+$/.test(salt)) throw new ScriptError("The salt must be printable ASCII.");
  return Buffer.from(salt, "ascii");
}

function readSaltFile(file: string): string {
  const stat = readable(file, () => statSync(file));
  if (!stat.isFile()) throw new ScriptError(`${file}: is not a file.`);
  const mode = stat.mode;
  if (mode & 0o077) {
    throw new ScriptError(
      `Salt file ${file} is accessible by others (mode ${(mode & 0o777).toString(8)}); chmod 600 it.`,
    );
  }
  return readable(file, () => readFileSync(file)).toString("latin1");
}

/** A failed file operation as a `ScriptError` with the path, so it ends the run as an error of the input. */
function readable<T>(path: string, read: () => T): T {
  try {
    return read();
  } catch (err) {
    const e = localError(err);
    throw new ScriptError(`${path}: ${e?.kind === "local" ? e.problem : "cannot be read"}.`);
  }
}

/** The file as UTF-8 text; invalid bytes are an error, since decoding would replace them without a word. */
function readUtf8(path: string): string {
  const bytes = readable(path, () => readFileSync(path));
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new ScriptError(`${path}: not valid UTF-8.`);
  }
}

/** `luac -p` when a Lua compiler is installed; without one the check is skipped. */
export function luacCheck(code: string): SyntaxResult {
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
  const problems = checkIni(template, templatePath, "template", luaName);
  if (problems.length) throw new ScriptError(problems.join("\n"));

  const sourceText = readUtf8(opts.source);
  if (sourceText.startsWith("\ufeff")) {
    throw new ScriptError(`${opts.source}: starts with a byte order mark (BOM); save it without.`);
  }
  const { text: lua, lines } = minify(sourceText, opts.source);
  const luaPath = join(opts.outDir, luaName);
  if (sameFile(luaPath, opts.source)) {
    throw new ScriptError(`${luaPath} would overwrite the source: choose another --out folder.`);
  }
  const warnings: string[] = [];
  const syntax = (opts.syntaxCheck ?? luacCheck)(lua);
  if ("skipped" in syntax) warnings.push("No Lua compiler (luac) found: the syntax was not checked.");
  else if (!syntax.ok) {
    const pieces = sourceText.split(/\r?\n/);
    // luac reports an unclosed block at the line after the last one
    const eof = (pieces.at(-1) === "" ? pieces.length - 1 : pieces.length) + 1;
    const original = (n: string) => lines[Number(n) - 1] ?? eof;
    const where = syntax.message
      .replace(/stdin:(\d+):/g, (_, n: string) => `${opts.source}:${original(n)}:`)
      .replace(/at line (\d+)/g, (_, n: string) => `at line ${original(n)}`);
    throw new ScriptError(`syntax error: ${where}`);
  }

  const luaBytes = Buffer.from(lua, "utf8");
  const checksum = createHash("sha256").update(luaBytes).update(readSalt(opts.env, opts.saltFile)).digest("hex");
  const iniPath = join(opts.outDir, `${name}.ini`);
  const ini = template.replace(/^checksum=.*$/m, `checksum=${checksum}`);
  const artifact = checkIni(ini, iniPath, "artifact", luaName);
  if (artifact.length) throw new ScriptError(artifact.join("\n"));

  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(luaPath, luaBytes);
  writeFileSync(iniPath, ini);
  return {
    luaPath,
    iniPath,
    checksum,
    sourceBytes: Buffer.byteLength(sourceText),
    artifactBytes: luaBytes.length,
    warnings,
  };
}
