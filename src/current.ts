import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { FetchFailure } from "./errors.ts";
import type { Project } from "./model.ts";
import { parseProject } from "./parse.ts";
import { loadSampleFiles } from "./samples.ts";
import { resolveSource, type Deps, type ResolvedSource } from "./source.ts";
import { decodeXpj } from "./xpj.ts";

export interface CurrentProject {
  project: Project;
  /** `Source: …` */
  line: string;
}

/** Parses the resolved file; a damaged file is an `invalidFile` error. */
export function loadSourceProject(source: ResolvedSource, bytes?: Buffer): Project {
  // read errors are local errors (020/D5), only what is read can be an invalid file
  const data = bytes ?? readFileSync(source.path);
  try {
    const project = parseProject(decodeXpj(data));
    project.name = source.name;
    return project;
  } catch (err) {
    throw new FetchFailure({ kind: "invalidFile", path: source.label, problem: (err as Error).message });
  }
}

let memo: { key: string; project: Project } | undefined;

const running = new WeakMap<Deps, Promise<CurrentProject>>();

/** The project open on the MPC; calls at the same time share one read, so the MPC is asked once. */
export function loadCurrentProject(deps: Deps): Promise<CurrentProject> {
  const current = running.get(deps);
  if (current) return current;
  const load = readCurrentProject(deps).finally(() => running.delete(deps));
  running.set(deps, load);
  return load;
}

/** Parsed again only when the content changed. */
async function readCurrentProject(deps: Deps): Promise<CurrentProject> {
  const source = await resolveSource(undefined, deps, "song");
  const bytes = readFileSync(source.path);
  const key = `${source.name}\0${createHash("sha256").update(bytes).digest("hex")}`;
  if (memo?.key !== key) {
    const project = loadSourceProject(source, bytes);
    memo = { key, project };
  }
  // the memo keeps the parsed project; the sample files are looked up on every call (cache file: cheap, failures retried)
  const sampleFiles = await loadSampleFiles(source, deps, memo.project);
  return { project: { ...memo.project, sampleFiles }, line: source.line };
}
