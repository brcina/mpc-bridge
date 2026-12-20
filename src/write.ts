/**
 * Writing a clip into the open project of the MPC, and taking it back. The assistant speaks in quarter notes and
 * MIDI velocity; this turns it into pulses and sends one request, and the script checks it against the matrix.
 */
import { REFUSED_STATE, sendCommand, withPort, type CommandAnswer } from "./channel.ts";
import { loadConfig } from "./config.ts";
import { FetchFailure, type WriteRefusal } from "./errors.ts";
import { PPQ } from "./model.ts";
import type { Deps } from "./source.ts";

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
  /** Whole beats (quarter notes), 1 to 64; not with `copyOf`. */
  beats?: number;
  name?: string;
  /** A clip to copy; the notes are added to the copy. */
  copyOf?: { track: string; scene: number };
  notes: NoteInput[];
}

/** The longest clip, in beats (035/D4). */
export const MAX_BEATS = 64;
/** The script refuses more (a guess until the time of a write is measured on the device). */
export const MAX_NOTES = 256;
const MAX_NAME = 64;

const refuse = (refusal: WriteRefusal) => new FetchFailure({ kind: "refused", refusal });
const invalid = (problem: string) => refuse({ code: "invalid", problem });

/** What can be said without the matrix: types and ranges that do not depend on the project. */
export function checkShape(input: WriteInput): void {
  if (typeof input.track !== "string" || input.track === "") throw invalid("a track name is needed");
  if (!Number.isInteger(input.scene)) throw invalid("the scene must be a whole number");
  if (input.beats !== undefined && input.copyOf !== undefined)
    throw invalid("beats and a clip to copy exclude each other");
  if (input.beats === undefined && input.copyOf === undefined)
    throw invalid(`beats are needed (1 to ${MAX_BEATS}), or a clip to copy`);
  if (input.beats !== undefined && !(Number.isInteger(input.beats) && input.beats >= 1 && input.beats <= MAX_BEATS))
    throw invalid(`beats must be a whole number from 1 to ${MAX_BEATS}`);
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

/**
 * The notes as the script wants them (note, start, velocity 0..1, length; pulses), checked against the length of the clip.
 * For a copy the length is not known (035/D4): only the start is checked, not the end.
 */
export function notesFor(notes: NoteInput[], clipPulses: number | undefined): number[][] {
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
    if (start < 0 || (clipPulses !== undefined && start >= clipPulses))
      throw invalid(`${at}: it must start inside the clip`);
    if (length < 1) throw invalid(`${at}: the length is too short`);
    if (clipPulses !== undefined && start + length > clipPulses)
      throw invalid(`${at}: it ends after the end of the clip`);
    return [n.note, start, n.velocity / 127, length];
  });
}

export interface Plan {
  /** Fields of the request for the script. */
  fields: Record<string, unknown>;
  track: string;
  scene: number;
  beats?: number;
  copyOf?: { track: string; scene: number };
  name?: string;
  notes: number;
}

/** Everything that can be settled without the matrix: the request for the script. */
export function planWrite(input: WriteInput): Plan {
  const pulses = input.beats === undefined ? undefined : input.beats * PPQ;
  // a copy never keeps the name of its original (008/D14); the name of the copied clip is not known without a copy
  const name = input.name ?? (input.copyOf ? `${input.copyOf.track} copy` : undefined);
  const notes = notesFor(input.notes, pulses);
  return {
    fields: {
      track: input.track,
      row: input.scene,
      ...(input.copyOf ? { from: { track: input.copyOf.track, row: input.copyOf.scene } } : { pulses }),
      name,
      notes,
    },
    track: input.track,
    scene: input.scene,
    beats: input.beats,
    copyOf: input.copyOf,
    name,
    notes: notes.length,
  };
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
    const size = plan.beats ? ` (${plan.beats} beat${plan.beats === 1 ? "" : "s"})` : "";
    const lines = [
      `Written: ${what} into ${where}${size}${plan.name && answer.name !== "failed" ? `, clip "${plan.name}"` : ""}.`,
    ];
    lines.push(
      answer.selection === "restored"
        ? "Selection put back."
        : "The selection could not be put back: it stands on the new clip.",
    );
    if (answer.name === "failed")
      lines.push(
        `The name could not be set${answer.nameReason ? ` (the MPC says: ${answer.nameReason})` : ""}; the clip has the name the MPC gave it.`,
      );
    if (answer.lengthUnknown)
      lines.push("Its length is unknown to the tool: notes after the end of the copied clip are not heard.");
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
          free: (answer.free ?? []).filter((n) => n !== plan.scene),
          ours: answer.ours,
        });
      case "invalid":
        throw refuse({
          code: "invalid",
          problem: "the script found the request malformed or could not read the history",
        });
      case "track-unknown":
        throw refuse({ code: "trackUnknown", track: answer.track ?? plan.track, known: answer.known ?? [] });
      case "row-unknown":
        throw refuse({ code: "sceneUnknown", scene: answer.scene ?? plan.scene, scenes: answer.scenes ?? 0 });
      case "track-type":
        throw refuse({
          code: "trackType",
          track: answer.track ?? plan.track,
          ...(answer.type && { type: answer.type }),
        });
      case "source-missing":
        throw refuse({
          code: "sourceMissing",
          track: plan.copyOf?.track ?? plan.track,
          scene: plan.copyOf?.scene ?? plan.scene,
        });
      case "too-large":
        throw refuse({ code: "invalid", problem: "the answer of the script would be too large" });
      case "failed":
        throw refuse({
          code: "failed",
          rolledBack: answer.rolledBack === true,
          ...(answer.detail !== undefined && { detail: answer.detail }),
        });
    }
  }
  // anything else is a script that speaks another language
  throw refuse({ code: "state", reason: "script is outdated" });
}

/**
 * Writes a clip: one request, and the script checks it against the matrix at the moment of writing. Nothing is
 * repeated: a request without an answer may have been written (008/D17).
 */
export async function writeClip(deps: Deps, input: WriteInput): Promise<string> {
  const config = loadConfig(deps.env);
  if (config.readOnly) throw refuse({ code: "readOnly" });
  checkShape(input);
  const plan = planWrite(input);
  const answer = await withPort(deps.midi, config, (port) => sendCommand(port, config, "write", plan.fields));
  return conclude(plan, answer);
}

/** Takes the last write back, if the script finds that nothing else happened since (D15). */
export async function takeBackClip(deps: Deps): Promise<string> {
  const config = loadConfig(deps.env);
  if (config.readOnly) throw refuse({ code: "readOnly" });
  const answer = await withPort(deps.midi, config, (port) => sendCommand(port, config, "takeback", {}));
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
    if (answer.reason === "failed")
      throw refuse({ code: "takeBack", why: "failed", ...(answer.detail !== undefined && { detail: answer.detail }) });
  }
  throw refuse({ code: "state", reason: "script is outdated" });
}
