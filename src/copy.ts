import { mkdirSync, renameSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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
