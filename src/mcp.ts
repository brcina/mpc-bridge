/**
 * MCP server on stdio: three read-only tools over the song open on the MPC. stdout carries the protocol only.
 */
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
import { loadCurrentProject, type CurrentProject } from "./current.ts";
import { FetchFailure, localError } from "./errors.ts";
import { describeError } from "./messages.ts";
import type { Project } from "./model.ts";
import type { Deps } from "./source.ts";
import { materialText, overviewText, sequenceText, type ViewResult } from "./views.ts";

// Three paragraphs: which tool when, how to read the data, how to answer. Shortening them is a follow-up (ROADMAP).
export const INSTRUCTIONS = [
  // Which tool when
  "You can read the song open on the user's Akai MPC. Call get_overview first in a conversation, then load only the " +
    "part you need with get_sequence or get_material. For a general question about the song the overview is enough; " +
    "do not load all notes. Answer each new question about the song from a fresh tool call, as the user may have " +
    "saved or opened another project. After that first overview any of the tools will do, as each asks the MPC: call " +
    "the one you need. If the project or its save time in the source line changed (the age in brackets always does), " +
    "call get_overview again and reload what you still rely on.",
  // How to read the data
  "The key set in Pad Perform and the estimate from the notes are both hints, and neither decides: the setting may be " +
    "left over, the estimate is weak with few notes. If they disagree, ask. A key tag in a sequence or scene name " +
    '("key … (scene name)") is the user\'s own statement for that part and goes before Pad Perform; "notes fit" lists ' +
    "every scale that holds all notes played, not a choice. Notes outside the key may be intended " +
    '(passing tones, blue notes), so ask when they look unintended. Take the register of a track from the "sounds" ' +
    'part of its range line (the range itself when there is none); where the "Pitch not read" line lists a track, ' +
    'ask whether the instrument shifts octaves before advising on register. A track header shows "velocity N%" when ' +
    "the track's Velocity setting is not 100% (0–200%): the note velocities shown are scaled by it on playback, capped " +
    "at 127; without it the track plays at 100%. A preset name hints at a track's role (bass, pad, lead) but does not " +
    "prove it.",
  // How to answer
  "The first line of every result says where the data comes from and how old it is: if it is old, say so and suggest " +
    "saving on the MPC. Explain ideas in plain words; the user enters them by hand.",
].join("\n\n");

/** Added to the descriptions of the tools that show drum kits (D7, D10). */
export const PAD_SOUND_DESCRIPTION =
  'Drum kits get a block "Pad sound" under their grid: how long each pad sounds (sample length, without envelope: an amp envelope may end the sound earlier), what cuts it, and the key and tempo stored with the sample. The sample key is detected by the MPC and unreliable for percussion one-shots.';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

type Loader = () => Promise<CurrentProject>;

const result = (text: string, isError = false): ToolResult => ({
  content: [{ type: "text", text }],
  ...(isError && { isError }),
});

async function run(load: Loader, view: (project: Project) => ViewResult): Promise<ToolResult> {
  try {
    const { project, line } = await load();
    const r = view(project);
    if ("invalid" in r) return result(r.invalid, true);
    return result(`${line}\n${"text" in r ? r.text : r.notFound}`);
  } catch (err) {
    const known = err instanceof FetchFailure ? err.error : localError(err);
    if (known) return result(describeError(known, "mcp").message, true);
    return result(`Unexpected error: ${(err as Error).message}`, true);
  }
}

const trackRefs = z
  .array(z.union([z.string(), z.number()]))
  .optional()
  .describe("Tracks by name (partial, case-insensitive) or 1-based number; omitted or empty means all tracks.");

const padRefs = z
  .array(z.string())
  .optional()
  .describe(
    "Pads of one drum kit (needs exactly one track): label like A01, or the exact pad or sample name from an earlier result; no partial match, unlike tracks.",
  );

const schemas = {
  get_sequence: z.strictObject({
    sequence: z
      .union([z.number(), z.string()])
      .optional()
      .describe("Sequence by 1-based number or name; default: the one selected on the MPC."),
    locator: z
      .union([z.string(), z.number()])
      .optional()
      .describe("Locator by name, or slot 1-6. Not together with bars."),
    bars: z
      .union([z.string(), z.number()])
      .optional()
      .describe(
        'Bar range, 1-based and inclusive, numbered as the result shows them: "17" or "17-32"; a number is that bar. Not together with locator.',
      ),
    tracks: trackRefs,
    pads: padRefs,
  }),
  get_material: z.strictObject({
    scene: z.union([z.number(), z.string()]).describe("Scene by number (as on the MPC, from 1) or name."),
    bars: z
      .union([z.string(), z.number()])
      .optional()
      .describe('Bar range of the clips, numbered as the result shows them: "3" or "3-4".'),
    tracks: trackRefs,
    pads: padRefs,
  }),
};

/** The tool handlers as plain functions, so tests can call them with a fake loader. */
export function toolHandlers(load: Loader) {
  return {
    get_overview: () => run(load, overviewText),
    get_sequence: (args: z.infer<typeof schemas.get_sequence>) => run(load, (p) => sequenceText(p, args)),
    get_material: (args: z.infer<typeof schemas.get_material>) => run(load, (p) => materialText(p, args)),
  };
}

function createServer(load: Loader): McpServer {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const server = new McpServer({ name: "mpc-bridge", version: pkg.version }, { instructions: INSTRUCTIONS });
  const handlers = toolHandlers(load);
  const annotations = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "get_overview",
    {
      title: "Song overview",
      description:
        "The song open on the MPC: tempo, key (Pad Perform), sequences with locators, tracks, material scenes. No notes. Call this first.",
      inputSchema: z.strictObject({}),
      annotations,
    },
    () => handlers.get_overview(),
  );
  server.registerTool(
    "get_sequence",
    {
      title: "Sequence notes",
      description:
        "Notes of a sequence's arrangement (the song). Narrow it with a locator or bars and tracks. Without a range, sequences over 16 bars return their locators instead of notes. " +
        PAD_SOUND_DESCRIPTION,
      inputSchema: schemas.get_sequence,
      annotations,
    },
    (args) => handlers.get_sequence(args),
  );
  server.registerTool(
    "get_material",
    {
      title: "Scene notes",
      description:
        "Notes of the clips in a clip-matrix scene: material, not part of the song until recorded. With one track in tracks, that track's clip in the scene alone. " +
        PAD_SOUND_DESCRIPTION,
      inputSchema: schemas.get_material,
      annotations,
    },
    (args) => handlers.get_material(args),
  );
  return server;
}

/** Serves until the client closes stdin. */
export async function startMcpServer(deps: Deps): Promise<void> {
  const server = createServer(() => loadCurrentProject(deps));
  const closed = new Promise<void>((resolve) => {
    server.server.onclose = resolve;
  });
  await server.connect(new StdioServerTransport());
  await closed;
}
