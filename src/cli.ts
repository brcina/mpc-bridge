/**
 * mpc-bridge CLI.
 *
 *   node src/cli.ts list
 *   node src/cli.ts fetch    [project]
 *   node src/cli.ts overview [project|file.xpj]
 *   node src/cli.ts sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
 *   node src/cli.ts material [project|file.xpj] <scene> [--track a,b] [--steps 16|32]
 */
import { parseArgs } from "node:util";
import { cacheDir, hostName } from "./config.ts";
import { spawnSsh } from "./device.ts";
import { FetchFailure, type FetchError } from "./errors.ts";
import { listCached, type CachedState } from "./cache.ts";
import { loadProject } from "./parse.ts";
import { selectRange } from "./range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene, resolveSequence, resolveTracks, trackList } from "./render.ts";
import { formatAge, formatTime, listProjects, resolveSource, type Deps, type ProjectList } from "./source.ts";
import type { Project, Track } from "./model.ts";

const USAGE = `Usage:
  mpc-bridge list
  mpc-bridge fetch    [project]
  mpc-bridge overview [project|file.xpj]
  mpc-bridge sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
  mpc-bridge material [project|file.xpj] <scene> [--track a,b] [--steps 16|32]

Without a project the project open on the MPC is used. A project name is matched case-insensitively (partial names work).`;

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

class Exit extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const WIFI_HINT = "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?";

function describe(e: FetchError, deps: Deps, noName: boolean): Exit {
  switch (e.kind) {
    case "config":
      return new Exit(2, `${e.file}: ${e.problem}`);
    case "notFound":
      return new Exit(1, `Project "${e.name}" not found. mpc-bridge list shows all projects.`);
    case "ambiguous":
      return new Exit(1, `"${e.name}" is ambiguous: ${e.matches.join(", ")}`);
    case "noCurrentProject":
      return new Exit(
        1,
        "No open project detected (new and not saved yet?).\nName a project: mpc-bridge overview <name> · all projects: mpc-bridge list",
      );
    case "openNotFound":
      return new Exit(1, `Open project "${e.name}" not found on the drives (drive removed?).`);
    case "offline": {
      const host = hostName(e.host);
      if (!noName) return new Exit(3, `Offline: ${host} not reachable.\n${WIFI_HINT}`);
      const now = deps.now();
      const cached = listCached(cacheDir(deps.env))
        .map((c) => `${c.name} (${formatAge(new Date(c.mtime * 1000), now)})`)
        .join(", ");
      const lines = [`Offline: ${host} not reachable, no current project.`, WIFI_HINT];
      if (cached) lines.push(`Cached: ${cached} · mpc-bridge overview <name>`);
      return new Exit(3, lines.join("\n"));
    }
    case "hostKey":
      return new Exit(
        3,
        `SSH does not know the host key of ${hostName(e.host)} yet.\nConnect once by hand and confirm: ssh ${e.host}`,
      );
    case "loginRefused":
      return new Exit(3, `SSH login to ${e.host} refused: no matching key.\nCopy your key once: ssh-copy-id ${e.host}`);
    case "connectionRefused":
      return new Exit(3, `${hostName(e.host)} refuses SSH connections. Is developer mode enabled?`);
    case "device":
      return new Exit(3, e.stderr || "Command on the MPC failed.");
    case "fileNotFound":
      return new Exit(1, `File not found: ${e.path}`);
    case "invalidFile":
      return new Exit(4, `${e.path}: ${e.problem}`);
  }
}

function columns(rows: { mark: string; name: string; when: string; drive: string }[]): string[] {
  const nameW = Math.max(20, ...rows.map((r) => r.name.length));
  const whenW = Math.max(0, ...rows.map((r) => r.when.length));
  return rows.map((r) => `  ${r.mark}${r.name.padEnd(nameW)} ${r.when.padEnd(whenW)}  ${r.drive}`);
}

function renderProjectList(list: ProjectList, now: Date): string {
  const at = (epoch: number) => formatTime(new Date(epoch * 1000), now);
  const rows = list.projects.map((p) => ({
    mark: p === list.open ? "▶ " : "  ",
    name: p.name,
    when: [p.saved && `saved ${at(p.saved.mtime)}`, p.autosave && `AutoSave ${at(p.autosave.mtime)}`]
      .filter(Boolean)
      .join(" · "),
    drive: p.drive,
  }));
  const openNote = list.open
    ? ` (open: ${list.open.name})`
    : list.openNotFound !== undefined
      ? ` (open: ${list.openNotFound}, not found on the drives)`
      : "";
  return [`Projects on ${hostName(list.host)}${openNote}`, ...columns(rows)].join("\n");
}

function renderOfflineList(host: string, cached: CachedState[], now: Date): string {
  const head = `Offline: ${hostName(host)} not reachable.`;
  if (!cached.length) return `${head} No cached states.`;
  const rows = cached.map((c) => {
    const d = new Date(c.mtime * 1000);
    return { mark: "  ", name: c.name, when: `state of ${formatTime(d, now)} (${formatAge(d, now)})`, drive: c.drive };
  });
  return [`${head} Cached states:`, ...columns(rows)].join("\n");
}

function pickTracks(project: Project, list?: string): Track[] | undefined {
  if (list === undefined) return undefined;
  const { tracks, missing } = resolveTracks(project, list);
  if (missing.length) throw new Exit(1, `Track "${missing.join('", "')}" not found. Tracks: ${trackList(project)}`);
  return tracks;
}

async function run(argv: string[], deps: Deps, io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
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
  } catch (err) {
    throw new Exit(2, `${(err as Error).message}\n${USAGE}`);
  }
  const { values, positionals } = parsed;
  const [command, ...args] = positionals;
  if (values.help) {
    io.stdout(USAGE + "\n");
    return 0;
  }
  if (!command) throw new Exit(2, USAGE);

  const usage = () => new Exit(2, USAGE);
  if (command === "list") {
    if (args.length) throw usage();
    try {
      io.stdout(renderProjectList(await listProjects(deps), deps.now()) + "\n");
      return 0;
    } catch (err) {
      if (!(err instanceof FetchFailure && err.error.kind === "offline")) throw err;
      io.stdout(renderOfflineList(err.error.host, listCached(cacheDir(deps.env)), deps.now()) + "\n");
      return 3;
    }
  }
  if (command === "fetch") {
    if (args.length > 1) throw usage();
    const source = await resolveSource(args[0], deps, "fetch");
    io.stderr(source.line + "\n");
    io.stdout(source.path + "\n");
    return 0;
  }
  if (command !== "overview" && command !== "sequence" && command !== "material") {
    throw new Exit(2, `Unknown command "${command}".\n${USAGE}`);
  }

  let sourceArg: string | undefined;
  let sceneRef: string | undefined;
  if (command === "material") {
    if (args.length < 1 || args.length > 2) throw usage();
    if (args.length === 2) [sourceArg, sceneRef] = args;
    else sceneRef = args[0];
  } else {
    if (args.length > 1) throw usage();
    sourceArg = args[0];
  }

  let source;
  try {
    source = await resolveSource(sourceArg, deps, "song");
  } catch (err) {
    if (err instanceof FetchFailure) throw describe(err.error, deps, sourceArg === undefined);
    throw err;
  }
  let project: Project;
  try {
    project = loadProject(source.path);
    project.name = source.name;
  } catch (err) {
    throw new Exit(4, `${source.label}: ${(err as Error).message}`);
  }
  const steps = values.steps === "32" ? 32 : values.steps === "16" ? 16 : undefined;

  let text: string;
  if (command === "overview") {
    text = renderOverview(project);
  } else if (command === "sequence") {
    const seq = resolveSequence(project, values.seq);
    if (!seq) {
      throw new Exit(1, `Sequence ${values.seq} not found. Sequences: ${project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ")}`);
    }
    const sel = selectRange(seq, { locator: values.locator, bars: values.bars });
    if (sel.kind === "error") throw new Exit(sel.usage ? 2 : 1, sel.message);
    text = renderSequence(project, seq, sel, pickTracks(project, values.track), { steps });
  } else {
    const scene = resolveScene(project, sceneRef!);
    if (!scene) {
      throw new Exit(1, `Scene "${sceneRef}" not found. Scenes with content: ${project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none"}`);
    }
    text = renderMaterial(project, scene, pickTracks(project, values.track), { steps });
  }
  io.stdout(`${source.line}\n${text}\n`);
  return 0;
}

export async function runCli(argv: string[], deps: Deps, io: Io): Promise<number> {
  try {
    return await run(argv, deps, io);
  } catch (err) {
    if (err instanceof Exit) {
      io.stderr(err.message + "\n");
      return err.code;
    }
    if (err instanceof FetchFailure) {
      const e = describe(err.error, deps, false);
      io.stderr(e.message + "\n");
      return e.code;
    }
    throw err;
  }
}

if (import.meta.main) {
  const deps: Deps = { run: spawnSsh, now: () => new Date(), env: process.env };
  const io: Io = { stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) };
  process.exitCode = await runCli(process.argv.slice(2), deps, io);
}
