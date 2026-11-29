/**
 * Clip identity: a fingerprint over the audible content, and the tracks that share it.
 */
import { createHash } from "node:crypto";
import type { Clip, Note } from "./model.ts";

export interface AutomationPoint {
  time: number;
  parameter: number;
  value: number;
}

/** Hash of the audible notes and automation of a clip; independent of name, colour and events past the end. */
export function fingerprint(
  notes: readonly Note[],
  automation: readonly AutomationPoint[],
  range: { start: number; end: number },
): string {
  const inRange = (t: number) => t >= range.start && t < range.end;
  const lines = [
    ...notes
      .filter((n) => inRange(n.time))
      .map((n) => `n|${n.time - range.start}|${n.note}|${n.length}|${n.velocity}|${n.probability}|${n.ratchet}|${n.muted ? 1 : 0}`),
    ...automation.filter((a) => inRange(a.time)).map((a) => `a|${a.time - range.start}|${a.parameter}|${a.value.toFixed(4)}`),
  ];
  if (lines.length === 0) return "";
  lines.sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 16);
}

/** Groups of track names whose clips have identical content, e.g. [["Bass", "Sub"]]. */
export function identicalTracks(clips: readonly Clip[]): string[][] {
  const byPrint = new Map<string, string[]>();
  for (const c of [...clips].sort((a, b) => a.trackIndex - b.trackIndex)) {
    if (!c.fingerprint) continue;
    byPrint.set(c.fingerprint, [...(byPrint.get(c.fingerprint) ?? []), c.trackName]);
  }
  return [...byPrint.values()].filter((names) => names.length > 1);
}
