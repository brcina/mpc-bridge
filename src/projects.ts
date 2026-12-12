import { createHash } from "node:crypto";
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
  /** When `CurrentProject` was last written, the clock of the MPC, whether our script is there, this start of the app. */
  currentMtime: number;
  now: number;
  script: boolean;
  app: string;
  mounts: Mount[];
  files: XpjFileInfo[];
}

export type StateKind = "saved" | "autosave";

export interface DeviceProject {
  name: string;
  /** Shown to the user. */
  drive: string;
  /** Stable folder name for the local copy; never contains the mount path. */
  driveKey: string;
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
      // no valid code point: kept as written, so the path matches no file instead of throwing
      return Number.isNaN(code) || code > 0x10ffff ? m : String.fromCodePoint(code);
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[e.toLowerCase()] ?? m;
  });
}

export function parseListing(text: string): Listing {
  const listing: Listing = { current: "", currentMtime: 0, now: 0, script: false, app: "", mounts: [], files: [] };
  for (const line of text.split("\n")) {
    const f = line.split("\t");
    if (f[0] === "CURRENT") {
      listing.current = decodeXmlEntities((f[1] ?? "").trim());
    } else if (f[0] === "STATE") {
      listing.currentMtime = Number(f[1]) || 0;
      listing.now = Number(f[2]) || 0;
      listing.script = f[3] === "1";
      listing.app = f[4] ?? "";
    } else if (f[0] === "MOUNT" && f[1]) {
      const label = (f[2] ?? "").replace(/\\x([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      listing.mounts.push({ path: f[1], label: label.trim() });
    } else if (f[0] === "XPJ" && f.length === 4) {
      const mtime = Number(f[1]);
      const size = Number(f[2]);
      const path = f[3]!;
      if (Number.isFinite(mtime) && Number.isFinite(size) && path.startsWith("/") && /\.xpj$/i.test(path)) {
        listing.files.push({ path, mtime, size });
      }
    }
  }
  return listing;
}

export function driveInfo(path: string, mounts: Mount[]): { label: string; key: string } {
  const sorted = [...mounts].sort((a, b) => (a.path < b.path ? -1 : 1));
  const m = sorted.find((m) => path === m.path || path.startsWith(m.path + "/"));
  if (!m) return { label: "internal", key: "internal" };
  if (m.label) return { label: m.label, key: m.label };
  // numbered among the unlabelled drives only, so the only one is "drive 1"
  const i = sorted.filter((d) => !d.label).indexOf(m);
  // The position changes when a drive is unplugged, so the folder key comes from the mount name instead.
  const hash = createHash("sha256").update(basename(m.path)).digest("hex").slice(0, 8);
  return { label: `drive ${i + 1}`, key: `drive-${hash}` };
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
  interface ProjectFiles {
    name: string;
    drive: string;
    driveKey: string;
    saved?: XpjFileInfo;
    autosave?: XpjFileInfo;
  }
  const byDir = new Map<string, ProjectFiles>();
  for (const file of listing.files) {
    const name = projectNameOf(file.path);
    const dir = dirname(file.path);
    const isAutoSave = basename(dir) === `${name}_[AutoSave]`;
    const key = `${isAutoSave ? dirname(dir) : dir}\0${name}`;
    const info = driveInfo(file.path, listing.mounts);
    const p = byDir.get(key) ?? { name, drive: info.label, driveKey: info.key };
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
      driveKey: p.driveKey,
      ...(saved && { saved }),
      ...(autosave && { autosave }),
      state: { kind: useAuto ? "autosave" : "saved", file },
      mtime: Math.max(saved?.mtime ?? 0, autosave?.mtime ?? 0),
    });
  }

  const isOpen = (p: DeviceProject) =>
    listing.current !== "" && (p.saved?.path === listing.current || p.autosave?.path === listing.current);

  // The local copy is keyed by drive and name, so one name per drive: the open one, else the newest.
  const best = new Map<string, DeviceProject>();
  for (const p of all) {
    const key = `${p.driveKey}\0${p.name}`;
    const cur = best.get(key);
    const pOpen = isOpen(p);
    const curOpen = cur !== undefined && isOpen(cur);
    if (!cur || (pOpen && !curOpen) || (pOpen === curOpen && p.mtime > cur.mtime)) best.set(key, p);
  }
  const projects = [...best.values()].sort((a, b) => b.mtime - a.mtime || (a.name < b.name ? -1 : 1));
  const open = projects.find(isOpen);
  const result: Projects = { projects };
  if (open) result.open = open;
  else if (listing.current !== "") result.openNotFound = projectNameOf(listing.current);
  return result;
}

export type NameMatch<T> = { kind: "found"; item: T } | { kind: "notFound"; similar: string[] };

/** Names that contain the query (case-insensitive) are suggested, at most this many. */
export const MAX_SIMILAR = 5;

/** Only the exact name (case-insensitive) is chosen; names that contain the query are only suggested. */
export function chooseByName<T extends { name: string; mtime: number }>(items: T[], query: string): NameMatch<T> {
  const q = query.toLowerCase();
  const exact = items.filter((i) => i.name.toLowerCase() === q);
  if (exact.length > 0) return { kind: "found", item: exact.reduce((a, b) => (b.mtime > a.mtime ? b : a)) };
  const similar = [...new Set(items.filter((i) => i.name.toLowerCase().includes(q)).map((i) => i.name))];
  return { kind: "notFound", similar: similar.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) };
}
