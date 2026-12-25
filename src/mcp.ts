/**
 * MCP server on stdio: three read-only tools over the song open on the MPC, one for what is selected on it right now,
 * and two that change it: writing a clip and taking the last write back. stdout carries the protocol only.
 */
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod";
import { loadCurrentProject, type CurrentProject } from "./current.ts";
import { FetchFailure, localError } from "./errors.ts";
import { stateText, readCurrentState } from "./state.ts";
import { describeError } from "./messages.ts";
import { takeBackClip, writeClip, MAX_BEATS, MAX_NOTES } from "./write.ts";
import type { Project } from "./model.ts";
import type { Deps } from "./source.ts";
import { materialText, overviewText, sequenceText, type ViewResult } from "./views.ts";

// Three paragraphs for every tool: which tool when, how to read the data, how to answer. What belongs to one tool is in
// its description (TOOL_TEXTS), as some clients do not pass the instructions on.
export const INSTRUCTIONS = [
  // Which tool when
  "You can read the song open on the user's Akai MPC. Call get_overview first in a conversation, then load only the " +
    "part you need with get_sequence or get_material. Answer each new question about the song from a fresh tool call, as the user may have " +
    "changed it or opened another project. After that first overview any of the tools will do, as each asks the MPC: " +
    "call the one you need. If the project in the source line changed, or its save time or AutoSave time, call " +
    "get_overview again and reload what you still rely on. A new copy time or the age in brackets alone is no reason to. " +
    'When the user says "this clip", "here" or "what I have open", call get_current_state: it says which clip and track are ' +
    "selected right now. It also answers while the MPC plays, records or shows a dialog, so call it too when the overview was refused. " +
    "Which sequence is selected is not part of it: that is known only from a copy, so while the MPC plays say that you do " +
    "not know it and ask the user to stop.",
  // How to read the data
  "The key set in Pad Perform and the estimate from the notes are both hints, and neither decides: the setting may be " +
    "left over, the estimate is weak with few notes. If they disagree, ask. A key tag in a sequence or scene name " +
    '("key … (scene name: …)") is the user\'s own statement for that part and goes before Pad Perform; "notes fit" lists ' +
    "every scale that holds all notes played, not a choice. Notes outside the key may be intended " +
    '(passing tones, blue notes), so ask when they look unintended. Take the register of a track from the "sounds" ' +
    'part of its range line (the range itself when there is none); where the "Pitch not read" line lists a track, ' +
    "ask whether the instrument shifts octaves before advising on register. " +
    "A preset name hints at a track's role (bass, pad, lead) but does not " +
    "prove it.",
  // How to answer
  'The first line of every result (after a READ-ONLY MODE notice or the "In front of you" line of the overview, if there is one) says where the data comes from and how old it is. If it is old, say so and suggest saving on the MPC. "copy of" is the state in the ' +
    'MPC\'s memory at that time, unsaved changes included. If a name in the "In front of you" line differs from the copy, the line is right: it is newer. When there is no copy, the result is only the reason, with the \"In front of you\" line if the script gave one: ' +
    "pass it on and name what would help (stop playback, close the dialog or menu) instead of asking to save; never " +
    "answer from memory about the song. If a result starts with READ-ONLY MODE, tell the user at the start of the " +
    "conversation that you see only what is saved, so unsaved changes are invisible and you cannot write clips. " +
    "Explain ideas in plain words. To put an idea on the MPC, say first what you plan (track, scene, beats, the notes in " +
    "words) and write it only after the user agrees: write_clip makes a new clip in an empty slot and never changes a " +
    "clip of the user (a variation is a copy), take_back_clip removes the last write if nothing else happened since. " +
    "The MPC must stand still for both; a refusal names the reason.",
].join("\n\n");

/** Added to the descriptions of the tools that show drum kits. */
export const PAD_SOUND_DESCRIPTION =
  'Drum kits get a block "Pad sound" under their grid: how long each pad sounds (sample length, without envelope: an amp envelope may end the sound earlier), what cuts it, and the key and tempo stored with the sample. The sample key is detected by the MPC and unreliable for percussion one-shots. Note off: the sound starts when the note ends and plays once.';

/** Added to the descriptions of the tools that show notes (moved from the instructions). */
const VELOCITY_DESCRIPTION =
  'A track header shows "velocity N%" when the track\'s Velocity setting is not 100% (0–200%): the note velocities shown are scaled by it on playback, capped at 127; without it the track plays at 100%.';

export interface ToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

type Loader = (options?: { state?: boolean }) => Promise<CurrentProject>;

const result = (text: string, isError = false): ToolResult => ({
  content: [{ type: "text", text }],
  ...(isError && { isError }),
});

async function run(load: Loader, view: (project: Project) => ViewResult, withState = false): Promise<ToolResult> {
  try {
    const { project, line: source, state } = await load({ state: withState });
    // another call at the same time may have asked for the state; only the overview shows it
    const line = withState && state ? `${stateText(state)}\n${source}` : source;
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

/** Per tool: title, description and parameters. The server, the generated docs and the tests read them from here (D2, D3). */
export const TOOL_TEXTS = {
  get_overview: {
    title: "Song overview",
    description:
      "The song open on the MPC: tempo, key (Pad Perform), all tracks with what is loaded (empty ones too), sequences with locators, material scenes. No notes. Call this first. For a general question about the song the overview is enough; do not load all notes.",
    schema: z.strictObject({}),
  },
  get_current_state: {
    title: "What is selected right now",
    description:
      'What the user has in front of them on the MPC at this moment: the selected clip (scene and track) or empty slot, the selected track with its preset, the screen, an open dialog, whether the MPC plays or records, the project tempo and the started clips. Call it when the user says "this clip", "here" or "what I have open", and when the overview was refused: it only reads and also answers while the MPC plays, records or shows a dialog. A started clip stays started after Stop, so it need not sound, and one reading can miss a started clip. Not in it: the notes, and which sequence is selected (known only from a copy, so not while the MPC plays).',
    schema: z.strictObject({}),
  },
  get_sequence: {
    title: "Sequence notes",
    description:
      "Notes of a sequence's arrangement (the song). Narrow it with a locator or bars and tracks. Without a range, sequences over 16 bars return their locators instead of notes. " +
      VELOCITY_DESCRIPTION +
      " " +
      PAD_SOUND_DESCRIPTION,
    schema: z.strictObject({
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
  },
  get_material: {
    title: "Scene notes",
    description:
      "Notes of the clips in a clip-matrix scene: material, not part of the song until recorded. With one track in tracks, that track's clip in the scene alone. " +
      VELOCITY_DESCRIPTION +
      " " +
      PAD_SOUND_DESCRIPTION,
    schema: z.strictObject({
      scene: z.union([z.number(), z.string()]).describe("Scene by number (as on the MPC, from 1) or name."),
      bars: z
        .union([z.string(), z.number()])
        .optional()
        .describe('Bar range of the clips, numbered as the result shows them: "3" or "3-4".'),
      tracks: trackRefs,
      pads: padRefs,
    }),
  },
  write_clip: {
    title: "Write a clip",
    description:
      "Changes the MPC: makes a NEW clip with notes in an EMPTY slot of the open project (a plugin track); it never changes a clip of the user, and an occupied slot is refused. Ask the user first and say what you will write. The MPC must stand still (no playback, recording or dialog). " +
      `Give beats (1 to ${MAX_BEATS}; a bar of 4/4 is 4 beats) for a new clip, or copyOf to add the notes to a copy of an existing clip (it keeps that clip's length, which the tool does not know: notes after its end are not heard; the copy gets its own name). Notes: note number 0 to 127, start and length in quarter notes from the start of the clip (fractions allowed: 0.5, 1.5; a triplet eighth is 1/3), velocity 1 to 127, at most ${MAX_NOTES} notes; every note must start and end inside a new clip. ` +
      "The result says what was written or why not. Answers in well under a second; right afterwards the user can have it taken back with take_back_clip.",
    schema: z.strictObject({
      track: z.string().describe("Exact name of the track, as the overview shows it."),
      scene: z.number().describe("Scene by number as the MPC shows it, from 1."),
      beats: z
        .number()
        .optional()
        .describe(`Length of a new clip in whole beats (quarter notes), 1 to ${MAX_BEATS}. Not with copyOf.`),
      name: z
        .string()
        .optional()
        .describe("Name of the clip, up to 64 characters. A copy gets 'original copy' if none is given."),
      copyOf: z
        .strictObject({ track: z.string(), scene: z.number() })
        .optional()
        .describe("A clip to copy (track and scene); the notes are added to the copy. Not with beats."),
      notes: z
        .array(
          z.strictObject({
            note: z.number().describe("MIDI note number 0 to 127."),
            start: z.number().describe("Quarter notes from the start of the clip, from 0."),
            length: z.number().describe("Quarter notes, more than 0."),
            velocity: z.number().describe("MIDI velocity 1 to 127."),
          }),
        )
        .describe("The notes of the part, at least one."),
    }),
  },
  take_back_clip: {
    title: "Take the last write back",
    description:
      "Changes the MPC: removes the clip that write_clip made last by undoing exactly the steps of that write (like Undo on the MPC; Redo there brings it back), but only if nothing else happened on the MPC since (no Undo, no other change, no restart of the app); otherwise it refuses and says why, and the user can undo by hand. Ask the user first. The MPC must stand still.",
    schema: z.strictObject({}),
  },
} as const;

async function act(action: () => Promise<string>): Promise<ToolResult> {
  try {
    return result(await action());
  } catch (err) {
    const known = err instanceof FetchFailure ? err.error : localError(err);
    if (known) return result(describeError(known, "mcp").message, true);
    return result(`Unexpected error: ${(err as Error).message}`, true);
  }
}

/** The tool handlers as plain functions, so tests can call them with a fake loader and fake SSH. */
export function toolHandlers(load: Loader, deps?: Deps) {
  return {
    write_clip: (args: z.infer<typeof TOOL_TEXTS.write_clip.schema>) =>
      act(() => (deps ? writeClip(deps, args) : Promise.reject(new Error("no connection to the MPC")))),
    take_back_clip: () =>
      act(() => (deps ? takeBackClip(deps) : Promise.reject(new Error("no connection to the MPC")))),
    get_overview: () => run(load, overviewText, true),
    get_current_state: () =>
      act(() => (deps ? readCurrentState(deps) : Promise.reject(new Error("no connection to the MPC")))),
    get_sequence: (args: z.infer<typeof TOOL_TEXTS.get_sequence.schema>) => run(load, (p) => sequenceText(p, args)),
    get_material: (args: z.infer<typeof TOOL_TEXTS.get_material.schema>) => run(load, (p) => materialText(p, args)),
  };
}

function createServer(load: Loader, deps?: Deps): McpServer {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
  const server = new McpServer({ name: "mpc-mate", version: pkg.version }, { instructions: INSTRUCTIONS });
  const handlers = toolHandlers(load, deps);
  const annotations = { readOnlyHint: true, openWorldHint: false };
  // the tools that change the MPC are not read-only, so that a client can ask the user first
  const writing = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  const { get_overview, get_current_state, get_sequence, get_material } = TOOL_TEXTS;
  const meta = (t: { title: string; description: string }) => ({
    title: t.title,
    description: t.description,
    annotations,
  });
  server.registerTool("get_overview", { ...meta(get_overview), inputSchema: get_overview.schema }, () =>
    handlers.get_overview(),
  );
  server.registerTool("get_current_state", { ...meta(get_current_state), inputSchema: get_current_state.schema }, () =>
    handlers.get_current_state(),
  );
  server.registerTool("get_sequence", { ...meta(get_sequence), inputSchema: get_sequence.schema }, (args) =>
    handlers.get_sequence(args),
  );
  server.registerTool("get_material", { ...meta(get_material), inputSchema: get_material.schema }, (args) =>
    handlers.get_material(args),
  );
  const { write_clip, take_back_clip } = TOOL_TEXTS;
  server.registerTool(
    "write_clip",
    {
      title: write_clip.title,
      description: write_clip.description,
      annotations: writing,
      inputSchema: write_clip.schema,
    },
    (args) => handlers.write_clip(args),
  );
  server.registerTool(
    "take_back_clip",
    {
      title: take_back_clip.title,
      description: take_back_clip.description,
      annotations: { ...writing, destructiveHint: true },
      inputSchema: take_back_clip.schema,
    },
    () => handlers.take_back_clip(),
  );
  return server;
}

/** Serves until the client closes stdin. */
export async function startMcpServer(deps: Deps): Promise<void> {
  const server = createServer((options) => loadCurrentProject(deps, options), deps);
  const closed = new Promise<void>((resolve) => {
    server.server.onclose = resolve;
  });
  await server.connect(new StdioServerTransport());
  await closed;
}
