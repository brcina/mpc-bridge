/**
 * Sample files of a project: rate and length from the WAV headers, for a local project from disk, for a project on the
 * MPC from a cache file next to the local copy (read over SSH once per saved project file).
 */
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { readSampleHeaders } from "./device.ts";
import { loadConfig } from "./config.ts";
import type { Project } from "./model.ts";
import type { Deps, ResolvedSource } from "./source.ts";
import { HEADER_BYTES, parseWavHeader, type WavInfo } from "./wav.ts";

export type SampleFile = WavInfo | "missing" | "unreadable";

export interface SampleFiles {
  /** By the layer's `sampleFile`; exact name first, then case ignored. */
  get(file: string): SampleFile;
  /** Set when no file can be looked up at all; said once in the result (D4). */
  unavailable?: string;
}

export interface SampleCache {
  version?: number;
  /** The .xpj this was read for. */
  xpj: { mtime: number; size: number };
  files: Record<string, WavInfo | "unreadable">;
  /** The MPC has no sample folder for the project. */
  noFolder?: true;
}

/** Caches without this version lack the slice bounds and are read again. */
const CACHE_VERSION = 2;

export const samplesDirName = (name: string) => `${name}_[ProjectData]`;

const noFolderText = (name: string, where: string) =>
  `Sample lengths unknown: no folder "${samplesDirName(name)}" ${where}.`;

/** Every sample file the layers of the project's drum pads refer to. */
export function wantedFiles(project: Pick<Project, "tracks">): string[] {
  const files = new Set<string>();
  for (const t of project.tracks)
    for (const p of t.pads) for (const l of p.layers) if (l.sampleFile) files.add(l.sampleFile);
  return [...files];
}

/** Exact name first, then ignoring case. */
function lookup<T>(map: ReadonlyMap<string, T>, lower: ReadonlyMap<string, string>, file: string): T | undefined {
  const name = file.trim();
  const hit = map.get(name);
  if (hit !== undefined) return hit;
  const real = lower.get(name.toLowerCase());
  return real === undefined ? undefined : map.get(real);
}

function fromMap(entries: ReadonlyMap<string, SampleFile>, unavailable?: string): SampleFiles {
  const lower = new Map<string, string>();
  for (const k of entries.keys()) if (!lower.has(k.toLowerCase())) lower.set(k.toLowerCase(), k);
  return { get: (file) => lookup(entries, lower, file) ?? "missing", ...(unavailable && { unavailable }) };
}

/** Parsed headers by path, size and mtime: a file is read again only when it changed. */
const headerMemo = new Map<string, WavInfo | "unreadable">();

function readHeader(path: string): WavInfo | "unreadable" {
  try {
    const st = statSync(path);
    const key = `${path}\0${st.size}\0${st.mtimeMs}`;
    const kept = headerMemo.get(key);
    if (kept !== undefined) return kept;
    const fd = openSync(path, "r");
    let info: WavInfo | undefined;
    try {
      const buf = Buffer.alloc(HEADER_BYTES);
      const n = readSync(fd, buf, 0, HEADER_BYTES, 0);
      info = parseWavHeader(buf.subarray(0, n));
    } finally {
      closeSync(fd);
    }
    const result = info ?? "unreadable";
    headerMemo.set(key, result);
    return result;
  } catch {
    return "unreadable";
  }
}

/** Samples of a project file on this computer: `<xpj dir>/<name>_[ProjectData]/`, read now for the files asked for. */
export function localSampleFiles(xpjPath: string, name: string, wanted: Iterable<string>): SampleFiles {
  const dir = join(dirname(xpjPath), samplesDirName(name));
  let listing: string[];
  try {
    listing = readdirSync(dir);
  } catch {
    return fromMap(new Map(), noFolderText(name, "next to the file"));
  }
  const exact = new Set(listing);
  const lower = new Map<string, string>();
  for (const f of listing) if (!lower.has(f.toLowerCase())) lower.set(f.toLowerCase(), f);
  const entries = new Map<string, SampleFile>();
  for (const w of wanted) {
    const file = w.trim();
    const real = exact.has(file) ? file : lower.get(file.toLowerCase());
    if (real !== undefined) entries.set(file, readHeader(join(dir, real)));
  }
  return fromMap(entries);
}

/** Samples from the cache file of a project on the MPC; without a cache only the reason why there is none. */
export function cachedSampleFiles(cache: SampleCache | undefined, reason?: string): SampleFiles {
  return fromMap(new Map(Object.entries(cache?.files ?? {})), reason);
}

function readCache(file: string, xpj: SampleCache["xpj"]): SampleCache | undefined {
  try {
    const c = JSON.parse(readFileSync(file, "utf8")) as SampleCache;
    const current = c.version === CACHE_VERSION && c.xpj?.mtime === xpj.mtime && c.xpj.size === xpj.size;
    return current && typeof c.files === "object" ? c : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(file: string, cache: SampleCache): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(cache));
  renameSync(tmp, file);
}

/**
 * The sample files for a resolved source. Never throws: what cannot be read is `unavailable` with the reason, so the
 * song is still shown (D4). On the MPC the headers are read in one SSH call when there is no cache for this `.xpj`.
 */
export async function loadSampleFiles(
  source: ResolvedSource,
  deps: Deps,
  project: Pick<Project, "tracks">,
): Promise<SampleFiles> {
  const s = source.samples;
  if (s.kind === "local") return localSampleFiles(s.xpjPath, source.name, wantedFiles(project));
  if (s.kind === "copy") {
    const noFolder = s.files === null ? noFolderText(source.name, "on the MPC") : undefined;
    return cachedSampleFiles({ files: s.files ?? {} } as SampleCache, noFolder);
  }
  const cached = readCache(s.cacheFile, s.xpj);
  if (cached) return cachedSampleFiles(cached, cached.noFolder ? noFolderText(source.name, "on the MPC") : undefined);
  try {
    const files = await readSampleHeaders(deps.run, loadConfig(deps.env), s.dir);
    const cache: SampleCache = {
      version: CACHE_VERSION,
      xpj: s.xpj,
      files: files ?? {},
      ...(files === undefined && { noFolder: true as const }),
    };
    try {
      writeCache(s.cacheFile, cache);
    } catch {
      // no cache: the next call reads again
    }
    return cachedSampleFiles(cache, cache.noFolder ? noFolderText(source.name, "on the MPC") : undefined);
  } catch {
    return cachedSampleFiles(undefined, "Sample lengths unknown: the sample files could not be read from the MPC.");
  }
}
