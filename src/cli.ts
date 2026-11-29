/**
 * mpc-bridge CLI (local files for now; `fetch` over SSH comes next). `mpc-bridge --help` lists the commands.
 */
import { Command, InvalidArgumentError, Option } from "commander";
import { loadProject } from "./parse.ts";
import { selectRange } from "./range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene, resolveSequence, resolveTracks, trackList } from "./render.ts";
import type { Project, Track } from "./model.ts";

/** Exit codes: 1 = not found / failed, 2 = wrong usage (as commander uses for its own usage errors). */
function fail(msg: string, code = 1): never {
  console.error(msg);
  process.exit(code);
}

function pickTracks(project: Project, list?: string): Track[] | undefined {
  if (list === undefined) return undefined;
  const { tracks, missing } = resolveTracks(project, list);
  if (missing.length) fail(`Track "${missing.join('", "')}" not found. Tracks: ${trackList(project)}`);
  return tracks;
}

function parseSteps(value: string): 16 | 32 {
  if (value === "16" || value === "32") return Number(value) as 16 | 32;
  throw new InvalidArgumentError("Must be 16 or 32.");
}

const trackOption = () => new Option("--track <a,b>", "only these tracks (number or name, comma-separated)");
const stepsOption = () => new Option("--steps <16|32>", "drum grid resolution, steps per bar").argParser(parseSteps);

const program = new Command("mpc-bridge")
  .description("Reads an Akai MPC project (.xpj) and describes its song content as text.")
  .exitOverride((err) => process.exit(err.exitCode === 0 ? 0 : 2));

program
  .command("overview")
  .description("project, key, sequences with locators, material scenes")
  .argument("<file.xpj>")
  .action((file: string) => {
    console.log(renderOverview(loadProject(file)));
  });

program
  .command("sequence")
  .description("notes of a sequence's arrangement, for a locator or bar range")
  .argument("<file.xpj>")
  .option("--seq <N|name>", "sequence (default: the one selected on the MPC)")
  .addOption(new Option("--locator <name|slot>", "range from this locator to the next one").conflicts("bars"))
  .option("--bars <from-to>", "bar range, e.g. 17-32")
  .addOption(trackOption())
  .addOption(stepsOption())
  .action((file: string, o: { seq?: string; locator?: string; bars?: string; track?: string; steps?: 16 | 32 }) => {
    const project = loadProject(file);
    const seq = resolveSequence(project, o.seq);
    if (!seq) fail(`Sequence ${o.seq} not found. Sequences: ${project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ")}`);
    const sel = selectRange(seq, { locator: o.locator, bars: o.bars });
    if (sel.kind === "error") fail(sel.message, sel.usage ? 2 : 1);
    console.log(renderSequence(project, seq, sel, pickTracks(project, o.track), { steps: o.steps }));
  });

program
  .command("material")
  .description("clips of a clip matrix scene, with their notes")
  .argument("<file.xpj>")
  .argument("<scene>", "scene number or name")
  .addOption(trackOption())
  .addOption(stepsOption())
  .action((file: string, sceneRef: string, o: { track?: string; steps?: 16 | 32 }) => {
    const project = loadProject(file);
    const scene = resolveScene(project, sceneRef);
    if (!scene) fail(`Scene "${sceneRef}" not found. Scenes with content: ${project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none"}`);
    console.log(renderMaterial(project, scene, pickTracks(project, o.track), { steps: o.steps }));
  });

program.parse();
