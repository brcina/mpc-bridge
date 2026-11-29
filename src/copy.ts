import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A drive key or project name as one safe path segment. */
const segment = (s: string) => {
  const t = s.replace(/[\\/\0]/g, "_");
  return t === "." || t === ".." ? `_${t}` : t;
};

/** Writes the project file to its one local copy `<root>/<driveKey>/<name>.xpj`, overwritten on every read (003/D8). */
export function saveCopy(root: string, driveKey: string, name: string, bytes: Uint8Array): string {
  const dir = join(root, segment(driveKey));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${segment(name)}.xpj`);
  // own temp name per process: a CLI call and the MCP server may write at the same time; the last one wins
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, bytes);
  renameSync(tmp, file);
  return file;
}
