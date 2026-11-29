import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import type { StateKind, XpjFileInfo } from "./projects.ts";

export interface CachedState {
  name: string;
  drive: string;
  kind: StateKind;
  mtime: number;
  /** Local file. */
  path: string;
}

interface IndexEntry {
  file: string;
  kind: StateKind;
  devicePath: string;
  mtime: number;
  size: number;
  sha256: string;
}

interface Index {
  name: string;
  drive: string;
  entries: IndexEntry[];
  /** The device file seen last and the cached entry that holds its content. */
  observed?: XpjFileInfo & { file: string };
}

const safe = (s: string) => {
  const t = s.replace(/[\\/\0]/g, "_");
  return t === "." || t === ".." ? `_${t}` : t;
};

const projectDir = (cacheRoot: string, drive: string, name: string) =>
  join(cacheRoot, "projects", safe(drive), safe(name));

function readIndex(dir: string, name: string, drive: string): Index {
  try {
    const raw = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")) as Index;
    if (Array.isArray(raw.entries)) return raw;
  } catch {
    // missing or damaged: start over, the files are only a cache
  }
  return { name, drive, entries: [] };
}

function writeIndex(dir: string, index: Index): void {
  const file = join(dir, "index.json");
  // own temp name per process: a CLI call and the MCP server may write at the same time (last writer wins)
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(index, null, 2));
  renameSync(tmp, file);
}

const newest = (index: Index) => index.entries.reduce<IndexEntry | undefined>((a, b) => (!a || b.mtime >= a.mtime ? b : a), undefined);

function toState(dir: string, index: Index, e: IndexEntry): CachedState {
  return { name: index.name, drive: index.drive, kind: e.kind, mtime: e.mtime, path: join(dir, e.file) };
}

/** The cached state of the device file if it is unchanged since the last look (no transfer needed). */
export function lookupFresh(cacheRoot: string, driveKey: string, name: string, dev: XpjFileInfo): CachedState | undefined {
  const dir = projectDir(cacheRoot, driveKey, name);
  const index = readIndex(dir, name, driveKey);
  const o = index.observed;
  if (!o || o.path !== dev.path || o.mtime !== dev.mtime || o.size !== dev.size) return undefined;
  const entry = index.entries.find((e) => e.file === o.file);
  return entry && existsSync(join(dir, entry.file)) ? toState(dir, index, entry) : undefined;
}

const stamp = (mtime: number) => new Date(mtime * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/**
 * Stores the bytes unless they equal the last stored state; keeps the last `keep` states (by insertion, so the
 * state just stored is never pruned).
 */
export function storeState(
  cacheRoot: string,
  driveKey: string,
  drive: string,
  name: string,
  kind: StateKind,
  dev: XpjFileInfo,
  bytes: Uint8Array,
  keep: number,
): CachedState {
  const dir = projectDir(cacheRoot, driveKey, name);
  mkdirSync(dir, { recursive: true });
  const index = readIndex(dir, name, drive);
  index.name = name;
  index.drive = drive;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const last = index.entries.at(-1);
  if (last && last.sha256 === sha256 && existsSync(join(dir, last.file))) {
    index.observed = { ...dev, file: last.file };
    writeIndex(dir, index);
    return toState(dir, index, last);
  }

  const file = `${stamp(dev.mtime)}_${kind}.xpj`;
  writeFileSync(join(dir, file), bytes);
  const entry: IndexEntry = { file, kind, devicePath: dev.path, mtime: dev.mtime, size: dev.size, sha256 };
  index.entries = [...index.entries.filter((e) => e.file !== file), entry];
  while (index.entries.length > keep) {
    const old = index.entries.shift()!;
    rmSync(join(dir, old.file), { force: true });
  }
  index.observed = { ...dev, file };
  writeIndex(dir, index);
  return toState(dir, index, entry);
}

/** Project name of a file inside a cached project folder (e.g. a path printed by `fetch`), else undefined. */
export function cachedProjectName(file: string): string | undefined {
  const dir = dirname(file);
  if (!existsSync(join(dir, "index.json"))) return undefined;
  const index = readIndex(dir, "", "");
  return index.entries.some((e) => e.file === basename(file)) && index.name ? index.name : undefined;
}

/** The newest state of every cached project, newest first. */
export function listCached(cacheRoot: string): CachedState[] {
  const result: CachedState[] = [];
  const root = join(cacheRoot, "projects");
  const subdirs = (d: string) => {
    try {
      return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return [];
    }
  };
  for (const drive of subdirs(root)) {
    for (const name of subdirs(join(root, drive))) {
      const dir = join(root, drive, name);
      const index = readIndex(dir, name, drive);
      const top = newest(index);
      if (top && existsSync(join(dir, top.file))) result.push(toState(dir, index, top));
    }
  }
  return result.sort((a, b) => b.mtime - a.mtime);
}
