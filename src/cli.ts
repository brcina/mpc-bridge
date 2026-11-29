/**
 * mpc-bridge CLI. `mpc-bridge --help` lists the commands, `mpc-bridge <command> --help` their options.
 */
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import { cacheDir, hostName } from "./config.ts";
import { spawnSsh } from "./device.ts";
import { FetchFailure, type FetchError } from "./errors.ts";
import { listCached, type CachedState } from "./cache.ts";
import { loadProject } from "./parse.ts";
import { MAX_SIMILAR } from "./projects.ts";
import { selectRange } from "./range.ts";
import { renderMaterial, renderOverview, renderSequence, resolveScene, resolveSequence, resolveTracks, trackList } from "./render.ts";
import { formatAge, formatTime, listProjects, resolveSource, type Deps, type ProjectList } from "./source.ts";
import type { Project, Track } from "./model.ts";

const SOURCE_HELP = `
Without a project the project open on the MPC is used. A project name must match exactly (case-insensitive); similar names are only suggested.`;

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

const similarList = (names: string[]) =>
  names.length > MAX_SIMILAR ? `${names.slice(0, MAX_SIMILAR).join(", ")} …` : names.join(", ");

const WIFI_HINT = "Is the MPC on, on the same Wi-Fi (not the guest Wi-Fi), with developer mode enabled?";

function describe(e: FetchError, deps: Deps, noName: boolean): Exit {
  switch (e.kind) {
    case "config":
      return new Exit(2, `${e.file}: ${e.problem}`);
    case "notFound":
      return new Exit(
        1,
        e.similar.length > 0
          ? `Project "${e.name}" not found. Similar: ${similarList(e.similar)}`
          : `Project "${e.name}" not found. mpc-bridge list shows all projects.`,
      );
    case "noCurrentProject":
      return new Exit(
        1,
        "No open project detected (new and not saved yet?).\nName a project: mpc-bridge overview <name> · all projects: mpc-bridge list",
      );
    case "openNotFound":
      return new Exit(1, `Open project "${e.name}" not found on the drives (drive removed?).`);
    case "offline": {
      const host = hostName(e.host);
      if (!noName) {
        const lines = [`Offline: ${host} not reachable.`, WIFI_HINT];
        if (e.notCached) {
          const { name, similar } = e.notCached;
          lines.push(`"${name}" is not cached.${similar.length > 0 ? ` Similar: ${similarList(similar)}` : ""}`);
        }
        return new Exit(3, lines.join("\n"));
      }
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

function parseSteps(value: string): 16 | 32 {
  if (value === "16" || value === "32") return Number(value) as 16 | 32;
  throw new InvalidArgumentError("Must be 16 or 32.");
}

interface SongOptions {
  track?: string;
  steps?: 16 | 32;
}

/** Resolves the project (current one on the MPC, a name or a file) and loads it. */
async function loadSong(sourceArg: string | undefined, deps: Deps) {
  let source;
  try {
    source = await resolveSource(sourceArg, deps, "song");
  } catch (err) {
    if (err instanceof FetchFailure) throw describe(err.error, deps, sourceArg === undefined);
    throw err;
  }
  try {
    const project = loadProject(source.path);
    project.name = source.name;
    return { source, project };
  } catch (err) {
    throw new Exit(4, `${source.label}: ${(err as Error).message}`);
  }
}

/** The command tree; a new one per run, since commander keeps parse state. Sets `exit` to the exit code. */
function buildProgram(deps: Deps, io: Io, setExit: (code: number) => void): Command {
  const program = new Command("mpc-bridge")
    .description("Reads Akai MPC projects (.xpj) over SSH or from a file and describes their song content as text.")
    .addHelpText("after", SOURCE_HELP)
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr })
    // list commands with their usage line, so `material` shows "[project|file.xpj] <scene>"
    .configureHelp({ subcommandTerm: (cmd) => `${cmd.name()} ${cmd.usage()}` })
    .exitOverride();
  const trackOption = () => new Option("--track <a,b>", "only these tracks (number or name, comma-separated)");
  const stepsOption = () => new Option("--steps <16|32>", "drum grid resolution, steps per bar").argParser(parseSteps);
  const song = (source: { line: string }, text: string) => io.stdout(`${source.line}\n${text}\n`);

  program
    .command("list")
    .description("projects on the MPC, the open one marked")
    .action(async () => {
      try {
        io.stdout(renderProjectList(await listProjects(deps), deps.now()) + "\n");
      } catch (err) {
        if (!(err instanceof FetchFailure && err.error.kind === "offline")) throw err;
        io.stdout(renderOfflineList(err.error.host, listCached(cacheDir(deps.env)), deps.now()) + "\n");
        setExit(3);
      }
    });

  program
    .command("fetch")
    .description("copy a project from the MPC into the cache; prints its path")
    .argument("[project]")
    .action(async (name?: string) => {
      const source = await resolveSource(name, deps, "fetch");
      io.stderr(source.line + "\n");
      io.stdout(source.path + "\n");
    });

  program
    .command("overview")
    .description("project, key, sequences with locators, material scenes")
    .argument("[project|file.xpj]")
    .action(async (sourceArg?: string) => {
      const { source, project } = await loadSong(sourceArg, deps);
      song(source, renderOverview(project));
    });

  program
    .command("sequence")
    .description("notes of a sequence's arrangement, for a locator or bar range")
    .argument("[project|file.xpj]")
    .option("--seq <N|name>", "sequence (default: the one selected on the MPC)")
    .addOption(new Option("--locator <name|slot>", "range from this locator to the next one").conflicts("bars"))
    .option("--bars <from-to>", "bar range, e.g. 17-32")
    .addOption(trackOption())
    .addOption(stepsOption())
    .action(async (sourceArg: string | undefined, o: SongOptions & { seq?: string; locator?: string; bars?: string }) => {
      const { source, project } = await loadSong(sourceArg, deps);
      const seq = resolveSequence(project, o.seq);
      if (!seq) {
        throw new Exit(1, `Sequence ${o.seq} not found. Sequences: ${project.sequences.map((s) => `${s.index + 1} "${s.name}"`).join(", ")}`);
      }
      const sel = selectRange(seq, { locator: o.locator, bars: o.bars });
      if (sel.kind === "error") throw new Exit(sel.usage ? 2 : 1, sel.message);
      song(source, renderSequence(project, seq, sel, pickTracks(project, o.track), { steps: o.steps }));
    });

  program
    .command("material")
    .description("clips of a clip matrix scene, with their notes")
    .usage("[options] [project|file.xpj] <scene>")
    // commander allows no optional argument before a required one: the first is the scene if it stands alone
    .argument("<scene>")
    .argument("[scene-after-project]")
    .addOption(trackOption())
    .addOption(stepsOption())
    .action(async (first: string, second: string | undefined, o: SongOptions) => {
      const [sourceArg, sceneRef] = second === undefined ? [undefined, first] : [first, second];
      const { source, project } = await loadSong(sourceArg, deps);
      const scene = resolveScene(project, sceneRef);
      if (!scene) {
        throw new Exit(1, `Scene "${sceneRef}" not found. Scenes with content: ${project.scenes.map((s) => `${s.number} "${s.name}"`).join(", ") || "none"}`);
      }
      song(source, renderMaterial(project, scene, pickTracks(project, o.track), { steps: o.steps }));
    });

  return program;
}

async function run(argv: string[], deps: Deps, io: Io): Promise<number> {
  let code = 0;
  try {
    await buildProgram(deps, io, (c) => (code = c)).parseAsync(argv, { from: "user" });
  } catch (err) {
    // commander has already printed its message; --help exits 0, every other usage error 2
    if (err instanceof CommanderError) return err.exitCode === 0 ? 0 : 2;
    throw err;
  }
  return code;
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
