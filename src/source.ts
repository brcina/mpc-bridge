import { existsSync, statSync } from "node:fs";
import { basename } from "node:path";
import { decodeXpj } from "./xpj.ts";
import { cacheDir, loadConfig } from "./config.ts";
import { discover, transfer, type SshRunner } from "./device.ts";
import { FetchFailure, hostName } from "./errors.ts";
import { listCached, lookupFresh, storeState, type CachedState } from "./cache.ts";
import { buildProjects, chooseByName, projectNameOf, type DeviceProject } from "./projects.ts";

export interface Deps {
  run: SshRunner;
  now: () => Date;
  env: Record<string, string | undefined>;
}

export interface ResolvedSource {
  path: string;
  name: string;
  /** File name for error messages. */
  label: string;
  /** `Source: …` */
  line: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local time; `HH:MM` for today unless `full`. */
export function formatTime(date: Date, now: Date, full = false): string {
  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  if (sameDay && !full) return hm;
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${hm}`;
}

export function formatAge(date: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

const stamped = (epochSeconds: number, now: Date) => {
  const d = new Date(epochSeconds * 1000);
  return `${formatTime(d, now)} (${formatAge(d, now)})`;
};

function deviceLine(p: DeviceProject, now: Date): string {
  const parts = ["Source: MPC", p.name];
  const { kind, file } = p.state;
  parts.push(`${kind === "autosave" ? "AutoSave of" : "saved"} ${stamped(file.mtime, now)}`);
  parts.push(p.drive);
  if (kind === "saved" && p.autosave) parts.push("newer than AutoSave");
  return parts.join(" · ");
}

const cacheLine = (c: CachedState, now: Date) =>
  `Source: cache (offline) · ${c.name} · state of ${stamped(c.mtime, now)}`;

function fromCache(arg: string | undefined, deps: Deps, host: string): ResolvedSource {
  const offline = new FetchFailure({ kind: "offline", host });
  if (arg === undefined) throw offline;
  const match = chooseByName(listCached(cacheDir(deps.env)), arg);
  if (match.kind === "ambiguous") throw new FetchFailure({ kind: "ambiguous", name: arg, matches: match.matches });
  if (match.kind === "notFound") throw offline;
  const c = match.item;
  return { path: c.path, name: c.name, label: `${c.name}.xpj`, line: cacheLine(c, deps.now()) };
}

function localFile(arg: string, now: Date): ResolvedSource | undefined {
  const isFile = existsSync(arg) && statSync(arg).isFile();
  if (!isFile) {
    if (/\.xpj$/i.test(arg)) throw new FetchFailure({ kind: "fileNotFound", path: arg });
    return undefined;
  }
  const mtime = statSync(arg).mtimeMs / 1000;
  return { path: arg, name: projectNameOf(arg), label: arg, line: `Source: file · ${arg} · modified ${stamped(mtime, now)}` };
}

/**
 * Resolves a source argument to a local file. `song` commands accept local files and fall back to the cache
 * when the MPC is unreachable; `fetch` always talks to the MPC.
 */
export async function resolveSource(arg: string | undefined, deps: Deps, mode: "song" | "fetch"): Promise<ResolvedSource> {
  if (mode === "song" && arg !== undefined) {
    const local = localFile(arg, deps.now());
    if (local) return local;
  }

  const config = loadConfig(deps.env);
  let listing;
  try {
    listing = await discover(deps.run, config);
  } catch (err) {
    if (mode === "song" && err instanceof FetchFailure && err.error.kind === "offline") {
      return fromCache(arg, deps, config.host);
    }
    throw err;
  }

  const { projects, open, openNotFound } = buildProjects(listing);
  let project: DeviceProject;
  if (arg === undefined) {
    if (open) project = open;
    else if (openNotFound !== undefined) throw new FetchFailure({ kind: "openNotFound", name: openNotFound });
    else throw new FetchFailure({ kind: "noCurrentProject" });
  } else {
    const match = chooseByName(projects, arg);
    if (match.kind === "notFound") throw new FetchFailure({ kind: "notFound", name: arg });
    if (match.kind === "ambiguous") throw new FetchFailure({ kind: "ambiguous", name: arg, matches: match.matches });
    project = match.item;
  }

  const cache = cacheDir(deps.env);
  const dev = project.state.file;
  const line = deviceLine(project, deps.now());
  const fresh = lookupFresh(cache, project.drive, project.name, dev);
  if (fresh) return { path: fresh.path, name: project.name, label: basename(dev.path), line };

  const bytes = await transfer(deps.run, config, dev.path);
  try {
    decodeXpj(bytes);
  } catch (err) {
    throw new FetchFailure({ kind: "invalidFile", path: basename(dev.path), problem: (err as Error).message });
  }
  const stored = storeState(cache, project.drive, project.name, project.state.kind, dev, bytes, config.cacheVersions);
  return { path: stored.path, name: project.name, label: basename(dev.path), line };
}

export interface ProjectList {
  host: string;
  /** Rendered text: `list` output, online or offline. */
  text: string;
  offline: boolean;
}

function columns(rows: { mark: string; name: string; when: string; drive: string }[], indent: string): string[] {
  const nameW = Math.max(20, ...rows.map((r) => r.name.length));
  const whenW = Math.max(...rows.map((r) => r.when.length));
  return rows.map(
    (r) => `${indent}${r.mark}${r.name.padEnd(nameW)} ${r.when.padEnd(whenW)}  ${r.drive}`,
  );
}

export function renderCachedList(cached: CachedState[], now: Date): string[] {
  return columns(
    cached.map((c) => {
      const d = new Date(c.mtime * 1000);
      return { mark: "  ", name: c.name, when: `state of ${formatTime(d, now, true)} (${formatAge(d, now)})`, drive: c.drive };
    }),
    "  ",
  );
}

export async function listProjects(deps: Deps): Promise<ProjectList> {
  const config = loadConfig(deps.env);
  const host = hostName(config.host);
  const now = deps.now();
  let listing;
  try {
    listing = await discover(deps.run, config);
  } catch (err) {
    if (err instanceof FetchFailure && err.error.kind === "offline") {
      const cached = listCached(cacheDir(deps.env));
      const head = `Offline: ${host} not reachable.`;
      const text = cached.length
        ? [`${head} Cached states:`, ...renderCachedList(cached, now)].join("\n")
        : `${head} No cached states.`;
      return { host, text, offline: true };
    }
    throw err;
  }

  const { projects, open, openNotFound } = buildProjects(listing);
  const full = (epoch: number) => formatTime(new Date(epoch * 1000), now, true);
  const rows = projects.map((p) => ({
    mark: p === open ? "▶ " : "  ",
    name: p.name,
    when: [p.saved && `saved ${full(p.saved.mtime)}`, p.autosave && `AutoSave ${full(p.autosave.mtime)}`]
      .filter(Boolean)
      .join(" · "),
    drive: p.drive,
  }));
  const openNote = open
    ? ` (open: ${open.name})`
    : openNotFound !== undefined
      ? ` (open: ${openNotFound}, not found on the drives)`
      : "";
  const text = [`Projects on ${host}${openNote}`, ...columns(rows, "  ")].join("\n");
  return { host, text, offline: false };
}
