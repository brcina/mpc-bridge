import { createHash } from "node:crypto";
import type { StateAnswer } from "./channel.ts";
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
  /** What is in front of the user, when it was asked for. */
  state?: StateAnswer;
}

/** Parses the resolved file; a damaged file is an `invalidFile` error. */
export function loadSourceProject(source: ResolvedSource, bytes?: Buffer): Project {
  // read errors are local errors; only what is read can be an invalid file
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

const running = new WeakMap<Deps, { state: boolean; load: Promise<CurrentProject> }>();

/**
 * The project open on the MPC; calls at the same time share one read, so the MPC is asked once. `state` also asks what is
 * in front of the user: such a call joins a read that asks for it too, and waits for any other, to use its copy (if it
 * is one that may be used again).
 */
export function loadCurrentProject(deps: Deps, { state = false } = {}): Promise<CurrentProject> {
  const current = running.get(deps);
  if (current) {
    if (current.state || !state) return current.load;
    const again = () => loadCurrentProject(deps, { state });
    return current.load.then(again, (err: unknown) => {
      // a refused copy says more when the state is asked too; anything else would only fail a second time
      if (err instanceof FetchFailure && err.error.kind === "noCopy") return again();
      throw err;
    });
  }
  const load = readCurrentProject(deps, state).finally(() => running.delete(deps));
  running.set(deps, { state, load });
  return load;
}

/** Parsed again only when the content changed. */
async function readCurrentProject(deps: Deps, state: boolean): Promise<CurrentProject> {
  const source = await resolveSource(undefined, deps, "song", { state });
  const bytes = readFileSync(source.path);
  const key = `${source.name}\0${createHash("sha256").update(bytes).digest("hex")}`;
  if (memo?.key !== key) {
    const project = loadSourceProject(source, bytes);
    memo = { key, project };
  }
  // the memo keeps the parsed project; the sample files are looked up on every call (cache file: cheap, failures retried)
  const sampleFiles = await loadSampleFiles(source, deps, memo.project);
  return { project: { ...memo.project, sampleFiles }, line: source.line, ...(source.state && { state: source.state }) };
}
