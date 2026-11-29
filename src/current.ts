import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { FetchFailure } from "./errors.ts";
import type { Project } from "./model.ts";
import { loadProject } from "./parse.ts";
import { resolveSource, type Deps, type ResolvedSource } from "./source.ts";

export interface CurrentProject {
  project: Project;
  /** `Source: …` */
  line: string;
}

/** Parses the resolved file; a damaged file is an `invalidFile` error. */
export function loadSourceProject(source: ResolvedSource): Project {
  try {
    const project = loadProject(source.path);
    project.name = source.name;
    return project;
  } catch (err) {
    throw new FetchFailure({ kind: "invalidFile", path: source.label, problem: (err as Error).message });
  }
}

let memo: { key: string; project: Project } | undefined;

/** The project open on the MPC, read anew on every call; parsed only when its content changed (004/D4). */
export async function loadCurrentProject(deps: Deps): Promise<CurrentProject> {
  const source = await resolveSource(undefined, deps, "song");
  const key = createHash("sha256").update(readFileSync(source.path)).digest("hex");
  if (memo?.key !== key) {
    const project = loadSourceProject(source);
    memo = { key, project };
  }
  return { project: memo.project, line: source.line };
}
