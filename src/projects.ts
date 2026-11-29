import { basename, dirname } from "node:path";

export interface XpjFileInfo {
  path: string;
  /** Epoch seconds, as on the MPC. */
  mtime: number;
  size: number;
}

export interface Mount {
  path: string;
  label: string;
}

export interface Listing {
  current: string;
  mounts: Mount[];
  files: XpjFileInfo[];
}

export type StateKind = "saved" | "autosave";

export interface DeviceProject {
  name: string;
  drive: string;
  saved?: XpjFileInfo;
  autosave?: XpjFileInfo;
  /** The newer of saved and AutoSave (saved on a tie). */
  state: { kind: StateKind; file: XpjFileInfo };
  mtime: number;
}

export function decodeXmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isNaN(code) ? m : String.fromCodePoint(code);
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()] ?? m;
  });
}

export function parseListing(text: string): Listing {
  const listing: Listing = { current: "", mounts: [], files: [] };
  for (const line of text.split("\n")) {
    const f = line.split("\t");
    if (f[0] === "CURRENT") {
      listing.current = decodeXmlEntities((f[1] ?? "").trim());
    } else if (f[0] === "MOUNT" && f[1]) {
      const label = (f[2] ?? "").replace(/\\x([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      listing.mounts.push({ path: f[1], label: label.trim() });
    } else if (f[0] === "XPJ" && f.length === 4) {
      const mtime = Number(f[1]);
      const size = Number(f[2]);
      const path = f[3]!;
      if (Number.isFinite(mtime) && Number.isFinite(size) && path.startsWith("/")) {
        listing.files.push({ path, mtime, size });
      }
    }
  }
  return listing;
}

export function driveLabel(path: string, mounts: Mount[]): string {
  const sorted = [...mounts].sort((a, b) => (a.path < b.path ? -1 : 1));
  const i = sorted.findIndex((m) => path === m.path || path.startsWith(m.path + "/"));
  if (i < 0) return "internal";
  return sorted[i]!.label || `drive ${i + 1}`;
}

export interface Projects {
  /** Most recently modified first. */
  projects: DeviceProject[];
  open?: DeviceProject;
  /** Name of the open project when `CurrentProject` points to a file discovery did not find. */
  openNotFound?: string;
}

export function projectNameOf(path: string): string {
  return basename(path).replace(/\.xpj$/i, "");
}

export function buildProjects(listing: Listing): Projects {
  interface Partial {
    name: string;
    drive: string;
    saved?: XpjFileInfo;
    autosave?: XpjFileInfo;
  }
  const byDir = new Map<string, Partial>();
  for (const file of listing.files) {
    const name = projectNameOf(file.path);
    const dir = dirname(file.path);
    const isAutoSave = basename(dir) === `${name}_[AutoSave]`;
    const key = `${isAutoSave ? dirname(dir) : dir}\0${name}`;
    const p = byDir.get(key) ?? { name, drive: driveLabel(file.path, listing.mounts) };
    if (isAutoSave) p.autosave = file;
    else p.saved = file;
    byDir.set(key, p);
  }

  const all: DeviceProject[] = [];
  for (const p of byDir.values()) {
    const saved = p.saved;
    const autosave = p.autosave;
    const useAuto = autosave !== undefined && (saved === undefined || autosave.mtime > saved.mtime);
    const file = (useAuto ? autosave : saved)!;
    all.push({
      name: p.name,
      drive: p.drive,
      ...(saved && { saved }),
      ...(autosave && { autosave }),
      state: { kind: useAuto ? "autosave" : "saved", file },
      mtime: Math.max(saved?.mtime ?? 0, autosave?.mtime ?? 0),
    });
  }

  const isOpen = (p: DeviceProject) =>
    listing.current !== "" && (p.saved?.path === listing.current || p.autosave?.path === listing.current);

  // The cache is keyed by drive and name, so one name per drive: the open one, else the newest.
  const best = new Map<string, DeviceProject>();
  for (const p of all) {
    const key = `${p.drive}\0${p.name}`;
    const cur = best.get(key);
    if (!cur || Number(isOpen(p)) - Number(isOpen(cur)) > 0 || (isOpen(p) === isOpen(cur) && p.mtime > cur.mtime)) {
      best.set(key, p);
    }
  }
  const projects = [...best.values()].sort((a, b) => b.mtime - a.mtime || (a.name < b.name ? -1 : 1));
  const open = projects.find(isOpen);
  const result: Projects = { projects };
  if (open) result.open = open;
  else if (listing.current !== "") result.openNotFound = projectNameOf(listing.current);
  return result;
}

export type NameMatch<T> =
  | { kind: "found"; item: T }
  | { kind: "ambiguous"; matches: string[] }
  | { kind: "notFound" };

/** Exact (case-insensitive) match first, then substring; one name only, newest of those wins. */
export function chooseByName<T extends { name: string; mtime: number }>(items: T[], query: string): NameMatch<T> {
  const q = query.toLowerCase();
  let candidates = items.filter((i) => i.name.toLowerCase() === q);
  if (candidates.length === 0) candidates = items.filter((i) => i.name.toLowerCase().includes(q));
  if (candidates.length === 0) return { kind: "notFound" };
  const names = [...new Set(candidates.map((c) => c.name))].sort((a, b) => a.localeCompare(b));
  if (names.length > 1) return { kind: "ambiguous", matches: names };
  const item = candidates.reduce((a, b) => (b.mtime > a.mtime ? b : a));
  return { kind: "found", item };
}
