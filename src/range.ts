/**
 * Selecting a bar range of a sequence by locator or bar numbers.
 */
import type { Sequence } from "./model.ts";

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
    return { kind: "error", message: `Locator "${ref}" not found in sequence "${seq.name}". Locators: ${locatorList(seq)}.` };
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

function selectBars(seq: Sequence, text: string): RangeSelection {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(text);
  if (!m) return { kind: "error", message: `Bars "${text}" not understood. Use 17 or 17-32.`, invalid: true };
  const start = Number(m[1]);
  const end = m[2] === undefined ? start : Number(m[2]);
  if (start < 1 || end < start) return { kind: "error", message: `Bars "${text}" is not a valid range (1-based, from <= to).`, invalid: true };
  if (start > seq.lengthBars) {
    return { kind: "error", message: `Bar ${start} is past the end: sequence "${seq.name}" has ${seq.lengthBars} bars.` };
  }
  return { kind: "range", startBar: start, endBar: Math.min(end, seq.lengthBars), label: "bars" };
}
