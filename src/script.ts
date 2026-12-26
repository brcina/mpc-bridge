/** What a built Lua device script must look like: checks the `.ini` for what the loader would skip silently, reads files. */
import { readFileSync } from "node:fs";
import { localError } from "./errors.ts";

/** A problem with the script or its inputs, worded for the user. */
export class ScriptError extends Error {}

const INI_KEYS = new Set(["device", "manufacturer", "script", "scriptVersion", "input", "output"]);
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
