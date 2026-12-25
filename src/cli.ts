#!/usr/bin/env node
/**
 * mpc-mate CLI. `mpc-mate --help` lists the commands, `mpc-mate <command> --help` their options.
 */
import { readFileSync } from "node:fs";
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import { hostName, loadConfig } from "./config.ts";
import {
  copyScript,
  deployScript,
  readBuiltScript,
  reloadProblem,
  reloadScript,
  removeScript,
  restartWithoutScript,
  restartWithScript,
} from "./deploy.ts";
import { FetchFailure, localError, type FetchError } from "./errors.ts";
import { startMcpServer } from "./mcp.ts";
import { takeBackClip, writeClip, type NoteInput } from "./write.ts";
import { loadSourceProject } from "./current.ts";
import { stateText, readCurrentState } from "./state.ts";
import { loadSampleFiles } from "./samples.ts";
import { cliHelp, describeError } from "./messages.ts";
import { ping, PROTOCOL, withPort } from "./channel.ts";
import { buildScript, ScriptError } from "./script.ts";
import { REAL_MIDI_ENV, findCard, openPort } from "./midi.ts";
import { shellQuote, spawnSsh } from "./ssh.ts";
import { materialText, overviewText, sequenceText, type ViewResult } from "./views.ts";
import { formatTime, listProjects, resolveSource, type Deps, type ProjectList } from "./source.ts";

const SOURCE_HELP = `
Without a project the project open on the MPC is used. A project name must match exactly (case-insensitive); similar names are only suggested.`;

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

/** CLI error with the shared message. */
function describe(e: FetchError): Exit {
  const d = describeError(e, "cli");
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

function parseSteps(value: string): 16 | 32 {
  if (value === "16" || value === "32") return Number(value) as 16 | 32;
  throw new InvalidArgumentError("Must be 16 or 32.");
}

/** Command-line flags shared by `sequence` and `material`; flat because flags are (`--track Kit --pad A01`). */
interface NoteViewFlags {
  track?: string;
  pad?: string;
  steps?: 16 | 32;
}

function wholeNumber(value: string): number {
  if (!/^-?\d+$/.test(value.trim())) throw new InvalidArgumentError("Must be a whole number.");
  return Number(value);
}

/** `Lead:2`: the track may hold colons, so the last one splits. */
function parseCopyOf(value: string): { track: string; scene: number } {
  const at = value.lastIndexOf(":");
  const scene = Number(value.slice(at + 1));
  if (at < 1 || !Number.isInteger(scene))
    throw new Exit(2, 'The clip to copy is meant as "<track>:<scene>", for example Lead:2.');
  return { track: value.slice(0, at), scene };
}

/** The notes of a `write`: a JSON list, or an object with the list as `notes`. */
function readNotes(file: string): NoteInput[] {
  let text: string;
  try {
    text = readFileSync(file === "-" ? 0 : file, "utf8");
  } catch (err) {
    const known = localError(err);
    if (known) throw new FetchFailure(known);
    throw err;
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Exit(2, `${file === "-" ? "Standard input" : file} is not valid JSON.`);
  }
  const notes = Array.isArray(data) ? data : (data as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(notes)) throw new Exit(2, "Expected a list of notes, or an object with a list `notes`.");
  return notes as NoteInput[];
}

/** A blank name is almost always an empty variable in a script, not "the open project". */
function checkProjectArg(arg: string | undefined): void {
  if (arg !== undefined && arg.trim() === "") throw new Exit(2, "Project name is empty.");
}

/** Resolves the project (current one on the MPC, a name or a file) and loads it. */
async function loadSong(sourceArg: string | undefined, deps: Deps, options: { state?: boolean } = {}) {
  checkProjectArg(sourceArg);
  let source;
  try {
    source = await resolveSource(sourceArg, deps, "song", options);
  } catch (err) {
    if (err instanceof FetchFailure) throw describe(err.error);
    throw err;
  }
  try {
    const project = loadSourceProject(source);
    project.sampleFiles = await loadSampleFiles(source, deps, project);
    return { source, project };
  } catch (err) {
    if (err instanceof FetchFailure) throw describe(err.error);
    throw err;
  }
}

/** Prints a view with the source line, or turns its error into an exit code. */
function printView(io: Io, source: { line: string }, result: ViewResult): void {
  if ("invalid" in result) throw new Exit(result.usage ? 2 : 1, result.invalid);
  if ("notFound" in result) throw new Exit(1, result.notFound);
  io.stdout(`${source.line}\n${result.text}\n`);
}

const RELOAD_OTHERS_NOTE = "A reload loads every unsigned script on the MPC again, not only this one.";

/** The command tree; a new one per run, since commander keeps parse state. */
function buildProgram(deps: Deps, io: Io): Command {
  const program = new Command("mpc-mate")
    .description("Reads Akai MPC projects (.xpj) over SSH or from a file and describes their song content as text.")
    .addHelpText("after", SOURCE_HELP)
    .configureOutput({ writeOut: io.stdout, writeErr: io.stderr })
    // list commands with their usage line, so `material` shows "[project|file.xpj] <scene>"
    .configureHelp({ subcommandTerm: (cmd) => `${cmd.name()} ${cmd.usage()}` })
    .exitOverride();
  const trackOption = () => new Option("--track <a,b>", "only these tracks (number or name, comma-separated)");
  const padOption = () =>
    new Option(
      "--pad <a,b>",
      "only these pads of the drum kit in --track (label like A01, or exact name; comma-separated)",
    );
  const stepsOption = () => new Option("--steps <16|32>", "drum grid resolution, steps per bar").argParser(parseSteps);

  program
    .command("list")
    .description("projects on the MPC, the open one marked")
    .action(async () => {
      io.stdout(renderProjectList(await listProjects(deps), deps.now()) + "\n");
    });

  program
    .command("fetch")
    .description("copy a project from the MPC to a local file; prints its path")
    .argument("[project]")
    .action(async (name?: string) => {
      checkProjectArg(name);
      const source = await resolveSource(name, deps, "fetch");
      io.stderr(source.line + "\n");
      io.stdout(source.path + "\n");
    });

  program
    .command("overview")
    .description("project, key, sequences with locators, material scenes")
    .argument("[project|file.xpj]")
    .action(async (sourceArg?: string) => {
      const { source, project } = await loadSong(sourceArg, deps, { state: true });
      if (source.state) io.stdout(`${stateText(source.state)}\n`);
      printView(io, source, overviewText(project));
    });

  program
    .command("sequence")
    .description("notes of a sequence's arrangement, for a locator or bar range")
    .argument("[project|file.xpj]")
    .option("--seq <N|name>", "sequence (default: the one selected on the MPC)")
    .addOption(new Option("--locator <name|slot>", "range from this locator to the next one").conflicts("bars"))
    .option("--bars <from-to>", "bar range, e.g. 17-32, numbered as the output shows them")
    .addOption(trackOption())
    .addOption(padOption())
    .addOption(stepsOption())
    .action(
      async (sourceArg: string | undefined, o: NoteViewFlags & { seq?: string; locator?: string; bars?: string }) => {
        const { source, project } = await loadSong(sourceArg, deps);
        const tracks = o.track?.split(",");
        printView(
          io,
          source,
          sequenceText(project, {
            sequence: o.seq,
            locator: o.locator,
            bars: o.bars,
            tracks,
            pads: o.pad?.split(","),
            steps: o.steps,
          }),
        );
      },
    );

  program
    .command("material")
    .description("clips of a clip matrix scene, with their notes")
    .usage("[options] [project|file.xpj] <scene>")
    // commander allows no optional argument before a required one: the first is the scene if it stands alone
    .argument("<scene>")
    .argument("[scene-after-project]")
    .option("--bars <from-to>", "bar range of the clips, e.g. 3-4, numbered as the output shows them")
    .addOption(trackOption())
    .addOption(padOption())
    .addOption(stepsOption())
    .action(async (first: string, second: string | undefined, o: NoteViewFlags & { bars?: string }) => {
      const [sourceArg, scene] = second === undefined ? [undefined, first] : [first, second];
      const { source, project } = await loadSong(sourceArg, deps);
      printView(
        io,
        source,
        materialText(project, {
          scene,
          bars: o.bars,
          tracks: o.track?.split(","),
          pads: o.pad?.split(","),
          steps: o.steps,
        }),
      );
    });

  program
    .command("state")
    .description("what is in front of you on the MPC: selected clip and track, screen, playback, started clips")
    .action(async () => {
      io.stdout((await readCurrentState(deps)) + "\n");
    });

  program
    .command("ping")
    .description("ask the script of mpc-mate on the MPC whether it answers")
    .action(async () => {
      const config = loadConfig(deps.env);
      const answer = await withPort(deps.midi, config, (port) => ping(port, config));
      if (answer.kind === "failed")
        throw new ScriptError(`No answer from the MPC: ${answer.reason}. ${cliHelp(answer.reason)}`);
      if (answer.version !== PROTOCOL)
        throw new ScriptError(`No fitting answer from the MPC: script is outdated. ${cliHelp("script is outdated")}`);
      io.stdout(`The script on the MPC answers, script version ${answer.version}.\n`);
    });

  const script = program.command("script").description("build, install and remove Lua device scripts for the MPC");
  script
    .command("build")
    .description("build a Lua script for the MPC; writes <name>.lua (with the identifier of its source) and <name>.ini")
    .argument("<source.lua>", 'the script, with a line `local BUILD_ID = "dev"`; <name>.ini.in sits next to it')
    .option("--out <folder>", "where the pair is written", "build")
    .action(async (source: string, o: { out: string }) => {
      const r = buildScript({ source, outDir: o.out, syntaxCheck: deps.syntaxCheck });
      r.warnings.forEach((w) => io.stderr(`${w}\n`));
      io.stdout(`Built ${r.luaPath} (${r.bytes} bytes) and ${r.iniPath}\nidentifier ${r.buildId}\n`);
    });
  script
    .command("deploy")
    .description("copy a built script to the MPC and let the app load it again; replaces the one installed before")
    .addHelpText("after", `\n${RELOAD_OTHERS_NOTE}`)
    .argument("<name.lua>", "the .lua file that script build wrote, with its .ini next to it")
    .option("--no-reload", "only copy; the running script stays as it is")
    .option("--restart", "restart the MPC app so that the script runs; closes the open project")
    .action(async (file: string, o: { reload: boolean; restart?: boolean }) => {
      const built = readBuiltScript(file);
      const config = loadConfig(deps.env);
      const quoted = /^[\w./-]+$/.test(file) ? file : shellQuote(file);
      if (o.restart) {
        // the port first: without the cable nothing on the MPC is changed, and the missing cable is named at once
        const port = await deps.midi((config.saveSeconds + 10) * 1000);
        try {
          await copyScript(deps.run, config, built);
          io.stdout(`Copied ${built.name} to the MPC. Restarting the MPC app ...\n`);
          const loaded = await restartWithScript(deps, config, built, port);
          io.stdout(`Loaded: [mpc-mate] script ${loaded.version} ready ${loaded.buildId}\n`);
        } finally {
          port.close();
        }
        return;
      }
      const out = await deployScript(deps, config, built, { reload: o.reload });
      io.stdout(`Copied ${built.name} to the MPC.\n`);
      if (out.kind === "reloaded") {
        io.stdout(`Script reloaded: [mpc-mate] script ${out.version} ready ${out.buildId}\n`);
        if (out.others > 0) io.stdout(`${RELOAD_OTHERS_NOTE}\n`);
      } else if (out.why === "no-reload") {
        io.stdout("The running script is not changed. Load the new one with: mpc-mate script reload\n");
      } else if (out.why === "not-installed") {
        io.stdout(
          `Installed for the first time. The app loads it at its next start: save the project, then ${`mpc-mate script deploy ${quoted} --restart`} (or switch Unverified Controller Scripts off and on in Preferences). If a script was running before (after script remove), mpc-mate script reload is enough.\n`,
        );
      } else if (out.why === "not-running") {
        io.stdout(
          `The script on the MPC is not running. Check that Enable Enhancements and Unverified Controller Scripts are on, then switch Unverified Controller Scripts off and on in Preferences, or use ${`mpc-mate script deploy ${quoted} --restart`} (closes the open project).\n`,
        );
      } else if (out.why === "reload" && out.result.kind === "refused") {
        io.stdout(`${reloadProblem(out.result, config)}\n`);
      } else if (out.why === "reload") {
        // the script may not be running any more: not a success for whoever called deploy
        throw new ScriptError(reloadProblem(out.result, config));
      }
    });
  script
    .command("reload")
    .description("make the MPC app load the script files again; the open project stays open")
    .addHelpText(
      "after",
      `\n${RELOAD_OTHERS_NOTE} It writes one setting, Enhancements.UnverifiedControllerScripts, off and on.`,
    )
    .action(async () => {
      const r = await reloadScript(deps, loadConfig(deps.env));
      io.stdout(`Script reloaded: [mpc-mate] script ${r.version} ready ${r.buildId}\n`);
      if (r.others > 0) io.stdout(`${RELOAD_OTHERS_NOTE}\n`);
    });
  script
    .command("remove")
    .description("take the script of mpc-mate off the MPC")
    .option("--restart", "restart the MPC app so that the script stops; closes the open project")
    .action(async (o: { restart?: boolean }) => {
      const config = loadConfig(deps.env);
      const name = await removeScript(deps.run, config);
      const removed =
        name === undefined
          ? "There is no script of mpc-mate on the MPC."
          : `Removed ${name || "the script folder"} from the MPC.`;
      if (name === undefined && !o.restart) {
        io.stdout(`${removed}\n`);
        return;
      }
      // also restarts when there was nothing to delete: a script removed before runs until the next start
      if (!o.restart) {
        io.stdout(
          `${removed} The running script keeps running and answering until the app starts again; a restart closes the open project, so save first.\n`,
        );
        return;
      }
      io.stdout(`${removed} Restarting the MPC app ...\n`);
      await restartWithoutScript(deps.run, config);
      io.stdout("The MPC app is running again, without the script.\n");
    });

  program
    .command("write")
    .description("write a part as a NEW clip into an empty slot of the open project (changes the MPC)")
    .argument("<notes.json>", 'JSON list of notes {note, start, length, velocity}; "-" reads standard input')
    .requiredOption("--track <name>", "exact name of the track")
    .requiredOption("--scene <n>", "scene as the MPC shows it, from 1", wholeNumber)
    .option("--beats <n>", "length of a new clip in beats (quarter notes), 1 to 64", wholeNumber)
    .option(
      "--copy-of <track:scene>",
      "add the notes to a copy of this clip (it keeps that clip's length, unknown to the tool)",
    )
    .option("--name <text>", "name of the clip")
    .action(
      async (file: string, o: { track: string; scene: number; beats?: number; copyOf?: string; name?: string }) => {
        if (loadConfig(deps.env).readOnly) throw new FetchFailure({ kind: "refused", refusal: { code: "readOnly" } });
        const notes = readNotes(file);
        const copyOf = o.copyOf === undefined ? undefined : parseCopyOf(o.copyOf);
        io.stdout(
          (await writeClip(deps, { track: o.track, scene: o.scene, beats: o.beats, name: o.name, copyOf, notes })) +
            "\n",
        );
      },
    );
  program
    .command("take-back")
    .description("take the clip that `write` made last back, if nothing else happened on the MPC since")
    .action(async () => {
      io.stdout((await takeBackClip(deps)) + "\n");
    });

  program
    .command("mcp")
    .description("start the MCP server on stdio (for MCP clients)")
    .action(async () => {
      await startMcpServer(deps);
    });

  return program;
}

async function run(argv: string[], deps: Deps, io: Io): Promise<number> {
  try {
    await buildProgram(deps, io).parseAsync(argv, { from: "user" });
  } catch (err) {
    // commander has already printed its message; --help exits 0, every other usage error 2
    if (err instanceof CommanderError) return err.exitCode === 0 ? 0 : 2;
    throw err;
  }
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
    // a problem with a script, already worded for the user
    if (err instanceof ScriptError) {
      io.stderr(err.message + "\n");
      return 1;
    }
    const known = err instanceof FetchFailure ? err.error : localError(err);
    if (known) {
      const e = describe(known);
      io.stderr(e.message + "\n");
      return e.code;
    }
    // one line instead of a stack trace; exit 1 would read as "not found"
    io.stderr(`Unexpected error: ${err instanceof Error ? err.message : String(err)}\n`);
    return 5;
  }
}

if (import.meta.main) {
  const deps: Deps = {
    run: spawnSsh,
    midi: (waitMs) => openPort(REAL_MIDI_ENV, waitMs),
    cable: () => findCard(REAL_MIDI_ENV.proc) !== undefined,
    now: () => new Date(),
    env: process.env,
  };
  const io: Io = { stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) };
  process.exitCode = await runCli(process.argv.slice(2), deps, io);
}
