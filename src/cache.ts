import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { StateKind } from "./projects.ts";

export interface DeviceFile {
  path: string;
  /** Epoch seconds on the MPC. */
  mtime: number;
  size: number;
}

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
  observed?: DeviceFile;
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
  writeFileSync(`${file}.tmp`, JSON.stringify(index, null, 2));
  renameSync(`${file}.tmp`, file);
}

const newest = (index: Index) => index.entries.reduce<IndexEntry | undefined>((a, b) => (!a || b.mtime >= a.mtime ? b : a), undefined);

function toState(dir: string, index: Index, e: IndexEntry): CachedState {
  return { name: index.name, drive: index.drive, kind: e.kind, mtime: e.mtime, path: join(dir, e.file) };
}

/** The newest cached state if the device file is unchanged since the last look (no transfer needed). */
export function lookupFresh(cacheRoot: string, drive: string, name: string, dev: DeviceFile): CachedState | undefined {
  const dir = projectDir(cacheRoot, drive, name);
  const index = readIndex(dir, name, drive);
  const o = index.observed;
  const top = newest(index);
  if (!o || !top || o.path !== dev.path || o.mtime !== dev.mtime || o.size !== dev.size) return undefined;
  return existsSync(join(dir, top.file)) ? toState(dir, index, top) : undefined;
}

const stamp = (mtime: number) => new Date(mtime * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

/** Stores the bytes unless they equal the newest cached state; keeps the last `keep` states. */
export function storeState(
  cacheRoot: string,
  drive: string,
  name: string,
  kind: StateKind,
  dev: DeviceFile,
  bytes: Uint8Array,
  keep: number,
): CachedState {
  const dir = projectDir(cacheRoot, drive, name);
  mkdirSync(dir, { recursive: true });
  const index = readIndex(dir, name, drive);
  index.name = name;
  index.drive = drive;
  index.observed = dev;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const top = newest(index);
  if (top && top.sha256 === sha256 && existsSync(join(dir, top.file))) {
    writeIndex(dir, index);
    return toState(dir, index, top);
  }

  const file = `${stamp(dev.mtime)}_${kind}.xpj`;
  writeFileSync(join(dir, file), bytes);
  const entry: IndexEntry = { file, kind, devicePath: dev.path, mtime: dev.mtime, size: dev.size, sha256 };
  index.entries = [...index.entries.filter((e) => e.file !== file), entry].sort((a, b) => a.mtime - b.mtime);
  while (index.entries.length > keep) {
    const old = index.entries.shift()!;
    rmSync(join(dir, old.file), { force: true });
  }
  writeIndex(dir, index);
  return toState(dir, index, entry);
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
