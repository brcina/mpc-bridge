/**
 * mpc-bridge CLI (local files for now; `fetch` over SSH comes next).
 *
 *   node src/cli.ts overview <file.xpj> [--seq N]
 *   node src/cli.ts track    <file.xpj> <Spur-Nr|Name> [--seq N] [--steps 16|32]
 *   node src/cli.ts tracks   <file.xpj> [--seq N]          all musical tracks in detail
 */
import { parseArgs } from "node:util";
import { loadProject } from "./parse.ts";
import { musicalTracks, renderOverview, renderTrack, resolveSequence, resolveTrack } from "./render.ts";

const USAGE = `Verwendung:
  mpc-bridge overview <datei.xpj> [--seq N]
  mpc-bridge track    <datei.xpj> <Spur-Nr|Name> [--seq N] [--steps 16|32]
  mpc-bridge tracks   <datei.xpj> [--seq N]`;

function fail(msg: string): never {
  console.error(msg);
  process.exit(2);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seq: { type: "string" },
    steps: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
});

const [command, file, trackRef] = positionals;
if (values.help || !command) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 2);
}
if (!file) fail(USAGE);

const project = loadProject(file);
const seq = resolveSequence(project, values.seq);
if (!seq) fail(`Sequenz ${values.seq} nicht gefunden. Vorhanden: ${project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ")}`);
const steps = values.steps === "32" ? 32 : values.steps === "16" ? 16 : undefined;

switch (command) {
  case "overview":
    console.log(renderOverview(project, values.seq));
    break;
  case "track": {
    if (!trackRef) fail(USAGE);
    const track = resolveTrack(project, trackRef);
    if (!track) fail(`Spur "${trackRef}" nicht gefunden. Vorhanden: ${musicalTracks(project).map((t) => `${t.index + 1} ${t.name}`).join(", ")}`);
    console.log(renderTrack(project, track, seq, { steps }));
    break;
  }
  case "tracks":
    console.log(musicalTracks(project).map((t) => renderTrack(project, t, seq, { steps })).join("\n\n"));
    break;
  default:
    fail(`Unbekannter Befehl "${command}".\n${USAGE}`);
}
