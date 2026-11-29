import { statSync } from "node:fs";
import { FetchFailure } from "./errors.ts";
import type { Project } from "./model.ts";
import { loadProject } from "./parse.ts";
import { resolveSource, type Deps } from "./source.ts";

export interface CurrentProject {
  project: Project;
  /** `Source: …` */
  line: string;
}

let memo: { key: string; project: Project } | undefined;

/** The project open on the MPC; never served from the cache when the MPC is unreachable. Parsed files are kept in memory. */
export async function loadCurrentProject(deps: Deps): Promise<CurrentProject> {
  const source = await resolveSource(undefined, deps, "song");
  const st = statSync(source.path);
  const key = `${source.path}\0${st.mtimeMs}\0${st.size}`;
  if (memo?.key !== key) {
    let project: Project;
    try {
      project = loadProject(source.path);
    } catch (err) {
      throw new FetchFailure({ kind: "invalidFile", path: source.label, problem: (err as Error).message });
    }
    project.name = source.name;
    memo = { key, project };
  }
  return { project: memo.project, line: source.line };
}
