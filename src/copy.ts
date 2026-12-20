import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { WavInfo } from "./wav.ts";

/** A drive key or project name as one safe path segment. */
const segment = (s: string) => {
  const t = s.replace(/[\\/\0]/g, "_");
  return t === "." || t === ".." ? `_${t}` : t;
};

/** Path of the one local copy of a project. */
export const copyPath = (root: string, driveKey: string, name: string) =>
  join(root, segment(driveKey), `${segment(name)}.xpj`);

/** True if the copy has the size and mtime of the file on the MPC, so no transfer is needed. */
export function copyIsCurrent(file: string, device: { mtime: number; size: number }): boolean {
  const st = statSync(file, { throwIfNoEntry: false });
  return st !== undefined && st.size === device.size && Math.floor(st.mtimeMs / 1000) === device.mtime;
}

/** Writes the copy with the mtime of the file on the MPC. */
export function saveCopy(file: string, bytes: Uint8Array, mtime: number): void {
  mkdirSync(dirname(file), { recursive: true });
  // own temp name per process: a CLI call and the MCP server may write at the same time; the last one wins
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, bytes);
  utimesSync(tmp, mtime, mtime);
  renameSync(tmp, file);
}

/** What belongs to a copy the script has saved, next to the `.xpj` on this computer. */
export interface ScriptCopy {
  takenAt: number;
  currentMtime: number;
  /** The start of the MPC app it was taken in. */
  app: string;
  samples: Record<string, WavInfo | "unreadable"> | null;
}

/** Folder of the one copy of a project, told by its full path on the MPC ("" for one never saved). */
export const scriptCopyPath = (root: string, projectPath: string) =>
  join(root, "copies", createHash("sha256").update(projectPath).digest("hex").slice(0, 16), "copy.xpj");

export function writeScriptCopy(file: string, xpj: Uint8Array, meta: ScriptCopy): void {
  saveCopy(file, xpj, meta.takenAt);
  const json = join(dirname(file), "copy.json");
  writeFileSync(`${json}.${process.pid}.tmp`, JSON.stringify(meta));
  renameSync(`${json}.${process.pid}.tmp`, json);
}

export function readScriptCopy(file: string): ScriptCopy | undefined {
  try {
    const meta = JSON.parse(readFileSync(join(dirname(file), "copy.json"), "utf8")) as ScriptCopy;
    const usable = statSync(file).isFile() && typeof meta.takenAt === "number" && typeof meta.currentMtime === "number";
    return usable ? meta : undefined;
  } catch {
    return undefined;
  }
}
