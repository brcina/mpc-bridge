import { statSync } from "node:fs";
import { basename, dirname } from "node:path";
import { decodeXpj } from "./xpj.ts";
import { takeCopy, type StateAnswer, type NoCopy } from "./channel.ts";
import { cacheDir, loadConfig, type Config } from "./config.ts";
import { discover, transfer } from "./device.ts";
import { FetchFailure, localError } from "./errors.ts";
import { stateForOverview } from "./state.ts";
import {
  copyIsCurrent,
  copyPath,
  readScriptCopy,
  saveCopy,
  scriptCopyPath,
  writeScriptCopy,
  type ScriptCopy,
} from "./copy.ts";
import { samplesDirName } from "./samples.ts";
import type { OpenPort } from "./midi.ts";
import type { SshRunner } from "./ssh.ts";
import type { SyntaxCheck } from "./script.ts";
import {
  buildProjects,
  chooseByName,
  driveInfo,
  projectNameOf,
  type DeviceProject,
  type Listing,
  type Projects,
} from "./projects.ts";
import type { WavInfo } from "./wav.ts";

export interface Deps {
  run: SshRunner;
  /** Opens the USB MIDI port of the MPC; tests pass a fake. */
  midi: OpenPort;
  /** Whether the MPC is plugged in over USB, without opening anything; undefined: not checked up front (tests). */
  cable?: () => boolean;
  now: () => Date;
  /** Waits; tests pass one that does not. */
  sleep?: (ms: number) => Promise<void>;
  env: Record<string, string | undefined>;
  /** Lua syntax check for `script build`; the default uses `luac` when installed. */
  syntaxCheck?: SyntaxCheck;
}

export interface ResolvedSource {
  path: string;
  name: string;
  /** File name for error messages. */
  label: string;
  /** `Source: …` */
  line: string;
  /** Where the sample files (WAV headers) are looked up. */
  samples: SamplesSource;
  /** What is in front of the user, when it was asked for and the script is in use. */
  state?: StateAnswer;
}

export type SamplesSource =
  | { kind: "local"; xpjPath: string }
  | { kind: "device"; cacheFile: string; dir: string; xpj: { mtime: number; size: number } }
  /** Read together with a copy the script saved; null when the copy has no sample folder. */
  | { kind: "copy"; files: Record<string, WavInfo | "unreadable"> | null };

export const UNSAVED_NAME = "unsaved project";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local time; `HH:MM` for today. */
export function formatTime(date: Date, now: Date): string {
  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  if (sameDay) return hm;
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
  if (kind === "saved" && p.autosave && file.mtime > p.autosave.mtime) parts.push("newer than AutoSave");
  return parts.join(" · ");
}

function localFile(arg: string, now: Date): ResolvedSource | undefined {
  const st = statSync(arg, { throwIfNoEntry: false });
  if (!st?.isFile()) {
    if (/\.xpj$/i.test(arg)) throw new FetchFailure({ kind: "fileNotFound", path: arg });
    return undefined;
  }
  return {
    path: arg,
    name: projectNameOf(arg),
    label: arg,
    line: `Source: file · ${arg} · modified ${stamped(st.mtimeMs / 1000, now)}`,
    samples: { kind: "local", xpjPath: arg },
  };
}

/** Resolves a source argument to a local file: the given file, or the project read from the MPC. */
export async function resolveSource(
  arg: string | undefined,
  deps: Deps,
  mode: "song" | "fetch",
  /** Replaces `copyMaxAgeSeconds` for this call: 0 takes a new copy of the open project. */
  options: {
    maxAgeSeconds?: number;
    /** Also read what is in front of the user, for the open project. */ state?: boolean;
  } = {},
): Promise<ResolvedSource> {
  if (mode === "song" && arg !== undefined) {
    const local = localFile(arg, deps.now());
    if (local) return local;
  }

  const config = loadConfig(deps.env);
  // the state comes over USB MIDI: say so before the first SSH call, which takes a while with a cold connection. A
  // young copy needs no cable, so only the overview, which asks for the state, stops here
  if (arg === undefined && options.state && !config.readOnly && deps.cable?.() === false)
    throw new FetchFailure({ kind: "noCable" });
  const listing = await discover(deps.run, config);
  const { projects, open, openNotFound } = buildProjects(listing);

  // the open project is read by way of a copy, whether it is named or not
  const openName = open?.name ?? openNotFound;
  if (arg === undefined || arg.toLowerCase() === openName?.toLowerCase())
    return openSource(deps, config, listing, open, openNotFound, {
      maxAgeSeconds: options.maxAgeSeconds ?? config.copyMaxAgeSeconds,
      state: options.state ?? false,
    });

  const match = chooseByName(projects, arg);
  if (match.kind === "notFound") throw new FetchFailure({ kind: "notFound", name: arg, similar: match.similar });
  return fileSource(deps, config, match.item);
}

export const READ_ONLY_NOTICE = "READ-ONLY MODE: unsaved changes are not visible and no clips can be written";

/** The open project: a copy the script has saved (a young one, else a new one), or in read-only mode its saved file. */
async function openSource(
  deps: Deps,
  config: Config,
  listing: Listing,
  open: DeviceProject | undefined,
  openNotFound: string | undefined,
  { maxAgeSeconds, state: wantsState }: { maxAgeSeconds: number; state: boolean },
): Promise<ResolvedSource> {
  const unsaved = listing.current === "";

  if (config.readOnly) {
    if (unsaved) throw new FetchFailure({ kind: "noCurrentProject" });
    if (!open) throw new FetchFailure({ kind: "openNotFound", name: openNotFound! });
    const source = await fileSource(deps, config, open);
    return { ...source, line: `${READ_ONLY_NOTICE}\n${source.line}` };
  }

  const name = unsaved ? UNSAVED_NAME : (open?.name ?? openNotFound!);
  const drive = unsaved ? undefined : (open?.drive ?? driveInfo(listing.current, listing.mounts).label);
  const path = scriptCopyPath(cacheDir(deps.env), listing.current);
  const now = listing.now ? new Date(listing.now * 1000) : deps.now();

  const copySource = (meta: ScriptCopy): ResolvedSource => {
    const parts = ["Source: MPC", name, `copy of ${stamped(meta.takenAt, now)}`];
    if (drive) parts.push(drive);
    return {
      path,
      name,
      label: `copy of ${name}`,
      line: parts.join(" · "),
      samples: { kind: "copy", files: meta.samples },
    };
  };

  // one from before the last write of `CurrentProject` or start of the app may hold discarded or lost changes
  const kept = unsaved ? undefined : readScriptCopy(path);
  // what discovery could not read (empty, 0) proves nothing, and a clock that went back makes no copy young
  const known = listing.app !== "" && listing.currentMtime > 0;
  const old =
    known && kept && kept.currentMtime === listing.currentMtime && kept.app === listing.app ? kept : undefined;
  const age = old ? now.getTime() / 1000 - old.takenAt : -1;
  if (old && age >= 0 && age < maxAgeSeconds) {
    const source = copySource(old);
    if (!wantsState) return source;
    const state: StateAnswer = listing.script
      ? await stateForOverview(deps, config)
      : { kind: "none", reason: "script not installed" };
    return { ...source, state };
  }

  let state: StateAnswer | undefined;
  let reason: NoCopy = "script not installed";
  if (listing.script) {
    try {
      const result = await takeCopy(deps, config, undefined, { state: wantsState });
      state = result.state;
      // the project can also be loaded between discovery and the save
      if (result.kind === "copy" && result.copy.currentMtime !== listing.currentMtime) reason = "saving failed";
      else if (result.kind === "copy") {
        const { xpj, ...taken } = result.copy;
        const meta = { ...taken, app: listing.app };
        decodeXpj(xpj);
        writeScriptCopy(path, xpj, meta);
        return { ...copySource(meta), ...(state && { state }) };
      } else reason = result.reason;
    } catch (err) {
      // a command that fails on the MPC, or a copy that cannot be read, is a failed save
      if (err instanceof FetchFailure && err.error.kind !== "device") throw err;
      if (!(err instanceof FetchFailure) && localError(err)) throw err;
      reason = "saving failed";
    }
  }

  // an older state is never given as the current one (D6)
  throw new FetchFailure({ kind: "noCopy", reason, ...(unsaved ? {} : { name }), ...(state && { state }) });
}

/** The newer of the saved file and its AutoSave. */
async function fileSource(deps: Deps, config: Config, project: DeviceProject): Promise<ResolvedSource> {
  const dev = project.state.file;
  const line = deviceLine(project, deps.now());
  const path = copyPath(cacheDir(deps.env), project.driveKey, project.name);
  const samples: SamplesSource = {
    kind: "device",
    cacheFile: `${path}.samples.json`,
    // an AutoSave folder has its own sample folder next to its .xpj, as a saved project has
    dir: `${dirname(dev.path)}/${samplesDirName(project.name)}`,
    xpj: { mtime: dev.mtime, size: dev.size },
  };
  const result = { path, name: project.name, label: basename(dev.path), line, samples };
  if (copyIsCurrent(path, dev)) return result;

  const bytes = await transfer(deps.run, config, dev.path);
  try {
    decodeXpj(bytes);
  } catch (err) {
    throw new FetchFailure({ kind: "invalidFile", path: basename(dev.path), problem: (err as Error).message });
  }
  saveCopy(path, bytes, dev.mtime);
  return result;
}

export interface ProjectList extends Projects {
  /** Configured SSH host. */
  host: string;
}

/** Everything on the MPC; throws `offline` like `resolveSource`. */
export async function listProjects(deps: Deps): Promise<ProjectList> {
  const config = loadConfig(deps.env);
  const listing = await discover(deps.run, config);
  return { host: config.host, ...buildProjects(listing) };
}
