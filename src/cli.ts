/**
 * mpc-bridge CLI (local files for now; `fetch` over SSH comes next).
 *
 *   node src/cli.ts overview <file.xpj>
 *   node src/cli.ts sequence <file.xpj> [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
 *   node src/cli.ts material <file.xpj> <scene> [--track a,b] [--steps 16|32]
 */
import { parseArgs } from "node:util";
import { loadProject } from "./parse.ts";
import { selectRange } from "./range.ts";
import { musicalTracks, renderMaterial, renderOverview, renderSequence, resolveScene, resolveSequence, resolveTracks } from "./render.ts";
import type { Project, Track } from "./model.ts";

const USAGE = `Usage:
  mpc-bridge overview <file.xpj>
  mpc-bridge sequence <file.xpj> [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
  mpc-bridge material <file.xpj> <scene> [--track a,b] [--steps 16|32]`;

function fail(msg: string, code = 1): never {
  console.error(msg);
  process.exit(code);
}

function pickTracks(project: Project, list?: string): Track[] | undefined {
  if (list === undefined) return undefined;
  const { tracks, missing } = resolveTracks(project, list);
  if (missing.length) fail(`Track "${missing.join('", "')}" not found. Tracks: ${musicalTracks(project).map((t) => `${t.index + 1} ${t.name}`).join(", ")}`);
  return tracks;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seq: { type: "string" },
    locator: { type: "string" },
    bars: { type: "string" },
    track: { type: "string" },
    steps: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

const [command, file, sceneRef] = positionals;
if (values.help || !command) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}
if (!file) fail(USAGE, 2);

const project = loadProject(file);
const steps = values.steps === "32" ? 32 : values.steps === "16" ? 16 : undefined;

switch (command) {
  case "overview":
    console.log(renderOverview(project));
    break;
  case "sequence": {
    const seq = resolveSequence(project, values.seq);
    if (!seq) fail(`Sequence ${values.seq} not found. Sequences: ${project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ")}`);
    const sel = selectRange(seq, { locator: values.locator, bars: values.bars });
    if (sel.kind === "error") fail(sel.message, values.locator !== undefined && values.bars !== undefined ? 2 : 1);
    console.log(renderSequence(project, seq, sel, pickTracks(project, values.track), { steps }));
    break;
  }
  case "material": {
    if (!sceneRef) fail(USAGE, 2);
    const scene = resolveScene(project, sceneRef);
    if (!scene) fail(`Scene "${sceneRef}" not found. Scenes with content: ${project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none"}`);
    console.log(renderMaterial(project, scene, pickTracks(project, values.track), { steps }));
    break;
  }
  default:
    fail(`Unknown command "${command}".\n${USAGE}`, 2);
}
