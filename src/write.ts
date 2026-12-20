/**
 * Writing a clip into the open project of the MPC, and taking it back. The assistant speaks in quarter notes and
 * MIDI velocity; this turns it into pulses, checks everything against a fresh copy and lets the script do the writing.
 */
import { readFileSync } from "node:fs";
import { CHANNEL_ROOTS, REFUSED_STATE, sendCommand, type ChannelRoots, type CommandAnswer } from "./channel.ts";
import { loadConfig } from "./config.ts";
import { FetchFailure, type WriteRefusal } from "./errors.ts";
import { PPQ, type Project } from "./model.ts";
import { parseProject } from "./parse.ts";
import type { RawProject } from "./raw.ts";
import { findTrack, isFourFour, isWritable, readMatrix, type SlotMatrix } from "./slots.ts";
import { resolveSource, type Deps } from "./source.ts";
import { decodeXpj } from "./xpj.ts";

export interface NoteInput {
  /** MIDI note number, 0 to 127. */
  note: number;
  /** Quarter notes from the start of the clip. */
  start: number;
  /** Quarter notes. */
  length: number;
  /** MIDI velocity, 1 to 127. */
  velocity: number;
}

export interface WriteInput {
  /** Exact name of the track. */
  track: string;
  /** As the MPC shows it, from 1. */
  scene: number;
  /** Whole bars, 1 to 16; not with `copyOf`. */
  bars?: number;
  name?: string;
  /** A clip to copy; the notes are added to the copy. */
  copyOf?: { track: string; scene: number };
  notes: NoteInput[];
}

/** Pulses in one bar of 4/4 and the longest clip (D11). */
export const BAR_PULSES = 4 * PPQ;
export const MAX_BARS = 16;
/** The script refuses more (a guess until the time of a write is measured on the device). */
export const MAX_NOTES = 256;
const MAX_NAME = 64;

const refuse = (refusal: WriteRefusal) => new FetchFailure({ kind: "refused", refusal });
const invalid = (problem: string) => refuse({ code: "invalid", problem });

/** The script's words for a matrix that is not as the copy showed; only these are tried a second time (design, Errors). */
/** What ssh says when the connection breaks while it runs (not: the channel script failed before the command). */
const CUT = /broken pipe|client_loop|disconnect|connection (reset|closed)/i;
const MATRIX_CHANGED = new Set(["occupied", "source-missing", "track-changed", "rows"]);

/** What can be said without a copy: types and ranges that do not depend on the project. */
export function checkShape(input: WriteInput): void {
  if (typeof input.track !== "string" || input.track === "") throw invalid("a track name is needed");
  if (!Number.isInteger(input.scene)) throw invalid("the scene must be a whole number");
  if (input.bars !== undefined && input.copyOf !== undefined)
    throw invalid("bars and a clip to copy exclude each other");
  if (input.bars === undefined && input.copyOf === undefined)
    throw invalid("bars are needed (1 to 16), or a clip to copy");
  if (input.bars !== undefined && !(Number.isInteger(input.bars) && input.bars >= 1 && input.bars <= MAX_BARS))
    throw invalid(`bars must be a whole number from 1 to ${MAX_BARS}`);
  if (input.copyOf !== undefined && !(typeof input.copyOf.track === "string" && Number.isInteger(input.copyOf.scene)))
    throw invalid("the clip to copy needs a track and a scene");
  if (input.name !== undefined) {
    // eslint-disable-next-line no-control-regex
    if (input.name === "" || [...input.name].length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(input.name))
      throw invalid(`the name must be 1 to ${MAX_NAME} characters without control characters`);
  }
  if (!Array.isArray(input.notes) || input.notes.length === 0) throw invalid("there are no notes");
  if (input.notes.length > MAX_NOTES) throw invalid(`at most ${MAX_NOTES} notes in one clip`);
}

/** The notes as the script wants them (note, start, velocity 0..1, length; pulses), checked against the clip length (D20). */
export function notesFor(notes: NoteInput[], clipPulses: number): number[][] {
  return notes.map((n, i) => {
    const at = `note ${i + 1}`;
    if (![n.note, n.start, n.length, n.velocity].every((x) => typeof x === "number" && Number.isFinite(x)))
      throw invalid(`${at} is not made of numbers`);
    if (!Number.isInteger(n.note) || n.note < 0 || n.note > 127)
      throw invalid(`${at}: the note number must be 0 to 127`);
    if (!Number.isInteger(n.velocity) || n.velocity < 1 || n.velocity > 127)
      throw invalid(`${at}: the velocity must be a whole number from 1 to 127`);
    const start = Math.round(n.start * PPQ);
    const length = Math.round(n.length * PPQ);
    if (start < 0 || start >= clipPulses) throw invalid(`${at}: it must start inside the clip`);
    if (length < 1) throw invalid(`${at}: the length is too short`);
    if (start + length > clipPulses) throw invalid(`${at}: it ends after the end of the clip`);
    return [n.note, start, n.velocity / 127, length];
  });
}

export interface Plan {
  /** Fields of the command for the script. */
  fields: Record<string, unknown>;
  track: string;
  scene: number;
  bars?: number;
  copyOf?: { track: string; scene: number };
  name?: string;
  notes: number;
  /** The slot holds a clip already: the script is still asked, so that it can say whether the clip is its last write. */
  occupied: boolean;
  free: number[];
}

/** Everything that can be settled from the project: resolves track and scene, checks the rules, builds the command. */
export function planWrite(project: Project, raw: RawProject, input: WriteInput): Plan {
  const matrix: SlotMatrix = readMatrix(raw);
  const lookup = (name: string) => {
    const found = findTrack(project, name);
    if (found.kind === "unknown") throw refuse({ code: "trackUnknown", track: name, known: found.known });
    return found.track;
  };
  const scene = (n: number) => {
    if (n < 1 || n > matrix.scenes) throw refuse({ code: "sceneUnknown", scene: n, scenes: matrix.scenes });
  };

  const track = lookup(input.track);
  scene(input.scene);
  if (!isWritable(track)) throw refuse({ code: "trackType", track: track.name });
  if (!isFourFour(project)) throw refuse({ code: "timeSignature" });

  let pulses: number | undefined;
  let from: { column: number; row: number; track: string } | undefined;
  let name = input.name;
  if (input.copyOf) {
    const source = lookup(input.copyOf.track);
    scene(input.copyOf.scene);
    if (!isWritable(source)) throw refuse({ code: "trackType", track: source.name });
    const clip = matrix.clipAt(source.name, input.copyOf.scene);
    if (!clip) throw refuse({ code: "sourceMissing", track: source.name, scene: input.copyOf.scene });
    if (!(typeof clip.endPulses === "number" && clip.endPulses > 0))
      throw invalid("the length of the clip to copy is unknown");
    pulses = clip.endPulses;
    from = { column: source.index, row: input.copyOf.scene, track: source.name };
    name ??= `${clip.name || source.name} copy`; // a copy never keeps the name of its original (D14)
  } else {
    pulses = input.bars! * BAR_PULSES;
  }

  const notes = notesFor(input.notes, pulses);
  const occupied = matrix.clipAt(track.name, input.scene) !== undefined;
  return {
    fields: {
      column: track.index,
      row: input.scene,
      track: track.name,
      ...(from ? { from } : { pulses }),
      name,
      notes,
    },
    track: track.name,
    scene: input.scene,
    bars: input.bars,
    copyOf: input.copyOf && { track: lookup(input.copyOf.track).name, scene: input.copyOf.scene },
    name,
    notes: notes.length,
    occupied,
    free: matrix.free(track.name),
  };
}

/** The open project of the MPC, from a copy taken now. No copy is a refusal that names the reason (D18). */
async function freshProject(deps: Deps): Promise<{ project: Project; raw: RawProject }> {
  try {
    const source = await resolveSource(undefined, deps, "song", { maxAgeSeconds: 0 });
    const file = decodeXpj(readFileSync(source.path));
    return { project: parseProject(file), raw: file.data as RawProject };
  } catch (err) {
    if (err instanceof FetchFailure && err.error.kind === "noCopy")
      throw refuse({ code: "state", reason: err.error.reason });
    throw err;
  }
}

/** The state of the MPC a script word stands for (not `failed`, which is no state); undefined for any other word. */
const STATE_WORDS = new Set(["playing", "recording", "dialog"]);
const stateOf = (word: string) => (STATE_WORDS.has(word) ? REFUSED_STATE[word] : undefined);

/** Turns what the script said into the text for the user, or into a refusal. */
function conclude(plan: Plan, answer: CommandAnswer): string {
  if (answer.kind === "written") {
    const what = plan.copyOf
      ? `copy of ${plan.copyOf.track}, scene ${plan.copyOf.scene} with ${answer.notes} notes added`
      : `${answer.notes} notes`;
    const where = `${plan.track}, scene ${plan.scene}`;
    const size = plan.bars ? ` (${plan.bars} bar${plan.bars === 1 ? "" : "s"}, 4/4)` : "";
    const lines = [
      `Written: ${what} into ${where}${size}${plan.name && answer.name !== "failed" ? `, clip "${plan.name}"` : ""}.`,
    ];
    lines.push(
      answer.selection === "restored"
        ? "Selection put back."
        : "The selection could not be put back: it stands on the new clip.",
    );
    if (answer.name === "failed") lines.push("The name could not be set; the clip has the name the MPC gave it.");
    return lines.join(" ");
  }
  if (answer.kind === "failed") {
    if (answer.reason === "late") throw refuse({ code: "late" });
    throw refuse({ code: "state", reason: answer.reason });
  }
  if (answer.kind === "refused") {
    const state = stateOf(answer.reason);
    if (state) throw refuse({ code: "state", reason: state });
    switch (answer.reason) {
      case "outdated":
        throw refuse({ code: "state", reason: "script is outdated" });
      case "occupied":
        throw refuse({
          code: "occupied",
          track: plan.track,
          scene: plan.scene,
          free: plan.free.filter((n) => n !== plan.scene),
          ours: answer.ours,
        });
      case "invalid":
        throw refuse({
          code: "invalid",
          problem: "the script found the request malformed or could not read the history",
        });
      case "source-missing":
        throw refuse({
          code: "sourceMissing",
          track: plan.copyOf?.track ?? plan.track,
          scene: plan.copyOf?.scene ?? plan.scene,
        });
      case "track-changed":
        throw refuse({ code: "matrixChanged", what: "track" });
      case "rows":
        throw refuse({ code: "matrixChanged", what: "rows" });
      case "failed":
        throw refuse({ code: "failed", rolledBack: answer.rolledBack === true });
    }
  }
  // anything else is a script that speaks another language
  throw refuse({ code: "state", reason: "script is outdated" });
}

/**
 * Sends a command. When the connection breaks, the command may or may not have reached the script, and the call cannot
 * tell which: that is `late` ("look before asking again"), not "not reachable" (D17). Other failures (host key, login)
 * come before any command and stay what they are.
 */
async function send(
  deps: Deps,
  config: ReturnType<typeof loadConfig>,
  cmd: "write" | "takeback",
  fields: Record<string, unknown>,
  roots: ChannelRoots,
): Promise<CommandAnswer> {
  try {
    return await sendCommand(deps.run, config, cmd, fields, roots);
  } catch (err) {
    const cut =
      err instanceof FetchFailure &&
      (err.error.kind === "offline" || (err.error.kind === "device" && CUT.test(err.error.stderr)));
    if (cut) return { kind: "failed", reason: "late" };
    throw err;
  }
}

/**
 * Writes a clip. A fresh copy decides, the script checks again at the moment of writing; when it finds the matrix not as
 * the copy showed, everything is read and planned once more (a track that moved is found again). Nothing else is repeated.
 */
export async function writeClip(deps: Deps, input: WriteInput, roots: ChannelRoots = CHANNEL_ROOTS): Promise<string> {
  const config = loadConfig(deps.env);
  if (config.readOnly) throw refuse({ code: "readOnly" });
  checkShape(input);
  for (let attempt = 0; ; attempt++) {
    const { project, raw } = await freshProject(deps);
    const plan = planWrite(project, raw, input);
    const answer = await send(deps, config, "write", plan.fields, roots);
    const again = answer.kind === "refused" && MATRIX_CHANGED.has(answer.reason) && !plan.occupied && attempt === 0;
    if (!again) return conclude(plan, answer);
  }
}

/** Takes the last write back, if the script finds that nothing else happened since (D15). */
export async function takeBackClip(deps: Deps, roots: ChannelRoots = CHANNEL_ROOTS): Promise<string> {
  const config = loadConfig(deps.env);
  if (config.readOnly) throw refuse({ code: "readOnly" });
  const answer = await send(deps, config, "takeback", {}, roots);
  if (answer.kind === "takenBack")
    return "Taken back: the clip written last is gone and the history is as before. Redo on the MPC brings it back.";
  if (answer.kind === "failed") {
    if (answer.reason === "late") throw refuse({ code: "late", takeBack: true });
    throw refuse({ code: "state", reason: answer.reason });
  }
  if (answer.kind === "refused") {
    const state = stateOf(answer.reason);
    if (state) throw refuse({ code: "state", reason: state });
    if (answer.reason === "outdated") throw refuse({ code: "state", reason: "script is outdated" });
    if (answer.reason === "nothing-to-take-back") throw refuse({ code: "takeBack", why: "nothing" });
    if (answer.reason === "history-changed") throw refuse({ code: "takeBack", why: "history" });
    if (answer.reason === "failed") throw refuse({ code: "takeBack", why: "failed" });
  }
  throw refuse({ code: "state", reason: "script is outdated" });
}
