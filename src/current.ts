import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { FetchFailure } from "./errors.ts";
import type { Project } from "./model.ts";
import { parseProject } from "./parse.ts";
import { resolveSource, type Deps, type ResolvedSource } from "./source.ts";
import { decodeXpj } from "./xpj.ts";

export interface CurrentProject {
  project: Project;
  /** `Source: …` */
  line: string;
}

/** Parses the resolved file; a damaged file is an `invalidFile` error. */
export function loadSourceProject(source: ResolvedSource, bytes?: Buffer): Project {
  try {
    const project = parseProject(decodeXpj(bytes ?? readFileSync(source.path)));
    project.name = source.name;
    return project;
  } catch (err) {
    throw new FetchFailure({ kind: "invalidFile", path: source.label, problem: (err as Error).message });
  }
}

let memo: { key: string; project: Project } | undefined;

/** The project open on the MPC; parsed again only when its content changed. */
export async function loadCurrentProject(deps: Deps): Promise<CurrentProject> {
  const source = await resolveSource(undefined, deps, "song");
  const bytes = readFileSync(source.path);
  const key = `${source.name}\0${createHash("sha256").update(bytes).digest("hex")}`;
  if (memo?.key !== key) {
    const project = loadSourceProject(source, bytes);
    memo = { key, project };
  }
  return { project: memo.project, line: source.line };
}
