/**
 * Build and sign a Lua device script for the MPC: minify the source, check the `.ini` against the loader's silent
 * refusals, sign `sha256(lua ‖ salt)`. Works without a device; the salt comes from a local file or the environment.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { configFile } from "./config.ts";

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
  const kept: string[] = [];
  source.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/\s+$/, "");
    const at = `${file}:${i + 1}`;
    if (/^\s*--\[=*\[/.test(line)) throw new ScriptError(`${at}: long comments (--[[ ]]) are not supported`);
    if (/^\s*(--|$)/.test(line)) return;
    if (/\[=*\[/.test(line)) throw new ScriptError(`${at}: long strings ([[ ]]) are not supported`);
    kept.push(line.replace(/^\s+/, ""));
  });
  if (kept.length === 0) throw new ScriptError(`${file}: no code, only comments or blank lines`);
  return kept.join("\n") + "\n";
}

/** Everything in an `.ini` the loader would skip silently, as `file:line: problem`. */
export function checkIni(text: string, file: string, mode: "template" | "artifact", script: string): string[] {
  const problems: string[] = [];
  const lines = text.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  if (lines[0]?.trim() !== "[info]") problems.push(`${file}:1: the first line must be [info]`);
  const found = new Map<string, { value: string; line: number }>();
  lines.forEach((line, i) => {
    const at = `${file}:${i + 1}`;
    if (i === 0 || line.trim() === "") return;
    if (/^\s*[;#]/.test(line)) return void problems.push(`${at}: comment lines are not allowed`);
    if (/^\s*\[/.test(line)) return void problems.push(`${at}: unexpected section ${line.trim()}, only [info] is read`);
    const eq = line.indexOf("=");
    if (eq < 0) return void problems.push(`${at}: not a key=value line`);
    const key = line.slice(0, eq).trim();
    if (!INI_KEYS.has(key)) return void problems.push(`${at}: unknown key "${key}"`);
    found.set(key, { value: line.slice(eq + 1).trim(), line: i + 1 });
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
  } else if (env.MPC_SALT !== undefined) {
    raw = env.MPC_SALT;
  } else {
    const file = join(dirname(configFile(env)), "salt");
    if (!existsSync(file)) {
      throw new ScriptError(
        `No salt found. Read it from your MPC (tools/find_salt.py of spec 005 writes ${file}), or set MPC_SALT, or pass --salt-file.`,
      );
    }
    raw = readSaltFile(file);
  }
  const salt = raw.replace(/\r?\n$/, "");
  if (salt.length !== SALT_LENGTH)
    throw new ScriptError(`The salt has ${salt.length} characters, expected ${SALT_LENGTH}.`);
  if (!/^[\x20-\x7e]+$/.test(salt)) throw new ScriptError("The salt must be plain ASCII.");
  return Buffer.from(salt, "ascii");
}

function readSaltFile(file: string): string {
  const mode = statSync(file).mode;
  if (mode & 0o077) {
    throw new ScriptError(
      `Salt file ${file} is accessible by others (mode ${(mode & 0o777).toString(8)}); chmod 600 it.`,
    );
  }
  return readFileSync(file, "latin1");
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

export function buildScript(opts: BuildOptions): BuildResult {
  if (!opts.source.endsWith(".lua")) throw new ScriptError(`${opts.source}: the source must be a .lua file.`);
  const name = basename(opts.source, ".lua");
  const luaName = `${name}.lua`;
  const templatePath = join(dirname(opts.source), `${name}.ini.in`);
  if (!existsSync(opts.source)) throw new ScriptError(`${opts.source}: not found.`);
  if (!existsSync(templatePath))
    throw new ScriptError(`${templatePath}: not found; the .ini template sits next to the source.`);

  const template = readFileSync(templatePath, "utf8");
  const problems = checkIni(template, templatePath, "template", luaName);
  if (problems.length) throw new ScriptError(problems.join("\n"));

  const sourceText = readFileSync(opts.source, "utf8");
  const lua = minifyLua(sourceText, opts.source);
  const warnings: string[] = [];
  const syntax = (opts.syntaxCheck ?? luacCheck)(lua);
  if ("skipped" in syntax) warnings.push("No Lua compiler (luac) found: the syntax was not checked.");
  else if (!syntax.ok) throw new ScriptError(`${opts.source}: syntax error: ${syntax.message}`);

  const luaBytes = Buffer.from(lua, "utf8");
  const checksum = createHash("sha256").update(luaBytes).update(readSalt(opts.env, opts.saltFile)).digest("hex");
  const iniPath = join(opts.outDir, `${name}.ini`);
  const ini = template.replace(/^(\s*checksum\s*=).*$/m, `$1${checksum}`);
  const artifact = checkIni(ini, iniPath, "artifact", luaName);
  if (artifact.length) throw new ScriptError(artifact.join("\n"));

  mkdirSync(opts.outDir, { recursive: true });
  const luaPath = join(opts.outDir, luaName);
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
