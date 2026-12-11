/**
 * Selecting a bar range of a sequence by locator or bar numbers.
 */
import { clipBars, playRange, type Clip, type Sequence, type TimeSignature } from "./model.ts";

export const WHOLE_SEQUENCE_MAX_BARS = 16;

export interface RangeRequest {
  locator?: string;
  bars?: string;
}

export type RangeSelection =
  /** Bars are 1-based and inclusive. */
  | { kind: "range"; startBar: number; endBar: number; label: string; notice?: string }
  /** The sequence is too long to show whole; the caller lists length and locators. */
  | { kind: "choose" }
  | {
      kind: "error";
      message: string;
      /** The request itself is malformed (not just unmatched); the caller reports it as invalid input. */
      invalid?: boolean;
      /** The request is contradictory: a usage error. */
      usage?: boolean;
    };

export type ChosenRange = Exclude<RangeSelection, { kind: "error" }>;

function locatorList(seq: Sequence): string {
  return seq.locators.length ? seq.locators.map((l) => `${l.slot} "${l.name}" @${l.bar}`).join(", ") : "none";
}

export function selectRange(seq: Sequence, req: RangeRequest = {}): RangeSelection {
  if (req.locator !== undefined && req.bars !== undefined) {
    return { kind: "error", message: "locator and bars cannot be combined.", invalid: true, usage: true };
  }
  if (req.locator !== undefined) return selectLocator(seq, req.locator);
  if (req.bars !== undefined) return selectBars(seq, req.bars);
  if (seq.lengthBars <= WHOLE_SEQUENCE_MAX_BARS) {
    return { kind: "range", startBar: 1, endBar: Math.max(1, seq.lengthBars), label: "whole sequence" };
  }
  return { kind: "choose" };
}

function selectLocator(seq: Sequence, ref: string): RangeSelection {
  const q = ref.trim().toLowerCase();
  const byName = seq.locators.filter((l) => l.name.toLowerCase() === q);
  const found = byName[0] ?? (/^[1-6]$/.test(q) ? seq.locators.find((l) => l.slot === Number(q)) : undefined);
  if (!found) {
    return {
      kind: "error",
      message: `Locator "${ref}" not found in sequence "${seq.name}". Locators: ${locatorList(seq)}.`,
    };
  }
  const next = seq.locators.find((l) => l.bar > found.bar);
  return {
    kind: "range",
    startBar: found.bar,
    endBar: next ? next.bar - 1 : seq.lengthBars,
    label: `locator "${found.name}"`,
    notice: byName.length > 1 ? `${byName.length} locators are named "${found.name}"; using the first.` : undefined,
  };
}

type RangeError = Extract<RangeSelection, { kind: "error" }>;

/** "bar 3" or "bars 3–4". */
export function barsText(from: number, to: number): string {
  return from === to ? `bar ${from}` : `bars ${from}–${to}`;
}

/** `"17"` or `"17-32"`, 1-based and inclusive. */
export function parseBars(text: string): { start: number; end: number } | RangeError {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(text);
  if (!m) return { kind: "error", message: `Bars "${text}" not understood. Use 17 or 17-32.`, invalid: true };
  const start = Number(m[1]);
  const end = m[2] === undefined ? start : Number(m[2]);
  if (start < 1 || end < start)
    return { kind: "error", message: `Bars "${text}" is not a valid range (1-based, from <= to).`, invalid: true };
  return { start, end };
}

function selectBars(seq: Sequence, text: string): RangeSelection {
  const r = parseBars(text);
  if ("kind" in r) return r;
  if (r.start > seq.lengthBars) {
    return {
      kind: "error",
      message: `Bar ${r.start} is past the end: sequence "${seq.name}" has ${seq.lengthBars} bars.`,
    };
  }
  return { kind: "range", startBar: r.start, endBar: Math.min(r.end, seq.lengthBars), label: "" };
}

/**
 * Bars of a scene's clips, numbered as the output shows them. The end is cut per clip in rendering. Not found only
 * when no clip loops and the start is past the shown end of every one.
 */
export function selectMaterialBars(clips: readonly Clip[], sig: TimeSignature, text: string): RangeSelection {
  const r = parseBars(text);
  if ("kind" in r) return r;
  const shown = clips.map((c) => ({
    name: c.trackName,
    ...clipBars(c, sig),
    loops: playRange(c, sig).kind === "looped",
  }));
  if (shown.length && shown.every((c) => !c.loops && r.start > c.toBar)) {
    const list = shown.map((c) => `${c.name} ${barsText(c.fromBar, c.toBar)}`).join(", ");
    return { kind: "error", message: `Bar ${r.start} is past the end: ${list}.` };
  }
  return { kind: "range", startBar: r.start, endBar: r.end, label: "" };
}
