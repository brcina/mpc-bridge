#!/usr/bin/env node
/**
 * mpc-bridge CLI.
 *
 *   node src/cli.ts list
 *   node src/cli.ts fetch    [project]
 *   node src/cli.ts overview [project|file.xpj]
 *   node src/cli.ts sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
 *   node src/cli.ts material [project|file.xpj] <scene> [--track a,b] [--steps 16|32]
 *   node src/cli.ts mcp
 */
import { parseArgs } from "node:util";
import { cacheDir, hostName } from "./config.ts";
import { spawnSsh } from "./device.ts";
import { FetchFailure, type FetchError } from "./errors.ts";
import { listCached, type CachedState } from "./cache.ts";
import { startMcpServer } from "./mcp.ts";
import { loadProject } from "./parse.ts";
import { describeError, WIFI_HINT } from "./messages.ts";
import { materialText, overviewText, sequenceText, type ViewResult } from "./views.ts";
import { formatAge, formatTime, listProjects, resolveSource, type Deps, type ProjectList } from "./source.ts";
import type { Project } from "./model.ts";

const USAGE = `Usage:
  mpc-bridge list
  mpc-bridge fetch    [project]
  mpc-bridge overview [project|file.xpj]
  mpc-bridge sequence [project|file.xpj] [--seq N|name] [--locator name|slot | --bars 17-32] [--track a,b] [--steps 16|32]
  mpc-bridge material [project|file.xpj] <scene> [--track a,b] [--steps 16|32]
  mpc-bridge mcp       start the MCP server on stdio (for MCP clients)

Without a project the project open on the MPC is used. A project name must match exactly (case-insensitive); similar names are only suggested.`;

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** CLI error: the shared message, plus the cached projects when offline without a name. */
function describe(e: FetchError, deps: Deps, noName: boolean): Exit {
  const d = describeError(e, "cli");
  if (e.kind === "offline" && noName) {
    const now = deps.now();
    const cached = listCached(cacheDir(deps.env))
      .map((c) => `${c.name} (${formatAge(new Date(c.mtime * 1000), now)})`)
      .join(", ");
    const lines = [`Offline: ${hostName(e.host)} not reachable, no current project.`, WIFI_HINT];
    if (cached) lines.push(`Cached: ${cached} · mpc-bridge overview <name>`);
    return new Exit(3, lines.join("\n"));
  }
  return new Exit(d.code, d.message);
}

class Exit extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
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
  if (command === "mcp") {
    if (args.length) throw usage();
    await startMcpServer(deps);
    return 0;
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

  const tracks = values.track?.split(",").map((r) => r.trim()).filter(Boolean);
  let result: ViewResult;
  if (command === "overview") {
    result = overviewText(project);
  } else if (command === "sequence") {
    result = sequenceText(project, {
      sequence: values.seq,
      locator: values.locator,
      bars: values.bars,
      tracks,
      steps,
    });
  } else {
    result = materialText(project, { scene: sceneRef!, tracks, steps });
  }
  if ("invalid" in result) throw new Exit(result.usage ? 2 : 1, result.invalid);
  if ("notFound" in result) throw new Exit(1, result.notFound);
  const text = result.text;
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
